export type EstimatorTimeline = 'year1' | 'year2_plus';
export type EstimatorGstMode = 'extra' | 'inclusive';
export type EstimatorTaxRelief = 'actual' | '44ad' | '44ada' | '80iac';

export interface EstimatorLevers {
  hybridSttFlashLite: boolean; // Lever 1: ₹36.00 -> ₹10.80 (saves ₹25.20/shop/mo)
  metaCloudBatch: boolean;     // Lever 2: ₹31.50 -> ₹3.45  (saves ₹28.05/shop/mo)
  zeroMdrBatchSync: boolean;   // Lever 3: ₹12.50 -> ₹4.25  (saves ₹8.25/shop/mo)
}

export interface EstimatorInput {
  activeShops: number;
  monthlyPriceInr: number;
  oneTimeSetupFeeInr: number;
  otherAnnualIncomeInr: number;
  itcEligibleOpexPct: number;
  timeline: EstimatorTimeline;
  gstMode: EstimatorGstMode;
  taxRelief: EstimatorTaxRelief;
  levers: EstimatorLevers;
  phase2Enabled: boolean;
}

export const DEFAULT_ESTIMATOR_INPUT: EstimatorInput = {
  activeShops: 50,
  monthlyPriceInr: 299,
  oneTimeSetupFeeInr: 499,
  otherAnnualIncomeInr: 0,
  itcEligibleOpexPct: 0,
  timeline: 'year1',
  gstMode: 'extra',
  taxRelief: 'actual',
  levers: {
    hybridSttFlashLite: true,
    metaCloudBatch: true,
    zeroMdrBatchSync: true,
  },
  phase2Enabled: false,
};

export const BASELINE_COSTS_PER_SHOP = {
  aiVoice: 36.0,
  messaging: 31.5,
  paymentsStorage: 12.5,
  total: 80.0,
} as const;

export const OPTIMIZED_COSTS_PER_SHOP = {
  aiVoice: 10.8,
  messaging: 3.45,
  paymentsStorage: 4.25,
  total: 18.5,
} as const;

export const INFRA_TIERS = [
  { id: 'tier_1', label: '1–50 shops', min: 1, max: 50, monthlyInr: 1500 },
  { id: 'tier_2', label: '51–250 shops', min: 51, max: 250, monthlyInr: 2500 },
  { id: 'tier_3', label: '251–1,000 shops', min: 251, max: 1000, monthlyInr: 5000 },
  { id: 'tier_4', label: '1,001+ shops', min: 1001, max: Infinity, monthlyInr: 10000 },
] as const;

export const GST_THRESHOLD_INR = 2_000_000;
export const GST_RATE = 0.18;
export const MAHARASHTRA_PTEC_ANNUAL_INR = 2500;
export const PHASE2_ADOPTION_RATE = 0.3;
export const PHASE2_PRICE_PER_SHOP_MO = 149;
export const PHASE2_VAR_COST_PER_SHOP_MO = 25;

export function getAutomatedInfraMonthlyCost(shops: number): {
  tierId: string;
  tierLabel: string;
  monthlyInr: number;
} {
  const n = Math.max(1, Math.round(shops));
  const found =
    INFRA_TIERS.find((t) => n >= t.min && n <= t.max) || INFRA_TIERS[INFRA_TIERS.length - 1];
  return {
    tierId: found.id,
    tierLabel: found.label,
    monthlyInr: found.monthlyInr,
  };
}

export interface Fy2627TaxBreakdown {
  taxableIncome: number;
  rawSlabTax: number;
  rebate87aApplied: boolean;
  marginalReliefApplied: boolean;
  marginalReliefSaved: number;
  taxAfterRelief: number;
  cess4Pct: number;
  totalIncomeTax: number;
}

