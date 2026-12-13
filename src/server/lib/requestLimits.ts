/**
 * Input size guards for Gemini-backed routes. Gemini bills per input token, so
 * every user-controlled field forwarded to a model is bounded here.
 */

export const MAX_COMMAND_TURNS = 12;
export const MAX_PART_TEXT_CHARS = 4000;
export const MAX_COMMAND_PAYLOAD_CHARS = 120_000;
export const MAX_LOCATIONS = 20;
export const MAX_PHRASE_QUERY_CHARS = 500;
export const MAX_PHRASE_SUMMARY_CHARS = 8000;
export const MAX_LIVE_TEXT_CHARS = 2000;
export const MAX_LIVE_AUDIO_CHUNK_CHARS = 512 * 1024;

export class RequestTooLargeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RequestTooLargeError';
  }
}

/**
 * Keeps the most recent turns, clips oversized text parts and rejects payloads
 * whose total serialized size is still too large. Part objects are otherwise
 * passed through untouched (function calls, responses and thought signatures
 * must reach Gemini unchanged for multi-step tool use to work).
 */
export function sanitizeCommandContents(raw: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(raw)) return [];
  const recent = raw.slice(-MAX_COMMAND_TURNS);
  const cleaned: Array<Record<string, unknown>> = [];
  for (const turn of recent) {
    if (!turn || typeof turn !== 'object') continue;
    const t = turn as Record<string, unknown>;
    const parts = Array.isArray(t.parts) ? t.parts : [];
    const cleanParts = parts
      .filter((p): p is Record<string, unknown> => Boolean(p) && typeof p === 'object')
      .map((p) =>
        typeof p.text === 'string' && p.text.length > MAX_PART_TEXT_CHARS
          ? { ...p, text: p.text.slice(0, MAX_PART_TEXT_CHARS) }
          : p
      );
    cleaned.push({ ...t, parts: cleanParts });
  }
  if (JSON.stringify(cleaned).length > MAX_COMMAND_PAYLOAD_CHARS) {
    throw new RequestTooLargeError('Command is too long. Please send a shorter message.');
  }
  return cleaned;
}

export function sanitizeLocations(raw: unknown): unknown[] {
  return Array.isArray(raw) ? raw.slice(0, MAX_LOCATIONS) : [];
}
