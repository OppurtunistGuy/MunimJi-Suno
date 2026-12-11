import type { AppLang } from './toolsContract';

export const DEFAULT_WAKE_WORD = 'Ok Munim Ji';

export const HUMAN_VOICE_NAMES = ['Kore', 'Zephyr', 'Puck'] as const;
export type HumanVoiceName = (typeof HUMAN_VOICE_NAMES)[number];
export const DEFAULT_HUMAN_VOICE: HumanVoiceName = 'Kore';

export const HUMAN_VOICE_META: Record<
  HumanVoiceName,
  { label: string; description: string }
> = {
  Kore: {
    label: 'Kore — Warm Counter Voice',
    description: 'Clear, expressive human voice for quick store counters',
  },
  Zephyr: {
    label: 'Zephyr — Calm Evening Tone',
    description: 'Steady, friendly conversational voice for cashflow briefings',
  },
  Puck: {
    label: 'Puck — Crisp Brisk Tone',
    description: 'Energetic, fast-paced voice for busy peak hours',
  },
};

export const DEFAULT_STOP_KEYWORDS: readonly string[] = [
  'Stop',
  'Cancel',
  'Quiet',
  'Ruko',
  'Bas',
  'Band karo',
  'रुको',
  'बस करो',
  'बंद करो',
  'थांब',
  'पुरे',
  'રોકો',
  'બંધ કરો',
  'நிறுத்து',
  'போதும்',
  'ఆపు',
  'చాలు',
  'ನಿಲ್ಲಿಸು',
  'ಸಾಕು',
  'থামো',
  'বন্ধ করো',
  'ਰੁਕੋ',
  'ਬੱਸ',
];

const BUILTIN_WAKE_ALIASES: readonly string[] = [
  'ok munim ji',
  'okay munim ji',
  'ok munimji',
  'okay munimji',
  'ok munim',
  'okay munim',
  'hey munim ji',
  'hey munimji',
  'ओके मुनीम जी',
  'ओके मुनीमजी',
  'ओके मुनीम',
  'मुनीम जी',
  'मुनीमजी',
  'अरे मुनीम जी',
  'ઓકે મુનીમ જી',
  'મુનીમ જી',
  'ஓகே முன்ஷி ஜி',
  'ஓகே முனீம் ஜி',
  'முனீம் ஜி',
  'ఓకే మునీమ్ జీ',
  'మునీమ్ జీ',
  'ಓಕೆ ಮುನೀಮ್ ಜಿ',
  'ಮುನೀಮ್ ಜಿ',
  'ওকে মুনীম জি',
  'মুনীম জি',
];

const BUILTIN_STOP_STANDALONE_WORDS: readonly string[] = [
  'stop',
  'cancel',
  'quiet',
  'halt',
  'silence',
  'pause',
  'ruko',
  'rukja',
  'bas',
  'thamb',
  'thamba',
  'thambo',
  'pure',
  'roko',
  'thobho',
  'nirthu',
  'niruthu',
  'podhum',
  'aapu',
  'apandi',
  'chalu',
  'nillisu',
  'saaku',
  'thamo',
  'thamun',
  'thak',
  'रुको',
  'रुक',
  'बस',
  'थांब',
  'थांबा',
  'पुरे',
  'રોકો',
  'થોભો',
  'બસ',
  'நிறுத்து',
  'நிறுத்துங்க',
  'போதும்',
  'ఆపు',
  'ఆపండి',
  'చాలు',
  'ನಿಲ್ಲಿಸು',
  'ನಿಲ್ಲಿಸಿ',
  'ಸಾಕು',
  'থামো',
  'থামুন',
  'ਰੁਕੋ',
  'ਬੱਸ',
];

