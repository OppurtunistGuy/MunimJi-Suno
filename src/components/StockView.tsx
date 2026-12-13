import React, { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Plus,
  Search,
} from 'lucide-react';
import { UI_COPY, type AppLang } from '../lib/i18n';
import { OWNER_UX_COPY } from '../lib/ownerUxCopy';
import { computeTransferPreview } from '../shared/counterResilience';
import type { ShopBootstrapDTO, StockSkuDTO } from '../shared/toolsContract';

interface StockViewProps {
  data: ShopBootstrapDTO;
  lang: AppLang;
  onStageConfirmation: (toolName: string, args: Record<string, unknown>) => Promise<void>;
  onOpenPinModal: () => void;
  delegateNoticeText?: string;
  onOpenPendingRequests?: () => void;
}

function StatusLabel({
  status,
  lang,
}: {
  status: 'in_stock' | 'low' | 'critical';
  lang: AppLang;
}) {
  const copy = UI_COPY[lang].stock;
  if (status === 'critical') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-[#DC2626]">
        <AlertOctagon className="h-3.5 w-3.5 shrink-0" />
        {copy.criticalBadge}
      </span>
    );
  }
  if (status === 'low') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        {copy.lowBadge}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#16A34A]">
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
      {copy.inStockBadge}
    </span>
  );
}

function qtyColorClass(status: 'in_stock' | 'low' | 'critical'): string {
  if (status === 'critical') return 'text-[#DC2626]';
  if (status === 'low') return 'text-amber-700';
  return 'text-[#16A34A]';
}

