import {
  formatStructuredPeriodSummary,
  type RollupPeriodType,
} from './periodSummary.ts';
import {
  normalizeAppLang,
  type AppLang,
  type CashflowBriefingDTO,
  type SalesPeriodBucketDTO,
  type SalesSummaryDTO,
  type UserRole,
} from './toolsContract.ts';

export const INSTANT_ACK_BY_LANG: Record<AppLang, string> = {
  hi: 'जी, देख रहा हूँ...',
  mr: 'हो, पाहतोय...',
  gu: 'જી, જોઉં છું...',
  te: 'అలాగే, చూస్తున్నాను...',
  kn: 'ಸರಿ, ನೋಡುತ್ತಿದ್ದೇನೆ...',
  bn: 'হ্যাঁ, দেখছি...',
  ta: 'சரி, பார்க்கிறேன்...',
  en: 'One second...',
};

export interface FastToolStep {
  name:
    | 'get_sales_summary'
    | 'check_stock_all_locations'
    | 'get_inventory_overview'
    | 'get_cashflow_briefing';
  args: Record<string, unknown>;
}

export interface FastQueryPlan {
  tierUsed: 'tier0_deterministic' | 'tier1_flash_lite';
  category: 'sales' | 'stock' | 'cashflow' | 'combined';
  steps: FastToolStep[];
  rangeUnit?: RollupPeriodType;
  rangeCount?: number;
}

export interface Tier0ParseResult {
  matched: boolean;
  rbacDenied?: boolean;
  rbacMessage?: string;
  plan?: FastQueryPlan;
}

const STAFF_DENIED_SALES_BY_LANG: Record<AppLang, string> = {
  hi: 'बिक्री और नकदी का पूरा हिसाब केवल मालिक के लिए है। कृपया Owner PIN अनलॉक करें।',
  mr: 'विक्री व पैशांचा हिशोब फक्त मालकासाठी आहे. कृपया Owner PIN अनलॉक करा.',
  gu: 'વેચાણ અને હિસાબ માત્ર માલિક માટે છે. કૃપા કરીને Owner PIN અનલૉક કરો.',
  te: 'అమ్మకాలు మరియు నగదు వివరాలు యజమానికి మాత్రమే అందుబాటులో ఉంటాయి. దయచేసి Owner PIN అన్‌లాಕ್ చేయండి.',
  kn: 'ಮಾರಾಟ ಮತ್ತು ಹಣಕಾಸು ವಿವರಗಳು ಮಾಲೀಕರಿಗೆ ಮಾತ್ರ. ದಯವಿಟ್ಟು Owner PIN ಅನ್‌ಲಾಕ್ ಮಾಡಿ.',
  bn: 'বিক্রি ও টাকার হিসাব শুধুমাত্র মালিকের জন্য। অনুগ্রহ করে Owner PIN আনলক করুন।',
  ta: 'விற்பனை மற்றும் பண விவரங்கள் உரிமையாளருக்கு மட்டுமே. தயவுசெய்து Owner PIN திறக்கவும்.',
  en: 'Sales totals and cashflow details are restricted to the Store Owner. Unlock Owner PIN to view.',
};

