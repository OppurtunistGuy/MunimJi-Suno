import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Clock, X } from 'lucide-react';
import { motion } from 'motion/react';
import { UI_COPY, type AppLang } from '../lib/i18n';
import type { PendingConfirmationDTO } from '../shared/toolsContract';

interface ConfirmationDrawerProps {
  confirmation: PendingConfirmationDTO | null;
  duplicateWarning: string | null;
  busy: boolean;
  lang: AppLang;
  onConfirm: (id: string, forceDuplicate?: boolean) => Promise<void>;
  onCancel: (id: string) => Promise<void>;
  onExpired: () => void;
}

export const ConfirmationDrawer: React.FC<ConfirmationDrawerProps> = ({
  confirmation,
  duplicateWarning,
  busy,
  lang,
  onConfirm,
  onCancel,
  onExpired,
}) => {
  const copy = UI_COPY[lang].confirmationDrawer;
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    if (!confirmation) {
      setSecondsLeft(0);
      return;
    }
    const updateTimer = () => {
      const diff = Math.max(
        0,
        Math.ceil((new Date(confirmation.expiresAt).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(diff);
      if (diff <= 0) {
        onExpired();
      }
    };
    updateTimer();
    const timer = setInterval(updateTimer, 500);
    return () => clearInterval(timer);
  }, [confirmation, onExpired]);

  if (!confirmation || secondsLeft <= 0) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      className="fixed inset-x-0 bottom-0 z-50 border-t border-[#E5E7EB] bg-white p-4 shadow-2xl lg:inset-x-auto lg:right-6 lg:bottom-6 lg:w-[440px] lg:rounded-2xl lg:border"
      role="dialog"
      aria-label={copy.dialogAria}
    >
      <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300 lg:hidden" />

      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-amber-700">
            {copy.readbackRequired} · <span className="font-mono tabular-nums">{secondsLeft}s</span> {copy.leftLabel}
          </p>
          <h3 className="mt-1 text-base font-bold text-slate-900">{confirmation.summaryHinglish}</h3>
        </div>
        <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-amber-700 tabular-nums shrink-0">
          <Clock className="h-3.5 w-3.5" />
          {secondsLeft}s
        </span>
      </div>

      <p className="mt-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
        “{confirmation.spokenReadback}”
      </p>

      {duplicateWarning && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">{copy.duplicateTitle}</p>
            <p className="mt-0.5">{duplicateWarning}</p>
          </div>
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => onCancel(confirmation.id)}
          className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 text-sm font-semibold text-slate-700 transition-transform active:scale-[0.98] hover:bg-slate-50 disabled:opacity-50"
        >
          <X className="h-4 w-4 shrink-0" />
          <span>{copy.cancelBtn}</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onConfirm(confirmation.id, Boolean(duplicateWarning))}
          className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#F97316] px-4 text-sm font-semibold text-white transition-transform active:scale-[0.98] hover:bg-orange-600 disabled:opacity-50"
        >
          <Check className="h-4 w-4 shrink-0" />
          <span>{duplicateWarning ? copy.confirmDuplicateBtn : copy.confirmBtn}</span>
        </button>
      </div>
    </motion.div>
  );
};
