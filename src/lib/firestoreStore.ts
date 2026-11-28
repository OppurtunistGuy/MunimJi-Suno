import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ADMIN_PLAN_CONFIG,
  CONFIRMATION_TTL_SECONDS,
  ERROR_CODES,
  SKU_DISAMBIGUATION_THRESHOLD,
  TOOL_REGISTRY,
  UNDO_WINDOW_SECONDS,
  WRITE_DEDUP_WINDOW_SECONDS,
  formatDigitSpacedNumber,
  type AdminPlanTier,
  type AdminShopDTO,
  type AdminShopStatus,
  type CashflowBriefingDTO,
  type ErrorCode,
  type IvrGuardrailStatus,
  type IvrLogDTO,
  type PendingConfirmationDTO,
  type SalesSummaryDTO,
  type ShopBootstrapDTO,
  type StockSkuDTO,
  type ToolName,
  type UserRole,
  type VoiceLogRowDTO,
} from '../shared/toolsContract';
import { firestore, handleFirestoreError, OperationType } from './firebase';

export interface ToolErrorPayload {
  code: ErrorCode;
  message: string;
  voiceHintHinglish: string;
  details?: Record<string, unknown>;
}

export class ClientGuardrailError extends Error {
  public readonly toolError: ToolErrorPayload;
  constructor(toolError: ToolErrorPayload) {
    super(toolError.message);
    this.toolError = toolError;
  }
}

export interface ClientExecContext {
  shopId: string;
  uid: string;
  role: UserRole;
  source?: 'voice' | 'ui' | 'undo' | 'whatsapp';
}

async function sha256Hex(raw: string): Promise<string> {
  const bytes = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function diceSimilarity(a: string, b: string): number {
  const s1 = a.toLowerCase().trim();
  const s2 = b.toLowerCase().trim();
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  if (s2.includes(s1) || s1.includes(s2)) {
    const ratio = Math.min(s1.length, s2.length) / Math.max(s1.length, s2.length);
    return Math.max(0.88, Math.min(0.97, 0.85 + ratio * 0.14));
  }
  const bigrams = (str: string) => {
    const set = new Map<string, number>();
    for (let i = 0; i < str.length - 1; i++) {
      const bg = str.slice(i, i + 2);
      set.set(bg, (set.get(bg) || 0) + 1);
    }
    return set;
  };
  const b1 = bigrams(s1);
  const b2 = bigrams(s2);
  let overlap = 0;
  for (const [k, v] of b1.entries()) {
    const v2 = b2.get(k);
    if (v2) overlap += Math.min(v, v2);
  }
  const total = Math.max(1, s1.length - 1 + (s2.length - 1));
  return (2 * overlap) / total;
}

function cleanPartyQuery(raw: string): string {
  return raw
    .replace(/\b(ji|bhai|sahab|saab|shri)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function computeStockStatus(qty: number, threshold: number): 'in_stock' | 'low' | 'critical' {
  if (qty <= 0 || qty <= threshold * 0.3) return 'critical';
  if (qty <= threshold) return 'low';
  return 'in_stock';
}

function resolveUnitMultiplier(
  baseUnit: string,
  unitMultipliers: Record<string, number>,
  spokenUnit?: string | null
): { unit: string; multiplier: number } {
  if (!spokenUnit) return { unit: baseUnit, multiplier: 1 };
  const norm = spokenUnit.trim().toLowerCase();
  if (norm === baseUnit.toLowerCase() || norm === `${baseUnit.toLowerCase()}s`) {
    return { unit: baseUnit, multiplier: 1 };
  }
  for (const [k, mult] of Object.entries(unitMultipliers)) {
    if (k.toLowerCase() === norm || `${k.toLowerCase()}s` === norm) {
      return { unit: k, multiplier: Number(mult) };
    }
  }
  const validUnits = [baseUnit, ...Object.keys(unitMultipliers)].join(', ');
  throw new ClientGuardrailError({
    code: ERROR_CODES.VALIDATION_ERROR,
    message: `Unknown unit '${spokenUnit}'. Valid units: ${validUnits}`,
    voiceHintHinglish: `Is item ke liye sirf ${validUnits} unit valid hai.`,
  });
}

export function enforceRbac(role: UserRole, toolName: string): void {
  const spec = TOOL_REGISTRY[toolName as ToolName];
  if (!spec) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: `Unknown tool: ${toolName}`,
      voiceHintHinglish: 'Yeh action supported nahi hai.',
    });
  }
  if (!(spec.allowedRoles as readonly string[]).includes(role)) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.FORBIDDEN_RBAC,
      message: `Role '${role}' is not authorized to invoke '${toolName}'.`,
      voiceHintHinglish: 'Yeh financial details sirf owner PIN ke saath available hain.',
    });
  }
}

function enforceConfirmationWindow(confirmation: {
  confirmedByUser?: boolean;
  confirmationPromptedAt?: string | null;
}) {
  if (!confirmation.confirmedByUser) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.CONFIRMATION_REQUIRED,
      message: 'Read-back confirmation is required before committing write.',
      voiceHintHinglish: 'Pehle user se read-back confirmation lein.',
    });
  }
  if (confirmation.confirmationPromptedAt) {
    const promptedMs = new Date(confirmation.confirmationPromptedAt).getTime();
    if (!Number.isNaN(promptedMs)) {
      const elapsedSeconds = (Date.now() - promptedMs) / 1000;
      if (elapsedSeconds > CONFIRMATION_TTL_SECONDS) {
        throw new ClientGuardrailError({
          code: ERROR_CODES.CONFIRMATION_EXPIRED,
          message: `Pending confirmation expired after ${elapsedSeconds.toFixed(1)}s (limit ${CONFIRMATION_TTL_SECONDS}s).`,
          voiceHintHinglish: 'Confirmation ka 25 second time nikal gaya, dobara confirm karwayein.',
        });
      }
    }
  }
}

