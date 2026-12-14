import {
  formatStructuredPeriodSummary,
  type RollupPeriodType,
} from './periodSummary.ts';
import { getRuntimeMessages } from './localizedRuntimeMessages.ts';
import {
  normalizeAppLang,
  type AnalyticsReportDTO,
  type AnalyticsReportToolResultDTO,
  type AnalyticsSection,
  type AppLang,
  type CashflowBriefingDTO,
  type SalesPeriodBucketDTO,
  type SalesSummaryDTO,
  type TimeSavedSnapshotDTO,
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
    | 'get_cashflow_briefing'
    | 'get_analytics_report';
  args: Record<string, unknown>;
}

export interface FastQueryPlan {
  tierUsed: 'tier0_deterministic' | 'tier1_flash_lite';
  category: 'sales' | 'stock' | 'cashflow' | 'analytics' | 'combined';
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

export const STAFF_DENIED_SALES_BY_LANG: Record<AppLang, string> = {
  hi: 'बिक्री और नकदी का पूरा हिसाब केवल मालिक के लिए है। कृपया Owner PIN अनलॉक करें।',
  mr: 'विक्री व पैशांचा हिशोब फक्त मालकासाठी आहे. कृपया Owner PIN अनलॉक करा.',
  gu: 'વેચાણ અને હિસાબ માત્ર માલિક માટે છે. કૃપા કરીને Owner PIN અનલૉક કરો.',
  te: 'అమ్మకాలు మరియు నగదు వివరాలు యజమానికి మాత్రమే అందుబాటులో ఉంటాయి. దయచేసి Owner PIN అన్‌లాಕ್ చేయండి.',
  kn: 'ಮಾರಾಟ ಮತ್ತು ಹಣಕಾಸು ವಿವರಗಳು ಮಾಲೀಕರಿಗೆ ಮಾತ್ರ. ದಯವಿಟ್ಟು Owner PIN ಅನ್‌ಲಾಕ್ ಮಾಡಿ.',
  bn: 'বিক্রি ও টাকার হিসাব শুধুমাত্র মালিকের জন্য। অনুগ্রহ করে Owner PIN আনলক করুন।',
  ta: 'விற்பனை மற்றும் பண விவரங்கள் உரிமையாளருக்கு மட்டுமே. தயவுசெய்து Owner PIN திறக்கவும்.',
  en: 'Sales totals and cashflow details are restricted to the Store Owner. Unlock Owner PIN to view.',
};

export const STAFF_DENIED_ANALYTICS_BY_LANG: Record<AppLang, string> = {
  hi: 'एनालिटिक्स और बिज़नेस रिपोर्ट्स केवल दुकान मालिक के लिए हैं। कृपया Owner PIN अनलॉक करें।',
  mr: 'अ‍ॅनालिटिक्स आणि व्यवसाय अहवाल फक्त मालकासाठी आहेत. कृपया Owner PIN अनलॉक करा.',
  gu: 'એનાલિટિક્સ અને બિઝનેસ રિપોર્ટ માત્ર માલિક માટે છે. કૃપા કરીને Owner PIN અનલૉક કરો.',
  te: 'అనలిటిక్స్ మరియు వ్యాపార నివేదికలు యజమానికి మాత్రమే అందుబాటులో ఉంటాయి. దయచేసి Owner PIN అన్‌లాక్ చేయండి.',
  kn: 'ಅನಾಲಿಟಿಕ್ಸ್ ಮತ್ತು ವ್ಯಾಪಾರ ವರದಿಗಳು ಮಾಲೀಕರಿಗೆ ಮಾತ್ರ. ದಯವಿಟ್ಟು Owner PIN ಅನ್‌ಲಾಕ್ ಮಾಡಿ.',
  bn: 'অ্যানালিটিক্স এবং ব্যবসার রিপোর্ট শুধুমাত্র মালিকের জন্য। অনুগ্রহ করে Owner PIN আনলক করুন।',
  ta: 'அனலிட்டிக்ஸ் மற்றும் வணிக அறிக்கைகள் உரிமையாளருக்கு மட்டுமே. தயவுசெய்து Owner PIN திறக்கவும்.',
  en: 'Analytics charts and business reports are restricted to the Store Owner. Unlock Owner PIN to view.',
};

export const DELEGATE_DENIED_FINANCE_BY_LANG: Record<AppLang, string> = {
  hi: 'उधार, हिसाब और बिक्री की रकम केवल दुकान मालिक के लिए है और डेलीगेट एक्सेस में स्थायी रूप से छिपी है। आप स्टॉक देख सकते हैं या बदलाव का प्रस्ताव भेज सकते हैं।',
  mr: 'उधार, हिशोब आणि विक्रीची रक्कम फक्त मालकासाठी आहे आणि डेलिगेट प्रवेशात कायमची लपवलेली आहे. तुम्ही स्टॉक पाहू शकता किंवा बदलाचा प्रस्ताव पाठवू शकता.',
  gu: 'ઉધાર, હિસાબ અને વેચાણની રકમ માત્ર દુકાન માલિક માટે છે અને ડેલિગેટ એક્સેસમાં કાયમ માટે છુપાયેલી છે. તમે સ્ટોક જોઈ શકો છો અથવા ફેરફારની વિનંતી મોકલી શકો છો.',
  te: 'ఉధార్, హిసాబ్ మరియు అమ్మకాల మొత్తం యజమానికి మాత్రమే పరిమితం మరియు డెలిగేట్ యాక్సెస్‌లో శాశ్వతంగా దాచబడింది. మీరు స్టాక్ చూడవచ్చు లేదా మార్పు ప్రతిపాదించవచ్చు.',
  kn: 'ಉಧಾರ್, ಹಿಸಾಬ್ ಮತ್ತು ಮಾರಾಟದ ಮೊತ್ತ ಮಾಲೀಕರಿಗೆ ಮಾತ್ರ ಸೀಮಿತವಾಗಿದೆ ಮತ್ತು ಡೆಲಿಗೇಟ್ ಪ್ರವೇಶದಲ್ಲಿ ಶಾಶ್ವತವಾಗಿ ಮರೆಮಾಡಲಾಗಿದೆ. ನೀವು ಸ್ಟಾಕ್ ನೋಡಬಹುದು ಅಥವಾ ಬದಲಾವಣೆ ಪ್ರಸ್ತಾಪಿಸಬಹುದು.',
  bn: 'উধার, হিসাব এবং বিক্রির অঙ্ক শুধুমাত্র মালিকের জন্য এবং ডেলিগেট অ্যাক্সেসে স্থায়ীভাবে গোপন রাখা হয়েছে। আপনি স্টক দেখতে পারেন বা পরিবর্তনের প্রস্তাব পাঠাতে পারেন।',
  ta: 'உதார், ஹிசாப் மற்றும் விற்பனைத் தொகை உரிமையாளருக்கு மட்டுமே; டெலிகேட் அணுகலில் நிரந்தரமாக மறைக்கப்பட்டுள்ளது. நீங்கள் சரக்கு பார்க்கலாம் அல்லது மாற்றக் கோரிக்கை அனுப்பலாம்.',
  en: 'Udhaar/Hisab balances and numeric sales totals are permanently hidden in temporary delegate access. You can check stock or submit changes for owner approval.',
};

export const DELEGATE_DENIED_ANALYTICS_FINANCE_BY_LANG: Record<AppLang, string> = {
  hi: 'बिक्री ट्रेंड, पेमेंट स्प्लिट, स्टॉक वैल्यू (₹) और टाइम सेव्ड आंकड़े केवल मालिक के लिए हैं। डेलीगेट एक्सेस में आप केवल टॉप 5 और धीमे स्टॉक आइटम के नाम देख सकते हैं।',
  mr: 'विक्री ट्रेंड, पेमेंट स्प्लिट, स्टॉक मूल्य (₹) आणि टाइम सेव्ह्ड आकडे फक्त मालकासाठी आहेत. डेलिगेट प्रवेशात तुम्ही फक्त टॉप 5 आणि धीम्या स्टॉकची नावे पाहू शकता.',
  gu: 'વેચાણ ટ્રેન્ડ, પેમેન્ટ સ્પ્લિટ, સ્ટોક મૂલ્ય (₹) અને ટાઇમ સેવ્ડ આંકડા માત્ર માલિક માટે છે. ડેલિગેટ એક્સેસમાં તમે ફક્ત ટોપ 5 અને ધીમા સ્ટોકના નામ જોઈ શકો છો.',
  te: 'అమ్మకాల ట్రెండ్, పేమెంట్ స్ప్లిట్, స్టాక్ విలువ (₹) మరియు టైమ్ సేవ్డ్ గణాంకాలు యజమానికి మాత్రమే పరిమితం. డెలిగేట్ యాక్సెస్‌లో మీరు టాప్ 5 మరియు స్లో స్టాక్ పేర్లు మాత్రమే చూడగలరు.',
  kn: 'ಮಾರಾಟದ ಟ್ರೆಂಡ್, ಪೇಮೆಂಟ್ ಸ್ಪ್ಲಿಟ್, ಸ್ಟಾಕ್ ಮೌಲ್ಯ (₹) ಮತ್ತು ಸಮಯ ಉಳಿತಾಯ ಅಂಕಿಅಂಶಗಳು ಮಾಲೀಕರಿಗೆ ಮಾತ್ರ. ಡೆಲಿಗೇಟ್ ಪ್ರವೇಶದಲ್ಲಿ ನೀವು ಟಾಪ್ 5 ಮತ್ತು ನಿಧಾನ ಸ್ಟಾಕ್ ಹೆಸರುಗಳನ್ನು ಮಾತ್ರ ನೋಡಬಹುದು.',
  bn: 'বিক্রির ট্রেন্ড, পেমেন্ট স্প্লিট, স্টক মূল্য (₹) এবং সময় সাশ্রয়ের হিসাব শুধুমাত্র মালিকের জন্য। ডেলিগেট অ্যাক্সেসে আপনি কেবল টপ 5 ও ধীর গতির আইটেমের নাম দেখতে পারবেন।',
  ta: 'விற்பனை போக்கு, பணப்பிரிவு, சரக்கு மதிப்பு (₹) மற்றும் நேர சேமிப்பு விவரங்கள் உரிமையாளருக்கு மட்டுமே. டெலிகேட் அணுகலில் நீங்கள் டாப் 5 மற்றும் மெதுவான பொருட்களின் பெயர்களை மட்டுமே பார்க்க முடியும்.',
  en: 'Sales trends, payment splits, ₹ inventory valuations, and Time Saved metrics are owner-only. In temporary delegate access, you can only ask for Top 5 trending or slow-stock product names.',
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
  /\b(sale|sales|kamai|bikri|revenue|earning|turnover|galla|becha|collection)\b|(?:is|iss|aaj|is\s+hafte|is\s+mahine|mahine|hafte|this\s+month|this\s+week|today)\s+(?:ka|ki|ke|chi|cha|che)?\s*(?:total|kul|hisab|ekun)\b|बिक्री|सेल|कमाई|विक्री|વેચાણ|వెచ్చా|అమ్మకాలు|ಮಾರಾಟ|বিক্রি|விற்பனை|(?:इस|या|આ|ఈ|ಈ|এই|இந்த)\s*(?:महीने|माह|महिन्या|महिना|हफ्ते|आज)[^\n]*(?:कुल|टोटल|एकूण|કુલ|మొత్తం|ಒಟ್ಟು|মোট|மொத்த)/i;

const CASHFLOW_RE =
  /\b(udhaar|udhar|credit|dues|pending|receivable|receivables|payable|payables|cashflow|cash flow|baaki|baki|hisaab|hisab|vasooli|dena|lena|overdue)\b|उधार|बाकी|हिसाब|हिशोब|ઉધાર|బాకీ|ಬಾಕಿ|বাকি|கடன்/i;

const AGGREGATE_CASHFLOW_RE =
  /\b(sabse|zyada|jyada|jasta|highest|most|top|total|kul|ekun|all|sab|sarv|sagle|briefing|summary|cashflow|cash flow|payable|payables|receivable|receivables|hisab|hisaab|vasooli|morning|evening|routine|9:30)\b|सबसे|ज्यादा|जास्त|सगळ्यात|कुल|एकूण|सभी|सर्व|हिसाब|हिशोब/i;

const LOW_STOCK_RE =
  /\b(low stock|low|critical|shortage|reorder|khatam|kam|empty|out of stock|alert|alerts)\b|कम|कमी|खत्म|कम स्टॉक|कमी स्टॉक|ओछो/i;

const ALL_STOCK_RE =
  /\b(inventory overview|all stock|all branch(?:es)?|every branch|each branch|branch[- ]?wise stock|all locations|sabhi stock|sab stock|saara stock|sara stock|pura stock|poora stock|pure dukan ka stock|sabhi branch(?:es)?|har branch|godown stock|branch stock|list stock|total stock|overall stock|store stock|all items)\b|(?:सगळ्या|सर्व|सारे|सभी|हर|प्रत्येक)\s+(?:ब्रांचेस|ब्रांच|ब्रॅंचेस|ब्रॅंच|ब्रँचेस|ब्रँच|शाखां|शाखा|दुकानां|दुकान|ठिकाण|जगह|स्टोर)\s*(?:मध्ये|वर|तील|चा|चे|ची|के|में|पर)?[^\n]*(?:स्टॉक्स|स्टॉक|स्टाॅक्स|स्टाॅक|माल|इन्व्हेंटरी|इन्वेंटरी)|(?:सगळा|सारा|पूर्ण|सर्व|सभी|एकूण|कुल)\s+(?:स्टॉक्स|स्टॉक|स्टाॅक्स|स्टाॅक|माल)|(?:स्टॉक्स|स्टॉक|स्टाॅक्स|स्टाॅक|माल)[^\n]*(?:सगळ्या|सर्व|सभी)\s+(?:ब्रांचेस|ब्रांच|ब्रॅंचेस|ब्रॅंच|ब्रँचेस|ब्रँच|शाखां|शाखा|दुकानां|दुकान)|બધી\s*(?:શાખા|બ્રાંચ)|બધો\s*સ્ટોક|అన్ని\s*(?:బ్రాంచ్|శాఖ)|మొత్తం\s*స్టాక్|ಎಲ್ಲಾ\s*(?:ಶಾಖೆ|ಬ್ರಾಂಚ್)|ಒಟ್ಟು\s*ಸ್ಟಾಕ್|সব\s*(?:ব্রাঞ্চ|শাখা|স্টক)|அனைத்து\s*கிளை|மொத்த\s*ஸ்டாக்/i;

const STOCK_INTENT_RE =
  /\b(stock|qty|quantity|kitna|kitni|kitne|bacha|bachi|bache|available|avail|remaining|left|inventory|maal|item|items)\b|स्टॉक्स|स्टॉक|स्टाॅक्स|स्टाॅक|कितना|किती|किति|बचा|शिल्लक|स्टाक|माल|सामान|સામાન|સ્ટોક|స్టాక్|ಸ್ಟಾಕ್|স্টক|இருப்பு/i;

const EXPLICIT_STOCK_WORD_RE =
  /\b(stock|inventory|bacha|bachi|bache|available|avail|remaining|left)\b|स्टॉक्स|स्टॉक|स्टाॅक्स|स्टाॅक|बचा|शिल्लक|स्टाक|સામાન|સ્ટોક|స్టాక్|ಸ್ಟಾಕ್|স্টক|இருப்பு/i;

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

const DEVANAGARI_STOPWORDS_RE =
  /(?:^|\s)(?:माझ्या|माझा|माझी|आमच्या|सगळ्या|सर्व|सारे|सारा|सगळा|सभी|सब|हर|ब्रांचेसमध्ये|ब्रॅंचेसमध्ये|ब्रँचेसमध्ये|ब्रांचेस|ब्रॅंचेस|ब्रँचेस|ब्रांचमध्ये|ब्रॅंचमध्ये|ब्रांच|ब्रॅंच|शाखांमध्ये|शाखा|दुकानात|दुकान|मध्ये|स्टॉक्स|स्टॉक|स्टाॅक्स|स्टाॅक|माल|किती|किति|सध्याला|सध्या|आत्ता|आज|आहे|आहेत|सांगा|दाखवा|बघा|तपासा|चेक|करा|का|क्या|कितना|कितने|कितनी|कहाँ|अभी|फिलहाल|है|हैं|बताओ|बताइए|दिखाओ|देखो|में|मे)(?=\s|$)/g;

function extractSkuQueries(rawText: string): string[] {
  const stripStopwords = (input: string) =>
    input
      .replace(
        /\b(what|is|are|the|current|check|show|tell|me|please|plz|can|you|do|we|have|stock|qty|quantity|in|at|of|for|left|remaining|available|overview|today|aaj|kal|kitna|kitni|kitne|bacha|bachi|bache|hai|hain|batao|bataiye|dekho|dekhna|kya|kahan|ka|ki|ke|mein|me|pe|par|aur|and|plus|with|main store|godown|branch 2|sales|sale|udhaar|udhar|low|items|item|all|branches|branch|each|every)\b/gi,
        ' '
      )
      .replace(/[?।!]/g, ' ')
      .replace(DEVANAGARI_STOPWORDS_RE, ' ')
      .replace(DEVANAGARI_STOPWORDS_RE, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const cleaned = stripStopwords(rawText);

  // Split by common separators if original had "aur" / "and" / ","
  const rawSegments = rawText
    .replace(/[?।!]/g, '')
    .split(/\s*(?:,|\baur\b|\band\b|\+|&|आणि|और)\s*/i)
    .map((seg) => stripStopwords(seg))
    .filter((s) => s.length >= 2);

  if (rawSegments.length > 0) {
    return Array.from(new Set(rawSegments)).slice(0, 4);
  }
  return cleaned.length >= 2 ? [cleaned] : [];
}

const ANALYTICS_WEEKLY_TREND_RE =
  /\b(weekly\s*trend|4\s*weeks?|four\s*weeks?|char\s*hafte|chaar\s*hafte|week\s*over\s*week|sales\s*trend|revenue\s*trend)\b|साप्ताहिक ट्रेंड|4 हफ्ते|चार हफ्ते|आठवड्याचा ट्रेंड|અઠવાડિક ટ્રેન્ડ/i;

const ANALYTICS_PAYMENT_SPLIT_RE =
  /\b(payment\s*(?:mode\s*)?split|payment\s*modes?|upi\s*(?:vs|versus|aur|and)\s*cash|cash\s*(?:vs|versus|aur|and)\s*upi|upi\s*cash\s*(?:ratio|share|split|percent|pct))\b|पेमेंट स्प्लिट|पेमेंट मोड/i;

const ANALYTICS_TOP_FAST_RE =
  /\b(top\s*5|top\s*five|trending|fast\s*moving|fast\s*movers?|top\s*movers?|top\s*selling|best\s*selling|most\s*revenue|highest\s*revenue|sabse\s*zyada\s*(?:bik\w*|chal\w*))\b|टॉप 5|ट्रेंडिंग|तेज़ बिकने|जास्त विक्री/i;

const ANALYTICS_SLOW_DEAD_RE =
  /\b(slow\s*(?:moving|stock|items?)|dead\s*stock|top\s*losers?|zero\s*sales?|unmoving|nahi\s*bik\s*raha|bik\s*nahi|kam\s*bik|stock\s*alerts?|critical\s*stock\s*alerts?)\b|धीमा स्टॉक|डेड स्टॉक|नहीं बिक रहा|शून्य बिक्री/i;

const ANALYTICS_BRANCH_VAL_RE =
  /\b(branch\s*(?:wise\s*)?(?:inventory\s*)?valu(?:e|ation)|inventory\s*valu(?:e|ation)|stock\s*valu(?:e|ation)|(?:stock|inventory|maal)\s*(?:money|worth|keemat|kimat|value)|(?:worth|value|money)\s*(?:sitting\s*)?(?:in|at|across)\s*(?:each|every|all)\s*branch(?:es)?|godown\s*value|kitne\s*(?:rupaye|paise|rupees)\s*ka\s*maal)\b|इन्वेंटरी वैल्यू|माल की कीमत|स्टॉक वैल्यू|शाखा मूल्य/i;

const ANALYTICS_TIME_SAVED_RE =
  /\b(time\s*saved|hours?\s*saved|minutes?\s*saved|speed\s*up|speedup|kitna\s*(?:time|samay|waqt)\s*(?:bacha|bachaya)|time\s*roi|faster\s*than\s*manual|tasks?\s*timed)\b|समय बचा|टाइम बचा|कितना समय बचाया/i;

const ANALYTICS_BROAD_RE =
  /\b(analytics|analytics\s*report|business\s*report|full\s*report|performance\s*report|store\s*report)\b|एनालिटिक्स|विश्लेषण|अहवाल|અહેવાલ|విశ్లేషణ|ವಿಶ್ಲೇಷಣೆ|বিশ্লেষণ|பகுப்பாய்வு/i;

export function detectAnalyticsSection(text: string): AnalyticsSection | null {
  const hits: AnalyticsSection[] = [];
  if (ANALYTICS_WEEKLY_TREND_RE.test(text)) hits.push('weekly_trend');
  if (ANALYTICS_PAYMENT_SPLIT_RE.test(text)) hits.push('payment_split');
  if (ANALYTICS_TOP_FAST_RE.test(text)) hits.push('top_fast_moving');
  if (ANALYTICS_SLOW_DEAD_RE.test(text)) hits.push('slow_dead_stock');
  if (ANALYTICS_BRANCH_VAL_RE.test(text)) hits.push('branch_valuation');
  if (ANALYTICS_TIME_SAVED_RE.test(text)) hits.push('time_saved');
  if (hits.length > 1) return 'all';
  if (hits.length === 1) return hits[0];
  if (ANALYTICS_BROAD_RE.test(text)) return 'all';
  return null;
}

/**
 * Tier 0 deterministic intent + date-range parser (<5ms, 0 LLM tokens).
 * Handles single/multi-period sales, full Analytics queries, single/multi-SKU stock,
 * low-stock overview, cashflow briefing, and parallel combined lookups.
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
  const analyticsSection = detectAnalyticsSection(trimmed);
  const branchHint = extractBranchHint(lower);

  if (analyticsSection) {
    if (role === 'staff') {
      return {
        matched: true,
        rbacDenied: true,
        rbacMessage: STAFF_DENIED_ANALYTICS_BY_LANG[activeLang],
      };
    }
    if (
      role === 'delegate' &&
      analyticsSection !== 'top_fast_moving' &&
      analyticsSection !== 'slow_dead_stock' &&
      analyticsSection !== 'all'
    ) {
      return {
        matched: true,
        rbacDenied: true,
        rbacMessage: DELEGATE_DENIED_ANALYTICS_FINANCE_BY_LANG[activeLang],
      };
    }
    return {
      matched: true,
      plan: {
        tierUsed: 'tier0_deterministic',
        category: 'analytics',
        steps: [
          {
            name: 'get_analytics_report',
            args: {
              section: analyticsSection,
              locationQuery: branchHint,
            },
          },
        ],
      },
    };
  }

  const wantsSales = SALES_RE.test(trimmed);
  const rawWantsCashflow = CASHFLOW_RE.test(trimmed);
  const wantsCashflow =
    rawWantsCashflow &&
    (AGGREGATE_CASHFLOW_RE.test(trimmed) ||
      /\b(who|whom|kiska|kiski|konacha|koni|whose|kaun)\b|किसका|किसकी|कोणाचे|कोणाकडे/i.test(trimmed));
  const wantsLowStock = LOW_STOCK_RE.test(trimmed);
  const wantsAllStock = ALL_STOCK_RE.test(trimmed);
  const hasExplicitStockIntent =
    EXPLICIT_STOCK_WORD_RE.test(trimmed) || wantsLowStock || wantsAllStock;
  const wantsStock =
    hasExplicitStockIntent || (!wantsSales && !wantsCashflow && !rawWantsCashflow && STOCK_INTENT_RE.test(trimmed));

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
  analyticsKind: 'sales' | 'cashflow' | 'stock' | 'analytics' | null;
  analyticsSnapshot?: AnalyticsReportDTO;
  timeSavedSnapshot?: TimeSavedSnapshotDTO | null;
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
    stockAllBranchesLine: (branchSummary: string, itemSummary: string, more: string) => string;
    unitLabel: string;
    itemNotFound: (q: string) => string;
    disambiguate: (q: string, names: string) => string;
    analyticsNoSales: string;
    analyticsNoSlowAlerts: string;
    analyticsNoBranchData: string;
    analyticsNoTimeSaved: string;
    analyticsDelegateTrending: (names: string) => string;
    analyticsDelegateSlow: (items: string) => string;
    analyticsDelegateEmpty: string;
    analyticsWeeklyHeader: (totalInr: number) => string;
    analyticsPaymentSplit: (upi: number, upiPct: number, cash: number, cashPct: number, udhaar: number, udhaarPct: number, total: number) => string;
    analyticsTopMoversHeader: string;
    analyticsSlowHeader: string;
    analyticsBranchHeader: (totalValueInr: number) => string;
    analyticsTimeSaved: (today: string, total: string, speedup: number, tasks: number) => string;
    analyticsAllDigest: (totalStockValueInr: number, fourWeekSalesInr: number, topItem: string | null, alertCount: number, totalSaved: string, tasks: number) => string;
    tagCritical: string;
    tagZeroSales: string;
    tagLowStock: string;
  }
> = {
  hi: {
    salesSingle: (label, total, cash, upi) =>
      `${label} कुल बिक्री ₹${Math.round(total).toLocaleString('en-IN')} (नकद ₹${Math.round(cash).toLocaleString('en-IN')}, UPI ₹${Math.round(upi).toLocaleString('en-IN')})।`,
    cashflowLine: (rec, pay, top) =>
      `बाकी उधार ₹${Math.round(rec).toLocaleString('en-IN')}${top ? ` (सबसे ज़्यादा: ${top.name} ₹${Math.round(top.amt).toLocaleString('en-IN')})` : ''}, 48h देनदारी ₹${Math.round(pay).toLocaleString('en-IN')}।`,
    stockAllLowEmpty: 'कोई भी आइटम कम स्टॉक में नहीं है, सभी ब्रांच में स्टॉक ठीक है।',
    stockLowPrefix: 'कम स्टॉक:',
    stockOverviewPrefix: 'स्टॉक ओवरव्यू:',
    stockAllBranchesLine: (branchSummary, itemSummary, more) =>
      `सभी ब्रांच में कुल स्टॉक (${branchSummary}): ${itemSummary}${more}।`,
    unitLabel: 'यूनिट',
    itemNotFound: (q) => `${q} कैटलॉग में नहीं मिला।`,
    disambiguate: (q, names) => `${q} के कई विकल्प मिले — इनमें से कौन-सा देखना है: ${names}?`,
    analyticsNoSales: 'पिछले 4 हफ्तों में अभी तक कोई बिक्री दर्ज नहीं हुई है।',
    analyticsNoSlowAlerts: 'सभी आइटम की बिक्री और स्टॉक स्तर सामान्य है।',
    analyticsNoBranchData: 'ब्रांच स्टॉक वैल्यू का डेटा उपलब्ध नहीं है।',
    analyticsNoTimeSaved: 'अभी कोई टाइम-सेव्ड टास्क रिकॉर्ड नहीं हुआ है — वॉइस या काउंटर कमांड चलाएं।',
    analyticsDelegateTrending: (names) => `तेज़ बिकने वाले आइटम (सिर्फ़ नाम): ${names}।`,
    analyticsDelegateSlow: (items) => `धीमे / कम स्टॉक आइटम (सिर्फ़ नाम): ${items}।`,
    analyticsDelegateEmpty: 'डेलीगेट रिपोर्ट में अभी कोई ट्रेंडिंग या धीमा आइटम उपलब्ध नहीं है।',
    analyticsWeeklyHeader: (total) => `पिछले 4 हफ्तों की बिक्री कुल **₹${Math.round(total).toLocaleString('en-IN')}** रही:`,
    analyticsPaymentSplit: (upi, upiPct, cash, cashPct, udhaar, udhaarPct, total) =>
      `पेमेंट स्प्लिट (कुल **₹${Math.round(total).toLocaleString('en-IN')}**): UPI **₹${Math.round(upi).toLocaleString('en-IN')}** (${upiPct}%), नकद **₹${Math.round(cash).toLocaleString('en-IN')}** (${cashPct}%), उधार **₹${Math.round(udhaar).toLocaleString('en-IN')}** (${udhaarPct}%)।`,
    analyticsTopMoversHeader: 'टॉप 5 तेज़ बिकने वाले आइटम:',
    analyticsSlowHeader: 'धीमी बिक्री / कम स्टॉक चेतावनी:',
    analyticsBranchHeader: (totalVal) => `कुल ब्रांच स्टॉक वैल्यू **₹${Math.round(totalVal).toLocaleString('en-IN')}**:`,
    analyticsTimeSaved: (today, total, speedup, tasks) =>
      `समय की बचत: आज **${today}**, कुल **${total}** (${speedup}x तेज़ · ${tasks} टास्क)।`,
    analyticsAllDigest: (stockVal, fourWeek, topItem, alerts, saved, tasks) =>
      `बिज़नेस एनालिटिक्स: कुल स्टॉक वैल्यू **₹${Math.round(stockVal).toLocaleString('en-IN')}**, 4-हफ्ते बिक्री **₹${Math.round(fourWeek).toLocaleString('en-IN')}**${topItem ? `, टॉप मूवर **${topItem}**` : ''}, ${alerts} लो/स्लो अलर्ट, बचाया गया समय **${saved}** (${tasks} टास्क)।`,
    tagCritical: 'क्रिटिकल स्टॉक',
    tagZeroSales: 'शून्य बिक्री',
    tagLowStock: 'कम स्टॉक',
  },
  mr: {
    salesSingle: (label, total, cash, upi) =>
      `${label} एकूण विक्री ₹${Math.round(total).toLocaleString('en-IN')} (रोख ₹${Math.round(cash).toLocaleString('en-IN')}, UPI ₹${Math.round(upi).toLocaleString('en-IN')}).`,
    cashflowLine: (rec, pay, top) =>
      `येणे बाकी ₹${Math.round(rec).toLocaleString('en-IN')}${top ? ` (सर्वाधिक: ${top.name} ₹${Math.round(top.amt).toLocaleString('en-IN')})` : ''}, 48h देणे ₹${Math.round(pay).toLocaleString('en-IN')}.`,
    stockAllLowEmpty: 'कोणताही माल कमी नाही, सर्व स्टॉक ठीक आहे.',
    stockLowPrefix: 'कमी स्टॉक:',
    stockOverviewPrefix: 'स्टॉक सारांश:',
    stockAllBranchesLine: (branchSummary, itemSummary, more) =>
      `सर्व शाखांमधील सध्याचा स्टॉक (${branchSummary}): ${itemSummary}${more}.`,
    unitLabel: 'युनिट',
    itemNotFound: (q) => `${q} यादीत सापडले नाही.`,
    disambiguate: (q, names) => `${q} साठी अनेक पर्याय सापडले — कोणते तपासायचे: ${names}?`,
    analyticsNoSales: 'मागील 4 आठवड्यांत विक्रीची नोंद नाही.',
    analyticsNoSlowAlerts: 'कोणतेही धीमे किंवा कमी स्टॉकचे अलर्ट नाहीत.',
    analyticsNoBranchData: 'शाखा स्टॉक मूल्याचा डेटा उपलब्ध नाही.',
    analyticsNoTimeSaved: 'अद्याप टाइम-सेव्ह्ड नोंदी नाहीत — व्हॉइस किंवा काउंटर कमांड वापरा.',
    analyticsDelegateTrending: (names) => `वेगाने विकणारे आयटम (फक्त नावे): ${names}.`,
    analyticsDelegateSlow: (items) => `धीमे / कमी स्टॉक आयटम (फक्त नावे): ${items}.`,
    analyticsDelegateEmpty: 'डेलिगेट अहवालात सध्या कोणतेही आयटम उपलब्ध नाहीत.',
    analyticsWeeklyHeader: (total) => `मागील 4 आठवड्यांची एकूण विक्री **₹${Math.round(total).toLocaleString('en-IN')}**:`,
    analyticsPaymentSplit: (upi, upiPct, cash, cashPct, udhaar, udhaarPct, total) =>
      `पेमेंट विभाजन (एकूण **₹${Math.round(total).toLocaleString('en-IN')}**): UPI **₹${Math.round(upi).toLocaleString('en-IN')}** (${upiPct}%), रोख **₹${Math.round(cash).toLocaleString('en-IN')}** (${cashPct}%), उधार **₹${Math.round(udhaar).toLocaleString('en-IN')}** (${udhaarPct}%).`,
    analyticsTopMoversHeader: 'टॉप 5 वेगाने विकणारे आयटम:',
    analyticsSlowHeader: 'धीमी विक्री / कमी स्टॉक सूचना:',
    analyticsBranchHeader: (totalVal) => `एकूण शाखा स्टॉक मूल्य **₹${Math.round(totalVal).toLocaleString('en-IN')}**:`,
    analyticsTimeSaved: (today, total, speedup, tasks) =>
      `वेळ बचत: आज **${today}**, एकूण **${total}** (${speedup}x वेगवान · ${tasks} कामे).`,
    analyticsAllDigest: (stockVal, fourWeek, topItem, alerts, saved, tasks) =>
      `व्यवसाय अ‍ॅनालिटिक्स: एकूण स्टॉक मूल्य **₹${Math.round(stockVal).toLocaleString('en-IN')}**, 4 आठवडे विक्री **₹${Math.round(fourWeek).toLocaleString('en-IN')}**${topItem ? `, टॉप आयटम **${topItem}**` : ''}, ${alerts} अलर्ट, वाचवलेला वेळ **${saved}** (${tasks} कामे).`,
    tagCritical: 'अत्यंत कमी',
    tagZeroSales: 'शून्य विक्री',
    tagLowStock: 'कमी स्टॉक',
  },
  gu: {
    salesSingle: (label, total, cash, upi) =>
      `${label} કુલ વેચાણ ₹${Math.round(total).toLocaleString('en-IN')} (રોકડ ₹${Math.round(cash).toLocaleString('en-IN')}, UPI ₹${Math.round(upi).toLocaleString('en-IN')}).`,
    cashflowLine: (rec, pay, top) =>
      `બાકી ઉધાર ₹${Math.round(rec).toLocaleString('en-IN')}${top ? ` (${top.name}: ₹${Math.round(top.amt).toLocaleString('en-IN')})` : ''}, 48h ચૂકવવાનું ₹${Math.round(pay).toLocaleString('en-IN')}.`,
    stockAllLowEmpty: 'કોઈ વસ્તુ ઓછા સ્ટોકમાં નથી, બધો સ્ટોક બરાબર છે.',
    stockLowPrefix: 'ઓછો સ્ટોક:',
    stockOverviewPrefix: 'સ્ટોક સારાંશ:',
    stockAllBranchesLine: (branchSummary, itemSummary, more) =>
      `બધી શાખાઓમાં હાલનો સ્ટોક (${branchSummary}): ${itemSummary}${more}.`,
    unitLabel: 'યુનિટ',
    itemNotFound: (q) => `${q} કેટલોગમાં મળ્યું નથી.`,
    disambiguate: (q, names) => `${q} માટે પસંદ કરો: ${names}.`,
    analyticsNoSales: 'છેલ્લા 4 અઠવાડિયામાં કોઈ વેચાણ નોંધાયું નથી.',
    analyticsNoSlowAlerts: 'કોઈ ધીમું વેચાણ કે ઓછા સ્ટોકની ચેતવણી નથી.',
    analyticsNoBranchData: 'શાખા મુજબ સ્ટોક મૂલ્ય ઉપલબ્ધ નથી.',
    analyticsNoTimeSaved: 'હજુ સુધી ટાઇમ-સેવ્ડ ટાસ્ક નોંધાયા નથી.',
    analyticsDelegateTrending: (names) => `ઝડપી વેચાતી વસ્તુઓ (ફક્ત નામ): ${names}.`,
    analyticsDelegateSlow: (items) => `ધીમો / ઓછો સ્ટોક (ફક્ત નામ): ${items}.`,
    analyticsDelegateEmpty: 'ડેલિગેટ રિપોર્ટમાં હાલ કોઈ વસ્તુ ઉપલબ્ધ નથી.',
    analyticsWeeklyHeader: (total) => `છેલ્લા 4 અઠવાડિયાનું કુલ વેચાણ **₹${Math.round(total).toLocaleString('en-IN')}**:`,
    analyticsPaymentSplit: (upi, upiPct, cash, cashPct, udhaar, udhaarPct, total) =>
      `પેમેન્ટ સ્પ્લિટ (કુલ **₹${Math.round(total).toLocaleString('en-IN')}**): UPI **₹${Math.round(upi).toLocaleString('en-IN')}** (${upiPct}%), રોકડ **₹${Math.round(cash).toLocaleString('en-IN')}** (${cashPct}%), ઉધાર **₹${Math.round(udhaar).toLocaleString('en-IN')}** (${udhaarPct}%).`,
    analyticsTopMoversHeader: 'ટોચની 5 ઝડપી વેચાતી વસ્તુઓ:',
    analyticsSlowHeader: 'ધીમું વેચાણ / ઓછો સ્ટોક ચેતવણી:',
    analyticsBranchHeader: (totalVal) => `કુલ શાખા સ્ટોક મૂલ્ય **₹${Math.round(totalVal).toLocaleString('en-IN')}**:`,
    analyticsTimeSaved: (today, total, speedup, tasks) =>
      `સમયની બચત: આજે **${today}**, કુલ **${total}** (${speedup}x ઝડપી · ${tasks} કાર્યો).`,
    analyticsAllDigest: (stockVal, fourWeek, topItem, alerts, saved, tasks) =>
      `એનાલિટિક્સ સારાંશ: કુલ સ્ટોક મૂલ્ય **₹${Math.round(stockVal).toLocaleString('en-IN')}**, 4-અઠવાડિયા વેચાણ **₹${Math.round(fourWeek).toLocaleString('en-IN')}**${topItem ? `, ટોપ આઇટમ **${topItem}**` : ''}, ${alerts} અલર્ટ, બચાવેલો સમય **${saved}** (${tasks} કાર્યો).`,
    tagCritical: 'અત્યંત ઓછું',
    tagZeroSales: 'શૂન્ય વેચાણ',
    tagLowStock: 'ઓછો સ્ટોક',
  },
  te: {
    salesSingle: (label, total, cash, upi) =>
      `${label} మొత్తం అమ్మకాలు ₹${Math.round(total).toLocaleString('en-IN')} (నగదు ₹${Math.round(cash).toLocaleString('en-IN')}, UPI ₹${Math.round(upi).toLocaleString('en-IN')}).`,
    cashflowLine: (rec, pay, top) =>
      `రావాల్సిన బాకీ ₹${Math.round(rec).toLocaleString('en-IN')}${top ? ` (${top.name}: ₹${Math.round(top.amt).toLocaleString('en-IN')})` : ''}, 48h చెల్లింపులు ₹${Math.round(pay).toLocaleString('en-IN')}.`,
    stockAllLowEmpty: 'తక్కువ స్టాక్ వస్తువులు ఏవీ లేవు.',
    stockLowPrefix: 'తక్కువ స్టాక్:',
    stockOverviewPrefix: 'స్టాక్ వివరాలు:',
    stockAllBranchesLine: (branchSummary, itemSummary, more) =>
      `అన్ని బ్రాంచ్‌లలో ప్రస్తుత స్టాక్ (${branchSummary}): ${itemSummary}${more}.`,
    unitLabel: 'యూనిట్లు',
    itemNotFound: (q) => `${q} జాబితాలో కనబడలేదు.`,
    disambiguate: (q, names) => `${q} కోసం ఎంచుకోండి: ${names}.`,
    analyticsNoSales: 'గత 4 వారాలలో అమ్మకాలు నమోదు కాలేదు.',
    analyticsNoSlowAlerts: 'తక్కువ స్టాక్ లేదా నెమ్మదిగా అమ్ముడయ్యే హెచ్చరికలు లేవు.',
    analyticsNoBranchData: 'బ్రాంచ్ స్టాక్ విలువ డేటా అందుబాటులో లేదు.',
    analyticsNoTimeSaved: 'ఇంకా సమయం ఆదా గణాంకాలు నమోదు కాలేదు.',
    analyticsDelegateTrending: (names) => `వేగంగా అమ్ముడయ్యే వస్తువులు (పేర్లు మాత్రమే): ${names}.`,
    analyticsDelegateSlow: (items) => `తక్కువ / నెమ్మది స్టాక్ (పేర్లు మాత్రమే): ${items}.`,
    analyticsDelegateEmpty: 'డెలిగేట్ నివేదికలో వస్తువులు ఇంకా అందుబాటులో లేవు.',
    analyticsWeeklyHeader: (total) => `గత 4 వారాల మొత్తం అమ్మకాలు **₹${Math.round(total).toLocaleString('en-IN')}**:`,
    analyticsPaymentSplit: (upi, upiPct, cash, cashPct, udhaar, udhaarPct, total) =>
      `చెల్లింపు వివరాలు (మొత్తం **₹${Math.round(total).toLocaleString('en-IN')}**): UPI **₹${Math.round(upi).toLocaleString('en-IN')}** (${upiPct}%), నగదు **₹${Math.round(cash).toLocaleString('en-IN')}** (${cashPct}%), ఉధార్ **₹${Math.round(udhaar).toLocaleString('en-IN')}** (${udhaarPct}%).`,
    analyticsTopMoversHeader: 'టాప్ 5 వేగంగా అమ్ముడయ్యే వస్తువులు:',
    analyticsSlowHeader: 'నెమ్మదిగా అమ్మకం / తక్కువ స్టాక్ హెచ్చరికలు:',
    analyticsBranchHeader: (totalVal) => `మొత్తం బ్రాంచ్ స్టాక్ విలువ **₹${Math.round(totalVal).toLocaleString('en-IN')}**:`,
    analyticsTimeSaved: (today, total, speedup, tasks) =>
      `ఆదా చేసిన సమయం: ఈరోజు **${today}**, మొత్తం **${total}** (${speedup}x వేగం · ${tasks} పనులు).`,
    analyticsAllDigest: (stockVal, fourWeek, topItem, alerts, saved, tasks) =>
      `వ్యాపార అనలిటిక్స్: మొత్తం స్టాక్ విలువ **₹${Math.round(stockVal).toLocaleString('en-IN')}**, 4-వారాల అమ్మకాలు **₹${Math.round(fourWeek).toLocaleString('en-IN')}**${topItem ? `, టాప్ ఐటమ్ **${topItem}**` : ''}, ${alerts} హెచ్చరికలు, ఆదా చేసిన సమయం **${saved}** (${tasks} పనులు).`,
    tagCritical: 'అతి తక్కువ',
    tagZeroSales: 'సున్నా అమ్మకం',
    tagLowStock: 'తక్కువ స్టాక్',
  },
  kn: {
    salesSingle: (label, total, cash, upi) =>
      `${label} ಒಟ್ಟು ಮಾರಾಟ ₹${Math.round(total).toLocaleString('en-IN')} (ನಗದು ₹${Math.round(cash).toLocaleString('en-IN')}, UPI ₹${Math.round(upi).toLocaleString('en-IN')}).`,
    cashflowLine: (rec, pay, top) =>
      `ಬಾಕಿ ಉಧಾರ್ ₹${Math.round(rec).toLocaleString('en-IN')}${top ? ` (${top.name}: ₹${Math.round(top.amt).toLocaleString('en-IN')})` : ''}, 48h ಪಾವತಿ ₹${Math.round(pay).toLocaleString('en-IN')}.`,
    stockAllLowEmpty: 'ಕಡಿಮೆ ಸ್ಟಾಕ್ ವಸ್ತುಗಳು ಯಾವುವೂ ಇಲ್ಲ.',
    stockLowPrefix: 'ಕಡಿಮೆ ಸ್ಟಾಕ್:',
    stockOverviewPrefix: 'ಸ್ಟಾಕ್ ವಿವರ:',
    stockAllBranchesLine: (branchSummary, itemSummary, more) =>
      `ಎಲ್ಲಾ ಶಾಖೆಗಳಲ್ಲಿ ಪ್ರಸ್ತುತ ಸ್ಟಾಕ್ (${branchSummary}): ${itemSummary}${more}.`,
    unitLabel: 'ಯೂನಿಟ್',
    itemNotFound: (q) => `${q} ಪಟ್ಟಿಯಲ್ಲಿ ಸಿಗಲಿಲ್ಲ.`,
    disambiguate: (q, names) => `${q} ಗಾಗಿ ಆಯ್ಕೆ ಮಾಡಿ: ${names}.`,
    analyticsNoSales: 'ಕಳೆದ 4 ವಾರಗಳಲ್ಲಿ ಮಾರಾಟ ದಾಖಲಾಗಿಲ್ಲ.',
    analyticsNoSlowAlerts: 'ನಿಧಾನ ಮಾರಾಟ ಅಥವಾ ಕಡಿಮೆ ಸ್ಟಾಕ್ ಎಚ್ಚರಿಕೆಗಳಿಲ್ಲ.',
    analyticsNoBranchData: 'ಶಾಖೆಯ ಸ್ಟಾಕ್ ಮೌಲ್ಯ ಲಭ್ಯವಿಲ್ಲ.',
    analyticsNoTimeSaved: 'ಇನ್ನೂ ಸಮಯ ಉಳಿತಾಯ ವಿವರಗಳು ದಾಖಲಾಗಿಲ್ಲ.',
    analyticsDelegateTrending: (names) => `ವೇಗವಾಗಿ ಮಾರಾಟವಾಗುವ ವಸ್ತುಗಳು (ಹೆಸರು ಮಾತ್ರ): ${names}.`,
    analyticsDelegateSlow: (items) => `ಕಡಿಮೆ / ನಿಧಾನ ಸ್ಟಾಕ್ (ಹೆಸರು ಮಾತ್ರ): ${items}.`,
    analyticsDelegateEmpty: 'ಡೆಲಿಗೇಟ್ ವರದಿಯಲ್ಲಿ ಸದ್ಯಕ್ಕೆ ಯಾವುದೇ ವಸ್ತುಗಳಿಲ್ಲ.',
    analyticsWeeklyHeader: (total) => `ಕಳೆದ 4 ವಾರಗಳ ಒಟ್ಟು ಮಾರಾಟ **₹${Math.round(total).toLocaleString('en-IN')}**:`,
    analyticsPaymentSplit: (upi, upiPct, cash, cashPct, udhaar, udhaarPct, total) =>
      `ಪಾವತಿ ವಿಭಾಗ (ಒಟ್ಟು **₹${Math.round(total).toLocaleString('en-IN')}**): UPI **₹${Math.round(upi).toLocaleString('en-IN')}** (${upiPct}%), ನಗದು **₹${Math.round(cash).toLocaleString('en-IN')}** (${cashPct}%), ಉಧಾರ್ **₹${Math.round(udhaar).toLocaleString('en-IN')}** (${udhaarPct}%).`,
    analyticsTopMoversHeader: 'ಟಾಪ್ 5 ವೇಗವಾಗಿ ಮಾರಾಟವಾಗುವ ವಸ್ತುಗಳು:',
    analyticsSlowHeader: 'ನಿಧಾನ ಮಾರಾಟ / ಕಡಿಮೆ ಸ್ಟಾಕ್ ಎಚ್ಚರಿಕೆಗಳು:',
    analyticsBranchHeader: (totalVal) => `ಒಟ್ಟು ಶಾಖಾ ಸ್ಟಾಕ್ ಮೌಲ್ಯ **₹${Math.round(totalVal).toLocaleString('en-IN')}**:`,
    analyticsTimeSaved: (today, total, speedup, tasks) =>
      `ಉಳಿಸಿದ ಸಮಯ: ಇಂದು **${today}**, ಒಟ್ಟು **${total}** (${speedup}x ವೇಗ · ${tasks} ಕಾರ್ಯಗಳು).`,
    analyticsAllDigest: (stockVal, fourWeek, topItem, alerts, saved, tasks) =>
      `ವ್ಯಾಪಾರ ಅನಾಲಿಟಿಕ್ಸ್: ಒಟ್ಟು ಸ್ಟಾಕ್ ಮೌಲ್ಯ **₹${Math.round(stockVal).toLocaleString('en-IN')}**, 4-ವಾರ ಮಾರಾಟ **₹${Math.round(fourWeek).toLocaleString('en-IN')}**${topItem ? `, ಟಾಪ್ ಐಟಂ **${topItem}**` : ''}, ${alerts} ಎಚ್ಚರಿಕೆಗಳು, ಉಳಿಸಿದ ಸಮಯ **${saved}** (${tasks} ಕಾರ್ಯಗಳು).`,
    tagCritical: 'ಅತಿ ಕಡಿಮೆ',
    tagZeroSales: 'ಶೂನ್ಯ ಮಾರಾಟ',
    tagLowStock: 'ಕಡಿಮೆ ಸ್ಟಾಕ್',
  },
  bn: {
    salesSingle: (label, total, cash, upi) =>
      `${label} মোট বিক্রি ₹${Math.round(total).toLocaleString('en-IN')} (নগদ ₹${Math.round(cash).toLocaleString('en-IN')}, UPI ₹${Math.round(upi).toLocaleString('en-IN')})।`,
    cashflowLine: (rec, pay, top) =>
      `বাকি পাওনা ₹${Math.round(rec).toLocaleString('en-IN')}${top ? ` (${top.name}: ₹${Math.round(top.amt).toLocaleString('en-IN')})` : ''}, 48h দেনা ₹${Math.round(pay).toLocaleString('en-IN')}।`,
    stockAllLowEmpty: 'কোনো কম স্টকের আইটেম নেই, সব স্টক ঠিক আছে।',
    stockLowPrefix: 'কম স্টক:',
    stockOverviewPrefix: 'স্টক সারসংক্ষেপ:',
    stockAllBranchesLine: (branchSummary, itemSummary, more) =>
      `সব ব্রাঞ্চে বর্তমান স্টক (${branchSummary}): ${itemSummary}${more}।`,
    unitLabel: 'ইউনিট',
    itemNotFound: (q) => `${q} ক্যাটালগে পাওয়া যায়নি।`,
    disambiguate: (q, names) => `${q} এর জন্য বেছে নিন: ${names}।`,
    analyticsNoSales: 'গত 4 সপ্তাহে কোনো বিক্রি নথিভুক্ত হয়নি।',
    analyticsNoSlowAlerts: 'কোনো ধীর বিক্রি বা কম স্টকের সতর্কতা নেই।',
    analyticsNoBranchData: 'শাখা অনুযায়ী স্টক মূল্যের তথ্য নেই।',
    analyticsNoTimeSaved: 'এখনো কোনো সময় সাশ্রয়ের হিসাব রেকর্ড হয়নি।',
    analyticsDelegateTrending: (names) => `দ্রুত বিক্রি হওয়া জিনিস (শুধু নাম): ${names}।`,
    analyticsDelegateSlow: (items) => `ধীর / কম স্টক জিনিস (শুধু নাম): ${items}।`,
    analyticsDelegateEmpty: 'ডেলিগেট রিপোর্টে এখনো কোনো আইটেম নেই।',
    analyticsWeeklyHeader: (total) => `গত 4 সপ্তাহের মোট বিক্রি **₹${Math.round(total).toLocaleString('en-IN')}**:`,
    analyticsPaymentSplit: (upi, upiPct, cash, cashPct, udhaar, udhaarPct, total) =>
      `পেমেন্ট ভাগ (মোট **₹${Math.round(total).toLocaleString('en-IN')}**): UPI **₹${Math.round(upi).toLocaleString('en-IN')}** (${upiPct}%), নগদ **₹${Math.round(cash).toLocaleString('en-IN')}** (${cashPct}%), বাকি **₹${Math.round(udhaar).toLocaleString('en-IN')}** (${udhaarPct}%)।`,
    analyticsTopMoversHeader: 'সেরা 5 দ্রুত বিক্রি হওয়া জিনিস:',
    analyticsSlowHeader: 'ধীর বিক্রি / কম স্টক সতর্কতা:',
    analyticsBranchHeader: (totalVal) => `মোট শাখা স্টক মূল্য **₹${Math.round(totalVal).toLocaleString('en-IN')}**:`,
    analyticsTimeSaved: (today, total, speedup, tasks) =>
      `সময় সাশ্রয়: আজ **${today}**, মোট **${total}** (${speedup}x দ্রুত · ${tasks} কাজ)।`,
    analyticsAllDigest: (stockVal, fourWeek, topItem, alerts, saved, tasks) =>
      `ব্যবসার অ্যানালিটিক্স: মোট স্টক মূল্য **₹${Math.round(stockVal).toLocaleString('en-IN')}**, 4-সপ্তাহ বিক্রি **₹${Math.round(fourWeek).toLocaleString('en-IN')}**${topItem ? `, সেরা আইটেম **${topItem}**` : ''}, ${alerts} সতর্কতা, সময় বেঁচেছে **${saved}** (${tasks} কাজ)।`,
    tagCritical: 'অতি কম স্টক',
    tagZeroSales: 'শূন্য বিক্রি',
    tagLowStock: 'কম স্টক',
  },
  ta: {
    salesSingle: (label, total, cash, upi) =>
      `${label} மொத்த விற்பனை ₹${Math.round(total).toLocaleString('en-IN')} (ரொக்கம் ₹${Math.round(cash).toLocaleString('en-IN')}, UPI ₹${Math.round(upi).toLocaleString('en-IN')}).`,
    cashflowLine: (rec, pay, top) =>
      `வரவேண்டிய கடன் ₹${Math.round(rec).toLocaleString('en-IN')}${top ? ` (${top.name}: ₹${Math.round(top.amt).toLocaleString('en-IN')})` : ''}, 48h செலுத்த வேண்டியது ₹${Math.round(pay).toLocaleString('en-IN')}.`,
    stockAllLowEmpty: 'குறைந்த ஸ்டாக் பொருட்கள் எதுவும் இல்லை.',
    stockLowPrefix: 'குறைந்த ஸ்டாக்:',
    stockOverviewPrefix: 'ஸ்டாக் விவரம்:',
    stockAllBranchesLine: (branchSummary, itemSummary, more) =>
      `அனைத்து கிளைகளிலும் தற்போதைய சரக்கு (${branchSummary}): ${itemSummary}${more}.`,
    unitLabel: 'யூனிட்',
    itemNotFound: (q) => `${q} பட்டியலில் இல்லை.`,
    disambiguate: (q, names) => `${q} க்கு ஒன்றைத் தேர்ந்தெடுக்கவும்: ${names}.`,
    analyticsNoSales: 'கடந்த 4 வாரங்களில் விற்பனை பதிவு இல்லை.',
    analyticsNoSlowAlerts: 'மெதுவான விற்பனை அல்லது குறைந்த ஸ்டாக் எச்சரிக்கைகள் இல்லை.',
    analyticsNoBranchData: 'கிளை வாரியான சரக்கு மதிப்பு இல்லை.',
    analyticsNoTimeSaved: 'நேர சேமிப்பு பதிவுகள் இன்னும் இல்லை.',
    analyticsDelegateTrending: (names) => `வேகமாக விற்கும் பொருட்கள் (பெயர்கள் மட்டும்): ${names}.`,
    analyticsDelegateSlow: (items) => `குறைந்த / மெதுவான ஸ்டாக் (பெயர்கள் மட்டும்): ${items}.`,
    analyticsDelegateEmpty: 'டெலிகேட் அறிக்கையில் தற்போது பொருட்கள் எதுவும் இல்லை.',
    analyticsWeeklyHeader: (total) => `கடந்த 4 வார மொத்த விற்பனை **₹${Math.round(total).toLocaleString('en-IN')}**:`,
    analyticsPaymentSplit: (upi, upiPct, cash, cashPct, udhaar, udhaarPct, total) =>
      `பணப்பிரிவு (மொத்தம் **₹${Math.round(total).toLocaleString('en-IN')}**): UPI **₹${Math.round(upi).toLocaleString('en-IN')}** (${upiPct}%), ரொக்கம் **₹${Math.round(cash).toLocaleString('en-IN')}** (${cashPct}%), கடன் **₹${Math.round(udhaar).toLocaleString('en-IN')}** (${udhaarPct}%).`,
    analyticsTopMoversHeader: 'டாப் 5 வேகமாக விற்கும் பொருட்கள்:',
    analyticsSlowHeader: 'மெதுவான விற்பனை / குறைந்த ஸ்டாக் எச்சரிக்கை:',
    analyticsBranchHeader: (totalVal) => `மொத்த கிளை சரக்கு மதிப்பு **₹${Math.round(totalVal).toLocaleString('en-IN')}**:`,
    analyticsTimeSaved: (today, total, speedup, tasks) =>
      `சேமித்த நேரம்: இன்று **${today}**, மொத்தம் **${total}** (${speedup}x வேகம் · ${tasks} பணிகள்).`,
    analyticsAllDigest: (stockVal, fourWeek, topItem, alerts, saved, tasks) =>
      `வணிக பகுப்பாய்வு: மொத்த சரக்கு மதிப்பு **₹${Math.round(stockVal).toLocaleString('en-IN')}**, 4-வார விற்பனை **₹${Math.round(fourWeek).toLocaleString('en-IN')}**${topItem ? `, டாப் பொருள் **${topItem}**` : ''}, ${alerts} எச்சரிக்கைகள், சேமித்த நேரம் **${saved}** (${tasks} பணிகள்).`,
    tagCritical: 'மிகக் குறைவு',
    tagZeroSales: 'விற்பனை இல்லை',
    tagLowStock: 'குறைந்த ஸ்டாக்',
  },
  en: {
    salesSingle: (label, total, cash, upi) =>
      `${label}: ₹${Math.round(total).toLocaleString('en-IN')} (Cash ₹${Math.round(cash).toLocaleString('en-IN')}, UPI ₹${Math.round(upi).toLocaleString('en-IN')}).`,
    cashflowLine: (rec, pay, top) =>
      `Overdue udhaar ₹${Math.round(rec).toLocaleString('en-IN')}${top ? ` (top: ${top.name} ₹${Math.round(top.amt).toLocaleString('en-IN')})` : ''}, 48h payables ₹${Math.round(pay).toLocaleString('en-IN')}.`,
    stockAllLowEmpty: 'No low-stock alerts right now across branches.',
    stockLowPrefix: 'Low stock:',
    stockOverviewPrefix: 'Stock summary:',
    stockAllBranchesLine: (branchSummary, itemSummary, more) =>
      `Current stock across all branches (${branchSummary}): ${itemSummary}${more}.`,
    unitLabel: 'units',
    itemNotFound: (q) => `Could not find ${q} in catalog.`,
    disambiguate: (q, names) => `Multiple matches for ${q}: ${names}.`,
    analyticsNoSales: 'No sales recorded across the last 4 weeks yet.',
    analyticsNoSlowAlerts: 'No slow-moving or low-stock alerts right now.',
    analyticsNoBranchData: 'No branch inventory valuation data available.',
    analyticsNoTimeSaved: 'No timed workflows recorded yet — run a voice or counter command to track Time Saved.',
    analyticsDelegateTrending: (names) => `Trending items (names only): ${names}.`,
    analyticsDelegateSlow: (items) => `Slow / low-stock items (names only): ${items}.`,
    analyticsDelegateEmpty: 'No trending or slow-stock item names available in delegate view.',
    analyticsWeeklyHeader: (total) => `Last 4 weeks sales trend (Total **₹${Math.round(total).toLocaleString('en-IN')}**):`,
    analyticsPaymentSplit: (upi, upiPct, cash, cashPct, udhaar, udhaarPct, total) =>
      `Payment mode split (Total **₹${Math.round(total).toLocaleString('en-IN')}**): UPI **₹${Math.round(upi).toLocaleString('en-IN')}** (${upiPct}%), Cash **₹${Math.round(cash).toLocaleString('en-IN')}** (${cashPct}%), Udhaar **₹${Math.round(udhaar).toLocaleString('en-IN')}** (${udhaarPct}%).`,
    analyticsTopMoversHeader: 'Top 5 Fast-Moving Items:',
    analyticsSlowHeader: 'Slow / Dead & Low Stock Alerts:',
    analyticsBranchHeader: (totalVal) => `Total branch inventory value **₹${Math.round(totalVal).toLocaleString('en-IN')}**:`,
    analyticsTimeSaved: (today, total, speedup, tasks) =>
      `Time Saved ROI: Today **${today}**, Total **${total}** (${speedup}x faster · ${tasks} tasks timed).`,
    analyticsAllDigest: (stockVal, fourWeek, topItem, alerts, saved, tasks) =>
      `Store Analytics: Total inventory value **₹${Math.round(stockVal).toLocaleString('en-IN')}**, 4-week sales **₹${Math.round(fourWeek).toLocaleString('en-IN')}**${topItem ? `, top mover **${topItem}**` : ''}, ${alerts} slow/low alerts, Time Saved **${saved}** (${tasks} tasks).`,
    tagCritical: 'Critical stock',
    tagZeroSales: 'Zero sales',
    tagLowStock: 'Low stock',
  },
};

function fmtSecHuman(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r === 0 ? `${m}m` : `${m}m ${r}s`;
}

function formatAnalyticsToolReply(
  res: AnalyticsReportToolResultDTO,
  sp: (typeof SHORT_PHRASES)[AppLang]
): string {
  const report = res.report;
  const tagForReason = (r: 'zero_sales' | 'low_stock' | 'critical_stock') =>
    r === 'critical_stock' ? sp.tagCritical : r === 'zero_sales' ? sp.tagZeroSales : sp.tagLowStock;

  if (res.isDelegateRedacted || report.isDelegateRedacted) {
    const parts: string[] = [];
    const wantTop = res.section === 'top_fast_moving' || res.section === 'all';
    const wantSlow = res.section === 'slow_dead_stock' || res.section === 'all';
    if (wantTop && report.topFastMoving.length > 0) {
      parts.push(sp.analyticsDelegateTrending(report.topFastMoving.map((t) => t.canonicalName).join(', ')));
    }
    if (wantSlow && report.slowOrDeadStock.length > 0) {
      parts.push(
        sp.analyticsDelegateSlow(
          report.slowOrDeadStock.map((s) => `${s.canonicalName} (${tagForReason(s.reason)})`).join(', ')
        )
      );
    }
    if (parts.length === 0) {
      return sp.analyticsDelegateEmpty;
    }
    return parts.join(' ');
  }

  switch (res.section) {
    case 'weekly_trend': {
      const total = report.paymentModeSplit.totalInr || report.weeklyTrend.reduce((s, w) => s + w.totalSalesInr, 0);
      if (total <= 0) return sp.analyticsNoSales;
      const lines = report.weeklyTrend.map(
        (w) => `- **${w.weekLabel}**: ₹${Math.round(w.totalSalesInr).toLocaleString('en-IN')}`
      );
      return [sp.analyticsWeeklyHeader(total), ...lines].join('\n');
    }
    case 'payment_split': {
      const p = report.paymentModeSplit;
      if (p.totalInr <= 0) return sp.analyticsNoSales;
      const upiPct = Math.round((p.upiInr / p.totalInr) * 100);
      const cashPct = Math.round((p.cashInr / p.totalInr) * 100);
      const udhaarPct = Math.max(0, 100 - upiPct - cashPct);
      return sp.analyticsPaymentSplit(
        p.upiInr,
        upiPct,
        p.cashInr,
        cashPct,
        p.creditInr,
        udhaarPct,
        p.totalInr
      );
    }
    case 'top_fast_moving': {
      if (report.topFastMoving.length === 0) return sp.analyticsNoSales;
      const lines = report.topFastMoving.map(
        (t, idx) =>
          `- **${idx + 1}. ${t.canonicalName}**: ${t.unitsSold ?? 0} ${t.unitLabel} (₹${Math.round(t.revenueInr ?? 0).toLocaleString('en-IN')})`
      );
      return [sp.analyticsTopMoversHeader, ...lines].join('\n');
    }
    case 'slow_dead_stock': {
      if (report.slowOrDeadStock.length === 0) return sp.analyticsNoSlowAlerts;
      const lines = report.slowOrDeadStock.map(
        (s) =>
          `- **${s.canonicalName}**: ${s.totalBaseQty ?? 0} ${s.baseUnit} (${tagForReason(s.reason)})`
      );
      return [sp.analyticsSlowHeader, ...lines].join('\n');
    }
    case 'branch_valuation': {
      const branches = report.branchInventoryValues;
      if (branches.length === 0) return sp.analyticsNoBranchData;
      const totalVal = branches.reduce((s, b) => s + b.totalValueInr, 0);
      const lines = branches.map(
        (b) =>
          `- **${b.locationName}**: ₹${Math.round(b.totalValueInr).toLocaleString('en-IN')} (${b.totalUnits.toLocaleString('en-IN')} ${sp.unitLabel} · ${b.skuCount})`
      );
      return [sp.analyticsBranchHeader(totalVal), ...lines].join('\n');
    }
    case 'time_saved': {
      const ts = res.timeSaved;
      if (!ts || ts.tasksTimed === 0) return sp.analyticsNoTimeSaved;
      return sp.analyticsTimeSaved(
        fmtSecHuman(ts.todaySavedSec),
        fmtSecHuman(ts.totalSavedSec),
        ts.avgSpeedupX,
        ts.tasksTimed
      );
    }
    case 'all':
    default: {
      const totalStockValue = report.branchInventoryValues.reduce((s, b) => s + b.totalValueInr, 0);
      const fourWeekSales = report.paymentModeSplit.totalInr;
      const topItem = report.topFastMoving[0]?.canonicalName || null;
      const alertsCount = report.slowOrDeadStock.length;
      const ts = res.timeSaved;
      const savedStr = ts ? fmtSecHuman(ts.totalSavedSec) : '0s';
      const tasks = ts ? ts.tasksTimed : 0;
      const summaryLine = sp.analyticsAllDigest(
        totalStockValue,
        fourWeekSales,
        topItem,
        alertsCount,
        savedStr,
        tasks
      );
      const branchBullets = report.branchInventoryValues.map(
        (b) => `- **${b.locationName}**: ₹${Math.round(b.totalValueInr).toLocaleString('en-IN')}`
      );
      return [summaryLine, ...branchBullets].join('\n');
    }
  }
}

export function formatFastQueryResponse(
  stepResults: Array<{ name: string; args: Record<string, unknown>; out: Record<string, unknown> }>,
  lang: AppLang,
  rangeUnit: RollupPeriodType = 'weekly'
): FastFormattedResult {
  const activeLang = normalizeAppLang(lang);
  const sp = SHORT_PHRASES[activeLang];
  const lines: string[] = [];
  let analyticsKind: 'sales' | 'cashflow' | 'stock' | 'analytics' | null = null;
  let analyticsSnapshot: AnalyticsReportDTO | undefined;
  let timeSavedSnapshot: TimeSavedSnapshotDTO | null | undefined;
  let periodBuckets: SalesPeriodBucketDTO[] | undefined;
  let collapsedSummaryText: string | undefined;

  for (const item of stepResults) {
    const out = item.out;
    if (out.ok === false && out.error && typeof out.error === 'object') {
      const errObj = out.error as { voiceHintHinglish?: string; message?: string };
      const q = String(item.args?.skuQuery || '');
      const rm = getRuntimeMessages(activeLang);
      lines.push(errObj.voiceHintHinglish || (q ? sp.itemNotFound(q) : errObj.message || rm.lookupFailed));
      continue;
    }

    const payload = (out.result && typeof out.result === 'object' ? out.result : out) as Record<
      string,
      unknown
    >;

    if (item.name === 'get_analytics_report') {
      const res = payload as unknown as AnalyticsReportToolResultDTO;
      analyticsKind = 'analytics';
      analyticsSnapshot = res.report;
      timeSavedSnapshot = res.timeSaved ?? null;
      lines.push(formatAnalyticsToolReply(res, sp));
      continue;
    }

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
      if (typeof payload.customSearchReply === 'string' && payload.customSearchReply) {
        lines.push(payload.customSearchReply);
      } else if (payload.requiresDisambiguation && Array.isArray(payload.candidates)) {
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
            locations?: Array<{ locationName: string; baseQty: number }>;
          }>)
        : [];
      const onlyLow = Boolean(item.args?.onlyLowStock);
      const filteredBranch = item.args?.locationQuery ? String(item.args.locationQuery) : '';
      if (items.length === 0) {
        lines.push(sp.stockAllLowEmpty);
      } else {
        const branchTotals = new Map<string, number>();
        if (!onlyLow && !filteredBranch) {
          for (const it of items) {
            for (const loc of it.locations || []) {
              branchTotals.set(
                loc.locationName,
                (branchTotals.get(loc.locationName) ?? 0) + Number(loc.baseQty ?? 0)
              );
            }
          }
        }
        const summaryItems = items
          .slice(0, 4)
          .map((it) => `${it.canonicalName} ${it.totalBaseQty} ${it.baseUnit}`)
          .join(', ');
        const more = items.length > 4 ? ` (+${items.length - 4})` : '';
        if (branchTotals.size > 1) {
          const branchSummary = Array.from(branchTotals.entries())
            .map(([name, qty]) => `${name} ${qty} ${sp.unitLabel}`)
            .join(', ');
          lines.push(sp.stockAllBranchesLine(branchSummary, summaryItems, more));
        } else {
          lines.push(`${onlyLow ? sp.stockLowPrefix : sp.stockOverviewPrefix} ${summaryItems}${more}.`);
        }
      }
    }
  }

  return {
    reply: lines.join(' '),
    analyticsKind,
    analyticsSnapshot,
    timeSavedSnapshot,
    periodBuckets,
    collapsedSummaryText,
  };
}
