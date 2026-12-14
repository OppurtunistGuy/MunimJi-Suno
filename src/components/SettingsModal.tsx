import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  Lock,
  LogOut,
  Mic,
  RefreshCw,
  Scale,
  ShieldCheck,
  ShieldEllipsis,
  Store,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { LANGUAGE_META_BY_CODE, UI_COPY, type AppLang } from '../lib/i18n';
import { OWNER_UX_COPY } from '../lib/ownerUxCopy';
import type { CounterNoiseMode } from '../lib/timeSavedTracker';
import type { ShopBootstrapDTO, UserRole } from '../shared/toolsContract';
import {
  DEFAULT_HUMAN_VOICE,
  DEFAULT_STOP_KEYWORDS,
  DEFAULT_WAKE_WORD,
  HUMAN_VOICE_META,
  HUMAN_VOICE_NAMES,
  type HumanVoiceName,
} from '../shared/voiceSafetyAndWake';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  open: boolean;
  lang: AppLang;
  data: ShopBootstrapDTO | null;
  activeRole: UserRole;
  hasGoogleDriveToken: boolean;
  syncBusy: boolean;
  onClose: () => void;
  onOpenLanguagePicker: () => void;
  onOpenExcelModal: () => void;
  onOpenPinModal: () => void;
  onOpenAdminPin: () => void;
  onOpenShopLogin: () => void;
  onSignOut: () => void;
  onRefreshGoogleToken: () => Promise<void>;
  onCreateGoogleSheet: () => Promise<void>;
  onConnectExistingSheet: (sheetId: string) => Promise<void>;
  onSyncUnsyncedRows: () => Promise<void>;
  isJuryMode?: boolean;
  firebaseConfigured?: boolean;
  noiseMode: CounterNoiseMode;
  onChangeNoiseMode: (mode: CounterNoiseMode) => void;
  onRunNoiseCheck: () => Promise<{
    avgRms: number;
    peakRms: number;
    approxDbLabel: string;
    recommendedProfile: CounterNoiseMode;
  }>;
  qaVerifiedCount?: { passed: number; total: number } | null;
  onOpenLegalTerms: () => void;
  isSuperUser?: boolean;
  superUserEmail?: string | null;
  showSuperUserBanner?: boolean;
  onToggleSuperUserBanner?: () => void;
  sampleLoadBusy?: boolean;
  onLoadSampleData?: () => Promise<void>;
  onOpenAdminDirect?: () => void;
  onSaveVoiceSettings?: (input: {
    wakeWord: string;
    stopKeywords: string[];
    voiceName: HumanVoiceName;
  }) => Promise<void>;
  onTestHumanVoice?: (voiceName: HumanVoiceName) => Promise<void>;
  delegationEnabled?: boolean;
  onOpenDelegationManager?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  lang,
  data,
  activeRole,
  hasGoogleDriveToken,
  syncBusy,
  onClose,
  onOpenLanguagePicker,
  onOpenExcelModal,
  onOpenPinModal,
  onOpenAdminPin,
  onOpenShopLogin,
  onSignOut,
  onRefreshGoogleToken,
  onCreateGoogleSheet,
  onConnectExistingSheet,
  onSyncUnsyncedRows,
  isJuryMode = false,
  firebaseConfigured = true,
  noiseMode,
  onChangeNoiseMode,
  onRunNoiseCheck,
  qaVerifiedCount = null,
  onOpenLegalTerms,
  isSuperUser = false,
  superUserEmail = null,
  showSuperUserBanner = false,
  onToggleSuperUserBanner,
  sampleLoadBusy = false,
  onLoadSampleData,
  onOpenAdminDirect,
  onSaveVoiceSettings,
  onTestHumanVoice,
  delegationEnabled = false,
  onOpenDelegationManager,
}) => {
  const isDelegate = activeRole === 'delegate';
  const copy = UI_COPY[lang];
  const sCopy = copy.settings;
  const uxCopy = OWNER_UX_COPY[lang];
  const langMeta = LANGUAGE_META_BY_CODE[lang];
  const [manualSheetId, setManualSheetId] = useState('');
  const [confirmSyncStep, setConfirmSyncStep] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [testingNoise, setTestingNoise] = useState(false);
  const [noiseResult, setNoiseResult] = useState<{
    avgRms: number;
    peakRms: number;
    approxDbLabel: string;
    recommendedProfile: CounterNoiseMode;
  } | null>(null);
  const [noiseError, setNoiseError] = useState<string | null>(null);

  const [wakeWordDraft, setWakeWordDraft] = useState(DEFAULT_WAKE_WORD);
  const [stopKeywordsDraft, setStopKeywordsDraft] = useState(DEFAULT_STOP_KEYWORDS.join(', '));
  const [voiceNameDraft, setVoiceNameDraft] = useState<HumanVoiceName>(DEFAULT_HUMAN_VOICE);
  const [savingVoiceSettings, setSavingVoiceSettings] = useState(false);
  const [testingVoice, setTestingVoice] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setWakeWordDraft(data?.shop.wakeWord || DEFAULT_WAKE_WORD);
    setStopKeywordsDraft(
      (data?.shop.stopKeywords && data.shop.stopKeywords.length > 0
        ? data.shop.stopKeywords
        : [...DEFAULT_STOP_KEYWORDS]
      ).join(', ')
    );
    setVoiceNameDraft(data?.shop.voiceName || DEFAULT_HUMAN_VOICE);
    setVoiceFeedback(null);
  }, [open, data?.shop.wakeWord, data?.shop.stopKeywords, data?.shop.voiceName]);

  if (!open) return null;

  const sheetId = data?.shop.sheetId || null;
  const unsyncedCount = data?.unsyncedCount ?? 0;

  const handleSaveWakeAndVoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveVoiceSettings) return;
    setSavingVoiceSettings(true);
    setVoiceFeedback(null);
    try {
      const parsedStops = stopKeywordsDraft
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await onSaveVoiceSettings({
        wakeWord: wakeWordDraft.trim() || DEFAULT_WAKE_WORD,
        stopKeywords: parsedStops.length > 0 ? parsedStops : [...DEFAULT_STOP_KEYWORDS],
        voiceName: voiceNameDraft,
      });
      setVoiceFeedback('Saved wake phrase & human voice.');
    } catch (err) {
      setVoiceFeedback(err instanceof Error ? err.message : 'Could not save voice settings');
    } finally {
      setSavingVoiceSettings(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
      role="dialog"
      aria-label={sCopy.title}
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <h2 className="text-base font-bold text-slate-900">{sCopy.title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E5E7EB] text-slate-600 transition-transform active:scale-[0.98] hover:bg-[#FAF9F6]"
            aria-label={sCopy.closeBtn}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {/* App & Voice Language Picker */}
          <section className="rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">{sCopy.languageTitle}</h3>
                <p className="mt-0.5 text-xs text-slate-600">{sCopy.languageDesc}</p>
              </div>
              <Globe className="h-5 w-5 shrink-0 text-[#F97316]" />
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900">{langMeta.nativeName}</p>
                <p className="text-[11px] text-slate-500">
                  {langMeta.regionHint} · {langMeta.englishName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLanguagePicker();
                }}
                className="inline-flex min-h-[44px] sm:min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-[#F97316] px-3.5 text-xs font-semibold text-white transition-transform active:scale-[0.98] hover:bg-orange-600"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>{sCopy.changeLanguageBtn}</span>
              </button>
            </div>
          </section>

          {/* Wake Word, Multilingual Stop Phrases & Human Voice */}
          {!isDelegate && onSaveVoiceSettings && (
            <section className="rounded-xl border border-[#E5E7EB] bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900">Wake Word &amp; Human Voice</h3>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Customize the hands-free wake phrase, instant stop phrases, and Munim Ji&apos;s natural voice.
                  </p>
                </div>
                <Volume2 className="h-5 w-5 shrink-0 text-[#F97316]" />
              </div>

              <form onSubmit={handleSaveWakeAndVoice} className="mt-3 space-y-3">
                <div>
                  <label htmlFor="settings-wake-word" className="block text-xs font-semibold text-slate-700">
                    Wake Keyword (Default: Ok Munim Ji)
                  </label>
                  <input
                    id="settings-wake-word"
                    type="text"
                    value={wakeWordDraft}
                    onChange={(e) => setWakeWordDraft(e.target.value)}
                    placeholder={DEFAULT_WAKE_WORD}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 text-sm text-slate-900 focus:border-[#F97316] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="settings-stop-keywords" className="block text-xs font-semibold text-slate-700">
                    Stop Keywords (comma-separated, any language)
                  </label>
                  <input
                    id="settings-stop-keywords"
                    type="text"
                    value={stopKeywordsDraft}
                    onChange={(e) => setStopKeywordsDraft(e.target.value)}
                    placeholder="ruko, bas karo, stop, thambo"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 text-xs text-slate-900 focus:border-[#F97316] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-700">
                    Munim Ji Human Voice
                  </span>
                  <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {HUMAN_VOICE_NAMES.map((vn) => {
                      const meta = HUMAN_VOICE_META[vn];
                      const active = voiceNameDraft === vn;
                      return (
                        <button
                          key={vn}
                          type="button"
                          onClick={() => setVoiceNameDraft(vn)}
                          className={`min-h-[44px] rounded-xl border px-3 py-2 text-left transition-all ${
                            active
                              ? 'border-[#F97316] bg-orange-50/70 text-slate-900'
                              : 'border-[#E5E7EB] bg-[#FAF9F6] text-slate-700 hover:bg-white'
                          }`}
                        >
                          <p className="text-xs font-bold">{meta.label}</p>
                          <p className="text-[11px] text-slate-500">{meta.description}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {voiceFeedback && (
                  <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-[#16A34A]">
                    {voiceFeedback}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {onTestHumanVoice && (
                    <button
                      type="button"
                      disabled={testingVoice}
                      onClick={async () => {
                        setTestingVoice(true);
                        try {
                          await onTestHumanVoice(voiceNameDraft);
                        } finally {
                          setTestingVoice(false);
                        }
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-[#FAF9F6] disabled:opacity-50"
                    >
                      <Volume2 className="h-4 w-4 text-[#F97316]" />
                      <span>{testingVoice ? 'Playing...' : 'Test Human Voice'}</span>
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={savingVoiceSettings}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-[#0F172A] px-4 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {savingVoiceSettings ? 'Saving...' : 'Save Voice Settings'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Excel Import Section (hidden for delegates) */}
          {!isDelegate && (
          <section className="rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{sCopy.excelTitle}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{sCopy.excelDesc}</p>
              </div>
              <Upload className="h-5 w-5 shrink-0 text-[#F97316]" />
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenExcelModal();
              }}
              className="mt-3 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#F97316] px-4 text-xs font-semibold text-white transition-transform active:scale-[0.98] hover:bg-orange-600"
            >
              <Upload className="h-4 w-4" />
              <span>{sCopy.uploadExcelBtn}</span>
            </button>
          </section>
          )}

          {/* Google Sheets Section (hidden for delegates) */}
          {!isDelegate && (
          <section className="rounded-xl border border-[#E5E7EB] bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{sCopy.sheetsTitle}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{sCopy.sheetsDesc}</p>
              </div>
              <FileSpreadsheet className="h-5 w-5 shrink-0 text-[#16A34A]" />
            </div>

            {!firebaseConfigured || isJuryMode ? (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                <p className="font-bold">
                  {!firebaseConfigured
                    ? 'Firebase / Google OAuth key not set'
                    : 'Google Sheets live sync disabled in No-Login Jury Mode'}
                </p>
                <p className="mt-0.5 text-[11px] text-amber-800">
                  {!firebaseConfigured
                    ? 'Configure VITE_FIREBASE_* and FIREBASE_PROJECT_ID to enable Google Sign-In and Google Sheets sync.'
                    : 'Use Excel / CSV Import above to test spreadsheet ingestion locally.'}
                </p>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {!hasGoogleDriveToken && (
                  <button
                    type="button"
                    disabled={syncBusy}
                    onClick={onRefreshGoogleToken}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-[#FAF9F6]"
                  >
                    {sCopy.authorizeSheets}
                  </button>
                )}

                {sheetId ? (
                  <>
                    <a
                      href={`https://docs.google.com/spreadsheets/d/${sheetId}/edit`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-[#FAF9F6]"
                    >
                      <span>{sCopy.openSheet}</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      disabled={syncBusy || unsyncedCount === 0}
                      onClick={() => setConfirmSyncStep(true)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F97316] px-3.5 text-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
                      <span>{sCopy.appendRows(unsyncedCount)}</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={syncBusy}
                    onClick={onCreateGoogleSheet}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F97316] px-4 text-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
                  >
                    {sCopy.createSheet}
                  </button>
                )}
              </div>
            )}

            {confirmSyncStep && sheetId && (
              <div className="mt-3 rounded-xl border border-orange-200 bg-orange-50 p-3 text-xs text-slate-800">
                <p className="font-semibold">
                  {sCopy.confirmSyncPrompt(unsyncedCount, data?.shop.sheetTitle || sheetId)}
                </p>
                <div className="mt-2.5 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmSyncStep(false)}
                    className="min-h-[36px] flex-1 rounded-lg border border-[#E5E7EB] bg-white px-3 font-semibold text-slate-700"
                  >
                    {copy.counter.cancelBtn}
                  </button>
                  <button
                    type="button"
                    disabled={syncBusy}
                    onClick={async () => {
                      setConfirmSyncStep(false);
                      await onSyncUnsyncedRows();
                    }}
                    className="min-h-[36px] flex-1 rounded-lg bg-[#F97316] px-3 font-semibold text-white hover:bg-orange-600"
                  >
                    {copy.counter.confirmBtn}
                  </button>
                </div>
              </div>
            )}

            {!sheetId && firebaseConfigured && !isJuryMode && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!manualSheetId.trim()) return;
                  await onConnectExistingSheet(manualSheetId.trim());
                  setManualSheetId('');
                }}
                className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row"
              >
                <input
                  type="text"
                  value={manualSheetId}
                  onChange={(e) => setManualSheetId(e.target.value)}
                  placeholder={sCopy.connectSheetPlaceholder}
                  className="min-h-[40px] flex-1 rounded-xl border border-[#E5E7EB] px-3 font-mono text-xs text-slate-900"
                />
                <button
                  type="submit"
                  className="min-h-[40px] rounded-xl border border-[#E5E7EB] px-4 text-xs font-semibold text-slate-800 hover:bg-[#FAF9F6] whitespace-nowrap shrink-0"
                >
                  {sCopy.connectSheetBtn}
                </button>
              </form>
            )}

            {sheetId && (
              <p className="mt-2.5 text-xs text-slate-500">
                {sCopy.connectedLabel} <strong className="text-slate-900">{data?.shop.sheetTitle || sheetId}</strong>
                {' · '}
                <span className="font-mono tabular-nums">
                  {unsyncedCount} {sCopy.pendingLabel}
                </span>
              </p>
            )}
          </section>
          )}

          {/* Owner-only Temporary Delegation & Approvals (UAT-gated) */}
          {delegationEnabled && activeRole === 'owner' && onOpenDelegationManager && (
            <section className="rounded-xl border border-orange-200 bg-orange-50/70 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Temporary Delegation &amp; Approvals</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Grant time-bound staff access codes, enable push approval alerts, and review delegate proposals.
                  </p>
                </div>
                <ShieldCheck className="h-5 w-5 shrink-0 text-[#F97316]" />
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDelegationManager();
                }}
                className="mt-3 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-4 text-xs font-bold text-white transition-transform active:scale-[0.98] hover:bg-slate-800"
              >
                <ShieldCheck className="h-4 w-4 text-[#F97316]" />
                <span>Manage Temporary Delegates</span>
              </button>
            </section>
          )}

          {/* Role, Shop Switcher, Install & Sign Out */}
          <section className="rounded-xl border border-[#E5E7EB] bg-white p-4">
            <h3 className="text-sm font-bold text-slate-900">{sCopy.accountTitle}</h3>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {!isDelegate && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenShopLogin();
                  }}
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#F97316] bg-orange-50/50 px-3 text-xs font-semibold text-[#F97316] transition-transform active:scale-[0.98] hover:bg-orange-50"
                >
                  <Store className="h-4 w-4" />
                  <span>{sCopy.switchShopBtn}</span>
                </button>
              )}

              {!isDelegate && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPinModal();
                  }}
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-[#FAF9F6]"
                >
                  {activeRole === 'owner' ? (
                    <ShieldCheck className="h-4 w-4 text-[#16A34A]" />
                  ) : (
                    <Lock className="h-4 w-4 text-[#F97316]" />
                  )}
                  <span>
                    {activeRole === 'owner' ? copy.header.ownerMode : copy.header.staffMode} (
                    {copy.header.switchRole})
                  </span>
                </button>
              )}

              <PWAInstallButton />

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSignOut();
                }}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 text-xs font-semibold text-[#DC2626] hover:bg-red-100"
              >
                <LogOut className="h-4 w-4" />
                <span>{copy.header.signOut}</span>
              </button>
            </div>
          </section>

          {/* Tucked Counter Noise Check & Prototype Diagnostics */}
          <section className="rounded-xl border border-[#E5E7EB] bg-white">
            <button
              type="button"
              onClick={() => setDiagnosticsOpen((v) => !v)}
              aria-expanded={diagnosticsOpen}
              className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[#FAF9F6]"
            >
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">{uxCopy.noiseCheckTitle}</h3>
                <p className="mt-0.5 truncate text-xs text-slate-500">{uxCopy.noiseCheckDesc}</p>
              </div>
              {diagnosticsOpen ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
              )}
            </button>

            {diagnosticsOpen && (
              <div className="space-y-3 border-t border-slate-100 bg-[#FAF9F6] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={testingNoise}
                    onClick={async () => {
                      setTestingNoise(true);
                      setNoiseError(null);
                      try {
                        const res = await onRunNoiseCheck();
                        setNoiseResult(res);
                      } catch (err) {
                        setNoiseError(err instanceof Error ? err.message : 'Microphone check failed');
                      } finally {
                        setTestingNoise(false);
                      }
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0F172A] px-3.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Mic className="h-3.5 w-3.5 text-[#F97316]" />
                    <span>{testingNoise ? uxCopy.testingMicBtn : uxCopy.testMicNoiseBtn}</span>
                  </button>
                  <span className="font-mono text-[11px] font-semibold text-slate-600">
                    {noiseMode === 'noisy' ? uxCopy.busyShop : uxCopy.quietShop}
                  </span>
                </div>

                {noiseError && (
                  <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#DC2626]">
                    {noiseError}
                  </p>
                )}

                {noiseResult && (
                  <div
                    className={`rounded-xl border px-3 py-2.5 text-xs ${
                      noiseResult.recommendedProfile === 'noisy'
                        ? 'border-amber-200 bg-amber-50 text-amber-950'
                        : 'border-green-200 bg-green-50 text-emerald-950'
                    }`}
                  >
                    <p className="font-semibold">
                      {noiseResult.recommendedProfile === 'noisy'
                        ? uxCopy.noiseBusyResult(noiseResult.approxDbLabel)
                        : uxCopy.noiseQuietResult(noiseResult.approxDbLabel)}
                    </p>
                    {noiseResult.recommendedProfile === 'noisy' && noiseMode !== 'noisy' && (
                      <button
                        type="button"
                        onClick={() => onChangeNoiseMode('noisy')}
                        className="mt-2 inline-flex min-h-[34px] items-center rounded-lg bg-[#F97316] px-3 text-xs font-semibold text-white hover:bg-orange-600"
                      >
                        {uxCopy.applyBusyModeBtn}
                      </button>
                    )}
                  </div>
                )}

                {qaVerifiedCount && qaVerifiedCount.total > 0 && (
                  <div className="rounded-xl border border-emerald-200 bg-white p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">{uxCopy.qaAuditTitle}</span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#16A34A]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {uxCopy.qaAuditPassedBadge}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600">
                      {uxCopy.qaAuditSummary(qaVerifiedCount.passed, qaVerifiedCount.total)}
                    </p>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Super User Testing Workspace (only verified nik.patil4696@gmail.com in Live Mode) */}
          {isSuperUser && !isJuryMode && (
            <section className="rounded-xl border border-orange-200 bg-orange-50/60 p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">Super User Testing Tools</h3>
                    <span className="rounded bg-[#0F172A] px-2 py-0.5 text-[10px] font-bold text-white">
                      {superUserEmail || 'Verified Super User'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Load or reset full multi-store sample test data (3 stores, SKUs, balances, Voice Logs, Sales, Udhaar, Admin &amp; IVR logs) or launch the Admin Console directly.
                  </p>
                </div>
                <Database className="h-5 w-5 shrink-0 text-[#F97316]" />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onLoadSampleData && (
                  <button
                    type="button"
                    disabled={sampleLoadBusy}
                    onClick={() => void onLoadSampleData()}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#F97316] px-3.5 text-xs font-bold text-white transition-transform active:scale-[0.98] hover:bg-orange-600 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${sampleLoadBusy ? 'animate-spin' : ''}`} />
                    <span>{sampleLoadBusy ? 'Loading Sample Data…' : 'Load / Reset Sample Data'}</span>
                  </button>
                )}

                {onOpenAdminDirect && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAdminDirect();
                    }}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#0F172A] px-3.5 text-xs font-bold text-white transition-transform active:scale-[0.98] hover:bg-slate-800 cursor-pointer"
                  >
                    <ShieldEllipsis className="h-3.5 w-3.5 text-[#F97316]" />
                    <span>Open Admin Console</span>
                  </button>
                )}
              </div>

              {onToggleSuperUserBanner && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-orange-200 bg-white px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">
                      Main-Screen Super User Bar &amp; Test Presets
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Keep OFF during Business Owner / Investor demos for a clean screen.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleSuperUserBanner}
                    className={`min-h-[32px] shrink-0 rounded-lg px-3 text-xs font-bold transition cursor-pointer ${
                      showSuperUserBanner
                        ? 'bg-[#F97316] text-white'
                        : 'border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {showSuperUserBanner ? 'Visible (ON)' : 'Hidden (Demo Safe)'}
                  </button>
                </div>
              )}

              {/* Dedicated Shareable Environment Links */}
              <div className="rounded-xl border border-orange-200 bg-white p-3 space-y-2">
                <p className="text-xs font-bold text-slate-900">
                  Separate Demo &amp; Testing Links
                </p>
                {(
                  [
                    {
                      id: 'demo',
                      label: 'Owner / Investor Demo (Clean Live UI, no Super User tag)',
                      path: '/?demo=1',
                    },
                    {
                      id: 'jury',
                      label: 'No-Login Jury / Investor Sandbox (No Google Sign-In needed)',
                      path: '/?jury=1',
                    },
                    {
                      id: 'super',
                      label: 'Super User Testing Mode (Shows top toolbar & test presets)',
                      path: '/?superuser=1',
                    },
                  ] as const
                ).map((linkItem) => {
                  const fullUrl =
                    typeof window !== 'undefined'
                      ? `${window.location.origin}${linkItem.path}`
                      : linkItem.path;
                  return (
                    <div
                      key={linkItem.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[#FAF9F6] px-2.5 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-slate-800">{linkItem.label}</p>
                        <p className="truncate font-mono text-[10px] text-slate-500">{fullUrl}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof navigator !== 'undefined' && navigator.clipboard) {
                            void navigator.clipboard.writeText(fullUrl).then(() => {
                              setCopiedLinkId(linkItem.id);
                              setTimeout(() => setCopiedLinkId(null), 1800);
                            });
                          }
                        }}
                        className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:border-[#F97316] hover:text-[#F97316] cursor-pointer"
                      >
                        {copiedLinkId === linkItem.id ? (
                          <>
                            <Check className="h-3 w-3 text-[#16A34A]" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Legal Terms & Proprietary IP Protection */}
          <section className="flex items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-white px-4 py-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900">Terms of Use &amp; Proprietary IP Policy</p>
              <p className="mt-0.5 truncate text-[11px] text-slate-500">
                © 2026 Team Sakhi Speaks · Thinkable &amp; Co · All Rights Reserved
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLegalTerms();
              }}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 text-xs font-semibold text-slate-800 hover:border-[#F97316] hover:text-[#F97316]"
            >
              <Scale className="h-3.5 w-3.5 text-[#F97316]" />
              <span>View Policy</span>
            </button>
          </section>
        </div>
      </div>
    </div>
  );
};
