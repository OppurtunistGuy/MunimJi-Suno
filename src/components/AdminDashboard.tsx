import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  Headphones,
  IndianRupee,
  KeyRound,
  MessageCircle,
  PauseCircle,
  PlayCircle,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Store,
  Wrench,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { formatClockTime, formatFriendlyDate } from '../lib/formatters';
import { createSynthesizedVoiceSampleWavUrl } from '../lib/liveAudio';
import {
  ADMIN_PLAN_CONFIG,
  type AbuseAuditEventDTO,
  type AdminPlanTier,
  type AdminShopDTO,
  type AdminShopStatus,
  type IvrLogDTO,
  type ShopInviteDTO,
} from '../shared/toolsContract';
import { RevenueEstimatorView } from './RevenueEstimatorView';

type AdminTab = 'overview' | 'plans' | 'ivr' | 'estimator';

interface AdminDashboardProps {
  shops: AdminShopDTO[];
  ivrLogs: IvrLogDTO[];
  invites: ShopInviteDTO[];
  abuseAuditLogs?: AbuseAuditEventDTO[];
  loading: boolean;
  onExitAdmin: () => void;
  onChangePlan: (tenantId: string, planTier: AdminPlanTier) => Promise<void>;
  onToggleStatus: (tenantId: string, nextStatus: AdminShopStatus) => Promise<void>;
  onCreateInvite: (input: {
    shopName: string;
    ownerContact: string;
    planTier: AdminPlanTier;
  }) => Promise<ShopInviteDTO>;
}