/**
 * FY 2026–27 New Tax Regime:
 * - Slabs: 0–4L: 0%, 4–8L: 5%, 8–12L: 10%, 12–16L: 15%, 16–20L: 20%, 20–24L: 25%, >24L: 30%
 * - Section 87A rebate: ₹0 tax up to ₹12,00,000 taxable income
 * - Marginal relief above ₹12,00,000: tax before cess capped at (taxableIncome - 12,00,000)
 * - Plus 4% Health & Education Cess
 */
export function computeFy2627NewRegimeTax(taxableIncomeRaw: number): Fy2627TaxBreakdown {
  const taxableIncome = Math.max(0, Math.round(taxableIncomeRaw));
  if (taxableIncome <= 1_200_000) {
    return {
      taxableIncome,
      rawSlabTax: 0,
      rebate87aApplied: taxableIncome > 400_000,
      marginalReliefApplied: false,
      marginalReliefSaved: 0,
      taxAfterRelief: 0,
      cess4Pct: 0,
      totalIncomeTax: 0,
    };
  }

  let rawSlabTax = 0;
  const slabs: Array<{ from: number; to: number; rate: number }> = [
    { from: 0, to: 400_000, rate: 0 },
    { from: 400_000, to: 800_000, rate: 0.05 },
    { from: 800_000, to: 1_200_000, rate: 0.1 },
    { from: 1_200_000, to: 1_600_000, rate: 0.15 },
    { from: 1_600_000, to: 2_000_000, rate: 0.2 },
    { from: 2_000_000, to: 2_400_000, rate: 0.25 },
    { from: 2_400_000, to: Infinity, rate: 0.3 },
  ];

  for (const slab of slabs) {
    if (taxableIncome > slab.from) {
      const taxableSlice = Math.min(taxableIncome, slab.to) - slab.from;
      rawSlabTax += taxableSlice * slab.rate;
    }
  }

  const excessOver12L = taxableIncome - 1_200_000;
  const marginalReliefApplied = rawSlabTax > excessOver12L;
  const taxAfterRelief = marginalReliefApplied ? excessOver12L : rawSlabTax;
  const marginalReliefSaved = marginalReliefApplied ? rawSlabTax - excessOver12L : 0;
  const cess4Pct = taxAfterRelief * 0.04;
  const totalIncomeTax = Math.round(taxAfterRelief + cess4Pct);

  return {
    taxableIncome,
    rawSlabTax: Math.round(rawSlabTax),
    rebate87aApplied: false,
    marginalReliefApplied,
    marginalReliefSaved: Math.round(marginalReliefSaved),
    taxAfterRelief: Math.round(taxAfterRelief),
    cess4Pct: Math.round(cess4Pct),
    totalIncomeTax,
  };
}

export interface EstimatorResult {
  // Per-shop automated costs
  aiVoicePerShopMo: number;
  messagingPerShopMo: number;
  paymentsPerShopMo: number;
  optimizedVariablePerShopMo: number;
  baselineVariablePerShopMo: number;
  savedPerShopMo: number;
  monthlyVariableCostReduction: number;
  annualVariableCostReduction: number;

  // Automated fixed infra
  infraTierId: string;
  infraTierLabel: string;
  infraMonthlyInr: number;
  infraAnnualInr: number;

  // Core SaaS revenue (MVP / Phase 1)
  coreMrrInr: number;
  coreAnnualSubscriptionInr: number;
  annualSetupInr: number;

  // Phase 2 USP hook (Roadmap Preview)
  phase2AdoptedShops: number;
  phase2MrrInr: number;
  phase2AnnualRevenueInr: number;
  phase2MonthlyVarCostInr: number;
  phase2AnnualVarCostInr: number;
  phase2PreTaxProfitUnlockedAnnual: number;
  phase2PreTaxProfitUnlockedMonthly: number;

  // Combined billed & GST
  grossAnnualPreGstTurnover: number;
  gstApplicable: boolean;
  grossOutputGstInr: number;
  eligibleItcOpexInr: number;
  gstItcCreditInr: number;
  netGstPayableInr: number;
  cgstInr: number;
  sgstInr: number;
  clientTotalBilledAnnualInr: number;
  effectiveBaseRevenueAnnualInr: number;

