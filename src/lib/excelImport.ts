import * as XLSX from 'xlsx';

export interface ParsedSkuRow {
  canonicalName: string;
  aliases: string[];
  baseUnit: string;
  unitMultipliers: Record<string, number>;
  lowStockThreshold: number;
  unitPriceInr?: number;
}

export interface ParsedInventoryRow {
  skuName: string;
  locationName: string;
  qty: number;
  baseUnit?: string;
  unitPriceInr?: number;
  lowStockThreshold?: number;
  aliases?: string[];
}

export interface ParsedSaleRow {
  skuName: string;
  qtyBase: number;
  totalAmountInr: number;
  paymentMode: 'cash' | 'upi' | 'credit';
  soldAtMs: number;
}

export interface ParsedUdhaarRow {
  partyName: string;
  partyType: 'customer' | 'supplier';
  phone?: string;
  balanceInr: number;
  dueDate?: string;
  entryType: 'receivable' | 'payable';
}

export interface SingleSheetColumnMapping {
  productCol: string;
  qtyCol: string;
  priceCol: string;
  locationCol: string;
  unitCol: string;
  thresholdCol: string;
}

export interface ParsedExcelWorkbook {
  fileName: string;
  mode: 'multi_tab' | 'single_sheet';
  sheetNames: string[];
  matchedCanonicalTabs: string[];
  // Multi-tab structured payloads
  skus: ParsedSkuRow[];
  inventoryRows: ParsedInventoryRow[];
  salesRows: ParsedSaleRow[];
  udhaarRows: ParsedUdhaarRow[];
  // Single-sheet raw inspect + auto-detected mapping
  headers: string[];
  rawRows: Array<Record<string, unknown>>;
  detectedMapping: SingleSheetColumnMapping;
}

function normKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getField(row: Record<string, unknown>, candidates: string[]): unknown {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    const target = normKey(cand);
    const exact = entries.find(([k]) => normKey(k) === target);
    if (exact && exact[1] !== '' && exact[1] !== null && exact[1] !== undefined) {
      return exact[1];
    }
  }
  for (const cand of candidates) {
    const target = normKey(cand);
    const partial = entries.find(([k]) => normKey(k).includes(target));
    if (partial && partial[1] !== '' && partial[1] !== null && partial[1] !== undefined) {
      return partial[1];
    }
  }
  return undefined;
}

function parseNum(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[₹,\s]/g, '');
    const n = Number(cleaned);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function parseAliases(val: unknown, canonicalName: string): string[] {
  const base = canonicalName.toLowerCase().trim();
  if (!val) return [base];
  const parts = String(val)
    .split(/[,;|]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const merged = Array.from(new Set([base, ...parts])).slice(0, 10);
  return merged.length > 0 ? merged : [base];
}

function parseUnitMultipliers(val: unknown): Record<string, number> {
  if (!val) return {};
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return {};
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>;
        const out: Record<string, number> = {};
        for (const [k, v] of Object.entries(parsed)) {
          const n = Number(v);
          if (k.trim() && Number.isFinite(n) && n > 0) {
            out[k.trim().slice(0, 30)] = n;
          }
        }
        return out;
      } catch {
        // fall through to key:value parsing
      }
    }
    const out: Record<string, number> = {};
    for (const pair of trimmed.split(/[,;]/)) {
      const [u, m] = pair.split(/[:=]/).map((x) => x.trim());
      const num = Number(m);
      if (u && Number.isFinite(num) && num > 0) {
        out[u.slice(0, 30)] = num;
      }
    }
    return out;
  }
  return {};
}

function parseDateToMs(val: unknown): number {
  if (typeof val === 'number' && val > 20000 && val < 90000) {
    // Excel serial date
    return Math.round((val - 25569) * 86400 * 1000);
  }
  if (val) {
    const parsed = Date.parse(String(val));
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Date.now();
}

function parseIsoDate(val: unknown): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'number' && val > 20000 && val < 90000) {
    return new Date(Math.round((val - 25569) * 86400 * 1000)).toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  if (!s) return undefined;
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString().slice(0, 10);
  return s.slice(0, 20);
}

export function detectSingleSheetMapping(headers: string[]): SingleSheetColumnMapping {
  const findHeader = (patterns: RegExp[], exclude?: RegExp): string => {
    for (const p of patterns) {
      const match = headers.find((h) => p.test(h.toLowerCase()) && (!exclude || !exclude.test(h.toLowerCase())));
      if (match) return match;
    }
    return '';
  };

  return {
    productCol: findHeader(
      [
        /^(product|item|sku|material)(\s|_|-)*(name|title)?$/i,
        /product|item|sku|particular|description|commodity|goods/i,
        /^name$/i,
      ],
      /(location|branch|store|godown|warehouse|party|customer|supplier)/i
    ),
    qtyCol: findHeader([
      /^(stock|qty|quantity|closing\s*stock|available|count|base\s*qty)$/i,
      /stock|qty|quantity|avail|closing|opening|count|balance/i,
    ]),
    priceCol: findHeader([
      /^(price|mrp|rate|unit\s*price|selling\s*price)$/i,
      /price|mrp|rate|amount|cost|rs|inr/i,
    ]),
    locationCol: findHeader([
      /^(location|branch|store|godown|warehouse)$/i,
      /location|branch|store|godown|warehouse/i,
    ]),
    unitCol: findHeader([/^(unit|uom|base\s*unit|pack)$/i, /unit|uom/i]),
    thresholdCol: findHeader([/threshold|min\s*stock|reorder|low\s*stock/i]),
  };
}

