import type { AppLang } from '../shared/toolsContract';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const MISSING_PHONE_BY_LANG: Record<AppLang, string> = {
  hi: 'फ़ोन नंबर नहीं है',
  mr: 'फोन नंबर नाही',
  gu: 'ફોન નંબર નથી',
  te: 'ఫోన్ నంబర్ లేదు',
  kn: 'ಫೋನ್ ಸಂಖ್ಯೆ ಇಲ್ಲ',
  bn: 'ফোন নম্বর নেই',
  ta: 'தொலைபேசி எண் இல்லை',
  en: 'Phone missing',
};

const TODAY_BY_LANG: Record<AppLang, string> = {
  hi: 'आज',
  mr: 'आज',
  gu: 'આજ',
  te: 'ఈరోజు',
  kn: 'ಇಂದು',
  bn: 'আজ',
  ta: 'இன்று',
  en: 'Today',
};

const TOMORROW_BY_LANG: Record<AppLang, string> = {
  hi: 'कल',
  mr: 'उद्या',
  gu: 'આવતીકાલ',
  te: 'రేపు',
  kn: 'ನಾಳೆ',
  bn: 'আগামীকাল',
  ta: 'நாளை',
  en: 'Tomorrow',
};

const YESTERDAY_BY_LANG: Record<AppLang, string> = {
  hi: 'कल',
  mr: 'काल',
  gu: 'ગઈકાલ',
  te: 'నిన్న',
  kn: 'ನಿನ್ನೆ',
  bn: 'গতকাল',
  ta: 'நேற்று',
  en: 'Yesterday',
};

export function formatDisplayPhone(phone?: string | null, lang: AppLang = 'hi'): string {
  if (!phone) return MISSING_PHONE_BY_LANG[lang];
  const digitsOnly = phone.replace(/\D/g, '');
  let local10 = digitsOnly;
  if (digitsOnly.length === 12 && digitsOnly.startsWith('91')) {
    local10 = digitsOnly.slice(2);
  } else if (digitsOnly.length === 11 && digitsOnly.startsWith('0')) {
    local10 = digitsOnly.slice(1);
  }
  if (local10.length === 10) {
    return `${local10.slice(0, 5)} ${local10.slice(5)}`;
  }
  return phone.replace(/^\+91[\s-]?/, '').trim() || MISSING_PHONE_BY_LANG[lang];
}

export function formatFriendlyDate(isoOrYmd?: string | null, lang: AppLang = 'hi'): string {
  if (!isoOrYmd) return '';
  const trimmed = isoOrYmd.trim();
  let parsed: Date;
  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (ymdMatch) {
    parsed = new Date(Number(ymdMatch[1]), Number(ymdMatch[2]) - 1, Number(ymdMatch[3]));
  } else {
    parsed = new Date(trimmed);
  }
  if (Number.isNaN(parsed.getTime())) return trimmed;

  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetMidnight = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate()
  ).getTime();
  const diffDays = Math.round((targetMidnight - todayMidnight) / 86_400_000);

  if (diffDays === 0) return TODAY_BY_LANG[lang];
  if (diffDays === 1) return TOMORROW_BY_LANG[lang];
  if (diffDays === -1) return YESTERDAY_BY_LANG[lang];
  return `${parsed.getDate()} ${SHORT_MONTHS[parsed.getMonth()]}`;
}

export function formatClockTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d
    .toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    .toLowerCase();
}
