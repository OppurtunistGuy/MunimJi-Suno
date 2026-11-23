import React, { useState } from 'react';
import { Lock, ShieldCheck, X } from 'lucide-react';
import type { UserRole } from '../shared/toolsContract';

interface PinModalProps {
  open: boolean;
  currentRole: UserRole;
  onClose: () => void;
  onSwitchRole: (targetRole: UserRole, pin: string) => Promise<void>;
}

export const PinModal: React.FC<PinModalProps> = ({
  open,
  currentRole,
  onClose,
  onSwitchRole,
}) => {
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
      setError(err instanceof Error ? err.message : 'Invalid PIN');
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
      setError(err instanceof Error ? err.message : 'Failed to switch to Staff');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#F97316]" />
            <h3 className="text-base font-bold text-slate-900">Counter Role Access</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-sm text-slate-600">
          Current mode: <strong className="text-slate-900 capitalize">{currentRole}</strong>. Staff
          helpers can add or check stock, while sales totals, transfers, and udhaar require Owner PIN
          (<span className="font-mono">1234</span>).
        </p>

        {currentRole === 'owner' ? (
          <div className="mt-5 space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={handleLockToStaff}
              className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#F97316] px-4 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              Switch Counter to Staff Mode
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Stay as Owner
            </button>
          </div>
        ) : (
          <form onSubmit={handleUnlockOwner} className="mt-4 space-y-3">
            <label className="block text-xs font-semibold text-slate-700" htmlFor="owner-pin-input">
              Enter Owner PIN (Demo: 1234)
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
              Unlock Owner Access
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