const BUILTIN_STOP_PHRASES: readonly string[] = [
  'stop listening',
  'stop speaking',
  'be quiet',
  'ruk jao',
  'bas karo',
  'bas kar',
  'band karo',
  'band kar',
  'bolna band karo',
  'chup ho jao',
  'रुक जाओ',
  'बस करो',
  'बस कर',
  'बंद करो',
  'बंद कर',
  'बोलना बंद करो',
  'बंद करा',
  'थांबा जरा',
  'બંધ કરો',
  'બોલવાનું બંધ કરો',
  'பேச்சை நிறுத்து',
  'ఆపు చేయండి',
  'బంద్ చెయ్',
  'ಬಂದ್ ಮಾಡು',
  'ಮಾತು ನಿಲ್ಲಿಸು',
  'বন্ধ করো',
  'কথা বন্ধ করো',
  'ਬੰਦ ਕਰੋ',
];

export interface AbuseCheckResult {
  blocked: boolean;
  matchedCategory: string | null;
  maskedSnippet: string;
  warningMessage: string;
}

const ENGLISH_ABUSE_WORDS: readonly string[] = [
  'fuck',
  'fucker',
  'fucking',
  'fucked',
  'motherfucker',
  'mofo',
  'bitch',
  'bitches',
  'bastard',
  'asshole',
  'cunt',
  'dickhead',
  'whore',
  'slut',
  'cocksucker',
  'bullshit',
  'dumbass',
  'jackass',
  'shithead',
  'son of a bitch',
];

const HINGLISH_ABUSE_WORDS: readonly string[] = [
  'chutiya',
  'chutiye',
  'chootiya',
  'chutiyapa',
  'madarchod',
  'madarchoot',
  'maderchod',
  'behenchod',
  'bhenchod',
  'behanchod',
  'bhosdike',
  'bhosadike',
  'bhosdi',
  'bhosda',
  'bsdk',
  'gandu',
  'gaandu',
  'harami',
  'haramkhor',
  'haramzada',
  'kamina',
  'kamine',
  'kamini',
  'kutti',
  'kutiya',
  'kutte',
  'randi',
  'raand',
  'bhadwa',
  'bhadwe',
  'lauda',
  'lavda',
  'laude',
  'lavde',
  'lodu',
  'chinal',
  'tatti',
  'saale kutte',
  'teri maa ki',
  'teri ma ki',
  'teri behen ki',
  'maa ki chut',
  'ma ki chut',
  'chut',
  'lund',
  'mc bc',
];

const INDIC_ABUSE_PATTERNS: ReadonlyArray<{ category: string; terms: readonly string[] }> = [
  {
    category: 'abusive_profanity_indic',
    terms: [
      'मादरचोद',
      'बहनचोद',
      'भोसडीके',
      'भोसड़ीके',
      'भोसडी',
      'चूतिया',
      'चूतिये',
      'चूत',
      'गांडू',
      'हरामी',
      'हरामखोर',
      'कमीना',
      'कमीने',
      'रंडी',
      'भड़वा',
      'लौड़ा',
      'लौड़े',
      'लंड',
      'माँ की चूत',
      'तेरी माँ की',
      // Marathi
      'झवाड्या',
      'आयघाल्या',
      'भोसडीच्या',
      'रांडच्या',
      'मादरजात',
      // Gujarati
      'લોડા',
      'લોડો',
      'ભોસડીના',
      'ચૂતિયા',
      'માદરચોદ',
      'ગાંડુ',
      'હરામી',
      'ભડવા',
      'રાંડી',
      // Tamil
      'தேவடியா',
      'ஓத்தா',
      'புண்டை',
      'சுன்னி',
      // Telugu
      'లంచకొడకా',
      'లంజకొడకా',
      'లంజ',
      'దెంగు',
      'పూకు',
      'మాదర్చోద్',
      // Kannada
      'ಬೋಳಿಮಗನೆ',
      'ಬೋಳಿಮಗ',
      'ಸೂಳೆಮಗ',
      'ಸೂಳೆ',
      'ಬೋಸಡಿ',
      'ತುಲ್ಲು',
      // Bengali
      'খানকি',
      'চোদা',
      'মাদারচোদ',
      'বোকাচোদা',
      'হারামি',
      // Punjabi
      'ਭੈਣਚੋਦ',
      'ਮਾਦਰਚੋਦ',
      'ਗਾਂਡੂ',
    ],
  },
];

