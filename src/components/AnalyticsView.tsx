import React from 'react';
import {
  AlertTriangle,
  BarChart3,
  Building2,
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
import type { ShopBootstrapDTO } from '../shared/toolsContract';

interface AnalyticsViewProps {
  data: ShopBootstrapDTO;
  lang: AppLang;
  onOpenPinModal: () => void;
}

function formatAxisInr(value: number): string {
  if (value >= 1000) return `₹${Math.round(value / 1000)}k`;
  return `₹${value}`;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  data,
  lang,
  onOpenPinModal,
}) => {
  const copy = UI_COPY[lang].analytics;
  const counterCopy = UI_COPY[lang].counter;
  const report = data.analyticsReport;
  const isOwner = data.user.activeRole === 'owner';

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
            <p className="mt-0.5 text-xs text-slate-500">{copy.subtitle}</p>
          </div>
          <span className="rounded-lg border border-[#E5E7EB] bg-[#FAF9F6] px-3 py-1.5 font-mono text-xs font-semibold text-slate-700">
            {data.shop.name}
          </span>
        </div>
      </section>

      {!isOwner ? (
        <section className="rounded-2xl border border-[#E5E7EB] bg-white p-6 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-orange-50 text-[#F97316]">
            <Lock className="h-5 w-5" />
          </div>
          <h3 className="mt-3 text-base font-bold text-slate-900">{copy.ownerLockTitle}</h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-600">
            {copy.ownerLockBody}
          </p>
          <button
            type="button"
            onClick={onOpenPinModal}
            className="mt-4 inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[#F97316] px-5 text-xs font-semibold text-white transition-transform active:scale-[0.98] hover:bg-orange-600"
          >
            {copy.unlockBtn}
          </button>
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
        {/* Card 3: Top 5 Fast-Moving Items & Slow/Dead Stock Alerts */}
        <section className="min-w-0 space-y-5 rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5 lg:col-span-6">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 shrink-0 text-[#16A34A]" />
              <h3 className="text-sm font-bold text-slate-900">{copy.fastMovingTitle}</h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{copy.fastMovingSub}</p>

            {report.topFastMoving.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">{copy.noSalesYet}</p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
                {report.topFastMoving.map((item, idx) => (
                  <div key={item.skuId} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#FAF9F6] font-mono text-[11px] font-bold text-slate-600">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{item.canonicalName}</p>
                        <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {item.unitsSold} {item.unitLabel}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono font-bold text-[#16A34A] tabular-nums shrink-0">
                      ₹{item.revenueInr.toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-[#E5E7EB] pt-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#DC2626]" />
              <h3 className="text-sm font-bold text-slate-900">{copy.slowDeadTitle}</h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{copy.slowDeadSub}</p>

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

                  return (
                    <div
                      key={alert.skuId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{alert.canonicalName}</p>
                        <p className={`text-[11px] font-semibold ${tagColor}`}>{tagText}</p>
                      </div>
                      <span className="font-mono font-bold text-slate-800 tabular-nums shrink-0">
                        {alert.totalBaseQty} {alert.baseUnit}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Card 4: Branch-wise Inventory Value (Main Store, Godown, Branch 2) */}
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
      </div>
    </div>
  );
};