export const StockView: React.FC<StockViewProps> = ({
  data,
  lang,
  onStageConfirmation,
  onOpenPinModal,
  delegateNoticeText,
  onOpenPendingRequests,
}) => {
  const isDelegate = data.user.activeRole === 'delegate';
  const copy = UI_COPY[lang].stock;
  const uxCopy = OWNER_UX_COPY[lang];
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'alerts'>('all');
  const [adjustTarget, setAdjustTarget] = useState<StockSkuDTO | null>(null);
  const [transferTarget, setTransferTarget] = useState<StockSkuDTO | null>(null);

  const [locationId, setLocationId] = useState(data.locations[0]?.id || '');
  const [qty, setQty] = useState('10');
  const [unit, setUnit] = useState('');
  const [actionType, setActionType] = useState<'add' | 'deduct'>('add');

  const [srcLocId, setSrcLocId] = useState(data.locations[1]?.id || data.locations[0]?.id || '');
  const [dstLocId, setDstLocId] = useState(data.locations[0]?.id || '');

  const filteredSkus = data.skus.filter((sku) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      sku.canonicalName.toLowerCase().includes(q) ||
      sku.aliases.some((a) => a.toLowerCase().includes(q));
    if (!matchesSearch) return false;
    if (filterMode === 'alerts') {
      return sku.locations.some((l) => l.status === 'low' || l.status === 'critical');
    }
    return true;
  });

  const openAdjust = (sku: StockSkuDTO) => {
    setAdjustTarget(sku);
    setLocationId(data.locations[0]?.id || '');
    const firstAltUnit = Object.keys(sku.unitMultipliers)[0] || sku.baseUnit;
    setUnit(firstAltUnit);
    setQty('10');
    setActionType('add');
  };

  const openTransfer = (sku: StockSkuDTO) => {
    if (data.user.activeRole !== 'owner') {
      onOpenPinModal();
      return;
    }
    setTransferTarget(sku);
    const godown = data.locations.find((l) => l.name.toLowerCase().includes('godown'));
    const main = data.locations[0];
    setSrcLocId(godown?.id || main?.id || '');
    setDstLocId(data.locations[2]?.id || main?.id || '');
    setUnit(sku.baseUnit);
    setQty('10');
  };

  const submitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    await onStageConfirmation('update_stock', {
      skuId: adjustTarget.id,
      locationId,
      deltaQty: Number(qty),
      unit: unit || adjustTarget.baseUnit,
      actionType,
    });
    setAdjustTarget(null);
  };

  const submitTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferTarget) return;
    await onStageConfirmation('transfer_stock', {
      skuId: transferTarget.id,
      sourceLocationId: srcLocId,
      destinationLocationId: dstLocId,
      qty: Number(qty),
      unit: unit || transferTarget.baseUnit,
    });
    setTransferTarget(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-900 sm:text-lg">{copy.title}</h2>
          <p className="mt-0.5 truncate text-xs text-slate-500">
            {data.skus.length} {UI_COPY[lang].analytics.skusSuffix} · {data.locations.map((l) => l.name).join(' · ')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:w-56 sm:flex-initial">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={copy.searchPlaceholder}
              className="min-h-[40px] w-full rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#F97316] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`min-h-[34px] rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filterMode === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {copy.allItems}
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('alerts')}
              className={`min-h-[34px] rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filterMode === 'alerts' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {copy.lowAlerts}
            </button>
          </div>
          {!isDelegate && data.skus.length > 0 && data.locations.length >= 2 && (
            <button
              type="button"
              onClick={() => openTransfer(filteredSkus[0] || data.skus[0])}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F97316] px-3.5 text-xs font-semibold text-white transition-transform active:scale-[0.98] hover:bg-orange-600 whitespace-nowrap shrink-0"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
              <span>{uxCopy.moveBetweenBranchesBtn}</span>
            </button>
          )}
        </div>
      </div>

      {isDelegate && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-orange-200 bg-orange-50/70 px-4 py-3 text-xs text-slate-800">
          <p className="font-semibold">
            {delegateNoticeText ||
              'Delegate Scope: Stock updates are submitted to the Owner Approval Queue and only update inventory after approval.'}
          </p>
          {onOpenPendingRequests && (
            <button
              type="button"
              onClick={onOpenPendingRequests}
              className="min-h-[36px] rounded-xl border border-[#F97316] bg-white px-3 text-xs font-bold text-[#F97316] hover:bg-orange-50 shrink-0"
            >
              My Pending Requests
            </button>
          )}
        </div>
      )}

      {filteredSkus.length === 0 ? (
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-10 text-center text-sm text-slate-500">
          {copy.emptyState}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredSkus.map((sku) => (
            <article key={sku.id} className="min-w-0 rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate text-base font-bold text-slate-900">{sku.canonicalName}</h3>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {sku.aliases.slice(0, 2).join(', ')} · {sku.baseUnit}
                    {!isDelegate && typeof sku.unitPriceInr === 'number' && sku.unitPriceInr > 0
                      ? ` · ${copy.priceLabel}: ₹${sku.unitPriceInr.toLocaleString('en-IN')}`
                      : ''}
                  </p>
                </div>
                <span className="font-mono text-sm font-bold text-slate-900 tabular-nums shrink-0">
                  {sku.totalBaseQty} {sku.baseUnit}
                </span>
              </div>

              <div className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
                {sku.locations.map((cell) => (
                  <div
                    key={cell.locationId}
                    className="flex items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <span className="min-w-0 truncate font-medium text-slate-700">
                      {cell.locationName}
                    </span>
                    <div className="flex items-center gap-3 shrink-0">
                      <StatusLabel status={cell.status} lang={lang} />
                      <span
                        className={`min-w-[4.5rem] text-right font-mono font-bold tabular-nums ${qtyColorClass(
                          cell.status
                        )}`}
                      >
                        {cell.baseQty} {sku.baseUnit}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className={`mt-4 grid gap-2 border-t border-slate-100 pt-3 ${isDelegate ? 'grid-cols-1' : 'grid-cols-2'}`}>
                <button
                  type="button"
                  onClick={() => openAdjust(sku)}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-2.5 text-xs font-semibold text-slate-800 transition-transform active:scale-[0.98] hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0 text-[#F97316]" />
                  <span className="truncate">
                    {isDelegate ? 'Propose Stock Update' : copy.adjustBtn}
                  </span>
                </button>
                {!isDelegate && (
                  <button
                    type="button"
                    onClick={() => openTransfer(sku)}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-2.5 text-xs font-semibold text-slate-800 transition-transform active:scale-[0.98] hover:bg-slate-50"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 text-[#F97316]" />
                    <span className="truncate">{copy.transferBtn}</span>
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Adjust Stock Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/45 p-4">
          <form
            onSubmit={submitAdjust}
            className="w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">
              {isDelegate ? 'Propose Stock Change' : copy.adjustBtn} · {adjustTarget.canonicalName}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {isDelegate
                ? 'This proposal goes to the owner approval queue before updating official stock.'
                : copy.stageSubtitle}
            </p>
            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setActionType('add')}
                  className={`min-h-[40px] rounded-xl border text-xs font-semibold px-2 ${
                    actionType === 'add'
                      ? 'border-[#F97316] bg-[#F97316] text-white'
                      : 'border-slate-300 text-slate-700'
                  }`}
                >
                  {copy.addStockBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setActionType('deduct')}
                  className={`min-h-[40px] rounded-xl border text-xs font-semibold px-2 ${
                    actionType === 'deduct'
                      ? 'border-[#F97316] bg-[#F97316] text-white'
                      : 'border-slate-300 text-slate-700'
                  }`}
                >
                  {copy.deductStockBtn}
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">{copy.branchLabel}</label>
                <select
                  value={locationId}
                  onChange={(e) => setLocationId(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                >
                  {data.locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">{copy.qtyLabel}</label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">{copy.unitLabel}</label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                  >
                    <option value={adjustTarget.baseUnit}>{adjustTarget.baseUnit} (1x)</option>
                    {Object.entries(adjustTarget.unitMultipliers).map(([u, m]) => (
                      <option key={u} value={u}>
                        {u} ({m}x {adjustTarget.baseUnit})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
              >
                {copy.cancelBtn}
              </button>
              <button
                type="submit"
                className="min-h-[44px] flex-1 rounded-xl bg-[#F97316] px-2 text-sm font-semibold text-white hover:bg-orange-600"
              >
                {isDelegate ? 'Submit for Owner Approval' : copy.stageReadbackBtn}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Transfer Stock Modal with Live Before/After & Insufficient-Stock Recovery */}
      {transferTarget &&
        (() => {
          const balancesByLoc = new Map<string, number>(
            transferTarget.locations.map((l) => [l.locationId, l.baseQty])
          );
          const preview = computeTransferPreview(
            transferTarget,
            data.locations,
            balancesByLoc,
            srcLocId,
            dstLocId,
            Number(qty) || 0,
            unit || transferTarget.baseUnit
          );
          const bestAlternative = preview.alternatives.find((a) => a.canFulfillFullRequest);
          const srcLocName =
            data.locations.find((l) => l.id === srcLocId)?.name || 'Source';
          const dstLocName =
            data.locations.find((l) => l.id === dstLocId)?.name || 'Destination';

          return (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/45 p-4">
              <form
                onSubmit={submitTransfer}
                className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-xl"
              >
                <h3 className="text-base font-bold text-slate-900">
                  {uxCopy.moveBetweenBranchesBtn}
                </h3>
                <div className="mt-4 space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {uxCopy.selectItemLabel}
                    </label>
                    <select
                      value={transferTarget.id}
                      onChange={(e) => {
                        const nextSku = data.skus.find((s) => s.id === e.target.value);
                        if (nextSku) {
                          setTransferTarget(nextSku);
                          setUnit(nextSku.baseUnit);
                        }
                      }}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm font-semibold text-slate-900"
                    >
                      {data.skus.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.canonicalName} ({s.totalBaseQty} {s.baseUnit})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">{copy.fromLabel}</label>
                      <select
                        value={srcLocId}
                        onChange={(e) => setSrcLocId(e.target.value)}
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                      >
                        {data.locations.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">{copy.toLabel}</label>
                      <select
                        value={dstLocId}
                        onChange={(e) => setDstLocId(e.target.value)}
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                      >
                        {data.locations.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">{copy.qtyLabel}</label>
                      <input
                        type="number"
                        min="1"
                        step="any"
                        value={qty}
                        onChange={(e) => setQty(e.target.value)}
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">{copy.unitLabel}</label>
                      <select
                        value={unit}
                        onChange={(e) => setUnit(e.target.value)}
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                      >
                        <option value={transferTarget.baseUnit}>{transferTarget.baseUnit} (1x)</option>
                        {Object.entries(transferTarget.unitMultipliers).map(([u, m]) => (
                          <option key={u} value={u}>
                            {u} ({m}x)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Live Before -> After Balance Preview */}
                  <div className="rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-3">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                      <span>{uxCopy.beforeAfterTitle}</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {uxCopy.beforeLabel} → {uxCopy.afterLabel}
                      </span>
                    </div>
                    <div className="mt-2 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-slate-800">{srcLocName}</span>
                        <span
                          className={`font-mono font-bold tabular-nums shrink-0 ${
                            !preview.insufficientStock ? 'text-slate-900' : 'text-[#DC2626]'
                          }`}
                        >
                          {preview.srcBefore} → {preview.srcAfter} {transferTarget.baseUnit}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-slate-800">{dstLocName}</span>
                        <span className="font-mono font-bold tabular-nums text-[#16A34A] shrink-0">
                          {preview.dstBefore} → {preview.dstAfter} {transferTarget.baseUnit}
                        </span>
                      </div>
                    </div>
                  </div>

                  {preview.sameBranch && (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                      {uxCopy.sameBranchWarning}
                    </p>
                  )}

                  {!preview.sameBranch && preview.insufficientStock && Number(qty) > 0 && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-[#DC2626]">
                      <p className="font-semibold">
                        {uxCopy.insufficientInlineError(
                          srcLocName,
                          preview.srcBefore,
                          transferTarget.baseUnit
                        )}
                      </p>
                      {bestAlternative && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextSrc = bestAlternative.locationId;
                            setSrcLocId(nextSrc);
                            if (dstLocId === nextSrc) {
                              const fallbackDst = data.locations.find((l) => l.id !== nextSrc);
                              if (fallbackDst) setDstLocId(fallbackDst.id);
                            }
                          }}
                          className="mt-2 inline-flex min-h-[34px] items-center rounded-lg border border-red-300 bg-white px-2.5 text-xs font-bold text-[#DC2626] hover:bg-red-100/50"
                        >
                          {uxCopy.switchToBranchBtn(
                            bestAlternative.locationName,
                            bestAlternative.availableBaseQty,
                            transferTarget.baseUnit
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-5 flex gap-3">
                  <button
                    type="button"
                    onClick={() => setTransferTarget(null)}
                    className="min-h-[44px] flex-1 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
                  >
                    {copy.cancelBtn}
                  </button>
                  <button
                    type="submit"
                    disabled={!preview.valid || Number(qty) <= 0}
                    className="min-h-[44px] flex-1 rounded-xl bg-[#F97316] px-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                  >
                    {copy.stageTransferBtn}
                  </button>
                </div>
              </form>
            </div>
          );
        })()}
    </div>
  );
};
