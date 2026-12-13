import React from 'react';
import { ArrowRight, BarChart3, Clock, IndianRupee, PackageCheck } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import { UI_COPY, type AppLang } from '../lib/i18n';
import { OWNER_UX_COPY } from '../lib/ownerUxCopy';
import { formatSavedDurationHuman } from '../lib/timeSavedTracker';
import type {
  AnalyticsReportDTO,
  CashflowBriefingDTO,
  SalesPeriodBucketDTO,
  TimeSavedSnapshotDTO,
} from '../shared/toolsContract';

export type InlineAnalyticsKind = 'sales' | 'cashflow' | 'stock' | 'analytics';

export interface InlineAnalyticsPayload {
  kind: InlineAnalyticsKind;
  analytics: AnalyticsReportDTO;
  cashflow?: CashflowBriefingDTO | null;
  timeSaved?: TimeSavedSnapshotDTO | null;
  periodBuckets?: SalesPeriodBucketDTO[];
  collapsedSummaryText?: string;
}

interface InlineAnalyticsCardProps {
  payload: InlineAnalyticsPayload;
  lang: AppLang;
  onOpenAnalytics: () => void;
}

export const InlineAnalyticsCard: React.FC<InlineAnalyticsCardProps> = ({
  payload,
  lang,
  onOpenAnalytics,
}) => {
  const copy = UI_COPY[lang].counter;
  const analyticsCopy = UI_COPY[lang].analytics;
  const uxCopy = OWNER_UX_COPY[lang];
  const weekLabels = analyticsCopy.weekLabels;
  const { kind, analytics, cashflow, timeSaved, periodBuckets, collapsedSummaryText } = payload;
  if (analytics.isDelegateRedacted) {
    const hasTop = analytics.topFastMoving.length > 0;
    const hasSlow = analytics.slowOrDeadStock.length > 0;
    const slowTag = (reason: 'zero_sales' | 'low_stock' | 'critical_stock') =>
      reason === 'critical_stock'
        ? analyticsCopy.criticalStockTag
        : reason === 'zero_sales'
        ? analyticsCopy.zeroSalesTag
        : analyticsCopy.lowStockTag;
    return (
      <div className="mt-2.5 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-3">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
          <BarChart3 className="h-3.5 w-3.5 text-[#F97316]" />
          <span>{analyticsCopy.fastMovingTitle} (Names Only · Delegate Scope)</span>
        </div>
        {hasTop && (
          <ul className="mt-2 space-y-1 text-xs text-slate-800">
            {analytics.topFastMoving.map((item) => (
              <li key={item.skuId} className="truncate font-semibold">
                • {item.canonicalName}
              </li>
            ))}
          </ul>
        )}
        {hasSlow && (
          <div className="mt-2 border-t border-[#E5E7EB] pt-2">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
              {analyticsCopy.slowDeadTitle}
            </p>
            <ul className="mt-1 space-y-1 text-xs text-slate-700">
              {analytics.slowOrDeadStock.map((item) => (
                <li key={item.skuId} className="truncate">
                  • {item.canonicalName} ({slowTag(item.reason)})
                </li>
              ))}
            </ul>
          </div>
        )}
        {!hasTop && !hasSlow && (
          <p className="mt-1.5 text-[11px] text-slate-500">
            Numeric sales, counts, and Hisab totals remain owner-only.
          </p>
        )}
        <div className="mt-2.5 flex justify-end border-t border-[#E5E7EB] pt-2">
          <button
            type="button"
            onClick={onOpenAnalytics}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-[#F97316] hover:underline"
          >
            <span>{copy.fullReportLink.replace(/\s*→$/, '')}</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      </div>
    );
  }
  const hasMultiPeriods = Array.isArray(periodBuckets) && periodBuckets.length > 1;
  const chartData = hasMultiPeriods
    ? periodBuckets
        .slice()
        .reverse()
        .map((b) => ({
          weekLabel: b.label,
          totalSalesInr: b.totalSalesInr,
        }))
    : analytics.weeklyTrend.map((pt, idx) => ({
        ...pt,
        weekLabel: weekLabels[idx] || pt.weekLabel,
      }));

  return (
    <div className="mt-2.5 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-3">
      {kind === 'sales' && (
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
              <BarChart3 className="h-3.5 w-3.5 text-[#F97316]" />
              {copy.inlineSalesTitle}
            </span>
          </div>

          {hasMultiPeriods && (
            <div className="mt-2 space-y-1.5">
              {collapsedSummaryText && (
                <p className="rounded-lg border border-orange-200 bg-orange-50/75 px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 tabular-nums">
                  {collapsedSummaryText}
                </p>
              )}
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {periodBuckets.map((b) => {
                  const isZero = b.totalSalesInr <= 0 && b.transactionCount === 0;
                  return (
                    <div
                      key={b.periodKey}
                      className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] tabular-nums ${
                        isZero
                          ? 'border-slate-200 bg-slate-50/70 text-slate-400'
                          : 'border-[#E5E7EB] bg-white text-slate-800'
                      }`}
                    >
                      <span className="font-semibold">{b.label}</span>
                      <span className="font-mono font-bold">
                        {isZero ? '—' : `₹${Math.round(b.totalSalesInr).toLocaleString('en-IN')}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-2 h-[108px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 6, right: 4, left: 4, bottom: 0 }}>
                <XAxis
                  dataKey="weekLabel"
                  tick={{ fontSize: 10, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value) => [`₹${Number(value ?? 0).toLocaleString('en-IN')}`, copy.salesTooltip]}
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid #E5E7EB',
                    fontSize: '11px',
                    padding: '6px 10px',
                  }}
                />
                <Bar dataKey="totalSalesInr" fill="#F97316" radius={[5, 5, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {(() => {
            const split = analytics.paymentModeSplit;
            const total = Math.max(1, split.totalInr);
            const upiPct = Math.round((split.upiInr / total) * 100);
            const cashPct = Math.round((split.cashInr / total) * 100);
            const udhaarPct = Math.max(0, 100 - upiPct - cashPct);
            return (
              <div className="mt-2 border-t border-[#E5E7EB] pt-2">
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div className="bg-[#16A34A]" style={{ width: `${upiPct}%` }} />
                  <div className="bg-[#F97316]" style={{ width: `${cashPct}%` }} />
                  <div className="bg-slate-600" style={{ width: `${udhaarPct}%` }} />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 tabular-nums">
                  <span>
                    {copy.upiLabel}: <strong className="text-[#16A34A]">₹{split.upiInr.toLocaleString('en-IN')}</strong>
                  </span>
                  <span>
                    {copy.cashLabel}: <strong className="text-[#F97316]">₹{split.cashInr.toLocaleString('en-IN')}</strong>
                  </span>
                  <span>
                    {copy.udhaarLabel}: <strong className="text-slate-800">₹{split.creditInr.toLocaleString('en-IN')}</strong>
                  </span>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {kind === 'cashflow' && (
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
            <IndianRupee className="h-3.5 w-3.5 text-[#16A34A]" />
            <span>{copy.inlineCashflowTitle}</span>
          </div>
          {(() => {
            const rec = cashflow?.totalOverdueReceivablesInr ?? 0;
            const pay = cashflow?.totalUpcomingPayablesInr ?? 0;
            const sum = Math.max(1, rec + pay);
            const recPct = Math.round((rec / sum) * 100);
            return (
              <div className="mt-2">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-2">
                    <span className="block text-[10px] font-medium text-slate-500">
                      {copy.receivablesLabel}
                    </span>
                    <span className="font-mono text-sm font-bold text-[#16A34A] tabular-nums">
                      ₹{rec.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-2">
                    <span className="block text-[10px] font-medium text-slate-500">
                      {copy.payablesLabel}
                    </span>
                    <span className="font-mono text-sm font-bold text-[#DC2626] tabular-nums">
                      ₹{pay.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
                <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-red-100">
                  <div className="bg-[#16A34A]" style={{ width: `${recPct}%` }} />
                  <div className="bg-[#DC2626]" style={{ width: `${100 - recPct}%` }} />
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {kind === 'stock' && (
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
            <PackageCheck className="h-3.5 w-3.5 text-[#F97316]" />
            <span>{copy.inlineStockTitle}</span>
          </div>
          {(() => {
            const h = analytics.stockHealthCounts;
            const tot = Math.max(1, h.totalCells);
            const okPct = Math.round((h.inStock / tot) * 100);
            const lowPct = Math.round((h.low / tot) * 100);
            const critPct = Math.max(0, 100 - okPct - lowPct);
            return (
              <div className="mt-2">
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div className="bg-[#16A34A]" style={{ width: `${okPct}%` }} />
                  <div className="bg-amber-500" style={{ width: `${lowPct}%` }} />
                  <div className="bg-[#DC2626]" style={{ width: `${critPct}%` }} />
                </div>
                <div className="mt-2 grid grid-cols-3 gap-1.5 text-center text-[11px] tabular-nums">
                  <div className="rounded-lg border border-[#E5E7EB] bg-white py-1.5">
                    <span className="block text-[10px] text-slate-500">{copy.inStockLabel}</span>
                    <span className="font-mono font-bold text-[#16A34A]">{h.inStock}</span>
                  </div>
                  <div className="rounded-lg border border-[#E5E7EB] bg-white py-1.5">
                    <span className="block text-[10px] text-slate-500">{copy.lowLabel}</span>
                    <span className="font-mono font-bold text-amber-600">{h.low}</span>
                  </div>
                  <div className="rounded-lg border border-[#E5E7EB] bg-white py-1.5">
                    <span className="block text-[10px] text-slate-500">{copy.criticalLabel}</span>
                    <span className="font-mono font-bold text-[#DC2626]">{h.critical}</span>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {kind === 'analytics' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
              <BarChart3 className="h-3.5 w-3.5 text-[#F97316]" />
              {analyticsCopy.title}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 tabular-nums">
            <div className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-2">
              <span className="block text-[10px] font-medium text-slate-500">
                {analyticsCopy.branchValueTitle}
              </span>
              <span className="font-mono text-sm font-bold text-slate-900">
                ₹
                {Math.round(
                  analytics.branchInventoryValues.reduce((s, b) => s + b.totalValueInr, 0)
                ).toLocaleString('en-IN')}
              </span>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-2">
              <span className="block text-[10px] font-medium text-slate-500">
                {copy.inlineSalesTitle}
              </span>
              <span className="font-mono text-sm font-bold text-[#F97316]">
                ₹{Math.round(analytics.paymentModeSplit.totalInr).toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          {analytics.branchInventoryValues.length > 0 && (
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              {analytics.branchInventoryValues.map((b) => (
                <div
                  key={b.locationId}
                  className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[11px] tabular-nums"
                >
                  <span className="block truncate font-semibold text-slate-700">
                    {b.locationName}
                  </span>
                  <span className="font-mono font-bold text-slate-900">
                    ₹{Math.round(b.totalValueInr).toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          )}

          {timeSaved && timeSaved.tasksTimed > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-orange-200 bg-orange-50/70 px-2.5 py-1.5 text-[11px] text-slate-800 tabular-nums">
              <span className="inline-flex items-center gap-1 font-semibold">
                <Clock className="h-3 w-3 text-[#F97316]" />
                {uxCopy.timeSavedTitle}:
              </span>
              <span className="font-mono font-bold text-slate-900">
                {uxCopy.totalSavedLabel} {formatSavedDurationHuman(timeSaved.totalSavedSec)} ·{' '}
                {timeSaved.avgSpeedupX}x
              </span>
            </div>
          )}
        </div>
      )}

      <div className="mt-2.5 flex justify-end border-t border-[#E5E7EB] pt-2">
        <button
          type="button"
          onClick={onOpenAnalytics}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#F97316] transition-transform active:scale-[0.98] hover:underline"
        >
          <span>{copy.fullReportLink.replace(/\s*→$/, '')}</span>
          <ArrowRight className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
};