export const POLITE_ABUSE_WARNINGS: Record<AppLang, string> = {
  hi: 'कृपया मर्यादित भाषा का उपयोग करें। मैं आपकी दुकान के स्टॉक, बिक्री और उधार के काम में मदद करने के लिए यहाँ हूँ।',
  mr: 'कृपया सभ्य भाषेचा वापर करा. मी तुमच्या दुकानाचा स्टॉक, विक्री आणि उधारी सांभाळण्यासाठी मदत करण्यास तयार आहे.',
  gu: 'કૃપા કરીને મર્યાદિત ભાષાનો ઉપયોગ કરો. હું તમારી દુકાનનો સ્ટોક, વેચાણ અને ઉધાર સંભાળવામાં મદદ કરવા માટે અહીં છું.',
  te: 'దయచేసి మర్యాదపూర్వకమైన భాషను ఉపయోగించండి. మీ దుకాణం స్టాక్, అమ్మకాలు మరియు ఖాతా పనుల్లో సహాయం చేయడానికి నేను సిద్ధంగా ఉన్నాను.',
  kn: 'ದಯವಿಟ್ಟು ಗೌರವಯುತ ಭಾಷೆಯನ್ನು ಬಳಸಿ. ನಿಮ್ಮ ಅಂಗಡಿಯ ಸ್ಟಾಕ್, ಮಾರಾಟ ಮತ್ತು ಉದ್ರಿ ಲೆಕ್ಕ ನೋಡಲು ನಾನು ಸಹಾಯ ಮಾಡಲು ಸಿದ್ಧನಿದ್ದೇನೆ.',
  bn: 'দয়া করে ভদ্র ও শালীন ভাষা ব্যবহার করুন। আমি আপনার দোকানের স্টক, বিক্রি এবং বাকি হিসাব সামলাতে সাহায্য করতে প্রস্তুত।',
  ta: 'தயவுசெய்து மரியாதையான மொழியைப் பயன்படுத்துங்கள். உங்கள் கடையின் சரக்கு, விற்பனை மற்றும் கடன் கணக்குகளில் உதவ நான் தயாராக உள்ளேன்.',
  en: 'Please keep the conversation respectful. I am here to help you manage your store stock, sales, and credit ledger.',
};

function normalizeForModerationAscii(text: string): string {
  const lowered = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[@4]/g, 'a')
    .replace(/[0]/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/[3]/g, 'e')
    .replace(/[$5]/g, 's')
    .replace(/[7]/g, 't')
    .replace(/[\u200B-\u200D\uFEFF]/g, '');
  // Collapse excessive repeated characters (e.g. "fuuuuck" -> "fuuck")
  return lowered.replace(/(.)\1{2,}/g, '$1$1');
}