  // Total operating costs & margins
  optimizedVariableAnnualInr: number;
  baselineVariableAnnualInr: number;
  totalRunningCostMonthlyInr: number;
  totalRunningCostAnnualInr: number;
  baselineRunningCostAnnualInr: number;
  optimizedOperatingMarginPct: number;
  baselineOperatingMarginPct: number;
  marginUpliftPctPoints: number;

  // Taxes & Net Founder Take-Home
  ptecAnnualInr: number;
  actualBusinessProfitAnnualInr: number;
  taxableBusinessIncomeAnnualInr: number;
  incomeTaxBreakdown: Fy2627TaxBreakdown;
  baselineActualTaxBreakdown: Fy2627TaxBreakdown;
  incomeTaxSavedByReliefInr: number;
  totalAnnualTaxesInr: number; // Net GST (if inclusive absorbed, already subtracted from effective base) + PTEC + Income Tax
  netAnnualTakeHomeInr: number;
  netMonthlyTakeHomeInr: number;
}

export function calculateSaaSEstimator(input: EstimatorInput): EstimatorResult {
  const shops = Math.max(1, Math.min(5000, Math.round(input.activeShops || 1)));
  const monthlyPrice = Math.max(0, Number(input.monthlyPriceInr || 0));
  const setupFee = Math.max(0, Number(input.oneTimeSetupFeeInr || 0));
  const otherIncome = Math.max(0, Number(input.otherAnnualIncomeInr || 0));
  const itcPct = Math.max(0, Math.min(100, Number(input.itcEligibleOpexPct || 0)));

  // 1. Automated Variable Cost Levers
  const aiVoicePerShopMo = input.levers.hybridSttFlashLite
    ? OPTIMIZED_COSTS_PER_SHOP.aiVoice
    : BASELINE_COSTS_PER_SHOP.aiVoice;
  const messagingPerShopMo = input.levers.metaCloudBatch
    ? OPTIMIZED_COSTS_PER_SHOP.messaging
    : BASELINE_COSTS_PER_SHOP.messaging;
  const paymentsPerShopMo = input.levers.zeroMdrBatchSync
    ? OPTIMIZED_COSTS_PER_SHOP.paymentsStorage
    : BASELINE_COSTS_PER_SHOP.paymentsStorage;

  const optimizedVariablePerShopMo = Number(
    (aiVoicePerShopMo + messagingPerShopMo + paymentsPerShopMo).toFixed(2)
  );
  const baselineVariablePerShopMo = BASELINE_COSTS_PER_SHOP.total;
  const savedPerShopMo = Number(
    (baselineVariablePerShopMo - optimizedVariablePerShopMo).toFixed(2)
  );

  const monthlyVariableCostReduction = Number((savedPerShopMo * shops).toFixed(2));
  const annualVariableCostReduction = Number((monthlyVariableCostReduction * 12).toFixed(2));

  // 2. Automated Fixed Infra Tier
  const infra = getAutomatedInfraMonthlyCost(shops);
  const infraAnnualInr = infra.monthlyInr * 12;

  // 3. Core Pricing & Timeline Revenue
  const coreMrrInr = shops * monthlyPrice;
  const coreAnnualSubscriptionInr = coreMrrInr * 12;
  const annualSetupInr = input.timeline === 'year1' ? shops * setupFee : 0;

  // 4. Phase 2 USP Hook
  const phase2AdoptedShops = input.phase2Enabled ? Math.round(shops * PHASE2_ADOPTION_RATE) : 0;
  const phase2MrrInr = phase2AdoptedShops * PHASE2_PRICE_PER_SHOP_MO;
  const phase2AnnualRevenueInr = phase2MrrInr * 12;
  const phase2MonthlyVarCostInr = phase2AdoptedShops * PHASE2_VAR_COST_PER_SHOP_MO;
  const phase2AnnualVarCostInr = phase2MonthlyVarCostInr * 12;
  const phase2PreTaxProfitUnlockedAnnual = phase2AnnualRevenueInr - phase2AnnualVarCostInr;
  const phase2PreTaxProfitUnlockedMonthly = phase2MrrInr - phase2MonthlyVarCostInr;

  // 5. Operating Costs
  const optimizedVariableAnnualInr = Math.round(optimizedVariablePerShopMo * shops * 12);
  const baselineVariableAnnualInr = Math.round(baselineVariablePerShopMo * shops * 12);
  const totalRunningCostAnnualInr =
    optimizedVariableAnnualInr + infraAnnualInr + phase2AnnualVarCostInr;
  const totalRunningCostMonthlyInr = totalRunningCostAnnualInr / 12;
  const baselineRunningCostAnnualInr =
    baselineVariableAnnualInr + infraAnnualInr + phase2AnnualVarCostInr;

  // 6. GST Calculation (18% when > ₹20,00,000)
  const grossAnnualSales = coreAnnualSubscriptionInr + annualSetupInr + phase2AnnualRevenueInr;
  const gstApplicable = grossAnnualSales > GST_THRESHOLD_INR;

  let grossOutputGstInr = 0;
  let clientTotalBilledAnnualInr = grossAnnualSales;
  let preItcBaseRevenue = grossAnnualSales;

  if (gstApplicable) {
    if (input.gstMode === 'extra') {
      grossOutputGstInr = Math.round(grossAnnualSales * GST_RATE);
      clientTotalBilledAnnualInr = grossAnnualSales + grossOutputGstInr;
      preItcBaseRevenue = grossAnnualSales;
    } else {
      grossOutputGstInr = Math.round(grossAnnualSales * (18 / 118));
      clientTotalBilledAnnualInr = grossAnnualSales;
      preItcBaseRevenue = grossAnnualSales - grossOutputGstInr;
    }
  }

  const eligibleItcOpexInr = Math.round(totalRunningCostAnnualInr * (itcPct / 100));
  const gstItcCreditInr = gstApplicable ? Math.round(eligibleItcOpexInr * GST_RATE) : 0;
  const netGstPayableInr = Math.max(0, grossOutputGstInr - gstItcCreditInr);
  const cgstInr = Math.round(netGstPayableInr / 2);
  const sgstInr = netGstPayableInr - cgstInr;

  // In GST Inclusive mode, ITC reduces the GST absorbed by the founder
  const effectiveBaseRevenueAnnualInr =
    gstApplicable && input.gstMode === 'inclusive'
      ? grossAnnualSales - netGstPayableInr
      : preItcBaseRevenue;

  // 7. Operating Margins & Uplift
  const optimizedOperatingMarginPct =
    effectiveBaseRevenueAnnualInr > 0
      ? ((effectiveBaseRevenueAnnualInr - totalRunningCostAnnualInr) /
          effectiveBaseRevenueAnnualInr) *
        100
      : 0;
  const baselineOperatingMarginPct =
    effectiveBaseRevenueAnnualInr > 0
      ? ((effectiveBaseRevenueAnnualInr - baselineRunningCostAnnualInr) /
          effectiveBaseRevenueAnnualInr) *
        100
      : 0;
  const marginUpliftPctPoints = optimizedOperatingMarginPct - baselineOperatingMarginPct;

  // 8. PTEC + FY 2026–27 Income Tax
  const ptecAnnualInr = MAHARASHTRA_PTEC_ANNUAL_INR;
  const actualBusinessProfitAnnualInr = Math.max(
    0,
    effectiveBaseRevenueAnnualInr - totalRunningCostAnnualInr - ptecAnnualInr
  );

  let taxableBusinessIncomeAnnualInr = actualBusinessProfitAnnualInr;
  if (input.taxRelief === '44ad') {
    taxableBusinessIncomeAnnualInr = Math.round(effectiveBaseRevenueAnnualInr * 0.06);
  } else if (input.taxRelief === '44ada') {
    taxableBusinessIncomeAnnualInr = Math.round(effectiveBaseRevenueAnnualInr * 0.5);
  } else if (input.taxRelief === '80iac') {
    taxableBusinessIncomeAnnualInr = 0;
  }

  const incomeTaxBreakdown = computeFy2627NewRegimeTax(
    taxableBusinessIncomeAnnualInr + otherIncome
  );
  const baselineActualTaxBreakdown = computeFy2627NewRegimeTax(
    actualBusinessProfitAnnualInr + otherIncome
  );
  const incomeTaxSavedByReliefInr =
    baselineActualTaxBreakdown.totalIncomeTax - incomeTaxBreakdown.totalIncomeTax;

  // Net founder take-home is after running costs, PTEC, and Income Tax (and after absorbed GST in inclusive mode)
  const netAnnualTakeHomeInr =
    effectiveBaseRevenueAnnualInr -
    totalRunningCostAnnualInr -
    ptecAnnualInr -
    incomeTaxBreakdown.totalIncomeTax;
  const netMonthlyTakeHomeInr = netAnnualTakeHomeInr / 12;

  const totalAnnualTaxesInr =
    (input.gstMode === 'inclusive' ? netGstPayableInr : 0) +
    ptecAnnualInr +
    incomeTaxBreakdown.totalIncomeTax;

  return {
    aiVoicePerShopMo,
    messagingPerShopMo,
    paymentsPerShopMo,
    optimizedVariablePerShopMo,
    baselineVariablePerShopMo,
    savedPerShopMo,
    monthlyVariableCostReduction,
    annualVariableCostReduction,
    infraTierId: infra.tierId,
    infraTierLabel: infra.tierLabel,
    infraMonthlyInr: infra.monthlyInr,
    infraAnnualInr,
    coreMrrInr,
    coreAnnualSubscriptionInr,
    annualSetupInr,
    phase2AdoptedShops,
    phase2MrrInr,
    phase2AnnualRevenueInr,
    phase2MonthlyVarCostInr,
    phase2AnnualVarCostInr,
    phase2PreTaxProfitUnlockedAnnual,
    phase2PreTaxProfitUnlockedMonthly,
    grossAnnualPreGstTurnover: grossAnnualSales,
    gstApplicable,
    grossOutputGstInr,
    eligibleItcOpexInr,
    gstItcCreditInr,
    netGstPayableInr,
    cgstInr,
    sgstInr,
    clientTotalBilledAnnualInr,
    effectiveBaseRevenueAnnualInr,
    optimizedVariableAnnualInr,
    baselineVariableAnnualInr,
    totalRunningCostMonthlyInr,
    totalRunningCostAnnualInr,
    baselineRunningCostAnnualInr,
    optimizedOperatingMarginPct,
    baselineOperatingMarginPct,
    marginUpliftPctPoints,
    ptecAnnualInr,
    actualBusinessProfitAnnualInr,
    taxableBusinessIncomeAnnualInr,
    incomeTaxBreakdown,
    baselineActualTaxBreakdown,
    incomeTaxSavedByReliefInr,
    totalAnnualTaxesInr,
    netAnnualTakeHomeInr,
    netMonthlyTakeHomeInr,
  };
}

