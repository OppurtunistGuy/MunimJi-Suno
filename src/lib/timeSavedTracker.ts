export type CounterNoiseMode = 'quiet' | 'noisy';

export type WorkflowKind =
  | 'voice_stock'
  | 'branch_transfer'
  | 'udhaar_entry'
  | 'stock_lookup'
  | 'undo_reversal'
  | 'excel_sync';

export interface TimeSavedEvent {
  id: string;
  workflow: WorkflowKind;
  label: string;
  source: 'voice' | 'text' | 'ui' | 'preset';
  durationMs: number;
  baselineSec: number;
  savedSec: number;
  createdAtMs: number;
}

export interface WorkflowBreakdownRow {
  workflow: WorkflowKind;
  count: number;
  baselineSec: number;
  avgDurationSec: number;
  totalSavedSec: number;
  speedupX: number;
}

export interface TimeSavedSummary {
  tasksTimed: number;
  todaySavedSec: number;
  totalSavedSec: number;
  avgSpeedupX: number;
  fastestMs: number | null;
  lastEvent: TimeSavedEvent | null;
  byWorkflow: WorkflowBreakdownRow[];
  recentEvents: TimeSavedEvent[];
}

export const MANUAL_BASELINE_SEC: Record<WorkflowKind, number> = {
  voice_stock: 45,
  branch_transfer: 75,
  udhaar_entry: 60,
  stock_lookup: 25,
  undo_reversal: 90,
  excel_sync: 120,
};

const NOISE_MODE_PREFIX = 'munimji_noise_mode_v1:';
const TIME_EVENTS_PREFIX = 'munimji_time_saved_v1:';
const MAX_STORED_EVENTS = 150;

// In-memory store fallback when running in Node.js tests without localStorage
const memoryFallback = new Map<string, string>();

function readRawStorage(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // fallback
  }
  return memoryFallback.get(key) ?? null;
}

function writeRawStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
      return;
    }
  } catch {
    // fallback
  }
  memoryFallback.set(key, value);
}

export function buildScopeKey(uid?: string | null, shopId?: string | null): string {
  const cleanUid = (uid || 'anon').trim() || 'anon';
  const cleanShop = (shopId || 'shop_gupta').trim() || 'shop_gupta';
  return `${cleanUid}:${cleanShop}`;
}

export function getCounterNoiseMode(scopeKey = 'default'): CounterNoiseMode {
  const raw = readRawStorage(`${NOISE_MODE_PREFIX}${scopeKey}`);
  return raw === 'noisy' ? 'noisy' : 'quiet';
}

export function setCounterNoiseMode(mode: CounterNoiseMode, scopeKey = 'default'): CounterNoiseMode {
  const normalized: CounterNoiseMode = mode === 'noisy' ? 'noisy' : 'quiet';
  writeRawStorage(`${NOISE_MODE_PREFIX}${scopeKey}`, normalized);
  return normalized;
}

export function workflowFromToolName(toolName: string): WorkflowKind {
  switch (toolName) {
    case 'transfer_stock':
      return 'branch_transfer';
    case 'log_udhaar_transaction':
    case 'schedule_reminder':
      return 'udhaar_entry';
    case 'undo_last_action':
      return 'undo_reversal';
    case 'check_stock_all_locations':
    case 'get_inventory_overview':
    case 'get_sales_summary':
    case 'get_cashflow_briefing':
    case 'get_analytics_report':
    case 'resolve_sku':
      return 'stock_lookup';
    case 'excel_import':
    case 'sheets_sync':
      return 'excel_sync';
    case 'update_stock':
    default:
      return 'voice_stock';
  }
}

export function loadTimeSavedEvents(scopeKey = 'default'): TimeSavedEvent[] {
  const raw = readRawStorage(`${TIME_EVENTS_PREFIX}${scopeKey}`);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is TimeSavedEvent =>
        Boolean(e) &&
        typeof e.id === 'string' &&
        typeof e.workflow === 'string' &&
        typeof e.durationMs === 'number' &&
        typeof e.savedSec === 'number'
    );
  } catch {
    return [];
  }
}

export function clearTimeSavedEvents(scopeKey = 'default'): void {
  writeRawStorage(`${TIME_EVENTS_PREFIX}${scopeKey}`, JSON.stringify([]));
}

export function startActionTimer(): () => number {
  const start =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  return () => {
    const now =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
    return Math.max(150, Math.round(now - start));
  };
}

