import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  History,
  UserCheck,
  X,
} from 'lucide-react';
import { formatClockTime } from '../lib/formatters';
import {
  formatProposalAgeLabel,
  isProposalOverdue2Hours,
} from '../shared/delegationPolicy';
import type { DelegationProposalDTO } from '../shared/toolsContract';

interface FloatingApprovalCardProps {
  proposals: DelegationProposalDTO[];
  busyId: string | null;
  focusedProposalId?: string | null;
  onApprove: (proposalId: string) => Promise<void>;
  onReject: (proposalId: string, reason?: string) => Promise<void>;
  onOpenHistory: () => void;
  onDismiss?: () => void;
}

export const FloatingApprovalCard: React.FC<FloatingApprovalCardProps> = ({
  proposals,
  busyId,
  focusedProposalId = null,
  onApprove,
  onReject,
  onOpenHistory,
  onDismiss,
}) => {
  const pending = proposals.filter((p) => p.status === 'pending');
  const [index, setIndex] = useState(0);
  const [rejectMode, setRejectMode] = useState(false);
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (focusedProposalId) {
      const idx = pending.findIndex((p) => p.id === focusedProposalId);
      if (idx >= 0) setIndex(idx);
    }
  }, [focusedProposalId, pending.length]);

  useEffect(() => {
    if (index >= pending.length) {
      setIndex(Math.max(0, pending.length - 1));
    }
    setRejectMode(false);
    setReason('');
  }, [pending.length, index]);

  if (pending.length === 0) return null;

  const active = pending[Math.min(index, pending.length - 1)];
  if (!active) return null;

  const isBusy = busyId === active.id;
  const overdue2h = isProposalOverdue2Hours(active);
  const ageLabel = formatProposalAgeLabel(active.createdAtMs);

  return (
    <aside
      aria-label="Pending delegate approval"
      className="fixed right-3 bottom-20 z-40 w-[calc(100vw-1.5rem)] max-w-sm rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-2xl sm:right-5 sm:bottom-5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
              overdue2h ? 'bg-red-50 text-[#DC2626]' : 'bg-orange-50 text-[#F97316]'
            }`}
          >
            {overdue2h ? (
              <AlertCircle className="h-4 w-4" />
            ) : (
              <UserCheck className="h-4 w-4" />
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-extrabold text-slate-900">
              {pending.length} Pending Delegate Approval{pending.length > 1 ? 's' : ''}
            </p>
            <p className="truncate text-[11px] font-medium text-slate-500">
              By {active.delegateName} · {ageLabel} ({formatClockTime(active.createdAt)})
            </p>
          </div>
        </div>

        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Minimize approval card"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] text-slate-500 hover:bg-[#FAF9F6]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {overdue2h && (
        <div className="mt-2.5 flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-bold text-[#DC2626]">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span>Waiting 2h+ for owner review — please approve or reject</span>
        </div>
      )}

      <div className="mt-3 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-700 border border-[#E5E7EB]">
            {active.actionKind === 'sale_entry' ? 'Sale Proposal' : 'Stock Proposal'}
          </span>
          <span className="font-mono text-[11px] font-semibold text-slate-600">
            {active.locationName}
          </span>
        </div>
        <p className="mt-1.5 text-xs font-bold leading-snug text-slate-900 break-words">
          {active.summaryText}
        </p>
        {active.actionKind === 'sale_entry' && typeof active.saleAmountInr === 'number' && (
          <p className="mt-1 font-mono text-xs font-bold text-[#16A34A] tabular-nums">
            ₹{active.saleAmountInr.toLocaleString('en-IN')} · {(active.paymentMode || 'cash').toUpperCase()}
          </p>
        )}
      </div>

      {rejectMode && (
        <div className="mt-2.5">
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Optional rejection reason (e.g. wrong count)"
            className="min-h-[40px] w-full rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 text-xs text-slate-900 focus:border-[#DC2626] focus:bg-white focus:outline-none"
          />
        </div>
      )}

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void onApprove(active.id)}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-3 text-xs font-bold text-white transition-transform active:scale-[0.98] hover:bg-green-700 disabled:opacity-50"
        >
          <Check className="h-4 w-4" />
          <span>{isBusy ? 'Applying...' : 'Approve'}</span>
        </button>

        {!rejectMode ? (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setRejectMode(true)}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-bold text-[#DC2626] transition-transform active:scale-[0.98] hover:bg-red-100 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
            <span>Reject</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void onReject(active.id, reason)}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#DC2626] px-3 text-xs font-bold text-white transition-transform active:scale-[0.98] hover:bg-red-700 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
            <span>Confirm Reject</span>
          </button>
        )}
      </div>

      <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px]">
        <button
          type="button"
          onClick={onOpenHistory}
          className="inline-flex min-h-[34px] items-center gap-1 font-bold text-[#F97316] hover:underline"
        >
          <History className="h-3.5 w-3.5" />
          <span>View History</span>
        </button>

        {pending.length > 1 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setIndex((i) => (i - 1 + pending.length) % pending.length)}
              aria-label="Previous proposal"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-slate-700 hover:bg-[#FAF9F6]"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-1 font-mono font-semibold text-slate-600 tabular-nums">
              {index + 1}/{pending.length}
            </span>
            <button
              type="button"
              onClick={() => setIndex((i) => (i + 1) % pending.length)}
              aria-label="Next proposal"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-slate-700 hover:bg-[#FAF9F6]"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