export async function ensureShopSeeded(user: User): Promise<void> {
  const shopPath = `shops/${user.uid}`;
  const shopRef = doc(firestore, 'shops', user.uid);
  let snap;
  try {
    snap = await getDoc(shopRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, shopPath);
  }

  if (snap.exists()) return;

  const ownerPinHash = await sha256Hex('1234');
  const staffPinHash = await sha256Hex('0000');
  const displayName = user.displayName?.trim() || user.email?.split('@')[0] || 'Ramesh Gupta';
  const email = user.email || `${user.uid}@voicemunim.local`;

  try {
    await setDoc(shopRef, {
      ownerUid: user.uid,
      email,
      ownerName: displayName,
      name: 'Gupta Kirana & General Store',
      ownerPhone: '+919876543210',
      activeRole: 'owner',
      ownerPinHash,
      staffPinHash,
      morningBriefingTime: '09:30',
      eveningBriefingTime: '21:00',
      morningRoutineEnabled: true,
      eveningRoutineEnabled: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, shopPath);
  }

  const batch = writeBatch(firestore);
  const locMainId = crypto.randomUUID();
  const locGodownId = crypto.randomUUID();
  const locBranch2Id = crypto.randomUUID();

  const locs = [
    { id: locMainId, name: 'Main Store', isDefault: true },
    { id: locGodownId, name: 'Godown', isDefault: false },
    { id: locBranch2Id, name: 'Branch 2', isDefault: false },
  ];
  for (const loc of locs) {
    batch.set(doc(firestore, 'shops', user.uid, 'locations', loc.id), {
      shopId: user.uid,
      name: loc.name,
      isDefault: loc.isDefault,
      createdAt: serverTimestamp(),
    });
  }

  const skuFortuneId = crypto.randomUUID();
  const skuAttaId = crypto.randomUUID();
  const skuParleId = crypto.randomUUID();
  const skuSaltId = crypto.randomUUID();

  const seedSkus = [
    {
      id: skuFortuneId,
      canonicalName: 'Fortune Sunlite Refined Oil 1L',
      aliases: ['fortune oil', 'peela tel', 'fortune 1L', 'sarso peela tel'],
      baseUnit: 'pouch',
      unitMultipliers: { carton: 12, peti: 12 },
      lowStockThreshold: 24,
    },
    {
      id: skuAttaId,
      canonicalName: 'Aashirvaad Atta 10kg',
      aliases: ['atta', 'aashirvaad atta', 'gehu atta', 'chakki atta'],
      baseUnit: 'bag',
      unitMultipliers: { bag: 1, katta: 1 },
      lowStockThreshold: 10,
    },
    {
      id: skuParleId,
      canonicalName: 'Parle-G Gold 100g',
      aliases: ['chhota parle', 'chhota parle-g', 'parle g', '5 wala parle'],
      baseUnit: 'pack',
      unitMultipliers: { peti: 48, carton: 24 },
      lowStockThreshold: 48,
    },
    {
      id: skuSaltId,
      canonicalName: 'Tata Salt 1kg',
      aliases: ['namak', 'tata namak', 'salt'],
      baseUnit: 'pack',
      unitMultipliers: { bag: 25, peti: 50 },
      lowStockThreshold: 20,
    },
  ];
  for (const s of seedSkus) {
    batch.set(doc(firestore, 'shops', user.uid, 'skus', s.id), {
      shopId: user.uid,
      canonicalName: s.canonicalName,
      aliases: s.aliases,
      baseUnit: s.baseUnit,
      unitMultipliers: s.unitMultipliers,
      lowStockThreshold: s.lowStockThreshold,
      createdAt: serverTimestamp(),
    });
  }

  const balances: Array<[string, string, number]> = [
    [skuFortuneId, locMainId, 36],
    [skuFortuneId, locGodownId, 264],
    [skuFortuneId, locBranch2Id, 18],
    [skuAttaId, locMainId, 14],
    [skuAttaId, locGodownId, 50],
    [skuAttaId, locBranch2Id, 3],
    [skuParleId, locMainId, 96],
    [skuParleId, locGodownId, 144],
    [skuParleId, locBranch2Id, 24],
    [skuSaltId, locMainId, 45],
    [skuSaltId, locGodownId, 100],
    [skuSaltId, locBranch2Id, 12],
  ];
  for (const [skuId, locationId, baseQty] of balances) {
    batch.set(doc(firestore, 'shops', user.uid, 'stock_balances', `${skuId}_${locationId}`), {
      shopId: user.uid,
      skuId,
      locationId,
      baseQty,
      updatedAt: serverTimestamp(),
    });
  }

  const pSharmaTradersId = crypto.randomUUID();
  const pSharmaKiranaId = crypto.randomUUID();
  const pRakeshId = crypto.randomUUID();
  const pVermaId = crypto.randomUUID();

  const seedParties = [
    { id: pSharmaTradersId, name: 'Sharma Traders', partyType: 'customer', phone: '+919800000001', currentBalanceInr: 15000 },
    { id: pSharmaKiranaId, name: 'Sharma Kirana', partyType: 'customer', phone: '+919800000002', currentBalanceInr: 6500 },
    { id: pRakeshId, name: 'Rakesh Sharma', partyType: 'customer', phone: '+919800000003', currentBalanceInr: 3200 },
    { id: pVermaId, name: 'Verma Provision', partyType: 'customer', phone: '+919800000004', currentBalanceInr: 4800 },
  ];
  for (const p of seedParties) {
    batch.set(doc(firestore, 'shops', user.uid, 'parties', p.id), {
      shopId: user.uid,
      name: p.name,
      partyType: p.partyType,
      phone: p.phone,
      currentBalanceInr: p.currentBalanceInr,
      createdAt: serverTimestamp(),
    });
  }

  const now = Date.now();
  const h = 3600 * 1000;
  const seedSales = [
    { skuId: skuFortuneId, qtyBase: 60, totalAmountInr: 8400, paymentMode: 'upi', soldAtMs: now - 2 * h },
    { skuId: skuAttaId, qtyBase: 22, totalAmountInr: 9240, paymentMode: 'cash', soldAtMs: now - 5 * h },
    { skuId: skuParleId, qtyBase: 144, totalAmountInr: 1440, paymentMode: 'upi', soldAtMs: now - 18 * h },
    { skuId: skuSaltId, qtyBase: 50, totalAmountInr: 1400, paymentMode: 'cash', soldAtMs: now - 26 * h },
    { skuId: skuFortuneId, qtyBase: 48, totalAmountInr: 6720, paymentMode: 'upi', soldAtMs: now - 8 * 24 * h },
    { skuId: skuAttaId, qtyBase: 18, totalAmountInr: 7560, paymentMode: 'cash', soldAtMs: now - 9 * 24 * h },
  ];
  for (const sale of seedSales) {
    batch.set(doc(firestore, 'shops', user.uid, 'sales_ledger', crypto.randomUUID()), {
      shopId: user.uid,
      ...sale,
      createdAt: serverTimestamp(),
    });
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const fiveDaysAgo = new Date(now - 5 * 24 * h).toISOString().slice(0, 10);
  const threeDaysAgo = new Date(now - 3 * 24 * h).toISOString().slice(0, 10);
  const tomorrowStr = new Date(now + 1 * 24 * h).toISOString().slice(0, 10);

  const seedCashflow: Array<Record<string, unknown>> = [
    { partyId: pSharmaTradersId, partyName: 'Sharma Traders', entryType: 'receivable', category: 'udhaar', amountInr: 15000, dueDate: fiveDaysAgo, status: 'open' },
    { partyId: pSharmaKiranaId, partyName: 'Sharma Kirana', entryType: 'receivable', category: 'udhaar', amountInr: 6500, dueDate: threeDaysAgo, status: 'open' },
    { partyId: pRakeshId, partyName: 'Rakesh Sharma', entryType: 'receivable', category: 'udhaar', amountInr: 3200, dueDate: todayStr, status: 'open' },
    { partyId: pVermaId, partyName: 'Verma Provision', entryType: 'receivable', category: 'udhaar', amountInr: 4800, dueDate: threeDaysAgo, status: 'open' },
    { partyName: 'Shop Rent - Main Store', entryType: 'payable', category: 'rent', amountInr: 18000, dueDate: tomorrowStr, status: 'open' },
    { partyName: 'BESCOM Electricity Bill', entryType: 'payable', category: 'electricity', amountInr: 3400, dueDate: tomorrowStr, status: 'open' },
  ];
  for (const cf of seedCashflow) {
    batch.set(doc(firestore, 'shops', user.uid, 'cashflow_ledger', crypto.randomUUID()), {
      shopId: user.uid,
      ...cf,
      actorUid: user.uid,
      createdAt: serverTimestamp(),
    });
  }

  batch.set(doc(firestore, 'shops', user.uid, 'receipt_logs', crypto.randomUUID()), {
    shopId: user.uid,
    channel: 'whatsapp_preview',
    recipient: '+919876543210',
    messageText: 'VoiceMunim ready for Gupta Kirana & General Store. Owner PIN: 1234 · Staff PIN: 0000.',
    createdAtMs: now,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shops/${user.uid}`);
  }
}

async function listShopSubcollection<T extends Record<string, unknown>>(
  shopId: string,
  sub: string
): Promise<Array<T & { id: string }>> {
  const path = `shops/${shopId}/${sub}`;
  try {
    const colRef = collection(firestore, 'shops', shopId, sub);
    const q = query(colRef, where('shopId', '==', shopId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as T) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function switchRoleInFirestore(uid: string, targetRole: UserRole, pin: string): Promise<void> {
  const shopPath = `shops/${uid}`;
  const shopRef = doc(firestore, 'shops', uid);
  let snap;
  try {
    snap = await getDoc(shopRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, shopPath);
  }
  if (!snap.exists()) {
    throw new Error('Shop profile not initialized.');
  }
  const shopData = snap.data();
  if (targetRole === 'owner') {
    const hash = await sha256Hex(pin);
    if (hash !== shopData.ownerPinHash) {
      throw new Error('Galat Owner PIN. Demo PIN: 1234');
    }
  }
  try {
    await updateDoc(shopRef, { activeRole: targetRole, updatedAt: serverTimestamp() });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, shopPath);
  }
}

export async function toggleRoutineInFirestore(
  uid: string,
  slot: 'morning' | 'evening',
  enabled: boolean
): Promise<void> {
  const shopPath = `shops/${uid}`;
  const shopRef = doc(firestore, 'shops', uid);
  try {
    await updateDoc(
      shopRef,
      slot === 'morning'
        ? { morningRoutineEnabled: enabled, updatedAt: serverTimestamp() }
        : { eveningRoutineEnabled: enabled, updatedAt: serverTimestamp() }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, shopPath);
  }
}

export async function saveSheetConnectionInFirestore(
  uid: string,
  sheetId: string,
  sheetTitle: string
): Promise<void> {
  const shopPath = `shops/${uid}`;
  const shopRef = doc(firestore, 'shops', uid);
  try {
    await updateDoc(shopRef, { sheetId, sheetTitle, updatedAt: serverTimestamp() });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, shopPath);
  }
}

export async function markLedgerSyncedInFirestore(uid: string, txIds: string[]): Promise<void> {
  if (txIds.length === 0) return;
  const batch = writeBatch(firestore);
  for (const txId of txIds) {
    batch.update(doc(firestore, 'shops', uid, 'inventory_ledger', txId), { syncedToSheet: true });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shops/${uid}/inventory_ledger`);
  }
}

export async function getUnsyncedVoiceLogs(shopId: string): Promise<
  Array<{
    txId: string;
    createdAtIso: string;
    skuName: string;
    locationName: string;
    deltaQty: number;
    baseUnit: string;
    actionType: string;
    actorRole: string;
  }>
> {
  const allLogs = await listShopSubcollection<{
    skuName: string;
    locationName: string;
    deltaQty: number;
    baseUnit: string;
    actionType: string;
    actorRole: string;
    syncedToSheet: boolean;
    createdAtMs: number;
    createdAt: unknown;
  }>(shopId, 'inventory_ledger');

  return allLogs
    .filter((r) => !r.syncedToSheet)
    .sort((a, b) => Number(a.createdAtMs) - Number(b.createdAtMs))
    .map((r) => ({
      txId: r.id,
      createdAtIso: tsToIso(r.createdAt),
      skuName: r.skuName,
      locationName: r.locationName,
      deltaQty: Number(r.deltaQty),
      baseUnit: r.baseUnit,
      actionType: r.actionType,
      actorRole: r.actorRole,
    }));
}

export async function getSalesSummaryTool(
  ctx: ClientExecContext,
  args: { period?: 'today' | 'this_week' | 'this_month' | 'custom'; comparePrevious?: boolean }
): Promise<SalesSummaryDTO> {
  enforceRbac(ctx.role, 'get_sales_summary');
  const period = args.period ?? 'this_week';
  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  let curStart = new Date(startOfToday);
  let prevStart = new Date(startOfToday);
  let prevEnd = new Date(startOfToday);
  let periodLabel = 'Is hafte';

  if (period === 'today') {
    periodLabel = 'Aaj';
    prevStart = new Date(startOfToday.getTime() - 24 * 3600 * 1000);
    prevEnd = curStart;
  } else if (period === 'this_month') {
    periodLabel = 'Is mahine';
    curStart = new Date(now.getFullYear(), now.getMonth(), 1);
    prevEnd = curStart;
    prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  } else {
    const day = startOfToday.getDay();
    const diffToMon = (day + 6) % 7;
    curStart = new Date(startOfToday.getTime() - diffToMon * 24 * 3600 * 1000);
    prevEnd = curStart;
    prevStart = new Date(curStart.getTime() - 7 * 24 * 3600 * 1000);
  }

  const allSales = await listShopSubcollection<{
    skuId: string;
    qtyBase: number;
    totalAmountInr: number;
    paymentMode: string;
    soldAtMs: number;
  }>(ctx.shopId, 'sales_ledger');

  const shopSkus = await listShopSubcollection<{
    canonicalName: string;
    baseUnit: string;
  }>(ctx.shopId, 'skus');
  const skuMap = new Map(shopSkus.map((s) => [s.id, s]));

  let totalSalesInr = 0;
  let cashInr = 0;
  let upiInr = 0;
  let creditInr = 0;
  let transactionCount = 0;
  let previousPeriodSalesInr = 0;
  const skuTotals = new Map<string, { units: number; rev: number }>();

  const curStartMs = curStart.getTime();
  const prevStartMs = prevStart.getTime();
  const prevEndMs = prevEnd.getTime();
  const nowMs = now.getTime();

  for (const row of allSales) {
    const amt = Number(row.totalAmountInr);
    const soldAtMs = Number(row.soldAtMs);
    if (soldAtMs >= curStartMs && soldAtMs <= nowMs) {
      totalSalesInr += amt;
      transactionCount += 1;
      if (row.paymentMode === 'cash') cashInr += amt;
      else if (row.paymentMode === 'upi') upiInr += amt;
      else creditInr += amt;

      const cur = skuTotals.get(row.skuId) || { units: 0, rev: 0 };
      cur.units += Number(row.qtyBase);
      cur.rev += amt;
      skuTotals.set(row.skuId, cur);
    } else if (soldAtMs >= prevStartMs && soldAtMs < prevEndMs) {
      previousPeriodSalesInr += amt;
    }
  }

  const cashPct = totalSalesInr > 0 ? Number(((cashInr / totalSalesInr) * 100).toFixed(1)) : 0;
  const upiPct = totalSalesInr > 0 ? Number(((upiInr / totalSalesInr) * 100).toFixed(1)) : 0;
  const changePct =
    args.comparePrevious !== false && previousPeriodSalesInr > 0
      ? Number((((totalSalesInr - previousPeriodSalesInr) / previousPeriodSalesInr) * 100).toFixed(1))
      : null;

  const topMovingSkus = Array.from(skuTotals.entries())
    .map(([skuId, stats]) => {
      const s = skuMap.get(skuId);
      return {
        skuId,
        canonicalName: s?.canonicalName || 'Item',
        unitsSold: stats.units,
        unitLabel: s?.baseUnit || 'unit',
        revenueInr: stats.rev,
      };
    })
    .sort((a, b) => b.revenueInr - a.revenueInr)
    .slice(0, 3);

  return {
    periodLabel,
    startDate: curStart.toISOString().slice(0, 10),
    endDate: now.toISOString().slice(0, 10),
    totalSalesInr,
    previousPeriodSalesInr: args.comparePrevious !== false ? previousPeriodSalesInr : null,
    changePct,
    transactionCount,
    paymentSplit: { cashInr, upiInr, creditInr, cashPct, upiPct },
    topMovingSkus,
  };
}

export async function getCashflowBriefingTool(
  ctx: ClientExecContext,
  args: { payableHorizonHours?: number; maxItemsPerSection?: number }
): Promise<CashflowBriefingDTO> {
  enforceRbac(ctx.role, 'get_cashflow_briefing');
  const horizonHours = args.payableHorizonHours ?? 48;
  const maxItems = args.maxItemsPerSection ?? 10;
  const todayStr = new Date().toISOString().slice(0, 10);
  const horizonStr = new Date(Date.now() + horizonHours * 3600 * 1000).toISOString().slice(0, 10);

  const shopParties = await listShopSubcollection<{
    name: string;
    phone?: string;
    currentBalanceInr: number;
  }>(ctx.shopId, 'parties');

  const openLedger = await listShopSubcollection<{
    partyId?: string;
    partyName: string;
    entryType: string;
    category: string;
    amountInr: number;
    dueDate?: string;
    status: string;
  }>(ctx.shopId, 'cashflow_ledger');

  const earliestDueByParty = new Map<string, string>();
  for (const row of openLedger) {
    if (row.entryType === 'receivable' && row.status === 'open' && row.partyId && row.dueDate) {
      const prev = earliestDueByParty.get(row.partyId);
      if (!prev || row.dueDate < prev) earliestDueByParty.set(row.partyId, row.dueDate);
    }
  }

  const todayMs = new Date(todayStr).getTime();
  const overdueReceivables = shopParties
    .filter((p) => Number(p.currentBalanceInr) > 0)
    .map((p) => {
      const earliest = earliestDueByParty.get(p.id) || todayStr;
      const diffDays = Math.max(0, Math.floor((todayMs - new Date(earliest).getTime()) / (24 * 3600 * 1000)));
      return {
        partyId: p.id,
        partyName: p.name,
        phone: p.phone || null,
        amountDueInr: Number(p.currentBalanceInr),
        earliestDueDate: earliest,
        overdueDays: diffDays,
      };
    })
    .filter((r) => r.earliestDueDate <= todayStr)
    .sort((a, b) => b.amountDueInr - a.amountDueInr)
    .slice(0, maxItems);

  const upcomingPayables = openLedger
    .filter((r) => r.entryType === 'payable' && r.status === 'open' && r.dueDate && r.dueDate <= horizonStr)
    .map((p) => {
      const dueMs = new Date(p.dueDate!).getTime();
      const hoursUntilDue = Math.max(0, Math.round((dueMs - todayMs) / (3600 * 1000)));
      return {
        entryId: p.id,
        partyName: p.partyName,
        category: p.category,
        amountDueInr: Number(p.amountInr),
        dueDate: p.dueDate!,
        hoursUntilDue,
      };
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, maxItems);

  return {
    asOf: new Date().toISOString(),
    totalOverdueReceivablesInr: overdueReceivables.reduce((s, x) => s + x.amountDueInr, 0),
    totalUpcomingPayablesInr: upcomingPayables.reduce((s, x) => s + x.amountDueInr, 0),
    overdueReceivables,
    upcomingPayables,
  };
}

export async function triggerRoutinePreviewInFirestore(ctx: ClientExecContext, slot: 'morning' | 'evening') {
  const briefing = await getCashflowBriefingTool(ctx, {});
  const label = slot === 'evening' ? '9:00 PM Evening' : '9:30 AM Morning';
  const topCustomer = briefing.overdueReceivables[0];
  const message =
    `${label} Cash Flow Briefing: Rs.${briefing.totalOverdueReceivablesInr} overdue udhaar` +
    (topCustomer ? ` (${topCustomer.partyName} Rs.${topCustomer.amountDueInr})` : '') +
    ` · Rs.${briefing.totalUpcomingPayablesInr} upcoming payables in 48h.`;

  try {
    await setDoc(doc(firestore, 'shops', ctx.shopId, 'receipt_logs', crypto.randomUUID()), {
      shopId: ctx.shopId,
      channel: 'routine_briefing',
      recipient: 'Shop Owner',
      messageText: message,
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `shops/${ctx.shopId}/receipt_logs`);
  }
  return message;
}

export async function loadShopBootstrap(user: User): Promise<ShopBootstrapDTO> {
  await ensureShopSeeded(user);
  const shopId = user.uid;
  const shopRef = doc(firestore, 'shops', shopId);
  let shopSnap;
  try {
    shopSnap = await getDoc(shopRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `shops/${shopId}`);
  }
  const shopData = shopSnap.data()!;
  const activeRole: UserRole = shopData.activeRole === 'staff' ? 'staff' : 'owner';
  const ctx: ClientExecContext = { shopId, uid: user.uid, role: activeRole, source: 'ui' };

  const [
    locs,
    allSkus,
    allBalances,
    allParties,
    allCashflow,
    allRawLogs,
    allRawReceipts,
    allRawPending,
    currentAdminShopSnap,
  ] = await Promise.all([
    listShopSubcollection<{ name: string; isDefault: boolean }>(shopId, 'locations'),
    listShopSubcollection<{
      canonicalName: string;
      aliases: string[];
      baseUnit: string;
      unitMultipliers: Record<string, number>;
      lowStockThreshold: number;
      unitPriceInr?: number;
      createdAt?: unknown;
    }>(shopId, 'skus'),
    listShopSubcollection<{ skuId: string; locationId: string; baseQty: number }>(shopId, 'stock_balances'),
    listShopSubcollection<{
      name: string;
      partyType: string;
      phone?: string;
      currentBalanceInr: number;
    }>(shopId, 'parties'),
    listShopSubcollection<{
      partyId?: string;
      entryType: string;
      dueDate?: string;
      status: string;
    }>(shopId, 'cashflow_ledger'),
    listShopSubcollection<{
      skuName: string;
      locationName: string;
      deltaQty: number;
      spokenQty: number;
      unit: string;
      baseUnit: string;
      actionType: string;
      actorUid: string;
      actorRole: string;
      transferGroupId?: string;
      revertedTxId?: string;
      syncedToSheet: boolean;
      createdAtMs: number;
      createdAt: unknown;
    }>(shopId, 'inventory_ledger'),
    listShopSubcollection<{
      channel: string;
      recipient: string;
      messageText: string;
      relatedTxId?: string;
      createdAtMs: number;
      createdAt: unknown;
    }>(shopId, 'receipt_logs'),
    listShopSubcollection<{
      toolName: string;
      summaryHinglish: string;
      spokenReadback: string;
      payloadJson: Record<string, unknown>;
      status: 'pending' | 'confirmed' | 'cancelled' | 'expired';
      expiresAtMs: number;
      createdAt: unknown;
    }>(shopId, 'pending_confirmations'),
    getDoc(doc(firestore, 'shops', shopId, 'admin_shops', 'current_shop')).catch(() => null),
  ]);

  const adminStatus: AdminShopStatus =
    currentAdminShopSnap?.exists() && currentAdminShopSnap.data()?.status === 'paused'
      ? 'paused'
      : 'active';

  const rawLogs = [...allRawLogs]
    .sort((a, b) => Number(b.createdAtMs) - Number(a.createdAtMs))
    .slice(0, 40);
  const rawReceipts = [...allRawReceipts]
    .sort((a, b) => Number(b.createdAtMs) - Number(a.createdAtMs))
    .slice(0, 15);
  const rawPending = allRawPending.filter((p) => p.status === 'pending');

  const sortedLocs = [...locs].sort(
    (a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name)
  );
  const balLookup = new Map(allBalances.map((b) => [`${b.skuId}:${b.locationId}`, Number(b.baseQty)]));

  const skuDtos: StockSkuDTO[] = allSkus
    .sort((a, b) => a.canonicalName.localeCompare(b.canonicalName))
    .map((sku) => {
      const threshold = Number(sku.lowStockThreshold);
      let totalBaseQty = 0;
      const cells = sortedLocs.map((loc) => {
        const qty = balLookup.get(`${sku.id}:${loc.id}`) ?? 0;
        totalBaseQty += qty;
        return {
          locationId: loc.id,
          locationName: loc.name,
          baseQty: qty,
          status: computeStockStatus(qty, threshold),
        };
      });
      return {
        id: sku.id,
        canonicalName: sku.canonicalName,
        aliases: sku.aliases || [],
        baseUnit: sku.baseUnit,
        unitMultipliers: sku.unitMultipliers || {},
        lowStockThreshold: threshold,
        unitPriceInr: typeof sku.unitPriceInr === 'number' ? sku.unitPriceInr : null,
        totalBaseQty,
        locations: cells,
      };
    });

  const revertedSet = new Set(rawLogs.map((l) => l.revertedTxId).filter(Boolean));
  const nowMs = Date.now();
  const voiceLogs: VoiceLogRowDTO[] = rawLogs.map((r) => {
    const ageSec = (nowMs - Number(r.createdAtMs)) / 1000;
    const canUndo =
      r.actionType !== 'undo_reversal' &&
      !revertedSet.has(r.id) &&
      ageSec <= UNDO_WINDOW_SECONDS &&
      (activeRole === 'owner' || r.actorUid === user.uid);
    return {
      txId: r.id,
      transferGroupId: r.transferGroupId || null,
      revertedTxId: r.revertedTxId || null,
      skuName: r.skuName,
      locationName: r.locationName,
      deltaQty: Number(r.deltaQty),
      spokenQty: Number(r.spokenQty),
      unit: r.unit,
      baseUnit: r.baseUnit,
      actionType: r.actionType,
      actorRole: r.actorRole,
      syncedToSheet: Boolean(r.syncedToSheet),
      createdAt: tsToIso(r.createdAt),
      canUndo,
    };
  });

  const unsyncedCount = allRawLogs.filter((l) => !l.syncedToSheet).length;
  const activePending = rawPending.find((p) => Number(p.expiresAtMs) > nowMs) || null;

  let salesSummary: SalesSummaryDTO | null = null;
  let cashflowBriefing: CashflowBriefingDTO | null = null;
  if (activeRole === 'owner') {
    [salesSummary, cashflowBriefing] = await Promise.all([
      getSalesSummaryTool(ctx, { period: 'this_week', comparePrevious: true }),
      getCashflowBriefingTool(ctx, { payableHorizonHours: 48 }),
    ]);
  }

  return {
    shop: {
      id: shopId,
      name: String(shopData.name),
      ownerPhone: String(shopData.ownerPhone),
      sheetId: shopData.sheetId ? String(shopData.sheetId) : null,
      sheetTitle: shopData.sheetTitle ? String(shopData.sheetTitle) : null,
      morningBriefingTime: String(shopData.morningBriefingTime),
      eveningBriefingTime: String(shopData.eveningBriefingTime),
      morningRoutineEnabled: Boolean(shopData.morningRoutineEnabled),
      eveningRoutineEnabled: Boolean(shopData.eveningRoutineEnabled),
      adminStatus,
    },
    user: {
      uid: user.uid,
      email: String(shopData.email),
      name: String(shopData.ownerName),
      activeRole,
    },
    locations: sortedLocs.map((l) => ({ id: l.id, name: l.name, isDefault: Boolean(l.isDefault) })),
    skus: skuDtos,
    parties: (() => {
      const todayStr = new Date().toISOString().slice(0, 10);
      const earliestDueByParty = new Map<string, string>();
      for (const cf of allCashflow) {
        if (cf.entryType === 'receivable' && cf.status === 'open' && cf.partyId && cf.dueDate) {
          const prev = earliestDueByParty.get(cf.partyId);
          if (!prev || cf.dueDate < prev) earliestDueByParty.set(cf.partyId, cf.dueDate);
        }
      }
      return allParties
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((p) => {
          const bal = Number(p.currentBalanceInr);
          const earliest = earliestDueByParty.get(p.id) || null;
          return {
            id: p.id,
            name: p.name,
            partyType: p.partyType,
            phone: p.phone || null,
            currentBalanceInr: bal,
            earliestDueDate: earliest,
            isOverdue: bal > 0 && Boolean(earliest && earliest < todayStr),
          };
        });
    })(),
    salesSummary,
    cashflowBriefing,
    voiceLogs,
    receiptLogs: rawReceipts.map((r) => ({
      id: r.id,
      channel: r.channel,
      recipient: r.recipient,
      messageText: r.messageText,
      relatedTxId: r.relatedTxId || null,
      createdAt: tsToIso(r.createdAt),
    })),
    pendingConfirmation: activePending
      ? {
          id: activePending.id,
          toolName: activePending.toolName,
          summaryHinglish: activePending.summaryHinglish,
          spokenReadback: activePending.spokenReadback,
          payloadJson: activePending.payloadJson,
          status: activePending.status,
          promptedAt: tsToIso(activePending.createdAt),
          expiresAt: new Date(Number(activePending.expiresAtMs)).toISOString(),
        }
      : null,
    unsyncedCount,
  };
}

async function resolveSkuTool(
  ctx: ClientExecContext,
  args: { spokenQuery: string; spokenUnit?: string | null; limit?: number }
) {
  enforceRbac(ctx.role, 'resolve_sku');
  const allSkus = await listShopSubcollection<{
    canonicalName: string;
    aliases: string[];
    baseUnit: string;
    unitMultipliers: Record<string, number>;
    unitPriceInr?: number;
  }>(ctx.shopId, 'skus');
  const lim = args.limit ?? 5;

  const scored = allSkus
    .map((sku) => {
      const names = [sku.canonicalName, ...(sku.aliases || [])];
      let bestScore = 0;
      let matchedAlias: string | null = null;
      for (const candidate of names) {
        const s = diceSimilarity(args.spokenQuery, candidate);
        if (s > bestScore) {
          bestScore = s;
          matchedAlias = candidate;
        }
      }
      const mults = sku.unitMultipliers || {};
      let resolvedUnit = sku.baseUnit;
      let resolvedMultiplier = 1;
      if (args.spokenUnit) {
        const norm = args.spokenUnit.trim().toLowerCase();
        for (const [k, v] of Object.entries(mults)) {
          if (k.toLowerCase() === norm || `${k.toLowerCase()}s` === norm) {
            resolvedUnit = k;
            resolvedMultiplier = Number(v);
            break;
          }
        }
      }
      return {
        skuId: sku.id,
        canonicalName: sku.canonicalName,
        matchedAlias,
        confidence: Number(bestScore.toFixed(3)),
        baseUnit: sku.baseUnit,
        unitMultipliers: mults,
        unitPriceInr: typeof sku.unitPriceInr === 'number' ? sku.unitPriceInr : null,
        resolvedUnit,
        resolvedMultiplier,
      };
    })
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, lim);

  if (scored.length === 0 || scored[0].confidence < 0.35) {
    return {
      query: args.spokenQuery,
      requiresDisambiguation: true,
      selectedSku: null,
      candidates: scored,
    };
  }

  const top = scored[0];
  const closeRunnerUp = scored.length > 1 && top.confidence - scored[1].confidence < 0.12;
  const requiresDisambiguation = top.confidence < SKU_DISAMBIGUATION_THRESHOLD || closeRunnerUp;

  return {
    query: args.spokenQuery,
    requiresDisambiguation,
    selectedSku: requiresDisambiguation ? null : top,
    candidates: scored,
  };
}

async function checkStockAllLocationsTool(ctx: ClientExecContext, args: { skuId: string }) {
  enforceRbac(ctx.role, 'check_stock_all_locations');
  const skuSnap = await getDoc(doc(firestore, 'shops', ctx.shopId, 'skus', args.skuId));
  if (!skuSnap.exists()) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: `Unknown skuId=${args.skuId}`,
      voiceHintHinglish: 'Yeh item catalog mein nahi mila.',
    });
  }
  const sku = skuSnap.data()!;
  const shopLocs = await listShopSubcollection<{ name: string; isDefault: boolean }>(ctx.shopId, 'locations');
  const allBalances = await listShopSubcollection<{ skuId: string; locationId: string; baseQty: number }>(
    ctx.shopId,
    'stock_balances'
  );
  const balances = allBalances.filter((b) => b.skuId === args.skuId);
  const balMap = new Map(balances.map((b) => [b.locationId, Number(b.baseQty)]));
  const threshold = Number(sku.lowStockThreshold);
  let totalBaseQty = 0;

  const locationItems = [...shopLocs]
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name))
    .map((loc) => {
      const qty = balMap.get(loc.id) ?? 0;
      totalBaseQty += qty;
      return {
        locationId: loc.id,
        locationName: loc.name,
        baseQty: qty,
        baseUnit: String(sku.baseUnit),
        lowStockThreshold: threshold,
        status: computeStockStatus(qty, threshold),
      };
    });

  return {
    skuId: args.skuId,
    canonicalName: String(sku.canonicalName),
    totalBaseQty,
    baseUnit: String(sku.baseUnit),
    locations: locationItems,
  };
}

