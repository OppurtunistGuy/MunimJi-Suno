import {
  cleanPartyQuery,
  diceSimilarity,
  normalizeSpokenQuery,
  type MinimalLocationForMatch,
  type MinimalSkuForMatch,
} from './counterResilience.ts';
import { getRuntimeMessages } from './localizedRuntimeMessages.ts';
import { normalizeAppLang, type AppLang } from './toolsContract.ts';

export interface SearchableSkuRecord extends MinimalSkuForMatch {
  lowStockThreshold?: number;
}

export interface SearchableBalanceRecord {
  skuId: string;
  locationId: string;
  baseQty: number;
}

export interface SearchablePartyRecord {
  id: string;
  name: string;
  phone?: string | null;
  currentBalanceInr: number;
  lastActivity?: string;
}

export interface SearchableCashflowRecord {
  id: string;
  partyName: string;
  kind: 'receivable' | 'payable';
  category?: string | null;
  amountInr: number;
  dueDate?: string;
  settled?: boolean;
}

export interface SearchableSaleRecord {
  id: string;
  amountInr: number;
  paymentMode: 'cash' | 'upi' | 'credit';
  dateKey?: string;
  createdAt?: string;
  note?: string;
}

export interface FullStoreSearchDataset {
  locations: MinimalLocationForMatch[];
  skus: SearchableSkuRecord[];
  balances: SearchableBalanceRecord[];
  parties: SearchablePartyRecord[];
  cashflowEntries: SearchableCashflowRecord[];
  sales: SearchableSaleRecord[];
  hideFinancials?: boolean;
}

export interface SkuSearchHit {
  type: 'sku';
  id: string;
  label: string;
  score: number;
  totalBaseQty: number;
  baseUnit: string;
  branchSummary: string;
  balances: Array<{ locationId: string; locationName: string; baseQty: number }>;
}

export interface PartySearchHit {
  type: 'party';
  id: string;
  label: string;
  score: number;
  currentBalanceInr: number;
  phone: string | null;
}

export interface CashflowSearchHit {
  type: 'cashflow';
  id: string;
  label: string;
  score: number;
  kind: 'receivable' | 'payable';
  amountInr: number;
  category: string;
  dueDate: string;
}

export interface SalesSearchHit {
  type: 'sale';
  label: string;
  score: number;
  count: number;
  totalInr: number;
  paymentMode?: 'cash' | 'upi' | 'credit';
}

export type FullSearchHit = SkuSearchHit | PartySearchHit | CashflowSearchHit | SalesSearchHit;

export interface FullStoreSearchResult {
  matched: boolean;
  requiresDisambiguation: boolean;
  query: string;
  skus: SkuSearchHit[];
  parties: PartySearchHit[];
  cashflow: CashflowSearchHit[];
  sales: SalesSearchHit[];
  reply: string;
  analyticsKind: 'stock' | 'cashflow' | 'sales' | null;
}

const SEARCH_FILLER_TOKENS = new Set([
  'kitna',
  'kitni',
  'kitne',
  'kiti',
  'stock',
  'inventory',
  'udhaar',
  'udhar',
  'baki',
  'baaki',
  'hisab',
  'hisaab',
  'cashflow',
  'sale',
  'sales',
  'bikri',
  'vikri',
  'total',
  'kaunsa',
  'kaun',
  'kiska',
  'kiski',
  'konacha',
  'koni',
  'check',
  'show',
  'tell',
  'batao',
  'bata',
  'sanga',
  'dakhva',
  'branch',
  'branches',
  'all',
  'sabhi',
  'sagle',
  'saglya',
  'madhe',
  'mein',
  'hai',
  'hain',
  'aahe',
  'ka',
  'ki',
  'ke',
  'ko',
  'se',
  'price',
  'rate',
  'स्टॉक',
  'उधार',
  'बाकी',
  'बिक्री',
  'विक्री',
  'किती',
  'कितना',
  'बताओ',
  'सांगा',
  'सगळ्या',
  'ब्रांचेस',
  'मध्ये',
  'है',
  'आहे',
]);

