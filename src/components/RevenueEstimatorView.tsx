import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  IndianRupee,
  RotateCcw,
  Server,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BASELINE_COSTS_PER_SHOP,
  buildEstimatorCsv,
  buildFormattedEstimateText,
  calculateSaaSEstimator,
  DEFAULT_ESTIMATOR_INPUT,
  formatInr,
  GST_THRESHOLD_INR,
  INFRA_TIERS,
  PHASE2_PRICE_PER_SHOP_MO,
  PHASE2_VAR_COST_PER_SHOP_MO,
  type EstimatorGstMode,
  type EstimatorInput,
  type EstimatorTaxRelief,
  type EstimatorTimeline,
} from '../lib/revenueEstimator';

interface RevenueEstimatorViewProps {
  liveShopsCount?: number;
}

interface SyncedSliderProps {
  id: string;
  label: string;
  helperText?: string;
  value: number;
  min: number;
  max: number;
  sliderMax?: number;
  step?: number;
  prefix?: string;
  suffix?: string;
  onChange: (nextValue: number) => void;
}

const SyncedNumberSlider: React.FC<SyncedSliderProps> = ({
  id,
  label,
  helperText,
  value,
  min,
  max,
  sliderMax,
  step = 1,
  prefix,
  suffix,
  onChange,
}) => {
  const [draft, setDraft] = useState<string | null>(null);
  const effectiveSliderMax = sliderMax ?? max;

  const handleNumberChange = (raw: string) => {
    setDraft(raw);
    if (raw.trim() === '') return;
    const parsed = Number(raw);
    if (!Number.isNaN(parsed)) {
      const clamped = Math.max(min, Math.min(max, parsed));
      onChange(clamped);
    }
  };

  const handleBlur = () => {
    setDraft(null);
  };

  return (
    <div className="space-y-2 py-3 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <label htmlFor={id} className="block text-xs font-semibold text-slate-800">
            {label}
          </label>
          {helperText && <p className="text-[11px] text-slate-500">{helperText}</p>}
        </div>
        <div className="flex items-center rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-2.5 focus-within:border-[#F97316] focus-within:bg-white shrink-0">
          {prefix && <span className="text-xs font-semibold text-slate-500 mr-1">{prefix}</span>}
          <input
            id={id}
            type="number"
            min={min}
            max={max}
            step={step}
            value={draft ?? value}
            onChange={(e) => handleNumberChange(e.target.value)}
            onBlur={handleBlur}
            className="min-h-[38px] w-24 bg-transparent text-right font-mono text-sm font-bold text-slate-900 tabular-nums focus:outline-none"
          />
          {suffix && <span className="text-xs font-semibold text-slate-500 ml-1">{suffix}</span>}
        </div>
      </div>

      <input
        aria-label={`${label} slider`}
        type="range"
        min={min}
        max={effectiveSliderMax}
        step={step}
        value={Math.min(effectiveSliderMax, Math.max(min, value))}
        onChange={(e) => {
          setDraft(null);
          onChange(Number(e.target.value));
        }}
        className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-[#F97316]"
      />
    </div>
  );
};

function formatCompactInr(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 10_000_000) return `${sign}₹${(abs / 10_000_000).toFixed(1)}Cr`;
  if (abs >= 100_000) return `${sign}₹${(abs / 100_000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${Math.round(abs / 1000)}k`;
  return `${sign}₹${Math.round(abs)}`;
}

function triggerFileDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const RevenueEstimatorView: React.FC<RevenueEstimatorViewProps> = ({ liveShopsCount }) => {
  const [input, setInput] = useState<EstimatorInput>(DEFAULT_ESTIMATOR_INPUT);
  const [copied, setCopied] = useState(false);

  const result = useMemo(() => calculateSaaSEstimator(input), [input]);
  const formattedEstimate = useMemo(
    () => buildFormattedEstimateText(input, result),
    [input, result]
  );

  const perShopComparisonData = useMemo(
    () => [
      {
        category: 'Voice AI / LLM',
        Unoptimized: BASELINE_COSTS_PER_SHOP.aiVoice,
        Current: result.aiVoicePerShopMo,
      },
      {
        category: 'WhatsApp / SMS',
        Unoptimized: BASELINE_COSTS_PER_SHOP.messaging,
        Current: result.messagingPerShopMo,
      },
      {
        category: 'UPI & Sync',
        Unoptimized: BASELINE_COSTS_PER_SHOP.paymentsStorage,
        Current: result.paymentsPerShopMo,
      },
    ],
    [result.aiVoicePerShopMo, result.messagingPerShopMo, result.paymentsPerShopMo]
  );

  const annualWaterfallData = useMemo(
    () => [
      {
        name: 'Base Rev',
        amount: Math.round(result.effectiveBaseRevenueAnnualInr),
        color: '#0F172A',
      },
      {
        name: 'OpEx',
        amount: Math.round(result.totalRunningCostAnnualInr),
        color: '#F97316',
      },
      {
        name: 'Taxes',
        amount: Math.round(result.ptecAnnualInr + result.incomeTaxBreakdown.totalIncomeTax + (input.gstMode === 'inclusive' ? result.netGstPayableInr : 0)),
        color: '#DC2626',
      },
      {
        name: 'Take-Home',
        amount: Math.round(result.netAnnualTakeHomeInr),
        color: '#16A34A',
      },
    ],
    [input.gstMode, result]
  );

  const handleCopyEstimate = async () => {
    try {
      await navigator.clipboard.writeText(formattedEstimate);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback textarea copy if clipboard API is restricted
      const area = document.createElement('textarea');
      area.value = formattedEstimate;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildEstimatorCsv(input, result);
    triggerFileDownload(
      csv,
      `voicemunim-saas-estimate-${input.activeShops}shops.csv`,
      'text/csv;charset=utf-8;'
    );
  };

  const handleDownloadSummary = () => {
    triggerFileDownload(
      formattedEstimate,
      `voicemunim-financial-estimate-${input.activeShops}shops.txt`,
      'text/plain;charset=utf-8;'
    );
  };

  const leverItems = [
    {
      key: 'hybridSttFlashLite' as const,
      title: 'Lever 1 — Hybrid On-Device STT + Gemini 3.1 Flash-Lite Routing',
      detail: 'Cuts AI voice/LLM cost from ₹36.00 to ₹10.80/shop/mo',
      baseline: 36.0,
      optimized: 10.8,
      savings: 25.2,
    },
    {
      key: 'metaCloudBatch' as const,
      title: 'Lever 2 — Direct Meta Cloud API (₹0.115/msg) + 1 Evening Summary Batch',
      detail: 'Cuts WhatsApp/SMS alert cost from ₹31.50 to ₹3.45/shop/mo',
      baseline: 31.5,
      optimized: 3.45,
      savings: 28.05,
    },
    {
      key: 'zeroMdrBatchSync' as const,
      title: 'Lever 3 — Zero-MDR UPI QR/AutoPay + Nightly Batched Excel/Sheets Sync',
      detail: 'Cuts payment gateway & storage cost from ₹12.50 to ₹4.25/shop/mo',
      baseline: 12.5,
      optimized: 4.25,
      savings: 8.25,
    },
  ];

  const taxReliefOptions: Array<{ id: EstimatorTaxRelief; label: string }> = [
    { id: 'actual', label: 'Actual Profit' },
    { id: '44ad', label: 'Sec 44AD (6% Digital)' },
    { id: '44ada', label: 'Sec 44ADA (50% Prof.)' },
    { id: '80iac', label: 'DPIIT 80-IAC (0%)' },
  ];

  const gstProgressPct = Math.min(100, (result.grossAnnualPreGstTurnover / GST_THRESHOLD_INR) * 100);

  return (
    <div className="space-y-6 overflow-x-hidden">
      {/* Header Bar */}
      <section className="flex flex-col gap-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0">
          <h2 className="text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
            SaaS Revenue, Cost-Lowering &amp; FY 2026–27 Margin Estimator
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Automated unit-cost levers, auto-scaling infra tiers, Indian GST/PTEC/Income Tax &amp; Phase 2 USP modeling
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {typeof liveShopsCount === 'number' && liveShopsCount > 0 && (
            <button
              type="button"
              onClick={() => setInput((prev) => ({ ...prev, activeShops: liveShopsCount }))}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
            >
              <span>Sync Live Shops ({liveShopsCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setInput(DEFAULT_ESTIMATOR_INPUT)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5 text-slate-500" />
            <span>Reset Defaults</span>
          </button>
        </div>
      </section>

      {/* Top 4 KPI Summary Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Annual Base Revenue</span>
            <IndianRupee className="h-4 w-4 text-[#F97316]" />
          </div>
          <p className="mt-2.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatInr(result.effectiveBaseRevenueAnnualInr)}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
            MRR {formatInr(result.coreMrrInr + result.phase2MrrInr)}/mo ·{' '}
            {input.timeline === 'year1'
              ? `Setup ${formatInr(result.annualSetupInr)}`
              : 'Recurring only'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Running Cost / Mo</span>
            <Server className="h-4 w-4 text-[#F97316]" />
          </div>
          <p className="mt-2.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatInr(result.totalRunningCostMonthlyInr)}
          </p>
          <p className="mt-1 font-mono text-xs text-[#16A34A] tabular-nums">
            Saves {formatInr(result.monthlyVariableCostReduction)}/mo ({formatInr(result.savedPerShopMo, 2)}/shop)
          </p>
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Annual Tax Outflow</span>
            <span className="text-[11px] font-semibold text-slate-500">FY 26–27</span>
          </div>
          <p className="mt-2.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatInr(
              result.ptecAnnualInr +
                result.incomeTaxBreakdown.totalIncomeTax +
                (input.gstMode === 'inclusive' ? result.netGstPayableInr : 0)
            )}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
            PTEC ₹2,500 · IT {formatInr(result.incomeTaxBreakdown.totalIncomeTax)} ·{' '}
            {result.gstApplicable ? `GST ${formatInr(result.netGstPayableInr)}` : 'GST ₹0'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Net Founder Take-Home</span>
            <TrendingUp className="h-4 w-4 text-[#16A34A]" />
          </div>
          <p
            className={`mt-2.5 font-mono text-2xl font-bold tabular-nums ${
              result.netAnnualTakeHomeInr >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
            }`}
          >
            {formatInr(result.netAnnualTakeHomeInr)}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-600 tabular-nums">
            {formatInr(result.netMonthlyTakeHomeInr)}/mo avg ·{' '}
            {result.optimizedOperatingMarginPct.toFixed(1)}% op margin
          </p>
        </div>
      </section>

      {/* Main 12-Col Responsive Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN (5 cols): Inputs, Cost-Lowering Levers & Phase 2 Hook */}
        <div className="space-y-6 lg:col-span-5">
          {/* 1. Customer Pricing & Timeline Inputs */}
          <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
            <h3 className="text-sm font-bold text-slate-900">
              1. Customer Pricing &amp; Timeline Inputs
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Adjust scale, pricing, and Indian tax parameters with synced sliders
            </p>

            <div className="mt-4 divide-y divide-slate-100">
              <SyncedNumberSlider
                id="est-active-shops"
                label="Active Shops"
                helperText="Paying kirana & retail storefronts"
                value={input.activeShops}
                min={1}
                max={5000}
                step={1}
                onChange={(v) => setInput((p) => ({ ...p, activeShops: Math.round(v) }))}
              />

              <SyncedNumberSlider
                id="est-monthly-price"
                label="Monthly Subscription Price"
                helperText="Recurring SaaS fee per shop/month"
                value={input.monthlyPriceInr}
                min={99}
                max={1999}
                step={1}
                prefix="₹"
                onChange={(v) => setInput((p) => ({ ...p, monthlyPriceInr: Math.round(v) }))}
              />

              <SyncedNumberSlider
                id="est-setup-fee"
                label="One-Time Setup Fee / Shop"
                helperText="Year 1 onboarding only (excluded in Year 2+)"
                value={input.oneTimeSetupFeeInr}
                min={0}
                max={5000}
                step={1}
                prefix="₹"
                onChange={(v) => setInput((p) => ({ ...p, oneTimeSetupFeeInr: Math.round(v) }))}
              />

              <SyncedNumberSlider
                id="est-other-income"
                label="Other Annual Income (Same PAN)"
                helperText="Aggregated into FY 2026–27 New Regime slabs"
                value={input.otherAnnualIncomeInr}
                min={0}
                max={5_000_000}
                sliderMax={2_500_000}
                step={10000}
                prefix="₹"
                onChange={(v) => setInput((p) => ({ ...p, otherAnnualIncomeInr: Math.round(v) }))}
              />

              <SyncedNumberSlider
                id="est-itc-pct"
                label="Indian OpEx Eligible for 18% GST ITC"
                helperText="Portion of running costs billed with Indian 18% GST"
                value={input.itcEligibleOpexPct}
                min={0}
                max={100}
                step={1}
                suffix="%"
                onChange={(v) => setInput((p) => ({ ...p, itcEligibleOpexPct: Math.round(v) }))}
              />
            </div>

            {/* Segmented Toggle Groups */}
            <div className="mt-5 space-y-4 border-t border-slate-100 pt-4">
              <div>
                <span className="block text-xs font-semibold text-slate-700">Timeline</span>
                <div className="mt-1.5 grid grid-cols-1 gap-1.5 rounded-xl bg-slate-100 p-1 sm:grid-cols-2">
                  {(
                    [
                      { id: 'year1', label: 'Year 1 (Includes One-Time Setup)' },
                      { id: 'year2_plus', label: 'Year 2+ (Recurring Only)' },
                    ] as Array<{ id: EstimatorTimeline; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setInput((p) => ({ ...p, timeline: opt.id }))}
                      className={`min-h-[38px] rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                        input.timeline === opt.id
                          ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700">GST Mode</span>
                <div className="mt-1.5 grid grid-cols-1 gap-1.5 rounded-xl bg-slate-100 p-1 sm:grid-cols-2">
                  {(
                    [
                      { id: 'extra', label: 'GST Extra (+18% to Client)' },
                      { id: 'inclusive', label: 'GST Inclusive (Absorbed by Me)' },
                    ] as Array<{ id: EstimatorGstMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setInput((p) => ({ ...p, gstMode: opt.id }))}
                      className={`min-h-[38px] rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                        input.gstMode === opt.id
                          ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700">
                  Income Tax Relief (FY 2026–27)
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
                  {taxReliefOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setInput((p) => ({ ...p, taxRelief: opt.id }))}
                      className={`min-h-[38px] rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                        input.taxRelief === opt.id
                          ? 'bg-[#F97316] text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* 2. Automated AI/System Cost Engine & Cost-Lowering Levers */}
          <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  2. Automated Cost-Lowering Levers
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Baseline ₹80.00/shop/mo vs. automated architecture optimizations
                </p>
              </div>
              <div className="text-right font-mono tabular-nums shrink-0">
                <span className="block text-xs text-slate-400 line-through">₹80.00</span>
                <span className="text-sm font-extrabold text-[#16A34A]">
                  {formatInr(result.optimizedVariablePerShopMo, 2)}/shop
                </span>
              </div>
            </div>

            <div className="mt-4 divide-y divide-slate-100">
              {leverItems.map((lever) => {
                const enabled = input.levers[lever.key];
                return (
                  <div key={lever.key} className="flex items-start justify-between gap-3 py-3.5 first:pt-0">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900 leading-snug">{lever.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{lever.detail}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
                        <span className={enabled ? 'font-bold text-[#16A34A]' : 'font-bold text-[#DC2626]'}>
                          {enabled ? `Active: ₹${lever.optimized.toFixed(2)}/shop` : `Baseline: ₹${lever.baseline.toFixed(2)}/shop`}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-600">
                          {enabled ? `Saves ₹${lever.savings.toFixed(2)}/shop` : `Missing ₹${lever.savings.toFixed(2)} savings`}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={lever.title}
                      onClick={() =>
                        setInput((p) => ({
                          ...p,
                          levers: { ...p.levers, [lever.key]: !p.levers[lever.key] },
                        }))
                      }
                      className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                        enabled
                          ? 'border-[#16A34A] bg-[#16A34A]'
                          : 'border-slate-300 bg-slate-200'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                          enabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Savings Summary Bar */}
            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-4 text-xs">
              <div>
                <span className="block text-[11px] text-slate-500">Saved / Shop / Mo</span>
                <span className="mt-0.5 block font-mono text-sm font-bold text-[#16A34A] tabular-nums">
                  {formatInr(result.savedPerShopMo, 2)}
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Monthly Reduction</span>
                <span className="mt-0.5 block font-mono text-sm font-bold text-[#16A34A] tabular-nums">
                  {formatInr(result.monthlyVariableCostReduction)}
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Margin Uplift</span>
                <span className="mt-0.5 block font-mono text-sm font-bold text-[#F97316] tabular-nums">
                  +{result.marginUpliftPctPoints.toFixed(1)} pp
                </span>
              </div>
            </div>

            {/* Auto-Scaling Infra Tier */}
            <div className="mt-4 border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">
                  Automated Fixed Monthly Infra Tier
                </span>
                <span className="font-mono font-bold text-[#F97316] tabular-nums">
                  {result.infraTierLabel} · {formatInr(result.infraMonthlyInr)}/mo
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {INFRA_TIERS.map((tier) => {
                  const isActive = tier.id === result.infraTierId;
                  return (
                    <div
                      key={tier.id}
                      className={`rounded-xl border px-2.5 py-2 text-center transition-colors ${
                        isActive
                          ? 'border-[#F97316] bg-orange-50/70'
                          : 'border-slate-200 bg-[#FAF9F6] opacity-70'
                      }`}
                    >
                      <span className="block text-[11px] font-medium text-slate-600">
                        {tier.label}
                      </span>
                      <span
                        className={`mt-0.5 block font-mono text-xs font-bold tabular-nums ${
                          isActive ? 'text-[#F97316]' : 'text-slate-800'
                        }`}
                      >
                        {formatInr(tier.monthlyInr)}/mo
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 3. Future Phase 2 USP Hook (Roadmap Preview — OFF by Default) */}
          <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#F97316]">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Roadmap Preview · {input.phase2Enabled ? 'Preview Active' : 'Not Active Now'}</span>
                </div>
                <h3 className="mt-1 text-sm font-bold text-slate-900 leading-snug">
                  Future USP (Phase 2 — Not Active Now): Automated Store GST &amp; Tax Return Filing Assist
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Models 30% of active shops adopting an automated GST &amp; ITR filing add-on at ₹{PHASE2_PRICE_PER_SHOP_MO}/mo (₹{PHASE2_VAR_COST_PER_SHOP_MO}/shop/mo filing API &amp; CA review cost) using daily voice hisaab &amp; GST logs.
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={input.phase2Enabled}
                aria-label="Toggle Future Phase 2 GST and Tax Return Filing USP preview"
                onClick={() => setInput((p) => ({ ...p, phase2Enabled: !p.phase2Enabled }))}
                className={`relative mt-1 inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                  input.phase2Enabled
                    ? 'border-[#F97316] bg-[#F97316]'
                    : 'border-slate-300 bg-slate-200'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                    input.phase2Enabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {input.phase2Enabled ? (
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3.5 text-xs">
                <div>
                  <span className="block text-[11px] text-slate-500">Adopting Shops (30%)</span>
                  <span className="mt-0.5 block font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {result.phase2AdoptedShops} shops
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-500">Add-On MRR</span>
                  <span className="mt-0.5 block font-mono text-sm font-bold text-slate-900 tabular-nums">
                    +{formatInr(result.phase2MrrInr)}/mo
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-500">Phase 2 Profit Unlocked</span>
                  <span className="mt-0.5 block font-mono text-sm font-bold text-[#16A34A] tabular-nums">
                    +{formatInr(result.phase2PreTaxProfitUnlockedAnnual)}/yr
                  </span>
                </div>
              </div>
            ) : (
              <p className="mt-3 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                Kept OFF by default so MVP / Year 1 baseline numbers remain pure. Toggle ON to preview Phase 2 revenue upside.
              </p>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN (7 cols): Recharts Visuals & Indian Tax Breakdown */}
        <div className="space-y-6 lg:col-span-7">
          {/* Chart 1: Per-Shop Cost-Lowering Comparison */}
          <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Per-Shop Monthly Cost Reduction (Unoptimized vs. Current)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  ₹{BASELINE_COSTS_PER_SHOP.total.toFixed(2)} baseline reduced to{' '}
                  {formatInr(result.optimizedVariablePerShopMo, 2)}/shop/mo (
                  {((result.savedPerShopMo / BASELINE_COSTS_PER_SHOP.total) * 100).toFixed(1)}% variable cost cut)
                </p>
              </div>
              <span className="font-mono text-xs font-bold text-[#16A34A] tabular-nums">
                -{formatInr(result.savedPerShopMo, 2)}/shop/mo
              </span>
            </div>

            <div className="mt-4 h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={perShopComparisonData}
                  margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                  <XAxis
                    dataKey="category"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => `₹${v}`}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [`₹${Number(val).toFixed(2)} / shop / mo`]}
                    contentStyle={{
                      borderRadius: '12px',
                      borderColor: '#E5E7EB',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    dataKey="Unoptimized"
                    name="Unoptimized (₹80)"
                    fill="#94A3B8"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={42}
                  />
                  <Bar
                    dataKey="Current"
                    name="Optimized Levers"
                    fill="#F97316"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={42}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Chart 2: Annual Revenue vs Running Cost vs Taxes vs Net Take-Home */}
          <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Annual Revenue, Running Cost, Taxes &amp; Net Take-Home
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {input.timeline === 'year1'
                    ? 'Year 1 projection including one-time onboarding fees'
                    : 'Year 2+ recurring SaaS run-rate'}
                </p>
              </div>
              <span className="font-mono text-xs font-bold text-[#16A34A] tabular-nums">
                {formatInr(result.netMonthlyTakeHomeInr)}/mo take-home
              </span>
            </div>

            <div className="mt-4 h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={annualWaterfallData}
                  margin={{ top: 8, right: 12, left: -4, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatCompactInr(Number(v))}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [formatInr(Number(val)), 'Annual Amount']}
                    contentStyle={{
                      borderRadius: '12px',
                      borderColor: '#E5E7EB',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="amount" radius={[8, 8, 0, 0]} maxBarSize={56}>
                    {annualWaterfallData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Indian Tax & Compliance Ledger Breakdown (FY 2026–27) */}
          <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Indian Tax &amp; Compliance Breakdown (FY 2026–27)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  ₹20L GST threshold · Maharashtra PTEC ₹2,500/yr · FY 2026–27 New Regime + 4% Cess
                </p>
              </div>
              <span
                className={`text-xs font-bold ${
                  result.gstApplicable ? 'text-[#D97706]' : 'text-[#16A34A]'
                }`}
              >
                {result.gstApplicable ? '18% GST Active (>₹20L)' : 'GST Exempt (≤₹20L)'}
              </span>
            </div>

            {/* GST ₹20L Threshold Progress Bar */}
            <div className="mt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-600">
                  Annual Turnover vs. ₹20,00,000 GST Threshold
                </span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {formatInr(result.grossAnnualPreGstTurnover)} / ₹20,00,000 (
                  {gstProgressPct.toFixed(0)}%)
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${
                    result.gstApplicable ? 'bg-[#D97706]' : 'bg-[#16A34A]'
                  }`}
                  style={{ width: `${gstProgressPct}%` }}
                />
              </div>
            </div>

            {/* Clean Ledger Table */}
            <div className="mt-4 divide-y divide-slate-100 text-xs">
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-600">
                  Output GST (9% CGST + 9% SGST) ·{' '}
                  {input.gstMode === 'extra' ? 'Billed Extra to Client' : 'Inclusive in Plan'}
                </span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {result.gstApplicable
                    ? `${formatInr(result.grossOutputGstInr)} (${formatInr(Math.round(result.grossOutputGstInr / 2))} + ${formatInr(Math.round(result.grossOutputGstInr / 2))})`
                    : '₹0'}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-600">
                  GST ITC Credit ({input.itcEligibleOpexPct}% of{' '}
                  {formatInr(result.totalRunningCostAnnualInr)} OpEx × 18%)
                </span>
                <span className="font-mono font-semibold text-[#16A34A] tabular-nums">
                  -{formatInr(result.gstItcCreditInr)}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <span className="font-semibold text-slate-800">
                  Net GST Payable to Govt (CGST {formatInr(result.cgstInr)} + SGST{' '}
                  {formatInr(result.sgstInr)})
                </span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {formatInr(result.netGstPayableInr)}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-600">Maharashtra PTEC (Flat Annual)</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {formatInr(result.ptecAnnualInr)}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-600">
                  Taxable Business Income ({input.taxRelief === 'actual' ? 'Actual Profit' : input.taxRelief.toUpperCase()})
                  {input.otherAnnualIncomeInr > 0 ? ' + Other Income' : ''}
                </span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {formatInr(result.incomeTaxBreakdown.taxableIncome)}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-600">
                  FY 2026–27 New Regime Tax{' '}
                  {result.incomeTaxBreakdown.taxableIncome <= 1_200_000
                    ? '(₹0 up to ₹12L Rebate)'
                    : result.incomeTaxBreakdown.marginalReliefApplied
                    ? `(Marginal Relief saved ${formatInr(result.incomeTaxBreakdown.marginalReliefSaved)} + 4% Cess)`
                    : `(Slab ${formatInr(result.incomeTaxBreakdown.taxAfterRelief)} + 4% Cess ${formatInr(result.incomeTaxBreakdown.cess4Pct)})`}
                </span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {formatInr(result.incomeTaxBreakdown.totalIncomeTax)}
                </span>
              </div>

              {result.incomeTaxSavedByReliefInr !== 0 && (
                <div className="flex items-center justify-between py-2.5">
                  <span className="font-semibold text-slate-800">
                    Tax Impact vs. Actual Profit Mode
                  </span>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      result.incomeTaxSavedByReliefInr > 0 ? 'text-[#16A34A]' : 'text-[#D97706]'
                    }`}
                  >
                    {result.incomeTaxSavedByReliefInr > 0
                      ? `Saved ${formatInr(result.incomeTaxSavedByReliefInr)}/yr`
                      : `${formatInr(Math.abs(result.incomeTaxSavedByReliefInr))} higher`}
                  </span>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Bottom Full-Width Card: Generated Financial & Margin Estimate + Export */}
      <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#F97316]">
              <FileText className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                Generated Financial &amp; Margin Estimate
              </h3>
              <p className="text-xs text-slate-500">
                Live plain-language founder summary ready to copy or download
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyEstimate()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F97316] px-4 text-xs font-semibold text-white transition-transform active:scale-[0.98] hover:bg-orange-600 whitespace-nowrap"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? 'Copied!' : 'Copy Estimate'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-xs font-semibold text-slate-800 transition-transform active:scale-[0.98] hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-4 w-4 text-[#F97316]" />
              <span>Download CSV</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadSummary}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3.5 text-xs font-semibold text-slate-800 transition-transform active:scale-[0.98] hover:bg-slate-100 whitespace-nowrap"
            >
              <Download className="h-4 w-4 text-slate-600" />
              <span>Summary (.txt)</span>
            </button>
          </div>
        </div>

        {/* Structured Plain-Language Summary Grid */}
        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="space-y-1.5">
            <h4 className="text-xs font-bold text-slate-900">
              1. Customer Pricing &amp; Timeline
            </h4>
            <p className="text-xs leading-relaxed text-slate-600">
              At <strong className="font-mono text-slate-900 tabular-nums">{input.activeShops}</strong>{' '}
              active shops paying{' '}
              <strong className="font-mono text-slate-900 tabular-nums">
                {formatInr(input.monthlyPriceInr)}/mo
              </strong>{' '}
              ({formatInr(result.coreMrrInr)} MRR),{' '}
              {input.timeline === 'year1' ? (
                <>
                  Year 1 adds{' '}
                  <strong className="font-mono text-slate-900 tabular-nums">
                    {formatInr(input.oneTimeSetupFeeInr)}/shop
                  </strong>{' '}
                  one-time setup ({formatInr(result.annualSetupInr)}), bringing effective base revenue to{' '}
                </>
              ) : (
                <>Year 2+ excludes setup fees, generating recurring base revenue of </>
              )}
              <strong className="font-mono text-slate-900 tabular-nums">
                {formatInr(result.effectiveBaseRevenueAnnualInr)}/yr
              </strong>
              .
            </p>
          </div>

          <div className="space-y-1.5">
            <h4 className="text-xs font-bold text-slate-900">
              2. Automated Running Cost &amp; Levers
            </h4>
            <p className="text-xs leading-relaxed text-slate-600">
              Cost-lowering levers cut variable OpEx from{' '}
              <strong className="font-mono text-slate-900 tabular-nums">₹80.00</strong> to{' '}
              <strong className="font-mono text-[#16A34A] tabular-nums">
                {formatInr(result.optimizedVariablePerShopMo, 2)}/shop/mo
              </strong>{' '}
              — saving{' '}
              <strong className="font-mono text-[#16A34A] tabular-nums">
                {formatInr(result.monthlyVariableCostReduction)}/mo
              </strong>{' '}
              and lifting operating margin by{' '}
              <strong className="font-mono text-[#F97316] tabular-nums">
                +{result.marginUpliftPctPoints.toFixed(1)} pp
              </strong>
              . With auto-scaled infra ({result.infraTierLabel} at{' '}
              <strong className="font-mono text-slate-900 tabular-nums">
                {formatInr(result.infraMonthlyInr)}/mo
              </strong>
              ), total running cost is{' '}
              <strong className="font-mono text-slate-900 tabular-nums">
                {formatInr(result.totalRunningCostAnnualInr)}/yr
              </strong>
              .
            </p>
          </div>

          <div className="space-y-1.5">
            <h4 className="text-xs font-bold text-slate-900">
              3. Applicable Taxes &amp; Tax Relief (FY 2026–27)
            </h4>
            <p className="text-xs leading-relaxed text-slate-600">
              {result.gstApplicable ? (
                <>
                  Because annual turnover exceeds ₹20,00,000, 18% GST applies ({input.gstMode === 'extra' ? 'billed extra to client' : 'absorbed in fee'}) with net GST payable of{' '}
                  <strong className="font-mono text-slate-900 tabular-nums">
                    {formatInr(result.netGstPayableInr)}
                  </strong>{' '}
                  after{' '}
                  <strong className="font-mono text-slate-900 tabular-nums">
                    {formatInr(result.gstItcCreditInr)}
                  </strong>{' '}
                  ITC.{' '}
                </>
              ) : (
                <>Turnover is within ₹20,00,000, so GST is ₹0. </>
              )}
              After flat Maharashtra PTEC (₹2,500), taxable income is{' '}
              <strong className="font-mono text-slate-900 tabular-nums">
                {formatInr(result.incomeTaxBreakdown.taxableIncome)}
              </strong>{' '}
              with FY 2026–27 New Regime tax of{' '}
              <strong className="font-mono text-slate-900 tabular-nums">
                {formatInr(result.incomeTaxBreakdown.totalIncomeTax)}
              </strong>
              {result.incomeTaxSavedByReliefInr > 0
                ? ` (saving ${formatInr(result.incomeTaxSavedByReliefInr)} vs. Actual Profit).`
                : '.'}
            </p>
          </div>

          <div className="space-y-1.5">
            <h4 className="text-xs font-bold text-slate-900">
              4. Net Founder Take-Home &amp; Phase 2 USP Status
            </h4>
            <p className="text-xs leading-relaxed text-slate-600">
              Net founder take-home is{' '}
              <strong
                className={`font-mono tabular-nums ${
                  result.netAnnualTakeHomeInr >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                }`}
              >
                {formatInr(result.netAnnualTakeHomeInr)}/yr
              </strong>{' '}
              (
              <strong className="font-mono text-slate-900 tabular-nums">
                {formatInr(result.netMonthlyTakeHomeInr)}/mo
              </strong>{' '}
              avg). Phase 2 GST &amp; Tax Return Filing Assist USP is currently{' '}
              {input.phase2Enabled ? (
                <strong className="text-[#F97316]">
                  ON (Preview: {result.phase2AdoptedShops} shops adding +
                  {formatInr(result.phase2PreTaxProfitUnlockedAnnual)}/yr pre-tax profit)
                </strong>
              ) : (
                <strong className="text-slate-700">
                  OFF (MVP Year 1 baseline pure; toggle ON above to model +30% add-on upside)
                </strong>
              )}
              .
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