export function buildSingleSheetInventoryRows(
  rawRows: Array<Record<string, unknown>>,
  mapping: SingleSheetColumnMapping
): ParsedInventoryRow[] {
  if (!mapping.productCol) return [];
  const items: ParsedInventoryRow[] = [];

  for (const row of rawRows) {
    const rawName = String(row[mapping.productCol] ?? '').trim();
    if (!rawName) continue;

    const qtyRaw = mapping.qtyCol ? parseNum(row[mapping.qtyCol], 0) : 0;
    const qty = Math.max(0, qtyRaw);
    const locationName = mapping.locationCol
      ? String(row[mapping.locationCol] ?? '').trim() || 'Main Store'
      : 'Main Store';
    const baseUnit = mapping.unitCol
      ? String(row[mapping.unitCol] ?? '').trim() || 'unit'
      : 'unit';
    const priceRaw = mapping.priceCol ? parseNum(row[mapping.priceCol], -1) : -1;
    const unitPriceInr = priceRaw >= 0 ? priceRaw : undefined;
    const thresholdRaw = mapping.thresholdCol ? parseNum(row[mapping.thresholdCol], 10) : 10;

    items.push({
      skuName: rawName.slice(0, 150),
      locationName: locationName.slice(0, 80),
      qty,
      baseUnit: baseUnit.slice(0, 40),
      unitPriceInr,
      lowStockThreshold: Math.max(0, thresholdRaw),
      aliases: [rawName.toLowerCase()],
    });
  }

  return items;
}