async function resolvePartyStrict(shopId: string, partyId?: string | null, partyQuery?: string | null) {
  if (partyId) {
    const snap = await getDoc(doc(firestore, 'shops', shopId, 'parties', partyId));
    if (!snap.exists()) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: `Unknown partyId=${partyId}`,
        voiceHintHinglish: 'Yeh party database mein nahi mili.',
      });
    }
    return {
      id: snap.id,
      ...(snap.data() as { name: string; partyType: string; phone?: string; currentBalanceInr: number }),
    };
  }

  const cleaned = cleanPartyQuery(partyQuery || '');
  const allParties = await listShopSubcollection<{
    name: string;
    partyType: string;
    phone?: string;
    currentBalanceInr: number;
  }>(shopId, 'parties');
  const matches = allParties
    .map((p) => ({
      party: p,
      score: Math.max(
        diceSimilarity(cleaned, p.name),
        p.name.toLowerCase().includes(cleaned.toLowerCase()) ? 0.85 : 0
      ),
    }))
    .filter((m) => m.score >= 0.45)
    .sort((a, b) => b.score - a.score);

  if (matches.length === 0) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: `No party matching '${partyQuery}'`,
      voiceHintHinglish: `${partyQuery} naam ki koi party nahi mili.`,
    });
  }

  const top = matches[0];
  const ambiguous = matches.length > 1 && (top.score < 0.92 || top.score - matches[1].score < 0.12);
  if (ambiguous) {
    const candidates = matches.slice(0, 3).map((m) => ({
      partyId: m.party.id,
      name: m.party.name,
      currentBalanceInr: Number(m.party.currentBalanceInr),
    }));
    const names = candidates.map((c) => c.name).join(', ');
    throw new ClientGuardrailError({
      code: ERROR_CODES.DISAMBIGUATION_REQUIRED,
      message: `Multiple parties matched '${partyQuery}': ${names}`,
      voiceHintHinglish: `Kaunsi party — ${names}?`,
      details: { candidates },
    });
  }

  return top.party;
}

