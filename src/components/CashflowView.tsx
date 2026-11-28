import React, { useMemo, useState } from 'react';
import { BellRing, IndianRupee, Lock, MessageCircle, Wallet } from 'lucide-react';
import { formatDisplayPhone, formatFriendlyDate } from '../lib/formatters';
import { UI_COPY, type AppLang } from '../lib/i18n';
import type { PartyDTO, ShopBootstrapDTO } from '../shared/toolsContract';

interface CashflowViewProps {
  data: ShopBootstrapDTO;
  lang: AppLang;
  onOpenPinModal: () => void;
  onStageConfirmation: (toolName: string, args: Record<string, unknown>) => Promise<void>;
  onToggleRoutine: (slot: 'morning' | 'evening', enabled: boolean) => Promise<void>;
  onTriggerRoutine: (slot: 'morning' | 'evening') => Promise<void>;
}

export const CashflowView: React.FC<CashflowViewProps> = ({
  data,
  lang,
  onOpenPinModal,
  onStageConfirmation,
  onToggleRoutine,
  onTriggerRoutine,
}) => {
  const copy = UI_COPY[lang].cashflow;
  const [settleParty, setSettleParty] = useState<PartyDTO | null>(null);
  const [cashAmt, setCashAmt] = useState('4000');
  const [upiAmt, setUpiAmt] = useState('3500');
  const [creditNoteAmt, setCreditNoteAmt] = useState('500');

  const overdueMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of data.cashflowBriefing?.overdueReceivables ?? []) {
      map.set(r.partyId, r.earliestDueDate);
    }
    return map;
  }, [data.cashflowBriefing?.overdueReceivables]);

  if (data.user.activeRole !== 'owner' || !data.cashflowBriefing) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-orange-50 text-[#F97316]">
          <Lock className="h-5 w-5" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-slate-900">{copy.ownerLockTitle}</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">{copy.ownerLockBody}</p>
        <button
          type="button"
          onClick={onOpenPinModal}
          className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#F97316] px-5 text-sm font-semibold text-white hover:bg-orange-600"
        >
          {copy.unlockBtn}
        </button>
      </div>
    );
  }

  const briefing = data.cashflowBriefing;

  const submitPartPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleParty) return;
    const lines: Array<{ amountInr: number; paymentMode: 'cash' | 'upi' | 'credit_note'; note?: string }> = [];
    if (Number(cashAmt) > 0) lines.push({ amountInr: Number(cashAmt), paymentMode: 'cash' });
    if (Number(upiAmt) > 0) lines.push({ amountInr: Number(upiAmt), paymentMode: 'upi' });
    if (Number(creditNoteAmt) > 0) {
      lines.push({
        amountInr: Number(creditNoteAmt),
        paymentMode: 'credit_note',
        note: copy.damagedReturnNote,
      });
    }
    if (lines.length === 0) return;

    await onStageConfirmation('log_udhaar_transaction', {
      partyId: settleParty.id,
      entryType: 'payment_received',
      lines,
    });
    setSettleParty(null);
  };

  return (
    <div className="space-y-5">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
          <p className="text-xs font-semibold text-slate-500">{copy.overdueTitle}</p>
          <p className="mt-2 font-mono text-3xl font-bold text-[#16A34A] tabular-nums">
            ₹{briefing.totalOverdueReceivablesInr.toLocaleString('en-IN')}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {copy.overdueSub(briefing.overdueReceivables.length)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
          <p className="text-xs font-semibold text-slate-500">{copy.upcomingTitle}</p>
          <p className="mt-2 font-mono text-3xl font-bold text-[#DC2626] tabular-nums">
            ₹{briefing.totalUpcomingPayablesInr.toLocaleString('en-IN')}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {copy.upcomingSub(briefing.upcomingPayables.length)}
          </p>
        </div>
      </div>

      {/* Receivables & Payables Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="min-w-0 rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900">{copy.partiesTitle}</h3>
            <span className="text-xs text-slate-500">{copy.partiesSub}</span>
          </div>
          <div className="mt-3 divide-y divide-slate-100">
            {data.parties.map((party) => {
              const dueIso = party.earliestDueDate || overdueMap.get(party.id) || null;
              const isOverdue = Boolean(party.isOverdue || overdueMap.has(party.id));

              return (
                <div key={party.id} className="space-y-2.5 py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">{party.name}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span className="font-mono">{formatDisplayPhone(party.phone, lang)}</span>
                        {dueIso && (
                          <>
                            <span>·</span>
                            <span
                              className={
                                isOverdue ? 'font-semibold text-[#DC2626]' : 'text-slate-600'
                              }
                            >
                              {copy.duePrefix} {formatFriendlyDate(dueIso, lang)}
                            </span>
                          </>
                        )}
                      </p>
                    </div>

                    <span
                      className={`font-mono text-lg font-bold tabular-nums shrink-0 ${
                        isOverdue ? 'text-[#DC2626]' : 'text-slate-800'
                      }`}
                    >
                      ₹{party.currentBalanceInr.toLocaleString('en-IN')}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSettleParty(party);
                        setCashAmt('4000');
                        setUpiAmt('3500');
                        setCreditNoteAmt('500');
                      }}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <IndianRupee className="h-3.5 w-3.5 text-[#F97316]" />
                      <span>{copy.partPaymentBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onStageConfirmation('schedule_reminder', { partyId: party.id })}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-green-300 bg-white px-3 text-xs font-semibold text-[#16A34A] hover:bg-green-50 whitespace-nowrap"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>{copy.remindBtn}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="min-w-0 space-y-5">
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <Wallet className="h-4 w-4 text-[#DC2626]" />
              <h3 className="text-base font-bold text-slate-900">{copy.payablesTitle}</h3>
            </div>
            <div className="mt-3 divide-y divide-slate-100">
              {briefing.upcomingPayables.map((pay) => (
                <div key={pay.entryId} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">{pay.partyName}</p>
                    <p className="text-xs text-slate-500">
                      {pay.category} · {copy.duePrefix} {formatFriendlyDate(pay.dueDate, lang)}
                    </p>
                  </div>
                  <span className="font-mono text-base font-bold text-[#DC2626] tabular-nums shrink-0">
                    ₹{pay.amountDueInr.toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* 9:30 AM & 9:00 PM Proactive Routine Toggles */}
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <BellRing className="h-4 w-4 text-[#F97316]" />
              <h3 className="text-base font-bold text-slate-900">{copy.routinesTitle}</h3>
            </div>
            <div className="mt-3 space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] p-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{copy.morningTitle}</p>
                  <p className="text-xs text-slate-500">{copy.morningDesc}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onTriggerRoutine('morning')}
                    className="min-h-[36px] rounded-lg border border-slate-300 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {copy.previewBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleRoutine('morning', !data.shop.morningRoutineEnabled)}
                    className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold ${
                      data.shop.morningRoutineEnabled
                        ? 'bg-[#16A34A] text-white'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {data.shop.morningRoutineEnabled ? copy.onLabel : copy.offLabel}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{copy.eveningTitle}</p>
                  <p className="text-xs text-slate-500">{copy.eveningDesc}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onTriggerRoutine('evening')}
                    className="min-h-[36px] rounded-lg border border-slate-300 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {copy.previewBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleRoutine('evening', !data.shop.eveningRoutineEnabled)}
                    className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold ${
                      data.shop.eveningRoutineEnabled
                        ? 'bg-[#16A34A] text-white'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {data.shop.eveningRoutineEnabled ? copy.onLabel : copy.offLabel}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Part Payment Settlement Modal */}
      {settleParty && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/45 p-4">
          <form
            onSubmit={submitPartPayment}
            className="w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">
              {copy.partPaymentBtn} · {settleParty.name}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {copy.currentBalanceLabel} ₹{settleParty.currentBalanceInr.toLocaleString('en-IN')}
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">{copy.cashReceivedLabel}</label>
                <input
                  type="number"
                  min="0"
                  value={cashAmt}
                  onChange={(e) => setCashAmt(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">{copy.upiReceivedLabel}</label>
                <input
                  type="number"
                  min="0"
                  value={upiAmt}
                  onChange={(e) => setUpiAmt(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {copy.creditNoteLabel}
                </label>
                <input
                  type="number"
                  min="0"
                  value={creditNoteAmt}
                  onChange={(e) => setCreditNoteAmt(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm"
                />
              </div>
            </div>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setSettleParty(null)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
              >
                {copy.cancelBtn}
              </button>
              <button
                type="submit"
                className="min-h-[44px] flex-1 rounded-xl bg-[#F97316] px-2 text-sm font-semibold text-white hover:bg-orange-600"
              >
                {copy.stagePaymentBtn}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
