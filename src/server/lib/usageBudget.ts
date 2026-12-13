/**
 * Process-wide daily Gemini usage budget.
 *
 * A safety net against runaway API bills: every Gemini-backed route and every
 * live voice session consumes one unit from a per-day counter. Once a counter
 * reaches its limit the route answers with a friendly "daily demo limit
 * reached" error instead of calling Gemini. Counters reset at midnight IST.
 *
 * Limits are configurable through env vars; set a limit to 0 to disable it.
 * The counter lives in memory, so it is per server process: pair it with a
 * quota / budget alert on the Gemini API key in Google Cloud.
 */

export type UsageKind = 'text' | 'tts' | 'live';

const DEFAULT_LIMITS: Record<UsageKind, number> = {
  text: 3000,
  tts: 3000,
  live: 300,
};

const ENV_BY_KIND: Record<UsageKind, string> = {
  text: 'GEMINI_DAILY_TEXT_LIMIT',
  tts: 'GEMINI_DAILY_TTS_LIMIT',
  live: 'GEMINI_DAILY_LIVE_SESSION_LIMIT',
};

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function istDayKey(nowMs: number): string {
  return new Date(nowMs + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function getDailyLimit(kind: UsageKind): number {
  const raw = process.env[ENV_BY_KIND[kind]];
  if (raw !== undefined && raw.trim() !== '') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0) return Math.floor(parsed);
  }
  return DEFAULT_LIMITS[kind];
}

let currentDay = '';
const counts: Record<UsageKind, number> = { text: 0, tts: 0, live: 0 };

function rollDay(nowMs: number) {
  const day = istDayKey(nowMs);
  if (day !== currentDay) {
    currentDay = day;
    counts.text = 0;
    counts.tts = 0;
    counts.live = 0;
  }
}

/** Consumes one unit of the given kind. Returns false when the daily limit is reached. */
export function tryConsumeDailyBudget(kind: UsageKind, nowMs = Date.now()): boolean {
  rollDay(nowMs);
  const limit = getDailyLimit(kind);
  if (limit > 0 && counts[kind] >= limit) {
    return false;
  }
  counts[kind] += 1;
  return true;
}

export function getDailyUsageSnapshot(nowMs = Date.now()) {
  rollDay(nowMs);
  return {
    day: currentDay,
    text: { used: counts.text, limit: getDailyLimit('text') },
    tts: { used: counts.tts, limit: getDailyLimit('tts') },
    live: { used: counts.live, limit: getDailyLimit('live') },
  };
}

export function resetDailyUsageForTests(): void {
  currentDay = '';
  counts.text = 0;
  counts.tts = 0;
  counts.live = 0;
}

export const DAILY_LIMIT_MESSAGE =
  'Daily AI usage limit for this demo has been reached. Please try again tomorrow.';