async function resolveLocationStrict(
  shopId: string,
  idOrName?: string | null
): Promise<{ id: string; name: string; isDefault: boolean }> {
  const raw = String(idOrName || '').trim();
  if (!raw) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: 'Missing locationId or branch name.',
      voiceHintHinglish: 'Yeh location store list mein nahi mili.',
    });
  }
  const directSnap = await getDoc(doc(firestore, 'shops', shopId, 'locations', raw));
  if (directSnap.exists()) {
    const d = directSnap.data() as { name: string; isDefault: boolean };
    return { id: directSnap.id, name: d.name, isDefault: Boolean(d.isDefault) };
  }
  const allLocs = await listShopSubcollection<{ name: string; isDefault: boolean }>(shopId, 'locations');
  const norm = raw.toLowerCase().replace(/[\s_-]+/g, '');
  const matched =
    allLocs.find((l) => l.name.toLowerCase().replace(/[\s_-]+/g, '') === norm) ||
    allLocs.find((l) => l.name.toLowerCase().includes(raw.toLowerCase()));
  if (!matched) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: `Unknown location=${raw}`,
      voiceHintHinglish: 'Yeh location store list mein nahi mili.',
    });
  }
  return { id: matched.id, name: matched.name, isDefault: Boolean(matched.isDefault) };
}

async function updateStockTool(
  ctx: ClientExecContext,
  args: {
    skuId: string;
    locationId: string;
    deltaQty: number;
    unit: string;
    actionType: 'add' | 'deduct';
    confirmation: { confirmedByUser: boolean; confirmationPromptedAt?: string | null };
    forceDuplicate?: boolean;
  }
) {
  enforceRbac(ctx.role, 'update_stock');
  enforceConfirmationWindow(args.confirmation);

  const [skuSnap, loc] = await Promise.all([
    getDoc(doc(firestore, 'shops', ctx.shopId, 'skus', args.skuId)),
    resolveLocationStrict(ctx.shopId, args.locationId),
  ]);
  if (!skuSnap.exists()) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: `Unknown skuId=${args.skuId}`,
      voiceHintHinglish: 'Yeh item catalog mein nahi mila.',
    });
  }

  const sku = skuSnap.data()!;
  const canonicalLocId = loc.id;
  const { unit: resolvedUnit, multiplier } = resolveUnitMultiplier(
    String(sku.baseUnit),
    (sku.unitMultipliers as Record<string, number>) || {},
    args.unit
  );
  const signedBaseDelta =
    args.actionType === 'deduct' ? -(args.deltaQty * multiplier) : args.deltaQty * multiplier;
  const idemKey = await sha256Hex(
    `${ctx.shopId}:${args.skuId}:${canonicalLocId}:${signedBaseDelta.toFixed(3)}:${args.actionType}`
  );

  if (!args.forceDuplicate) {
    const cutoffMs = Date.now() - WRITE_DEDUP_WINDOW_SECONDS * 1000;
    const allLedger = await listShopSubcollection<{
      idempotencyKey?: string;
      spokenQty: number;
      unit: string;
      actionType: string;
      createdAtMs: number;
    }>(ctx.shopId, 'inventory_ledger');
    const dup = allLedger
      .filter(
        (r) =>
          r.idempotencyKey === idemKey &&
          r.actionType !== 'undo_reversal' &&
          Number(r.createdAtMs) >= cutoffMs
      )
      .sort((a, b) => Number(b.createdAtMs) - Number(a.createdAtMs))[0];
    if (dup) {
      const secondsAgo = Math.max(1, Math.round((Date.now() - Number(dup.createdAtMs)) / 1000));
      throw new ClientGuardrailError({
        code: ERROR_CODES.DUPLICATE_WRITE_DETECTED,
        message: `Identical write detected ${secondsAgo}s ago.`,
        voiceHintHinglish: `${dup.spokenQty} ${dup.unit} abhi ${secondsAgo} second pehle add hua tha—ek aur baar add karoon?`,
        details: { previousTxId: dup.id, secondsAgo },
      });
    }
  }

  const balRef = doc(firestore, 'shops', ctx.shopId, 'stock_balances', `${args.skuId}_${canonicalLocId}`);
  const txId = crypto.randomUUID();
  const nowMs = Date.now();

  let newQty = 0;
  try {
    newQty = await runTransaction(firestore, async (tx) => {
      const balSnap = await tx.get(balRef);
      const currentQty = balSnap.exists() ? Number(balSnap.data().baseQty) : 0;
      const nextQty = currentQty + signedBaseDelta;
      if (nextQty < 0) {
        throw new ClientGuardrailError({
          code: ERROR_CODES.INSUFFICIENT_STOCK,
          message: `Insufficient stock at ${loc.name}: available=${currentQty}.`,
          voiceHintHinglish: `${loc.name} mein sirf ${currentQty} ${sku.baseUnit} available hai.`,
        });
      }

      if (balSnap.exists()) {
        tx.update(balRef, { baseQty: nextQty, updatedAt: serverTimestamp() });
      } else {
        tx.set(balRef, {
          shopId: ctx.shopId,
          skuId: args.skuId,
          locationId: canonicalLocId,
          baseQty: nextQty,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(doc(firestore, 'shops', ctx.shopId, 'inventory_ledger', txId), {
        shopId: ctx.shopId,
        skuId: args.skuId,
        skuName: String(sku.canonicalName),
        locationId: canonicalLocId,
        locationName: String(loc.name),
        deltaQty: signedBaseDelta,
        spokenQty: args.deltaQty,
        unit: resolvedUnit,
        baseUnit: String(sku.baseUnit),
        actionType: args.actionType,
        actorUid: ctx.uid,
        actorRole: ctx.role,
        idempotencyKey: idemKey,
        syncedToSheet: false,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      });

      const sign = args.actionType === 'add' ? '+' : '-';
      const receiptPreview = `VoiceMunim Update: ${sign}${args.deltaQty} ${resolvedUnit} (${sign}${Math.abs(signedBaseDelta)} ${sku.baseUnit}) | ${sku.canonicalName} at ${loc.name} · New Total: ${nextQty} ${sku.baseUnit}. Reply UNDO within 5 mins to revert.`;
      tx.set(doc(firestore, 'shops', ctx.shopId, 'receipt_logs', crypto.randomUUID()), {
        shopId: ctx.shopId,
        channel: 'whatsapp_preview',
        recipient: 'Shop Owner',
        messageText: receiptPreview,
        relatedTxId: txId,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      });

      return nextQty;
    });
  } catch (err) {
    if (err instanceof ClientGuardrailError) throw err;
    handleFirestoreError(err, OperationType.WRITE, `shops/${ctx.shopId}/stock_balances`);
  }

  const sign = args.actionType === 'add' ? '+' : '-';
  const receiptPreview = `VoiceMunim Update: ${sign}${args.deltaQty} ${resolvedUnit} (${sign}${Math.abs(signedBaseDelta)} ${sku.baseUnit}) | ${sku.canonicalName} at ${loc.name} · New Total: ${newQty} ${sku.baseUnit}.`;

  return {
    txId,
    skuId: args.skuId,
    canonicalName: String(sku.canonicalName),
    locationId: canonicalLocId,
    locationName: String(loc.name),
    spokenQty: args.deltaQty,
    spokenUnit: resolvedUnit,
    baseDeltaQty: signedBaseDelta,
    baseUnit: String(sku.baseUnit),
    newLocationBaseQty: newQty,
    undoDeadline: new Date(nowMs + UNDO_WINDOW_SECONDS * 1000).toISOString(),
    receiptPreview,
  };
}

async function transferStockTool(
  ctx: ClientExecContext,
  args: {
    skuId: string;
    sourceLocationId: string;
    destinationLocationId: string;
    qty: number;
    unit: string;
    confirmation: { confirmedByUser: boolean; confirmationPromptedAt?: string | null };
  }
) {
  enforceRbac(ctx.role, 'transfer_stock');
  enforceConfirmationWindow(args.confirmation);

  const skuSnap = await getDoc(doc(firestore, 'shops', ctx.shopId, 'skus', args.skuId));
  if (!skuSnap.exists()) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: `Unknown skuId=${args.skuId}`,
      voiceHintHinglish: 'Yeh item catalog mein nahi mila.',
    });
  }
  const sku = skuSnap.data()!;
  const { unit: resolvedUnit, multiplier } = resolveUnitMultiplier(
    String(sku.baseUnit),
    (sku.unitMultipliers as Record<string, number>) || {},
    args.unit
  );
  const baseQty = args.qty * multiplier;

  const shopLocs = await listShopSubcollection<{ name: string; isDefault: boolean }>(ctx.shopId, 'locations');
  const [srcLoc, dstLoc] = await Promise.all([
    resolveLocationStrict(ctx.shopId, args.sourceLocationId),
    resolveLocationStrict(ctx.shopId, args.destinationLocationId),
  ]);
  if (srcLoc.id === dstLoc.id) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Source and destination locations must be different.',
      voiceHintHinglish: 'Source aur destination branch alag honi chahiye.',
    });
  }

  const allBals = await listShopSubcollection<{ skuId: string; locationId: string; baseQty: number }>(
    ctx.shopId,
    'stock_balances'
  );
  const allBalsForSku = allBals.filter((b) => b.skuId === args.skuId);

  const transferGroupId = crypto.randomUUID();
  const txOutId = crypto.randomUUID();
  const txInId = crypto.randomUUID();
  const nowMs = Date.now();
  const keyOut = await sha256Hex(`${ctx.shopId}:${args.skuId}:${srcLoc.id}:${(-baseQty).toFixed(3)}:transfer_out`);
  const keyIn = await sha256Hex(`${ctx.shopId}:${args.skuId}:${dstLoc.id}:${baseQty.toFixed(3)}:transfer_in`);

  const srcBalRef = doc(firestore, 'shops', ctx.shopId, 'stock_balances', `${args.skuId}_${srcLoc.id}`);
  const dstBalRef = doc(firestore, 'shops', ctx.shopId, 'stock_balances', `${args.skuId}_${dstLoc.id}`);

  try {
    return await runTransaction(firestore, async (tx) => {
      const [srcSnap, dstSnap] = await Promise.all([tx.get(srcBalRef), tx.get(dstBalRef)]);
      const srcQty = srcSnap.exists() ? Number(srcSnap.data().baseQty) : 0;
      const dstQty = dstSnap.exists() ? Number(dstSnap.data().baseQty) : 0;

      if (srcQty < baseQty) {
        const alternatives = shopLocs
          .filter((l) => l.id !== srcLoc.id && l.id !== dstLoc.id)
          .map((l) => {
            const avail = Number(allBalsForSku.find((b) => b.locationId === l.id)?.baseQty ?? 0);
            return {
              locationId: l.id,
              locationName: l.name,
              availableBaseQty: avail,
              canFulfillFullRequest: avail >= baseQty,
            };
          })
          .sort((a, b) => b.availableBaseQty - a.availableBaseQty);
        const bestAlt = alternatives.find((a) => a.canFulfillFullRequest);
        const hint = bestAlt
          ? ` Par ${bestAlt.locationName} mein ${bestAlt.availableBaseQty} ${sku.baseUnit} hain—kya ${bestAlt.locationName} se transfer karoon?`
          : '';
        throw new ClientGuardrailError({
          code: ERROR_CODES.INSUFFICIENT_STOCK,
          message: `${srcLoc.name} has ${srcQty} ${sku.baseUnit}, requested ${baseQty}.`,
          voiceHintHinglish: `${srcLoc.name} mein sirf ${srcQty} ${sku.baseUnit} bache hain.${hint}`,
          details: { availableAtSource: srcQty, alternatives },
        });
      }

      const newSrcQty = srcQty - baseQty;
      const newDstQty = dstQty + baseQty;

      if (srcSnap.exists()) tx.update(srcBalRef, { baseQty: newSrcQty, updatedAt: serverTimestamp() });
      else tx.set(srcBalRef, { shopId: ctx.shopId, skuId: args.skuId, locationId: srcLoc.id, baseQty: newSrcQty, updatedAt: serverTimestamp() });

      if (dstSnap.exists()) tx.update(dstBalRef, { baseQty: newDstQty, updatedAt: serverTimestamp() });
      else tx.set(dstBalRef, { shopId: ctx.shopId, skuId: args.skuId, locationId: dstLoc.id, baseQty: newDstQty, updatedAt: serverTimestamp() });

      tx.set(doc(firestore, 'shops', ctx.shopId, 'inventory_ledger', txOutId), {
        shopId: ctx.shopId,
        skuId: args.skuId,
        skuName: String(sku.canonicalName),
        locationId: srcLoc.id,
        locationName: srcLoc.name,
        deltaQty: -baseQty,
        spokenQty: args.qty,
        unit: resolvedUnit,
        baseUnit: String(sku.baseUnit),
        actionType: 'transfer_out',
        transferGroupId,
        actorUid: ctx.uid,
        actorRole: ctx.role,
        idempotencyKey: keyOut,
        syncedToSheet: false,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(firestore, 'shops', ctx.shopId, 'inventory_ledger', txInId), {
        shopId: ctx.shopId,
        skuId: args.skuId,
        skuName: String(sku.canonicalName),
        locationId: dstLoc.id,
        locationName: dstLoc.name,
        deltaQty: baseQty,
        spokenQty: args.qty,
        unit: resolvedUnit,
        baseUnit: String(sku.baseUnit),
        actionType: 'transfer_in',
        transferGroupId,
        actorUid: ctx.uid,
        actorRole: ctx.role,
        idempotencyKey: keyIn,
        syncedToSheet: false,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      });

      const receiptPreview = `VoiceMunim Transfer: ${args.qty} ${resolvedUnit} | ${sku.canonicalName} · ${srcLoc.name} (${newSrcQty}) -> ${dstLoc.name} (${newDstQty}).`;
      tx.set(doc(firestore, 'shops', ctx.shopId, 'receipt_logs', crypto.randomUUID()), {
        shopId: ctx.shopId,
        channel: 'whatsapp_preview',
        recipient: 'Shop Owner',
        messageText: receiptPreview,
        relatedTxId: txOutId,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      });

      return {
        transferGroupId,
        txOutId,
        txInId,
        skuId: args.skuId,
        canonicalName: String(sku.canonicalName),
        sourceLocationName: srcLoc.name,
        destinationLocationName: dstLoc.name,
        transferredBaseQty: baseQty,
        baseUnit: String(sku.baseUnit),
        sourceNewBaseQty: newSrcQty,
        destinationNewBaseQty: newDstQty,
        undoDeadline: new Date(nowMs + UNDO_WINDOW_SECONDS * 1000).toISOString(),
        receiptPreview,
      };
    });
  } catch (err) {
    if (err instanceof ClientGuardrailError) throw err;
    handleFirestoreError(err, OperationType.WRITE, `shops/${ctx.shopId}/stock_balances`);
  }
}

