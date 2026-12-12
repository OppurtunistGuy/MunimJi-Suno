import { normalizeAppLang, type AppLang, type SalesPeriodBucketDTO } from './toolsContract.ts';

export type RollupPeriodType = 'daily' | 'weekly' | 'monthly';

export interface RollupBucketSeed {
  periodType: RollupPeriodType;
  periodKey: string;
  label: string;
  startDate: string;
  endDate: string;
  startMs: number;
  endMs: number;
}

export interface RawSaleRow {
  skuId?: string;
  qtyBase?: number;
  totalAmountInr: number;
  paymentMode: string;
  soldAtMs: number;
}

const DAY_MS = 24 * 3600 * 1000;

export function getLocalDayStartMs(refDate: Date | number): number {
  const d = new Date(refDate);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function getMondayWeekStartMs(refDate: Date | number): number {
  const d = new Date(refDate);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return d.getTime();
}

export function getMonthStartMs(refDate: Date | number): number {
  const d = new Date(refDate);
  return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0).getTime();
}

export function formatIsoDateLocal(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildRollupKeysForTimestamp(tsMs: number): {
  dayKey: string;
  dayStartMs: number;
  dayEndMs: number;
  weekKey: string;
  weekStartMs: number;
  weekEndMs: number;
  monthKey: string;
  monthStartMs: number;
  monthEndMs: number;
} {
  const dayStartMs = getLocalDayStartMs(tsMs);
  const dayEndMs = dayStartMs + DAY_MS - 1;
  const dayKey = `day_${formatIsoDateLocal(dayStartMs)}`;

  const weekStartMs = getMondayWeekStartMs(tsMs);
  const weekEndMs = weekStartMs + 7 * DAY_MS - 1;
  const weekKey = `week_${formatIsoDateLocal(weekStartMs)}`;

  const d = new Date(tsMs);
  const monthStartMs = new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0).getTime();
  const monthEndMs = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999).getTime();
  const monthKey = `month_${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

  return {
    dayKey,
    dayStartMs,
    dayEndMs,
    weekKey,
    weekStartMs,
    weekEndMs,
    monthKey,
    monthStartMs,
    monthEndMs,
  };
}

interface PeriodLangText {
  weekLabel: (n: number) => string;
  dayLabel: (n: number, isoDate: string) => string;
  monthLabel: (isoMonth: string) => string;
  noSales: string;
  periodRangeJoiner: (startLabel: string, endLabel: string) => string;
  headline: (count: number, unit: RollupPeriodType, totalInr: number) => string;
}

const PERIOD_TEXT_BY_LANG: Record<AppLang, PeriodLangText> = {
  hi: {
    weekLabel: (n) => `हफ़्ता ${n}`,
    dayLabel: (_n, iso) => iso.slice(5),
    monthLabel: (iso) => iso,
    noSales: 'कोई बिक्री नहीं',
    periodRangeJoiner: (a, b) => `${a} से ${b}`,
    headline: (count, unit, total) => {
      const unitWord = unit === 'daily' ? 'दिन' : unit === 'monthly' ? 'महीने' : 'हफ़्तों';
      return `पिछले ${count} ${unitWord} की कुल बिक्री ₹${Math.round(total).toLocaleString('en-IN')}:`;
    },
  },
  mr: {
    weekLabel: (n) => `आठवडा ${n}`,
    dayLabel: (_n, iso) => iso.slice(5),
    monthLabel: (iso) => iso,
    noSales: 'विक्री नाही',
    periodRangeJoiner: (a, b) => `${a} ते ${b}`,
    headline: (count, unit, total) => {
      const unitWord = unit === 'daily' ? 'दिवस' : unit === 'monthly' ? 'महिने' : 'आठवडे';
      return `मागील ${count} ${unitWord} एकूण विक्री ₹${Math.round(total).toLocaleString('en-IN')}:`;
    },
  },
  gu: {
    weekLabel: (n) => `અઠવાડિયું ${n}`,
    dayLabel: (_n, iso) => iso.slice(5),
    monthLabel: (iso) => iso,
    noSales: 'કોઈ વેચાણ નથી',
    periodRangeJoiner: (a, b) => `${a} થી ${b}`,
    headline: (count, unit, total) => {
      const unitWord = unit === 'daily' ? 'દિવસ' : unit === 'monthly' ? 'મહિના' : 'અઠવાડિયા';
      return `છેલ્લા ${count} ${unitWord}નું કુલ વેચાણ ₹${Math.round(total).toLocaleString('en-IN')}:`;
    },
  },
  te: {
    weekLabel: (n) => `వారం ${n}`,
    dayLabel: (_n, iso) => iso.slice(5),
    monthLabel: (iso) => iso,
    noSales: 'అమ్మకాలు లేవు',
    periodRangeJoiner: (a, b) => `${a} – ${b}`,
    headline: (count, unit, total) => {
      const unitWord = unit === 'daily' ? 'రోజులు' : unit === 'monthly' ? 'నెలలు' : 'వారాలు';
      return `గత ${count} ${unitWord} మొత్తం అమ్మకాలు ₹${Math.round(total).toLocaleString('en-IN')}:`;
    },
  },
  kn: {
    weekLabel: (n) => `ವಾರ ${n}`,
    dayLabel: (_n, iso) => iso.slice(5),
    monthLabel: (iso) => iso,
    noSales: 'ಮಾರಾಟ ಇಲ್ಲ',
    periodRangeJoiner: (a, b) => `${a} – ${b}`,
    headline: (count, unit, total) => {
      const unitWord = unit === 'daily' ? 'ದಿನಗಳು' : unit === 'monthly' ? 'ತಿಂಗಳು' : 'ವಾರಗಳು';
      return `ಕಳೆದ ${count} ${unitWord} ಒಟ್ಟು ಮಾರಾಟ ₹${Math.round(total).toLocaleString('en-IN')}:`;
    },
  },
  bn: {
    weekLabel: (n) => `সপ্তাহ ${n}`,
    dayLabel: (_n, iso) => iso.slice(5),
    monthLabel: (iso) => iso,
    noSales: 'কোনো বিক্রি নেই',
    periodRangeJoiner: (a, b) => `${a} থেকে ${b}`,
    headline: (count, unit, total) => {
      const unitWord = unit === 'daily' ? 'দিন' : unit === 'monthly' ? 'মাস' : 'সপ্তাহ';
      return `গত ${count} ${unitWord} মোট বিক্রি ₹${Math.round(total).toLocaleString('en-IN')}:`;
    },
  },
  ta: {
    weekLabel: (n) => `வாரம் ${n}`,
    dayLabel: (_n, iso) => iso.slice(5),
    monthLabel: (iso) => iso,
    noSales: 'விற்பனை இல்லை',
    periodRangeJoiner: (a, b) => `${a} – ${b}`,
    headline: (count, unit, total) => {
      const unitWord = unit === 'daily' ? 'நாட்கள்' : unit === 'monthly' ? 'மாதம்' : 'வாரங்கள்';
      return `கடந்த ${count} ${unitWord} மொத்த விற்பனை ₹${Math.round(total).toLocaleString('en-IN')}:`;
    },
  },
  en: {
    weekLabel: (n) => `Week ${n}`,
    dayLabel: (_n, iso) => iso.slice(5),
    monthLabel: (iso) => iso,
    noSales: 'no sales',
    periodRangeJoiner: (a, b) => `${a}–${b}`,
    headline: (count, unit, total) => {
      const unitWord =
        unit === 'daily' ? (count === 1 ? 'day' : 'days') : unit === 'monthly' ? (count === 1 ? 'month' : 'months') : count === 1 ? 'week' : 'weeks';
      return `Last ${count} ${unitWord} total ₹${Math.round(total).toLocaleString('en-IN')}:`;
    },
  },
};

export function generatePeriodSeeds(
  unit: RollupPeriodType,
  count: number,
  lang: AppLang,
  nowMs = Date.now()
): RollupBucketSeed[] {
  const safeCount = Math.max(1, Math.min(12, Math.round(count || 1)));
  const activeLang = normalizeAppLang(lang);
  const pt = PERIOD_TEXT_BY_LANG[activeLang];
  const seeds: RollupBucketSeed[] = [];

  if (unit === 'daily') {
    const todayStart = getLocalDayStartMs(nowMs);
    for (let i = 0; i < safeCount; i++) {
      const startMs = todayStart - i * DAY_MS;
      const endMs = startMs + DAY_MS - 1;
      const iso = formatIsoDateLocal(startMs);
      seeds.push({
        periodType: 'daily',
        periodKey: `day_${iso}`,
        label: pt.dayLabel(i + 1, iso),
        startDate: iso,
        endDate: iso,
        startMs,
        endMs,
      });
    }
    return seeds;
  }

  if (unit === 'monthly') {
    const nowDate = new Date(nowMs);
    for (let i = 0; i < safeCount; i++) {
      const d = new Date(nowDate.getFullYear(), nowDate.getMonth() - i, 1, 0, 0, 0, 0);
      const startMs = d.getTime();
      const endMs = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999).getTime();
      const isoMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      seeds.push({
        periodType: 'monthly',
        periodKey: `month_${isoMonth}`,
        label: pt.monthLabel(isoMonth),
        startDate: formatIsoDateLocal(startMs),
        endDate: formatIsoDateLocal(endMs),
        startMs,
        endMs,
      });
    }
    return seeds;
  }

  const thisWeekStart = getMondayWeekStartMs(nowMs);
  for (let i = 0; i < safeCount; i++) {
    const startMs = thisWeekStart - i * 7 * DAY_MS;
    const endMs = startMs + 7 * DAY_MS - 1;
    const startIso = formatIsoDateLocal(startMs);
    seeds.push({
      periodType: 'weekly',
      periodKey: `week_${startIso}`,
      label: pt.weekLabel(i + 1),
      startDate: startIso,
      endDate: formatIsoDateLocal(endMs),
      startMs,
      endMs,
    });
  }
  return seeds;
}

export function buildPeriodBucketsFromRows(
  seeds: RollupBucketSeed[],
  rows: RawSaleRow[]
): SalesPeriodBucketDTO[] {
  const buckets = seeds.map((s) => ({
    periodKey: s.periodKey,
    label: s.label,
    startDate: s.startDate,
    endDate: s.endDate,
    totalSalesInr: 0,
    cashInr: 0,
    upiInr: 0,
    creditInr: 0,
    transactionCount: 0,
    _startMs: s.startMs,
    _endMs: s.endMs,
  }));

  for (const row of rows) {
    const soldAtMs = Number(row.soldAtMs);
    const amt = Number(row.totalAmountInr) || 0;
    for (const b of buckets) {
      if (soldAtMs >= b._startMs && soldAtMs <= b._endMs) {
        b.totalSalesInr += amt;
        b.transactionCount += 1;
        if (row.paymentMode === 'cash') b.cashInr += amt;
        else if (row.paymentMode === 'upi') b.upiInr += amt;
        else b.creditInr += amt;
        break;
      }
    }
  }

  return buckets.map(({ _startMs: _s, _endMs: _e, ...rest }) => rest);
}

/**
 * Collapses consecutive zero-sale periods into concise ranges
 * e.g. "Week 1: ₹14,850, Week 2–3: no sales"
 */
export function formatStructuredPeriodSummary(
  buckets: SalesPeriodBucketDTO[],
  unit: RollupPeriodType,
  lang: AppLang
): {
  collapsedParts: string[];
  collapsedSummaryText: string;
  spokenReply: string;
  totalSalesInr: number;
} {
  const activeLang = normalizeAppLang(lang);
  const pt = PERIOD_TEXT_BY_LANG[activeLang];
  const parts: string[] = [];
  let totalSalesInr = 0;
  let zeroRunStart: SalesPeriodBucketDTO | null = null;
  let zeroRunEnd: SalesPeriodBucketDTO | null = null;

  const flushZeroRun = () => {
    if (!zeroRunStart || !zeroRunEnd) return;
    if (zeroRunStart.periodKey === zeroRunEnd.periodKey) {
      parts.push(`${zeroRunStart.label}: ${pt.noSales}`);
    } else {
      parts.push(`${pt.periodRangeJoiner(zeroRunStart.label, zeroRunEnd.label)}: ${pt.noSales}`);
    }
    zeroRunStart = null;
    zeroRunEnd = null;
  };

  for (const bucket of buckets) {
    totalSalesInr += bucket.totalSalesInr;
    if (bucket.totalSalesInr <= 0 && bucket.transactionCount === 0) {
      if (!zeroRunStart) {
        zeroRunStart = bucket;
      }
      zeroRunEnd = bucket;
    } else {
      flushZeroRun();
      parts.push(`${bucket.label}: ₹${Math.round(bucket.totalSalesInr).toLocaleString('en-IN')}`);
    }
  }
  flushZeroRun();

  const collapsedSummaryText = parts.join(', ');
  const headline = pt.headline(buckets.length, unit, totalSalesInr);
  const spokenReply = `${headline} ${collapsedSummaryText}.`;
  return {
    collapsedParts: parts,
    collapsedSummaryText,
    spokenReply,
    totalSalesInr,
  };
}