function formatDuration(sec: number): string {
  const clean = Math.max(0, Math.round(sec));
  const m = Math.floor(clean / 60);
  const s = clean % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function getPlanBadgeClass(tier: AdminPlanTier): string {
  if (tier === 'pro') return 'border-orange-200 bg-orange-50 text-[#F97316]';
  if (tier === 'starter') return 'border-slate-300 bg-slate-100 text-slate-800';
  return 'border-slate-200 bg-white text-slate-600';
}

function buildInviteWhatsappUrl(invite: ShopInviteDTO): string {
  const text = `Namaste! Welcome to Munim Ji - by Team Sakhi Speaks product by Thinkable & Co (${invite.shopName}). Aapka 48-hour Invite Code: ${invite.inviteCode} (${ADMIN_PLAN_CONFIG[invite.planTier].label} plan). App open karke Settings -> Switch Shop / Invite Code mein enter karein.`;
  const digits = invite.ownerContact.replace(/\D/g, '');
  if (digits.length >= 10 && !invite.ownerContact.includes('@')) {
    const waNum = digits.length === 10 ? `91${digits}` : digits;
    return `https://wa.me/${waNum}?text=${encodeURIComponent(text)}`;
  }
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  shops,
  ivrLogs,
  invites,
  abuseAuditLogs = [],
  loading,
  onExitAdmin,
  onChangePlan,
  onToggleStatus,
  onCreateInvite,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [busyTenantId, setBusyTenantId] = useState<string | null>(null);
  const [guardrailFilter, setGuardrailFilter] = useState<
    'all' | 'normal' | 'out_of_scope_refused' | 'abusive_blocked'
  >('all');
  const [languageFilter, setLanguageFilter] = useState<string>('all');
  const [selectedLog, setSelectedLog] = useState<IvrLogDTO | null>(null);
  const [synthesizedAudioUrl, setSynthesizedAudioUrl] = useState<string | null>(null);

  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteShopName, setInviteShopName] = useState('');
  const [inviteContact, setInviteContact] = useState('');
  const [invitePlanTier, setInvitePlanTier] = useState<AdminPlanTier>('starter');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [createdInvite, setCreatedInvite] = useState<ShopInviteDTO | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedLog || selectedLog.audioDataUrl) {
      setSynthesizedAudioUrl(null);
      return;
    }
    const seed = selectedLog.id
      .split('')
      .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const url = createSynthesizedVoiceSampleWavUrl(selectedLog.durationSeconds, seed);
    setSynthesizedAudioUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedLog]);

  const metrics = useMemo(() => {
    const activeShops = shops.filter((s) => s.status === 'active');
    const totalVoiceMinutes = shops.reduce((sum, s) => sum + Number(s.voiceMinutesUsed || 0), 0);
    const totalApiCostInr = shops.reduce((sum, s) => sum + Number(s.estimatedApiCostInr || 0), 0);
    const mrrInr = activeShops.reduce((sum, s) => sum + Number(s.planPriceInr || 0), 0);
    const highUsageShops = shops
      .map((s) => {
        const pct = s.voiceMinutesLimit > 0 ? (s.voiceMinutesUsed / s.voiceMinutesLimit) * 100 : 0;
        return { ...s, usagePct: pct };
      })
      .filter((s) => s.usagePct >= 80)
      .sort((a, b) => b.usagePct - a.usagePct);

    return {
      activeCount: activeShops.length,
      totalShopsCount: shops.length,
      totalVoiceMinutes: Number(totalVoiceMinutes.toFixed(1)),
      totalApiCostInr: Math.round(totalApiCostInr),
      mrrInr: Math.round(mrrInr),
      highUsageShops,
    };
  }, [shops]);

  const availableLanguages = useMemo(() => {
    const set = new Set(ivrLogs.map((l) => l.language).filter(Boolean));
    return ['all', ...Array.from(set)];
  }, [ivrLogs]);

  const filteredLogs = useMemo(() => {
    return ivrLogs.filter((log) => {
      if (guardrailFilter !== 'all' && log.guardrailStatus !== guardrailFilter) return false;
      if (languageFilter !== 'all' && log.language !== languageFilter) return false;
      return true;
    });
  }, [ivrLogs, guardrailFilter, languageFilter]);

  const handlePlanSelect = async (tenantId: string, tier: AdminPlanTier) => {
    setBusyTenantId(tenantId);
    try {
      await onChangePlan(tenantId, tier);
    } finally {
      setBusyTenantId(null);
    }
  };

  const handleStatusToggle = async (shop: AdminShopDTO) => {
    const nextStatus: AdminShopStatus = shop.status === 'active' ? 'paused' : 'active';
    setBusyTenantId(shop.tenantShopId);
    try {
      await onToggleStatus(shop.tenantShopId, nextStatus);
    } finally {
      setBusyTenantId(null);
    }
  };

  const handleCopyInviteCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => {
        setCopiedCode((curr) => (curr === code ? null : curr));
      }, 2500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError(null);
    setInviteBusy(true);
    try {
      const invite = await onCreateInvite({
        shopName: inviteShopName,
        ownerContact: inviteContact,
        planTier: invitePlanTier,
      });
      setCreatedInvite(invite);
      setInviteShopName('');
      setInviteContact('');
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Failed to create invite');
    } finally {
      setInviteBusy(false);
    }
  };

  const closeInviteModal = () => {
    setInviteModalOpen(false);
    setCreatedInvite(null);
    setInviteError(null);
  };

  const drawerAudioSrc = selectedLog
    ? selectedLog.audioDataUrl || synthesizedAudioUrl || undefined
    : undefined;

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-slate-900">
      {/* Dark Slate Operator Header (Prompt 3) */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0F172A] text-white">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F97316] text-white">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-extrabold tracking-tight text-white sm:text-base">
                Munim Ji - by Team Sakhi Speaks product by Thinkable &amp; Co
              </h1>
              <p className="hidden text-[11px] text-slate-400 sm:block">
                Admin Panel · Multi-shop quota monitoring, SaaS estimator &amp; IVR session audit
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onExitAdmin}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 text-xs font-semibold text-white transition-transform active:scale-[0.98] hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4 text-[#F97316]" />
            <span>Back to Shop App</span>
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-7xl items-center gap-2 overflow-x-auto border-t border-slate-800 px-4 py-2 sm:px-6">
          {[
            { id: 'overview' as const, label: 'Overview' },
            { id: 'plans' as const, label: 'Plans & Usage' },
            { id: 'ivr' as const, label: `IVR Logs (${ivrLogs.length})` },
            { id: 'estimator' as const, label: 'Revenue & Estimator' },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-xl px-4 text-xs font-semibold transition-all active:scale-[0.98] ${
                  active
                    ? 'bg-[#F97316] text-white shadow-2xs'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6">
        {loading ? (
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-10 text-center text-sm text-slate-500">
            Loading multi-shop usage and IVR audit logs...
          </div>
        ) : (
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            {/* OVERVIEW TAB */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 transition-transform duration-150 hover:-translate-y-0.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                      <span>Total Active Shops</span>
                      <Store className="h-4 w-4 text-[#F97316]" />
                    </div>
                    <p className="mt-3 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                      {metrics.activeCount}{' '}
                      <span className="text-sm font-medium text-slate-400">
                        / {metrics.totalShopsCount}
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-slate-500">Stores live on Munim Ji</p>
                  </div>

                  <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 transition-transform duration-150 hover:-translate-y-0.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                      <span>Total Voice Minutes (This Month)</span>
                      <Clock className="h-4 w-4 text-[#F97316]" />
                    </div>
                    <p className="mt-3 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                      {metrics.totalVoiceMinutes.toLocaleString('en-IN')}{' '}
                      <span className="text-sm font-medium text-slate-500">min</span>
                    </p>
                    <p className="mt-1 text-xs text-slate-500">Live Gemini audio streamed</p>
                  </div>

                  <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 transition-transform duration-150 hover:-translate-y-0.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                      <span>Est. Gemini API Cost (₹)</span>
                      <Cpu className="h-4 w-4 text-[#F97316]" />
                    </div>
                    <p className="mt-3 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                      ₹{metrics.totalApiCostInr.toLocaleString('en-IN')}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Avg ₹{(metrics.totalVoiceMinutes > 0 ? metrics.totalApiCostInr / metrics.totalVoiceMinutes : 0.72).toFixed(2)}/min
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 transition-transform duration-150 hover:-translate-y-0.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                      <span>Monthly Revenue (MRR in ₹)</span>
                      <IndianRupee className="h-4 w-4 text-[#16A34A]" />
                    </div>
                    <p className="mt-3 font-mono text-2xl font-bold text-[#16A34A] tabular-nums">
                      ₹{metrics.mrrInr.toLocaleString('en-IN')}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">Active paid subscriptions</p>
                  </div>
                </section>

                {/* >=80% Monthly Voice Quota Alert Highlight */}
                <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-[#D97706]" />
                      <h2 className="text-sm font-bold text-slate-900">
                        Shops Crossing 80% Monthly Voice Limit ({metrics.highUsageShops.length})
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('plans')}
                      className="text-xs font-semibold text-[#F97316] hover:underline"
                    >
                      Manage Plans &amp; Quotas →
                    </button>
                  </div>

                  {metrics.highUsageShops.length === 0 ? (
                    <div className="flex items-center gap-2 py-6 text-xs text-slate-500">
                      <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                      <span>All active stores are safely under 80% of their monthly voice quota.</span>
                    </div>
                  ) : (
                    <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                      {metrics.highUsageShops.map((shop) => {
                        const over100 = shop.usagePct >= 100;
                        return (
                          <div
                            key={shop.id}
                            className={`rounded-xl border p-4 ${
                              over100
                                ? 'border-red-200 bg-red-50/50'
                                : 'border-amber-200 bg-amber-50/50'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-slate-900">
                                  {shop.shopName}
                                </p>
                                <p className="text-xs text-slate-500">{shop.city}</p>
                              </div>
                              <span
                                className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                                  over100
                                    ? 'bg-red-100 text-[#DC2626]'
                                    : 'bg-amber-100 text-[#D97706]'
                                }`}
                              >
                                {Math.round(shop.usagePct)}%
                              </span>
                            </div>

                            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/80">
                              <div
                                className={`h-full rounded-full ${
                                  over100 ? 'bg-[#DC2626]' : 'bg-[#D97706]'
                                }`}
                                style={{ width: `${Math.min(100, shop.usagePct)}%` }}
                              />
                            </div>

                            <div className="mt-2.5 flex items-center justify-between text-xs">
                              <span className="font-mono text-slate-700 tabular-nums">
                                {shop.voiceMinutesUsed} / {shop.voiceMinutesLimit} min
                              </span>
                              <span className="font-semibold text-slate-700">
                                {ADMIN_PLAN_CONFIG[shop.planTier].badgeText}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* PLANS & USAGE TAB */}
            {activeTab === 'plans' && (
              <div className="space-y-6">
              <section className="rounded-2xl border border-[#E5E7EB] bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Shop Plans, Quotas &amp; Unit Economics ({shops.length})
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Switch subscription tiers, pause live voice counters, or invite new shopkeepers.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCreatedInvite(null);
                      setInviteError(null);
                      setInviteModalOpen(true);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#F97316] px-3.5 text-xs font-semibold text-white transition-transform active:scale-[0.98] hover:bg-orange-600"
                  >
                    <Plus className="h-4 w-4" />
                    <span>+ Create Shop Invite</span>
                  </button>
                </div>

                {/* Desktop Table (lg+) */}
                <div className="hidden overflow-x-auto lg:block">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E5E7EB] bg-[#FAF9F6] text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        <th className="px-4 py-3">Shop</th>
                        <th className="px-4 py-3">Plan</th>
                        <th className="px-4 py-3">Voice Minutes Used vs. Limit</th>
                        <th className="px-4 py-3 text-right">Tool Calls</th>
                        <th className="px-4 py-3 text-right">WA Receipts</th>
                        <th className="px-4 py-3 text-right">API Cost vs. Plan</th>
                        <th className="px-4 py-3">Change Plan</th>
                        <th className="px-4 py-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {shops.map((shop) => {
                        const pct =
                          shop.voiceMinutesLimit > 0
                            ? (shop.voiceMinutesUsed / shop.voiceMinutesLimit) * 100
                            : 0;
                        const isOver80 = pct >= 80;
                        const isOver100 = pct >= 100;
                        const isBusy = busyTenantId === shop.tenantShopId;

                        return (
                          <tr key={shop.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-slate-900">{shop.shopName}</span>
                                {shop.isCurrentShop && (
                                  <span className="rounded-md bg-orange-50 px-1.5 py-0.5 text-[10px] font-bold text-[#F97316]">
                                    Current Shop
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 text-[11px] text-slate-500">{shop.city}</p>
                            </td>

                            <td className="px-4 py-3.5">
                              <span
                                className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-bold ${getPlanBadgeClass(
                                  shop.planTier
                                )}`}
                              >
                                {ADMIN_PLAN_CONFIG[shop.planTier].badgeText}
                              </span>
                            </td>

                            <td className="min-w-[200px] px-4 py-3.5">
                              <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
                                <span className="font-semibold text-slate-900">
                                  {shop.voiceMinutesUsed} / {shop.voiceMinutesLimit}m
                                </span>
                                <span
                                  className={`font-bold ${
                                    isOver100
                                      ? 'text-[#DC2626]'
                                      : isOver80
                                      ? 'text-[#D97706]'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  {Math.round(pct)}%
                                </span>
                              </div>
                              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className={`h-full rounded-full ${
                                    isOver100
                                      ? 'bg-[#DC2626]'
                                      : isOver80
                                      ? 'bg-[#D97706]'
                                      : 'bg-[#F97316]'
                                  }`}
                                  style={{ width: `${Math.min(100, pct)}%` }}
                                />
                              </div>
                            </td>

                            <td className="px-4 py-3.5 text-right font-mono font-semibold text-slate-800 tabular-nums">
                              {shop.toolCallsCount.toLocaleString('en-IN')}
                            </td>

                            <td className="px-4 py-3.5 text-right font-mono font-semibold text-slate-800 tabular-nums">
                              {shop.whatsappReceiptsCount.toLocaleString('en-IN')}
                            </td>

                            <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                              <span className="font-bold text-slate-900">
                                ₹{Math.round(shop.estimatedApiCostInr)}
                              </span>
                              <span className="text-slate-400">
                                {' '}
                                / ₹{shop.planPriceInr}
                              </span>
                            </td>

                            <td className="px-4 py-3.5">
                              <select
                                aria-label={`Plan for ${shop.shopName}`}
                                value={shop.planTier}
                                disabled={isBusy}
                                onChange={(e) =>
                                  void handlePlanSelect(
                                    shop.tenantShopId,
                                    e.target.value as AdminPlanTier
                                  )
                                }
                                className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-[#F97316] focus:outline-none disabled:opacity-50"
                              >
                                <option value="trial">Trial (₹0 / 60m)</option>
                                <option value="starter">Starter (₹299 / 300m)</option>
                                <option value="pro">Pro (₹499 / 900m)</option>
                              </select>
                            </td>

                            <td className="px-4 py-3.5 text-right">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleStatusToggle(shop)}
                                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                                  shop.status === 'active'
                                    ? 'border-green-200 bg-green-50 text-[#16A34A] hover:bg-green-100'
                                    : 'border-red-200 bg-red-50 text-[#DC2626] hover:bg-red-100'
                                }`}
                              >
                                {shop.status === 'active' ? (
                                  <>
                                    <PlayCircle className="h-3.5 w-3.5" />
                                    <span>Active</span>
                                  </>
                                ) : (
                                  <>
                                    <PauseCircle className="h-3.5 w-3.5" />
                                    <span>Paused</span>
                                  </>
                                )}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Card List (<lg) */}
                <div className="space-y-3 p-4 lg:hidden">
                  {shops.map((shop) => {
                    const pct =
                      shop.voiceMinutesLimit > 0
                        ? (shop.voiceMinutesUsed / shop.voiceMinutesLimit) * 100
                        : 0;
                    const isOver80 = pct >= 80;
                    const isOver100 = pct >= 100;
                    const isBusy = busyTenantId === shop.tenantShopId;

                    return (
                      <div
                        key={shop.id}
                        className="rounded-xl border border-slate-200 bg-white p-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-sm font-bold text-slate-900">{shop.shopName}</p>
                              {shop.isCurrentShop && (
                                <span className="rounded-md bg-orange-50 px-1.5 py-0.5 text-[10px] font-bold text-[#F97316]">
                                  Current Shop
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500">{shop.city}</p>
                          </div>

                          <span
                            className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-bold ${getPlanBadgeClass(
                              shop.planTier
                            )}`}
                          >
                            {ADMIN_PLAN_CONFIG[shop.planTier].badgeText}
                          </span>
                        </div>

                        <div className="mt-3">
                          <div className="flex items-center justify-between font-mono text-xs tabular-nums">
                            <span className="text-slate-700">
                              Voice: <strong>{shop.voiceMinutesUsed}</strong> /{' '}
                              {shop.voiceMinutesLimit} min
                            </span>
                            <span
                              className={`font-bold ${
                                isOver100
                                  ? 'text-[#DC2626]'
                                  : isOver80
                                  ? 'text-[#D97706]'
                                  : 'text-slate-600'
                              }`}
                            >
                              {Math.round(pct)}%
                            </span>
                          </div>
                          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full ${
                                isOver100
                                  ? 'bg-[#DC2626]'
                                  : isOver80
                                  ? 'bg-[#D97706]'
                                  : 'bg-[#F97316]'
                              }`}
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                        </div>

                        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-xs">
                          <div>
                            <span className="block text-[10px] text-slate-500">Tools</span>
                            <span className="font-mono font-bold text-slate-900 tabular-nums">
                              {shop.toolCallsCount}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-slate-500">WA Receipts</span>
                            <span className="font-mono font-bold text-slate-900 tabular-nums">
                              {shop.whatsappReceiptsCount}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-slate-500">Cost / Plan</span>
                            <span className="font-mono font-bold text-slate-900 tabular-nums">
                              ₹{Math.round(shop.estimatedApiCostInr)}/₹{shop.planPriceInr}
                            </span>
                          </div>
                        </div>

                        <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-3">
                          <select
                            aria-label={`Plan for ${shop.shopName}`}
                            value={shop.planTier}
                            disabled={isBusy}
                            onChange={(e) =>
                              void handlePlanSelect(
                                shop.tenantShopId,
                                e.target.value as AdminPlanTier
                              )
                            }
                            className="min-h-[40px] flex-1 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800"
                          >
                            <option value="trial">Trial (₹0)</option>
                            <option value="starter">Starter (₹299)</option>
                            <option value="pro">Pro (₹499)</option>
                          </select>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleStatusToggle(shop)}
                            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                              shop.status === 'active'
                                ? 'border-green-200 bg-green-50 text-[#16A34A]'
                                : 'border-red-200 bg-red-50 text-[#DC2626]'
                            }`}
                          >
                            {shop.status === 'active' ? (
                              <>
                                <PlayCircle className="h-4 w-4" />
                                <span>Active</span>
                              </>
                            ) : (
                              <>
                                <PauseCircle className="h-4 w-4" />
                                <span>Paused</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Pending & Recent Invites Card */}
              <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-[#F97316]" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Pending &amp; Recent Invites ({invites.length})
                    </h3>
                  </div>
                  <span className="text-xs text-slate-500">Single-use · 48-hour expiry</span>
                </div>

                {invites.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No shop invites issued yet. Click &ldquo;+ Create Shop Invite&rdquo; above to onboard a new kirana store.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100">
                    {invites.map((inv) => {
                      const statusBadge =
                        inv.status === 'used'
                          ? 'border-green-200 bg-green-50 text-[#16A34A]'
                          : inv.status === 'expired'
                          ? 'border-slate-200 bg-slate-100 text-slate-500'
                          : 'border-amber-200 bg-amber-50 text-amber-700';

                      return (
                        <div
                          key={inv.id}
                          className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-md border border-[#E5E7EB] bg-[#FAF9F6] px-2 py-0.5 font-mono text-xs font-bold text-slate-900">
                                {inv.inviteCode}
                              </span>
                              <span className="truncate text-sm font-bold text-slate-900">
                                {inv.shopName}
                              </span>
                              <span
                                className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${statusBadge}`}
                              >
                                {inv.status}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">
                              {inv.ownerContact} · {ADMIN_PLAN_CONFIG[inv.planTier].label} ·{' '}
                              {formatFriendlyDate(inv.createdAt)}
                            </p>
                          </div>

                          {inv.status === 'pending' && (
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleCopyInviteCode(inv.inviteCode)}
                                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-semibold text-slate-700 transition-transform active:scale-[0.98] hover:bg-slate-50"
                              >
                                <Copy className="h-3.5 w-3.5" />
                                <span>{copiedCode === inv.inviteCode ? 'Copied' : 'Copy'}</span>
                              </button>
                              <a
                                href={buildInviteWhatsappUrl(inv)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-green-200 bg-green-50 px-2.5 text-xs font-semibold text-[#16A34A] transition-transform active:scale-[0.98] hover:bg-green-100"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                <span>WhatsApp</span>
                              </a>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
              </div>
            )}

            {/* IVR LOGS TAB */}
            {activeTab === 'ivr' && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5E7EB] bg-white px-4 py-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: 'All Sessions' },
                        { id: 'normal', label: 'Normal' },
                        { id: 'out_of_scope_refused', label: 'Out-of-Scope Refused' },
                        { id: 'abusive_blocked', label: 'Abuse Blocked' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setGuardrailFilter(f.id)}
                        className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold ${
                          guardrailFilter === f.id
                            ? 'bg-[#F97316] text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {availableLanguages.map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => setLanguageFilter(lang)}
                        className={`min-h-[32px] rounded-lg border px-2.5 text-xs font-semibold ${
                          languageFilter === lang
                            ? 'border-[#F97316] bg-orange-50 text-[#F97316]'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {lang === 'all' ? 'All Languages' : lang}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
                  {/* Desktop Table */}
                  <div className="hidden overflow-x-auto lg:block">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#E5E7EB] bg-[#FAF9F6] text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          <th className="px-4 py-3">Timestamp</th>
                          <th className="px-4 py-3">Shop Name</th>
                          <th className="px-4 py-3">Role</th>
                          <th className="px-4 py-3">Language</th>
                          <th className="px-4 py-3">Duration</th>
                          <th className="px-4 py-3">Tools Triggered</th>
                          <th className="px-4 py-3 text-right">Guardrail</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredLogs.map((log) => (
                          <tr
                            key={log.id}
                            onClick={() => setSelectedLog(log)}
                            className="cursor-pointer transition-colors hover:bg-orange-50/40"
                          >
                            <td className="px-4 py-3.5 font-mono text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
                              {formatFriendlyDate(log.createdAt)} · {formatClockTime(log.createdAt)}
                            </td>
                            <td className="px-4 py-3.5 font-bold text-slate-900">
                              {log.shopName}
                            </td>
                            <td className="px-4 py-3.5 capitalize text-slate-700">
                              {log.actorRole}
                            </td>
                            <td className="px-4 py-3.5 font-medium text-slate-800">
                              {log.language}
                            </td>
                            <td className="px-4 py-3.5 font-mono font-semibold text-slate-800 tabular-nums">
                              {formatDuration(log.durationSeconds)}
                            </td>
                            <td className="px-4 py-3.5">
                              {log.toolsTriggered.length === 0 ? (
                                <span className="text-slate-400">None</span>
                              ) : (
                                <div className="flex flex-wrap gap-1">
                                  {log.toolsTriggered.map((t) => (
                                    <span
                                      key={t}
                                      className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700"
                                    >
                                      {t}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              {log.guardrailStatus === 'abusive_blocked' ? (
                                <span className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-red-100 px-2 py-0.5 text-[11px] font-bold text-[#DC2626]">
                                  <ShieldAlert className="h-3 w-3" />
                                  Abuse Blocked
                                </span>
                              ) : log.guardrailStatus === 'out_of_scope_refused' ? (
                                <span className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-bold text-[#DC2626]">
                                  <ShieldAlert className="h-3 w-3" />
                                  Out-of-Scope Refused
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-md border border-green-200 bg-green-50 px-2 py-0.5 text-[11px] font-bold text-[#16A34A]">
                                  <ShieldCheck className="h-3 w-3" />
                                  Normal
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Card Rows */}
                  <div className="divide-y divide-slate-100 lg:hidden">
                    {filteredLogs.map((log) => (
                      <button
                        key={log.id}
                        type="button"
                        onClick={() => setSelectedLog(log)}
                        className="w-full p-4 text-left transition-colors hover:bg-orange-50/40"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-slate-900">
                              {log.shopName}
                            </p>
                            <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                              {formatFriendlyDate(log.createdAt)} · {formatClockTime(log.createdAt)}
                            </p>
                          </div>

                          {log.guardrailStatus === 'abusive_blocked' ? (
                            <span className="shrink-0 rounded-md border border-red-300 bg-red-100 px-2 py-0.5 text-[10px] font-bold text-[#DC2626]">
                              Abuse Blocked
                            </span>
                          ) : log.guardrailStatus === 'out_of_scope_refused' ? (
                            <span className="shrink-0 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-bold text-[#DC2626]">
                              Out-of-Scope Refused
                            </span>
                          ) : (
                            <span className="shrink-0 rounded-md border border-green-200 bg-green-50 px-2 py-0.5 text-[10px] font-bold text-[#16A34A]">
                              Normal
                            </span>
                          )}
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                          <span className="capitalize font-semibold">{log.actorRole}</span>
                          <span>·</span>
                          <span>{log.language}</span>
                          <span>·</span>
                          <span className="font-mono font-semibold tabular-nums">
                            {formatDuration(log.durationSeconds)}
                          </span>
                        </div>

                        <div className="mt-2 flex flex-wrap gap-1">
                          {log.toolsTriggered.length === 0 ? (
                            <span className="text-[11px] text-slate-400">No tools triggered</span>
                          ) : (
                            log.toolsTriggered.map((t) => (
                              <span
                                key={t}
                                className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-700"
                              >
                                {t}
                              </span>
                            ))
                          )}
                        </div>
                      </button>
                    ))}
                  </div>

                  {filteredLogs.length === 0 && (
                    <div className="p-8 text-center text-xs text-slate-500">
                      No IVR logs match the selected filters.
                    </div>
                  )}
                </div>

                {/* Abusive Language Safety Audit Card */}
                <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4 text-[#DC2626]" />
                      <h3 className="text-sm font-bold text-slate-900">
                        Language Safety &amp; Abuse Audit Log ({abuseAuditLogs.length})
                      </h3>
                    </div>
                    <span className="text-xs text-slate-500">Masked snippet · Never stored in ledger</span>
                  </div>

                  {abuseAuditLogs.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500">
                      No abusive or profane language incidents recorded.
                    </p>
                  ) : (
                    <div className="mt-3 divide-y divide-slate-100">
                      {abuseAuditLogs.map((ev) => (
                        <div
                          key={ev.id}
                          className="flex flex-wrap items-start justify-between gap-2 py-3 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-mono font-semibold text-slate-900 break-words">
                              {ev.maskedSnippet}
                            </p>
                            <p className="mt-1 text-[11px] text-slate-600">
                              Category: <strong className="text-[#DC2626]">{ev.matchedCategory}</strong>{' '}
                              · <span className="capitalize">{ev.actorRole}</span> ·{' '}
                              {ev.language.toUpperCase()} · {ev.source}
                            </p>
                          </div>
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                            {formatFriendlyDate(ev.createdAt)} · {formatClockTime(ev.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* REVENUE & MARGIN ESTIMATOR TAB */}
            {activeTab === 'estimator' && (
              <RevenueEstimatorView liveShopsCount={shops.length} />
            )}
          </motion.div>
        )}
      </main>

      {/* Create Shop Invite Modal */}
      {inviteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
          role="dialog"
          aria-label="Create Shop Invite"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-50 text-[#F97316]">
                  <KeyRound className="h-4 w-4" />
                </span>
                <h3 className="text-base font-bold text-slate-900">Create Shop Invite</h3>
              </div>
              <button
                type="button"
                onClick={closeInviteModal}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                aria-label="Close invite modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createdInvite ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-center">
                  <p className="text-xs font-semibold text-[#16A34A]">
                    Single-Use 48h Invite Code Generated
                  </p>
                  <p className="mt-1.5 font-mono text-2xl font-extrabold tracking-widest text-slate-900">
                    {createdInvite.inviteCode}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    {createdInvite.shopName} · {createdInvite.ownerContact} ·{' '}
                    {ADMIN_PLAN_CONFIG[createdInvite.planTier].label}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyInviteCode(createdInvite.inviteCode)}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-slate-800 transition-transform active:scale-[0.98] hover:bg-slate-50"
                  >
                    <Copy className="h-4 w-4 text-[#F97316]" />
                    <span>
                      {copiedCode === createdInvite.inviteCode ? 'Copied!' : 'Copy Invite Code'}
                    </span>
                  </button>
                  <a
                    href={buildInviteWhatsappUrl(createdInvite)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-3 text-xs font-semibold text-white transition-transform active:scale-[0.98] hover:bg-green-700"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Share on WhatsApp</span>
                  </a>
                </div>

                <button
                  type="button"
                  onClick={closeInviteModal}
                  className="min-h-[42px] w-full rounded-xl bg-[#F97316] text-xs font-semibold text-white transition-transform active:scale-[0.98] hover:bg-orange-600"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleInviteSubmit} className="mt-4 space-y-3.5">
                <div>
                  <label htmlFor="invite-shop-name" className="block text-xs font-semibold text-slate-700">
                    Shop Name
                  </label>
                  <input
                    id="invite-shop-name"
                    type="text"
                    value={inviteShopName}
                    onChange={(e) => setInviteShopName(e.target.value)}
                    placeholder="e.g., Laxmi Provision Store"
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 text-sm text-slate-900 focus:border-[#F97316] focus:bg-white focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="invite-contact" className="block text-xs font-semibold text-slate-700">
                    Owner Phone or Email
                  </label>
                  <input
                    id="invite-contact"
                    type="text"
                    value={inviteContact}
                    onChange={(e) => setInviteContact(e.target.value)}
                    placeholder="+919820011223 or owner@store.in"
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 text-sm text-slate-900 focus:border-[#F97316] focus:bg-white focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="invite-plan" className="block text-xs font-semibold text-slate-700">
                    Plan Tier
                  </label>
                  <select
                    id="invite-plan"
                    value={invitePlanTier}
                    onChange={(e) => setInvitePlanTier(e.target.value as AdminPlanTier)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 text-sm font-medium text-slate-900 focus:border-[#F97316] focus:bg-white focus:outline-none"
                  >
                    <option value="trial">Trial (₹0 / 60 min)</option>
                    <option value="starter">Starter (₹299 / 300 min)</option>
                    <option value="pro">Pro (₹499 / 900 min)</option>
                  </select>
                </div>

                {inviteError && (
                  <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-[#DC2626]">
                    {inviteError}
                  </p>
                )}

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={closeInviteModal}
                    className="min-h-[42px] flex-1 rounded-xl border border-[#E5E7EB] text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={inviteBusy || !inviteShopName.trim() || !inviteContact.trim()}
                    className="min-h-[42px] flex-1 rounded-xl bg-[#F97316] text-xs font-semibold text-white transition-transform active:scale-[0.98] hover:bg-orange-600 disabled:opacity-50"
                  >
                    {inviteBusy ? 'Generating...' : 'Generate Invite Code'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* IVR Log Detail Drawer */}
      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/45"
          role="dialog"
          aria-label="IVR Session Detail"
        >
          <div className="flex h-full w-full max-w-lg flex-col border-l border-[#E5E7EB] bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div className="min-w-0">
                <h3 className="truncate text-base font-bold text-slate-900">
                  {selectedLog.shopName}
                </h3>
                <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                  {formatFriendlyDate(selectedLog.createdAt)} ·{' '}
                  {formatClockTime(selectedLog.createdAt)} ·{' '}
                  {formatDuration(selectedLog.durationSeconds)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
                aria-label="Close detail drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {/* Session Tags */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold capitalize text-slate-800">
                  Role: {selectedLog.actorRole}
                </span>
                <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800">
                  Language: {selectedLog.language}
                </span>
                {selectedLog.guardrailStatus === 'abusive_blocked' ? (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-red-100 px-2.5 py-1 text-xs font-bold text-[#DC2626]">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Abuse Blocked
                  </span>
                ) : selectedLog.guardrailStatus === 'out_of_scope_refused' ? (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-bold text-[#DC2626]">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Out-of-Scope Refused
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-green-200 bg-green-50 px-2.5 py-1 text-xs font-bold text-[#16A34A]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Normal
                  </span>
                )}
              </div>

              {/* HTML5 Audio Recording Player */}
              <div className="rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                    <Headphones className="h-4 w-4 text-[#F97316]" />
                    <span>
                      {selectedLog.audioDataUrl
                        ? 'Live Mixed Session Recording (WebM / Opus)'
                        : 'Sample IVR Audio Preview (Seeded Demo)'}
                    </span>
                  </div>
                </div>
                <audio
                  key={selectedLog.id}
                  controls
                  src={drawerAudioSrc}
                  className="mt-3 w-full"
                >
                  Your browser does not support HTML5 audio playback.
                </audio>
              </div>

              {/* Tool Actions Executed */}
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Wrench className="h-3.5 w-3.5 text-[#F97316]" />
                  <span>Tools Executed ({selectedLog.toolsTriggered.length})</span>
                </div>
                {selectedLog.toolsTriggered.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No backend ledger tools triggered during this session.
                  </p>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selectedLog.toolsTriggered.map((tool) => (
                      <span
                        key={tool}
                        className="rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1 font-mono text-xs font-semibold text-[#F97316]"
                      >
                        {tool}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Full Conversation Transcript */}
              <div>
                <p className="text-xs font-bold text-slate-900">Full Conversation Transcript</p>
                <div className="mt-2.5 space-y-2.5">
                  {selectedLog.transcriptLines.map((line, i) => {
                    const isUser = line.startsWith('User:');
                    return (
                      <div
                        key={i}
                        className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
                          isUser
                            ? 'ml-6 border-orange-200 bg-orange-50/70 text-slate-900'
                            : 'mr-6 border-slate-200 bg-white text-slate-800'
                        }`}
                      >
                        {line}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