function maskMatchedPhrase(phrase: string): string {
  const clean = phrase.trim();
  if (clean.length <= 2) return '***';
  return `${clean[0]}${'*'.repeat(Math.min(Math.max(clean.length - 2, 2), 6))}${clean[clean.length - 1]}`;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function detectAbusiveLanguage(
  rawText: string,
  lang: AppLang = 'hi'
): AbuseCheckResult {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return {
      blocked: false,
      matchedCategory: null,
      maskedSnippet: '',
      warningMessage: '',
    };
  }

  const normalizedIndic = trimmed
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, '');

  for (const group of INDIC_ABUSE_PATTERNS) {
    for (const term of group.terms) {
      if (normalizedIndic.includes(term)) {
        return {
          blocked: true,
          matchedCategory: group.category,
          maskedSnippet: maskMatchedPhrase(term),
          warningMessage: POLITE_ABUSE_WARNINGS[lang] || POLITE_ABUSE_WARNINGS.en,
        };
      }
    }
  }

  const normalizedAscii = normalizeForModerationAscii(trimmed);
  const compactAscii = normalizedAscii.replace(/[._\-*]+/g, '');

  for (const term of ENGLISH_ABUSE_WORDS) {
    const pattern = new RegExp(`\\b${escapeRegExp(term)}\\b`, 'i');
    if (pattern.test(normalizedAscii) || pattern.test(compactAscii)) {
      return {
        blocked: true,
        matchedCategory: 'abusive_profanity_en',
        maskedSnippet: maskMatchedPhrase(term),
        warningMessage: POLITE_ABUSE_WARNINGS[lang] || POLITE_ABUSE_WARNINGS.en,
      };
    }
  }

  for (const term of HINGLISH_ABUSE_WORDS) {
    const pattern = new RegExp(`\\b${escapeRegExp(term)}\\b`, 'i');
    if (pattern.test(normalizedAscii) || pattern.test(compactAscii)) {
      return {
        blocked: true,
        matchedCategory: 'abusive_profanity_hinglish',
        maskedSnippet: maskMatchedPhrase(term),
        warningMessage: POLITE_ABUSE_WARNINGS[lang] || POLITE_ABUSE_WARNINGS.en,
      };
    }
  }

  // Standalone "bc" / "mc" abuse tokens when not attached to units/codes
  if (/(?:^|\s)(?:mc|bc)(?:\s|$|[!?.])/i.test(normalizedAscii)) {
    const match = normalizedAscii.match(/(?:^|\s)(mc|bc)(?:\s|$|[!?.])/i);
    return {
      blocked: true,
      matchedCategory: 'abusive_slang_abbr',
      maskedSnippet: match ? `${match[1][0]}*` : '**',
      warningMessage: POLITE_ABUSE_WARNINGS[lang] || POLITE_ABUSE_WARNINGS.en,
    };
  }

  return {
    blocked: false,
    matchedCategory: null,
    maskedSnippet: '',
    warningMessage: '',
  };
}

export interface WakeStopMatch {
  type: 'wake' | 'stop' | 'none';
  matchedPhrase: string | null;
  trailingCommand: string;
}