async function logUdhaarTransactionTool(
  ctx: ClientExecContext,
  args: {
    partyId?: string | null;
    partyQuery?: string | null;
    entryType: 'payment_received' | 'new_credit_given' | 'payable_paid';
    lines: Array<{ amountInr: number; paymentMode: 'cash' | 'upi' | 'credit_note'; note?: string | null }>;
    confirmation: { confirmedByUser: boolean; confirmationPromptedAt?: string | null };
  }
) {
  enforceRbac(ctx.role, 'log_udhaar_transaction');
  enforceConfirmationWindow(args.confirmation);

  const party = await resolvePartyStrict(ctx.shopId, args.partyId, args.partyQuery);
  const partyRef = doc(firestore, 'shops', ctx.shopId, 'parties', party.id);

  try {
    return await runTransaction(firestore, async (tx) => {
      const pSnap = await tx.get(partyRef);
      const prevBalance = Number(pSnap.data()!.currentBalanceInr);
      const totalLineAmount = args.lines.reduce((s, l) => s + Number(l.amountInr), 0);
      const isCredit = args.entryType === 'new_credit_given';
      const newBalance = isCredit ? prevBalance + totalLineAmount : prevBalance - totalLineAmount;

      const entryIds: string[] = [];
      for (const line of args.lines) {
        const entryId = crypto.randomUUID();
        entryIds.push(entryId);
        const docPayload: Record<string, unknown> = {
          shopId: ctx.shopId,
          partyId: party.id,
          partyName: party.name,
          entryType: args.entryType,
          category: line.paymentMode === 'credit_note' ? 'damaged_return' : 'udhaar',
          amountInr: Number(line.amountInr),
          status: 'logged',
          paymentMode: line.paymentMode,
          actorUid: ctx.uid,
          createdAt: serverTimestamp(),
        };
        if (line.note) docPayload.note = line.note;
        tx.set(doc(firestore, 'shops', ctx.shopId, 'cashflow_ledger', entryId), docPayload);
      }

      tx.update(partyRef, { currentBalanceInr: newBalance });

      const breakdown = args.lines
        .map((l) => `Rs.${l.amountInr} (${l.paymentMode.replace('_', ' ')})`)
        .join(', ');
      const receiptPreview = `Udhaar Update | ${party.name}: ${breakdown}. Remaining Balance: Rs.${newBalance}.`;

      tx.set(doc(firestore, 'shops', ctx.shopId, 'receipt_logs', crypto.randomUUID()), {
        shopId: ctx.shopId,
        channel: 'whatsapp_preview',
        recipient: party.phone || party.name,
        messageText: receiptPreview,
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
      });

      return {
        entryIds,
        partyId: party.id,
        partyName: party.name,
        totalSettledInr: totalLineAmount,
        previousBalanceInr: prevBalance,
        remainingBalanceInr: newBalance,
        receiptPreview,
      };
    });
  } catch (err) {
    if (err instanceof ClientGuardrailError) throw err;
    handleFirestoreError(err, OperationType.WRITE, `shops/${ctx.shopId}/parties/${party.id}`);
  }
}

async function scheduleReminderTool(
  ctx: ClientExecContext,
  args: {
    partyId?: string | null;
    partyQuery?: string | null;
    customMessage?: string | null;
    confirmation: { confirmedByUser: boolean; confirmationPromptedAt?: string | null };
  }
) {
  enforceRbac(ctx.role, 'schedule_reminder');
  enforceConfirmationWindow(args.confirmation);

  const party = await resolvePartyStrict(ctx.shopId, args.partyId, args.partyQuery);
  const bal = Number(party.currentBalanceInr);
  const messageText =
    args.customMessage?.trim() ||
    `Namaste ${party.name}, aapka Rs.${bal} ka payment pending hai. Kripya jald settle karein. - Gupta Kirana (VoiceMunim)`;

  const reminderId = crypto.randomUUID();
  try {
    await setDoc(doc(firestore, 'shops', ctx.shopId, 'receipt_logs', reminderId), {
      shopId: ctx.shopId,
      channel: 'whatsapp_reminder',
      recipient: party.phone || party.name,
      messageText,
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `shops/${ctx.shopId}/receipt_logs`);
  }

  return {
    reminderId,
    partyId: party.id,
    partyName: party.name,
    amountDueInr: bal,
    channel: 'whatsapp',
    status: 'sent',
    messageText,
  };
}

export async function undoLastActionTool(
  ctx: ClientExecContext,
  args: { targetTxId?: string | null }
) {
  enforceRbac(ctx.role, 'undo_last_action');

  const allLedgerRows = await listShopSubcollection<{
    skuId: string;
    skuName: string;
    locationId: string;
    locationName: string;
    deltaQty: number;
    spokenQty: number;
    unit: string;
    baseUnit: string;
    actionType: string;
    actorUid: string;
    transferGroupId?: string;
    revertedTxId?: string;
    createdAtMs: number;
  }>(ctx.shopId, 'inventory_ledger');

  const recentRows = [...allLedgerRows]
    .sort((a, b) => Number(b.createdAtMs) - Number(a.createdAtMs))
    .slice(0, 40);

  const revertedSet = new Set(
    recentRows.filter((r) => r.actionType === 'undo_reversal' && r.revertedTxId).map((r) => r.revertedTxId!)
  );

  const target = recentRows.find((r) => {
    if (r.actionType === 'undo_reversal') return false;
    if (revertedSet.has(r.id)) return false;
    if (ctx.role === 'staff' && r.actorUid !== ctx.uid) return false;
    if (args.targetTxId) {
      return r.id === args.targetTxId || r.transferGroupId === args.targetTxId;
    }
    return true;
  });

  if (!target) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.NOTHING_TO_UNDO,
      message: 'No eligible recent transaction found to undo.',
      voiceHintHinglish: 'Undo karne ke liye koi recent entry nahi mili.',
    });
  }

  const ageSeconds = (Date.now() - Number(target.createdAtMs)) / 1000;
  if (ageSeconds > UNDO_WINDOW_SECONDS) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.UNDO_WINDOW_EXPIRED,
      message: `Transaction is ${Math.round(ageSeconds)}s old; voice undo limit is ${UNDO_WINDOW_SECONDS}s.`,
      voiceHintHinglish: '5 minute se zyada ho gaye hain, ab manual stock adjustment log karna hoga.',
    });
  }

  const rowsToRevert = target.transferGroupId
    ? recentRows.filter((r) => r.transferGroupId === target.transferGroupId)
    : [target];

  const nowMs = Date.now();
  try {
    return await runTransaction(firestore, async (tx) => {
      const balSnaps = await Promise.all(
        rowsToRevert.map((row) =>
          tx.get(doc(firestore, 'shops', ctx.shopId, 'stock_balances', `${row.skuId}_${row.locationId}`))
        )
      );

      const compensatingTxIds: string[] = [];
      for (let i = 0; i < rowsToRevert.length; i++) {
        const row = rowsToRevert[i];
        const compDelta = -Number(row.deltaQty);
        const balRef = doc(firestore, 'shops', ctx.shopId, 'stock_balances', `${row.skuId}_${row.locationId}`);
        const balSnap = balSnaps[i];
        if (balSnap.exists()) {
          const nextQty = Math.max(0, Number(balSnap.data().baseQty) + compDelta);
          tx.update(balRef, { baseQty: nextQty, updatedAt: serverTimestamp() });
        }

        const compTxId = crypto.randomUUID();
        compensatingTxIds.push(compTxId);
        tx.set(doc(firestore, 'shops', ctx.shopId, 'inventory_ledger', compTxId), {
          shopId: ctx.shopId,
          skuId: row.skuId,
          skuName: row.skuName,
          locationId: row.locationId,
          locationName: row.locationName,
          deltaQty: compDelta,
          spokenQty: Number(row.spokenQty),
          unit: row.unit,
          baseUnit: row.baseUnit,
          actionType: 'undo_reversal',
          revertedTxId: row.id,
          actorUid: ctx.uid,
          actorRole: ctx.role,
          idempotencyKey: `undo_${row.id}`,
          syncedToSheet: false,
          createdAtMs: nowMs,
          createdAt: serverTimestamp(),
        });
      }

      const summary = `Reverted ${target.spokenQty} ${target.unit} ${target.skuName} (${target.locationName})`;
      tx.set(doc(firestore, 'shops', ctx.shopId, 'receipt_logs', crypto.randomUUID()), {
        shopId: ctx.shopId,
        channel: 'whatsapp_preview',
        recipient: 'Shop Owner',
        messageText: `Undo Applied: ${summary}`,
        relatedTxId: target.id,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      });

      return {
        revertedTxId: target.id,
        compensatingTxIds,
        revertedActionSummary: summary,
      };
    });
  } catch (err) {
    if (err instanceof ClientGuardrailError) throw err;
    handleFirestoreError(err, OperationType.WRITE, `shops/${ctx.shopId}/inventory_ledger`);
  }
}

export async function buildClientReadback(
  ctx: ClientExecContext,
  toolName: ToolName,
  rawArgs: Record<string, unknown>
): Promise<{
  normalizedArgs: Record<string, unknown>;
  summaryHinglish: string;
  spokenReadback: string;
}> {
  if (toolName === 'update_stock') {
    const [skuSnap, loc] = await Promise.all([
      getDoc(doc(firestore, 'shops', ctx.shopId, 'skus', String(rawArgs.skuId))),
      resolveLocationStrict(ctx.shopId, String(rawArgs.locationId || '')),
    ]);
    if (!skuSnap.exists()) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: 'Unknown skuId.',
        voiceHintHinglish: 'Item database mein nahi mila.',
      });
    }
    const sku = skuSnap.data()!;
    const qty = Number(rawArgs.deltaQty);
    const { unit: resolvedUnit, multiplier } = resolveUnitMultiplier(
      String(sku.baseUnit),
      (sku.unitMultipliers as Record<string, number>) || {},
      String(rawArgs.unit || sku.baseUnit)
    );
    const baseTotal = qty * multiplier;
    const actionWord = rawArgs.actionType === 'deduct' ? 'minus' : 'add';
    const spaced = formatDigitSpacedNumber(qty);
    const summaryHinglish = `${actionWord === 'add' ? '+' : '-'}${qty} ${resolvedUnit} (${baseTotal} ${sku.baseUnit}) ${sku.canonicalName} · ${loc.name}`;
    const spokenReadback = `${loc.name} mein ${spaced} ${resolvedUnit} ${sku.canonicalName} (${baseTotal} ${sku.baseUnit}) ${actionWord} karoon?`;
    return {
      normalizedArgs: { ...rawArgs, locationId: loc.id, unit: resolvedUnit },
      summaryHinglish,
      spokenReadback,
    };
  }

  if (toolName === 'transfer_stock') {
    const [skuSnap, src, dst] = await Promise.all([
      getDoc(doc(firestore, 'shops', ctx.shopId, 'skus', String(rawArgs.skuId))),
      resolveLocationStrict(ctx.shopId, String(rawArgs.sourceLocationId || '')),
      resolveLocationStrict(ctx.shopId, String(rawArgs.destinationLocationId || '')),
    ]);
    if (!skuSnap.exists()) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: 'Invalid SKU for transfer.',
        voiceHintHinglish: 'Transfer ke liye item sahi nahi hai.',
      });
    }
    if (src.id === dst.id) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Source and destination locations must be different.',
        voiceHintHinglish: 'Source aur destination branch alag honi chahiye.',
      });
    }
    const sku = skuSnap.data()!;
    const qty = Number(rawArgs.qty);
    const { unit: resolvedUnit, multiplier } = resolveUnitMultiplier(
      String(sku.baseUnit),
      (sku.unitMultipliers as Record<string, number>) || {},
      String(rawArgs.unit || sku.baseUnit)
    );
    const baseTotal = qty * multiplier;
    const spaced = formatDigitSpacedNumber(qty);
    const summaryHinglish = `Transfer ${qty} ${resolvedUnit} (${baseTotal} ${sku.baseUnit}) ${sku.canonicalName} · ${src.name} -> ${dst.name}`;
    const spokenReadback = `${src.name} se ${dst.name} mein ${spaced} ${resolvedUnit} ${sku.canonicalName} bhej doon?`;
    return {
      normalizedArgs: {
        ...rawArgs,
        sourceLocationId: src.id,
        destinationLocationId: dst.id,
        unit: resolvedUnit,
      },
      summaryHinglish,
      spokenReadback,
    };
  }

  if (toolName === 'log_udhaar_transaction') {
    const party = await resolvePartyStrict(
      ctx.shopId,
      rawArgs.partyId as string | null,
      rawArgs.partyQuery as string | null
    );
    const lines = Array.isArray(rawArgs.lines)
      ? (rawArgs.lines as Array<{ amountInr: number; paymentMode: string }>)
      : [];
    const total = lines.reduce((s, l) => s + Number(l.amountInr), 0);
    const breakdown = lines
      .map((l) => `${formatDigitSpacedNumber(Number(l.amountInr))} ${l.paymentMode.replace('_', ' ')}`)
      .join(', ');
    const summaryHinglish = `${party.name}: Rs.${total.toLocaleString('en-IN')} (${lines.map((l) => l.paymentMode).join(' + ')})`;
    const spokenReadback = `${party.name} ke liye Rs.${formatDigitSpacedNumber(total)} (${breakdown}) entry save karoon?`;
    return { normalizedArgs: { ...rawArgs, partyId: party.id }, summaryHinglish, spokenReadback };
  }

  const party = await resolvePartyStrict(
    ctx.shopId,
    rawArgs.partyId as string | null,
    rawArgs.partyQuery as string | null
  );
  const bal = Number(party.currentBalanceInr);
  const summaryHinglish = `WhatsApp Reminder -> ${party.name} (Rs.${bal.toLocaleString('en-IN')} due)`;
  const spokenReadback = `${party.name} ko Rs.${formatDigitSpacedNumber(bal)} ka WhatsApp reminder bhej doon?`;
  return { normalizedArgs: { ...rawArgs, partyId: party.id }, summaryHinglish, spokenReadback };
}

