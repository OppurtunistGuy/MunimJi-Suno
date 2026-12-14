import React, { useMemo, useState, type RefObject } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Globe,
  Lock,
  MessageCircle,
  Mic,
  MicOff,
  PauseCircle,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatClockTime, formatFriendlyDate } from '../lib/formatters';
import { LANGUAGE_META_BY_CODE, UI_COPY, type AppLang } from '../lib/i18n';
import { JURY_SAMPLE_PRESETS, type JuryPresetId } from '../lib/jurySandbox';
import { OWNER_UX_COPY } from '../lib/ownerUxCopy';
import type { CounterNoiseMode } from '../lib/timeSavedTracker';
import type { ShopBootstrapDTO } from '../shared/toolsContract';
import { DEFAULT_WAKE_WORD } from '../shared/voiceSafetyAndWake';
import { FormattedMessage } from './FormattedMessage';
import { InlineAnalyticsCard, type InlineAnalyticsPayload } from './InlineAnalyticsCard';

export interface TranscriptActionCard {
  confirmationId?: string;
  txId?: string;
  toolName: string;
  title: string;
  detail: string;
  whatsappText: string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'reverted' | 'expired';
}

export interface TranscriptItem {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: string;
  actionCard?: TranscriptActionCard;
  analyticsCard?: InlineAnalyticsPayload;
}

interface VoiceCounterViewProps {
  data: ShopBootstrapDTO;
  lang: AppLang;
  isLiveConnected: boolean;
  isMicActive: boolean;
  isSpeaking: boolean;
  isWakeArmed?: boolean;
  voiceMode: 'ptt' | 'handsfree';
  noiseMode: CounterNoiseMode;
  orbPulseRef?: RefObject<HTMLSpanElement | null>;
  transcripts: TranscriptItem[];
  commandBusy: boolean;
  confirmationBusy: boolean;
  pendingConfirmationId: string | null;
  onChangeVoiceMode: (mode: 'ptt' | 'handsfree') => void;
  onChangeNoiseMode: (mode: CounterNoiseMode) => void;
  onToggleMic: () => void;
  onSendTextCommand: (text: string) => Promise<void>;
  onConfirmAction: (id: string) => Promise<void>;
  onCancelAction: (id: string) => Promise<void>;
  onUndoTx: (txId: string) => Promise<void>;
  onUndoLatest: () => Promise<void>;
  onOpenPinModal: () => void;
  onOpenAnalytics: () => void;
  isJuryMode?: boolean;
  isSuperUser?: boolean;
  geminiConfigured?: boolean;
  voiceReplyEnabled?: boolean;
  audioOutputBlocked?: boolean;
  onToggleVoiceReply?: () => void;
  onUnlockAudioOutput?: () => void;
  onReplayMessageVoice?: (text: string) => void;
  onRunJuryPreset?: (presetId: JuryPresetId) => Promise<void>;
  onOpenLanguagePicker?: () => void;
  delegateCountdownLabel?: string | null;
  onOpenDelegateRequests?: () => void;
}

const OUTPUT_LANG_PREFIX_BY_LANG: Record<AppLang, string> = {
  hi: 'जवाब',
  mr: 'उत्तर',
  gu: 'જવાબ',
  te: 'సమాధానం',
  kn: 'ಉತ್ತರ',
  bn: 'উত্তর',
  ta: 'பதில்',
  en: 'Output',
};