function normalizePhraseText(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[.,!?;:"'()।|/\\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTrailingPreservingCase(rawText: string, candidate: string): string | null {
  const tokens = candidate.split(' ').filter(Boolean);
  if (tokens.length === 0) return null;
  const pattern = new RegExp(
    `(?:^|[\\s.,!?;:"'()।|/\\\\-]+)(${tokens.map(escapeRegExp).join('[\\s.,!?;:"\'()।|/\\\\-]+')})(?=$|[\\s.,!?;:"'()।|/\\\\-]+)`,
    'iu'
  );
  const nfkc = rawText.normalize('NFKC');
  const m = pattern.exec(nfkc);
  if (!m || m.index === undefined) return null;
  const matchEnd = m.index + m[0].length;
  return nfkc
    .slice(matchEnd)
    .replace(/^[\s.,!?;:"'()।|/\\-]+/, '')
    .trim();
}

export function matchWakeOrStopPhrase(
  rawText: string,
  customWakeWord?: string | null,
  customStopKeywords?: readonly string[] | null
): WakeStopMatch {
  const normalized = normalizePhraseText(rawText);
  if (!normalized) {
    return { type: 'none', matchedPhrase: null, trailingCommand: '' };
  }

  // 1. Check stop keywords FIRST so saying stop always wins over wake or commands
  const customStops = Array.isArray(customStopKeywords)
    ? customStopKeywords.map((s) => normalizePhraseText(s)).filter((s) => s.length >= 2)
    : [];

  const allStopPhrases = Array.from(new Set([...customStops, ...BUILTIN_STOP_PHRASES]));
  for (const phrase of allStopPhrases) {
    if (
      normalized === phrase ||
      normalized.startsWith(`${phrase} `) ||
      normalized.endsWith(` ${phrase}`) ||
      normalized.includes(` ${phrase} `)
    ) {
      return { type: 'stop', matchedPhrase: phrase, trailingCommand: '' };
    }
  }

  // Single-word stop tokens require exact standalone utterance (1-3 words max),
  // preventing kirana product false positives like "Basmati rice 5 kg" or "Stop & shop".
  const words = normalized.split(' ').filter(Boolean);
  if (words.length <= 3) {
    for (const token of BUILTIN_STOP_STANDALONE_WORDS) {
      if (words.includes(token)) {
        // Guard "bas" when followed by product noun unless it's "bas karo" / "bas munim ji" / "bas"
        if (token === 'bas' && words.length > 1) {
          const other = words.filter((w) => w !== 'bas');
          const allowedPair = other.every((w) =>
            ['karo', 'kar', 'ji', 'munim', 'munimji', 'ok', 'please'].includes(w)
          );
          if (!allowedPair) continue;
        }
        return { type: 'stop', matchedPhrase: token, trailingCommand: '' };
      }
    }
  }

  // 2. Check wake phrase (owner's configured phrase + built-in Ok Munim Ji variants)
  const trimmedWake = normalizePhraseText(customWakeWord || DEFAULT_WAKE_WORD);
  const wakeCandidates: string[] = [];
  if (trimmedWake) {
    wakeCandidates.push(trimmedWake);
    // Also add compact version without spaces ("ok munim ji" -> "ok munimji")
    const compactWake = trimmedWake.replace(/\s+/g, '');
    if (compactWake.length >= 4 && compactWake !== trimmedWake) {
      wakeCandidates.push(compactWake);
    }
  }
  for (const alias of BUILTIN_WAKE_ALIASES) {
    if (!wakeCandidates.includes(alias)) wakeCandidates.push(alias);
  }
  // Sort longest first so "ok munim ji" matches before "munim ji"
  wakeCandidates.sort((a, b) => b.length - a.length);

  for (const candidate of wakeCandidates) {
    if (!candidate) continue;
    const idx = normalized.indexOf(candidate);
    if (idx !== -1) {
      const beforeOk = idx === 0 || normalized[idx - 1] === ' ';
      const afterPos = idx + candidate.length;
      const afterOk = afterPos === normalized.length || normalized[afterPos] === ' ';
      if (beforeOk && afterOk) {
        const trailingPreserved = extractTrailingPreservingCase(rawText, candidate);
        const trailingRaw =
          trailingPreserved !== null ? trailingPreserved : normalized.slice(afterPos).trim();
        return {
          type: 'wake',
          matchedPhrase: candidate,
          trailingCommand: trailingRaw,
        };
      }
    }
  }

  return { type: 'none', matchedPhrase: null, trailingCommand: '' };
}

/**
 * Cleanly joins streaming Gemini transcription fragments without squashing
 * adjacent words or breaking Indic combining marks (matras/virama).
 */
export function mergeTranscriptChunk(prev: string, incoming: string): string {
  const chunk = incoming || '';
  if (!chunk) return prev;
  if (!prev) return chunk.replace(/^\s+/, '');

  const prevLast = prev[prev.length - 1];
  const chunkFirst = chunk[0];

  const prevEndsSpace = /\s/.test(prevLast);
  const chunkStartsSpace = /\s/.test(chunkFirst);
  if (prevEndsSpace || chunkStartsSpace) {
    return `${prev}${chunk}`.replace(/[ \t]{2,}/g, ' ');
  }

  // Never insert spaces before punctuation or Indic vowel signs/virama/anusvara
  const isTrailingPunctOrMark = /^[,.;:!?।%)\]}\u0900-\u0903\u093A-\u094F\u0951-\u0957\u0962-\u0963\u0981-\u0983\u09BC\u09BE-\u09CD\u09D7\u0A81-\u0A83\u0ABC\u0ABE-\u0ACD\u0B82-\u0B83\u0BBE-\u0BCD\u0BD7\u0C00-\u0C04\u0C3E-\u0C56\u0C81-\u0C83\u0CBC\u0CBE-\u0CCD\u0CD5-\u0CD6]/.test(
    chunkFirst
  );
  if (isTrailingPunctOrMark) {
    return `${prev}${chunk}`;
  }

  // If previous character ended with sentence punctuation, insert space cleanly
  if (/[.,!?;:।]/.test(prevLast)) {
    return `${prev} ${chunk}`;
  }

  // If previous character ended with an Indic virama (halant) or hyphen/slash/currency, keep contiguous
  if (/[\u094D\u09CD\u0ACD\u0BCD\u0C4D\u0CCD₹(\[{/\-]/.test(prevLast)) {
    return `${prev}${chunk}`;
  }

  // Script boundary (e.g. Hindi -> English/Digit or Digit -> Hindi/English) or WordBoundary (Godown + Stock)
  const isAsciiWord = (ch: string) => /[a-zA-Z0-9]/.test(ch);
  const isIndicChar = (ch: string) => /[\u0900-\u0D7F]/.test(ch);
  if (
    (isIndicChar(prevLast) && isAsciiWord(chunkFirst)) ||
    (isAsciiWord(prevLast) && isIndicChar(chunkFirst)) ||
    (/[a-z0-9]/.test(prevLast) && /[A-Z]/.test(chunkFirst))
  ) {
    return `${prev} ${chunk}`;
  }

  return `${prev}${chunk}`;
}

export type InlineSpan =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'rupee'; value: string }
  | { type: 'code'; value: string };

export type MessageBlock =
  | { type: 'heading'; spans: InlineSpan[] }
  | { type: 'paragraph'; spans: InlineSpan[] }
  | { type: 'bullet-list'; items: InlineSpan[][] }
  | { type: 'ordered-list'; items: InlineSpan[][] };

export function parseInlineSpans(line: string): InlineSpan[] {
  const spans: InlineSpan[] = [];
  // Match **bold**, `code`, or ₹ amounts (with optional spaces/commas/decimal)
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|₹\s?[0-9][0-9,]*(?:\.[0-9]+)?)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      spans.push({ type: 'text', value: line.slice(lastIdx, match.index) });
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      spans.push({ type: 'bold', value: token.slice(2, -2) });
    } else if (token.startsWith('`') && token.endsWith('`')) {
      spans.push({ type: 'code', value: token.slice(1, -1) });
    } else if (token.startsWith('₹')) {
      spans.push({ type: 'rupee', value: token.replace(/\s+/g, '') });
    }
    lastIdx = tokenRegex.lastIndex;
  }

  if (lastIdx < line.length) {
    spans.push({ type: 'text', value: line.slice(lastIdx) });
  }

  // Clean stray unmatched ** markers
  return spans.map((s) =>
    s.type === 'text' ? { ...s, value: s.value.replace(/\*\*/g, '') } : s
  );
}

