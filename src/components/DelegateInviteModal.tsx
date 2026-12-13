import React, { useState } from 'react';
import { KeyRound, Lock, ShieldAlert, UserCheck, X } from 'lucide-react';
import { normalizeDelegationInviteCode } from '../shared/delegationPolicy';

interface DelegateInviteModalProps {
  open: boolean;
  isJuryMode?: boolean;
  signedInEmail?: string | null;
  onClose: () => void;
  onRedeem: (inviteCode: string) => Promise<void>;
}

export const DelegateInviteModal: React.FC<DelegateInviteModalProps> = ({
  open,
  isJuryMode = false,
  signedInEmail = null,
  onClose,
  onRedeem,
}) => {
  const [inviteCode, setInviteCode] = useState(isJuryMode ? 'DLG-UAT8HR' : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await onRedeem(normalizeDelegationInviteCode(inviteCode));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not activate delegate invite code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
      role="dialog"
      aria-label="Activate Delegate Access"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 text-[#F97316]">
              <UserCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Trusted Delegate Sign-In
              </h2>
              <p className="text-xs text-slate-500">
                Scoped, temporary shop access via owner invite code
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close delegate sign-in"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E5E7EB] text-slate-500 hover:bg-[#FAF9F6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-3 text-[11px] text-slate-600">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F97316]" />
          <p className="leading-relaxed">
            Access expires automatically at the end of the owner&apos;s scheduled window. Udhaar/Hisab is permanently hidden, and stock or sale updates require owner approval.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="delegate-invite-code"
              className="block text-xs font-semibold text-slate-700"
            >
              Delegation Invite Code
            </label>
            <div className="relative mt-1.5">
              <KeyRound className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-slate-400" />
              <input
                id="delegate-invite-code"
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="DLG-XXXXXX"
                className="min-h-[46px] w-full rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] pr-3.5 pl-10 font-mono text-base font-bold tracking-widest text-slate-900 placeholder:text-slate-400 focus:border-[#F97316] focus:bg-white focus:outline-none"
                required
              />
            </div>
          </div>

          {signedInEmail && !isJuryMode && (
            <p className="text-[11px] text-slate-500">
              Currently signed in as <strong className="text-slate-800">{signedInEmail}</strong> (must be the delegate&apos;s Google account, not the owner).
            </p>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-[#DC2626]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy || !inviteCode.trim()}
            className="flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#F97316] px-4 text-sm font-bold text-white transition-transform active:scale-[0.98] hover:bg-orange-600 disabled:opacity-50"
          >
            {busy
              ? 'Verifying Scoped Access...'
              : isJuryMode
              ? 'Activate Delegate Sandbox'
              : signedInEmail
              ? 'Activate Scoped Delegate Access'
              : 'Sign in with Google & Activate'}
          </button>
        </form>
      </div>
    </div>
  );
};