function buildWhatsappHref(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function isSameLocalDay(iso: string): boolean {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export const VoiceCounterView: React.FC<VoiceCounterViewProps> = ({
  data,
  lang,
  isLiveConnected,
  isMicActive,
  isSpeaking,
  isWakeArmed = false,
  voiceMode,
  noiseMode,
  orbPulseRef,
  transcripts,
  commandBusy,
  confirmationBusy,
  pendingConfirmationId,
  onChangeVoiceMode,
  onChangeNoiseMode,
  onToggleMic,
  onSendTextCommand,
  onConfirmAction,
  onCancelAction,
  onUndoTx,
  onUndoLatest,
  onOpenPinModal,
  onOpenAnalytics,
  isJuryMode = false,
  isSuperUser = false,
  geminiConfigured = true,
  voiceReplyEnabled = true,
  audioOutputBlocked = false,
  onToggleVoiceReply,
  onUnlockAudioOutput,
  onReplayMessageVoice,
  onRunJuryPreset,
  onOpenLanguagePicker,
  delegateCountdownLabel = null,
  onOpenDelegateRequests,
}) => {
  const isDelegate = data.user.activeRole === 'delegate';
  const copy = UI_COPY[lang].counter;
  const uxCopy = OWNER_UX_COPY[lang];
  const [inputText, setInputText] = useState('');
  const [receiptsOpen, setReceiptsOpen] = useState(false);

  const latestUndoable = data.voiceLogs.find((l) => l.canUndo);
  const undoableTxSet = useMemo(
    () => new Set(data.voiceLogs.filter((l) => l.canUndo).map((l) => l.txId)),
    [data.voiceLogs]
  );

  const todaysReceipts = useMemo(() => {
    const todayOnly = data.receiptLogs.filter((r) => isSameLocalDay(r.createdAt));
    return todayOnly.length > 0 ? todayOnly : data.receiptLogs.slice(0, 5);
  }, [data.receiptLogs]);

  const todaysReceiptCount = useMemo(
    () => data.receiptLogs.filter((r) => isSameLocalDay(r.createdAt)).length,
    [data.receiptLogs]
  );

  const isShopPaused = data.shop.adminStatus === 'paused';

  const orbState: 'idle' | 'connecting' | 'listening' | 'processing' | 'speaking' = isSpeaking
    ? 'speaking'
    : commandBusy
    ? 'processing'
    : isMicActive
    ? isLiveConnected
      ? 'listening'
      : 'connecting'
    : 'idle';

  const orbTitle =
    orbState === 'speaking'
      ? copy.orbSpeakingTitle
      : orbState === 'processing'
      ? copy.orbProcessingTitle
      : orbState === 'listening'
      ? copy.orbListeningTitle
      : orbState === 'connecting'
      ? copy.orbConnectingTitle
      : copy.orbIdleTitle;

  const orbSub =
    orbState === 'speaking'
      ? copy.orbSpeakingSub
      : orbState === 'processing'
      ? copy.orbProcessingSub
      : orbState === 'listening'
      ? copy.orbListeningSub
      : orbState === 'connecting'
      ? copy.orbConnectingSub
      : copy.orbIdleSub;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed) return;
    setInputText('');
    await onSendTextCommand(trimmed);
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left / Voice-First Counter & Structured Conversation */}
      <section className="min-w-0 space-y-5 lg:col-span-7">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 sm:text-lg">{copy.title}</h2>
              <p className="mt-0.5 text-xs text-slate-500">{copy.subtitle}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="flex items-center gap-1 rounded-lg bg-[#FAF9F6] p-1 border border-[#E5E7EB]"
                title={noiseMode === 'noisy' ? uxCopy.busyShopHint : uxCopy.quietShopHint}
              >
                <button
                  type="button"
                  onClick={() => onChangeNoiseMode('quiet')}
                  className={`min-h-[44px] sm:min-h-[34px] rounded-md px-2.5 text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap shrink-0 ${
                    noiseMode === 'quiet'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {uxCopy.quietShop}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeNoiseMode('noisy')}
                  className={`min-h-[44px] sm:min-h-[34px] rounded-md px-2.5 text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap shrink-0 ${
                    noiseMode === 'noisy'
                      ? 'bg-[#0F172A] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {uxCopy.busyShop}
                </button>
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-[#FAF9F6] p-1 border border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => onChangeVoiceMode('ptt')}
                  className={`min-h-[44px] sm:min-h-[34px] rounded-md px-2.5 text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap shrink-0 ${
                    voiceMode === 'ptt'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {copy.ptt}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeVoiceMode('handsfree')}
                  className={`min-h-[44px] sm:min-h-[34px] rounded-md px-2.5 text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap shrink-0 ${
                    voiceMode === 'handsfree'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {copy.handsFree}
                </button>
              </div>

              {onToggleVoiceReply && (
                <button
                  type="button"
                  onClick={onToggleVoiceReply}
                  className={`inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer ${
                    voiceReplyEnabled
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      : 'border-[#E5E7EB] bg-[#FAF9F6] text-slate-600 hover:text-slate-900'
                  }`}
                  title="Toggle spoken voice replies from Munim Ji"
                  aria-pressed={voiceReplyEnabled}
                >
                  {voiceReplyEnabled ? (
                    <Volume2 className="h-3.5 w-3.5 text-[#16A34A]" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5 text-slate-500" />
                  )}
                  <span>{voiceReplyEnabled ? 'Voice: ON' : 'Voice: OFF'}</span>
                </button>
              )}

              {onOpenLanguagePicker && (
                <button
                  type="button"
                  onClick={onOpenLanguagePicker}
                  className="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50/70 px-2.5 text-xs font-semibold text-slate-900 transition-all active:scale-[0.98] hover:border-[#F97316] hover:bg-orange-50 whitespace-nowrap shrink-0 cursor-pointer"
                  title="Ask in any Indian language — Munim Ji replies in this Output Language"
                >
                  <Globe className="h-3.5 w-3.5 text-[#F97316]" />
                  <span>
                    {OUTPUT_LANG_PREFIX_BY_LANG[lang]}: {LANGUAGE_META_BY_CODE[lang].nativeName}
                  </span>
                </button>
              )}
            </div>
          </div>

          {audioOutputBlocked && onUnlockAudioOutput && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
              <span className="font-semibold">
                Browser paused speaker playback. Tap to hear Munim Ji clearly.
              </span>
              <button
                type="button"
                onClick={onUnlockAudioOutput}
                className="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-lg bg-[#F97316] px-3 text-xs font-bold text-white hover:bg-orange-600 cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>Tap to Hear Munim Ji</span>
              </button>
            </div>
          )}

          {/* Paused Store Notice Banner */}
          {isShopPaused && (
            <div
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-[#DC2626]"
              role="alert"
            >
              <PauseCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-bold">{copy.pausedNoticeTitle}</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-red-700">
                  {copy.pausedNoticeBody}
                </p>
              </div>
            </div>
          )}

          {isDelegate && (
            <div
              className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-200 bg-orange-50/75 px-3.5 py-2.5 text-xs text-slate-900"
              role="status"
            >
              <div className="min-w-0">
                <p className="font-bold">
                  Temporary Delegate Scope {delegateCountdownLabel ? `· ${delegateCountdownLabel}` : ''}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-700">
                  Stock &amp; sale entries wait for owner approval. Udhaar/Hisab is permanently hidden.
                </p>
              </div>
              {onOpenDelegateRequests && (
                <button
                  type="button"
                  onClick={onOpenDelegateRequests}
                  className="min-h-[34px] rounded-lg border border-[#F97316] bg-white px-2.5 text-[11px] font-bold text-[#F97316] hover:bg-orange-50 shrink-0"
                >
                  My Pending Requests
                </button>
              )}
            </div>
          )}

          {/* Live Voice Status Strip in Jury Mode + Missing GEMINI_API_KEY Notice */}
          {geminiConfigured && isJuryMode && (
            <div
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-950"
              role="status"
            >
              <Mic className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                <p className="font-bold">Live Gemini Voice Active (No Login Needed)</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-emerald-800">
                  Tap the saffron Mic Orb below and speak directly in Hindi, Marathi, Gujarati, Telugu, Kannada, Bengali, Tamil, or English — or test instant Sample Presets below.
                </p>
              </div>
            </div>
          )}

          {!geminiConfigured && isJuryMode && (
            <div
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-950"
              role="status"
            >
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                <p className="font-bold">Jury Safe Space Active (Offline Voice &amp; Text Ready)</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-emerald-800">
                  Tap the Mic Orb (uses browser voice), type any shop command, or click the Sample Presets below without any API keys.
                </p>
              </div>
            </div>
          )}

          {!geminiConfigured && !isJuryMode && (
            <div
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
              role="status"
            >
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-bold">GEMINI_API_KEY key not set</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-amber-800">
                  Live voice and AI chat require GEMINI_API_KEY in .env or container environment.
                </p>
              </div>
            </div>
          )}

          {/* Centered Animated Saffron Voice Mic Orb */}
          <div className="mt-4 flex flex-col items-center justify-center rounded-2xl border border-[#E5E7EB] bg-[#FAF9F6] px-4 py-6">
            <div className="relative flex h-36 w-36 items-center justify-center">
              {/* Soft pulse animation driven off-thread via orbPulseRef */}
              {!isShopPaused && orbState === 'listening' && (
                <>
                  <span
                    ref={orbPulseRef}
                    className="absolute h-32 w-32 rounded-full bg-[#F97316]/20 transition-transform duration-100 will-change-transform"
                  />
                  <span className="absolute h-32 w-32 animate-ping rounded-full bg-[#F97316]/15" />
                </>
              )}

              {/* Subtle connecting ring while WS handshakes */}
              {!isShopPaused && orbState === 'connecting' && (
                <span className="absolute h-32 w-32 animate-spin rounded-full border-2 border-orange-200 border-t-[#F97316]" />
              )}

              {!isShopPaused && orbState === 'speaking' && (
                <span className="absolute h-32 w-32 animate-pulse rounded-full bg-[#16A34A]/20 ring-4 ring-[#16A34A]/25" />
              )}

              {!isShopPaused && orbState === 'processing' && (
                <span className="absolute h-32 w-32 animate-spin rounded-full border-2 border-orange-200 border-t-[#F97316]" />
              )}

              <button
                type="button"
                disabled={isShopPaused}
                onClick={onToggleMic}
                className={`relative flex h-28 w-28 items-center justify-center rounded-full shadow-lg transition-all duration-150 active:scale-[0.96] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 disabled:shadow-none ${
                  isShopPaused
                    ? ''
                    : orbState === 'speaking'
                    ? 'bg-[#16A34A] text-white hover:bg-green-700'
                    : orbState === 'connecting'
                    ? 'bg-[#F97316]/85 text-white'
                    : 'bg-[#F97316] text-white hover:bg-orange-600'
                }`}
                aria-label={
                  isShopPaused
                    ? copy.pausedNoticeTitle
                    : isMicActive
                    ? copy.micStopAria
                    : copy.micStartAria
                }
              >
                {isShopPaused ? (
                  <MicOff className="h-10 w-10" />
                ) : orbState === 'speaking' ? (
                  <div className="flex h-10 items-center gap-1.5" aria-hidden="true">
                    <span className="animate-voice-wave h-4 w-1.5 rounded-full bg-white" style={{ animationDelay: '0ms' }} />
                    <span className="animate-voice-wave h-8 w-1.5 rounded-full bg-white" style={{ animationDelay: '120ms' }} />
                    <span className="animate-voice-wave h-6 w-1.5 rounded-full bg-white" style={{ animationDelay: '240ms' }} />
                    <span className="animate-voice-wave h-10 w-1.5 rounded-full bg-white" style={{ animationDelay: '360ms' }} />
                    <span className="animate-voice-wave h-5 w-1.5 rounded-full bg-white" style={{ animationDelay: '480ms' }} />
                  </div>
                ) : orbState === 'processing' ? (
                  <Sparkles className="h-9 w-9 animate-pulse" />
                ) : (
                  <Mic className={`h-11 w-11 ${orbState === 'connecting' ? 'animate-pulse' : ''}`} />
                )}
              </button>
            </div>

            {/* Clean 3-state Mic Indicator Badge + Label */}
            <div className="mt-2 text-center">
              {(orbState === 'connecting' || orbState === 'listening' || orbState === 'speaking') && (
                <span
                  className={`mb-1 inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-bold ${
                    orbState === 'speaking'
                      ? 'bg-green-100 text-[#16A34A]'
                      : orbState === 'connecting'
                      ? 'bg-orange-100 text-orange-700'
                      : 'bg-[#F97316] text-white'
                  }`}
                >
                  {orbTitle}
                </span>
              )}
              {orbState !== 'connecting' && orbState !== 'listening' && orbState !== 'speaking' && (
                <p className="text-base font-bold text-slate-900">{orbTitle}</p>
              )}
              <p className="mt-0.5 max-w-xs text-xs text-slate-600">{orbSub}</p>
              {voiceMode === 'handsfree' && !isShopPaused && (
                <p className="mt-1.5 text-[11px] font-medium text-slate-500">
                  {isWakeArmed
                    ? `Wake active: say "${data.shop.wakeWord || DEFAULT_WAKE_WORD}" · Say "Ruko" or "Bas" to stop`
                    : `Wake word: "${data.shop.wakeWord || DEFAULT_WAKE_WORD}" · Say "Ruko" / "Stop" anytime`}
                </p>
              )}
            </div>

            {/* 3 Clickable Quick-Prompt Chips below Mic (or 6 Sample Presets in Jury / Super User Mode) */}
            {(isJuryMode || isSuperUser) && onRunJuryPreset ? (
              <div className="mt-4 w-full">
                <p className="text-center text-[11px] font-bold tracking-wide text-[#F97316] uppercase">
                  {isSuperUser && !isJuryMode
                    ? 'Sample Test Presets (Live Firestore + Voice)'
                    : 'Jury Sample Presets (Works Without API Key)'}
                </p>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {JURY_SAMPLE_PRESETS.filter((preset) =>
                    isDelegate ? preset.id !== 'cashflow' && preset.id !== 'transfer_branch' : true
                  ).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => void onRunJuryPreset(preset.id)}
                      className="flex min-h-[44px] items-start gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-left shadow-2xs transition-all duration-150 active:scale-[0.98] hover:border-[#F97316] hover:bg-orange-50/50 cursor-pointer"
                    >
                      <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F97316]" />
                      <div className="min-w-0">
                        <span className="inline-block rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-bold text-[#F97316]">
                          {preset.badge}
                        </span>
                        <p className="mt-0.5 text-xs font-semibold leading-snug text-slate-800 break-words">
                          {preset.promptByLang[lang]}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-4 w-full">
                <p className="text-center text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                  {copy.quickPromptsTitle}
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                  {copy.quickPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void onSendTextCommand(prompt)}
                      className="inline-flex min-h-[44px] sm:min-h-[38px] max-w-full items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3 py-1.5 text-left text-xs font-semibold text-slate-800 shadow-2xs transition-all duration-150 active:scale-[0.98] hover:border-[#F97316] hover:bg-orange-50/50"
                    >
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#F97316]" />
                      <span className="leading-snug break-words">{prompt}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Text Input Fallback */}
          <form onSubmit={handleSubmit} className="mt-4 flex items-center gap-2">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={copy.inputPlaceholder}
              className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#F97316] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={!inputText.trim()}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#F97316] px-3.5 text-sm font-semibold text-white transition-transform active:scale-[0.98] hover:bg-orange-600 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">{commandBusy ? copy.working : copy.send}</span>
            </button>
          </form>
        </div>

        {/* Counter Conversation: User on Right (light orange), Bot on Left (white) */}
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Volume2 className="h-4 w-4 text-[#F97316]" />
              <h3 className="text-sm font-bold text-slate-900">{copy.conversationTitle}</h3>
            </div>
            {latestUndoable && (
              <button
                type="button"
                onClick={onUndoLatest}
                className="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 text-xs font-semibold text-[#DC2626] transition-transform active:scale-[0.98] hover:bg-red-100 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {copy.undoLast} ({latestUndoable.spokenQty} {latestUndoable.unit})
              </button>
            )}
          </div>

          <div className="mt-3 max-h-[28rem] space-y-2.5 overflow-y-auto pr-1">
            {transcripts.length === 0 ? (
              <p className="py-7 text-center text-xs text-slate-500">{copy.conversationEmpty}</p>
            ) : (
              transcripts.map((t) => {
                if (t.actionCard) {
                  const card = t.actionCard;
                  const canConfirmNow =
                    card.status === 'pending' &&
                    Boolean(card.confirmationId) &&
                    card.confirmationId === pendingConfirmationId;
                  const canUndoNow =
                    card.status === 'confirmed' && Boolean(card.txId && undoableTxSet.has(card.txId));

                  return (
                    <div
                      key={t.id}
                      className={`mr-auto max-w-[94%] rounded-xl border p-3.5 ${
                        card.status === 'pending'
                          ? 'border-orange-300 bg-orange-50/70'
                          : card.status === 'confirmed'
                          ? 'border-green-200 bg-green-50/60'
                          : 'border-[#E5E7EB] bg-[#FAF9F6]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-slate-900">{card.title}</span>
                          <p className="mt-0.5 text-xs text-slate-600">{card.detail}</p>
                        </div>
                        <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums shrink-0">
                          {card.status === 'confirmed'
                            ? copy.savedBadge
                            : card.status === 'cancelled'
                            ? copy.cancelledBadge
                            : card.status === 'reverted'
                            ? copy.revertedBadge
                            : t.timestamp}
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        {canConfirmNow && card.confirmationId && (
                          <>
                            <button
                              type="button"
                              disabled={confirmationBusy}
                              onClick={() => onConfirmAction(card.confirmationId!)}
                              className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1 rounded-lg bg-[#F97316] px-3 text-xs font-semibold text-white transition-transform active:scale-[0.98] hover:bg-orange-600 disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                              {copy.confirmBtn}
                            </button>
                            <button
                              type="button"
                              disabled={confirmationBusy}
                              onClick={() => onCancelAction(card.confirmationId!)}
                              className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-slate-700 transition-transform active:scale-[0.98] hover:bg-slate-50 disabled:opacity-50"
                            >
                              <X className="h-3.5 w-3.5" />
                              {copy.cancelBtn}
                            </button>
                          </>
                        )}

                        {canUndoNow && card.txId && (
                          <button
                            type="button"
                            onClick={() => onUndoTx(card.txId!)}
                            className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-[#DC2626] transition-transform active:scale-[0.98] hover:bg-red-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            {copy.undoBtn}
                          </button>
                        )}

                        <a
                          href={buildWhatsappHref(card.whatsappText)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-auto inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1 rounded-lg border border-green-300 bg-white px-2.5 text-xs font-semibold text-[#16A34A] transition-transform active:scale-[0.98] hover:bg-green-50"
                          aria-label={copy.shareOnWhatsapp}
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>{copy.whatsappShort}</span>
                        </a>
                      </div>
                    </div>
                  );
                }

                if (t.role === 'user') {
                  return (
                    <div
                      key={t.id}
                      className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm border border-orange-200 bg-orange-50 px-3.5 py-2.5 text-sm text-slate-900"
                    >
                      <div className="flex items-center justify-between gap-3 text-[11px] text-orange-800/80">
                        <span className="font-semibold">{copy.youLabel}</span>
                        <span className="font-mono tabular-nums">{t.timestamp}</span>
                      </div>
                      <p className="mt-1 leading-relaxed break-words">{t.text}</p>
                    </div>
                  );
                }

                if (t.role === 'system') {
                  return (
                    <div
                      key={t.id}
                      className="mx-auto max-w-[92%] rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-center text-xs text-amber-900"
                    >
                      {t.text}
                    </div>
                  );
                }

                const speakReply = (textToSpeak: string) => {
                  onReplayMessageVoice?.(textToSpeak);
                };

                return (
                  <div
                    key={t.id}
                    className={`mr-auto rounded-2xl rounded-bl-sm border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-sm text-slate-800 shadow-2xs ${
                      t.analyticsCard ? 'w-full max-w-[94%]' : 'max-w-[90%] sm:max-w-[85%]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-700">Munim Ji</span>
                      <div className="flex items-center gap-1">
                        {Boolean(t.text) && onReplayMessageVoice && (
                          <button
                            type="button"
                            onClick={() => speakReply(t.text)}
                            title="Listen to Munim Ji"
                            aria-label="Listen to reply"
                            className="inline-flex min-h-[44px] min-w-[44px] sm:min-h-[28px] sm:min-w-[28px] -my-2 items-center justify-center rounded-lg text-slate-400 hover:bg-orange-50 hover:text-[#F97316] transition-colors cursor-pointer"
                          >
                            <Volume2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                          </button>
                        )}
                        <span className="font-mono tabular-nums">{t.timestamp}</span>
                      </div>
                    </div>
                    <FormattedMessage text={t.text} />
                    {t.analyticsCard && (
                      <InlineAnalyticsCard
                        payload={t.analyticsCard}
                        lang={lang}
                        onOpenAnalytics={onOpenAnalytics}
                      />
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Right Column: Plain-Language Weekly Sales + Compact Collapsible Today's Receipts */}
      <aside className="min-w-0 space-y-5 lg:col-span-5">
        {data.user.activeRole === 'owner' && data.salesSummary ? (
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">{copy.thisWeeksSales}</h3>
              <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                {formatFriendlyDate(data.salesSummary.startDate, lang)} ·{' '}
                {formatFriendlyDate(data.salesSummary.endDate, lang)}
              </span>
            </div>

            <div className="mt-3">
              <p className="font-mono text-3xl font-bold text-slate-900 tabular-nums">
                ₹{data.salesSummary.totalSalesInr.toLocaleString('en-IN')}
              </p>
              {data.salesSummary.previousPeriodSalesInr !== null && (
                <p
                  className={`mt-1 text-xs font-semibold tabular-nums ${
                    data.salesSummary.totalSalesInr >= data.salesSummary.previousPeriodSalesInr
                      ? 'text-[#16A34A]'
                      : 'text-[#DC2626]'
                  }`}
                >
                  {copy.formatDeltaSubtext(
                    Math.abs(
                      data.salesSummary.totalSalesInr - data.salesSummary.previousPeriodSalesInr
                    ),
                    data.salesSummary.totalSalesInr >= data.salesSummary.previousPeriodSalesInr,
                    data.salesSummary.changePct !== null
                      ? Math.abs(data.salesSummary.changePct)
                      : null
                  )}
                </p>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-xs text-slate-600 tabular-nums">
              <span>
                {copy.cashLabel}:{' '}
                <strong className="text-[#16A34A]">
                  ₹{data.salesSummary.paymentSplit.cashInr.toLocaleString('en-IN')}
                </strong>{' '}
                ({data.salesSummary.paymentSplit.cashPct}%)
              </span>
              <span>·</span>
              <span>
                {copy.upiLabel}:{' '}
                <strong className="text-[#16A34A]">
                  ₹{data.salesSummary.paymentSplit.upiInr.toLocaleString('en-IN')}
                </strong>{' '}
                ({data.salesSummary.paymentSplit.upiPct}%)
              </span>
            </div>

            {data.salesSummary.topMovingSkus.length > 0 && (
              <div className="mt-4 border-t border-slate-100 pt-3">
                <p className="text-xs font-semibold text-slate-700">{copy.topMovingTitle}</p>
                <div className="mt-2 space-y-2">
                  {data.salesSummary.topMovingSkus.map((item) => (
                    <div key={item.skuId} className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate text-slate-700">{item.canonicalName}</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                        {item.unitsSold} {item.unitLabel} · ₹{item.revenueInr.toLocaleString('en-IN')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : isDelegate ? (
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
            <div className="flex items-center gap-2 text-slate-900">
              <Lock className="h-4 w-4 text-[#F97316]" />
              <h3 className="text-sm font-bold">Owner Financials Hidden (Delegate Scope)</h3>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Sales totals, Hisab/Udhaar, and numeric report metrics are permanently hidden in temporary delegate access. Your stock &amp; sale proposals enter the owner approval queue.
            </p>
            {onOpenDelegateRequests && (
              <button
                type="button"
                onClick={onOpenDelegateRequests}
                className="mt-3 min-h-[44px] sm:min-h-[40px] rounded-xl border border-[#F97316] px-3.5 text-xs font-semibold text-[#F97316] transition-transform active:scale-[0.98] hover:bg-orange-50"
              >
                View My Submitted Requests
              </button>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
            <div className="flex items-center gap-2 text-slate-900">
              <Lock className="h-4 w-4 text-[#F97316]" />
              <h3 className="text-sm font-bold">{copy.staffLockTitle}</h3>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">{copy.staffLockBody}</p>
            <button
              type="button"
              onClick={onOpenPinModal}
              className="mt-3 min-h-[44px] sm:min-h-[40px] rounded-xl border border-[#F97316] px-3.5 text-xs font-semibold text-[#F97316] transition-transform active:scale-[0.98] hover:bg-orange-50"
            >
              {copy.unlockOwnerPin}
            </button>
          </div>
        )}

        {/* Compact Collapsible Today's Receipts Strip */}
        <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
          <button
            type="button"
            onClick={() => setReceiptsOpen((v) => !v)}
            className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[#FAF9F6]"
            aria-expanded={receiptsOpen}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <MessageCircle className="h-4 w-4 shrink-0 text-[#16A34A]" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900">
                  {copy.todaysReceipts(todaysReceiptCount)}
                </p>
                {todaysReceipts[0] && (
                  <p className="truncate text-[11px] text-slate-500">
                    {todaysReceipts[0].messageText}
                  </p>
                )}
              </div>
            </div>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-slate-600">
              {receiptsOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </span>
          </button>

          {receiptsOpen && (
            <div className="max-h-80 space-y-2.5 overflow-y-auto border-t border-slate-100 bg-[#FAF9F6] p-4">
              {todaysReceipts.length === 0 ? (
                <p className="py-2 text-center text-xs text-slate-500">{copy.noReceiptsYet}</p>
              ) : (
                todaysReceipts.map((r) => (
                  <div key={r.id} className="rounded-xl border border-[#E5E7EB] bg-white p-3">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-700">{r.recipient}</span>
                      <span className="font-mono tabular-nums">{formatClockTime(r.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-800">{r.messageText}</p>
                    <div className="mt-2 flex justify-end">
                      <a
                        href={buildWhatsappHref(r.messageText)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-green-300 bg-white px-3 text-xs font-semibold text-[#16A34A] transition-transform active:scale-[0.98] hover:bg-green-50"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>{copy.shareOnWhatsapp}</span>
                      </a>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