const DELEGATE_DENIED_FINANCE_BY_LANG: Record<AppLang, string> = {
  hi: 'उधार, हिसाब और बिक्री की रकम केवल दुकान मालिक के लिए है और डेलीगेट एक्सेस में स्थायी रूप से छिपी है। आप स्टॉक देख सकते हैं या बदलाव का प्रस्ताव भेज सकते हैं।',
  mr: 'उधार, हिशोब आणि विक्रीची रक्कम फक्त मालकासाठी आहे आणि डेलिगेट प्रवेशात कायमची लपवलेली आहे. तुम्ही स्टॉक पाहू शकता किंवा बदलाचा प्रस्ताव पाठवू शकता.',
  gu: 'ઉધાર, હિસાબ અને વેચાણની રકમ માત્ર દુકાન માલિક માટે છે અને ડેલિગેટ એક્સેસમાં કાયમ માટે છુપાયેલી છે. તમે સ્ટોક જોઈ શકો છો અથવા ફેરફારની વિનંતી મોકલી શકો છો.',
  te: 'ఉధార్, హిసాబ్ మరియు అమ్మకాల మొత్తం యజమానికి మాత్రమే పరిమితం మరియు డెలిగేట్ యాక్సెస్‌లో శాశ్వతంగా దాచబడింది. మీరు స్టాక్ చూడవచ్చు లేదా మార్పు ప్రతిపాదించవచ్చు.',
  kn: 'ಉಧಾರ್, ಹಿಸಾಬ್ ಮತ್ತು ಮಾರಾಟದ ಮೊತ್ತ ಮಾಲೀಕರಿಗೆ ಮಾತ್ರ ಸೀಮಿತವಾಗಿದೆ ಮತ್ತು ಡೆಲಿಗೇಟ್ ಪ್ರವೇಶದಲ್ಲಿ ಶಾಶ್ವತವಾಗಿ ಮರೆಮಾಡಲಾಗಿದೆ. ನೀವು ಸ್ಟಾಕ್ ನೋಡಬಹುದು ಅಥವಾ ಬದಲಾವಣೆ ಪ್ರಸ್ತಾಪಿಸಬಹುದು.',
  bn: 'উধার, হিসাব এবং বিক্রির অঙ্ক শুধুমাত্র মালিকের জন্য এবং ডেলিগেট অ্যাক্সেসে স্থায়ীভাবে গোপন রাখা হয়েছে। আপনি স্টক দেখতে পারেন বা পরিবর্তনের প্রস্তাব পাঠাতে পারেন।',
  ta: 'உதார், ஹிசாப் மற்றும் விற்பனைத் தொகை உரிமையாளருக்கு மட்டுமே; டெலிகேட் அணுகலில் நிரந்தரமாக மறைக்கப்பட்டுள்ளது. நீங்கள் சரக்கு பார்க்கலாம் அல்லது மாற்றக் கோரிக்கை அனுப்பலாம்.',
  en: 'Udhaar/Hisab balances and numeric sales totals are permanently hidden in temporary delegate access. You can check stock or submit changes for owner approval.',
};

const WORD_NUM_MAP: Record<string, number> = {
  one: 1,
  ek: 1,
  two: 2,
  do: 2,
  three: 3,
  teen: 3,
  four: 4,
  char: 4,
  chaar: 4,
  five: 5,
  paanch: 5,
  panch: 5,
  six: 6,
  chhah: 6,
  cheh: 6,
  seven: 7,
  saat: 7,
  eight: 8,
  aath: 8,
  nine: 9,
  nau: 9,
  ten: 10,
  das: 10,
  twelve: 12,
  barah: 12,
};

function parseCountToken(raw?: string): number | null {
  if (!raw) return null;
  const clean = raw.trim().toLowerCase();
  if (/^\d+$/.test(clean)) {
    const n = Number(clean);
    return n >= 1 && n <= 12 ? n : Math.min(12, Math.max(1, n));
  }
  return WORD_NUM_MAP[clean] ?? null;
}

const MUTATION_GUARD_RE =
  /\b(add|deduct|remove|sell|sold|transfer|move|shift|undo|revert|cancel|confirm|remind|reminder|whatsapp|mila|mile|diya|diye|becha|bechi|nikala|aaya|aayi|ghatao|badhao|jodo|bhejo|entry|log|collect|settle)\b|(\+\d|-\d)|जोड़|जोडा|बढ़ा|वाढवा|बेच|कमी|घटा|निकाल|ट्रांसफर|ट्रान्सफर|पाठवा|हलवा|उमेरो|વધારો|યાદ/i;

const SALES_RE =
  /\b(sale|sales|kamai|bikri|revenue|earning|turnover|galla|becha|collection)\b|बिक्री|सेल|कमाई|विक्री|વેચાણ|వెచ్చా|అమ్మకాలు|ಮಾರಾಟ|বিক্রি|விற்பனை/i;