export function formatInr(val: number, decimals = 0): string {
  const num = Number(val) || 0;
  const absFormatted = Math.abs(num).toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return num < 0 ? `-₹${absFormatted}` : `₹${absFormatted}`;
}

export function buildFormattedEstimateText(
  input: EstimatorInput,
  res: EstimatorResult
): string {
  const timelineLabel =
    input.timeline === 'year1'
      ? 'Year 1 (Includes One-Time Setup)'
      : 'Year 2+ (Recurring Only)';
  const gstLabel =
    input.gstMode === 'extra'
      ? 'GST Extra (+18% to Client)'
      : 'GST Inclusive (Absorbed by Founder)';
  const reliefLabels: Record<EstimatorTaxRelief, string> = {
    actual: 'Actual Profit',
    '44ad': 'Sec 44AD (6% Digital)',
    '44ada': 'Sec 44ADA (50% Prof.)',
    '80iac': 'DPIIT 80-IAC (0%)',
  };

  const lines = [
    'MUNIM JI - BY TEAM SAKHI SPEAKS PRODUCT BY THINKABLE & CO',
    'SAAS REVENUE, COST-LOWERING & TAX ESTIMATE (FY 2026-27)',
    '====================================================================',
    `Scale & Timeline : ${input.activeShops} Active Shops | ${timelineLabel}`,
    '',
    '1. CUSTOMER PRICING & REVENUE',
    `   - Monthly Subscription : ${formatInr(input.monthlyPriceInr)}/shop/mo (${formatInr(res.coreMrrInr)}/mo | ${formatInr(res.coreAnnualSubscriptionInr)}/yr)`,
    `   - One-Time Setup Fee   : ${input.timeline === 'year1' ? `${formatInr(input.oneTimeSetupFeeInr)}/shop (${formatInr(res.annualSetupInr)} Year 1)` : '₹0 (Excluded in Year 2+)'}`,
    `   - Phase 2 Filing USP   : ${input.phase2Enabled ? `ACTIVE PREVIEW (${res.phase2AdoptedShops} shops @ ₹149/mo = +${formatInr(res.phase2AnnualRevenueInr)}/yr)` : 'OFF (MVP Year 1 Baseline Only)'}`,
    `   - Effective Base Rev.  : ${formatInr(res.effectiveBaseRevenueAnnualInr)}/yr`,
    '',
    '2. AUTOMATED RUNNING COST & COST-LOWERING LEVERS',
    `   - Unoptimized Baseline : ₹80.00/shop/mo (${formatInr(res.baselineVariableAnnualInr)}/yr variable)`,
    `   - Current Variable Cost: ${formatInr(res.optimizedVariablePerShopMo, 2)}/shop/mo (${formatInr(res.optimizedVariableAnnualInr)}/yr)`,
    `     • Lever 1 (Hybrid STT + Flash-Lite): ${input.levers.hybridSttFlashLite ? 'ON (₹10.80)' : 'OFF (₹36.00)'}`,
    `     • Lever 2 (Meta Cloud API + Batch) : ${input.levers.metaCloudBatch ? 'ON (₹3.45)' : 'OFF (₹31.50)'}`,
    `     • Lever 3 (Zero-MDR UPI + Sync)    : ${input.levers.zeroMdrBatchSync ? 'ON (₹4.25)' : 'OFF (₹12.50)'}`,
    `   - Infra Tier (Auto)    : ${res.infraTierLabel} -> ${formatInr(res.infraMonthlyInr)}/mo (${formatInr(res.infraAnnualInr)}/yr)`,
    `   - Total Running Cost   : ${formatInr(res.totalRunningCostMonthlyInr)}/mo (${formatInr(res.totalRunningCostAnnualInr)}/yr)`,
    `   - Cost-Lowering Saved  : ${formatInr(res.savedPerShopMo, 2)}/shop/mo | ${formatInr(res.monthlyVariableCostReduction)}/mo | +${res.marginUpliftPctPoints.toFixed(1)} pp margin uplift`,
    '',
    '3. APPLICABLE TAXES & TAX RELIEF (FY 2026-27)',
    `   - GST Mode & Status    : ${gstLabel} | ${res.gstApplicable ? `18% GST Active (Net Payable: ${formatInr(res.netGstPayableInr)} after ${formatInr(res.gstItcCreditInr)} ITC)` : 'Exempt (Turnover <= ₹20,00,000)'}`,
    `   - Maharashtra PTEC     : ${formatInr(res.ptecAnnualInr)}/yr`,
    `   - Income Tax Relief    : ${reliefLabels[input.taxRelief]} (Taxable Income: ${formatInr(res.incomeTaxBreakdown.taxableIncome)})`,
    `   - FY 26-27 Income Tax  : ${formatInr(res.incomeTaxBreakdown.totalIncomeTax)}/yr${res.incomeTaxSavedByReliefInr > 0 ? ` (Saved ${formatInr(res.incomeTaxSavedByReliefInr)} vs Actual Profit)` : ''}`,
    '',
    '4. NET FOUNDER TAKE-HOME',
    `   - Annual Net Take-Home : ${formatInr(res.netAnnualTakeHomeInr)}/yr`,
    `   - Monthly Average      : ${formatInr(res.netMonthlyTakeHomeInr)}/mo`,
    `   - Operating Margin     : ${res.optimizedOperatingMarginPct.toFixed(1)}% (vs ${res.baselineOperatingMarginPct.toFixed(1)}% unoptimized)`,
  ];

  return lines.join('\n');
}