const SEARCH_COPY: Record<
  AppLang,
  {
    askWhichOne: (query: string, list: string) => string;
    partyLine: (name: string, amt: number) => string;
    cashflowReceivable: (name: string, amt: number) => string;
    cashflowPayable: (name: string, amt: number) => string;
    salesSummaryLine: (label: string, count: number, total: number) => string;
    notFoundAnywhere: (query: string) => string;
  }
> = {
  hi: {
    askWhichOne: (q, list) =>
      `"${q}" से मिलते-जुलते कई रिकॉर्ड मिले — बताइए आप किसके बारे में पूछ रहे हैं?\n${list}`,
    partyLine: (name, amt) =>
      `${name}: बकाया उधार **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    cashflowReceivable: (name, amt) =>
      `${name} (लेना बाकी): **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    cashflowPayable: (name, amt) =>
      `${name} (देना बाकी): **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    salesSummaryLine: (label, count, total) =>
      `${label}: ${count} बिल, कुल **₹${Math.round(total).toLocaleString('en-IN')}**`,
    notFoundAnywhere: (q) =>
      `"${q}" से जुड़ा कोई स्टॉक, बिक्री, उधार या कैश फ्लो रिकॉर्ड नहीं मिला। कृपया नाम दोहराएँ।`,
  },
  mr: {
    askWhichOne: (q, list) =>
      `"${q}" शी जुळणारे अनेक रेकॉर्ड सापडले — यातील नेमके कोणते तपासायचे आहे?\n${list}`,
    partyLine: (name, amt) =>
      `${name}: बाकी उधार **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    cashflowReceivable: (name, amt) =>
      `${name} (येणे बाकी): **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    cashflowPayable: (name, amt) =>
      `${name} (देणे बाकी): **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    salesSummaryLine: (label, count, total) =>
      `${label}: ${count} नोंदी, एकूण **₹${Math.round(total).toLocaleString('en-IN')}**`,
    notFoundAnywhere: (q) =>
      `"${q}" साठी कोणताही स्टॉक, विक्री, उधार किंवा हिशोब रेकॉर्ड सापडला नाही. कृपया नाव पुन्हा सांगा.`,
  },
  gu: {
    askWhichOne: (q, list) =>
      `"${q}" સાથે મળતા ઘણા રેકોર્ડ મળ્યા — તમે કયા વિશે પૂછી રહ્યા છો?\n${list}`,
    partyLine: (name, amt) =>
      `${name}: બાકી ઉધાર **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    cashflowReceivable: (name, amt) =>
      `${name} (લેવાના બાકી): **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    cashflowPayable: (name, amt) =>
      `${name} (ચૂકવવાના બાકી): **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    salesSummaryLine: (label, count, total) =>
      `${label}: ${count} એન્ટ્રી, કુલ **₹${Math.round(total).toLocaleString('en-IN')}**`,
    notFoundAnywhere: (q) =>
      `"${q}" માટે કોઈ સ્ટોક, વેચાણ, ઉધાર કે કેશ ફ્લો રેકોર્ડ મળ્યો નથી.`,
  },
  te: {
    askWhichOne: (q, list) =>
      `"${q}" కి సరిపోయే అనేక రికార్డులు కనిపించాయి — మీరు దేని గురించి అడుగుతున్నారు?\n${list}`,
    partyLine: (name, amt) =>
      `${name}: బాకీ ఉధార్ **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    cashflowReceivable: (name, amt) =>
      `${name} (రావాల్సింది): **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    cashflowPayable: (name, amt) =>
      `${name} (చెల్లించాల్సింది): **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    salesSummaryLine: (label, count, total) =>
      `${label}: ${count} బిల్లులు, మొత్తం **₹${Math.round(total).toLocaleString('en-IN')}**`,
    notFoundAnywhere: (q) =>
      `"${q}" కు సంబంధించి స్టాక్, అమ్మకం, ఉధార్ లేదా నగదు రికార్డు కనబడలేదు.`,
  },
  kn: {
    askWhichOne: (q, list) =>
      `"${q}" ಗೆ ಹೊಂದಿಕೆಯಾಗುವ ಹಲವು ದಾಖಲೆಗಳು ಸಿಕ್ಕಿವೆ — ನೀವು ಯಾವುದರ ಬಗ್ಗೆ ಕೇಳುತ್ತಿದ್ದೀರಿ?\n${list}`,
    partyLine: (name, amt) =>
      `${name}: ಬಾಕಿ ಉಧಾರ್ **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    cashflowReceivable: (name, amt) =>
      `${name} (ಬರಬೇಕಾದ್ದು): **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    cashflowPayable: (name, amt) =>
      `${name} (ಕೊಡಬೇಕಾದ್ದು): **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    salesSummaryLine: (label, count, total) =>
      `${label}: ${count} ನಮೂದುಗಳು, ಒಟ್ಟು **₹${Math.round(total).toLocaleString('en-IN')}**`,
    notFoundAnywhere: (q) =>
      `"${q}" ಗೆ ಸಂಬಂಧಿಸಿದ ಸ್ಟಾಕ್, ಮಾರಾಟ ಅಥವಾ ಉಧಾರ್ ದಾಖಲೆ ಸಿಗಲಿಲ್ಲ.`,
  },
  bn: {
    askWhichOne: (q, list) =>
      `"${q}" এর সাথে মেলে এমন একাধিক রেকর্ড পাওয়া গেছে — আপনি কোনটির কথা বলছেন?\n${list}`,
    partyLine: (name, amt) =>
      `${name}: বাকি উধার **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    cashflowReceivable: (name, amt) =>
      `${name} (পাওনা): **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    cashflowPayable: (name, amt) =>
      `${name} (দেনা): **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    salesSummaryLine: (label, count, total) =>
      `${label}: ${count} টি বিল, মোট **₹${Math.round(total).toLocaleString('en-IN')}**`,
    notFoundAnywhere: (q) =>
      `"${q}" সংক্রান্ত কোনো স্টক, বিক্রি, উধার বা ক্যাশ ফ্লো রেকর্ড পাওয়া যায়নি।`,
  },
  ta: {
    askWhichOne: (q, list) =>
      `"${q}" உடன் பொருந்தும் பல பதிவுகள் உள்ளன — எதைப் பற்றி கேட்கிறீர்கள்?\n${list}`,
    partyLine: (name, amt) =>
      `${name}: நிலுவை கடன் **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    cashflowReceivable: (name, amt) =>
      `${name} (வரவேண்டியது): **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    cashflowPayable: (name, amt) =>
      `${name} (செலுத்த வேண்டியது): **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    salesSummaryLine: (label, count, total) =>
      `${label}: ${count} பதிவுகள், மொத்தம் **₹${Math.round(total).toLocaleString('en-IN')}**`,
    notFoundAnywhere: (q) =>
      `"${q}" தொடர்பான சரக்கு, விற்பனை அல்லது கடன் பதிவு எதுவும் கிடைக்கவில்லை.`,
  },
  en: {
    askWhichOne: (q, list) =>
      `Multiple matches found for "${q}" — which one did you mean?\n${list}`,
    partyLine: (name, amt) =>
      `${name}: overdue udhaar **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    cashflowReceivable: (name, amt) =>
      `${name} (receivable): **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    cashflowPayable: (name, amt) =>
      `${name} (payable): **₹${Math.round(amt).toLocaleString('en-IN')}**`,
    salesSummaryLine: (label, count, total) =>
      `${label}: ${count} entries totaling **₹${Math.round(total).toLocaleString('en-IN')}**`,
    notFoundAnywhere: (q) =>
      `No matching stock item, sale, udhaar party, or cash flow record found for "${q}".`,
  },
};

export function editDistance(a: string, b: string): number {
  const s1 = a.toLowerCase();
  const s2 = b.toLowerCase();
  if (s1 === s2) return 0;
  if (!s1.length) return s2.length;
  if (!s2.length) return s1.length;

  const dp: number[] = Array.from({ length: s2.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s1.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= s2.length; j++) {
      const tmp = dp[j];
      if (s1[i - 1] === s2[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = tmp;
    }
  }
  return dp[s2.length];
}

function tokenSimilarity(qt: string, ct: string): number {
  if (!qt || !ct) return 0;
  if (qt === ct) return 1;
  if (ct.startsWith(qt) || qt.startsWith(ct)) {
    const ratio = Math.min(qt.length, ct.length) / Math.max(qt.length, ct.length);
    return Math.max(0.86, 0.8 + ratio * 0.16);
  }
  if (ct.includes(qt) || qt.includes(ct)) {
    const ratio = Math.min(qt.length, ct.length) / Math.max(qt.length, ct.length);
    return Math.max(0.82, 0.76 + ratio * 0.16);
  }
  if (qt.length >= 3 && ct.length >= 3) {
    const dist = editDistance(qt, ct);
    const maxLen = Math.max(qt.length, ct.length);
    const maxAllowed = maxLen >= 7 ? 2 : 1;
    if (dist <= maxAllowed) {
      return Math.max(0.76, 1 - dist / maxLen);
    }
  }
  const dice = diceSimilarity(qt, ct);
  return dice >= 0.7 ? dice : 0;
}

export function extractMeaningfulSearchTerms(rawQuery: string): string[] {
  const norm = normalizeSpokenQuery(rawQuery);
  const tokens = norm
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !SEARCH_FILLER_TOKENS.has(t));
  if (tokens.length > 0) return Array.from(new Set(tokens));

  return rawQuery
    .toLowerCase()
    .replace(/['"`.,!?/\\()[\]{}:;|~@#$%^&*_+=-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !SEARCH_FILLER_TOKENS.has(t));
}

function scoreEntityText(query: string, queryTerms: string[], texts: string[]): number {
  const combinedNorm = normalizeSpokenQuery(texts.join(' '));
  const combinedLower = texts.join(' ').toLowerCase();
  const corpusTokens = Array.from(
    new Set(
      `${combinedNorm} ${combinedLower}`
        .replace(/['"`.,!?/\\()[\]{}:;|~@#$%^&*_+=-]/g, ' ')
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2)
    )
  );

  let best = 0;
  for (const t of texts) {
    const s = diceSimilarity(query, t);
    if (s > best) best = s;
  }

  if (queryTerms.length > 0 && corpusTokens.length > 0) {
    let matchedWeight = 0;
    let maxSingleHit = 0;
    for (const qt of queryTerms) {
      let bestTok = 0;
      for (const ct of corpusTokens) {
        const sim = tokenSimilarity(qt, ct);
        if (sim > bestTok) bestTok = sim;
      }
      if (bestTok >= 0.72) {
        matchedWeight += bestTok;
        if (bestTok > maxSingleHit) maxSingleHit = bestTok;
      }
    }
    const coverage = matchedWeight / queryTerms.length;
    if (coverage >= 0.72) {
      best = Math.max(best, Math.min(0.96, 0.78 + coverage * 0.17));
    } else if (maxSingleHit >= 0.8) {
      best = Math.max(best, Math.min(0.84, maxSingleHit * 0.85));
    }
  }

  return Number(best.toFixed(3));
}

export function searchAllStoreData(
  dataset: FullStoreSearchDataset,
  rawQuery: string,
  lang: AppLang
): FullStoreSearchResult {
  const activeLang = normalizeAppLang(lang);
  const copy = SEARCH_COPY[activeLang];
  const rm = getRuntimeMessages(activeLang);
  const trimmed = rawQuery.trim();
  const partyClean = cleanPartyQuery(trimmed);
  const effectiveQuery = partyClean.length >= 2 ? partyClean : trimmed;
  const queryTerms = extractMeaningfulSearchTerms(effectiveQuery || trimmed);

  if (!trimmed || queryTerms.length === 0) {
    return {
      matched: false,
      requiresDisambiguation: false,
      query: trimmed,
      skus: [],
      parties: [],
      cashflow: [],
      sales: [],
      reply: copy.notFoundAnywhere(trimmed || '?'),
      analyticsKind: null,
    };
  }

  // 1. Search all SKUs across all branches
  const skuHits: SkuSearchHit[] = dataset.skus
    .map((sku) => {
      const score = scoreEntityText(effectiveQuery, queryTerms, [
        sku.canonicalName,
        ...(sku.aliases || []),
      ]);
      let totalBaseQty = 0;
      const balances = dataset.locations.map((loc) => {
        const qty =
          dataset.balances.find((b) => b.skuId === sku.id && b.locationId === loc.id)?.baseQty ?? 0;
        totalBaseQty += qty;
        return { locationId: loc.id, locationName: loc.name, baseQty: qty };
      });
      const branchSummary = balances
        .map((b) => `${b.locationName}: ${b.baseQty} ${sku.baseUnit}`)
        .join(' · ');
      return {
        type: 'sku' as const,
        id: sku.id,
        label: sku.canonicalName,
        score,
        totalBaseQty,
        baseUnit: sku.baseUnit,
        branchSummary,
        balances,
      };
    })
    .filter((hit) => hit.score >= 0.56)
    .sort((a, b) => b.score - a.score);

  // 2. Search udhaar / credit parties (hidden if delegate/staff redacted)
  const partyHits: PartySearchHit[] = dataset.hideFinancials
    ? []
    : dataset.parties
        .map((p) => {
          const score = scoreEntityText(effectiveQuery, queryTerms, [p.name, p.phone || '']);
          return {
            type: 'party' as const,
            id: p.id,
            label: p.name,
            score,
            currentBalanceInr: p.currentBalanceInr,
            phone: p.phone || null,
          };
        })
        .filter((hit) => hit.score >= 0.58)
        .sort((a, b) => b.score - a.score);

  // 3. Search cashflow entries (receivables & payables)
  const cashflowHits: CashflowSearchHit[] = dataset.hideFinancials
    ? []
    : dataset.cashflowEntries
        .filter((e) => !e.settled)
        .map((e) => {
          const score = scoreEntityText(effectiveQuery, queryTerms, [
            e.partyName,
            e.category || '',
            e.kind,
          ]);
          return {
            type: 'cashflow' as const,
            id: e.id,
            label: e.partyName,
            score,
            kind: e.kind,
            amountInr: e.amountInr,
            category: e.category || e.kind,
            dueDate: e.dueDate || '',
          };
        })
        .filter((hit) => hit.score >= 0.58)
        .sort((a, b) => b.score - a.score);

  // 4. Search sales records (payment modes & notes)
  const salesHits: SalesSearchHit[] = [];
  if (!dataset.hideFinancials && dataset.sales.length > 0) {
    const modeChecks: Array<{ mode: 'cash' | 'upi' | 'credit'; label: string; kws: string[] }> = [
      { mode: 'upi', label: 'UPI', kws: ['upi', 'online', 'gpay', 'phonepe', 'paytm', 'qr'] },
      { mode: 'cash', label: 'Cash', kws: ['cash', 'nakad', 'rokh', 'नकद', 'रोख'] },
      { mode: 'credit', label: 'Udhaar Credit', kws: ['credit', 'udhaar', 'udhar', 'उधार'] },
    ];
    for (const mc of modeChecks) {
      if (queryTerms.some((qt) => mc.kws.some((kw) => tokenSimilarity(qt, kw) >= 0.85))) {
        const subset = dataset.sales.filter((s) => s.paymentMode === mc.mode);
        if (subset.length > 0) {
          salesHits.push({
            type: 'sale',
            label: mc.label,
            score: 0.82,
            count: subset.length,
            totalInr: subset.reduce((sum, s) => sum + Number(s.amountInr || 0), 0),
            paymentMode: mc.mode,
          });
        }
      }
    }
  }

  // Deduplicate overlapping party + receivable entries with same name if party already matched
  const partyNames = new Set(partyHits.map((p) => p.label.toLowerCase()));
  const filteredCashflow = cashflowHits.filter(
    (c) => c.kind === 'payable' || !partyNames.has(c.label.toLowerCase())
  );

  const combined: Array<{ kind: FullSearchHit['type']; label: string; score: number; line: string }> = [
    ...skuHits.map((s) => ({
      kind: 'sku' as const,
      label: s.label,
      score: s.score,
      line: `- **${s.label}** (${s.branchSummary})`,
    })),
    ...partyHits.map((p) => ({
      kind: 'party' as const,
      label: p.label,
      score: p.score,
      line: `- ${copy.partyLine(p.label, p.currentBalanceInr)}`,
    })),
    ...filteredCashflow.map((c) => ({
      kind: 'cashflow' as const,
      label: c.label,
      score: c.score,
      line: `- ${
        c.kind === 'receivable'
          ? copy.cashflowReceivable(c.label, c.amountInr)
          : copy.cashflowPayable(c.label, c.amountInr)
      }`,
    })),
    ...salesHits.map((s) => ({
      kind: 'sale' as const,
      label: s.label,
      score: s.score,
      line: `- ${copy.salesSummaryLine(s.label, s.count, s.totalInr)}`,
    })),
  ].sort((a, b) => b.score - a.score);

  if (combined.length === 0) {
    return {
      matched: false,
      requiresDisambiguation: false,
      query: trimmed,
      skus: [],
      parties: [],
      cashflow: [],
      sales: [],
      reply: copy.notFoundAnywhere(trimmed),
      analyticsKind: null,
    };
  }

  const top = combined[0];
  const closePeers = combined.filter(
    (c, idx) => idx === 0 || (c.score >= 0.6 && top.score - c.score < 0.14)
  );

  // If multiple strong/close matches exist (e.g. "sharma" matches 3 Sharma parties, or 2 rice SKUs), list & ask
  if (closePeers.length > 1) {
    const bullets = closePeers
      .slice(0, 5)
      .map((c) => c.line)
      .join('\n');
    const firstKind = closePeers[0].kind;
    return {
      matched: true,
      requiresDisambiguation: true,
      query: trimmed,
      skus: skuHits,
      parties: partyHits,
      cashflow: filteredCashflow,
      sales: salesHits,
      reply: copy.askWhichOne(trimmed, bullets),
      analyticsKind: firstKind === 'sku' ? 'stock' : firstKind === 'sale' ? 'sales' : 'cashflow',
    };
  }

  // Single unambiguous winner
  if (top.kind === 'sku') {
    const win = skuHits[0];
    return {
      matched: true,
      requiresDisambiguation: false,
      query: trimmed,
      skus: skuHits,
      parties: partyHits,
      cashflow: filteredCashflow,
      sales: salesHits,
      reply: rm.itemStockBranches(win.label, win.branchSummary),
      analyticsKind: 'stock',
    };
  }

  if (top.kind === 'party') {
    const win = partyHits[0];
    return {
      matched: true,
      requiresDisambiguation: false,
      query: trimmed,
      skus: skuHits,
      parties: partyHits,
      cashflow: filteredCashflow,
      sales: salesHits,
      reply: copy.partyLine(win.label, win.currentBalanceInr),
      analyticsKind: 'cashflow',
    };
  }

  if (top.kind === 'cashflow') {
    const win = filteredCashflow[0];
    return {
      matched: true,
      requiresDisambiguation: false,
      query: trimmed,
      skus: skuHits,
      parties: partyHits,
      cashflow: filteredCashflow,
      sales: salesHits,
      reply:
        win.kind === 'receivable'
          ? copy.cashflowReceivable(win.label, win.amountInr)
          : copy.cashflowPayable(win.label, win.amountInr),
      analyticsKind: 'cashflow',
    };
  }

  const winSale = salesHits[0];
  return {
    matched: true,
    requiresDisambiguation: false,
    query: trimmed,
    skus: skuHits,
    parties: partyHits,
    cashflow: filteredCashflow,
    sales: salesHits,
    reply: copy.salesSummaryLine(winSale.label, winSale.count, winSale.totalInr),
    analyticsKind: 'sales',
  };
}