export function recordTimeSavedEvent(input: {
  scopeKey?: string;
  workflow: WorkflowKind;
  durationMs: number;
  label: string;
  source?: 'voice' | 'text' | 'ui' | 'preset';
  createdAtMs?: number;
}): TimeSavedEvent {
  const scope = input.scopeKey || 'default';
  const baselineSec = MANUAL_BASELINE_SEC[input.workflow] ?? 45;
  const clampedMs = Math.max(150, Math.round(input.durationMs));
  const durationSec = clampedMs / 1000;
  const savedSec = Number(Math.max(1, baselineSec - Math.min(baselineSec - 1, durationSec)).toFixed(1));

  const event: TimeSavedEvent = {
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `ts_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    workflow: input.workflow,
    label: input.label.slice(0, 120),
    source: input.source || 'voice',
    durationMs: clampedMs,
    baselineSec,
    savedSec,
    createdAtMs: input.createdAtMs ?? Date.now(),
  };

  const existing = loadTimeSavedEvents(scope);
  const next = [event, ...existing].slice(0, MAX_STORED_EVENTS);
  writeRawStorage(`${TIME_EVENTS_PREFIX}${scope}`, JSON.stringify(next));
  return event;
}

function isSameLocalDayMs(ms: number, refDate = new Date()): boolean {
  const d = new Date(ms);
  return (
    d.getFullYear() === refDate.getFullYear() &&
    d.getMonth() === refDate.getMonth() &&
    d.getDate() === refDate.getDate()
  );
}

export function summarizeTimeSavedEvents(events: TimeSavedEvent[], now = new Date()): TimeSavedSummary {
  if (events.length === 0) {
    return {
      tasksTimed: 0,
      todaySavedSec: 0,
      totalSavedSec: 0,
      avgSpeedupX: 0,
      fastestMs: null,
      lastEvent: null,
      byWorkflow: [],
      recentEvents: [],
    };
  }

  let totalSavedSec = 0;
  let todaySavedSec = 0;
  let totalBaselineSec = 0;
  let totalDurationSec = 0;
  let fastestMs = Infinity;

  const buckets = new Map<
    WorkflowKind,
    { count: number; totalDurationMs: number; totalSavedSec: number; baselineSec: number }
  >();

  for (const ev of events) {
    totalSavedSec += ev.savedSec;
    if (isSameLocalDayMs(ev.createdAtMs, now)) {
      todaySavedSec += ev.savedSec;
    }
    totalBaselineSec += ev.baselineSec;
    totalDurationSec += Math.max(0.2, ev.durationMs / 1000);
    if (ev.durationMs < fastestMs) fastestMs = ev.durationMs;

    const b = buckets.get(ev.workflow) || {
      count: 0,
      totalDurationMs: 0,
      totalSavedSec: 0,
      baselineSec: MANUAL_BASELINE_SEC[ev.workflow] ?? 45,
    };
    b.count += 1;
    b.totalDurationMs += ev.durationMs;
    b.totalSavedSec += ev.savedSec;
    buckets.set(ev.workflow, b);
  }

  const byWorkflow: WorkflowBreakdownRow[] = Array.from(buckets.entries())
    .map(([workflow, b]) => {
      const avgDurationSec = Number((b.totalDurationMs / b.count / 1000).toFixed(1));
      const speedupX = Number((b.baselineSec / Math.max(0.5, avgDurationSec)).toFixed(1));
      return {
        workflow,
        count: b.count,
        baselineSec: b.baselineSec,
        avgDurationSec,
        totalSavedSec: Number(b.totalSavedSec.toFixed(1)),
        speedupX,
      };
    })
    .sort((a, b) => b.totalSavedSec - a.totalSavedSec);

  const avgSpeedupX =
    totalDurationSec > 0 ? Number((totalBaselineSec / totalDurationSec).toFixed(1)) : 0;

  return {
    tasksTimed: events.length,
    todaySavedSec: Number(todaySavedSec.toFixed(1)),
    totalSavedSec: Number(totalSavedSec.toFixed(1)),
    avgSpeedupX,
    fastestMs: Number.isFinite(fastestMs) ? fastestMs : null,
    lastEvent: events[0] || null,
    byWorkflow,
    recentEvents: events.slice(0, 12),
  };
}

export function getTimeSavedSummary(scopeKey = 'default'): TimeSavedSummary {
  return summarizeTimeSavedEvents(loadTimeSavedEvents(scopeKey));
}

export function formatSavedDurationHuman(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return rem === 0 ? `${mins}m` : `${mins}m ${rem}s`;
}

export function buildTimeSavedCsv(events: TimeSavedEvent[]): string {
  const header = 'timestamp_iso,workflow,source,label,app_duration_sec,manual_baseline_sec,saved_sec,speedup_x';
  const rows = events.map((ev) => {
    const appSec = (ev.durationMs / 1000).toFixed(2);
    const speedup = (ev.baselineSec / Math.max(0.2, ev.durationMs / 1000)).toFixed(1);
    const safeLabel = `"${String(ev.label || '').replace(/"/g, '""')}"`;
    return `${new Date(ev.createdAtMs).toISOString()},${ev.workflow},${ev.source},${safeLabel},${appSec},${ev.baselineSec},${ev.savedSec},${speedup}`;
  });
  return [header, ...rows].join('\n');
}