export function parseStructuredMessageBlocks(rawText: string): MessageBlock[] {
  const cleaned = (rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!cleaned) return [];

  const lines = cleaned.split('\n');
  const blocks: MessageBlock[] = [];
  let currentBullets: InlineSpan[][] = [];
  let currentOrdered: InlineSpan[][] = [];

  const flushLists = () => {
    if (currentBullets.length > 0) {
      blocks.push({ type: 'bullet-list', items: currentBullets });
      currentBullets = [];
    }
    if (currentOrdered.length > 0) {
      blocks.push({ type: 'ordered-list', items: currentOrdered });
      currentOrdered = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushLists();
      continue;
    }

    const bulletMatch = line.match(/^(?:[-*•]\s+)(.+)$/);
    if (bulletMatch) {
      if (currentOrdered.length > 0) {
        blocks.push({ type: 'ordered-list', items: currentOrdered });
        currentOrdered = [];
      }
      currentBullets.push(parseInlineSpans(bulletMatch[1].trim()));
      continue;
    }

    const orderedMatch = line.match(/^(?:\d+[.)]\s+)(.+)$/);
    if (orderedMatch) {
      if (currentBullets.length > 0) {
        blocks.push({ type: 'bullet-list', items: currentBullets });
        currentBullets = [];
      }
      currentOrdered.push(parseInlineSpans(orderedMatch[1].trim()));
      continue;
    }

    flushLists();

    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      blocks.push({ type: 'heading', spans: parseInlineSpans(headingMatch[1].trim()) });
      continue;
    }

    // Standalone bold heading line such as "**Stock Summary**" or "**आज की बिक्री:**"
    if (/^\*\*[^*]+\*\*:?$/.test(line)) {
      blocks.push({ type: 'heading', spans: parseInlineSpans(line) });
      continue;
    }

    blocks.push({ type: 'paragraph', spans: parseInlineSpans(line) });
  }

  flushLists();
  return blocks;
}
