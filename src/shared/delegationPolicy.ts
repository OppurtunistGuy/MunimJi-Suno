import type {
  AnalyticsReportDTO,
  DelegationGrantDTO,
  DelegationProposalDTO,
  DelegationProposalStatus,
} from './toolsContract.ts';

export const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

export const DELEGATION_DURATION_PRESETS = [
  { label: '4 Hours', hours: 4 },
  { label: '8 Hours (Full Shift)', hours: 8 },
  { label: '24 Hours (1 Day)', hours: 24 },
  { label: '3 Days', hours: 72 },
  { label: '7 Days', hours: 168 },
] as const;

export function normalizeDelegationInviteCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
}

export function generateDelegationInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `DLG-${suffix}`;
}

export function isGrantExpired(grant: Pick<DelegationGrantDTO, 'status' | 'expiresAtMs'>, nowMs = Date.now()): boolean {
  if (grant.status === 'revoked' || grant.status === 'expired') return true;
  return nowMs >= Number(grant.expiresAtMs);
}

export function formatRemainingGrantTime(expiresAtMs: number, nowMs = Date.now()): string {
  const diffMs = Number(expiresAtMs) - nowMs;
  if (diffMs <= 0) return 'Expired';
  const totalMinutes = Math.floor(diffMs / 60_000);
  if (totalMinutes < 60) return `${Math.max(1, totalMinutes)}m left`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return remHours > 0 ? `${days}d ${remHours}h left` : `${days}d left`;
  }
  return mins > 0 ? `${hours}h ${mins}m left` : `${hours}h left`;
}

export function isProposalOverdue2Hours(
  proposal: Pick<DelegationProposalDTO, 'status' | 'createdAtMs'>,
  nowMs = Date.now()
): boolean {
  if (proposal.status !== 'pending') return false;
  return nowMs - Number(proposal.createdAtMs) >= TWO_HOURS_MS;
}

export function formatProposalAgeLabel(createdAtMs: number, nowMs = Date.now()): string {
  const elapsedMs = Math.max(0, nowMs - Number(createdAtMs));
  const mins = Math.floor(elapsedMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs < 24) return remMins > 0 ? `${hrs}h ${remMins}m ago` : `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

/**
 * Role-based report projection:
 * Strips all numeric quantities, ₹ amounts, percentages, and branch ₹ values
 * so delegates/staff see product names & qualitative statuses only.
 */
export function redactAnalyticsForDelegate(report: AnalyticsReportDTO): AnalyticsReportDTO {
  return {
    isDelegateRedacted: true,
    weeklyTrend: [],
    paymentModeSplit: {
      upiInr: 0,
      cashInr: 0,
      creditInr: 0,
      totalInr: 0,
    },
    topFastMoving: report.topFastMoving.map((item) => ({
      skuId: item.skuId,
      canonicalName: item.canonicalName,
      unitsSold: null,
      unitLabel: '',
      revenueInr: null,
    })),
    slowOrDeadStock: report.slowOrDeadStock.map((alert) => ({
      skuId: alert.skuId,
      canonicalName: alert.canonicalName,
      totalBaseQty: null,
      baseUnit: '',
      reason: alert.reason,
    })),
    branchInventoryValues: [],
    stockHealthCounts: {
      inStock: 0,
      low: 0,
      critical: 0,
      totalCells: 0,
    },
  };
}

export interface DelegationHistoryFilter {
  delegateUid?: string;
  fromDate?: string; // YYYY-MM-DD
  toDate?: string;   // YYYY-MM-DD
  status?: DelegationProposalStatus | 'all';
}

export function filterDelegationProposals(
  proposals: DelegationProposalDTO[],
  filter: DelegationHistoryFilter
): DelegationProposalDTO[] {
  const fromMs = filter.fromDate
    ? new Date(`${filter.fromDate}T00:00:00`).getTime()
    : null;
  const toMs = filter.toDate
    ? new Date(`${filter.toDate}T23:59:59.999`).getTime()
    : null;

  return [...proposals]
    .filter((p) => {
      if (filter.delegateUid && filter.delegateUid !== 'all' && p.delegateUid !== filter.delegateUid) {
        return false;
      }
      if (filter.status && filter.status !== 'all' && p.status !== filter.status) {
        return false;
      }
      if (fromMs !== null && !Number.isNaN(fromMs) && p.createdAtMs < fromMs) {
        return false;
      }
      if (toMs !== null && !Number.isNaN(toMs) && p.createdAtMs > toMs) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
}