export function parseExcelBuffer(buffer: ArrayBuffer, fileName: string): ParsedExcelWorkbook {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetNames = wb.SheetNames || [];

  const canonicalLookup = new Map<string, string>();
  for (const s of sheetNames) {
    const k = normKey(s);
    if (k === 'skumaster') canonicalLookup.set('SKU_Master', s);
    else if (k === 'inventorylive') canonicalLookup.set('Inventory_Live', s);
    else if (k === 'salesledger') canonicalLookup.set('Sales_Ledger', s);
    else if (k === 'udhaarledger') canonicalLookup.set('Udhaar_Ledger', s);
  }

  const matchedCanonicalTabs = Array.from(canonicalLookup.keys());
  const readSheetObjects = (actualSheetName: string) =>
    XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[actualSheetName], { defval: '' });

  if (matchedCanonicalTabs.length > 0) {
    const skus: ParsedSkuRow[] = [];
    const inventoryRows: ParsedInventoryRow[] = [];
    const salesRows: ParsedSaleRow[] = [];
    const udhaarRows: ParsedUdhaarRow[] = [];

    const skuSheet = canonicalLookup.get('SKU_Master');
    if (skuSheet) {
      for (const row of readSheetObjects(skuSheet)) {
        const canonicalName = String(
          getField(row, ['canonicalName', 'canonical_name', 'skuName', 'sku', 'itemName', 'productName', 'name', 'item']) ??
            ''
        ).trim();
        if (!canonicalName) continue;
        const aliasesRaw = getField(row, ['aliases', 'alias', 'hinglishAliases', 'keywords']);
        const baseUnit = String(getField(row, ['baseUnit', 'base_unit', 'unit', 'uom']) ?? 'unit').trim() || 'unit';
        const multRaw = getField(row, ['unitMultipliers', 'unit_multipliers', 'multipliers', 'conversion']);
        const threshold = Math.max(0, parseNum(getField(row, ['lowStockThreshold', 'threshold', 'minStock', 'reorder']), 10));
        const priceVal = parseNum(getField(row, ['unitPriceInr', 'price', 'mrp', 'rate', 'sellingPrice']), -1);

        skus.push({
          canonicalName: canonicalName.slice(0, 150),
          aliases: parseAliases(aliasesRaw, canonicalName),
          baseUnit: baseUnit.slice(0, 40),
          unitMultipliers: parseUnitMultipliers(multRaw),
          lowStockThreshold: threshold,
          unitPriceInr: priceVal >= 0 ? priceVal : undefined,
        });
      }
    }

    const invSheet = canonicalLookup.get('Inventory_Live');
    if (invSheet) {
      for (const row of readSheetObjects(invSheet)) {
        const skuName = String(
          getField(row, ['skuName', 'canonicalName', 'sku', 'itemName', 'productName', 'product', 'item', 'name']) ?? ''
        ).trim();
        if (!skuName) continue;
        const locationName =
          String(getField(row, ['locationName', 'location', 'branch', 'store', 'godown', 'warehouse']) ?? 'Main Store').trim() ||
          'Main Store';
        const qty = Math.max(
          0,
          parseNum(getField(row, ['baseQty', 'qty', 'quantity', 'stock', 'closingStock', 'available', 'balance']), 0)
        );
        const baseUnit = String(getField(row, ['baseUnit', 'unit', 'uom']) ?? '').trim() || undefined;
        const priceVal = parseNum(getField(row, ['unitPriceInr', 'price', 'mrp', 'rate']), -1);

        inventoryRows.push({
          skuName: skuName.slice(0, 150),
          locationName: locationName.slice(0, 80),
          qty,
          baseUnit: baseUnit?.slice(0, 40),
          unitPriceInr: priceVal >= 0 ? priceVal : undefined,
        });
      }
    }

    const salesSheet = canonicalLookup.get('Sales_Ledger');
    if (salesSheet) {
      for (const row of readSheetObjects(salesSheet)) {
        const skuName = String(
          getField(row, ['skuName', 'canonicalName', 'sku', 'itemName', 'productName', 'product', 'item']) ?? ''
        ).trim();
        if (!skuName) continue;
        const qtyBase = Math.max(1, parseNum(getField(row, ['qtyBase', 'qty', 'quantity', 'unitsSold']), 1));
        const totalAmountInr = Math.max(
          0,
          parseNum(getField(row, ['totalAmountInr', 'total', 'amount', 'revenue', 'salesInr', 'price']), 0)
        );
        const rawMode = String(getField(row, ['paymentMode', 'mode', 'payment']) ?? 'cash')
          .trim()
          .toLowerCase();
        const paymentMode: 'cash' | 'upi' | 'credit' =
          rawMode === 'upi' ? 'upi' : rawMode === 'credit' || rawMode === 'udhaar' ? 'credit' : 'cash';
        const soldAtMs = parseDateToMs(getField(row, ['soldAtMs', 'soldAt', 'date', 'timestamp']));

        salesRows.push({
          skuName: skuName.slice(0, 150),
          qtyBase,
          totalAmountInr,
          paymentMode,
          soldAtMs,
        });
      }
    }

    const udhaarSheet = canonicalLookup.get('Udhaar_Ledger');
    if (udhaarSheet) {
      for (const row of readSheetObjects(udhaarSheet)) {
        const partyName = String(
          getField(row, ['partyName', 'party', 'customerName', 'customer', 'supplier', 'name']) ?? ''
        ).trim();
        if (!partyName) continue;
        const rawType = String(getField(row, ['partyType', 'type']) ?? 'customer')
          .trim()
          .toLowerCase();
        const rawEntry = String(getField(row, ['entryType', 'ledgerType']) ?? '').trim().toLowerCase();
        const partyType: 'customer' | 'supplier' =
          rawType === 'supplier' || rawEntry === 'payable' ? 'supplier' : 'customer';
        const entryType: 'receivable' | 'payable' =
          rawEntry === 'payable' || partyType === 'supplier' ? 'payable' : 'receivable';
        const phone = String(getField(row, ['phone', 'mobile', 'whatsapp', 'contact']) ?? '').trim().slice(0, 24) || undefined;
        const balanceInr = parseNum(
          getField(row, ['currentBalanceInr', 'balance', 'amountDue', 'amount', 'udhaar', 'due']),
          0
        );
        const dueDate = parseIsoDate(getField(row, ['dueDate', 'due']));

        udhaarRows.push({
          partyName: partyName.slice(0, 120),
          partyType,
          phone,
          balanceInr,
          dueDate,
          entryType,
        });
      }
    }

    return {
      fileName,
      mode: 'multi_tab',
      sheetNames,
      matchedCanonicalTabs,
      skus,
      inventoryRows,
      salesRows,
      udhaarRows,
      headers: [],
      rawRows: [],
      detectedMapping: {
        productCol: '',
        qtyCol: '',
        priceCol: '',
        locationCol: '',
        unitCol: '',
        thresholdCol: '',
      },
    };
  }

  // Single-sheet (or generic sheet) auto-detection
  const firstSheetName = sheetNames[0];
  const rawRows = firstSheetName ? readSheetObjects(firstSheetName) : [];
  const headerSet = new Set<string>();
  for (const row of rawRows.slice(0, 10)) {
    for (const k of Object.keys(row)) {
      if (k && !k.startsWith('__EMPTY')) headerSet.add(k);
    }
  }
  const headers = Array.from(headerSet);
  const detectedMapping = detectSingleSheetMapping(headers);

  return {
    fileName,
    mode: 'single_sheet',
    sheetNames,
    matchedCanonicalTabs: [],
    skus: [],
    inventoryRows: buildSingleSheetInventoryRows(rawRows, detectedMapping),
    salesRows: [],
    udhaarRows: [],
    headers,
    rawRows,
    detectedMapping,
  };
}
