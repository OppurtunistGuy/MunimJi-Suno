import React, { useMemo } from 'react';
import { CheckCircle2, Clock, History, RotateCcw, ShieldAlert } from 'lucide-react';
import { formatClockTime } from '../lib/formatters';
import { UI_COPY, type AppLang } from '../lib/i18n';
import { getRuntimeMessages } from '../shared/localizedRuntimeMessages';
import type { AbuseAuditEventDTO, ShopBootstrapDTO, VoiceLogRowDTO } from '../shared/toolsContract';

interface VoiceLogsViewProps {
  data: ShopBootstrapDTO;
  lang: AppLang;
  abuseAuditLogs?: AbuseAuditEventDTO[];
  onUndoTx: (txId: string) => Promise<void>;
  onSimulateWhatsappUndo: () => Promise<void>;
  delegationPanelSlot?: React.ReactNode;
}

interface TimelineEntry {
  key: string;
  summaryLine: string;
  isPositive: boolean;
  isTransfer: boolean;
  isUndoReversal: boolean;
  syncedToSheet: boolean;
  canUndo: boolean;
  undoTxId: string;
}

function buildTimelineEntries(rows: VoiceLogRowDTO[]): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  const consumed = new Set<string>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (consumed.has(row.txId)) continue;

    if (row.transferGroupId) {
      const peer = rows.find(
        (candidate) =>
          candidate.txId !== row.txId &&
          !consumed.has(candidate.txId) &&
          candidate.transferGroupId === row.transferGroupId
      );

      if (peer) {
        consumed.add(row.txId);
        consumed.add(peer.txId);
        const outRow = row.deltaQty < 0 ? row : peer;
        const inRow = row.deltaQty >= 0 ? row : peer;
        const timeStr = formatClockTime(inRow.createdAt);

        entries.push({
          key: row.transferGroupId,
          summaryLine: `${inRow.skuName} · ${outRow.locationName} → ${inRow.locationName} · +${Math.abs(
            inRow.spokenQty
          )} ${inRow.unit} · ${timeStr}`,
          isPositive: true,
          isTransfer: true,
          isUndoReversal: false,
          syncedToSheet: outRow.syncedToSheet && inRow.syncedToSheet,
          canUndo: outRow.canUndo || inRow.canUndo,
          undoTxId: inRow.txId,
        });
        continue;
      }
    }

    consumed.add(row.txId);
    const isPositive = row.deltaQty >= 0;
    const sign = isPositive ? '+' : '-';
    const timeStr = formatClockTime(row.createdAt);

    entries.push({
      key: row.txId,
      summaryLine: `${row.skuName} · ${row.locationName} · ${sign}${Math.abs(row.spokenQty)} ${
        row.unit
      } · ${timeStr}`,
      isPositive,
      isTransfer: row.actionType.includes('transfer'),
      isUndoReversal: row.actionType === 'undo_reversal',
      syncedToSheet: row.syncedToSheet,
      canUndo: row.canUndo,
      undoTxId: row.txId,
    });
  }

  return entries;
}

export const VoiceLogsView: React.FC<VoiceLogsViewProps> = ({
  data,
  lang,
  abuseAuditLogs = [],
  onUndoTx,
  onSimulateWhatsappUndo,
  delegationPanelSlot = null,
}) => {
  const isDelegate = data.user.activeRole === 'delegate';
  const copy = UI_COPY[lang].logs;
  const rm = getRuntimeMessages(lang);
  const timeline = useMemo(() => buildTimelineEntries(data.voiceLogs), [data.voiceLogs]);

  return (
    <div className="space-y-4">
      {delegationPanelSlot}

      {!isDelegate && (
      <section className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <History className="h-5 w-5 shrink-0 text-[#F97316]" />
              <h2 className="text-lg font-bold text-slate-900">{copy.title}</h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{copy.subtitle}</p>
          </div>

          {import.meta.env.DEV && (
            <button
              type="button"
              onClick={onSimulateWhatsappUndo}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{copy.simulateUndo}</span>
            </button>
          )}
        </div>

        <div className="mt-4">
          {timeline.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500">{copy.emptyState}</p>
          ) : (
            <ul className="relative space-y-3 border-l-2 border-slate-100 pl-4">
              {timeline.map((item) => (
                <li
                  key={item.key}
                  className="relative flex items-start justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-3"
                >
                  {/* Timeline Dot */}
                  <span
                    className={`absolute top-4 -left-[22px] h-2.5 w-2.5 rounded-full ring-4 ring-white ${
                      item.isUndoReversal
                        ? 'bg-slate-400'
                        : item.isTransfer
                        ? 'bg-[#F97316]'
                        : item.isPositive
                        ? 'bg-[#16A34A]'
                        : 'bg-[#DC2626]'
                    }`}
                  />

                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium leading-snug text-slate-900 break-words">
                      {item.summaryLine}
                    </p>
                    {item.isUndoReversal && (
                      <span className="mt-1 inline-block text-[11px] font-semibold text-slate-500">
                        {copy.revertedTag}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.syncedToSheet ? (
                      <span
                        title={copy.syncedLabel}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#16A34A]"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                      </span>
                    ) : (
                      <span
                        title={copy.pendingLabel}
                        className="inline-flex items-center gap-1 text-xs font-medium text-amber-600"
                      >
                        <Clock className="h-4 w-4" />
                      </span>
                    )}

                    {item.canUndo && (
                      <button
                        type="button"
                        onClick={() => onUndoTx(item.undoTxId)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 text-xs font-semibold text-[#DC2626] hover:bg-red-50"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>{copy.undoBtn}</span>
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      )}

      <section className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#DC2626]" />
            <h3 className="text-sm font-bold text-slate-900">
              Respectful Language &amp; Safety Audit ({abuseAuditLogs.length})
            </h3>
          </div>
          <span className="text-[11px] font-medium text-slate-500">Multilingual Guardrail</span>
        </div>

        {abuseAuditLogs.length === 0 ? (
          <p className="py-5 text-center text-xs text-slate-500">
            {rm.logsNoAbuseRecorded}
          </p>
        ) : (
          <ul className="mt-3 space-y-2.5">
            {abuseAuditLogs.map((ev) => (
              <li
                key={ev.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-red-200 bg-red-50/50 p-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-mono font-semibold text-slate-900 break-words">
                    {ev.maskedSnippet}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-600">
                    Category: <strong className="text-[#DC2626]">{ev.matchedCategory}</strong> ·{' '}
                    <span className="capitalize">{ev.actorRole}</span> · {ev.language.toUpperCase()} ·{' '}
                    {ev.source}
                  </p>
                </div>
                <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums shrink-0">
                  {formatClockTime(ev.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
