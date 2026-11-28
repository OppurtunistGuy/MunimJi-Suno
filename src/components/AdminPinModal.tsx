import React, { useState } from 'react';
import { Lock, ShieldAlert, X } from 'lucide-react';

interface AdminPinModalProps {
  open: boolean;
  onClose: () => void;
  onVerifyPin: (pin: string) => Promise<void>;
}

export const AdminPinModal: React.FC<AdminPinModalProps> = ({ open, onClose, onVerifyPin }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await onVerifyPin(pin);
      setPin('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Galat PIN');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-label="Admin PIN Verification"
    >
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-50 text-[#F97316]">
              <Lock className="h-4 w-4" />
            </span>
            <h3 className="text-base font-bold text-slate-900">Admin Panel Access</h3>
          </div>
          <button
            type="button"
            onClick={() => {
              setPin('');
              setError(null);
              onClose();
            }}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
          Enter the 4-digit Admin PIN to inspect multi-shop plans, voice minutes, Gemini API costs,
          and IVR session logs. Default demo PIN:{' '}
          <span className="font-mono font-bold text-slate-900">1234</span>.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label htmlFor="admin-pin-input" className="block text-xs font-semibold text-slate-700">
              4-Digit Admin PIN
            </label>
            <input
              id="admin-pin-input"
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="••••"
              autoFocus
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-center font-mono text-lg tracking-[0.4em] text-slate-900 focus:border-[#F97316] focus:outline-none"
            />
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-[#DC2626]">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setPin('');
                setError(null);
                onClose();
              }}
              className="min-h-[44px] flex-1 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || pin.length < 4}
              className="min-h-[44px] flex-1 rounded-xl bg-[#F97316] text-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
            >
              {busy ? 'Verifying...' : 'Unlock Admin'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
