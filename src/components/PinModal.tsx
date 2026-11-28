import React, { useState } from 'react';
import { Lock, ShieldCheck, X } from 'lucide-react';
import { UI_COPY, type AppLang } from '../lib/i18n';
import type { UserRole } from '../shared/toolsContract';

interface PinModalProps {
  open: boolean;
  currentRole: UserRole;
  lang: AppLang;
  onClose: () => void;
  onSwitchRole: (targetRole: UserRole, pin: string) => Promise<void>;
}

export const PinModal: React.FC<PinModalProps> = ({
  open,
  currentRole,
  lang,
  onClose,
  onSwitchRole,
}) => {
  const copy = UI_COPY[lang].pinModal;
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleUnlockOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await onSwitchRole('owner', pin);
      setPin('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.invalidPin);
    } finally {
      setBusy(false);
    }
  };

  const handleLockToStaff = async () => {
    setError(null);
    setBusy(true);
    try {
      await onSwitchRole('staff', '0000');
      setPin('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.switchFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
      <div className="w-full max-w-sm rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#F97316]" />
            <h3 className="text-base font-bold text-slate-900">{copy.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label={copy.closeAria}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          {copy.currentModePrefix}{' '}
          <strong className="text-slate-900">
            {currentRole === 'owner' ? copy.ownerName : copy.staffName}
          </strong>
          . {copy.descBody}
        </p>

        {currentRole === 'owner' ? (
          <div className="mt-5 space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={handleLockToStaff}
              className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#F97316] px-4 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
            >
              <Lock className="h-4 w-4 shrink-0" />
              <span>{copy.switchToStaffBtn}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              {copy.stayOwnerBtn}
            </button>
          </div>
        ) : (
          <form onSubmit={handleUnlockOwner} className="mt-4 space-y-3">
            <label className="block text-xs font-semibold text-slate-700" htmlFor="owner-pin-input">
              {copy.enterPinLabel}
            </label>
            <input
              id="owner-pin-input"
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="••••"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 font-mono text-base tracking-widest text-slate-900 focus:border-slate-900 focus:outline-none"
              autoFocus
            />
            {error && <p className="text-xs font-medium text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={busy || !pin}
              className="w-full min-h-[44px] rounded-xl bg-[#F97316] text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
            >
              {copy.unlockBtn}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