export async function stageClientConfirmation(
  ctx: ClientExecContext,
  toolName: ToolName,
  payloadJson: Record<string, unknown>,
  summaryHinglish: string,
  spokenReadback: string
): Promise<PendingConfirmationDTO> {
  enforceRbac(ctx.role, toolName);
  const nowMs = Date.now();
  const expiresAtMs = nowMs + CONFIRMATION_TTL_SECONDS * 1000;
  const allPending = await listShopSubcollection<{ status: string }>(
    ctx.shopId,
    'pending_confirmations'
  );
  const oldPending = allPending.filter((p) => p.status === 'pending');
  if (oldPending.length > 0) {
    const b = writeBatch(firestore);
    for (const p of oldPending) {
      b.update(doc(firestore, 'shops', ctx.shopId, 'pending_confirmations', p.id), {
        status: 'expired',
        updatedAt: serverTimestamp(),
      });
    }
    await b.commit();
  }

  const confId = crypto.randomUUID();
  try {
    await setDoc(doc(firestore, 'shops', ctx.shopId, 'pending_confirmations', confId), {
      shopId: ctx.shopId,
      actorUid: ctx.uid,
      toolName,
      summaryHinglish: summaryHinglish.slice(0, 300),
      spokenReadback: spokenReadback.slice(0, 400),
      payloadJson,
      status: 'pending',
      expiresAtMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `shops/${ctx.shopId}/pending_confirmations/${confId}`);
  }

  return {
    id: confId,
    toolName,
    summaryHinglish,
    spokenReadback,
    payloadJson,
    status: 'pending',
    promptedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(expiresAtMs).toISOString(),
  };
}

export async function dispatchClientTool(
  ctx: ClientExecContext,
  toolName: string,
  rawArgs: Record<string, unknown>
): Promise<Record<string, unknown>> {
  enforceRbac(ctx.role, toolName);
  const spec = TOOL_REGISTRY[toolName as ToolName];
  const parsed = spec.inputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: parsed.error.issues.map((i) => i.message).join('; '),
      voiceHintHinglish: 'Input details sahi format mein nahi hain.',
    });
  }
  const data = parsed.data as any;
  switch (toolName as ToolName) {
    case 'resolve_sku':
      return resolveSkuTool(ctx, data);
    case 'check_stock_all_locations':
      return checkStockAllLocationsTool(ctx, data);
    case 'update_stock':
      return updateStockTool(ctx, data);
    case 'transfer_stock':
      return transferStockTool(ctx, data);
    case 'get_sales_summary':
      return getSalesSummaryTool(ctx, data) as unknown as Promise<Record<string, unknown>>;
    case 'get_cashflow_briefing':
      return getCashflowBriefingTool(ctx, data) as unknown as Promise<Record<string, unknown>>;
    case 'log_udhaar_transaction':
      return logUdhaarTransactionTool(ctx, data);
    case 'schedule_reminder':
      return scheduleReminderTool(ctx, data);
    case 'undo_last_action':
      return undoLastActionTool(ctx, data);
  }
}

export async function confirmClientAction(
  ctx: ClientExecContext,
  confirmationId: string,
  forceDuplicate = false
) {
  const confRef = doc(firestore, 'shops', ctx.shopId, 'pending_confirmations', confirmationId);
  let snap;
  try {
    snap = await getDoc(confRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `shops/${ctx.shopId}/pending_confirmations/${confirmationId}`);
  }
  if (!snap.exists() || snap.data()!.status !== 'pending') {
    throw new ClientGuardrailError({
      code: ERROR_CODES.CONFIRMATION_EXPIRED,
      message: 'Pending confirmation not found or already closed.',
      voiceHintHinglish: 'Yeh confirmation ab active nahi hai, dobara bolen.',
    });
  }

  const row = snap.data()!;
  if (Date.now() > Number(row.expiresAtMs)) {
    await updateDoc(confRef, { status: 'expired', updatedAt: serverTimestamp() });
    throw new ClientGuardrailError({
      code: ERROR_CODES.CONFIRMATION_EXPIRED,
      message: 'Confirmation window (25s) expired.',
      voiceHintHinglish: '25 second ka time nikal gaya, dobara confirm karein.',
    });
  }

  const enrichedPayload = {
    ...(row.payloadJson as Record<string, unknown>),
    forceDuplicate,
    confirmation: {
      confirmedByUser: true,
      confirmationPromptedAt: tsToIso(row.createdAt),
      confirmationId,
    },
  };

  const result = await dispatchClientTool(ctx, String(row.toolName), enrichedPayload);
  try {
    await updateDoc(confRef, { status: 'confirmed', updatedAt: serverTimestamp() });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shops/${ctx.shopId}/pending_confirmations/${confirmationId}`);
  }
  return { toolName: String(row.toolName), result };
}

export async function cancelClientAction(ctx: ClientExecContext, confirmationId: string): Promise<void> {
  const confRef = doc(firestore, 'shops', ctx.shopId, 'pending_confirmations', confirmationId);
  try {
    const snap = await getDoc(confRef);
    if (snap.exists() && snap.data()!.status === 'pending') {
      await updateDoc(confRef, { status: 'cancelled', updatedAt: serverTimestamp() });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shops/${ctx.shopId}/pending_confirmations/${confirmationId}`);
  }
}

export async function executeGeminiToolCallOnClient(
  ctx: ClientExecContext,
  name: string,
  args: Record<string, unknown>,
  onUiEvent?: (ev: { type: string; payload: unknown }) => void
): Promise<Record<string, unknown>> {
  try {
    if (name === 'confirm_pending_action') {
      const confId = String(args.confirmationId || '');
      const out = await confirmClientAction(ctx, confId, Boolean(args.forceDuplicate));
      onUiEvent?.({ type: 'state:updated', payload: out });
      return { ok: true, ...out };
    }
    if (name === 'cancel_pending_action') {
      const confId = String(args.confirmationId || '');
      await cancelClientAction(ctx, confId);
      onUiEvent?.({ type: 'confirmation:cancelled', payload: { confirmationId: confId } });
      return { ok: true, cancelled: true };
    }

    const spec = TOOL_REGISTRY[name as ToolName];
    if (!spec) {
      return {
        ok: false,
        error: { code: ERROR_CODES.VALIDATION_ERROR, voiceHintHinglish: 'Yeh tool valid nahi hai.' },
      };
    }

    if (spec.requiresConfirmation && args.confirmedByUser !== true) {
      enforceRbac(ctx.role, name);
      const { normalizedArgs, summaryHinglish, spokenReadback } = await buildClientReadback(
        ctx,
        name as ToolName,
        args
      );
      const staged = await stageClientConfirmation(
        ctx,
        name as ToolName,
        normalizedArgs,
        summaryHinglish,
        spokenReadback
      );
      onUiEvent?.({ type: 'confirmation:pending', payload: staged });
      return {
        ok: true,
        status: 'PENDING_CONFIRMATION',
        confirmationId: staged.id,
        expiresInSeconds: CONFIRMATION_TTL_SECONDS,
        spokenReadback: staged.spokenReadback,
      };
    }

    const normalizedForDispatch = spec.requiresConfirmation
      ? {
          ...args,
          confirmation: {
            confirmedByUser: Boolean(args.confirmedByUser),
            confirmationPromptedAt: new Date().toISOString(),
          },
        }
      : args;

    const result = await dispatchClientTool(ctx, name, normalizedForDispatch);
    if (spec.executionMode === 'BLOCKING') {
      onUiEvent?.({ type: 'state:updated', payload: { toolName: name, result } });
    }
    return { ok: true, result };
  } catch (err) {
    if (err instanceof ClientGuardrailError) {
      return { ok: false, error: err.toolError };
    }
    console.error(`Client tool ${name} error:`, err);
    return {
      ok: false,
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: err instanceof Error ? err.message : 'Internal tool error',
        voiceHintHinglish: 'Abhi request process karne mein dikkat aayi, kripya dobara try karein.',
      },
    };
  }
}

export interface ExcelImportInput {
  fileName: string;
  skus: Array<{
    canonicalName: string;
    aliases: string[];
    baseUnit: string;
    unitMultipliers: Record<string, number>;
    lowStockThreshold: number;
    unitPriceInr?: number;
  }>;
  inventoryRows: Array<{
    skuName: string;
    locationName: string;
    qty: number;
    baseUnit?: string;
    unitPriceInr?: number;
    lowStockThreshold?: number;
    aliases?: string[];
  }>;
  salesRows: Array<{
    skuName: string;
    qtyBase: number;
    totalAmountInr: number;
    paymentMode: 'cash' | 'upi' | 'credit';
    soldAtMs: number;
  }>;
  udhaarRows: Array<{
    partyName: string;
    partyType: 'customer' | 'supplier';
    phone?: string;
    balanceInr: number;
    dueDate?: string;
    entryType: 'receivable' | 'payable';
  }>;
}

export interface ExcelImportResult {
  skusUpserted: number;
  balancesUpdated: number;
  salesImported: number;
  partiesUpserted: number;
  summaryText: string;
}