const CASHFLOW_RE =
  /\b(udhaar|udhar|credit|dues|pending|receivable|receivables|payable|payables|cashflow|cash flow|baaki|baki|hisaab|hisab|vasooli|dena|lena)\b|उधार|बाकी|हिसाब|ઉધાર|బాకీ|ಬಾಕಿ|বাকি|கடன்/i;

const LOW_STOCK_RE =
  /\b(low stock|low|critical|shortage|reorder|khatam|kam|empty|out of stock|alert|alerts)\b|कम|खत्म|कम स्टॉक/i;

const ALL_STOCK_RE =
  /\b(inventory overview|all stock|sabhi stock|sab stock|saara stock|pure dukan ka stock|godown stock|branch stock|list stock)\b/i;

const STOCK_INTENT_RE =
  /\b(stock|qty|quantity|kitna|kitni|kitne|bacha|bachi|bache|available|avail|remaining|left|inventory)\b|स्टॉक|कितना|बचा|स्टाक|સામાન|స్టాక్|ಸ್ಟಾಕ್|স্টক|இருப்பு/i;

const EXPLICIT_STOCK_WORD_RE =
  /\b(stock|inventory|bacha|bachi|bache|available|avail|remaining|left)\b|स्टॉक|बचा|स्टाक|સામાન|స్టాక్|ಸ್ಟಾಕ್|স্টক|இருப்பு/i;

function extractSalesArgs(lower: string): {
  period: 'today' | 'this_week' | 'this_month' | 'custom';
  rangeUnit: RollupPeriodType;
  rangeCount: number;
} {
  // Multi-period patterns: "last 3 weeks", "pichle 3 hafte", "last 4 days", "past 2 months"
  const multiMatch = lower.match(
    /(?:last|past|pichle|pichhle|gata|magil|पिछले|मागील|છેલ્લા)\s+(\d+|one|ek|two|do|three|teen|four|char|chaar|five|paanch|panch|six|chhah|seven|saat|eight|aath|ten|das|twelve|barah)\s*(weeks?|hafta|hafte|hafton|athavde|हफ्ते|हफ़्ते|आठवडे|days?|din|roz|दिन|दिवस|months?|mahina|mahine|mahinon|महीने|महिने)/i
  );
  if (multiMatch) {
    const count = parseCountToken(multiMatch[1]) ?? 3;
    const unitToken = multiMatch[2].toLowerCase();
    if (/^(day|days|din|roz|दिन|दिवस)/.test(unitToken)) {
      return {
        period: count === 1 ? 'today' : 'custom',
        rangeUnit: 'daily',
        rangeCount: count,
      };
    }
    if (/^(month|months|mahin|महीन|महिन)/.test(unitToken)) {
      return {
        period: count === 1 ? 'this_month' : 'custom',
        rangeUnit: 'monthly',
        rangeCount: count,
      };
    }
    return {
      period: count === 1 ? 'this_week' : 'custom',
      rangeUnit: 'weekly',
      rangeCount: count,
    };
  }

  if (/\b(aaj|today)\b|आज|आजची|આજ/i.test(lower)) {
    return { period: 'today', rangeUnit: 'daily', rangeCount: 1 };
  }
  if (/\b(month|mahina|mahine)\b|माह|महीना|महिना|મહિનો/i.test(lower)) {
    return { period: 'this_month', rangeUnit: 'monthly', rangeCount: 1 };
  }
  return { period: 'this_week', rangeUnit: 'weekly', rangeCount: 1 };
}

function extractBranchHint(lower: string): string | null {
  if (/\bgodown\b/i.test(lower)) return 'Godown';
  if (/\bbranch\s*2\b/i.test(lower)) return 'Branch 2';
  if (/\bmain\s*store\b/i.test(lower)) return 'Main Store';
  return null;
}

