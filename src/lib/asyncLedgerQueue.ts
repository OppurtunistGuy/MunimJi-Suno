export interface DeferredLedgerTask {
  id: string;
  label: string;
  idempotencyKey?: string;
  createdAtMs: number;
  run: () => Promise<void>;
}

const activeQueue: DeferredLedgerTask[] = [];
const pendingIdempotencyKeys = new Map<string, { createdAtMs: number; label: string }>();
let isDraining = false;
let completedCount = 0;
let failedCount = 0;
let drainPromise: Promise<void> | null = null;
let scheduleTimer: ReturnType<typeof setTimeout> | null = null;

function pruneOldIdempotencyKeys() {
  const cutoff = Date.now() - 120_000;
  for (const [k, meta] of pendingIdempotencyKeys.entries()) {
    if (meta.createdAtMs < cutoff) {
      pendingIdempotencyKeys.delete(k);
    }
  }
}

export function hasPendingIdempotencyKey(
  idempotencyKey: string,
  windowSeconds = 60
): { createdAtMs: number; label: string } | null {
  pruneOldIdempotencyKeys();
  const entry = pendingIdempotencyKeys.get(idempotencyKey);
  if (!entry) return null;
  if (Date.now() - entry.createdAtMs <= windowSeconds * 1000) {
    return entry;
  }
  return null;
}

async function drainQueueNow(): Promise<void> {
  if (isDraining) {
    if (drainPromise) return drainPromise;
    return;
  }
  isDraining = true;
  drainPromise = (async () => {
    while (activeQueue.length > 0) {
      const task = activeQueue.shift()!;
      try {
        await task.run();
        completedCount += 1;
      } catch (err) {
        failedCount += 1;
        console.warn(`[asyncLedgerQueue] Deferred write failed (${task.label}):`, err);
      }
    }
  })().finally(() => {
    isDraining = false;
    drainPromise = null;
  });

  return drainPromise;
}

/**
 * Schedules a non-blocking ledger history / rollup / audit write to execute
 * asynchronously after the counter response has already been returned.
 */
export function enqueueDeferredLedgerWrite(input: {
  label: string;
  idempotencyKey?: string;
  run: () => Promise<void>;
}): string {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `def_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  if (input.idempotencyKey) {
    pendingIdempotencyKeys.set(input.idempotencyKey, {
      createdAtMs: Date.now(),
      label: input.label,
    });
  }

  activeQueue.push({
    id,
    label: input.label,
    idempotencyKey: input.idempotencyKey,
    createdAtMs: Date.now(),
    run: input.run,
  });

  if (!scheduleTimer) {
    scheduleTimer = setTimeout(() => {
      scheduleTimer = null;
      void drainQueueNow();
    }, 0);
  }

  return id;
}

/**
 * Flushes all queued background writes immediately (used in tests or explicit syncs).
 */
export async function flushDeferredLedgerWrites(): Promise<void> {
  if (scheduleTimer) {
    clearTimeout(scheduleTimer);
    scheduleTimer = null;
  }
  await drainQueueNow();
}

export function getDeferredQueueStats(): {
  pendingCount: number;
  completedCount: number;
  failedCount: number;
} {
  return {
    pendingCount: activeQueue.length,
    completedCount,
    failedCount,
  };
}

export function resetDeferredQueueStatsForTests(): void {
  activeQueue.length = 0;
  pendingIdempotencyKeys.clear();
  completedCount = 0;
  failedCount = 0;
}