export async function importExcelDataToFirestore(
  shopId: string,
  uid: string,
  input: ExcelImportInput
): Promise<ExcelImportResult> {
  const [existingLocs, existingSkus, existingBalances, existingParties] = await Promise.all([
    listShopSubcollection<{ name: string; isDefault: boolean }>(shopId, 'locations'),
    listShopSubcollection<{
      canonicalName: string;
      aliases: string[];
      baseUnit: string;
      unitMultipliers: Record<string, number>;
      lowStockThreshold: number;
      unitPriceInr?: number;
      createdAt: unknown;
    }>(shopId, 'skus'),
    listShopSubcollection<{ skuId: string; locationId: string; baseQty: number }>(shopId, 'stock_balances'),
    listShopSubcollection<{ name: string; partyType: string; phone?: string; currentBalanceInr: number }>(
      shopId,
      'parties'
    ),
  ]);

  const ops: Array<(b: ReturnType<typeof writeBatch>) => void> = [];

  const locByKey = new Map(existingLocs.map((l) => [l.name.toLowerCase().replace(/\s+/g, ''), l]));
  const ensureLoc = (name: string) => {
    const clean = name.trim().slice(0, 80) || 'Main Store';
    const key = clean.toLowerCase().replace(/\s+/g, '');
    const found = locByKey.get(key);
    if (found) return found.id;
    const newId = crypto.randomUUID();
    const record = { id: newId, name: clean, isDefault: locByKey.size === 0 };
    locByKey.set(key, record);
    ops.push((b) =>
      b.set(doc(firestore, 'shops', shopId, 'locations', newId), {
        shopId,
        name: clean,
        isDefault: record.isDefault,
        createdAt: serverTimestamp(),
      })
    );
    return newId;
  };

  const skuByKey = new Map(existingSkus.map((s) => [s.canonicalName.toLowerCase().trim(), s]));
  let skusUpserted = 0;

  const ensureSku = (spec: {
    canonicalName: string;
    aliases?: string[];
    baseUnit?: string;
    unitMultipliers?: Record<string, number>;
    lowStockThreshold?: number;
    unitPriceInr?: number;
  }): string => {
    const cleanName = spec.canonicalName.trim().slice(0, 150);
    const key = cleanName.toLowerCase();
    const existing = skuByKey.get(key);
    if (existing) {
      const nextAliases = Array.from(
        new Set([...(existing.aliases || []), ...(spec.aliases || []), cleanName.toLowerCase()])
      )
        .filter(Boolean)
        .slice(0, 10);
      const mergedPrice =
        typeof spec.unitPriceInr === 'number' && spec.unitPriceInr >= 0
          ? spec.unitPriceInr
          : existing.unitPriceInr;
      const mergedThreshold =
        typeof spec.lowStockThreshold === 'number' && spec.lowStockThreshold >= 0
          ? spec.lowStockThreshold
          : Number(existing.lowStockThreshold);

      const updatePayload: Record<string, unknown> = {
        aliases: nextAliases.length > 0 ? nextAliases : [key],
        lowStockThreshold: mergedThreshold,
      };
      if (typeof mergedPrice === 'number' && mergedPrice >= 0) {
        updatePayload.unitPriceInr = mergedPrice;
      }
      ops.push((b) => b.update(doc(firestore, 'shops', shopId, 'skus', existing.id), updatePayload));
      skusUpserted += 1;
      return existing.id;
    }

    const newId = crypto.randomUUID();
    const aliases = Array.from(new Set([key, ...(spec.aliases || [])]))
      .filter(Boolean)
      .slice(0, 10);
    const baseUnit = (spec.baseUnit || 'unit').trim().slice(0, 40) || 'unit';
    const threshold = Math.max(0, Number(spec.lowStockThreshold ?? 10));
    const unitMultipliers = spec.unitMultipliers || {};

    const createPayload: Record<string, unknown> = {
      shopId,
      canonicalName: cleanName,
      aliases: aliases.length > 0 ? aliases : [key],
      baseUnit,
      unitMultipliers,
      lowStockThreshold: threshold,
      createdAt: serverTimestamp(),
    };
    if (typeof spec.unitPriceInr === 'number' && spec.unitPriceInr >= 0) {
      createPayload.unitPriceInr = spec.unitPriceInr;
    }

    skuByKey.set(key, {
      id: newId,
      canonicalName: cleanName,
      aliases,
      baseUnit,
      unitMultipliers,
      lowStockThreshold: threshold,
      unitPriceInr: spec.unitPriceInr,
      createdAt: serverTimestamp(),
    });
    ops.push((b) => b.set(doc(firestore, 'shops', shopId, 'skus', newId), createPayload));
    skusUpserted += 1;
    return newId;
  };

  for (const s of input.skus) {
    ensureSku(s);
  }

  const existingBalSet = new Set(existingBalances.map((b) => `${b.skuId}_${b.locationId}`));
  let balancesUpdated = 0;
  for (const row of input.inventoryRows) {
    if (!row.skuName.trim()) continue;
    const skuId = ensureSku({
      canonicalName: row.skuName,
      aliases: row.aliases,
      baseUnit: row.baseUnit,
      lowStockThreshold: row.lowStockThreshold,
      unitPriceInr: row.unitPriceInr,
    });
    const locId = ensureLoc(row.locationName);
    const balId = `${skuId}_${locId}`;
    const qty = Math.max(0, Number(row.qty) || 0);
    const balRef = doc(firestore, 'shops', shopId, 'stock_balances', balId);

    if (existingBalSet.has(balId)) {
      ops.push((b) => b.update(balRef, { baseQty: qty, updatedAt: serverTimestamp() }));
    } else {
      existingBalSet.add(balId);
      ops.push((b) =>
        b.set(balRef, {
          shopId,
          skuId,
          locationId: locId,
          baseQty: qty,
          updatedAt: serverTimestamp(),
        })
      );
    }
    balancesUpdated += 1;
  }

  let salesImported = 0;
  for (const sale of input.salesRows) {
    if (!sale.skuName.trim()) continue;
    const skuId = ensureSku({ canonicalName: sale.skuName });
    const qtyBase = Math.max(1, Number(sale.qtyBase) || 1);
    const totalAmountInr = Math.max(0, Number(sale.totalAmountInr) || 0);
    ops.push((b) =>
      b.set(doc(firestore, 'shops', shopId, 'sales_ledger', crypto.randomUUID()), {
        shopId,
        skuId,
        qtyBase,
        totalAmountInr,
        paymentMode: sale.paymentMode,
        soldAtMs: sale.soldAtMs || Date.now(),
        createdAt: serverTimestamp(),
      })
    );
    salesImported += 1;
  }

  const partyByKey = new Map(existingParties.map((p) => [p.name.toLowerCase().trim(), p]));
  let partiesUpserted = 0;
  for (const p of input.udhaarRows) {
    const cleanName = p.partyName.trim().slice(0, 120);
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    const existing = partyByKey.get(key);
    let partyId: string;

    if (existing) {
      partyId = existing.id;
      const partyRef = doc(firestore, 'shops', shopId, 'parties', partyId);
      ops.push((b) => b.update(partyRef, { currentBalanceInr: Number(p.balanceInr) || 0 }));
    } else {
      partyId = crypto.randomUUID();
      const docPayload: Record<string, unknown> = {
        shopId,
        name: cleanName,
        partyType: p.partyType,
        currentBalanceInr: Number(p.balanceInr) || 0,
        createdAt: serverTimestamp(),
      };
      if (p.phone) docPayload.phone = p.phone.slice(0, 24);
      partyByKey.set(key, {
        id: partyId,
        name: cleanName,
        partyType: p.partyType,
        phone: p.phone,
        currentBalanceInr: Number(p.balanceInr) || 0,
      });
      ops.push((b) => b.set(doc(firestore, 'shops', shopId, 'parties', partyId), docPayload));
    }

    if (Number(p.balanceInr) > 0) {
      const cfPayload: Record<string, unknown> = {
        shopId,
        partyId,
        partyName: cleanName,
        entryType: p.entryType,
        category: p.entryType === 'payable' ? 'supplier_bill' : 'udhaar',
        amountInr: Number(p.balanceInr),
        status: 'open',
        actorUid: uid,
        createdAt: serverTimestamp(),
      };
      if (p.dueDate) cfPayload.dueDate = p.dueDate.slice(0, 20);
      ops.push((b) => b.set(doc(firestore, 'shops', shopId, 'cashflow_ledger', crypto.randomUUID()), cfPayload));
    }
    partiesUpserted += 1;
  }

  const parts: string[] = [];
  if (skusUpserted > 0) parts.push(`${skusUpserted} SKUs`);
  if (balancesUpdated > 0) parts.push(`${balancesUpdated} stock rows`);
  if (salesImported > 0) parts.push(`${salesImported} sales`);
  if (partiesUpserted > 0) parts.push(`${partiesUpserted} udhaar entries`);
  const summaryText = `Excel Import (${input.fileName}): ${parts.join(', ') || '0 rows'} synced to live store.`;

  ops.push((b) =>
    b.set(doc(firestore, 'shops', shopId, 'receipt_logs', crypto.randomUUID()), {
      shopId,
      channel: 'whatsapp_preview',
      recipient: 'Shop Owner',
      messageText: summaryText.slice(0, 400),
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    })
  );

  // Commit in chunks <= 350 operations per Firestore batch limit
  const CHUNK_SIZE = 350;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(firestore);
    const slice = ops.slice(i, i + CHUNK_SIZE);
    for (const apply of slice) {
      apply(batch);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `shops/${shopId}`);
    }
  }

  return {
    skusUpserted,
    balancesUpdated,
    salesImported,
    partiesUpserted,
    summaryText,
  };
}

