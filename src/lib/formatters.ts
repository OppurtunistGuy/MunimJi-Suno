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

export function formatDisplayPhone(phone?: string | null): string {
  if (!phone) return 'Phone missing';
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
  return phone.replace(/^\+91[\s-]?/, '').trim() || 'Phone missing';
}

export function formatFriendlyDate(isoOrYmd?: string | null): string {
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

  if (diffDays === 0) return 'Aaj';
  if (diffDays === 1 || diffDays === -1) return 'Kal';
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
