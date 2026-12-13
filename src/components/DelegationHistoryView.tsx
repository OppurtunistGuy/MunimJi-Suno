import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Filter,
  History,
  Send,
  UserCheck,
  X,
} from 'lucide-react';
import { formatClockTime, formatFriendlyDate } from '../lib/formatters';
import type { AppLang } from '../lib/i18n';
import {
  filterDelegationProposals,
  formatProposalAgeLabel,
  isProposalOverdue2Hours,
} from '../shared/delegationPolicy';
import type {
  DelegationProposalDTO,
  DelegationProposalStatus,
} from '../shared/toolsContract';

interface DelegationHistoryViewProps {
  proposals: DelegationProposalDTO[];
  lang: AppLang;
  busyProposalId: string | null;
  onApprove: (proposalId: string) => Promise<void>;
  onReject: (proposalId: string, reason?: string) => Promise<void>;
  onOpenManager?: () => void;
}

function toInputDateLocal(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const DelegationHistoryView: React.FC<DelegationHistoryViewProps> = ({
  proposals,
  lang,
  busyProposalId,
  onApprove,
  onReject,
  onOpenManager,
}) => {
  const [delegateUid, setDelegateUid] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<DelegationProposalStatus | 'all'>('all');
  const [rangePreset, setRangePreset] = useState<'all' | 'today' | '7d' | 'custom'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const delegatesList = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of proposals) {
      if (p.delegateUid && !map.has(p.delegateUid)) {
        map.set(p.delegateUid, p.delegateName);
      }
    }
    return Array.from(map.entries()).map(([uid, name]) => ({ uid, name }));
  }, [proposals]);

  const effectiveDates = useMemo(() => {
    const now = Date.now();
    if (rangePreset === 'today') {
      const today = toInputDateLocal(now);
      return { from: today, to: today };
    }
    if (rangePreset === '7d') {
      return {
        from: toInputDateLocal(now - 6 * 24 * 3600 * 1000),
        to: toInputDateLocal(now),
      };
    }
    if (rangePreset === 'custom') {
      return { from: fromDate || undefined, to: toDate || undefined };
    }
    return { from: undefined, to: undefined };
  }, [rangePreset, fromDate, toDate]);

  const filtered = useMemo(
    () =>
      filterDelegationProposals(proposals, {
        delegateUid,
        status: statusFilter,
        fromDate: effectiveDates.from,
        toDate: effectiveDates.to,
      }),
    [proposals, delegateUid, statusFilter, effectiveDates]
  );

  const pendingCount = useMemo(
    () => proposals.filter((p) => p.status === 'pending').length,
    [proposals]
  );

  return (
    <section className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 shrink-0 text-[#F97316]" />
            <h2 className="text-base font-bold text-slate-900 sm:text-lg">
              Delegate Change History ({filtered.length})
            </h2>
            {pendingCount > 0 && (
              <span className="rounded-md bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-[#F97316] border border-orange-200">
                {pendingCount} Pending
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Owner-only audit of every delegated action: who proposed it, when, and approval status.
          </p>
        </div>

        {onOpenManager && (
          <button
            type="button"
            onClick={onOpenManager}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#F97316] bg-orange-50/70 px-3 text-xs font-bold text-[#F97316] hover:bg-orange-100/60"
          >
            <span>Manage Delegates</span>
          </button>
        )}
      </div>

      {/* Filters Row: Date Range Presets + Custom Dates + Specific Delegate + Status */}
      <div className="mt-4 space-y-2.5 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600">
            <Filter className="h-3.5 w-3.5 text-[#F97316]" />
            Date:
          </span>
          {(
            [
              { id: 'all', label: 'All Dates' },
              { id: 'today', label: 'Today' },
              { id: '7d', label: 'Last 7 Days' },
              { id: 'custom', label: 'Custom Range' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRangePreset(opt.id)}
              className={`min-h-[34px] rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                rangePreset === opt.id
                  ? 'border-[#F97316] bg-white text-[#F97316]'
                  : 'border-[#E5E7EB] bg-transparent text-slate-600 hover:bg-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <select
            aria-label="Filter by delegate"
            value={delegateUid}
            onChange={(e) => setDelegateUid(e.target.value)}
            className="min-h-[40px] rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-slate-800"
          >
            <option value="all">All Delegates ({delegatesList.length})</option>
            {delegatesList.map((d) => (
              <option key={d.uid} value={d.uid}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as DelegationProposalStatus | 'all')}
            className="min-h-[40px] rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-slate-800"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending Only</option>
            <option value="approved">Approved Only</option>
            <option value="rejected">Rejected Only</option>
          </select>

          {rangePreset === 'custom' && (
            <>
              <input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="min-h-[40px] rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs text-slate-800"
              />
              <input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="min-h-[40px] rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs text-slate-800"
              />
            </>
          )}
        </div>
      </div>

      {/* History List */}
      <div className="mt-4">
        {filtered.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            No delegated actions match the selected filters.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {filtered.map((item) => {
              const overdue2h = isProposalOverdue2Hours(item);
              const busy = busyProposalId === item.id;
              const statusColor =
                item.status === 'approved'
                  ? 'border-green-200 bg-green-50 text-[#16A34A]'
                  : item.status === 'rejected'
                  ? 'border-red-200 bg-red-50 text-[#DC2626]'
                  : 'border-orange-200 bg-orange-50 text-[#F97316]';

              return (
                <li
                  key={item.id}
                  className="rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900">{item.delegateName}</span>
                        <span className={`rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase ${statusColor}`}>
                          {item.status}
                        </span>
                        {overdue2h && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-bold text-[#DC2626]">
                            <AlertCircle className="h-3 w-3" />
                            <span>2h+ Waiting</span>
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm font-semibold text-slate-900 break-words">
                        {item.summaryText}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {formatFriendlyDate(item.createdAt, lang)} · {formatClockTime(item.createdAt)} ({formatProposalAgeLabel(item.createdAtMs)})
                        {item.actionKind === 'sale_entry' && typeof item.saleAmountInr === 'number'
                          ? ` · ₹${item.saleAmountInr.toLocaleString('en-IN')} (${(item.paymentMode || 'cash').toUpperCase()})`
                          : ''}
                        {item.rejectionReason ? ` · Reason: ${item.rejectionReason}` : ''}
                      </p>
                    </div>

                    {item.status === 'pending' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onApprove(item.id)}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[#16A34A] px-3 text-xs font-bold text-white hover:bg-green-700 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onReject(item.id)}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-red-200 bg-white px-3 text-xs font-bold text-[#DC2626] hover:bg-red-50 disabled:opacity-50"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
};

export const DelegatePendingRequestsPanel: React.FC<{
  proposals: DelegationProposalDTO[];
  lang: AppLang;
}> = ({ proposals, lang }) => {
  return (
    <section className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <Send className="h-5 w-5 shrink-0 text-[#F97316]" />
        <div>
          <h2 className="text-base font-bold text-slate-900 sm:text-lg">
            My Submitted Requests ({proposals.length})
          </h2>
          <p className="text-xs text-slate-500">
            Your proposed stock &amp; sale entries wait here until the shop owner approves them.
          </p>
        </div>
      </div>

      {proposals.length === 0 ? (
        <div className="mt-4 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-8 text-center text-xs text-slate-500">
          <History className="mx-auto mb-2 h-5 w-5 text-slate-400" />
          No requests submitted in this delegate session yet.
        </div>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {proposals.map((p) => {
            const statusText =
              p.status === 'pending'
                ? 'Pending Owner Approval'
                : p.status === 'approved'
                ? 'Approved & Applied'
                : 'Rejected by Owner';
            const badgeClass =
              p.status === 'approved'
                ? 'border-green-200 bg-green-50 text-[#16A34A]'
                : p.status === 'rejected'
                ? 'border-red-200 bg-red-50 text-[#DC2626]'
                : 'border-orange-200 bg-orange-50 text-[#F97316]';

            return (
              <li
                key={p.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-3.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 break-words">
                    {p.summaryText}
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                    <Clock className="h-3.5 w-3.5" />
                    <span>
                      {formatFriendlyDate(p.createdAt, lang)} · {formatClockTime(p.createdAt)}
                    </span>
                    {p.rejectionReason ? ` · Note: ${p.rejectionReason}` : ''}
                  </p>
                </div>
                <span className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${badgeClass}`}>
                  {statusText}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