export async function verifyAdminPinInFirestore(uid: string, pin: string): Promise<void> {
  const cleanPin = pin.trim();
  if (!cleanPin) {
    throw new Error('4-digit PIN daalein (Demo PIN: 1234)');
  }
  const shopPath = `shops/${uid}`;
  let snap;
  try {
    snap = await getDoc(doc(firestore, 'shops', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, shopPath);
  }
  if (!snap.exists()) {
    throw new Error('Shop profile not initialized.');
  }
  const shopData = snap.data();
  const hash = await sha256Hex(cleanPin);
  if (hash !== shopData.ownerPinHash) {
    throw new Error('Galat Admin PIN. Demo PIN: 1234');
  }
}

interface SeedAdminShopRow {
  shopId: string;
  tenantShopId: string;
  shopName: string;
  city: string;
  isCurrentShop: boolean;
  planTier: AdminPlanTier;
  planPriceInr: number;
  status: AdminShopStatus;
  voiceMinutesUsed: number;
  voiceMinutesLimit: number;
  toolCallsCount: number;
  whatsappReceiptsCount: number;
  estimatedApiCostInr: number;
}

function buildSeedAdminShops(
  shopId: string,
  currentShopName: string,
  totalReceiptsCount: number
): SeedAdminShopRow[] {
  const rows: Array<Omit<SeedAdminShopRow, 'shopId'>> = [
    {
      tenantShopId: 'current_shop',
      shopName: (currentShopName || 'Gupta Kirana & General Store').slice(0, 120),
      city: 'Pune, MH',
      isCurrentShop: true,
      planTier: 'pro',
      planPriceInr: ADMIN_PLAN_CONFIG.pro.priceInr,
      status: 'active',
      voiceMinutesUsed: 42.5,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.pro.voiceMinutesLimit,
      toolCallsCount: 18,
      whatsappReceiptsCount: Math.max(totalReceiptsCount, 6),
      estimatedApiCostInr: 31,
    },
    {
      tenantShopId: 'shop_annapurna',
      shopName: 'Annapurna Super Mart',
      city: 'Jaipur, RJ',
      isCurrentShop: false,
      planTier: 'starter',
      planPriceInr: ADMIN_PLAN_CONFIG.starter.priceInr,
      status: 'active',
      voiceMinutesUsed: 264,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.starter.voiceMinutesLimit,
      toolCallsCount: 142,
      whatsappReceiptsCount: 68,
      estimatedApiCostInr: 190,
    },
    {
      tenantShopId: 'shop_mahalaxmi',
      shopName: 'Mahalaxmi Provision Stores',
      city: 'Nashik, MH',
      isCurrentShop: false,
      planTier: 'trial',
      planPriceInr: ADMIN_PLAN_CONFIG.trial.priceInr,
      status: 'active',
      voiceMinutesUsed: 54,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.trial.voiceMinutesLimit,
      toolCallsCount: 39,
      whatsappReceiptsCount: 21,
      estimatedApiCostInr: 39,
    },
    {
      tenantShopId: 'shop_patel',
      shopName: 'Patel Gruh Udhyog & Kirana',
      city: 'Ahmedabad, GJ',
      isCurrentShop: false,
      planTier: 'pro',
      planPriceInr: ADMIN_PLAN_CONFIG.pro.priceInr,
      status: 'active',
      voiceMinutesUsed: 512,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.pro.voiceMinutesLimit,
      toolCallsCount: 295,
      whatsappReceiptsCount: 134,
      estimatedApiCostInr: 369,
    },
    {
      tenantShopId: 'shop_sri_balaji',
      shopName: 'Sri Balaji General Bazaar',
      city: 'Hyderabad, TS',
      isCurrentShop: false,
      planTier: 'starter',
      planPriceInr: ADMIN_PLAN_CONFIG.starter.priceInr,
      status: 'active',
      voiceMinutesUsed: 249,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.starter.voiceMinutesLimit,
      toolCallsCount: 118,
      whatsappReceiptsCount: 54,
      estimatedApiCostInr: 179,
    },
    {
      tenantShopId: 'shop_sharma_bhandar',
      shopName: 'Sharma Grain & Masala Bhandar',
      city: 'Lucknow, UP',
      isCurrentShop: false,
      planTier: 'trial',
      planPriceInr: ADMIN_PLAN_CONFIG.trial.priceInr,
      status: 'active',
      voiceMinutesUsed: 19,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.trial.voiceMinutesLimit,
      toolCallsCount: 11,
      whatsappReceiptsCount: 5,
      estimatedApiCostInr: 14,
    },
    {
      tenantShopId: 'shop_kaveri',
      shopName: 'Kaveri Daily Needs & Dairy',
      city: 'Bengaluru, KA',
      isCurrentShop: false,
      planTier: 'starter',
      planPriceInr: ADMIN_PLAN_CONFIG.starter.priceInr,
      status: 'paused',
      voiceMinutesUsed: 128,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.starter.voiceMinutesLimit,
      toolCallsCount: 64,
      whatsappReceiptsCount: 31,
      estimatedApiCostInr: 92,
    },
  ];
  return rows.map((row) => ({ ...row, shopId }));
}

function buildSeedIvrLogs(shopId: string, currentShopName: string): Array<{
  id: string;
  tenantShopId: string;
  shopName: string;
  actorRole: UserRole;
  language: string;
  durationSeconds: number;
  toolsTriggered: string[];
  guardrailStatus: IvrGuardrailStatus;
  transcriptLines: string[];
  hasSampleAudio: boolean;
  createdAtMs: number;
}> {
  const now = Date.now();
  const min = 60 * 1000;
  return [
    {
      id: 'seed_ivr_hi_1',
      tenantShopId: 'current_shop',
      shopName: (currentShopName || 'Gupta Kirana & General Store').slice(0, 120),
      actorRole: 'owner',
      language: 'Hindi',
      durationSeconds: 46,
      toolsTriggered: ['resolve_sku', 'update_stock'],
      guardrailStatus: 'normal',
      transcriptLines: [
        'User: गोदाम में 10 कार्टन फॉर्च्यून तेल जोड़ दो।',
        'VoiceMunim: Godown mein 1-0 carton Fortune Sunlite Refined Oil 1L (120 pouch) add karoon? Pakka batayein.',
        'User: हाँ पक्का कर दो।',
        'VoiceMunim: Save ho gaya! Godown mein ab Fortune Oil stock update ho chuka hai.',
      ],
      hasSampleAudio: true,
      createdAtMs: now - 25 * min,
    },
    {
      id: 'seed_ivr_mr_2',
      tenantShopId: 'shop_mahalaxmi',
      shopName: 'Mahalaxmi Provision Stores',
      actorRole: 'staff',
      language: 'Marathi',
      durationSeconds: 38,
      toolsTriggered: ['resolve_sku', 'check_stock_all_locations'],
      guardrailStatus: 'normal',
      transcriptLines: [
        'User: मेन स्टोअर आणि गोडाऊनमध्ये आशीर्वाद आटा किती आहे?',
        'VoiceMunim: Aashirvaad Atta 10kg चा स्टॉक: Main Store मध्ये 14 bag, Godown मध्ये 50 bag आणि Branch 2 मध्ये 3 bag उपलब्ध आहेत.',
      ],
      hasSampleAudio: true,
      createdAtMs: now - 95 * min,
    },
    {
      id: 'seed_ivr_gu_3',
      tenantShopId: 'shop_patel',
      shopName: 'Patel Gruh Udhyog & Kirana',
      actorRole: 'owner',
      language: 'Gujarati',
      durationSeconds: 54,
      toolsTriggered: ['get_cashflow_briefing', 'schedule_reminder'],
      guardrailStatus: 'normal',
      transcriptLines: [
        'User: શર્મા ટ્રેડર્સનું કેટલું ઉધાર બાકી છે અને રિમાઇન્ડર મોકલો.',
        'VoiceMunim: Sharma Traders પર ₹15,000 (1-5-0-0-0) બાકી છે. શું હું WhatsApp રિમાઇન્ડર મોકલું?',
        'User: હા મોકલી દો.',
        'VoiceMunim: WhatsApp પેમેન્ટ રિમાઇન્ડર Sharma Traders ને મોકલાઈ ગયું છે.',
      ],
      hasSampleAudio: true,
      createdAtMs: now - 3 * 60 * min,
    },
    {
      id: 'seed_ivr_te_4',
      tenantShopId: 'shop_sri_balaji',
      shopName: 'Sri Balaji General Bazaar',
      actorRole: 'staff',
      language: 'Telugu',
      durationSeconds: 21,
      toolsTriggered: [],
      guardrailStatus: 'out_of_scope_refused',
      transcriptLines: [
        'User: ఈరోజు ఇండియా క్రికెట్ మ్యాచ్ స్కోర్ ఎంత అయింది?',
        'VoiceMunim: క్షమించండి, నేను కేవలం మీ దుకాణం సేల్స్, స్టాక్ మరియు ఉధార్ ఖాతాలో మాత్రమే సహాయం చేయగలను. మీకు ఏదైనా ఐటమ్ స్టాక్ చెక్ చేయాలా?',
      ],
      hasSampleAudio: true,
      createdAtMs: now - 6 * 60 * min,
    },
    {
      id: 'seed_ivr_hi_5',
      tenantShopId: 'shop_annapurna',
      shopName: 'Annapurna Super Mart',
      actorRole: 'owner',
      language: 'Hindi',
      durationSeconds: 19,
      toolsTriggered: [],
      guardrailStatus: 'out_of_scope_refused',
      transcriptLines: [
        'User: कल जयपुर का मौसम कैसा रहेगा और कोई बढ़िया जोक सुनाओ।',
        'VoiceMunim: माफ़ कीजिए, मैं सिर्फ़ आपकी दुकान की बिक्री, स्टॉक, रीस्टॉकिंग और कैश फ्लो में मदद कर सकता हूँ। क्या आपको कोई स्टॉक या हिसाब चेक करना है?',
      ],
      hasSampleAudio: true,
      createdAtMs: now - 11 * 60 * min,
    },
  ];
}

export async function seedAndLoadAdminState(
  shopId: string,
  currentShopName: string,
  totalReceiptsCount: number
): Promise<{ shops: AdminShopDTO[]; ivrLogs: IvrLogDTO[] }> {
  const [existingShops, existingIvr] = await Promise.all([
    listShopSubcollection<{
      tenantShopId: string;
      shopName: string;
      city: string;
      isCurrentShop: boolean;
      planTier: AdminPlanTier;
      planPriceInr: number;
      status: AdminShopStatus;
      voiceMinutesUsed: number;
      voiceMinutesLimit: number;
      toolCallsCount: number;
      whatsappReceiptsCount: number;
      estimatedApiCostInr: number;
      createdAt: unknown;
      updatedAt: unknown;
    }>(shopId, 'admin_shops'),
    listShopSubcollection<{
      tenantShopId: string;
      shopName: string;
      actorRole: UserRole;
      language: string;
      durationSeconds: number;
      toolsTriggered: string[];
      guardrailStatus: IvrGuardrailStatus;
      transcriptLines: string[];
      audioDataUrl?: string;
      hasSampleAudio: boolean;
      createdAtMs: number;
      createdAt: unknown;
    }>(shopId, 'ivr_logs'),
  ]);

  const existingShopIds = new Set(existingShops.map((s) => s.id));
  const existingIvrIds = new Set(existingIvr.map((l) => l.id));
  const seedShops = buildSeedAdminShops(shopId, currentShopName, totalReceiptsCount);
  const seedLogs = buildSeedIvrLogs(shopId, currentShopName);

  const batch = writeBatch(firestore);
  let pendingWrites = 0;

  for (const s of seedShops) {
    if (!existingShopIds.has(s.tenantShopId)) {
      batch.set(doc(firestore, 'shops', shopId, 'admin_shops', s.tenantShopId), {
        ...s,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      pendingWrites += 1;
    }
  }

  for (const l of seedLogs) {
    if (!existingIvrIds.has(l.id)) {
      batch.set(doc(firestore, 'shops', shopId, 'ivr_logs', l.id), {
        shopId,
        tenantShopId: l.tenantShopId,
        shopName: l.shopName,
        actorRole: l.actorRole,
        language: l.language,
        durationSeconds: l.durationSeconds,
        toolsTriggered: l.toolsTriggered,
        guardrailStatus: l.guardrailStatus,
        transcriptLines: l.transcriptLines,
        hasSampleAudio: l.hasSampleAudio,
        createdAtMs: l.createdAtMs,
        createdAt: serverTimestamp(),
      });
      pendingWrites += 1;
    }
  }

  // Keep live shop name & receipt counter synced on current_shop if already seeded
  const existingCurrent = existingShops.find((s) => s.id === 'current_shop');
  if (existingCurrent) {
    const cleanName = (currentShopName || existingCurrent.shopName).slice(0, 120);
    const nextReceipts = Math.max(Number(existingCurrent.whatsappReceiptsCount), totalReceiptsCount);
    if (cleanName !== existingCurrent.shopName || nextReceipts !== existingCurrent.whatsappReceiptsCount) {
      batch.update(doc(firestore, 'shops', shopId, 'admin_shops', 'current_shop'), {
        shopName: cleanName,
        whatsappReceiptsCount: nextReceipts,
        updatedAt: serverTimestamp(),
      });
      pendingWrites += 1;
    }
  }

  if (pendingWrites > 0) {
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `shops/${shopId}/admin_shops`);
    }
  }

  const [finalShops, finalIvr] =
    pendingWrites > 0
      ? await Promise.all([
          listShopSubcollection<{
            tenantShopId: string;
            shopName: string;
            city: string;
            isCurrentShop: boolean;
            planTier: AdminPlanTier;
            planPriceInr: number;
            status: AdminShopStatus;
            voiceMinutesUsed: number;
            voiceMinutesLimit: number;
            toolCallsCount: number;
            whatsappReceiptsCount: number;
            estimatedApiCostInr: number;
            createdAt: unknown;
            updatedAt: unknown;
          }>(shopId, 'admin_shops'),
          listShopSubcollection<{
            tenantShopId: string;
            shopName: string;
            actorRole: UserRole;
            language: string;
            durationSeconds: number;
            toolsTriggered: string[];
            guardrailStatus: IvrGuardrailStatus;
            transcriptLines: string[];
            audioDataUrl?: string;
            hasSampleAudio: boolean;
            createdAtMs: number;
            createdAt: unknown;
          }>(shopId, 'ivr_logs'),
        ])
      : [existingShops, existingIvr];

  const shops: AdminShopDTO[] = finalShops
    .map((s) => ({
      id: s.id,
      tenantShopId: s.tenantShopId,
      shopName: s.shopName,
      city: s.city,
      isCurrentShop: Boolean(s.isCurrentShop),
      planTier: s.planTier,
      planPriceInr: Number(s.planPriceInr),
      status: s.status,
      voiceMinutesUsed: Number(s.voiceMinutesUsed),
      voiceMinutesLimit: Number(s.voiceMinutesLimit),
      toolCallsCount: Number(s.toolCallsCount),
      whatsappReceiptsCount: Number(s.whatsappReceiptsCount),
      estimatedApiCostInr: Number(s.estimatedApiCostInr),
      createdAt: tsToIso(s.createdAt),
      updatedAt: tsToIso(s.updatedAt),
    }))
    .sort((a, b) => Number(b.isCurrentShop) - Number(a.isCurrentShop) || b.voiceMinutesUsed - a.voiceMinutesUsed);

  const ivrLogs: IvrLogDTO[] = finalIvr
    .map((l) => ({
      id: l.id,
      tenantShopId: l.tenantShopId,
      shopName: l.shopName,
      actorRole: l.actorRole,
      language: l.language,
      durationSeconds: Number(l.durationSeconds),
      toolsTriggered: Array.isArray(l.toolsTriggered) ? l.toolsTriggered : [],
      guardrailStatus: l.guardrailStatus,
      transcriptLines: Array.isArray(l.transcriptLines) ? l.transcriptLines : [],
      audioDataUrl: l.audioDataUrl || null,
      hasSampleAudio: Boolean(l.hasSampleAudio),
      createdAtMs: Number(l.createdAtMs),
      createdAt: tsToIso(l.createdAt),
    }))
    .sort((a, b) => b.createdAtMs - a.createdAtMs);

  return { shops, ivrLogs };
}

export async function updateAdminShopPlan(
  shopId: string,
  tenantId: string,
  planTier: AdminPlanTier
): Promise<void> {
  const cfg = ADMIN_PLAN_CONFIG[planTier];
  const path = `shops/${shopId}/admin_shops/${tenantId}`;
  try {
    await updateDoc(doc(firestore, 'shops', shopId, 'admin_shops', tenantId), {
      planTier,
      planPriceInr: cfg.priceInr,
      voiceMinutesLimit: cfg.voiceMinutesLimit,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleAdminShopStatus(
  shopId: string,
  tenantId: string,
  nextStatus: AdminShopStatus
): Promise<void> {
  const path = `shops/${shopId}/admin_shops/${tenantId}`;
  try {
    await updateDoc(doc(firestore, 'shops', shopId, 'admin_shops', tenantId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function recordLiveIvrSession(
  shopId: string,
  input: {
    shopName: string;
    actorRole: UserRole;
    language: string;
    durationSeconds: number;
    toolsTriggered: string[];
    guardrailStatus: IvrGuardrailStatus;
    transcriptLines: string[];
    audioDataUrl: string | null;
    totalReceiptsCount: number;
  }
): Promise<void> {
  const cleanShopName = (input.shopName || 'Gupta Kirana & General Store').slice(0, 120);
  const logId = crypto.randomUUID();
  const durationSec = Math.max(1, Math.round(input.durationSeconds));
  const boundedTools = Array.from(new Set(input.toolsTriggered)).slice(0, 20);
  const boundedLines = input.transcriptLines
    .map((line) => line.trim().slice(0, 420))
    .filter(Boolean)
    .slice(0, 60);

  const logPayload: Record<string, unknown> = {
    shopId,
    tenantShopId: 'current_shop',
    shopName: cleanShopName,
    actorRole: input.actorRole,
    language: (input.language || 'Hinglish').slice(0, 40),
    durationSeconds: durationSec,
    toolsTriggered: boundedTools,
    guardrailStatus: input.guardrailStatus,
    transcriptLines: boundedLines.length > 0 ? boundedLines : ['Session recorded (no speech transcribed).'],
    hasSampleAudio: !input.audioDataUrl,
    createdAtMs: Date.now(),
    createdAt: serverTimestamp(),
  };
  if (input.audioDataUrl && input.audioDataUrl.length <= 450000) {
    logPayload.audioDataUrl = input.audioDataUrl;
  }

  const currentShopRef = doc(firestore, 'shops', shopId, 'admin_shops', 'current_shop');
  let currentSnap;
  try {
    currentSnap = await getDoc(currentShopRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `shops/${shopId}/admin_shops/current_shop`);
  }

  const addedMinutes = Math.max(0.1, Number((durationSec / 60).toFixed(1)));
  const addedCostInr = Math.max(0.2, Number((addedMinutes * 0.72).toFixed(2)));
  const batch = writeBatch(firestore);
  batch.set(doc(firestore, 'shops', shopId, 'ivr_logs', logId), logPayload);

  if (currentSnap.exists()) {
    const prev = currentSnap.data();
    batch.update(currentShopRef, {
      shopName: cleanShopName,
      voiceMinutesUsed: Number((Number(prev.voiceMinutesUsed || 0) + addedMinutes).toFixed(1)),
      toolCallsCount: Number(prev.toolCallsCount || 0) + input.toolsTriggered.length,
      whatsappReceiptsCount: Math.max(Number(prev.whatsappReceiptsCount || 0), input.totalReceiptsCount),
      estimatedApiCostInr: Number((Number(prev.estimatedApiCostInr || 0) + addedCostInr).toFixed(2)),
      updatedAt: serverTimestamp(),
    });
  } else {
    const seededCurrent = buildSeedAdminShops(shopId, cleanShopName, input.totalReceiptsCount)[0];
    batch.set(currentShopRef, {
      ...seededCurrent,
      voiceMinutesUsed: Number((seededCurrent.voiceMinutesUsed + addedMinutes).toFixed(1)),
      toolCallsCount: seededCurrent.toolCallsCount + input.toolsTriggered.length,
      estimatedApiCostInr: Number((seededCurrent.estimatedApiCostInr + addedCostInr).toFixed(2)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shops/${shopId}/ivr_logs/${logId}`);
  }
}