export function buildEstimatorCsv(input: EstimatorInput, res: EstimatorResult): string {
  const rows: Array<[string, string | number]> = [
    ['Metric', 'Value'],
    ['Active Shops', input.activeShops],
    ['Timeline', input.timeline === 'year1' ? 'Year 1 (Includes Setup)' : 'Year 2+ (Recurring Only)'],
    ['Monthly Plan Price (INR)', input.monthlyPriceInr],
    ['One-Time Setup Fee (INR)', input.timeline === 'year1' ? input.oneTimeSetupFeeInr : 0],
    ['GST Mode', input.gstMode === 'extra' ? 'GST Extra (+18%)' : 'GST Inclusive'],
    ['Income Tax Relief Mode', input.taxRelief],
    ['Lever 1 Hybrid STT + Flash-Lite', input.levers.hybridSttFlashLite ? 'ON' : 'OFF'],
    ['Lever 2 Meta Cloud API + Batch', input.levers.metaCloudBatch ? 'ON' : 'OFF'],
    ['Lever 3 Zero-MDR UPI + Batch Sync', input.levers.zeroMdrBatchSync ? 'ON' : 'OFF'],
    ['Phase 2 GST/ITR USP Preview', input.phase2Enabled ? 'ON (30% @ ₹149/mo)' : 'OFF'],
    ['Core MRR (INR)', res.coreMrrInr],
    ['Phase 2 MRR (INR)', res.phase2MrrInr],
    ['Effective Annual Base Revenue (INR)', Math.round(res.effectiveBaseRevenueAnnualInr)],
    ['Variable Cost Per Shop / Mo (INR)', res.optimizedVariablePerShopMo],
    ['Baseline Variable Cost Per Shop / Mo (INR)', res.baselineVariablePerShopMo],
    ['Saved Per Shop / Mo (INR)', res.savedPerShopMo],
    ['Monthly Cost Reduction (INR)', Math.round(res.monthlyVariableCostReduction)],
    ['Margin Uplift (Percentage Points)', Number(res.marginUpliftPctPoints.toFixed(2))],
    ['Automated Infra Tier', res.infraTierLabel],
    ['Fixed Infra / Mo (INR)', res.infraMonthlyInr],
    ['Total Running Cost / Yr (INR)', res.totalRunningCostAnnualInr],
    ['GST Applicable (>20L)', res.gstApplicable ? 'Yes' : 'No'],
    ['Net GST Payable / Yr (INR)', res.netGstPayableInr],
    ['Maharashtra PTEC / Yr (INR)', res.ptecAnnualInr],
    ['Taxable Income (INR)', res.incomeTaxBreakdown.taxableIncome],
    ['FY 2026-27 Income Tax / Yr (INR)', res.incomeTaxBreakdown.totalIncomeTax],
    ['Tax Saved vs Actual Profit (INR)', res.incomeTaxSavedByReliefInr],
    ['Net Founder Take-Home / Yr (INR)', Math.round(res.netAnnualTakeHomeInr)],
    ['Net Founder Take-Home / Mo Avg (INR)', Math.round(res.netMonthlyTakeHomeInr)],
  ];

  return rows
    .map(([k, v]) => `"${String(k).replace(/"/g, '""')}","${String(v).replace(/"/g, '""')}"`)
    .join('\n');
}