function extractSkuQueries(rawText: string): string[] {
  const cleaned = rawText
    .replace(
      /\b(what|is|are|the|current|check|show|tell|me|please|plz|can|you|do|we|have|stock|qty|quantity|in|at|of|for|left|remaining|available|overview|today|aaj|kal|kitna|kitni|kitne|bacha|bachi|bache|hai|hain|batao|bataiye|dekho|dekhna|kya|kahan|ka|ki|ke|mein|me|pe|par|aur|and|plus|with|main store|godown|branch 2|sales|sale|udhaar|udhar|low|items|item)\b/gi,
      ' '
    )
    .replace(/[?।!]/g, ' ')
    .trim();

  // Split by common separators if original had "aur" / "and" / ","
  const rawSegments = rawText
    .replace(/[?।!]/g, '')
    .split(/\s*(?:,|\baur\b|\band\b|\+|&)\s*/i)
    .map((seg) =>
      seg
        .replace(
          /\b(what|is|are|the|current|check|show|tell|me|please|plz|stock|qty|quantity|in|at|of|for|left|remaining|available|today|aaj|kitna|kitni|kitne|bacha|bachi|bache|hai|hain|batao|bataiye|dekho|ka|ki|ke|mein|me|main store|godown|branch 2|sales|sale|udhaar|udhar|low)\b/gi,
          ' '
        )
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((s) => s.length >= 2);

  if (rawSegments.length > 0) {
    return Array.from(new Set(rawSegments)).slice(0, 4);
  }
  return cleaned.length >= 2 ? [cleaned.replace(/\s+/g, ' ')] : [];
}

/**
 * Tier 0 deterministic intent + date-range parser (<5ms, 0 LLM tokens).
 * Handles single/multi-period sales, single/multi-SKU stock, low-stock overview,
 * cashflow briefing, and parallel combined lookups.
 */
export function parseCounterIntentTier0(
  text: string,
  role: UserRole,
  lang: AppLang
): Tier0ParseResult {
  const trimmed = text.trim();
  const activeLang = normalizeAppLang(lang);
  if (!trimmed) return { matched: false };

  // Any mutation / confirmation / numeric stock adjustment goes through full safety flow
  if (MUTATION_GUARD_RE.test(trimmed)) {
    return { matched: false };
  }

  const lower = trimmed.toLowerCase();
  const wantsTopReport =
    /\b(top\s*5|trending|fast\s*moving|top\s*movers?|top\s*losers?|slow\s*moving|slow\s*stock)\b/i.test(
      trimmed
    );
  const wantsSales = SALES_RE.test(trimmed) && !wantsTopReport;
  const wantsCashflow = CASHFLOW_RE.test(trimmed);
  const wantsLowStock = LOW_STOCK_RE.test(trimmed);
  const wantsAllStock = ALL_STOCK_RE.test(trimmed);
  const hasExplicitStockIntent =
    EXPLICIT_STOCK_WORD_RE.test(trimmed) || wantsLowStock || wantsAllStock;
  const wantsStock =
    hasExplicitStockIntent || (!wantsSales && !wantsCashflow && STOCK_INTENT_RE.test(trimmed));

  if (!wantsSales && !wantsCashflow && !wantsStock) {
    return { matched: false };
  }

  // Enforce RBAC cleanly at Tier 0 if delegate asks permanent owner-only Hisab/Udhaar or numeric sales
  if (role === 'delegate' && (wantsCashflow || (wantsSales && !wantsStock))) {
    return {
      matched: true,
      rbacDenied: true,
      rbacMessage: DELEGATE_DENIED_FINANCE_BY_LANG[activeLang],
    };
  }

  // Enforce RBAC cleanly at Tier 0 if staff asks owner-only questions
  if (role === 'staff' && (wantsSales || wantsCashflow) && !wantsStock) {
    return {
      matched: true,
      rbacDenied: true,
      rbacMessage: STAFF_DENIED_SALES_BY_LANG[activeLang],
    };
  }

  const steps: FastToolStep[] = [];
  let rangeUnit: RollupPeriodType | undefined;
  let rangeCount: number | undefined;

  if (wantsSales && role === 'owner') {
    const salesArgs = extractSalesArgs(lower);
    rangeUnit = salesArgs.rangeUnit;
    rangeCount = salesArgs.rangeCount;
    steps.push({
      name: 'get_sales_summary',
      args: {
        period: salesArgs.period,
        rangeUnit:
          salesArgs.rangeUnit === 'daily'
            ? 'day'
            : salesArgs.rangeUnit === 'monthly'
            ? 'month'
            : 'week',
        rangeCount: salesArgs.rangeCount,
        comparePrevious: true,
      },
    });
  }

  if (wantsCashflow && role === 'owner') {
    steps.push({
      name: 'get_cashflow_briefing',
      args: { payableHorizonHours: 48, maxItemsPerSection: 5 },
    });
  }

  if (wantsStock) {
    const branchHint = extractBranchHint(lower);
    if (wantsLowStock || wantsAllStock) {
      steps.push({
        name: 'get_inventory_overview',
        args: {
          onlyLowStock: wantsLowStock,
          locationQuery: branchHint,
          limit: 12,
        },
      });
    } else {
      const skuQueries = extractSkuQueries(trimmed);
      if (skuQueries.length > 0) {
        for (const q of skuQueries) {
          steps.push({
            name: 'check_stock_all_locations',
            args: { skuQuery: q },
          });
        }
      } else if (branchHint) {
        steps.push({
          name: 'get_inventory_overview',
          args: { onlyLowStock: false, locationQuery: branchHint, limit: 12 },
        });
      } else if (steps.length === 0) {
        return { matched: false };
      }
    }
  }

  if (steps.length === 0) {
    return { matched: false };
  }

  const category: FastQueryPlan['category'] =
    steps.length > 1 && new Set(steps.map((s) => s.name)).size > 1
      ? 'combined'
      : wantsSales
      ? 'sales'
      : wantsCashflow
      ? 'cashflow'
      : 'stock';

  return {
    matched: true,
    plan: {
      tierUsed: 'tier0_deterministic',
      category,
      steps,
      rangeUnit,
      rangeCount,
    },
  };
}

export interface FastFormattedResult {
  reply: string;
  analyticsKind: 'sales' | 'cashflow' | 'stock' | null;
  periodBuckets?: SalesPeriodBucketDTO[];
  collapsedSummaryText?: string;
}

const SHORT_PHRASES: Record<
  AppLang,
  {
    salesSingle: (label: string, total: number, cash: number, upi: number) => string;
    cashflowLine: (rec: number, pay: number, topParty?: { name: string; amt: number } | null) => string;
    stockAllLowEmpty: string;
    stockLowPrefix: string;
    stockOverviewPrefix: string;
    itemNotFound: (q: string) => string;
    disambiguate: (q: string, names: string) => string;
  }
> = {
  hi: {
    salesSingle: (label, total, cash, upi) =>
      `${label} कुल बिक्री ₹${Math.round(total).toLocaleString('en-IN')} (Cash ₹${Math.round(cash).toLocaleString('en-IN')}, UPI ₹${Math.round(upi).toLocaleString('en-IN')})।`,
    cashflowLine: (rec, pay, top) =>
      `बाकी उधार ₹${Math.round(rec).toLocaleString('en-IN')}${top ? ` (${top.name}: ₹${Math.round(top.amt).toLocaleString('en-IN')})` : ''}, 48h देनदारी ₹${Math.round(pay).toLocaleString('en-IN')}।`,
    stockAllLowEmpty: 'कोई भी आइटम कम स्टॉक में नहीं है, सभी ब्रांच में स्टॉक ठीक है।',
    stockLowPrefix: 'कम स्टॉक:',
    stockOverviewPrefix: 'स्टॉक ओवरव्यू:',
    itemNotFound: (q) => `${q} कैटलॉग में नहीं मिला।`,
    disambiguate: (q, names) => `${q} के लिए एक चुनें: ${names}।`,
  },
  mr: {
    salesSingle: (label, total, cash, upi) =>
      `${label} एकूण विक्री ₹${Math.round(total).toLocaleString('en-IN')} (Cash ₹${Math.round(cash).toLocaleString('en-IN')}, UPI ₹${Math.round(upi).toLocaleString('en-IN')}).`,
    cashflowLine: (rec, pay, top) =>
      `येणे बाकी ₹${Math.round(rec).toLocaleString('en-IN')}${top ? ` (${top.name}: ₹${Math.round(top.amt).toLocaleString('en-IN')})` : ''}, 48h देणे ₹${Math.round(pay).toLocaleString('en-IN')}.`,
    stockAllLowEmpty: 'कोणताही माल कमी नाही, सर्व स्टॉक ठीक आहे.',
    stockLowPrefix: 'कमी स्टॉक:',
    stockOverviewPrefix: 'स्टॉक सारांश:',
    itemNotFound: (q) => `${q} यादीत सापडले नाही.`,
    disambiguate: (q, names) => `${q} साठी यातील एक निवडा: ${names}.`,
  },
  gu: {
    salesSingle: (label, total, cash, upi) =>
      `${label} કુલ વેચાણ ₹${Math.round(total).toLocaleString('en-IN')} (Cash ₹${Math.round(cash).toLocaleString('en-IN')}, UPI ₹${Math.round(upi).toLocaleString('en-IN')}).`,
    cashflowLine: (rec, pay, top) =>
      `બાકી ઉધાર ₹${Math.round(rec).toLocaleString('en-IN')}${top ? ` (${top.name}: ₹${Math.round(top.amt).toLocaleString('en-IN')})` : ''}, 48h ચૂકવવાનું ₹${Math.round(pay).toLocaleString('en-IN')}.`,
    stockAllLowEmpty: 'કોઈ વસ્તુ ઓછા સ્ટોકમાં નથી, બધો સ્ટોક બરાબર છે.',
    stockLowPrefix: 'ઓછો સ્ટોક:',
    stockOverviewPrefix: 'સ્ટોક સારાંશ:',
    itemNotFound: (q) => `${q} કેટલોગમાં મળ્યું નથી.`,
    disambiguate: (q, names) => `${q} માટે પસંદ કરો: ${names}.`,
  },
  te: {
    salesSingle: (label, total, cash, upi) =>
      `${label} మొత్తం అమ్మకాలు ₹${Math.round(total).toLocaleString('en-IN')} (Cash ₹${Math.round(cash).toLocaleString('en-IN')}, UPI ₹${Math.round(upi).toLocaleString('en-IN')}).`,
    cashflowLine: (rec, pay, top) =>
      `రావాల్సిన బాకీ ₹${Math.round(rec).toLocaleString('en-IN')}${top ? ` (${top.name}: ₹${Math.round(top.amt).toLocaleString('en-IN')})` : ''}, 48h చెల్లింపులు ₹${Math.round(pay).toLocaleString('en-IN')}.`,
    stockAllLowEmpty: 'తక్కువ స్టాక్ వస్తువులు ఏవీ లేవు.',
    stockLowPrefix: 'తక్కువ స్టాక్:',
    stockOverviewPrefix: 'స్టాక్ వివరాలు:',
    itemNotFound: (q) => `${q} జాబితాలో కనబడలేదు.`,
    disambiguate: (q, names) => `${q} కోసం ఎంచుకోండి: ${names}.`,
  },
  kn: {
    salesSingle: (label, total, cash, upi) =>
      `${label} ಒಟ್ಟು ಮಾರಾಟ ₹${Math.round(total).toLocaleString('en-IN')} (Cash ₹${Math.round(cash).toLocaleString('en-IN')}, UPI ₹${Math.round(upi).toLocaleString('en-IN')}).`,
    cashflowLine: (rec, pay, top) =>
      `ಬಾಕಿ ಉಧಾರ್ ₹${Math.round(rec).toLocaleString('en-IN')}${top ? ` (${top.name}: ₹${Math.round(top.amt).toLocaleString('en-IN')})` : ''}, 48h ಪಾವತಿ ₹${Math.round(pay).toLocaleString('en-IN')}.`,
    stockAllLowEmpty: 'ಕಡಿಮೆ ಸ್ಟಾಕ್ ವಸ್ತುಗಳು ಯಾವುವೂ ಇಲ್ಲ.',
    stockLowPrefix: 'ಕಡಿಮೆ ಸ್ಟಾಕ್:',
    stockOverviewPrefix: 'ಸ್ಟಾಕ್ ವಿವರ:',
    itemNotFound: (q) => `${q} ಪಟ್ಟಿಯಲ್ಲಿ ಸಿಗಲಿಲ್ಲ.`,
    disambiguate: (q, names) => `${q} ಗಾಗಿ ಆಯ್ಕೆ ಮಾಡಿ: ${names}.`,
  },
  bn: {
    salesSingle: (label, total, cash, upi) =>
      `${label} মোট বিক্রি ₹${Math.round(total).toLocaleString('en-IN')} (Cash ₹${Math.round(cash).toLocaleString('en-IN')}, UPI ₹${Math.round(upi).toLocaleString('en-IN')})।`,
    cashflowLine: (rec, pay, top) =>
      `বাকি পাওনা ₹${Math.round(rec).toLocaleString('en-IN')}${top ? ` (${top.name}: ₹${Math.round(top.amt).toLocaleString('en-IN')})` : ''}, 48h দেনা ₹${Math.round(pay).toLocaleString('en-IN')}।`,
    stockAllLowEmpty: 'কোনো কম স্টকের আইটেম নেই, সব স্টক ঠিক আছে।',
    stockLowPrefix: 'কম স্টক:',
    stockOverviewPrefix: 'স্টক সারসংক্ষেপ:',
    itemNotFound: (q) => `${q} ক্যাটালগে পাওয়া যায়নি।`,
    disambiguate: (q, names) => `${q} এর জন্য বেছে নিন: ${names}।`,
  },
  ta: {
    salesSingle: (label, total, cash, upi) =>
      `${label} மொத்த விற்பனை ₹${Math.round(total).toLocaleString('en-IN')} (Cash ₹${Math.round(cash).toLocaleString('en-IN')}, UPI ₹${Math.round(upi).toLocaleString('en-IN')}).`,
    cashflowLine: (rec, pay, top) =>
      `வரவேண்டிய கடன் ₹${Math.round(rec).toLocaleString('en-IN')}${top ? ` (${top.name}: ₹${Math.round(top.amt).toLocaleString('en-IN')})` : ''}, 48h செலுத்த வேண்டியது ₹${Math.round(pay).toLocaleString('en-IN')}.`,
    stockAllLowEmpty: 'குறைந்த ஸ்டாக் பொருட்கள் எதுவும் இல்லை.',
    stockLowPrefix: 'குறைந்த ஸ்டாக்:',
    stockOverviewPrefix: 'ஸ்டாக் விவரம்:',
    itemNotFound: (q) => `${q} பட்டியலில் இல்லை.`,
    disambiguate: (q, names) => `${q} க்கு ஒன்றைத் தேர்ந்தெடுக்கவும்: ${names}.`,
  },
  en: {
    salesSingle: (label, total, cash, upi) =>
      `${label}: ₹${Math.round(total).toLocaleString('en-IN')} (Cash ₹${Math.round(cash).toLocaleString('en-IN')}, UPI ₹${Math.round(upi).toLocaleString('en-IN')}).`,
    cashflowLine: (rec, pay, top) =>
      `Overdue udhaar ₹${Math.round(rec).toLocaleString('en-IN')}${top ? ` (top: ${top.name} ₹${Math.round(top.amt).toLocaleString('en-IN')})` : ''}, 48h payables ₹${Math.round(pay).toLocaleString('en-IN')}.`,
    stockAllLowEmpty: 'No low-stock alerts right now across branches.',
    stockLowPrefix: 'Low stock:',
    stockOverviewPrefix: 'Stock summary:',
    itemNotFound: (q) => `Could not find ${q} in catalog.`,
    disambiguate: (q, names) => `Multiple matches for ${q}: ${names}.`,
  },
};

export function formatFastQueryResponse(
  stepResults: Array<{ name: string; args: Record<string, unknown>; out: Record<string, unknown> }>,
  lang: AppLang,
  rangeUnit: RollupPeriodType = 'weekly'
): FastFormattedResult {
  const activeLang = normalizeAppLang(lang);
  const sp = SHORT_PHRASES[activeLang];
  const lines: string[] = [];
  let analyticsKind: 'sales' | 'cashflow' | 'stock' | null = null;
  let periodBuckets: SalesPeriodBucketDTO[] | undefined;
  let collapsedSummaryText: string | undefined;

  for (const item of stepResults) {
    const out = item.out;
    if (out.ok === false && out.error && typeof out.error === 'object') {
      const errObj = out.error as { voiceHintHinglish?: string; message?: string };
      const q = String(item.args?.skuQuery || '');
      lines.push(errObj.voiceHintHinglish || (q ? sp.itemNotFound(q) : errObj.message || 'Lookup failed'));
      continue;
    }

    const payload = (out.result && typeof out.result === 'object' ? out.result : out) as Record<
      string,
      unknown
    >;

    if (item.name === 'get_sales_summary') {
      analyticsKind = analyticsKind || 'sales';
      const summary = payload as unknown as SalesSummaryDTO;
      if (Array.isArray(summary.periods) && summary.periods.length > 1) {
        const formatted = formatStructuredPeriodSummary(summary.periods, rangeUnit, activeLang);
        periodBuckets = summary.periods;
        collapsedSummaryText = summary.collapsedSummaryText || formatted.collapsedSummaryText;
        lines.push(formatted.spokenReply);
      } else {
        lines.push(
          sp.salesSingle(
            summary.periodLabel,
            summary.totalSalesInr,
            summary.paymentSplit?.cashInr || 0,
            summary.paymentSplit?.upiInr || 0
          )
        );
      }
      continue;
    }

    if (item.name === 'get_cashflow_briefing') {
      analyticsKind = analyticsKind || 'cashflow';
      const cf = payload as unknown as CashflowBriefingDTO;
      const top = cf.overdueReceivables?.[0];
      lines.push(
        sp.cashflowLine(
          cf.totalOverdueReceivablesInr || 0,
          cf.totalUpcomingPayablesInr || 0,
          top ? { name: top.partyName, amt: top.amountDueInr } : null
        )
      );
      continue;
    }

    if (item.name === 'check_stock_all_locations') {
      analyticsKind = analyticsKind || 'stock';
      if (payload.requiresDisambiguation && Array.isArray(payload.candidates)) {
        const names = (payload.candidates as Array<{ canonicalName: string }>)
          .slice(0, 3)
          .map((c) => c.canonicalName)
          .join(', ');
        lines.push(sp.disambiguate(String(payload.query || ''), names));
      } else {
        const name = String(payload.canonicalName || 'Item');
        const total = Number(payload.totalBaseQty ?? 0);
        const unit = String(payload.baseUnit || 'unit');
        const locs = Array.isArray(payload.locations)
          ? (payload.locations as Array<{ locationName: string; baseQty: number }>)
              .map((l) => `${l.locationName} ${l.baseQty}`)
              .join(', ')
          : '';
        lines.push(`${name}: ${total} ${unit}${locs ? ` (${locs})` : ''}`);
      }
      continue;
    }

    if (item.name === 'get_inventory_overview') {
      analyticsKind = analyticsKind || 'stock';
      const items = Array.isArray(payload.items)
        ? (payload.items as Array<{
            canonicalName: string;
            totalBaseQty: number;
            baseUnit: string;
          }>)
        : [];
      const onlyLow = Boolean(item.args?.onlyLowStock);
      if (items.length === 0) {
        lines.push(sp.stockAllLowEmpty);
      } else {
        const summaryItems = items
          .slice(0, 4)
          .map((it) => `${it.canonicalName} ${it.totalBaseQty} ${it.baseUnit}`)
          .join(', ');
        const more = items.length > 4 ? ` (+${items.length - 4})` : '';
        lines.push(`${onlyLow ? sp.stockLowPrefix : sp.stockOverviewPrefix} ${summaryItems}${more}.`);
      }
    }
  }

  return {
    reply: lines.join(' '),
    analyticsKind,
    periodBuckets,
    collapsedSummaryText,
  };
}
