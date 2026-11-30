import React, { useMemo, useRef, useState } from 'react';
import { Check, FileSpreadsheet, Upload, X } from 'lucide-react';
import {
  buildSingleSheetInventoryRows,
  parseExcelBuffer,
  type ParsedExcelWorkbook,
  type SingleSheetColumnMapping,
} from '../lib/excelImport';
import type { ExcelImportInput, ExcelImportResult } from '../lib/firestoreStore';
import { UI_COPY, type AppLang } from '../lib/i18n';

interface ExcelUploadModalProps {
  open: boolean;
  lang: AppLang;
  isJuryMode?: boolean;
  onClose: () => void;
  onImport: (payload: ExcelImportInput) => Promise<ExcelImportResult>;
}

export const ExcelUploadModal: React.FC<ExcelUploadModalProps> = ({
  open,
  lang,
  isJuryMode = false,
  onClose,
  onImport,
}) => {
  const copy = UI_COPY[lang].excelModal;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [parsed, setParsed] = useState<ParsedExcelWorkbook | null>(null);
  const [mapping, setMapping] = useState<SingleSheetColumnMapping | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const previewInventoryRows = useMemo(() => {
    if (!parsed) return [];
    if (parsed.mode === 'multi_tab') return parsed.inventoryRows;
    if (!mapping) return parsed.inventoryRows;
    return buildSingleSheetInventoryRows(parsed.rawRows, mapping);
  }, [parsed, mapping]);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError(null);
    try {
      const buf = await file.arrayBuffer();
      const result = parseExcelBuffer(buf, file.name);
      setParsed(result);
      setMapping(result.mode === 'single_sheet' ? result.detectedMapping : null);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Could not read Excel/CSV file.');
      setParsed(null);
    }
  };

  const resetModal = () => {
    setParsed(null);
    setMapping(null);
    setParseError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    onClose();
  };

  const handleConfirmImport = async () => {
    if (!parsed) return;
    setImporting(true);
    setParseError(null);
    try {
      await onImport({
        fileName: parsed.fileName,
        skus: parsed.skus,
        inventoryRows: previewInventoryRows,
        salesRows: parsed.salesRows,
        udhaarRows: parsed.udhaarRows,
      });
      resetModal();
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  const canImport =
    parsed !== null &&
    (parsed.skus.length > 0 ||
      previewInventoryRows.length > 0 ||
      parsed.salesRows.length > 0 ||
      parsed.udhaarRows.length > 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
      role="dialog"
      aria-label={copy.title}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 text-emerald-700 shrink-0" />
            <div>
              <h3 className="text-base font-bold text-slate-900">{copy.title}</h3>
              <p className="text-xs text-slate-500">{copy.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetModal}
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label={copy.cancelBtn}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {/* File Dropzone */}
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-[#FAF9F6] px-5 py-7 text-center transition-colors hover:border-slate-400 hover:bg-slate-100/70">
            <Upload className="h-7 w-7 text-slate-600" />
            <span className="mt-2 text-sm font-semibold text-slate-900">
              {parsed ? parsed.fileName : copy.dropTitle}
            </span>
            <span className="mt-1 text-xs text-slate-500">{copy.dropSub}</span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          {isJuryMode && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-200 bg-orange-50/70 px-3.5 py-2.5">
              <span className="text-xs font-semibold text-slate-800">
                No file handy? Load a sample Kirana stock sheet to test column mapping &amp; import:
              </span>
              <button
                type="button"
                onClick={() => {
                  const csv = [
                    'Item,Location,Qty,Price',
                    'Amul Gold Milk 1L,Main Store,48,68',
                    'MDH Garam Masala 100g,Godown,60,92',
                    'Kissan Tomato Ketchup 950g,Branch 2,18,135',
                  ].join('\n');
                  const buf = new TextEncoder().encode(csv).buffer;
                  const result = parseExcelBuffer(buf, 'jury_sample_kirana_stock.csv');
                  setParseError(null);
                  setParsed(result);
                  setMapping(result.mode === 'single_sheet' ? result.detectedMapping : null);
                }}
                className="min-h-[34px] rounded-lg bg-[#F97316] px-3 text-xs font-bold text-white hover:bg-orange-600 cursor-pointer"
              >
                Load Sample Sheet
              </button>
            </div>
          )}

          {parseError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
              {parseError}
            </div>
          )}

          {parsed && parsed.mode === 'multi_tab' && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  {copy.multiTabDetected}
                </span>
                <span className="font-mono text-xs text-emerald-700">
                  {parsed.matchedCanonicalTabs.join(' · ')}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-[11px] text-slate-500">SKU_Master</p>
                  <p className="mt-0.5 font-mono text-lg font-bold text-slate-900 tabular-nums">
                    {parsed.skus.length}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-[11px] text-slate-500">Inventory_Live</p>
                  <p className="mt-0.5 font-mono text-lg font-bold text-slate-900 tabular-nums">
                    {parsed.inventoryRows.length}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-[11px] text-slate-500">Sales_Ledger</p>
                  <p className="mt-0.5 font-mono text-lg font-bold text-slate-900 tabular-nums">
                    {parsed.salesRows.length}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-[11px] text-slate-500">Udhaar_Ledger</p>
                  <p className="mt-0.5 font-mono text-lg font-bold text-slate-900 tabular-nums">
                    {parsed.udhaarRows.length}
                  </p>
                </div>
              </div>
            </div>
          )}

          {parsed && parsed.mode === 'single_sheet' && mapping && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  {copy.autoDetected(parsed.rawRows.length)}
                </span>
                <span className="text-xs text-slate-500">{copy.sheetPrefix} {parsed.sheetNames[0]}</span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">{copy.itemCol}</label>
                  <select
                    value={mapping.productCol}
                    onChange={(e) => setMapping({ ...mapping, productCol: e.target.value })}
                    className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900"
                  >
                    <option value="">{copy.selectOpt}</option>
                    {parsed.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">{copy.qtyCol}</label>
                  <select
                    value={mapping.qtyCol}
                    onChange={(e) => setMapping({ ...mapping, qtyCol: e.target.value })}
                    className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900"
                  >
                    <option value="">0</option>
                    {parsed.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">{copy.priceCol}</label>
                  <select
                    value={mapping.priceCol}
                    onChange={(e) => setMapping({ ...mapping, priceCol: e.target.value })}
                    className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900"
                  >
                    <option value="">{copy.optionalOpt}</option>
                    {parsed.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">{copy.locationCol}</label>
                  <select
                    value={mapping.locationCol}
                    onChange={(e) => setMapping({ ...mapping, locationCol: e.target.value })}
                    className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900"
                  >
                    <option value="">Main Store</option>
                    {parsed.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Preview Table */}
          {parsed && (previewInventoryRows.length > 0 || parsed.skus.length > 0) && (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-semibold">{copy.thItem}</th>
                    <th className="px-3 py-2 font-semibold">{copy.thBranch}</th>
                    <th className="px-3 py-2 text-right font-semibold">{copy.thQty}</th>
                    <th className="px-3 py-2 text-right font-semibold">{copy.thPrice}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(previewInventoryRows.length > 0
                    ? previewInventoryRows.slice(0, 8).map((r, idx) => ({
                        key: `${r.skuName}-${r.locationName}-${idx}`,
                        name: r.skuName,
                        loc: r.locationName,
                        qty: `${r.qty} ${r.baseUnit || ''}`.trim(),
                        price: typeof r.unitPriceInr === 'number' ? `₹${r.unitPriceInr}` : '—',
                      }))
                    : parsed.skus.slice(0, 8).map((s, idx) => ({
                        key: `${s.canonicalName}-${idx}`,
                        name: s.canonicalName,
                        loc: 'Catalog',
                        qty: `Min ${s.lowStockThreshold} ${s.baseUnit}`,
                        price: typeof s.unitPriceInr === 'number' ? `₹${s.unitPriceInr}` : '—',
                      }))
                  ).map((row) => (
                    <tr key={row.key}>
                      <td className="px-3 py-2 font-medium text-slate-900">{row.name}</td>
                      <td className="px-3 py-2 text-slate-600">{row.loc}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900">{row.qty}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">{row.price}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={resetModal}
            className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            {copy.cancelBtn}
          </button>
          <button
            type="button"
            disabled={!canImport || importing}
            onClick={handleConfirmImport}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#F97316] px-5 text-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
          >
            <Check className="h-4 w-4 shrink-0" />
            <span>{importing ? copy.importingBtn : copy.importBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
