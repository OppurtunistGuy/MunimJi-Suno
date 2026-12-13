import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellRing,
  Check,
  Clock,
  Copy,
  History,
  KeyRound,
  Lock,
  ShieldAlert,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import {
  getApprovalNotificationPermission,
  requestApprovalNotificationPermission,
  type PushPermissionState,
} from '../lib/delegationNotifications';
import {
  DELEGATION_DURATION_PRESETS,
  formatRemainingGrantTime,
  isGrantExpired,
} from '../shared/delegationPolicy';
import type { DelegationGrantDTO } from '../shared/toolsContract';

interface DelegationManagerModalProps {
  open: boolean;
  shopName: string;
  grants: DelegationGrantDTO[];
  isJuryMode?: boolean;
  onClose: () => void;
  onCreateGrant: (input: {
    delegateName: string;
    scopeNote: string;
    durationHours: number;
  }) => Promise<DelegationGrantDTO>;
  onRevokeGrant: (grant: DelegationGrantDTO) => Promise<void>;
  onOpenHistory: () => void;
  onSimulateDelegateSession?: (grant?: DelegationGrantDTO) => Promise<void>;
  onSimulateOverdue2h?: () => Promise<void>;
}

export const DelegationManagerModal: React.FC<DelegationManagerModalProps> = ({
  open,
  shopName,
  grants,
  isJuryMode = false,
  onClose,
  onCreateGrant,
  onRevokeGrant,
  onOpenHistory,
  onSimulateDelegateSession,
  onSimulateOverdue2h,
}) => {
  const [delegateName, setDelegateName] = useState('');
  const [scopeNote, setScopeNote] = useState('Counter & stock proposals during owner absence');
  const [durationMode, setDurationMode] = useState<'preset' | 'custom'>('preset');
  const [durationHours, setDurationHours] = useState<number>(8);
  const [customExpiryLocal, setCustomExpiryLocal] = useState('');
  const [busy, setBusy] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [latestCreated, setLatestCreated] = useState<DelegationGrantDTO | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [pushState, setPushState] = useState<PushPermissionState>(() =>
    getApprovalNotificationPermission()
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!open) return;
    setPushState(getApprovalNotificationPermission());
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [open]);

  if (!open) return null;

  const computeEffectiveHours = (): number => {
    if (durationMode === 'preset') {
      return durationHours;
    }
    const targetMs = new Date(customExpiryLocal).getTime();
    if (!customExpiryLocal || Number.isNaN(targetMs)) {
      throw new Error('Pick a valid finite expiry date & time.');
    }
    const diffHours = (targetMs - Date.now()) / 3_600_000;
    if (diffHours < 0.25) {
      throw new Error('Expiry must be at least 15 minutes in the future.');
    }
    if (diffHours > 720) {
      throw new Error('Delegation access is time-bound and cannot exceed 30 days.');
    }
    return Number(diffHours.toFixed(2));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const hours = computeEffectiveHours();
      const created = await onCreateGrant({
        delegateName,
        scopeNote,
        durationHours: hours,
      });
      setLatestCreated(created);
      setDelegateName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate delegation access.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 2000);
    } catch {
      setCopiedCode(null);
    }
  };

  const handleEnablePush = async () => {
    const res = await requestApprovalNotificationPermission();
    setPushState(res);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-label="Temporary Delegation & Approvals"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-slate-900">
              Temporary Delegate Access
            </h2>
            <p className="truncate text-xs text-slate-500">
              {shopName} · Time-bound scoped access (Hisab permanently hidden)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close delegation manager"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E5E7EB] text-slate-600 hover:bg-[#FAF9F6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {/* Permanent Boundary Guarantee */}
          <div className="flex items-start gap-2.5 rounded-xl border border-orange-200 bg-orange-50/70 p-3 text-xs text-slate-800">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#F97316]" />
            <div className="space-y-0.5">
              <p className="font-bold text-slate-900">
                Owner-Only Protections Always Enforced
              </p>
              <p className="text-[11px] leading-relaxed text-slate-700">
                Delegates sign in with their own Google account + invite code, never see Udhaar/Hisab balances or numeric report values, and every stock/sale action waits for your 1-tap approval.
              </p>
            </div>
          </div>

          {/* Browser Push Notification Enablement */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              {pushState === 'granted' ? (
                <BellRing className="h-4 w-4 shrink-0 text-[#16A34A]" />
              ) : (
                <Bell className="h-4 w-4 shrink-0 text-[#F97316]" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900">
                  Instant Approval Push Alerts
                </p>
                <p className="text-[11px] text-slate-500">
                  {pushState === 'granted'
                    ? 'Active: alerts on new proposals & 2h overdue reminders.'
                    : pushState === 'denied'
                    ? 'Blocked in browser settings (in-app floating card stays active).'
                    : 'Enable browser alerts so pending proposals notify you outside the tab.'}
                </p>
              </div>
            </div>
            {pushState !== 'granted' && pushState !== 'unsupported' && (
              <button
                type="button"
                onClick={() => void handleEnablePush()}
                className="min-h-[38px] shrink-0 rounded-xl border border-[#F97316] bg-white px-3 text-xs font-bold text-[#F97316] hover:bg-orange-50"
              >
                Enable Push
              </button>
            )}
          </div>

          {/* Create Finite Time-Bound Grant Form */}
          <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-[#E5E7EB] bg-white p-4">
            <div className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-[#F97316]" />
              <h3 className="text-sm font-bold text-slate-900">Grant Finite Temporary Access</h3>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Trusted Person Name
                </label>
                <input
                  type="text"
                  value={delegateName}
                  onChange={(e) => setDelegateName(e.target.value)}
                  placeholder="e.g. Ramesh (Branch Head)"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 text-sm text-slate-900 focus:border-[#F97316] focus:bg-white focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Scope Note
                </label>
                <input
                  type="text"
                  value={scopeNote}
                  onChange={(e) => setScopeNote(e.target.value)}
                  placeholder="Shift or branch responsibility"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 text-xs text-slate-900 focus:border-[#F97316] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  Auto-Expiry Duration (Never Indefinite)
                </label>
                <div className="flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-[#FAF9F6] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setDurationMode('preset')}
                    className={`rounded-md px-2 py-1 font-semibold ${
                      durationMode === 'preset' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                    }`}
                  >
                    Preset
                  </button>
                  <button
                    type="button"
                    onClick={() => setDurationMode('custom')}
                    className={`rounded-md px-2 py-1 font-semibold ${
                      durationMode === 'custom' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                    }`}
                  >
                    Custom Expiry
                  </button>
                </div>
              </div>

              {durationMode === 'preset' ? (
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {DELEGATION_DURATION_PRESETS.map((preset) => (
                    <button
                      key={preset.hours}
                      type="button"
                      onClick={() => setDurationHours(preset.hours)}
                      className={`min-h-[40px] rounded-xl border px-2.5 text-xs font-semibold transition-all ${
                        durationHours === preset.hours
                          ? 'border-[#F97316] bg-orange-50 text-[#F97316]'
                          : 'border-[#E5E7EB] bg-[#FAF9F6] text-slate-700 hover:bg-white'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              ) : (
                <input
                  type="datetime-local"
                  value={customExpiryLocal}
                  onChange={(e) => setCustomExpiryLocal(e.target.value)}
                  className="mt-2 min-h-[44px] w-full rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 text-xs text-slate-900 focus:border-[#F97316] focus:bg-white focus:outline-none"
                />
              )}
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-[#DC2626]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy || !delegateName.trim()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#F97316] px-4 text-xs font-bold text-white transition-transform active:scale-[0.98] hover:bg-orange-600 disabled:opacity-50"
            >
              <KeyRound className="h-4 w-4" />
              <span>{busy ? 'Generating Scoped Code...' : 'Create Time-Bound Delegate Code'}</span>
            </button>
          </form>

          {/* Newly Created Invite Code Highlight */}
          {latestCreated && (
            <div className="rounded-xl border border-green-300 bg-green-50 p-3.5">
              <p className="text-xs font-bold text-[#16A34A]">
                Delegate Code Ready for {latestCreated.delegateName}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-700">
                Share this one-time scoped code. They must sign in with their own Google account.
              </p>
              <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-green-200 bg-white px-3 py-2">
                <span className="font-mono text-base font-extrabold tracking-widest text-slate-900">
                  {latestCreated.inviteCode}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy(latestCreated.inviteCode)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-[#FAF9F6] px-2.5 text-xs font-semibold text-slate-800 hover:bg-white"
                >
                  {copiedCode === latestCreated.inviteCode ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Jury UAT Interactive Simulation Helpers */}
          {isJuryMode && (onSimulateDelegateSession || onSimulateOverdue2h) && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[#F97316]" />
                <p className="text-xs font-bold text-slate-900">UAT Delegation Simulation</p>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-600">
                Preview the delegate experience or test the 2-hour pending reminder alert in one tap.
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {onSimulateDelegateSession && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      void onSimulateDelegateSession(grants.find((g) => !isGrantExpired(g, nowMs)));
                    }}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-xl bg-[#0F172A] px-3 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    Switch to Delegate View
                  </button>
                )}
                {onSimulateOverdue2h && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      void onSimulateOverdue2h();
                    }}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-xl border border-red-200 bg-white px-3 text-xs font-bold text-[#DC2626] hover:bg-red-50"
                  >
                    Simulate 2h Overdue Alert
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Existing Grants List */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Delegated Access Grants ({grants.length})
              </h3>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenHistory();
                }}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#F97316] hover:underline"
              >
                <History className="h-3.5 w-3.5" />
                <span>Open Change History</span>
              </button>
            </div>

            {grants.length === 0 ? (
              <p className="mt-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-4 text-center text-xs text-slate-500">
                No temporary delegation grants created for this store yet.
              </p>
            ) : (
              <div className="mt-2 space-y-2">
                {grants.map((g) => {
                  const expired = isGrantExpired(g, nowMs);
                  const remaining = formatRemainingGrantTime(g.expiresAtMs, nowMs);
                  const statusLabel =
                    g.status === 'revoked'
                      ? 'Revoked'
                      : expired
                      ? 'Expired'
                      : g.status === 'active'
                      ? 'Active'
                      : 'Pending Claim';

                  return (
                    <div
                      key={g.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-3 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900">{g.delegateName}</span>
                          <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700 border border-[#E5E7EB]">
                            {g.inviteCode}
                          </span>
                          <span
                            className={`text-[11px] font-bold ${
                              g.status === 'revoked' || expired
                                ? 'text-[#DC2626]'
                                : g.status === 'active'
                                ? 'text-[#16A34A]'
                                : 'text-[#F97316]'
                            }`}
                          >
                            {statusLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">
                          {g.delegateEmail ? `${g.delegateEmail} · ` : 'Unclaimed · '}
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Clock className="inline h-3 w-3" /> {remaining}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopy(g.inviteCode)}
                          aria-label={`Copy ${g.inviteCode}`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-slate-700 hover:bg-slate-50"
                        >
                          {copiedCode === g.inviteCode ? (
                            <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {!expired && g.status !== 'revoked' && (
                          <button
                            type="button"
                            disabled={revokingId === g.id}
                            onClick={async () => {
                              setRevokingId(g.id);
                              try {
                                await onRevokeGrant(g);
                              } finally {
                                setRevokingId(null);
                              }
                            }}
                            className="min-h-[36px] rounded-lg border border-red-200 bg-white px-2.5 text-[11px] font-bold text-[#DC2626] hover:bg-red-50 disabled:opacity-50"
                          >
                            {revokingId === g.id ? 'Revoking...' : 'Revoke'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
