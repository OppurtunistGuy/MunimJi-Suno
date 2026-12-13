import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Lock,
  PieChart as PieChartIcon,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { UI_COPY, type AppLang } from '../lib/i18n';
import { OWNER_UX_COPY } from '../lib/ownerUxCopy';
import {
  buildTimeSavedCsv,
  formatSavedDurationHuman,
  type TimeSavedEvent,
  type TimeSavedSummary,
} from '../lib/timeSavedTracker';
import type { ShopBootstrapDTO } from '../shared/toolsContract';

interface AnalyticsViewProps {
  data: ShopBootstrapDTO;
  lang: AppLang;
  timeSavedSummary: TimeSavedSummary;
  timeSavedEvents: TimeSavedEvent[];
  onOpenPinModal: () => void;
}

function formatAxisInr(value: number): string {
  if (value >= 1000) return `₹${Math.round(value / 1000)}k`;
  return `₹${value}`;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  data,
  lang,
  timeSavedSummary,
  timeSavedEvents,
  onOpenPinModal,
}) => {
  const copy = UI_COPY[lang].analytics;
  const counterCopy = UI_COPY[lang].counter;
  const uxCopy = OWNER_UX_COPY[lang];
  const report = data.analyticsReport;
  const isOwner = data.user.activeRole === 'owner';
  const isDelegate = data.user.activeRole === 'delegate';
  const isRedacted = Boolean(report.isDelegateRedacted || isDelegate || !isOwner);
  const [breakdownOpen, setBreakdownOpen] = useState(false);

  const handleDownloadCsv = () => {
    if (timeSavedEvents.length === 0 || typeof document === 'undefined') return;
    const csv = buildTimeSavedCsv(timeSavedEvents);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `munimji-time-saved-${data.shop.id}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const splitRows = [
    {
      name: counterCopy.upiLabel,
      value: report.paymentModeSplit.upiInr,
      color: '#16A34A',
    },
    {
      name: counterCopy.cashLabel,
      value: report.paymentModeSplit.cashInr,
      color: '#F97316',
    },
    {
      name: counterCopy.udhaarLabel,
      value: report.paymentModeSplit.creditInr,
      color: '#0F172A',
    },
  ];
  const localizedWeeklyTrend = report.weeklyTrend.map((pt, idx) => ({
    ...pt,
    weekLabel: copy.weekLabels[idx] || pt.weekLabel,
  }));

  const hasSales = report.paymentModeSplit.totalInr > 0;

  return (
    <div className="space-y-5 overflow-x-hidden">
      {/* Header Banner */}
      <section className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 sm:text-lg">{copy.title}</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {isDelegate
                ? 'Delegate view · Product names & qualitative stock status only (all values hidden)'
                : copy.subtitle}
            </p>
          </div>
          <span className="rounded-lg border border-[#E5E7EB] bg-[#FAF9F6] px-3 py-1.5 font-mono text-xs font-semibold text-slate-700">
            {data.shop.name}
          </span>
        </div>
      </section>

      {/* Time Saved for Your Business (hidden for delegates so reports have zero numbers) */}
      {!isDelegate && (
        <section className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">{uxCopy.timeSavedTitle}</h3>
                <p className="mt-0.5 text-xs text-slate-500">{uxCopy.timeSavedSub}</p>
              </div>
            </div>

            {timeSavedEvents.length > 0 && (
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-[#FAF9F6] transition-colors shrink-0"
              >
                <Download className="h-3.5 w-3.5 text-[#F97316]" />
                <span>{uxCopy.downloadCsvBtn}</span>
              </button>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 divide-y divide-[#E5E7EB] rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="p-3.5">
              <p className="text-[11px] font-semibold text-slate-500">{uxCopy.savedTodayLabel}</p>
              <p className="mt-1 font-mono text-2xl font-bold text-[#16A34A] tabular-nums">
                {formatSavedDurationHuman(timeSavedSummary.todaySavedSec)}
              </p>
            </div>
            <div className="p-3.5">
              <p className="text-[11px] font-semibold text-slate-500">{uxCopy.totalSavedLabel}</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {formatSavedDurationHuman(timeSavedSummary.totalSavedSec)}
              </p>
            </div>
            <div className="p-3.5">
              <p className="text-[11px] font-semibold text-slate-500">{uxCopy.fasterThanManualLabel}</p>
              <p className="mt-1 font-mono text-2xl font-bold text-[#F97316] tabular-nums">
                {timeSavedSummary.avgSpeedupX > 0 ? `${timeSavedSummary.avgSpeedupX}x` : '—'}
              </p>
            </div>
            <div className="p-3.5">
              <p className="text-[11px] font-semibold text-slate-500">{uxCopy.tasksTimedLabel}</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {timeSavedSummary.tasksTimed}
              </p>
            </div>
          </div>

          {timeSavedSummary.tasksTimed === 0 ? (
            <p className="mt-3 text-xs text-slate-500">{uxCopy.noTimedTasksYet}</p>
          ) : (
            <div className="mt-3">
              <button
                type="button"
                onClick={() => setBreakdownOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-[#F97316]"
                aria-expanded={breakdownOpen}
              >
                {breakdownOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                <span>{breakdownOpen ? uxCopy.breakdownToggleClose : uxCopy.breakdownToggleOpen}</span>
              </button>

              {breakdownOpen && (
                <div className="mt-3 overflow-x-auto rounded-xl border border-[#E5E7EB]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FAF9F6] text-[11px] font-semibold text-slate-500">
                      <tr>
                        <th className="px-3 py-2">{uxCopy.thWorkflow}</th>
                        <th className="px-3 py-2 text-right">{uxCopy.thTasks}</th>
                        <th className="px-3 py-2 text-right">{uxCopy.thAvgAppTime}</th>
                        <th className="px-3 py-2 text-right">{uxCopy.thManualTime}</th>
                        <th className="px-3 py-2 text-right">{uxCopy.thSaved}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {timeSavedSummary.byWorkflow.map((row) => (
                        <tr key={row.workflow} className="bg-white">
                          <td className="px-3 py-2 font-semibold text-slate-800">
                            {uxCopy.workflowNames[row.workflow]}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                            {row.count}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                            {row.avgDurationSec}s
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500">
                            {row.baselineSec}s
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold tabular-nums text-[#16A34A]">
                            {formatSavedDurationHuman(row.totalSavedSec)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {!isOwner ? (
        <section className="rounded-2xl border border-[#E5E7EB] bg-white p-6 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-orange-50 text-[#F97316]">
            <Lock className="h-5 w-5" />
          </div>
          <h3 className="mt-3 text-base font-bold text-slate-900">
            {isDelegate ? 'Delegate Report Scope (Names Only)' : copy.ownerLockTitle}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-600">
            {isDelegate
              ? 'Financial figures, revenue totals, unit counts, and Hisab/Udhaar are permanently owner-only. You can view top trending and slow-moving item names below.'
              : copy.ownerLockBody}
          </p>
          {!isDelegate && (
            <button
              type="button"
              onClick={onOpenPinModal}
              className="mt-4 inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[#F97316] px-5 text-xs font-semibold text-white transition-transform active:scale-[0.98] hover:bg-orange-600"
            >
              {copy.unlockBtn}
            </button>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Card 1: Weekly Sales Trend (Last 4 Weeks in ₹) */}
          <section className="min-w-0 rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5 lg:col-span-7">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 shrink-0 text-[#F97316]" />
                  <h3 className="text-sm font-bold text-slate-900">{copy.weeklyTrendTitle}</h3>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">{copy.weeklyTrendSub}</p>
              </div>
              <span className="font-mono text-sm font-bold text-slate-900 tabular-nums shrink-0">
                ₹{report.paymentModeSplit.totalInr.toLocaleString('en-IN')}
              </span>
            </div>

            {!hasSales ? (
              <p className="py-12 text-center text-xs text-slate-500">{copy.noSalesYet}</p>
            ) : (
              <div className="mt-4 h-56 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={localizedWeeklyTrend} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                    <XAxis
                      dataKey="weekLabel"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={formatAxisInr}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(value) => [`₹${Number(value ?? 0).toLocaleString('en-IN')}`, copy.salesTooltip]}
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #E5E7EB',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="totalSalesInr" fill="#F97316" radius={[6, 6, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {/* Card 2: Payment Mode Split (UPI vs Cash vs Udhaar) */}
          <section className="min-w-0 rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5 lg:col-span-5">
            <div className="flex items-center gap-2">
              <PieChartIcon className="h-4 w-4 shrink-0 text-[#16A34A]" />
              <h3 className="text-sm font-bold text-slate-900">{copy.paymentSplitTitle}</h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{copy.paymentSplitSub}</p>

            {!hasSales ? (
              <p className="py-12 text-center text-xs text-slate-500">{copy.noSalesYet}</p>
            ) : (
              <div className="mt-3 grid grid-cols-1 items-center gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                <div className="h-44 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={splitRows.filter((r) => r.value > 0)}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={42}
                        outerRadius={68}
                        paddingAngle={3}
                      >
                        {splitRows
                          .filter((r) => r.value > 0)
                          .map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                      </Pie>
                      <Tooltip
                        formatter={(value) => `₹${Number(value ?? 0).toLocaleString('en-IN')}`}
                        contentStyle={{
                          borderRadius: '12px',
                          border: '1px solid #E5E7EB',
                          fontSize: '12px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="space-y-2.5">
                  {splitRows.map((row) => {
                    const pct =
                      report.paymentModeSplit.totalInr > 0
                        ? Math.round((row.value / report.paymentModeSplit.totalInr) * 100)
                        : 0;
                    return (
                      <div
                        key={row.name}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: row.color }}
                          />
                          <span className="truncate font-semibold text-slate-800">{row.name}</span>
                        </div>
                        <span className="font-mono font-bold text-slate-900 tabular-nums shrink-0">
                          ₹{row.value.toLocaleString('en-IN')}{' '}
                          <span className="text-[11px] font-medium text-slate-500">({pct}%)</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Card 3 + Card 4 Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Card 3: Top Fast-Moving Items & Slow/Dead Stock Alerts (names-only when redacted/delegate) */}
        <section
          className={`min-w-0 space-y-5 rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5 ${
            isRedacted || report.branchInventoryValues.length === 0 ? 'lg:col-span-12' : 'lg:col-span-6'
          }`}
        >
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 shrink-0 text-[#16A34A]" />
              <h3 className="text-sm font-bold text-slate-900">{copy.fastMovingTitle}</h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {isRedacted
                ? 'Trending product names only — numeric quantities and revenue hidden.'
                : copy.fastMovingSub}
            </p>

            {report.topFastMoving.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">{copy.noSalesYet}</p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
                {report.topFastMoving.map((item, idx) => {
                  const hideNumbers =
                    isRedacted || item.unitsSold === null || item.revenueInr === null;
                  return (
                    <div key={item.skuId} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                      <div className="flex min-w-0 items-center gap-2">
                        {hideNumbers ? (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-[#16A34A]" />
                        ) : (
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#FAF9F6] font-mono text-[11px] font-bold text-slate-600">
                            {idx + 1}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{item.canonicalName}</p>
                          {!hideNumbers && (
                            <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                              {item.unitsSold} {item.unitLabel}
                            </p>
                          )}
                        </div>
                      </div>
                      {hideNumbers ? (
                        <span className="text-[11px] font-semibold text-[#16A34A] shrink-0">
                          Trending
                        </span>
                      ) : (
                        <span className="font-mono font-bold text-[#16A34A] tabular-nums shrink-0">
                          ₹{(item.revenueInr ?? 0).toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="border-t border-[#E5E7EB] pt-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#DC2626]" />
              <h3 className="text-sm font-bold text-slate-900">{copy.slowDeadTitle}</h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {isRedacted
                ? 'Slow-moving and low-stock item names only — counts hidden.'
                : copy.slowDeadSub}
            </p>

            {report.slowOrDeadStock.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">{copy.noSlowAlerts}</p>
            ) : (
              <div className="mt-3 space-y-2">
                {report.slowOrDeadStock.map((alert) => {
                  const tagText =
                    alert.reason === 'critical_stock'
                      ? copy.criticalStockTag
                      : alert.reason === 'zero_sales'
                      ? copy.zeroSalesTag
                      : copy.lowStockTag;
                  const tagColor =
                    alert.reason === 'critical_stock'
                      ? 'text-[#DC2626]'
                      : alert.reason === 'zero_sales'
                      ? 'text-slate-600'
                      : 'text-amber-700';
                  const hideQty = isRedacted || alert.totalBaseQty === null;

                  return (
                    <div
                      key={alert.skuId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{alert.canonicalName}</p>
                        <p className={`text-[11px] font-semibold ${tagColor}`}>{tagText}</p>
                      </div>
                      {!hideQty && (
                        <span className="font-mono font-bold text-slate-800 tabular-nums shrink-0">
                          {alert.totalBaseQty} {alert.baseUnit}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Card 4: Branch-wise Inventory Value (Owner-only — hidden when redacted/delegate) */}
        {!isRedacted && report.branchInventoryValues.length > 0 && (
          <section className="min-w-0 rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5 lg:col-span-6">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 shrink-0 text-[#F97316]" />
                  <h3 className="text-sm font-bold text-slate-900">{copy.branchValueTitle}</h3>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">{copy.branchValueSub}</p>
              </div>
              <span className="font-mono text-sm font-bold text-slate-900 tabular-nums shrink-0">
                ₹
                {report.branchInventoryValues
                  .reduce((s, b) => s + b.totalValueInr, 0)
                  .toLocaleString('en-IN')}
              </span>
            </div>

            <div className="mt-4 h-52 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={report.branchInventoryValues}
                  margin={{ top: 8, right: 8, left: -10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                  <XAxis
                    dataKey="locationName"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatAxisInr}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value) => [`₹${Number(value ?? 0).toLocaleString('en-IN')}`, copy.totalValueLabel]}
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E5E7EB',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="totalValueInr" fill="#0F172A" radius={[6, 6, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-4 space-y-2 border-t border-[#E5E7EB] pt-3">
              {report.branchInventoryValues.map((b) => (
                <div
                  key={b.locationId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-slate-900">{b.locationName}</p>
                    <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {b.totalUnits.toLocaleString('en-IN')} {copy.unitsLabel} · {b.skuCount} {copy.skusSuffix}
                    </p>
                  </div>
                  <span className="font-mono text-sm font-bold text-slate-900 tabular-nums shrink-0">
                    ₹{b.totalValueInr.toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
