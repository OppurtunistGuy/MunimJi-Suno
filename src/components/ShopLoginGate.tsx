import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  LogOut,
  ShieldAlert,
  Store,
} from 'lucide-react';
import { motion } from 'motion/react';
import { UI_COPY, type AppLang } from '../lib/i18n';
import { ADMIN_PLAN_CONFIG, type StoreOptionDTO } from '../shared/toolsContract';

interface ShopLoginGateProps {
  currentShopId: string;
  availableShops: StoreOptionDTO[];
  userEmail: string;
  lang: AppLang;
  onActivateInvite: (input: { inviteCode: string; ownerContact: string }) => Promise<void>;
  onSwitchShop: (shopId: string) => Promise<void>;
  onBackToShop: () => void;
  onSignOut: () => void;
  delegationEnabled?: boolean;
  onOpenDelegateInvite?: () => void;
}

export const ShopLoginGate: React.FC<ShopLoginGateProps> = ({
  currentShopId,
  availableShops,
  userEmail,
  lang,
  onActivateInvite,
  onSwitchShop,
  onBackToShop,
  onSignOut,
  delegationEnabled = false,
  onOpenDelegateInvite,
}) => {
  const copy = UI_COPY[lang].shopLogin;
  const [ownerContact, setOwnerContact] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmitInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await onActivateInvite({ inviteCode, ownerContact });
      setInviteCode('');
      setOwnerContact('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invite activation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSelectShop = async (shopId: string) => {
    setError(null);
    setSwitchingId(shopId);
    try {
      await onSwitchShop(shopId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to switch shop.');
    } finally {
      setSwitchingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-slate-900">
      {/* Dark Slate Header (Prompt 3) */}
      <header className="border-b border-slate-800 bg-[#0F172A] text-white">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F97316] text-white">
              <Store className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-extrabold tracking-tight sm:text-base">
                {copy.headerTitle}
              </h1>
              <p className="hidden truncate text-[11px] text-slate-400 sm:block">
                {copy.signedInAs(userEmail)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onBackToShop}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 text-xs font-semibold text-white transition-transform active:scale-[0.98] hover:bg-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-[#F97316]" />
              <span>{copy.backToShop}</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-700 px-3 text-xs font-semibold text-slate-300 transition-transform active:scale-[0.98] hover:bg-slate-800 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{copy.signOut}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="grid grid-cols-1 gap-6 lg:grid-cols-12"
        >
          {/* Left: Invite Code Onboarding Card */}
          <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:p-6 lg:col-span-6">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-[#F97316]">
                <KeyRound className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900">{copy.inviteTitle}</h2>
                <p className="text-xs text-slate-500">{copy.inviteSub}</p>
              </div>
            </div>

            <form onSubmit={handleSubmitInvite} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="invite-owner-contact"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.ownerContactLabel}
                </label>
                <input
                  id="invite-owner-contact"
                  type="text"
                  value={ownerContact}
                  onChange={(e) => setOwnerContact(e.target.value)}
                  placeholder={copy.ownerContactPlaceholder}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#F97316] focus:bg-white focus:outline-none"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="invite-code-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.inviteCodeLabel}
                </label>
                <input
                  id="invite-code-input"
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="VM-7492"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3.5 font-mono text-base font-bold tracking-widest text-slate-900 placeholder:text-slate-400 focus:border-[#F97316] focus:bg-white focus:outline-none"
                  required
                />
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={busy || !inviteCode.trim() || !ownerContact.trim()}
                className="flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#F97316] px-4 text-sm font-semibold text-white transition-transform active:scale-[0.98] hover:bg-orange-600 disabled:opacity-50"
              >
                {busy ? copy.activatingBtn : copy.activateBtn}
              </button>
            </form>

            {delegationEnabled && onOpenDelegateInvite && (
              <div className="mt-4 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={onOpenDelegateInvite}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#0F172A] bg-[#FAF9F6] px-4 text-xs font-bold text-slate-900 transition-transform active:scale-[0.98] hover:bg-slate-100"
                >
                  <KeyRound className="h-4 w-4 text-[#F97316]" />
                  <span>Have a Temporary Delegate Code? Claim Scoped Access</span>
                </button>
              </div>
            )}
          </section>

          {/* Right: Isolated Shops Switcher */}
          <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:p-6 lg:col-span-6">
            <h2 className="text-base font-bold text-slate-900">
              {copy.workspacesTitle(availableShops.length)}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">{copy.workspacesSub}</p>

            <div className="mt-4 space-y-2.5">
              {availableShops.map((shop) => {
                const isActive = shop.shopId === currentShopId;
                const isBusy = switchingId === shop.shopId;
                return (
                  <button
                    key={shop.shopId}
                    type="button"
                    disabled={Boolean(switchingId)}
                    onClick={() => void handleSelectShop(shop.shopId)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-all active:scale-[0.99] ${
                      isActive
                        ? 'border-[#F97316] bg-orange-50/60'
                        : 'border-[#E5E7EB] bg-[#FAF9F6] hover:border-slate-300 hover:bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-bold text-slate-900">
                          {shop.name}
                        </span>
                        {isActive && (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A34A]" />
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {shop.city} · {ADMIN_PLAN_CONFIG[shop.planTier].badgeText}
                        {shop.status === 'paused' ? ` · ${copy.pausedTag}` : ''}
                      </p>
                    </div>

                    <span
                      className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                        isActive
                          ? 'bg-[#F97316] text-white'
                          : 'border border-[#E5E7EB] bg-white text-slate-700'
                      }`}
                    >
                      {isBusy ? copy.openingBtn : isActive ? copy.activeBadge : copy.openShopBtn}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </motion.div>
      </main>
    </div>
  );
};
