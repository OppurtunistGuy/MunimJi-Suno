import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  Clock,
  Database,
  Globe,
  History,
  IndianRupee,
  Lock,
  LogOut,
  Mic,
  Package,
  RefreshCw,
  Settings,
  ShieldCheck,
  ShieldEllipsis,
  Store,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminPinModal } from './components/AdminPinModal';
import { AnalyticsView } from './components/AnalyticsView';
import { CashflowView } from './components/CashflowView';
import { ConfirmationDrawer } from './components/ConfirmationDrawer';
import { ExcelUploadModal } from './components/ExcelUploadModal';
import { type InlineAnalyticsKind, type InlineAnalyticsPayload } from './components/InlineAnalyticsCard';
import { JurySandboxBanner } from './components/JurySandboxBanner';
import { LanguagePickerModal } from './components/LanguagePickerModal';
import { LegalTermsModal, TERMS_POLICY_VERSION } from './components/LegalTermsModal';
import { PinModal } from './components/PinModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsModal } from './components/SettingsModal';
import { ShopLoginGate } from './components/ShopLoginGate';
import { StockView } from './components/StockView';
import {
  VoiceCounterView,
  type TranscriptActionCard,
  type TranscriptItem,
} from './components/VoiceCounterView';
import { VoiceLogsView } from './components/VoiceLogsView';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  getCachedGoogleAccessToken,
  isFirebaseConfigured,
  refreshGoogleDrivePermission,
  signInWithGoogle,
  signOutUser,
  subscribeAuthState,
} from './lib/firebase';
import {
  activateShopWithInvite,
  buildClientReadback,
  cancelClientAction,
  ClientGuardrailError,
  confirmClientAction,
  createDelegationGrantInFirestore,
  createShopInvite,
  dispatchClientTool,
  enforceRbac,
  executeGeminiToolCallOnClient,
  getUnsyncedVoiceLogs,
  importExcelDataToFirestore,
  listAbuseAuditLogsInFirestore,
  loadAllSampleTestDataInFirestore,
  loadShopBootstrap,
  markLedgerSyncedInFirestore,
  recordAbuseAuditInFirestore,
  recordLiveIvrSession,
  redeemDelegationInviteInFirestore,
  reviewDelegationProposalInFirestore,
  revokeDelegationGrantInFirestore,
  saveSheetConnectionInFirestore,
  seedAndLoadAdminState,
  stageClientConfirmation,
  subscribeOwnerDelegationProposals,
  switchActiveShop,
  switchRoleInFirestore,
  toggleAdminShopStatus,
  toggleRoutineInFirestore,
  triggerRoutinePreviewInFirestore,
  updateAdminShopPlan,
  updateShopPreferredLanguage,
  updateStoreVoiceSettings,
  verifyAdminPinInFirestore,
  type ClientExecContext,
  type ExcelImportInput,
} from './lib/firestoreStore';
import {
  isValidAppLang,
  LANGUAGE_META_BY_CODE,
  UI_COPY,
  type AppLang,
} from './lib/i18n';
import {
  activateJuryInvite,
  buildJuryReadback,
  cancelJuryAction,
  confirmJuryAction,
  createJuryDelegationGrant,
  createJuryShopInvite,
  dispatchJuryTool,
  executeJuryGeminiToolCall,
  getJuryBootstrap,
  importJuryExcelData,
  JURY_SAMPLE_PRESETS,
  listJuryAbuseAudits,
  loadJuryAdminState,
  recordJuryAbuseAudit,
  recordJuryLiveIvrSession,
  redeemJuryDelegationInvite,
  resetJurySandbox,
  reviewJuryDelegationProposal,
  revokeJuryDelegationGrant,
  runJuryFreeTextCommand,
  runJurySamplePreset,
  simulateJuryOverdueProposal2h,
  stageJuryConfirmation,
  switchJuryBackToOwner,
  switchJuryRole,
  switchJuryShop,
  toggleJuryAdminStatus,
  toggleJuryRoutine,
  triggerJuryRoutinePreview,
  updateJuryAdminPlan,
  updateJuryPreferredLanguage,
  updateJuryVoiceSettings,
  type JuryPresetId,
} from './lib/jurySandbox';
import { syncApprovalAlertsForOwner } from './lib/delegationNotifications';
import { LiveAudioController } from './lib/liveAudio';
import { OWNER_UX_COPY } from './lib/ownerUxCopy';
import {
  buildScopeKey,
  getCounterNoiseMode,
  getTimeSavedSummary,
  loadTimeSavedEvents,
  recordTimeSavedEvent,
  setCounterNoiseMode,
  startActionTimer,
  workflowFromToolName,
  type CounterNoiseMode,
  type TimeSavedEvent,
  type TimeSavedSummary,
  type WorkflowKind,
} from './lib/timeSavedTracker';
import { WakeWordEngine } from './lib/wakeWordEngine';
import { isDelegationCompiled, isDelegationEnabled } from './shared/delegationFlag';
import { formatRemainingGrantTime, isGrantExpired } from './shared/delegationPolicy';
import {
  formatFastQueryResponse,
  parseCounterIntentTier0,
  type FastQueryPlan,
} from './shared/fastQueryRouter';
import { detectExplicitLanguageSwitchCommand } from './shared/languageSwitch';
import { getRuntimeMessages } from './shared/localizedRuntimeMessages';
import {
  ERROR_CODES,
  isSuperUserEmail,
  type AbuseAuditEventDTO,
  type AdminPlanTier,
  type AdminShopDTO,
  type AdminShopStatus,
  type AnalyticsReportDTO,
  type DelegationGrantDTO,
  type DelegationProposalDTO,
  type IvrGuardrailStatus,
  type IvrLogDTO,
  type PendingConfirmationDTO,
  type SalesPeriodBucketDTO,
  type ShopBootstrapDTO,
  type ShopInviteDTO,
  type TimeSavedSnapshotDTO,
  type ToolName,
  type UserRole,
} from './shared/toolsContract';
import {
  DEFAULT_HUMAN_VOICE,
  DEFAULT_STOP_KEYWORDS,
  DEFAULT_WAKE_WORD,
  detectAbusiveLanguage,
  matchWakeOrStopPhrase,
  mergeTranscriptChunk,
  type HumanVoiceName,
} from './shared/voiceSafetyAndWake';

declare const __ENABLE_DELEGATION__: boolean | undefined;

const DELEGATION_COMPILED_STATIC =
  typeof __ENABLE_DELEGATION__ === 'undefined' ? true : __ENABLE_DELEGATION__;

const DELEGATION_FEATURE_ACTIVE = DELEGATION_COMPILED_STATIC && isDelegationEnabled();

const LazyFloatingApprovalCard =
  typeof __ENABLE_DELEGATION__ === 'undefined' || __ENABLE_DELEGATION__
    ? lazy(() =>
        import('./components/FloatingApprovalCard').then((m) => ({
          default: m.FloatingApprovalCard,
        }))
      )
    : null;

const LazyDelegationManagerModal =
  typeof __ENABLE_DELEGATION__ === 'undefined' || __ENABLE_DELEGATION__
    ? lazy(() =>
        import('./components/DelegationManagerModal').then((m) => ({
          default: m.DelegationManagerModal,
        }))
      )
    : null;

const LazyDelegationHistoryView =
  typeof __ENABLE_DELEGATION__ === 'undefined' || __ENABLE_DELEGATION__
    ? lazy(() =>
        import('./components/DelegationHistoryView').then((m) => ({
          default: m.DelegationHistoryView,
        }))
      )
    : null;

const LazyDelegatePendingRequestsPanel =
  typeof __ENABLE_DELEGATION__ === 'undefined' || __ENABLE_DELEGATION__
    ? lazy(() =>
        import('./components/DelegationHistoryView').then((m) => ({
          default: m.DelegatePendingRequestsPanel,
        }))
      )
    : null;

const LazyDelegateInviteModal =
  typeof __ENABLE_DELEGATION__ === 'undefined' || __ENABLE_DELEGATION__
    ? lazy(() =>
        import('./components/DelegateInviteModal').then((m) => ({
          default: m.DelegateInviteModal,
        }))
      )
    : null;

type TabKey = 'counter' | 'stock' | 'cashflow' | 'analytics' | 'logs';

function inferAnalyticsKindFromTool(
  toolName: string,
  current: InlineAnalyticsKind | null
): InlineAnalyticsKind | null {
  if (toolName === 'get_analytics_report') return 'analytics';
  if (toolName === 'get_sales_summary') return current === 'analytics' ? 'analytics' : 'sales';
  if (toolName === 'get_cashflow_briefing') {
    return current === 'analytics' || current === 'sales' ? current : 'cashflow';
  }
  if (toolName === 'check_stock_all_locations' || toolName === 'get_inventory_overview') {
    return current || 'stock';
  }
  return current;
}

interface ToastMessage {
  id: string;
  tone: 'info' | 'success' | 'error';
  text: string;
}

function nowTimeStr() {
  return new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function detectIndianLanguageFromText(lines: string[], fallbackLang: AppLang): string {
  const combined = lines.join(' ');
  if (/[\u0C00-\u0C7F]/.test(combined)) return 'Telugu';
  if (/[\u0A80-\u0AFF]/.test(combined)) return 'Gujarati';
  if (/[\u0B80-\u0BFF]/.test(combined)) return 'Tamil';
  if (/[\u0C80-\u0CFF]/.test(combined)) return 'Kannada';
  if (/[\u0D00-\u0D7F]/.test(combined)) return 'Malayalam';
  if (/[\u0980-\u09FF]/.test(combined)) return 'Bengali';
  if (/[\u0A00-\u0A7F]/.test(combined)) return 'Punjabi';
  if (/[\u0900-\u097F]/.test(combined)) {
    if (fallbackLang === 'mr' || /\b(आहे|नाही|मध्ये|किती|पाठवा|दुकानात)\b/.test(combined)) {
      return 'Marathi';
    }
    return 'Hindi';
  }
  return LANGUAGE_META_BY_CODE[fallbackLang].englishName;
}

function detectGuardrailRefusal(lines: string[]): IvrGuardrailStatus {
  const botText = lines
    .filter((l) => l.startsWith('Munim Ji:') || l.startsWith('VoiceMunim:'))
    .join(' ')
    .toLowerCase();
  const refusalPatterns = [
    'maaf kijiye',
    'sirf aapke shop',
    'sirf aapki dukaan',
    'only help with your shop',
    'sirf bharatiya bhasha',
    'sirf indian language',
    'माफ़ कीजिए',
    'क्षमा',
    'క్షమించండి',
    'માફ કરશો',
  ];
  return refusalPatterns.some((p) => botText.includes(p)) ? 'out_of_scope_refused' : 'normal';
}

const LANG_PICKED_KEY = 'voicemunim_lang_picked_v1';

function hasPickedLanguageInStorage(): boolean {
  try {
    return localStorage.getItem(LANG_PICKED_KEY) === '1';
  } catch {
    return false;
  }
}

function getPickedLanguageFromStorage(): AppLang | null {
  try {
    if (localStorage.getItem(LANG_PICKED_KEY) !== '1') return null;
    const saved = localStorage.getItem('voicemunim_last_lang');
    return isValidAppLang(saved) ? saved : null;
  } catch {
    return null;
  }
}

function savePickedLanguageToStorage(nextLang: AppLang, shopId?: string): void {
  try {
    localStorage.setItem(LANG_PICKED_KEY, '1');
    localStorage.setItem('voicemunim_last_lang', nextLang);
    if (shopId) {
      localStorage.setItem(`voicemunim_lang_${shopId}`, nextLang);
    }
  } catch {
    // ignore storage errors
  }
}

function detectDefaultNativeLang(): AppLang {
  try {
    const saved = localStorage.getItem('voicemunim_last_lang');
    if (isValidAppLang(saved)) return saved;
  } catch {
    // ignore storage errors
  }
  if (typeof navigator !== 'undefined') {
    const locales = [navigator.language, ...(navigator.languages || [])].filter(Boolean);
    for (const loc of locales) {
      const code = loc.toLowerCase().split(/[-_]/)[0];
      if (code === 'mr' || code === 'gu' || code === 'te' || code === 'kn' || code === 'bn' || code === 'ta' || code === 'hi') {
        return code;
      }
    }
  }
  return 'hi';
}

function getIsAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.pathname.replace(/\/+$/, '') === '/admin';
}

export default function App() {
  const isAdminRoute = getIsAdminRoute();
  const isOnline = useOnlineStatus();
  const [user, setUser] = useState<User | null>(null);
  const [juryMode, setJuryMode] = useState<boolean>(() => {
    if (getIsAdminRoute()) return false;
    const hasJuryParam =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('jury') === '1';
    return hasJuryParam;
  });
  const [showSuperUserBanner, setShowSuperUserBanner] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('demo') === '1') return false;
    return params.get('superuser') === '1';
  });
  const [authErrorHint, setAuthErrorHint] = useState<string | null>(null);
  const [serverKeys, setServerKeys] = useState<{
    geminiConfigured: boolean;
    firebaseConfigured: boolean;
    liveWsSupported: boolean;
  }>({
    geminiConfigured: false,
    firebaseConfigured: isFirebaseConfigured,
    liveWsSupported: true,
  });
  const [authLoading, setAuthLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);

  const [bootstrap, setBootstrap] = useState<ShopBootstrapDTO | null>(null);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('counter');
  const [lang, setLang] = useState<AppLang>(() => detectDefaultNativeLang());
  const [languagePickerOpen, setLanguagePickerOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined' || getIsAdminRoute()) return false;
    return !hasPickedLanguageInStorage();
  });
  const [languagePickerFirstLaunch, setLanguagePickerFirstLaunch] = useState<boolean>(() => {
    if (typeof window === 'undefined' || getIsAdminRoute()) return false;
    return !hasPickedLanguageInStorage();
  });

  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [adminPinModalOpen, setAdminPinModalOpen] = useState(false);
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminShops, setAdminShops] = useState<AdminShopDTO[]>([]);
  const [adminIvrLogs, setAdminIvrLogs] = useState<IvrLogDTO[]>([]);
  const [adminInvites, setAdminInvites] = useState<ShopInviteDTO[]>([]);
  const [shopLoginOpen, setShopLoginOpen] = useState(false);
  const [excelModalOpen, setExcelModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [legalTermsOpen, setLegalTermsOpen] = useState(false);
  const [termsErrorHint, setTermsErrorHint] = useState(false);
  const [termsAcceptedAt, setTermsAcceptedAt] = useState<string | null>(() => {
    try {
      const raw = localStorage.getItem('munimji_terms_accepted_v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { version?: string; acceptedAt?: string };
      return parsed.version === TERMS_POLICY_VERSION && parsed.acceptedAt ? parsed.acceptedAt : null;
    } catch {
      return null;
    }
  });
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmationDTO | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [confirmationBusy, setConfirmationBusy] = useState(false);

  const [voiceMode, setVoiceMode] = useState<'ptt' | 'handsfree'>('ptt');
  const [noiseMode, setNoiseMode] = useState<CounterNoiseMode>(() => getCounterNoiseMode('default'));
  const [timeSavedEvents, setTimeSavedEvents] = useState<TimeSavedEvent[]>(() =>
    loadTimeSavedEvents('default')
  );
  const [timeSavedSummary, setTimeSavedSummary] = useState<TimeSavedSummary>(() =>
    getTimeSavedSummary('default')
  );
  const [isMicActive, setIsMicActive] = useState(false);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isWakeArmed, setIsWakeArmed] = useState(false);
  const [commandBusy, setCommandBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [sampleDataBusy, setSampleDataBusy] = useState(false);
  const [abuseAuditLogs, setAbuseAuditLogs] = useState<AbuseAuditEventDTO[]>([]);
  const [delegationManagerOpen, setDelegationManagerOpen] = useState(false);
  const [delegateInviteOpen, setDelegateInviteOpen] = useState(false);
  const [approvalCardDismissed, setApprovalCardDismissed] = useState(false);
  const [focusedProposalId, setFocusedProposalId] = useState<string | null>(null);
  const [proposalReviewBusyId, setProposalReviewBusyId] = useState<string | null>(null);
  const [liveDelegationProposals, setLiveDelegationProposals] = useState<DelegationProposalDTO[]>([]);
  const [delegationNowMs, setDelegationNowMs] = useState(() => Date.now());
  const redeemingDelegateRef = useRef(false);
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('munimji_voice_reply_v1');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [audioOutputBlocked, setAudioOutputBlocked] = useState(false);
  const [hasDriveToken, setHasDriveToken] = useState(false);
  const [transcripts, setTranscripts] = useState<TranscriptItem[]>([]);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const isSuperUser = Boolean(!juryMode && user && isSuperUserEmail(user.email, user.emailVerified));

  const buildClientExecCtx = useCallback(
    (source: ClientExecContext['source'] = 'ui'): ClientExecContext => {
      const curr = bootstrapRef.current;
      const sess = curr?.delegationSession;
      const ts = timeSavedSummaryRef.current;
      const timeSavedSnapshot: TimeSavedSnapshotDTO = {
        tasksTimed: ts.tasksTimed,
        todaySavedSec: ts.todaySavedSec,
        totalSavedSec: ts.totalSavedSec,
        avgSpeedupX: ts.avgSpeedupX,
        byWorkflow: ts.byWorkflow.map((w) => ({
          workflow: w.workflow,
          count: w.count,
          totalSavedSec: w.totalSavedSec,
          speedupX: w.speedupX,
        })),
      };
      return {
        shopId: curr?.shop.id || 'shop_gupta',
        uid: user!.uid,
        role: curr?.user.activeRole || 'owner',
        accountOwnerUid: sess?.ownerUid,
        grantId: sess?.grantId,
        delegateName: sess?.delegateName,
        delegateEmail: sess?.delegateEmail || user?.email || undefined,
        lang: langRef.current,
        source,
        timeSavedSummary: timeSavedSnapshot,
      };
    },
    [user]
  );

  const wsRef = useRef<WebSocket | null>(null);
  const audioRef = useRef<LiveAudioController | null>(null);
  const orbPulseRef = useRef<HTMLSpanElement | null>(null);
  const wakeEngineRef = useRef<WakeWordEngine | null>(null);
  const pendingWakeCommandRef = useRef<string | null>(null);
  const wakeCooldownUntilRef = useRef<number>(0);
  const audioPreBufferRef = useRef<string[]>([]);
  const activeUserBubbleIdRef = useRef<string | null>(null);
  const activeBotBubbleIdRef = useRef<string | null>(null);
  const liveAnalyticsKindRef = useRef<InlineAnalyticsKind | null>(null);
  const liveAnalyticsSnapshotRef = useRef<AnalyticsReportDTO | null>(null);
  const liveTimeSavedSnapshotRef = useRef<TimeSavedSnapshotDTO | null>(null);
  const liveAudioReceivedInTurnRef = useRef(false);
  const liveTurnOutTextRef = useRef('');
  const timeSavedSummaryRef = useRef<TimeSavedSummary>(timeSavedSummary);
  timeSavedSummaryRef.current = timeSavedSummary;
  const ttsSeqRef = useRef(0);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const commandSeqRef = useRef(0);
  const commandAbortRef = useRef<AbortController | null>(null);
  const clientIdleTimerRef = useRef<number | null>(null);
  const liveReadyRef = useRef(false);
  const liveRunIdRef = useRef(0);
  const isMicActiveRef = useRef(false);
  isMicActiveRef.current = isMicActive;
  const bootstrapRef = useRef<ShopBootstrapDTO | null>(null);
  bootstrapRef.current = bootstrap;
  const langRef = useRef<AppLang>(lang);
  langRef.current = lang;
  const juryModeRef = useRef(juryMode);
  juryModeRef.current = juryMode;
  const noiseModeRef = useRef<CounterNoiseMode>(noiseMode);
  noiseModeRef.current = noiseMode;
  const voiceReplyEnabledRef = useRef(voiceReplyEnabled);
  voiceReplyEnabledRef.current = voiceReplyEnabled;
  const serverKeysRef = useRef(serverKeys);
  serverKeysRef.current = serverKeys;
  const pendingTimersRef = useRef<Map<string, () => number>>(new Map());
  const liveToolTimerRef = useRef<(() => number) | null>(null);
  const openAdminAfterAuthRef = useRef<boolean>(
    typeof window !== 'undefined' &&
      (new URLSearchParams(window.location.search).get('mode') === 'admin' ||
        getIsAdminRoute())
  );
  const handleSendTextCommandRef = useRef<((text: string) => Promise<void>) | null>(null);
  const speakMunimTextRef = useRef<
    ((text: string, opts?: { force?: boolean; voiceNameOverride?: HumanVoiceName }) => Promise<void>) | null
  >(null);

  // Live voice session IVR telemetry refs
  const ivrActiveRef = useRef(false);
  const ivrStartMsRef = useRef(0);
  const ivrRoleRef = useRef<UserRole>('owner');
  const ivrToolsRef = useRef<string[]>([]);
  const ivrLinesRef = useRef<string[]>([]);
  const ivrCurrentTurnRoleRef = useRef<'user' | 'assistant' | null>(null);
  const ivrCurrentTurnTextRef = useRef('');

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = crypto.randomUUID();
    setToast({ id, tone, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 4500);
  }, []);

  const currentScopeKey = useCallback(() => {
    return buildScopeKey(
      user?.uid || (juryModeRef.current ? 'jury' : 'anon'),
      bootstrapRef.current?.shop.id
    );
  }, [user]);

  const refreshTimeSavedState = useCallback(
    (explicitScope?: string) => {
      const scope = explicitScope || currentScopeKey();
      const evs = loadTimeSavedEvents(scope);
      setTimeSavedEvents(evs);
      setTimeSavedSummary(getTimeSavedSummary(scope));
    },
    [currentScopeKey]
  );

  const trackTimedWorkflow = useCallback(
    (
      workflow: WorkflowKind,
      durationMs: number,
      label: string,
      source: 'voice' | 'text' | 'ui' | 'preset' = 'voice'
    ): TimeSavedEvent => {
      const scope = currentScopeKey();
      const ev = recordTimeSavedEvent({
        scopeKey: scope,
        workflow,
        durationMs,
        label,
        source,
      });
      refreshTimeSavedState(scope);
      return ev;
    },
    [currentScopeKey, refreshTimeSavedState]
  );

  const appendTranscript = useCallback(
    (
      role: TranscriptItem['role'],
      text: string,
      actionCard?: TranscriptActionCard,
      analyticsCard?: InlineAnalyticsPayload
    ) => {
      const clean = text.trim();
      if (!clean && !actionCard && !analyticsCard) return;
      activeUserBubbleIdRef.current = null;
      activeBotBubbleIdRef.current = null;
      setTranscripts((prev) => [
        ...prev.slice(-30),
        {
          id: crypto.randomUUID(),
          role,
          text: clean,
          timestamp: nowTimeStr(),
          actionCard,
          analyticsCard,
        },
      ]);
    },
    []
  );

  const appendStreamingTranscript = useCallback((role: 'user' | 'assistant', chunk: string) => {
    if (!chunk || !chunk.trim()) return;
    const targetRef = role === 'user' ? activeUserBubbleIdRef : activeBotBubbleIdRef;
    if (role === 'user') {
      activeBotBubbleIdRef.current = null;
    } else {
      activeUserBubbleIdRef.current = null;
    }

    setTranscripts((prev) => {
      const existingId = targetRef.current;
      if (existingId) {
        const idx = prev.findIndex((item) => item.id === existingId);
        if (idx >= 0) {
          const next = [...prev];
          const currentText = next[idx].text;
          const merged =
            currentText.length > 0 && chunk.startsWith(currentText)
              ? chunk
              : mergeTranscriptChunk(currentText, chunk);
          next[idx] = { ...next[idx], text: merged };
          return next;
        }
      }
      const newId = crypto.randomUUID();
      targetRef.current = newId;
      return [
        ...prev.slice(-30),
        { id: newId, role, text: chunk.trimStart(), timestamp: nowTimeStr() },
      ];
    });
  }, []);

  const upsertConfirmationCard = useCallback(
    (conf: PendingConfirmationDTO) => {
      const card: TranscriptActionCard = {
        confirmationId: conf.id,
        toolName: conf.toolName,
        title: conf.summaryHinglish,
        detail: conf.spokenReadback,
        whatsappText: conf.summaryHinglish,
        status: 'pending',
      };
      setTranscripts((prev) => {
        const idx = prev.findIndex((item) => item.actionCard?.confirmationId === conf.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...next[idx], actionCard: card };
          return next;
        }
        return [
          ...prev.slice(-30),
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            text: conf.summaryHinglish,
            timestamp: nowTimeStr(),
            actionCard: card,
          },
        ];
      });
    },
    []
  );

  const updateActionCardByConfirmation = useCallback(
    (
      confirmationId: string,
      patch: Partial<TranscriptActionCard>,
      fallbackTitle?: string
    ) => {
      setTranscripts((prev) => {
        const idx = prev.findIndex((item) => item.actionCard?.confirmationId === confirmationId);
        if (idx >= 0) {
          const next = [...prev];
          const existingCard = next[idx].actionCard!;
          next[idx] = {
            ...next[idx],
            actionCard: { ...existingCard, ...patch },
          };
          return next;
        }
        if (!fallbackTitle) return prev;
        return [
          ...prev.slice(-30),
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            text: fallbackTitle,
            timestamp: nowTimeStr(),
            actionCard: {
              confirmationId,
              toolName: patch.toolName || 'action',
              title: fallbackTitle,
              detail: patch.detail || fallbackTitle,
              whatsappText: patch.whatsappText || fallbackTitle,
              status: patch.status || 'confirmed',
              txId: patch.txId,
            },
          },
        ];
      });
    },
    []
  );

  const authedFetch = useCallback(
    async (url: string, init: RequestInit = {}, includeGoogleToken = false) => {
      if (!user) throw new Error('Not signed in');
      const idToken = await user.getIdToken();
      const headers = new Headers(init.headers || {});
      headers.set('Authorization', `Bearer ${idToken}`);
      if (init.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      if (includeGoogleToken) {
        const gToken = getCachedGoogleAccessToken();
        if (gToken) {
          headers.set('x-google-access-token', gToken);
        }
      }
      const res = await fetch(url, { ...init, headers });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(json?.error?.message || 'Request failed') as Error & {
          code?: string;
          voiceHint?: string;
        };
        err.code = json?.error?.code;
        err.voiceHint = json?.error?.voiceHintHinglish;
        throw err;
      }
      return json;
    },
    [user]
  );

  const ensureAudioController = useCallback(() => {
    let ctrl = audioRef.current;
    if (!ctrl) {
      ctrl = new LiveAudioController();
      audioRef.current = ctrl;
    }
    ctrl.setOnSpeakingChange((speaking) => {
      setIsSpeaking(speaking);
    });
    ctrl.setOnPlaybackBlocked(() => {
      setAudioOutputBlocked(true);
      showToast(getRuntimeMessages(langRef.current).voiceAudioBlocked, 'info');
    });
    ctrl.setOnRmsLevel((rms) => {
      const el = orbPulseRef.current;
      if (el) {
        const scale = 1.04 + Math.min(0.42, rms * 6.5);
        el.style.transform = `scale(${scale.toFixed(3)})`;
      }
    });
    ctrl.setOnSpeechBargeIn(() => {
      ttsSeqRef.current += 1;
      if (ttsAbortRef.current) {
        try {
          ttsAbortRef.current.abort();
        } catch {
          // ignore abort error
        }
        ttsAbortRef.current = null;
      }
      commandSeqRef.current += 1;
      if (commandAbortRef.current) {
        try {
          commandAbortRef.current.abort();
        } catch {
          // ignore abort error
        }
        commandAbortRef.current = null;
      }
    });
    ctrl.setOnLiveAudioTakeover(() => {
      ttsSeqRef.current += 1;
      if (ttsAbortRef.current) {
        try {
          ttsAbortRef.current.abort();
        } catch {
          // ignore abort error
        }
        ttsAbortRef.current = null;
      }
    });
    return ctrl;
  }, [showToast]);

  const interruptOngoingTurn = useCallback(() => {
    ttsSeqRef.current += 1;
    if (ttsAbortRef.current) {
      try {
        ttsAbortRef.current.abort();
      } catch {
        // ignore abort error
      }
      ttsAbortRef.current = null;
    }
    commandSeqRef.current += 1;
    if (commandAbortRef.current) {
      try {
        commandAbortRef.current.abort();
      } catch {
        // ignore abort error
      }
      commandAbortRef.current = null;
    }
    audioRef.current?.stopPlayback();
  }, []);

  const handleRecordAbuse = useCallback(
    (
      source: 'voice' | 'text' | 'live_ws' | 'wake_listener',
      warningMessage: string,
      matchedCategory: string,
      maskedSnippet: string
    ) => {
      interruptOngoingTurn();
      const ctrl = ensureAudioController();
      ctrl.unlockOutputSynchronously();
      ctrl.playCueChime('blocked');
      appendTranscript('system', warningMessage);
      showToast(warningMessage, 'error');
      void speakMunimTextRef.current?.(warningMessage, { force: true });

      const curr = bootstrapRef.current;
      const tenantShopId = curr?.shop.id || 'shop_gupta';
      const shopName = curr?.shop.name || 'Gupta Kirana & General Store';
      const actorRole: UserRole = curr?.user.activeRole || 'owner';

      if (juryModeRef.current && !user) {
        const ev = recordJuryAbuseAudit({
          tenantShopId,
          shopName,
          actorRole,
          language: langRef.current,
          source,
          matchedCategory,
          maskedSnippet,
        });
        setAbuseAuditLogs((prev) => [ev, ...prev.filter((x) => x.id !== ev.id)].slice(0, 40));
      } else if (user) {
        void recordAbuseAuditInFirestore(user.uid, {
          tenantShopId,
          shopName,
          actorRole,
          language: langRef.current,
          source,
          matchedCategory,
          maskedSnippet,
        })
          .then((ev) => {
            setAbuseAuditLogs((prev) => [ev, ...prev.filter((x) => x.id !== ev.id)].slice(0, 40));
          })
          .catch(() => {});
      }
    },
    [appendTranscript, ensureAudioController, interruptOngoingTurn, showToast, user]
  );

  const handleUnlockAudioOutput = useCallback(async () => {
    const ctrl = ensureAudioController();
    ctrl.unlockOutputSynchronously();
    const ok = await ctrl.resumeOutput();
    if (ok) {
      setAudioOutputBlocked(false);
      showToast(getRuntimeMessages(langRef.current).voiceAudioEnabled, 'success');
    }
  }, [ensureAudioController, showToast]);

  const handleToggleVoiceReply = useCallback(() => {
    const next = !voiceReplyEnabledRef.current;
    voiceReplyEnabledRef.current = next;
    setVoiceReplyEnabled(next);
    try {
      localStorage.setItem('munimji_voice_reply_v1', next ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    if (!next) {
      interruptOngoingTurn();
    } else {
      const ctrl = ensureAudioController();
      ctrl.unlockOutputSynchronously();
      void ctrl.resumeOutput().then((ok) => {
        if (ok) setAudioOutputBlocked(false);
      });
    }
  }, [ensureAudioController, interruptOngoingTurn]);

  const speakMunimText = useCallback(
    async (
      text: string,
      opts?: { force?: boolean; voiceNameOverride?: HumanVoiceName }
    ) => {
      const clean = text.trim();
      if (!clean) return;
      if (!opts?.force && !voiceReplyEnabledRef.current) return;
      if (!serverKeysRef.current.geminiConfigured) return;

      const audio = ensureAudioController();
      audio.unlockOutputSynchronously();
      audio.stopPlayback();
      const myPlaybackEpoch = audio.getPlaybackEpoch();
      const mySeq = ++ttsSeqRef.current;
      if (ttsAbortRef.current) {
        try {
          ttsAbortRef.current.abort();
        } catch {
          // ignore
        }
      }
      const abortCtrl = new AbortController();
      ttsAbortRef.current = abortCtrl;
      const chosenVoice: HumanVoiceName =
        opts?.voiceNameOverride ||
        bootstrapRef.current?.shop.voiceName ||
        DEFAULT_HUMAN_VOICE;

      const isTtsStillValid = () =>
        mySeq === ttsSeqRef.current &&
        !abortCtrl.signal.aborted &&
        myPlaybackEpoch === audio.getPlaybackEpoch();

      try {
        if (user) {
          const idToken = await user.getIdToken();
          if (!isTtsStillValid()) return;

          const streamRes = await fetch('/api/tts', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${idToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              text: clean,
              preferredLanguage: langRef.current,
              voiceName: chosenVoice,
              stream: true,
            }),
            signal: abortCtrl.signal,
          });
          if (!isTtsStillValid()) return;
          if (
            streamRes.ok &&
            streamRes.headers.get('X-Audio-Format') === 'pcm-24k-s16le'
          ) {
            const ok = await audio.playPcm24kStream(
              streamRes,
              abortCtrl,
              () => isTtsStillValid()
            );
            if (ok) {
              setAudioOutputBlocked(false);
              return;
            }
            if (!isTtsStillValid()) return;
          }

          if (!isTtsStillValid()) return;
          const wavRes = (await authedFetch('/api/tts', {
            method: 'POST',
            signal: abortCtrl.signal,
            body: JSON.stringify({
              text: clean,
              preferredLanguage: langRef.current,
              voiceName: chosenVoice,
            }),
          })) as { audioBase64?: string; mimeType?: string };
          if (!isTtsStillValid()) return;
          if (wavRes?.audioBase64) {
            const played = await audio.playWavBase64(
              wavRes.audioBase64,
              wavRes.mimeType || 'audio/wav'
            );
            if (played) setAudioOutputBlocked(false);
          }
          return;
        }

        if (juryModeRef.current) {
          const streamRes = await fetch('/api/jury-tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: clean,
              preferredLanguage: langRef.current,
              voiceName: chosenVoice,
              stream: true,
            }),
            signal: abortCtrl.signal,
          });
          if (!isTtsStillValid()) return;
          if (
            streamRes.ok &&
            streamRes.headers.get('X-Audio-Format') === 'pcm-24k-s16le'
          ) {
            const ok = await audio.playPcm24kStream(
              streamRes,
              abortCtrl,
              () => isTtsStillValid()
            );
            if (ok) {
              setAudioOutputBlocked(false);
              return;
            }
            if (!isTtsStillValid()) return;
          }

          if (!isTtsStillValid()) return;
          const raw = await fetch('/api/jury-tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: clean,
              preferredLanguage: langRef.current,
              voiceName: chosenVoice,
            }),
            signal: abortCtrl.signal,
          });
          if (!isTtsStillValid()) return;
          if (raw.ok) {
            const ttsRes = (await raw.json().catch(() => null)) as {
              audioBase64?: string;
              mimeType?: string;
            } | null;
            if (ttsRes?.audioBase64 && isTtsStillValid()) {
              const played = await audio.playWavBase64(
                ttsRes.audioBase64,
                ttsRes.mimeType || 'audio/wav'
              );
              if (played) setAudioOutputBlocked(false);
            }
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        console.warn('Human Gemini TTS unavailable for turn:', err);
      }
    },
    [authedFetch, ensureAudioController, user]
  );
  speakMunimTextRef.current = speakMunimText;

  const handleReplayMessageVoice = useCallback(
    (text: string) => {
      void speakMunimText(text, { force: true });
    },
    [speakMunimText]
  );

  const refreshBootstrap = useCallback(async () => {
    if (juryModeRef.current) {
      const explicitPicked = getPickedLanguageFromStorage();
      const effectiveLang = explicitPicked || langRef.current;
      langRef.current = effectiveLang;
      setLang(effectiveLang);
      const data = getJuryBootstrap(effectiveLang);
      if (data.shop.preferredLanguage !== effectiveLang) {
        data.shop = { ...data.shop, preferredLanguage: effectiveLang };
        void updateJuryPreferredLanguage(data.shop.id, effectiveLang);
      }
      setBootstrap(data);
      setPendingConfirmation(data.pendingConfirmation);
      setAbuseAuditLogs(listJuryAbuseAudits());
      setBootstrapError(null);
      return;
    }
    if (!user) return;
    try {
      setBootstrapError(null);
      const explicitPicked = getPickedLanguageFromStorage();
      const initialLangHint = explicitPicked || langRef.current;
      const data = await loadShopBootstrap(user, initialLangHint);
      try {
        const cachedRaw = localStorage.getItem(`munimji_voice_prefs_${data.shop.id}`);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw) as {
            wakeWord?: string;
            stopKeywords?: string[];
            voiceName?: HumanVoiceName;
          };
          data.shop = {
            ...data.shop,
            wakeWord: data.shop.wakeWord || cached.wakeWord || DEFAULT_WAKE_WORD,
            stopKeywords:
              data.shop.stopKeywords && data.shop.stopKeywords.length > 0
                ? data.shop.stopKeywords
                : cached.stopKeywords || [...DEFAULT_STOP_KEYWORDS],
            voiceName: data.shop.voiceName || cached.voiceName || DEFAULT_HUMAN_VOICE,
          };
        }
      } catch {
        // ignore storage errors
      }

      const shopId = data.shop.id;
      const firestoreLang = data.shop.preferredLanguage;
      let localShopLang: AppLang | null = null;
      try {
        const stored = localStorage.getItem(`voicemunim_lang_${shopId}`);
        if (isValidAppLang(stored)) {
          localShopLang = stored;
        }
      } catch {
        // ignore storage errors
      }

      // User's explicitly picked language MUST NOT be overridden by shop's saved language on reload
      const resolvedLang =
        explicitPicked ||
        (firestoreLang && isValidAppLang(firestoreLang) ? firestoreLang : localShopLang);

      if (resolvedLang) {
        langRef.current = resolvedLang;
        setLang(resolvedLang);
        data.shop = { ...data.shop, preferredLanguage: resolvedLang };
        if (explicitPicked) {
          savePickedLanguageToStorage(resolvedLang, shopId);
        } else {
          try {
            localStorage.setItem(`voicemunim_lang_${shopId}`, resolvedLang);
            localStorage.setItem('voicemunim_last_lang', resolvedLang);
          } catch {
            // ignore storage errors
          }
        }
        if (firestoreLang !== resolvedLang) {
          void updateShopPreferredLanguage(user.uid, shopId, resolvedLang).catch(() => {});
        }
      } else {
        setLanguagePickerFirstLaunch(true);
        setLanguagePickerOpen(true);
      }

      setBootstrap(data);
      setPendingConfirmation(data.pendingConfirmation);
      void listAbuseAuditLogsInFirestore(user.uid)
        .then((audits) => setAbuseAuditLogs(audits))
        .catch(() => {});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load shop data';
      setBootstrapError(msg);
    }
  }, [user]);

  const loadAdminWorkspace = useCallback(async () => {
    if (juryModeRef.current) {
      setAdminLoading(true);
      try {
        const { shops, ivrLogs, invites } = await loadJuryAdminState();
        setAdminShops(shops);
        setAdminIvrLogs(ivrLogs);
        setAdminInvites(invites);
      } finally {
        setAdminLoading(false);
      }
      return;
    }
    if (!user) return;
    setAdminLoading(true);
    try {
      const curr = bootstrapRef.current;
      const { shops, ivrLogs, invites } = await seedAndLoadAdminState(
        user.uid,
        curr?.shop.id || 'shop_gupta',
        curr?.shop.name || 'Gupta Kirana & General Store',
        curr?.receiptLogs.length || 0
      );
      setAdminShops(shops);
      setAdminIvrLogs(ivrLogs);
      setAdminInvites(invites);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : getRuntimeMessages(langRef.current).adminLoadFailed,
        'error'
      );
    } finally {
      setAdminLoading(false);
    }
  }, [showToast, user]);

  const handleLoadSampleData = useCallback(async () => {
    if (!user || !isSuperUser) return;
    ensureAudioController().unlockOutputSynchronously();
    setSampleDataBusy(true);
    try {
      const curr = bootstrapRef.current;
      const res = await loadAllSampleTestDataInFirestore(
        user,
        curr?.shop.id || 'shop_gupta',
        curr?.shop.name || 'Gupta Kirana & General Store'
      );
      await refreshBootstrap();
      if (adminUnlocked) {
        await loadAdminWorkspace();
      }
      const rm = getRuntimeMessages(langRef.current);
      const msg = rm.sampleDataLoadedToast(res.storesSeeded, res.itemsUpdated);
      showToast(msg, 'success');
      appendTranscript('system', msg);
      void speakMunimText(rm.sampleDataLoadedSpoken);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : getRuntimeMessages(langRef.current).sampleDataFailed,
        'error'
      );
    } finally {
      setSampleDataBusy(false);
    }
  }, [
    adminUnlocked,
    appendTranscript,
    ensureAudioController,
    isSuperUser,
    loadAdminWorkspace,
    refreshBootstrap,
    showToast,
    speakMunimText,
    user,
  ]);

  useEffect(() => {
    let cancelled = false;
    const probeHealth = async (attempt = 0) => {
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!cancelled && data?.keys) {
          setServerKeys({
            geminiConfigured: Boolean(data.keys.geminiConfigured),
            firebaseConfigured: Boolean(data.keys.firebaseConfigured),
            liveWsSupported: data.liveWsSupported !== false,
          });
        }
      } catch {
        if (!cancelled && attempt < 3) {
          window.setTimeout(() => void probeHealth(attempt + 1), 1500);
        }
      }
    };
    void probeHealth();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const unsub = subscribeAuthState((nextUser) => {
      setUser(nextUser);
      setHasDriveToken(Boolean(getCachedGoogleAccessToken()));
      setAuthLoading(false);
      if (!nextUser && !juryModeRef.current) {
        setBootstrap(null);
        setPendingConfirmation(null);
        setTranscripts([]);
        setAdminUnlocked(false);
        setAdminPinModalOpen(false);
        setShopLoginOpen(false);
        if (hasPickedLanguageInStorage() || getIsAdminRoute()) {
          setLanguagePickerOpen(false);
          setLanguagePickerFirstLaunch(false);
        }
        setAdminInvites([]);
      } else if (nextUser && openAdminAfterAuthRef.current && !juryModeRef.current) {
        openAdminAfterAuthRef.current = false;
        setAdminPinModalOpen(true);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if ((user || juryMode) && !redeemingDelegateRef.current) {
      void refreshBootstrap();
    }
  }, [user, juryMode, refreshBootstrap]);

  useEffect(() => {
    if (bootstrap?.user.activeRole === 'delegate' && activeTab === 'cashflow') {
      setActiveTab('counter');
    }
  }, [bootstrap?.user.activeRole, activeTab]);

  useEffect(() => {
    if (
      !DELEGATION_FEATURE_ACTIVE ||
      juryMode ||
      !user ||
      !bootstrap ||
      bootstrap.user.activeRole !== 'owner'
    ) {
      setLiveDelegationProposals([]);
      return;
    }
    const unsub = subscribeOwnerDelegationProposals(
      user.uid,
      bootstrap.shop.id,
      (list) => {
        setLiveDelegationProposals(list);
        if (list.some((p) => p.status === 'pending')) {
          syncApprovalAlertsForOwner(list, (pid) => {
            setFocusedProposalId(pid);
            setApprovalCardDismissed(false);
          });
        }
      },
      () => {
        // Fallback to bootstrap proposals if live listener fails
      }
    );
    return () => unsub();
  }, [bootstrap, juryMode, user]);

  useEffect(() => {
    if (!DELEGATION_FEATURE_ACTIVE) return;
    const id = window.setInterval(() => {
      setDelegationNowMs(Date.now());
      const curr = bootstrapRef.current;
      if (curr?.user.activeRole === 'owner') {
        const list =
          !juryModeRef.current && user
            ? liveDelegationProposals
            : curr.delegationProposals || [];
        if (list.some((p) => p.status === 'pending')) {
          syncApprovalAlertsForOwner(list, (pid) => {
            setFocusedProposalId(pid);
            setApprovalCardDismissed(false);
          });
        }
      }
    }, 30_000);
    return () => window.clearInterval(id);
  }, [liveDelegationProposals, user]);

  useEffect(() => {
    const scope = currentScopeKey();
    const savedNoise = getCounterNoiseMode(scope);
    noiseModeRef.current = savedNoise;
    setNoiseMode(savedNoise);
    audioRef.current?.setNoiseProfile(savedNoise);
    refreshTimeSavedState(scope);
  }, [bootstrap?.shop.id, currentScopeKey, juryMode, refreshTimeSavedState, user]);

  const flushIvrTurn = useCallback(() => {
    const role = ivrCurrentTurnRoleRef.current;
    const text = ivrCurrentTurnTextRef.current.trim();
    if (role && text) {
      const prefix = role === 'user' ? 'User' : 'Munim Ji';
      ivrLinesRef.current.push(`${prefix}: ${text}`);
    }
    ivrCurrentTurnRoleRef.current = null;
    ivrCurrentTurnTextRef.current = '';
  }, []);

  const stopLiveVoice = useCallback(async (reason?: string) => {
    liveRunIdRef.current += 1;
    liveReadyRef.current = false;
    pendingWakeCommandRef.current = null;
    audioPreBufferRef.current = [];
    activeUserBubbleIdRef.current = null;
    activeBotBubbleIdRef.current = null;
    liveAnalyticsKindRef.current = null;
    if (clientIdleTimerRef.current) {
      window.clearTimeout(clientIdleTimerRef.current);
      clientIdleTimerRef.current = null;
    }
    if (wakeEngineRef.current?.isRunning()) {
      await wakeEngineRef.current.stop();
    }
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        ws.close();
      } catch {
        // ignore close error
      }
    }

    const wasSessionActive = ivrActiveRef.current;
    ivrActiveRef.current = false;
    let recordedAudioUrl: string | null = null;
    if (audioRef.current) {
      recordedAudioUrl = await audioRef.current.stopSessionRecording();
      audioRef.current.pauseMic();
    }
    if (orbPulseRef.current) {
      orbPulseRef.current.style.transform = '';
    }

    setIsMicActive(false);
    setIsLiveConnected(false);
    setIsSpeaking(false);
    if (reason) {
      appendTranscript('system', reason);
    }

    if (wasSessionActive && (user || juryModeRef.current)) {
      flushIvrTurn();
      const durationSeconds = Math.max(1, Math.round((Date.now() - ivrStartMsRef.current) / 1000));
      const lines = [...ivrLinesRef.current];
      const toolsTriggered = [...ivrToolsRef.current];
      const actorRole = ivrRoleRef.current;
      const currShop = bootstrapRef.current;
      const language = detectIndianLanguageFromText(lines, langRef.current);
      const guardrailStatus = detectGuardrailRefusal(lines);

      if (lines.length > 0 || toolsTriggered.length > 0 || recordedAudioUrl || durationSeconds >= 2) {
        if (juryModeRef.current && !user) {
          void recordJuryLiveIvrSession({
            tenantShopId: currShop?.shop.id || 'shop_gupta',
            shopName: currShop?.shop.name || 'Gupta Kirana & General Store',
            actorRole,
            language,
            durationSeconds,
            toolsTriggered,
            guardrailStatus,
            transcriptLines: lines,
            audioDataUrl: recordedAudioUrl,
          }).catch((err) => {
            console.error('Failed to persist Jury live IVR session:', err);
          });
        } else if (user) {
          void recordLiveIvrSession(user.uid, {
            tenantShopId: currShop?.shop.id || 'shop_gupta',
            shopName: currShop?.shop.name || 'Gupta Kirana & General Store',
            actorRole,
            language,
            durationSeconds,
            toolsTriggered,
            guardrailStatus,
            transcriptLines: lines,
            audioDataUrl: recordedAudioUrl,
            totalReceiptsCount: currShop?.receiptLogs.length || 0,
          }).catch((err) => {
            console.error('Failed to persist live IVR session:', err);
          });
        }
      }
    }
  }, [appendTranscript, flushIvrTurn, user]);

  const stopLiveVoiceRef = useRef(stopLiveVoice);
  stopLiveVoiceRef.current = stopLiveVoice;

  useEffect(() => {
    return () => {
      void wakeEngineRef.current?.stop();
      wakeEngineRef.current = null;
      void stopLiveVoiceRef.current();
      void audioRef.current?.stopAll();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isMicActive) return;
    const handleGestureUnlock = () => {
      audioRef.current?.unlockOutputSynchronously();
    };
    window.addEventListener('pointerdown', handleGestureUnlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleGestureUnlock);
    };
  }, [isMicActive]);

  const resetClientIdleTimer = useCallback(() => {
    if (clientIdleTimerRef.current) {
      window.clearTimeout(clientIdleTimerRef.current);
    }
    clientIdleTimerRef.current = window.setTimeout(() => {
      void stopLiveVoice(UI_COPY[langRef.current].app.idleDisconnect);
    }, 20000);
  }, [stopLiveVoice]);

  const applyServerEvents = useCallback(
    async (events: Array<{ type: string; payload: unknown }>) => {
      let needsRefresh = false;
      for (const ev of events) {
        if (ev.type === 'confirmation:pending' && ev.payload) {
          const conf = ev.payload as PendingConfirmationDTO;
          if (!pendingTimersRef.current.has(conf.id)) {
            pendingTimersRef.current.set(conf.id, liveToolTimerRef.current || startActionTimer());
            liveToolTimerRef.current = null;
          }
          setDuplicateWarning(null);
          setPendingConfirmation(conf);
          upsertConfirmationCard(conf);
        } else if (ev.type === 'confirmation:cancelled') {
          const p = (ev.payload || {}) as { confirmationId?: string };
          if (p.confirmationId) {
            pendingTimersRef.current.delete(p.confirmationId);
            updateActionCardByConfirmation(p.confirmationId, { status: 'cancelled' });
          }
          setPendingConfirmation(null);
          setDuplicateWarning(null);
        } else if (ev.type === 'state:updated') {
          needsRefresh = true;
          const p = (ev.payload || {}) as {
            toolName?: string;
            result?: Record<string, unknown>;
          };
          const res = p.result;
          if (res) {
            const isProposalPending = DELEGATION_FEATURE_ACTIVE && res.pendingApproval === true;
            const proposalSummary =
              typeof res.summaryText === 'string' ? res.summaryText : undefined;
            const receipt = typeof res.receiptPreview === 'string' ? res.receiptPreview : undefined;
            const msgText = typeof res.messageText === 'string' ? res.messageText : undefined;
            const txId =
              typeof res.txId === 'string'
                ? res.txId
                : typeof res.txOutId === 'string'
                ? res.txOutId
                : undefined;
            if (isProposalPending) {
              const rm = getRuntimeMessages(langRef.current);
              const pendingMsg = rm.delegatePendingApproval(proposalSummary);
              showToast(pendingMsg, 'info');
              if (p.toolName && p.toolName !== 'undo_last_action') {
                setTranscripts((prev) => {
                  const pendingIdx = [...prev]
                    .reverse()
                    .findIndex((item) => item.actionCard?.status === 'pending');
                  if (pendingIdx >= 0) {
                    const actualIdx = prev.length - 1 - pendingIdx;
                    const next = [...prev];
                    const oldCard = next[actualIdx].actionCard!;
                    next[actualIdx] = {
                      ...next[actualIdx],
                      actionCard: {
                        ...oldCard,
                        status: 'pending',
                        title: rm.delegatePendingTitle,
                        detail: proposalSummary || oldCard.detail,
                      },
                    };
                    return next;
                  }
                  return prev;
                });
              }
            } else {
              const elapsedMs = liveToolTimerRef.current ? liveToolTimerRef.current() : 900;
              liveToolTimerRef.current = null;
              const savedEv = trackTimedWorkflow(
                workflowFromToolName(p.toolName || 'update_stock'),
                elapsedMs,
                p.toolName || 'Voice ledger action',
                'voice'
              );
              const savedHint = OWNER_UX_COPY[langRef.current].savedFasterToast(savedEv.savedSec);
              const summaryMsg = `${receipt || msgText || UI_COPY[langRef.current].app.ledgerSaved} · ${savedHint}`;
              showToast(summaryMsg, 'success');
              if (p.toolName && p.toolName !== 'undo_last_action') {
                setTranscripts((prev) => {
                  const pendingIdx = [...prev]
                    .reverse()
                    .findIndex((item) => item.actionCard?.status === 'pending');
                  if (pendingIdx >= 0) {
                    const actualIdx = prev.length - 1 - pendingIdx;
                    const next = [...prev];
                    const oldCard = next[actualIdx].actionCard!;
                    next[actualIdx] = {
                      ...next[actualIdx],
                      actionCard: {
                        ...oldCard,
                        status: 'confirmed',
                        txId: txId || oldCard.txId,
                        whatsappText: receipt || msgText || oldCard.whatsappText,
                      },
                    };
                    return next;
                  }
                  return prev;
                });
              }
            }
          }
        }
      }
      if (needsRefresh) {
        void refreshBootstrap();
      }
    },
    [
      refreshBootstrap,
      showToast,
      trackTimedWorkflow,
      updateActionCardByConfirmation,
      upsertConfirmationCard,
    ]
  );

  const startLiveVoice = useCallback(async (trailingWakeCommand?: string) => {
    if (bootstrapRef.current?.shop.adminStatus === 'paused') {
      showToast(UI_COPY[langRef.current].counter.pausedNoticeTitle, 'error');
      return;
    }
    interruptOngoingTurn();
    // Release any running wake listener cleanly before acquiring live hardware mic
    if (wakeEngineRef.current?.isRunning()) {
      await wakeEngineRef.current.stop();
      setIsWakeArmed(false);
    }

    // Synchronously create & unlock output AudioContext BEFORE any await (Safari/Chrome autoplay rule)
    interruptOngoingTurn();
    const preAudio = ensureAudioController();
    preAudio.unlockOutputSynchronously();
    void preAudio.resumeOutput().then((ok) => {
      if (ok) setAudioOutputBlocked(false);
    });

    pendingWakeCommandRef.current = trailingWakeCommand?.trim() || null;

    let geminiReady = serverKeysRef.current.geminiConfigured;
    let liveWsSupported = serverKeysRef.current.liveWsSupported;
    const externalLiveWsUrl = (
      (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_LIVE_WS_URL ||
      ''
    )
      .trim()
      .replace(/\/+$/, '');
    if (!geminiReady) {
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data?.keys) {
            geminiReady = Boolean(data.keys.geminiConfigured);
            liveWsSupported = data.liveWsSupported !== false;
            setServerKeys({
              geminiConfigured: geminiReady,
              firebaseConfigured: Boolean(data.keys.firebaseConfigured),
              liveWsSupported,
            });
          }
        }
      } catch {
        // fall through to browser continuous SpeechRecognition fallback
      }
    }
    const canUseLiveWs = Boolean(geminiReady && (liveWsSupported || externalLiveWsUrl));
    if (!canUseLiveWs) {
      if (juryModeRef.current || geminiReady) {
        if (WakeWordEngine.isSupported()) {
          let engine = wakeEngineRef.current;
          if (!engine) {
            engine = new WakeWordEngine();
            wakeEngineRef.current = engine;
          }
          const currShop = bootstrapRef.current?.shop;
          setIsMicActive(true);
          const startedOk = engine.start({
            mode: 'direct-command',
            lang: langRef.current,
            wakeWord: currShop?.wakeWord || DEFAULT_WAKE_WORD,
            stopKeywords: currShop?.stopKeywords || [...DEFAULT_STOP_KEYWORDS],
            onWakeTriggered: (cmd) => {
              ensureAudioController().playCueChime('wake');
              if (cmd) {
                void handleSendTextCommandRef.current?.(cmd);
              }
            },
            onStopTriggered: (matchedPhrase) => {
              ensureAudioController().playCueChime('stop');
              interruptOngoingTurn();
              void stopLiveVoice(getRuntimeMessages(langRef.current).stoppedNotice(matchedPhrase));
            },
            onAbuseDetected: (abuse) => {
              handleRecordAbuse(
                'wake_listener',
                abuse.warningMessage,
                abuse.matchedCategory || 'abusive_language',
                abuse.maskedSnippet || '***'
              );
            },
            onDirectTranscript: (spokenCmd) => {
              void handleSendTextCommandRef.current?.(spokenCmd);
            },
            onPermissionDenied: (msg) => {
              setIsMicActive(false);
              setIsLiveConnected(false);
              showToast(msg, 'error');
            },
            onListening: () => {
              setIsLiveConnected(true);
            },
            onSpeechError: (code, fatal) => {
              if (!fatal) return;
              setIsMicActive(false);
              setIsLiveConnected(false);
              const rm = getRuntimeMessages(langRef.current);
              showToast(
                code === 'network'
                  ? rm.micNetworkError
                  : code === 'language-not-supported'
                  ? rm.micLangUnsupported
                  : rm.micStoppedCode(code),
                'error'
              );
            },
          });
          if (startedOk) {
            if (pendingWakeCommandRef.current) {
              const trailing = pendingWakeCommandRef.current;
              pendingWakeCommandRef.current = null;
              void handleSendTextCommandRef.current?.(trailing);
            }
            return;
          }
          setIsMicActive(false);
        }
        const rmFallback = getRuntimeMessages(langRef.current);
        showToast(
          geminiReady ? rmFallback.liveWsUnavailable : rmFallback.browserVoiceUnavailable,
          'info'
        );
        return;
      }
      const msg = getRuntimeMessages(langRef.current).geminiKeyNotSet;
      appendTranscript('system', msg);
      showToast(msg, 'error');
      return;
    }
    if (!user && !juryModeRef.current) return;

    const runId = ++liveRunIdRef.current;
    liveReadyRef.current = false;
    liveAudioReceivedInTurnRef.current = false;
    liveTurnOutTextRef.current = '';
    audioPreBufferRef.current = [];
    activeUserBubbleIdRef.current = null;
    activeBotBubbleIdRef.current = null;
    liveAnalyticsKindRef.current = null;
    ivrActiveRef.current = false;
    ivrStartMsRef.current = Date.now();
    ivrRoleRef.current = bootstrapRef.current?.user.activeRole || 'owner';
    ivrToolsRef.current = [];
    ivrLinesRef.current = [];
    ivrCurrentTurnRoleRef.current = null;
    ivrCurrentTurnTextRef.current = '';

    setIsMicActive(true);
    setIsLiveConnected(false);
    setIsSpeaking(false);

    const audio = ensureAudioController();

    try {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const isJuryDirect = juryModeRef.current && !user;
      const tokenPromise = isJuryDirect ? Promise.resolve('') : user!.getIdToken();

      // Start mic capture AND WebSocket/token resolution in parallel so Gemini Live is ready immediately
      const micPromise = audio.startMic(
        (base64Pcm) => {
          if (!base64Pcm) return;
          if (Date.now() < wakeCooldownUntilRef.current) return;
          const activeWs = wsRef.current;
          if (activeWs && activeWs.readyState === WebSocket.OPEN && liveReadyRef.current) {
            resetClientIdleTimer();
            activeWs.send(JSON.stringify({ type: 'audio', data: base64Pcm }));
          } else if (!pendingWakeCommandRef.current && audioPreBufferRef.current.length < 40) {
            audioPreBufferRef.current.push(base64Pcm);
          }
        },
        0.008,
        voiceMode === 'handsfree',
        noiseModeRef.current
      );

      const attachWsHandlers = (ws: WebSocket) => {
        ws.onopen = () => {
          if (runId !== liveRunIdRef.current) {
            ws.close();
            return;
          }
          const curr = bootstrapRef.current;
          ws.send(
            JSON.stringify({
              type: 'init',
              role: curr?.user.activeRole || 'owner',
              locations: curr?.locations || [],
              preferredLanguage: langRef.current,
              noiseProfile: noiseModeRef.current,
              voiceName: curr?.shop.voiceName || DEFAULT_HUMAN_VOICE,
              wakeWord: curr?.shop.wakeWord || DEFAULT_WAKE_WORD,
              stopKeywords: curr?.shop.stopKeywords || [...DEFAULT_STOP_KEYWORDS],
            })
          );
          resetClientIdleTimer();
        };

        ws.onmessage = async (event) => {
          if (runId !== liveRunIdRef.current) return;
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'ready') {
              liveAudioReceivedInTurnRef.current = false;
              liveTurnOutTextRef.current = '';
              const pendingWake = pendingWakeCommandRef.current;
              const bufferedFrames = pendingWake ? [] : audioPreBufferRef.current;
              audioPreBufferRef.current = [];
              for (const frame of bufferedFrames) {
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({ type: 'audio', data: frame }));
                }
              }
              liveReadyRef.current = true;
              setIsLiveConnected(true);
              resetClientIdleTimer();
              if (pendingWake && ws.readyState === WebSocket.OPEN) {
                pendingWakeCommandRef.current = null;
                wakeCooldownUntilRef.current = Date.now() + 450;
                appendTranscript('user', pendingWake);
                ws.send(JSON.stringify({ type: 'text', text: pendingWake }));
              }
            } else if (msg.type === 'audio' && msg.data) {
              liveAudioReceivedInTurnRef.current = true;
              ttsSeqRef.current += 1;
              if (ttsAbortRef.current) {
                try {
                  ttsAbortRef.current.abort();
                } catch {
                  // ignore
                }
                ttsAbortRef.current = null;
              }
              resetClientIdleTimer();
              try {
                audio.playPcm24kChunk(msg.data);
              } catch (audioErr) {
                console.error('Audio playback failed:', audioErr);
              }
            } else if (msg.type === 'abusive_blocked') {
              ivrCurrentTurnTextRef.current = '';
              handleRecordAbuse(
                'live_ws',
                String(msg.warningMessage || 'Please keep the conversation respectful.'),
                String(msg.matchedCategory || 'abusive_language'),
                String(msg.maskedSnippet || '***')
              );
            } else if (msg.type === 'stop_keyword_detected') {
              audio.playCueChime('stop');
              interruptOngoingTurn();
              await stopLiveVoice(
                getRuntimeMessages(langRef.current).stoppedNotice(String(msg.matchedPhrase || 'Stop'))
              );
            } else if (msg.type === 'language_switched' && isValidAppLang(msg.lang)) {
              const targetLang = msg.lang;
              const confirmText = String(msg.confirmation || '');
              interruptOngoingTurn();
              await stopLiveVoice();
              langRef.current = targetLang;
              setLang(targetLang);
              const shopId = bootstrapRef.current?.shop.id;
              savePickedLanguageToStorage(targetLang, shopId);
              wakeEngineRef.current?.updateConfig({ lang: targetLang });
              if (shopId) {
                if (juryModeRef.current) {
                  void updateJuryPreferredLanguage(shopId, targetLang);
                } else if (user) {
                  void updateShopPreferredLanguage(user.uid, shopId, targetLang).catch(() => {});
                }
                setBootstrap((prev) =>
                  prev ? { ...prev, shop: { ...prev.shop, preferredLanguage: targetLang } } : prev
                );
              }
              if (confirmText) {
                appendTranscript('assistant', confirmText);
                void speakMunimText(confirmText);
              }
            } else if (msg.type === 'interrupted') {
              interruptOngoingTurn();
              liveAudioReceivedInTurnRef.current = false;
              liveTurnOutTextRef.current = '';
              activeBotBubbleIdRef.current = null;
              flushIvrTurn();
            } else if (msg.type === 'turn_complete') {
              const turnOutText = liveTurnOutTextRef.current.trim();
              const hadNativeAudio = liveAudioReceivedInTurnRef.current;
              liveAudioReceivedInTurnRef.current = false;
              liveTurnOutTextRef.current = '';

              const pendingKind = liveAnalyticsKindRef.current;
              const pendingSnapshot = liveAnalyticsSnapshotRef.current;
              const pendingTimeSaved = liveTimeSavedSnapshotRef.current;
              const targetBotId = activeBotBubbleIdRef.current;
              const currBootstrap = bootstrapRef.current;
              if (turnOutText.length > 0 || targetBotId !== null) {
                const cardAnalytics = pendingSnapshot || currBootstrap?.analyticsReport;
                if (pendingKind && cardAnalytics) {
                  const tsCurr = timeSavedSummaryRef.current;
                  const fallbackTs: TimeSavedSnapshotDTO = {
                    tasksTimed: tsCurr.tasksTimed,
                    todaySavedSec: tsCurr.todaySavedSec,
                    totalSavedSec: tsCurr.totalSavedSec,
                    avgSpeedupX: tsCurr.avgSpeedupX,
                    byWorkflow: tsCurr.byWorkflow.map((w) => ({
                      workflow: w.workflow,
                      count: w.count,
                      totalSavedSec: w.totalSavedSec,
                      speedupX: w.speedupX,
                    })),
                  };
                  const cardPayload: InlineAnalyticsPayload = {
                    kind: pendingKind,
                    analytics: cardAnalytics,
                    cashflow: currBootstrap?.cashflowBriefing,
                    timeSaved: pendingTimeSaved ?? fallbackTs,
                  };
                  setTranscripts((prev) => {
                    let idx = targetBotId ? prev.findIndex((t) => t.id === targetBotId) : -1;
                    if (idx < 0) {
                      const revIdx = [...prev]
                        .reverse()
                        .findIndex((t) => t.role === 'assistant' && !t.actionCard);
                      if (revIdx >= 0) idx = prev.length - 1 - revIdx;
                    }
                    if (idx < 0) return prev;
                    const next = [...prev];
                    next[idx] = { ...next[idx], analyticsCard: cardPayload };
                    return next;
                  });
                }
                liveAnalyticsKindRef.current = null;
                liveAnalyticsSnapshotRef.current = null;
                liveTimeSavedSnapshotRef.current = null;
                activeUserBubbleIdRef.current = null;
                activeBotBubbleIdRef.current = null;
              }
              flushIvrTurn();
              if (
                !hadNativeAudio &&
                !audio.isSpeaking() &&
                turnOutText.length > 0 &&
                voiceReplyEnabledRef.current
              ) {
                void speakMunimText(turnOutText);
              }
            } else if (msg.type === 'input_transcript' && msg.text) {
              resetClientIdleTimer();
              if (ttsAbortRef.current || audio.isSpeaking()) {
                interruptOngoingTurn();
              }
              const currTurnInput =
                ivrCurrentTurnRoleRef.current === 'user'
                  ? mergeTranscriptChunk(ivrCurrentTurnTextRef.current, String(msg.text))
                  : String(msg.text);
              const localAbuse = detectAbusiveLanguage(currTurnInput, langRef.current);
              if (localAbuse.blocked) {
                ivrCurrentTurnTextRef.current = '';
                handleRecordAbuse(
                  'voice',
                  localAbuse.warningMessage,
                  localAbuse.matchedCategory || 'abusive_language',
                  localAbuse.maskedSnippet || '***'
                );
                return;
              }
              appendStreamingTranscript('user', msg.text);
              if (ivrCurrentTurnRoleRef.current && ivrCurrentTurnRoleRef.current !== 'user') {
                flushIvrTurn();
              }
              ivrCurrentTurnRoleRef.current = 'user';
              const prev = ivrCurrentTurnTextRef.current;
              ivrCurrentTurnTextRef.current =
                prev.length > 0 && String(msg.text).startsWith(prev)
                  ? String(msg.text)
                  : mergeTranscriptChunk(prev, String(msg.text));
            } else if (msg.type === 'output_transcript' && msg.text) {
              appendStreamingTranscript('assistant', msg.text);
              const prevOut = liveTurnOutTextRef.current;
              liveTurnOutTextRef.current =
                prevOut.length > 0 && String(msg.text).startsWith(prevOut)
                  ? String(msg.text)
                  : mergeTranscriptChunk(prevOut, String(msg.text));
              if (ivrCurrentTurnRoleRef.current && ivrCurrentTurnRoleRef.current !== 'assistant') {
                flushIvrTurn();
              }
              ivrCurrentTurnRoleRef.current = 'assistant';
              const prev = ivrCurrentTurnTextRef.current;
              ivrCurrentTurnTextRef.current =
                prev.length > 0 && String(msg.text).startsWith(prev)
                  ? String(msg.text)
                  : mergeTranscriptChunk(prev, String(msg.text));
            } else if (msg.type === 'tool_call') {
              liveAudioReceivedInTurnRef.current = false;
              liveTurnOutTextRef.current = '';
              resetClientIdleTimer();
              activeUserBubbleIdRef.current = null;
              flushIvrTurn();
              const toolNameStr = String(msg.name || '');
              liveToolTimerRef.current = startActionTimer();
              if (toolNameStr) {
                ivrToolsRef.current.push(toolNameStr);
                liveAnalyticsKindRef.current = inferAnalyticsKindFromTool(
                  toolNameStr,
                  liveAnalyticsKindRef.current
                );
              }
              const currShopId = bootstrapRef.current?.shop.id || 'shop_gupta';
              const currRole: UserRole = bootstrapRef.current?.user.activeRole || 'owner';
              const queuedEvents: Array<{ type: string; payload: unknown }> = [];
              const response =
                juryModeRef.current && !user
                  ? await executeJuryGeminiToolCall(
                      toolNameStr,
                      (msg.args as Record<string, unknown>) || {},
                      langRef.current,
                      (ev) => queuedEvents.push(ev)
                    )
                  : await executeGeminiToolCallOnClient(
                      buildClientExecCtx('voice'),
                      toolNameStr,
                      (msg.args as Record<string, unknown>) || {},
                      (ev) => queuedEvents.push(ev)
                    );
              if (queuedEvents.length > 0) {
                void applyServerEvents(queuedEvents);
              }
              if (toolNameStr === 'get_analytics_report' && response && typeof response === 'object') {
                const resObj = (response as { result?: Record<string, unknown> }).result;
                if (resObj && typeof resObj === 'object') {
                  if (resObj.report && typeof resObj.report === 'object') {
                    liveAnalyticsSnapshotRef.current = resObj.report as AnalyticsReportDTO;
                  }
                  if ('timeSaved' in resObj) {
                    liveTimeSavedSnapshotRef.current =
                      (resObj.timeSaved as TimeSavedSnapshotDTO | null) ?? null;
                  }
                }
              }
              if (ws.readyState === WebSocket.OPEN && runId === liveRunIdRef.current) {
                ws.send(
                  JSON.stringify({
                    type: 'tool_response',
                    callId: msg.callId,
                    name: msg.name,
                    response,
                  })
                );
              }
            } else if (
              msg.type === 'confirmation:pending' ||
              msg.type === 'confirmation:cancelled' ||
              msg.type === 'state:updated'
            ) {
              void applyServerEvents([{ type: msg.type, payload: msg.payload }]);
            } else if (msg.type === 'idle_timeout') {
              await stopLiveVoice(UI_COPY[langRef.current].app.idleDisconnect);
            } else if (msg.type === 'error') {
              showToast(
                msg.message || getRuntimeMessages(langRef.current).liveVoiceError,
                'error'
              );
              await stopLiveVoice();
            }
          } catch (wsErr) {
            console.error('Live WS message handling error:', wsErr);
          }
        };

        ws.onerror = () => {
          if (runId === liveRunIdRef.current) {
            showToast(getRuntimeMessages(langRef.current).liveConnError, 'error');
          }
        };

        ws.onclose = (ev) => {
          if (runId === liveRunIdRef.current) {
            if (ev.code !== 1000 && ev.code !== 1005) {
              const reasonMsg =
                ev.reason || getRuntimeMessages(langRef.current).liveDisconnected(String(ev.code));
              showToast(reasonMsg, 'error');
            }
            void stopLiveVoice();
          }
        };
      };

      const liveWsBaseUrl = externalLiveWsUrl || `${proto}//${window.location.host}/ws/live`;

      let earlyWs: WebSocket | null = null;
      if (isJuryDirect) {
        earlyWs = new WebSocket(`${liveWsBaseUrl}?jury=1`);
        wsRef.current = earlyWs;
        attachWsHandlers(earlyWs);
      }

      const [started, idToken] = await Promise.all([micPromise, tokenPromise]);

      if (!started || runId !== liveRunIdRef.current) {
        earlyWs?.close();
        return;
      }

      ivrActiveRef.current = true;
      audio.startSessionRecording();

      if (!earlyWs) {
        const ws = new WebSocket(
          `${liveWsBaseUrl}?token=${encodeURIComponent(idToken)}`
        );
        wsRef.current = ws;
        attachWsHandlers(ws);
      }
    } catch (err) {
      if (runId === liveRunIdRef.current) {
        const rmMic = getRuntimeMessages(langRef.current);
        let friendlyMsg = err instanceof Error ? err.message : rmMic.micPermissionDenied;
        if (err instanceof DOMException) {
          if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
            friendlyMsg = rmMic.micPermissionDenied;
          } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
            friendlyMsg = rmMic.micNotFound;
          } else if (err.name === 'NotReadableError') {
            friendlyMsg = rmMic.micBusy;
          }
        }
        appendTranscript('system', friendlyMsg);
        showToast(friendlyMsg, 'error');
        await stopLiveVoice();
      }
    }
  }, [
    appendStreamingTranscript,
    appendTranscript,
    applyServerEvents,
    ensureAudioController,
    flushIvrTurn,
    handleRecordAbuse,
    interruptOngoingTurn,
    lang,
    resetClientIdleTimer,
    showToast,
    speakMunimText,
    stopLiveVoice,
    user,
    voiceMode,
  ]);

  const startLiveVoiceRef = useRef(startLiveVoice);
  startLiveVoiceRef.current = startLiveVoice;

  // Auto-arm hands-free wake-word detector ("Ok Munim Ji" + regional stop words) when standby
  useEffect(() => {
    const shouldArmWake =
      voiceMode === 'handsfree' &&
      !isMicActive &&
      (Boolean(user) || juryMode) &&
      bootstrap?.shop.adminStatus !== 'paused' &&
      !settingsModalOpen &&
      !pinModalOpen &&
      !adminUnlocked &&
      !shopLoginOpen &&
      !excelModalOpen;

    if (!shouldArmWake) {
      // While a mic session is active, startLiveVoice owns the speech engine
      // (direct-command fallback). Do not stop it from here.
      if (isMicActive) {
        setIsWakeArmed(false);
        return;
      }
      if (wakeEngineRef.current?.isRunning()) {
        void wakeEngineRef.current.stop();
      }
      setIsWakeArmed(false);
      return;
    }

    if (!WakeWordEngine.isSupported()) {
      setIsWakeArmed(false);
      return;
    }

    let engine = wakeEngineRef.current;
    if (!engine) {
      engine = new WakeWordEngine();
      wakeEngineRef.current = engine;
    }

    const wakeWord = bootstrap?.shop.wakeWord || DEFAULT_WAKE_WORD;
    const stopKeywords = bootstrap?.shop.stopKeywords || [...DEFAULT_STOP_KEYWORDS];

    if (engine.isRunning()) {
      engine.updateConfig({ lang, wakeWord, stopKeywords });
      setIsWakeArmed(true);
      return;
    }

    const startedOk = engine.start({
      mode: 'wake-only',
      lang,
      wakeWord,
      stopKeywords,
      onWakeTriggered: (trailingCmd) => {
        setIsWakeArmed(false);
        ensureAudioController().playCueChime('wake');
        void startLiveVoiceRef.current(trailingCmd);
      },
      onStopTriggered: (matchedPhrase) => {
        ensureAudioController().playCueChime('stop');
        interruptOngoingTurn();
        showToast(getRuntimeMessages(langRef.current).stoppedNotice(matchedPhrase), 'info');
      },
      onAbuseDetected: (abuse) => {
        handleRecordAbuse(
          'wake_listener',
          abuse.warningMessage,
          abuse.matchedCategory || 'abusive_language',
          abuse.maskedSnippet || '***'
        );
      },
      onPermissionDenied: (msg) => {
        setIsWakeArmed(false);
        showToast(msg, 'error');
      },
    });
    setIsWakeArmed(startedOk);
  }, [
    adminUnlocked,
    bootstrap?.shop.adminStatus,
    bootstrap?.shop.stopKeywords,
    bootstrap?.shop.wakeWord,
    ensureAudioController,
    excelModalOpen,
    handleRecordAbuse,
    interruptOngoingTurn,
    isMicActive,
    juryMode,
    lang,
    pinModalOpen,
    settingsModalOpen,
    shopLoginOpen,
    showToast,
    user,
    voiceMode,
  ]);

  const handleToggleMic = async () => {
    if (isMicActive) {
      ensureAudioController().playCueChime('stop');
      interruptOngoingTurn();
      await stopLiveVoice();
    } else {
      await startLiveVoice();
    }
  };

  const handleChangeVoiceMode = async (mode: 'ptt' | 'handsfree') => {
    setVoiceMode(mode);
    if (isMicActive) {
      await stopLiveVoice();
    } else if (mode === 'ptt' && wakeEngineRef.current?.isRunning()) {
      await wakeEngineRef.current.stop();
      setIsWakeArmed(false);
    }
  };

  const handleChangeNoiseMode = (mode: CounterNoiseMode) => {
    const scope = currentScopeKey();
    const next = setCounterNoiseMode(mode, scope);
    noiseModeRef.current = next;
    setNoiseMode(next);
    audioRef.current?.setNoiseProfile(next);
    const uxCopy = OWNER_UX_COPY[langRef.current];
    showToast(next === 'noisy' ? uxCopy.busyShopHint : uxCopy.quietShopHint, 'info');
  };

  const handleRunNoiseCheck = async () => {
    const ctrl = audioRef.current ?? new LiveAudioController();
    audioRef.current = ctrl;
    return ctrl.measureAmbientNoise(1500);
  };

  const handleSendTextCommand = async (text: string) => {
    if (!user && !juryModeRef.current) return;
    const trimmed = text.trim();
    if (!trimmed) return;

    const currShopMeta = bootstrapRef.current?.shop;
    const stopOrWake = matchWakeOrStopPhrase(
      trimmed,
      currShopMeta?.wakeWord,
      currShopMeta?.stopKeywords
    );
    if (stopOrWake.type === 'stop') {
      ensureAudioController().playCueChime('stop');
      interruptOngoingTurn();
      const stopMsg = getRuntimeMessages(langRef.current).stoppedNotice(
        stopOrWake.matchedPhrase || 'Stop'
      );
      if (isMicActiveRef.current) {
        await stopLiveVoice(stopMsg);
      } else {
        appendTranscript('system', stopMsg);
      }
      return;
    }

    const abuse = detectAbusiveLanguage(trimmed, langRef.current);
    if (abuse.blocked) {
      handleRecordAbuse(
        'text',
        abuse.warningMessage,
        abuse.matchedCategory || 'abusive_language',
        abuse.maskedSnippet || '***'
      );
      return;
    }

    const cleanCommandText =
      stopOrWake.type === 'wake' && stopOrWake.trailingCommand.trim().length > 0
        ? stopOrWake.trailingCommand.trim()
        : trimmed;

    // Instant barge-in cancellation for rapid back-to-back questions + subtle wake chime (no conflicting OS speech voice)
    interruptOngoingTurn();
    const audioCtrl = ensureAudioController();
    audioCtrl.unlockOutputSynchronously();

    const explicitSwitch = detectExplicitLanguageSwitchCommand(cleanCommandText);
    if (explicitSwitch) {
      appendTranscript('user', cleanCommandText);
      const nextLang = explicitSwitch.targetLang;
      langRef.current = nextLang;
      setLang(nextLang);
      const shopId = bootstrapRef.current?.shop.id;
      savePickedLanguageToStorage(nextLang, shopId);
      wakeEngineRef.current?.updateConfig({ lang: nextLang });
      if (isMicActiveRef.current) {
        await stopLiveVoice();
      }
      if (shopId) {
        if (juryModeRef.current) {
          await updateJuryPreferredLanguage(shopId, nextLang);
          await refreshBootstrap();
        } else if (user) {
          setBootstrap((prev) =>
            prev ? { ...prev, shop: { ...prev.shop, preferredLanguage: nextLang } } : prev
          );
          void updateShopPreferredLanguage(user.uid, shopId, nextLang).catch(() => {});
        }
      }
      appendTranscript('assistant', explicitSwitch.confirmation);
      void speakMunimText(explicitSwitch.confirmation);
      return;
    }

    if (voiceReplyEnabledRef.current) {
      audioCtrl.playCueChime('wake');
    }

    const mySeq = ++commandSeqRef.current;
    const abortCtrl = new AbortController();
    commandAbortRef.current = abortCtrl;
    setCommandBusy(true);
    const stopTimer = startActionTimer();
    appendTranscript('user', cleanCommandText);

    const runStepTool = async (
      toolName: string,
      toolArgs: Record<string, unknown>,
      currRole: UserRole,
      currShopId: string,
      queuedEvents: Array<{ type: string; payload: unknown }>
    ): Promise<Record<string, unknown>> => {
      if (juryModeRef.current && !user) {
        return executeJuryGeminiToolCall(
          toolName,
          toolArgs,
          langRef.current,
          (ev) => queuedEvents.push(ev)
        );
      }
      return executeGeminiToolCallOnClient(
        buildClientExecCtx('voice'),
        toolName,
        toolArgs,
        (ev) => queuedEvents.push(ev)
      );
    };

    try {
      const currBefore = bootstrapRef.current;
      const currRoleInit: UserRole = currBefore?.user.activeRole || 'owner';
      const currShopIdInit = currBefore?.shop.id || 'shop_gupta';

      // Step 1 Tier 0: Zero-LLM deterministic intent + date-range parser (<5ms)
      const tier0 = parseCounterIntentTier0(cleanCommandText, currRoleInit, langRef.current);
      if (tier0.matched) {
        if (tier0.rbacDenied && tier0.rbacMessage) {
          audioCtrl.cancelInstantAck();
          appendTranscript('assistant', tier0.rbacMessage);
          void speakMunimText(tier0.rbacMessage);
          return;
        }
        if (tier0.plan) {
          const queuedEvents: Array<{ type: string; payload: unknown }> = [];
          const stepResults = await Promise.all(
            tier0.plan.steps.map(async (s) => ({
              name: s.name,
              args: s.args,
              out: await runStepTool(s.name, s.args, currRoleInit, currShopIdInit, queuedEvents),
            }))
          );
          if (mySeq !== commandSeqRef.current || abortCtrl.signal.aborted) return;
          if (queuedEvents.length > 0) {
            await applyServerEvents(queuedEvents);
            if (mySeq !== commandSeqRef.current) return;
          }
          const formatted = formatFastQueryResponse(
            stepResults,
            langRef.current,
            tier0.plan.rangeUnit || 'weekly'
          );
          const cardSource =
            juryModeRef.current && !user ? getJuryBootstrap(langRef.current) : bootstrapRef.current;
          const tier0Analytics = formatted.analyticsSnapshot || cardSource?.analyticsReport;
          const analyticsCard: InlineAnalyticsPayload | undefined =
            formatted.analyticsKind && tier0Analytics
              ? {
                  kind: formatted.analyticsKind,
                  analytics: tier0Analytics,
                  cashflow: cardSource?.cashflowBriefing,
                  timeSaved: formatted.timeSavedSnapshot ?? null,
                  periodBuckets: formatted.periodBuckets,
                  collapsedSummaryText: formatted.collapsedSummaryText,
                }
              : undefined;
          const ev = trackTimedWorkflow('stock_lookup', stopTimer(), cleanCommandText, 'text');
          showToast(
            OWNER_UX_COPY[langRef.current].savedFasterToast(ev.savedSec),
            analyticsCard ? 'success' : 'info'
          );
          audioCtrl.cancelInstantAck();
          appendTranscript('assistant', formatted.reply, undefined, analyticsCard);
          void speakMunimText(formatted.reply);
          return;
        }
      }

      if (juryModeRef.current && !serverKeysRef.current.geminiConfigured) {
        const res = await runJuryFreeTextCommand(cleanCommandText, langRef.current);
        if (mySeq !== commandSeqRef.current) return;
        await refreshBootstrap();
        if (mySeq !== commandSeqRef.current) return;
        const updated = getJuryBootstrap(langRef.current);
        const analyticsCard: InlineAnalyticsPayload | undefined = res.analyticsKind
          ? {
              kind: res.analyticsKind,
              analytics: res.analyticsSnapshot || updated.analyticsReport,
              cashflow: updated.cashflowBriefing,
              timeSaved: res.timeSavedSnapshot ?? null,
              periodBuckets: res.periodBuckets,
              collapsedSummaryText: res.collapsedSummaryText,
            }
          : undefined;
        audioCtrl.cancelInstantAck();
        if (res.stagedConfirmation) {
          pendingTimersRef.current.set(res.stagedConfirmation.id, stopTimer);
          setDuplicateWarning(null);
          setPendingConfirmation(res.stagedConfirmation);
          upsertConfirmationCard(res.stagedConfirmation);
          void speakMunimText(
            res.stagedConfirmation.spokenReadback || res.stagedConfirmation.summaryHinglish
          );
        } else {
          const ev = trackTimedWorkflow('stock_lookup', stopTimer(), cleanCommandText, 'text');
          showToast(OWNER_UX_COPY[langRef.current].savedFasterToast(ev.savedSec), 'success');
          appendTranscript('assistant', res.assistantReply, undefined, analyticsCard);
          void speakMunimText(res.assistantReply);
        }
        return;
      }

      if (!serverKeysRef.current.geminiConfigured) {
        audioCtrl.cancelInstantAck();
        const msg = getRuntimeMessages(langRef.current).geminiKeyNotSet;
        appendTranscript('system', msg);
        showToast(msg, 'error');
        return;
      }

      const history = transcripts
        .filter((t) => t.role === 'user' || t.role === 'assistant')
        .slice(-4)
        .map((t) => ({
          role: t.role === 'user' ? ('user' as const) : ('model' as const),
          parts: [{ text: t.text }],
        }));

      const contents: Array<Record<string, unknown>> = [
        ...history,
        { role: 'user', parts: [{ text: cleanCommandText }] },
      ];

      let finalReply = '';
      let lastStagedReadback = '';
      let inlineKind: InlineAnalyticsKind | null = null;
      let inlineAnalyticsSnapshot: AnalyticsReportDTO | undefined;
      let inlineTimeSavedSnapshot: TimeSavedSnapshotDTO | null | undefined;
      let inlinePeriodBuckets: SalesPeriodBucketDTO[] | undefined;
      let inlineCollapsedSummary: string | undefined;

      for (let step = 0; step < 6; step++) {
        if (mySeq !== commandSeqRef.current || abortCtrl.signal.aborted) return;
        const curr = bootstrapRef.current;
        const currRole: UserRole = curr?.user.activeRole || 'owner';
        const currShopId = curr?.shop.id || 'shop_gupta';
        let res: Record<string, any>;
        if (juryModeRef.current && !user) {
          const rawRes = await fetch('/api/jury-command', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: abortCtrl.signal,
            body: JSON.stringify({
              role: currRole,
              locations: curr?.locations || [],
              preferredLanguage: langRef.current,
              contents,
            }),
          });
          res = await rawRes.json().catch(() => ({}));
          if (!rawRes.ok) {
            throw new Error(res?.error?.message || 'GEMINI_API_KEY key not set');
          }
        } else {
          res = await authedFetch('/api/command', {
            method: 'POST',
            signal: abortCtrl.signal,
            body: JSON.stringify({
              role: currRole,
              locations: curr?.locations || [],
              preferredLanguage: langRef.current,
              contents,
            }),
          });
        }

        if (mySeq !== commandSeqRef.current || abortCtrl.signal.aborted) return;

        if (res.status === 'done') {
          finalReply = res.reply || '';
          break;
        }

        if (res.status === 'fast_plan' && res.plan?.steps) {
          const fastPlan = res.plan as FastQueryPlan;
          const queuedEvents: Array<{ type: string; payload: unknown }> = [];
          const stepResults = await Promise.all(
            fastPlan.steps.map(async (s) => {
              inlineKind = inferAnalyticsKindFromTool(s.name, inlineKind);
              return {
                name: s.name,
                args: s.args,
                out: await runStepTool(s.name, s.args, currRole, currShopId, queuedEvents),
              };
            })
          );
          if (mySeq !== commandSeqRef.current || abortCtrl.signal.aborted) return;
          if (queuedEvents.length > 0) {
            await applyServerEvents(queuedEvents);
            if (mySeq !== commandSeqRef.current) return;
          }
          const formatted = formatFastQueryResponse(
            stepResults,
            langRef.current,
            fastPlan.rangeUnit || 'weekly'
          );
          inlineKind = formatted.analyticsKind || inlineKind;
          inlineAnalyticsSnapshot = formatted.analyticsSnapshot || inlineAnalyticsSnapshot;
          inlineTimeSavedSnapshot =
            formatted.timeSavedSnapshot !== undefined
              ? formatted.timeSavedSnapshot
              : inlineTimeSavedSnapshot;
          inlinePeriodBuckets = formatted.periodBuckets;
          inlineCollapsedSummary = formatted.collapsedSummaryText;
          finalReply = formatted.reply;
          break;
        }

        const calls = Array.isArray(res.functionCalls)
          ? (res.functionCalls as Array<{ id: string; name: string; args: Record<string, unknown> }>)
          : [];
        if (calls.length === 0) {
          finalReply = res.reply || UI_COPY[langRef.current].app.fallbackDone;
          break;
        }

        if (res.modelContent) {
          contents.push(res.modelContent);
        } else {
          contents.push({
            role: 'model',
            parts: calls.map((c) => ({ functionCall: { name: c.name, args: c.args } })),
          });
        }

        const queuedEvents: Array<{ type: string; payload: unknown }> = [];
        const responseParts = await Promise.all(
          calls.map(async (call) => {
            inlineKind = inferAnalyticsKindFromTool(call.name, inlineKind);
            const toolOut = await runStepTool(
              call.name,
              call.args || {},
              currRole,
              currShopId,
              queuedEvents
            );
            const resultObj =
              toolOut.result && typeof toolOut.result === 'object'
                ? (toolOut.result as Record<string, unknown>)
                : null;
            if (call.name === 'get_sales_summary' && resultObj && Array.isArray(resultObj.periods)) {
              inlinePeriodBuckets = resultObj.periods as SalesPeriodBucketDTO[];
              inlineCollapsedSummary =
                typeof resultObj.collapsedSummaryText === 'string'
                  ? resultObj.collapsedSummaryText
                  : undefined;
            }
            if (call.name === 'get_analytics_report' && resultObj) {
              if (resultObj.report && typeof resultObj.report === 'object') {
                inlineAnalyticsSnapshot = resultObj.report as AnalyticsReportDTO;
              }
              if ('timeSaved' in resultObj) {
                inlineTimeSavedSnapshot = (resultObj.timeSaved as TimeSavedSnapshotDTO | null) ?? null;
              }
            }
            return {
              functionResponse: {
                id: call.id,
                name: call.name,
                response: toolOut,
              },
            };
          })
        );
        if (mySeq !== commandSeqRef.current || abortCtrl.signal.aborted) return;

        if (queuedEvents.length > 0) {
          for (const ev of queuedEvents) {
            if (ev.type === 'confirmation:pending' && ev.payload) {
              const conf = ev.payload as PendingConfirmationDTO;
              if (conf.spokenReadback || conf.summaryHinglish) {
                lastStagedReadback = conf.spokenReadback || conf.summaryHinglish;
              }
            }
          }
          await applyServerEvents(queuedEvents);
          if (mySeq !== commandSeqRef.current) return;
        }
        contents.push({ role: 'user', parts: responseParts });
      }

      if (mySeq !== commandSeqRef.current || abortCtrl.signal.aborted) return;
      audioCtrl.cancelInstantAck();

      if (finalReply) {
        const currAfter =
          juryModeRef.current && !user ? getJuryBootstrap(langRef.current) : bootstrapRef.current;
        const cardAnalytics = inlineAnalyticsSnapshot || currAfter?.analyticsReport;
        const analyticsCard: InlineAnalyticsPayload | undefined =
          inlineKind && cardAnalytics
            ? {
                kind: inlineKind,
                analytics: cardAnalytics,
                cashflow: currAfter?.cashflowBriefing,
                timeSaved: inlineTimeSavedSnapshot ?? null,
                periodBuckets: inlinePeriodBuckets,
                collapsedSummaryText: inlineCollapsedSummary,
              }
            : undefined;
        if (!pendingConfirmation && !analyticsCard) {
          const ev = trackTimedWorkflow('stock_lookup', stopTimer(), cleanCommandText, 'text');
          showToast(OWNER_UX_COPY[langRef.current].savedFasterToast(ev.savedSec), 'info');
        } else if (analyticsCard) {
          const ev = trackTimedWorkflow('stock_lookup', stopTimer(), cleanCommandText, 'text');
          showToast(OWNER_UX_COPY[langRef.current].savedFasterToast(ev.savedSec), 'success');
        }
        appendTranscript('assistant', finalReply, undefined, analyticsCard);
        void speakMunimText(finalReply);
      } else if (lastStagedReadback) {
        void speakMunimText(lastStagedReadback);
      }
    } catch (err) {
      if (
        mySeq !== commandSeqRef.current ||
        (err instanceof DOMException && err.name === 'AbortError')
      ) {
        return;
      }
      audioCtrl.cancelInstantAck();
      if (juryModeRef.current && !user) {
        try {
          const fallback = await runJuryFreeTextCommand(cleanCommandText, langRef.current);
          if (mySeq !== commandSeqRef.current) return;
          await refreshBootstrap();
          const updated = getJuryBootstrap(langRef.current);
          const analyticsCard: InlineAnalyticsPayload | undefined = fallback.analyticsKind
            ? {
                kind: fallback.analyticsKind,
                analytics: fallback.analyticsSnapshot || updated.analyticsReport,
                cashflow: updated.cashflowBriefing,
                timeSaved: fallback.timeSavedSnapshot ?? null,
                periodBuckets: fallback.periodBuckets,
                collapsedSummaryText: fallback.collapsedSummaryText,
              }
            : undefined;
          if (fallback.stagedConfirmation) {
            pendingTimersRef.current.set(fallback.stagedConfirmation.id, stopTimer);
            setDuplicateWarning(null);
            setPendingConfirmation(fallback.stagedConfirmation);
            upsertConfirmationCard(fallback.stagedConfirmation);
            void speakMunimText(
              fallback.stagedConfirmation.spokenReadback ||
                fallback.stagedConfirmation.summaryHinglish
            );
          } else {
            const ev = trackTimedWorkflow('stock_lookup', stopTimer(), cleanCommandText, 'text');
            showToast(OWNER_UX_COPY[langRef.current].savedFasterToast(ev.savedSec), 'success');
            appendTranscript('assistant', fallback.assistantReply, undefined, analyticsCard);
            void speakMunimText(fallback.assistantReply);
          }
          return;
        } catch {
          // fall through to standard toast
        }
      }
      const msg =
        err instanceof Error ? err.message : getRuntimeMessages(langRef.current).commandFailed;
      appendTranscript('system', msg);
      showToast(msg, 'error');
    } finally {
      if (mySeq === commandSeqRef.current) {
        setCommandBusy(false);
      }
    }
  };
  handleSendTextCommandRef.current = handleSendTextCommand;

  const handleRunJuryPreset = async (presetId: JuryPresetId) => {
    interruptOngoingTurn();
    ensureAudioController().unlockOutputSynchronously();
    if (!juryModeRef.current && user) {
      const preset = JURY_SAMPLE_PRESETS.find((p) => p.id === presetId);
      if (preset) {
        await handleSendTextCommand(preset.promptByLang[langRef.current]);
      }
      return;
    }

    const mySeq = ++commandSeqRef.current;
    setCommandBusy(true);
    const stopTimer = startActionTimer();
    try {
      const res = await runJurySamplePreset(presetId, langRef.current);
      if (mySeq !== commandSeqRef.current) return;
      appendTranscript('user', res.userPrompt);
      await refreshBootstrap();
      if (mySeq !== commandSeqRef.current) return;
      const updated = getJuryBootstrap(langRef.current);
      const analyticsCard: InlineAnalyticsPayload | undefined = res.analyticsKind
        ? {
            kind: res.analyticsKind,
            analytics: updated.analyticsReport,
            cashflow: updated.cashflowBriefing,
          }
        : undefined;
      if (res.stagedConfirmation) {
        pendingTimersRef.current.set(res.stagedConfirmation.id, stopTimer);
        setDuplicateWarning(null);
        setPendingConfirmation(res.stagedConfirmation);
        upsertConfirmationCard(res.stagedConfirmation);
        void speakMunimText(
          res.stagedConfirmation.spokenReadback || res.stagedConfirmation.summaryHinglish
        );
      } else {
        const ev = trackTimedWorkflow('stock_lookup', stopTimer(), res.userPrompt, 'preset');
        showToast(OWNER_UX_COPY[langRef.current].savedFasterToast(ev.savedSec), 'success');
        appendTranscript('assistant', res.assistantReply, undefined, analyticsCard);
        void speakMunimText(res.assistantReply);
      }
    } catch (err) {
      if (mySeq !== commandSeqRef.current) return;
      const msg =
        err instanceof ClientGuardrailError
          ? err.toolError.voiceHintHinglish || err.message
          : err instanceof Error
          ? err.message
          : getRuntimeMessages(langRef.current).presetFailed;
      appendTranscript('system', msg);
      showToast(msg, 'error');
    } finally {
      if (mySeq === commandSeqRef.current) {
        setCommandBusy(false);
      }
    }
  };

  const handleStageConfirmation = async (toolName: string, args: Record<string, unknown>) => {
    if (!user && !juryModeRef.current) return;
    interruptOngoingTurn();
    ensureAudioController().unlockOutputSynchronously();
    const stopTimer = startActionTimer();
    try {
      setDuplicateWarning(null);
      const currRole: UserRole = bootstrapRef.current?.user.activeRole || 'owner';
      const currShopId = bootstrapRef.current?.shop.id || 'shop_gupta';
      const currLang = langRef.current;
      if (juryModeRef.current) {
        enforceRbac(currRole, toolName, currLang);
        const { normalizedArgs, summaryHinglish, spokenReadback } = await buildJuryReadback(
          toolName as ToolName,
          args,
          currLang
        );
        const staged = await stageJuryConfirmation(
          toolName as ToolName,
          normalizedArgs,
          summaryHinglish,
          spokenReadback,
          currLang
        );
        pendingTimersRef.current.set(staged.id, stopTimer);
        setPendingConfirmation(staged);
        upsertConfirmationCard(staged);
        void speakMunimText(staged.spokenReadback || staged.summaryHinglish);
        return;
      }
      const execCtx = buildClientExecCtx('ui');
      enforceRbac(execCtx.role, toolName, currLang);
      const { normalizedArgs, summaryHinglish, spokenReadback } = await buildClientReadback(
        execCtx,
        toolName as ToolName,
        args
      );
      const staged = await stageClientConfirmation(
        execCtx,
        toolName as ToolName,
        normalizedArgs,
        summaryHinglish,
        spokenReadback
      );
      pendingTimersRef.current.set(staged.id, stopTimer);
      setPendingConfirmation(staged);
      upsertConfirmationCard(staged);
      void speakMunimText(staged.spokenReadback || staged.summaryHinglish);
    } catch (err) {
      const msg =
        err instanceof ClientGuardrailError
          ? err.toolError.voiceHintHinglish || err.message
          : err instanceof Error
          ? err.message
          : getRuntimeMessages(langRef.current).stageFailed;
      showToast(msg, 'error');
    }
  };

  const handleConfirmPending = async (id: string, forceDuplicate = false) => {
    if (!user && !juryModeRef.current) return;
    setConfirmationBusy(true);
    const localTimer = pendingTimersRef.current.get(id) || startActionTimer();
    try {
      const currLang = langRef.current;
      const toolKind = pendingConfirmation?.toolName || 'update_stock';
      const label = pendingConfirmation?.summaryHinglish || toolKind;
      const out = juryModeRef.current
        ? await confirmJuryAction(id, forceDuplicate, currLang)
        : await confirmClientAction(
            buildClientExecCtx('ui'),
            id,
            forceDuplicate
          );
      const res = (out.result || {}) as Record<string, unknown>;
      const isProposalPending = DELEGATION_FEATURE_ACTIVE && res.pendingApproval === true;
      const proposalSummary = typeof res.summaryText === 'string' ? res.summaryText : undefined;
      const txId =
        typeof res.txId === 'string'
          ? res.txId
          : typeof res.txOutId === 'string'
          ? res.txOutId
          : undefined;
      const receiptText =
        typeof res.receiptPreview === 'string'
          ? res.receiptPreview
          : typeof res.messageText === 'string'
          ? res.messageText
          : undefined;

      pendingTimersRef.current.delete(id);
      setPendingConfirmation(null);
      setDuplicateWarning(null);

      if (isProposalPending) {
        const rm = getRuntimeMessages(currLang);
        const pendingMsg = rm.delegatePendingApproval(proposalSummary);
        updateActionCardByConfirmation(
          id,
          {
            status: 'pending',
            title: rm.delegatePendingTitle,
            detail: proposalSummary || label,
          },
          pendingMsg
        );
        showToast(pendingMsg, 'info');
      } else {
        const savedEv = trackTimedWorkflow(
          workflowFromToolName(toolKind),
          localTimer(),
          label,
          'ui'
        );
        const savedHint = OWNER_UX_COPY[currLang].savedFasterToast(savedEv.savedSec);

        updateActionCardByConfirmation(
          id,
          {
            status: 'confirmed',
            txId,
            ...(receiptText ? { whatsappText: receiptText } : {}),
          },
          receiptText || UI_COPY[currLang].app.ledgerSaved
        );
        showToast(`${receiptText || UI_COPY[currLang].app.ledgerSaved} · ${savedHint}`, 'success');
      }
      await refreshBootstrap();
    } catch (err) {
      if (err instanceof ClientGuardrailError) {
        if (err.toolError.code === ERROR_CODES.DUPLICATE_WRITE_DETECTED) {
          setDuplicateWarning(err.toolError.voiceHintHinglish || err.message);
        } else {
          showToast(err.toolError.voiceHintHinglish || err.message, 'error');
          if (err.toolError.code === ERROR_CODES.CONFIRMATION_EXPIRED) {
            updateActionCardByConfirmation(id, { status: 'expired' });
            setPendingConfirmation(null);
            setDuplicateWarning(null);
          }
        }
      } else {
        showToast(
          err instanceof Error ? err.message : getRuntimeMessages(langRef.current).confirmationFailed,
          'error'
        );
      }
    } finally {
      setConfirmationBusy(false);
    }
  };

  const handleCancelPending = async (id: string) => {
    if (!user && !juryModeRef.current) return;
    setConfirmationBusy(true);
    try {
      if (juryModeRef.current) {
        await cancelJuryAction(id);
      } else {
        await cancelClientAction(buildClientExecCtx('ui'), id);
      }
      setPendingConfirmation(null);
      setDuplicateWarning(null);
      updateActionCardByConfirmation(id, { status: 'cancelled' });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : getRuntimeMessages(langRef.current).cancelFailed,
        'error'
      );
    } finally {
      setConfirmationBusy(false);
    }
  };

  const handleExpiredConfirmation = useCallback(() => {
    setPendingConfirmation((prev) => {
      if (prev) {
        updateActionCardByConfirmation(prev.id, { status: 'expired' });
      }
      return null;
    });
    setDuplicateWarning(null);
  }, [updateActionCardByConfirmation]);

  const handleSwitchRole = async (targetRole: UserRole, pin: string) => {
    if (!user && !juryModeRef.current) return;
    const currLang = langRef.current;
    if (juryModeRef.current) {
      await switchJuryRole(targetRole, pin, currLang);
    } else {
      await switchRoleInFirestore(user!.uid, targetRole, pin, currLang);
    }
    showToast(
      targetRole === 'owner'
        ? UI_COPY[currLang].app.roleSwitchedOwner
        : UI_COPY[currLang].app.roleSwitchedStaff,
      'success'
    );
    await refreshBootstrap();
  };

  const handleUndoLatest = async () => {
    const latest = bootstrap?.voiceLogs.find((l) => l.canUndo);
    if (!latest) return;
    await handleUndoTx(latest.txId);
  };

  const handleUndoTx = async (txId: string) => {
    if (!user && !juryModeRef.current) return;
    interruptOngoingTurn();
    const stopTimer = startActionTimer();
    try {
      const currLang = langRef.current;
      if (juryModeRef.current) {
        await dispatchJuryTool('undo_last_action', { targetTxId: txId }, currLang);
      } else {
        await dispatchClientTool(
          buildClientExecCtx('undo'),
          'undo_last_action',
          { targetTxId: txId }
        );
      }
      const ev = trackTimedWorkflow('undo_reversal', stopTimer(), `Undo ${txId}`, 'ui');
      const savedHint = OWNER_UX_COPY[currLang].savedFasterToast(ev.savedSec);
      setTranscripts((prev) =>
        prev.map((item) =>
          item.actionCard?.txId === txId
            ? { ...item, actionCard: { ...item.actionCard, status: 'reverted' } }
            : item
        )
      );
      showToast(`${UI_COPY[currLang].app.txReversed} · ${savedHint}`, 'success');
      appendTranscript('system', UI_COPY[currLang].app.txReversedTimeline);
      await refreshBootstrap();
    } catch (err) {
      const msg =
        err instanceof ClientGuardrailError
          ? err.toolError.voiceHintHinglish || err.message
          : err instanceof Error
          ? err.message
          : getRuntimeMessages(langRef.current).undoExpiredFallback;
      showToast(msg, 'error');
    }
  };

  const handleImportExcel = async (payload: ExcelImportInput) => {
    if (!user && !juryModeRef.current) {
      throw new Error('Sign in required');
    }
    const stopTimer = startActionTimer();
    const currShopId = bootstrapRef.current?.shop.id || 'shop_gupta';
    const currLang = langRef.current;
    const result = juryModeRef.current
      ? await importJuryExcelData(payload, currLang)
      : await importExcelDataToFirestore(user!.uid, currShopId, payload, currLang);
    const ev = trackTimedWorkflow('excel_sync', stopTimer(), `Import ${payload.fileName}`, 'ui');
    showToast(
      `${result.summaryText} · ${OWNER_UX_COPY[currLang].savedFasterToast(ev.savedSec)}`,
      'success'
    );
    appendTranscript('assistant', result.summaryText, {
      toolName: 'excel_import',
      title: UI_COPY[currLang].app.excelSyncedTitle(payload.fileName),
      detail: result.summaryText,
      whatsappText: result.summaryText,
      status: 'confirmed',
    });
    await refreshBootstrap();
    return result;
  };

  const handleSimulateWhatsappUndo = async () => {
    if (!user && !juryModeRef.current) return;
    interruptOngoingTurn();
    try {
      const currLang = langRef.current;
      if (juryModeRef.current) {
        await dispatchJuryTool('undo_last_action', { targetTxId: null }, currLang);
      } else {
        await dispatchClientTool(
          buildClientExecCtx('whatsapp'),
          'undo_last_action',
          { targetTxId: null }
        );
      }
      showToast(UI_COPY[currLang].app.whatsappUndoProcessed, 'success');
      await refreshBootstrap();
    } catch (err) {
      const msg =
        err instanceof ClientGuardrailError
          ? err.toolError.voiceHintHinglish || err.message
          : err instanceof Error
          ? err.message
          : getRuntimeMessages(langRef.current).nothingRecentToUndo;
      showToast(msg, 'error');
    }
  };

  const handleToggleRoutine = async (slot: 'morning' | 'evening', enabled: boolean) => {
    if (!user && !juryModeRef.current) return;
    try {
      if (juryModeRef.current) {
        await toggleJuryRoutine(slot, enabled);
      } else {
        const currShopId = bootstrapRef.current?.shop.id || 'shop_gupta';
        await toggleRoutineInFirestore(user!.uid, currShopId, slot, enabled);
      }
      await refreshBootstrap();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : getRuntimeMessages(langRef.current).routineUpdateFailed,
        'error'
      );
    }
  };

  const handleTriggerRoutine = async (slot: 'morning' | 'evening') => {
    if (!user && !juryModeRef.current) return;
    interruptOngoingTurn();
    try {
      const currRole: UserRole = bootstrapRef.current?.user.activeRole || 'owner';
      const currShopId = bootstrapRef.current?.shop.id || 'shop_gupta';
      const currLang = langRef.current;
      const message = juryModeRef.current
        ? await triggerJuryRoutinePreview(slot, currLang)
        : await triggerRoutinePreviewInFirestore(
            { shopId: currShopId, uid: user!.uid, role: currRole, lang: currLang, source: 'ui' },
            slot
          );
      showToast(message || UI_COPY[currLang].app.briefingLogged, 'success');
      await refreshBootstrap();
    } catch (err) {
      const msg =
        err instanceof ClientGuardrailError
          ? err.toolError.voiceHintHinglish || err.message
          : err instanceof Error
          ? err.message
          : getRuntimeMessages(langRef.current).briefingTriggerFailed;
      showToast(msg, 'error');
    }
  };

  const handleSelectLanguage = async (nextLang: AppLang) => {
    setLanguagePickerOpen(false);
    setLanguagePickerFirstLaunch(false);
    langRef.current = nextLang;
    setLang(nextLang);
    const shopId = bootstrapRef.current?.shop.id;
    savePickedLanguageToStorage(nextLang, shopId);
    wakeEngineRef.current?.updateConfig({ lang: nextLang });
    if (isMicActive) {
      await stopLiveVoice();
    }
    if (juryModeRef.current && shopId) {
      await updateJuryPreferredLanguage(shopId, nextLang);
      await refreshBootstrap();
    } else if (user && shopId) {
      setBootstrap((prev) =>
        prev
          ? {
              ...prev,
              shop: { ...prev.shop, preferredLanguage: nextLang },
            }
          : prev
      );
      try {
        await updateShopPreferredLanguage(user.uid, shopId, nextLang);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : getRuntimeMessages(nextLang).languageSaveFailed,
          'error'
        );
      }
    }
    showToast(
      UI_COPY[nextLang].app.languageSaved(LANGUAGE_META_BY_CODE[nextLang].nativeName),
      'success'
    );
  };

  const handleSaveVoiceSettings = async (input: {
    wakeWord: string;
    stopKeywords: string[];
    voiceName: HumanVoiceName;
  }) => {
    const shopId = bootstrapRef.current?.shop.id || 'shop_gupta';
    const saved =
      juryModeRef.current && !user
        ? await updateJuryVoiceSettings(shopId, input)
        : user
        ? await updateStoreVoiceSettings(user.uid, shopId, input)
        : {
            wakeWord: (input.wakeWord || DEFAULT_WAKE_WORD).trim() || DEFAULT_WAKE_WORD,
            stopKeywords:
              input.stopKeywords.length > 0 ? input.stopKeywords : [...DEFAULT_STOP_KEYWORDS],
            voiceName: input.voiceName || DEFAULT_HUMAN_VOICE,
          };

    try {
      localStorage.setItem(`munimji_voice_prefs_${shopId}`, JSON.stringify(saved));
    } catch {
      // ignore storage failure
    }

    setBootstrap((prev) =>
      prev
        ? {
            ...prev,
            shop: {
              ...prev.shop,
              wakeWord: saved.wakeWord,
              stopKeywords: saved.stopKeywords,
              voiceName: saved.voiceName,
            },
          }
        : prev
    );
    wakeEngineRef.current?.updateConfig({
      wakeWord: saved.wakeWord,
      stopKeywords: saved.stopKeywords,
    });
    showToast(
      getRuntimeMessages(langRef.current).voicePrefsSaved(saved.wakeWord, saved.voiceName),
      'success'
    );
  };

  const handleTestHumanVoice = async (voiceName: HumanVoiceName) => {
    const sampleByLang: Record<AppLang, string> = {
      hi: 'नमस्ते, मैं मुनीम जी बोल रहा हूँ। आपकी दुकान का स्टॉक और हिसाब तैयार है।',
      mr: 'नमस्कार, मी मुनीम जी बोलत आहे. तुमच्या दुकानाचा स्टॉक आणि हिशोब तयार आहे.',
      gu: 'નમસ્તે, હું મુનીમ જી બોલું છું. તમારી દુકાનનો સ્ટોક અને હિસાબ તૈયાર છે.',
      te: 'నమస్కారం, నేను మునీమ్ జీ మాట్లాడుతున్నాను. మీ దుకాణం స్టాక్ వివరాలు సిద్ధంగా ఉన్నాయి.',
      kn: 'ನಮಸ್ಕಾರ, ನಾನು ಮುನೀಮ್ ಜಿ ಮಾತನಾಡುತ್ತಿದ್ದೇನೆ. ನಿಮ್ಮ ಅಂಗಡಿಯ ಸ್ಟಾಕ್ ಮಾಹಿತಿ ಸಿದ್ಧವಾಗಿದೆ.',
      bn: 'নমস্কার, আমি মুনীম জি বলছি। আপনার দোকানের স্টক ও হিসাব প্রস্তুত আছে।',
      ta: 'வணக்கம், நான் முனீம் ஜி பேசுகிறேன். உங்கள் கடையின் சரக்கு மற்றும் கணக்கு தயாராக உள்ளது.',
      en: 'Namaste, this is Munim Ji speaking. Your store inventory and cashflow ledger are ready.',
    };
    await speakMunimText(sampleByLang[langRef.current], {
      force: true,
      voiceNameOverride: voiceName,
    });
  };

  const acceptTermsPolicy = () => {
    const iso = new Date().toISOString();
    setTermsAcceptedAt(iso);
    setTermsErrorHint(false);
    try {
      localStorage.setItem(
        'munimji_terms_accepted_v1',
        JSON.stringify({ version: TERMS_POLICY_VERSION, acceptedAt: iso })
      );
    } catch {
      // ignore storage failure
    }
  };

  const toggleTermsPolicy = (checked: boolean) => {
    if (checked) {
      acceptTermsPolicy();
    } else {
      setTermsAcceptedAt(null);
      try {
        localStorage.removeItem('munimji_terms_accepted_v1');
      } catch {
        // ignore
      }
    }
  };

  const handleEnterJuryMode = () => {
    const rm = getRuntimeMessages(langRef.current);
    if (!termsAcceptedAt) {
      setTermsErrorHint(true);
      showToast(rm.acceptTermsToast, 'error');
      return;
    }
    juryModeRef.current = true;
    setJuryMode(true);
    setBootstrapError(null);
    setTranscripts([]);
    setPendingConfirmation(null);
    setDuplicateWarning(null);
    setActiveTab('counter');
    const explicitPicked = getPickedLanguageFromStorage();
    const effectiveLang = explicitPicked || langRef.current;
    langRef.current = effectiveLang;
    setLang(effectiveLang);
    const data = getJuryBootstrap(effectiveLang);
    if (data.shop.preferredLanguage !== effectiveLang) {
      data.shop = { ...data.shop, preferredLanguage: effectiveLang };
      void updateJuryPreferredLanguage(data.shop.id, effectiveLang);
    }
    setBootstrap(data);
    setPendingConfirmation(data.pendingConfirmation);
    showToast(getRuntimeMessages(langRef.current).juryEnteredToast, 'success');
  };

  const handleExitJuryMode = async () => {
    if (isMicActive) {
      await stopLiveVoice();
    }
    juryModeRef.current = false;
    setJuryMode(false);
    setAdminUnlocked(false);
    setAdminPinModalOpen(false);
    setShopLoginOpen(false);
    setBootstrap(null);
    setPendingConfirmation(null);
    setTranscripts([]);
  };

  const handleResetJuryDemo = async () => {
    if (isMicActive) {
      await stopLiveVoice();
    }
    resetJurySandbox();
    setTranscripts([]);
    setPendingConfirmation(null);
    setDuplicateWarning(null);
    setActiveTab('counter');
    await refreshBootstrap();
    if (adminUnlocked) {
      await loadAdminWorkspace();
    }
    showToast(getRuntimeMessages(langRef.current).juryResetToast, 'success');
  };

  const handleGoogleSignIn = async () => {
    if (!termsAcceptedAt) {
      setTermsErrorHint(true);
      showToast(getRuntimeMessages(langRef.current).acceptTermsToast, 'error');
      return;
    }
    if (!isFirebaseConfigured) {
      showToast('Firebase key not set (VITE_FIREBASE_API_KEY / VITE_FIREBASE_PROJECT_ID)', 'error');
      return;
    }
    setSigningIn(true);
    setAuthErrorHint(null);
    try {
      const { googleAccessToken } = await signInWithGoogle();
      setHasDriveToken(Boolean(googleAccessToken));
    } catch (err) {
      openAdminAfterAuthRef.current = false;
      const rawMsg = err instanceof Error ? err.message : 'Google Sign-In failed';
      if (/popup-closed-by-user|cancelled-popup-request|access_denied|403/i.test(rawMsg)) {
        setAuthErrorHint(
          'If Google showed "Access blocked / app has not completed Google verification process", this project is in Google OAuth Testing mode: only developer-approved Test Users can sign in with Google right now. Add your Gmail under Google Cloud Console -> OAuth consent screen -> Test users (or click "Open Event Jury Test Window" above with no login).'
        );
      } else {
        setAuthErrorHint(rawMsg);
      }
      showToast(rawMsg, 'error');
    } finally {
      setSigningIn(false);
    }
  };

  const handleAdminEntryLogin = async () => {
    if (!termsAcceptedAt) {
      setTermsErrorHint(true);
      showToast(getRuntimeMessages(langRef.current).acceptTermsToast, 'error');
      return;
    }
    if (!isFirebaseConfigured) {
      showToast('Admin key login requires Firebase configuration.', 'error');
      return;
    }
    openAdminAfterAuthRef.current = true;
    await handleGoogleSignIn();
  };

  const handleRefreshGoogleToken = async () => {
    try {
      const tok = await refreshGoogleDrivePermission();
      setHasDriveToken(Boolean(tok));
      showToast(UI_COPY[langRef.current].app.sheetAuthorized, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : getRuntimeMessages(langRef.current).googlePermCancelled,
        'error'
      );
    }
  };

  const handleCreateGoogleSheet = async () => {
    if (!user) return;
    setSyncBusy(true);
    try {
      let token = getCachedGoogleAccessToken();
      if (!token) {
        token = await refreshGoogleDrivePermission();
        setHasDriveToken(Boolean(token));
      }
      const res = await authedFetch(
        '/api/sheets/create',
        {
          method: 'POST',
          body: JSON.stringify({
            shopName: bootstrapRef.current?.shop.name || 'Kirana Store',
            skus: bootstrapRef.current?.skus || [],
          }),
        },
        true
      );
      const currShopId = bootstrapRef.current?.shop.id || 'shop_gupta';
      await saveSheetConnectionInFirestore(user.uid, currShopId, res.sheetId, res.sheetTitle);
      showToast(UI_COPY[langRef.current].app.sheetCreated, 'success');
      await refreshBootstrap();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : getRuntimeMessages(langRef.current).sheetCreateFailed,
        'error'
      );
    } finally {
      setSyncBusy(false);
    }
  };

  const handleConnectExistingSheet = async (sheetId: string) => {
    if (!user) return;
    setSyncBusy(true);
    try {
      const currShopId = bootstrapRef.current?.shop.id || 'shop_gupta';
      await saveSheetConnectionInFirestore(user.uid, currShopId, sheetId, 'Connected Sheet');
      showToast(UI_COPY[langRef.current].app.sheetConnected, 'success');
      await refreshBootstrap();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : getRuntimeMessages(langRef.current).sheetConnectFailed,
        'error'
      );
    } finally {
      setSyncBusy(false);
    }
  };

  const handleSyncUnsyncedRows = async () => {
    if (!user) return;
    setSyncBusy(true);
    const stopTimer = startActionTimer();
    try {
      let token = getCachedGoogleAccessToken();
      if (!token) {
        token = await refreshGoogleDrivePermission();
        setHasDriveToken(Boolean(token));
      }
      const sheetId = bootstrapRef.current?.shop.sheetId;
      if (!sheetId) {
        throw new Error(getRuntimeMessages(langRef.current).noSheetConnected);
      }
      const currShopId = bootstrapRef.current?.shop.id || 'shop_gupta';
      const currLang = langRef.current;
      const rows = await getUnsyncedVoiceLogs(user.uid, currShopId);
      if (rows.length === 0) {
        showToast(UI_COPY[currLang].app.allSynced, 'info');
        return;
      }
      const res = await authedFetch(
        '/api/sheets/sync',
        {
          method: 'POST',
          body: JSON.stringify({ sheetId, rows }),
        },
        true
      );
      const syncedIds = Array.isArray(res.appendedTxIds) ? (res.appendedTxIds as string[]) : [];
      if (syncedIds.length > 0) {
        await markLedgerSyncedInFirestore(user.uid, currShopId, syncedIds);
      }
      const ev = trackTimedWorkflow('excel_sync', stopTimer(), 'Google Sheets sync', 'ui');
      showToast(
        `${UI_COPY[currLang].app.rowsAppended(res.appendedCount ?? 0)} · ${OWNER_UX_COPY[currLang].savedFasterToast(ev.savedSec)}`,
        'success'
      );
      await refreshBootstrap();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : getRuntimeMessages(langRef.current).sheetSyncFailed,
        'error'
      );
    } finally {
      setSyncBusy(false);
    }
  };

  const copy = UI_COPY[lang];

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF9F6] text-sm font-medium text-slate-600">
        {copy.app.loading}
      </div>
    );
  }

  if (!user && !juryMode) {
    return (
      <div className="min-h-screen bg-[#FAF9F6]">
        <header className="border-b border-slate-800 bg-[#0F172A] text-white">
          <div className="mx-auto flex h-14 max-w-md items-center justify-between gap-2 px-4">
            <span className="text-base font-extrabold tracking-tight text-white">
              Munim <span className="text-[#F97316]">Ji</span>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setLanguagePickerFirstLaunch(false);
                  setLanguagePickerOpen(true);
                }}
                aria-label={copy.header.languageAria}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5 text-[#F97316]" />
                <span>{LANGUAGE_META_BY_CODE[lang].nativeName}</span>
              </button>
              <PWAInstallButton />
            </div>
          </div>
        </header>
        <div className="px-4 py-8">
          <div className="mx-auto flex max-w-md flex-col justify-center">
            <main className="rounded-2xl border border-[#E5E7EB] bg-white p-7 shadow-xs">
              <p className="text-xs font-bold tracking-tight text-[#F97316]">
                Munim Ji - by Team Sakhi Speaks product by Thinkable &amp; Co
              </p>
              <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900">
                {copy.app.authTitle}
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                {copy.app.authSubtitle}
              </p>

              <ul className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600">
                <li>• {copy.app.authBullet1}</li>
                <li>• {copy.app.authBullet2}</li>
                <li>• {copy.app.authBullet3}</li>
              </ul>

              {!isAdminRoute ? (
                /* Home Screen (/): Only Event Jury Test Window CTA */
                <div className="mt-6 rounded-2xl border border-orange-200 bg-orange-50/75 p-4">
                  <button
                    type="button"
                    onClick={handleEnterJuryMode}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#F97316] px-4 text-sm font-extrabold text-white shadow-sm transition-transform active:scale-[0.98] hover:bg-orange-600 cursor-pointer"
                  >
                    <span>Open Event Jury Test Window (No Login)</span>
                  </button>
                  <p className="mt-2 text-center text-[11px] leading-relaxed text-slate-600">
                    Predefined kirana dataset covering Owner &amp; Staff access, Voice Counter, Stock, Udhaar, Analytics, Excel Import &amp; 8 Languages — no keys required.
                  </p>
                </div>
              ) : (
                /* Hidden /admin route: Google Sign-In, Admin Console (Key-Based + PIN), and Delegate access */
                <div className="mt-5">
                  {!isFirebaseConfigured && (
                    <div
                      className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
                      role="status"
                    >
                      <p className="font-bold">Firebase key not set</p>
                      <p className="mt-0.5 text-[11px] text-amber-800">
                        Google Sign-In requires <span className="font-mono">VITE_FIREBASE_*</span> &amp;{' '}
                        <span className="font-mono">FIREBASE_PROJECT_ID</span>.
                      </p>
                    </div>
                  )}

                  {!serverKeys.geminiConfigured && (
                    <div
                      className="mb-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-[11px] text-slate-700"
                      role="status"
                    >
                      <span className="font-bold">GEMINI_API_KEY key not set:</span> live Gemini voice/AI shows key status.
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={signingIn || !isFirebaseConfigured}
                    onClick={handleGoogleSignIn}
                    className="flex min-h-[46px] w-full items-center justify-center gap-3 rounded-xl border border-[#E5E7EB] bg-white px-4 text-sm font-semibold text-slate-800 shadow-xs transition-transform active:scale-[0.98] hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    <svg className="h-5 w-5" viewBox="0 0 48 48" aria-hidden="true">
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                    <span>
                      {!isFirebaseConfigured
                        ? 'Store Owner Login (Firebase key not set)'
                        : signingIn
                        ? copy.app.signingIn
                        : copy.app.signInGoogle}
                    </span>
                  </button>

                  {authErrorHint && (
                    <div
                      className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-950"
                      role="alert"
                    >
                      <p className="font-bold">Google Sign-In Notice</p>
                      <p className="mt-0.5">{authErrorHint}</p>
                    </div>
                  )}

                  {/* Separate Key-Based Admin Login Link */}
                  <button
                    type="button"
                    disabled={signingIn || !isFirebaseConfigured}
                    onClick={handleAdminEntryLogin}
                    className="mt-2.5 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-[#FAF9F6] px-4 text-xs font-bold text-slate-700 transition-colors hover:border-[#0F172A] hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ShieldEllipsis className="h-4 w-4 text-[#F97316]" />
                    <span>Admin Console (Key-Based Login)</span>
                  </button>

                  {DELEGATION_FEATURE_ACTIVE && (
                    <button
                      type="button"
                      disabled={signingIn || !isFirebaseConfigured}
                      onClick={() => {
                        if (!termsAcceptedAt) {
                          setTermsErrorHint(true);
                          showToast(
                            'Please accept the Terms of Use & Proprietary IP Policy to continue.',
                            'error'
                          );
                          return;
                        }
                        setDelegateInviteOpen(true);
                      }}
                      className="mt-2.5 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-orange-200 bg-orange-50/60 px-4 text-xs font-bold text-[#F97316] transition-colors hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <UserCheck className="h-4 w-4" />
                      <span>Temporary Delegate Sign-In (Invite Code)</span>
                    </button>
                  )}
                </div>
              )}

              {/* Binding IP & Terms Consent Gate */}
              <div
                className={`mt-4 rounded-xl border p-3 text-left transition-colors ${
                  termsErrorHint && !termsAcceptedAt
                    ? 'border-red-300 bg-red-50'
                    : 'border-slate-200 bg-[#FAF9F6]'
                }`}
              >
                <label className="flex cursor-pointer items-start gap-2.5 text-[11px] leading-relaxed text-slate-700">
                  <input
                    type="checkbox"
                    checked={Boolean(termsAcceptedAt)}
                    onChange={(e) => toggleTermsPolicy(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-[#F97316]"
                  />
                  <span>
                    I bind and agree to the{' '}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        setLegalTermsOpen(true);
                      }}
                      className="font-bold text-[#F97316] underline hover:text-orange-700"
                    >
                      Terms of Use &amp; Proprietary IP Policy
                    </button>
                    . Unauthorized copying, cloning, modification, or reverse engineering without written consent from Thinkable &amp; Co / Team Sakhi Speaks is strictly prohibited and actionable by law.
                  </span>
                </label>
                {termsErrorHint && !termsAcceptedAt && (
                  <p className="mt-1.5 text-[11px] font-semibold text-[#DC2626]">
                    Please accept the Terms &amp; IP Policy above before entering.
                  </p>
                )}
              </div>

              <p className="mt-4 text-center text-[10px] text-slate-400">
                © 2026 Team Sakhi Speaks · Thinkable &amp; Co · All Rights Reserved (Proprietary IP)
              </p>
            </main>
          </div>
        </div>
        <LanguagePickerModal
          open={languagePickerOpen}
          currentLang={lang}
          isFirstLaunch={languagePickerFirstLaunch}
          onSelectLanguage={(nextLang) => void handleSelectLanguage(nextLang)}
          onClose={() => {
            setLanguagePickerOpen(false);
            setLanguagePickerFirstLaunch(false);
          }}
        />
        <LegalTermsModal
          open={legalTermsOpen}
          acceptedAtIso={termsAcceptedAt}
          onClose={() => setLegalTermsOpen(false)}
          onAccept={acceptTermsPolicy}
        />
        {DELEGATION_FEATURE_ACTIVE && LazyDelegateInviteModal && (
          <Suspense fallback={null}>
            <LazyDelegateInviteModal
              open={delegateInviteOpen}
              isJuryMode={false}
              signedInEmail={null}
              onClose={() => setDelegateInviteOpen(false)}
              onRedeem={async (inviteCode) => {
                if (!termsAcceptedAt) {
                  setTermsErrorHint(true);
                  throw new Error('Please accept the Terms & IP Policy before entering.');
                }
                redeemingDelegateRef.current = true;
                try {
                  const { user: signedInUser, googleAccessToken } = await signInWithGoogle();
                  setHasDriveToken(Boolean(googleAccessToken));
                  const sess = await redeemDelegationInviteInFirestore(signedInUser, inviteCode);
                  setTranscripts([]);
                  setPendingConfirmation(null);
                  setDuplicateWarning(null);
                  setActiveTab('counter');
                  showToast(
                    `Scoped delegate access active for ${sess.shopName}.`,
                    'success'
                  );
                } finally {
                  redeemingDelegateRef.current = false;
                }
                await refreshBootstrap();
              }}
            />
          </Suspense>
        )}
      </div>
    );
  }

  const handleVerifyAdminPin = async (pin: string) => {
    if (juryMode) {
      throw new Error('Admin Panel access is disabled in Jury Mode. Owner & Staff access only.');
    }
    if (!user) return;
    await verifyAdminPinInFirestore(user.uid, pin);
    if (isMicActive) {
      await stopLiveVoice();
    }
    setAdminUnlocked(true);
    void loadAdminWorkspace();
  };

  const handleOpenAdminDirect = async () => {
    if (juryMode || !isSuperUser || !user) return;
    if (isMicActive) {
      await stopLiveVoice();
    }
    setAdminUnlocked(true);
    void loadAdminWorkspace();
  };

  const handleExitAdmin = () => {
    // Auto-relock whenever leaving Admin Panel
    setAdminUnlocked(false);
    void refreshBootstrap();
  };

  const handleAdminChangePlan = async (tenantId: string, planTier: AdminPlanTier) => {
    if (!user && !juryMode) return;
    try {
      if (juryMode) {
        await updateJuryAdminPlan(tenantId, planTier);
      } else {
        await updateAdminShopPlan(user!.uid, tenantId, planTier);
      }
      showToast('Shop subscription plan updated.', 'success');
      await loadAdminWorkspace();
      await refreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update plan', 'error');
    }
  };

  const handleAdminToggleStatus = async (tenantId: string, nextStatus: AdminShopStatus) => {
    if (!user && !juryMode) return;
    try {
      if (juryMode) {
        await toggleJuryAdminStatus(tenantId, nextStatus);
      } else {
        await toggleAdminShopStatus(user!.uid, tenantId, nextStatus);
      }
      showToast(
        `Shop status updated to ${nextStatus === 'active' ? 'Active' : 'Paused'}.`,
        nextStatus === 'active' ? 'success' : 'info'
      );
      await loadAdminWorkspace();
      await refreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update status', 'error');
    }
  };

  const handleCreateShopInvite = async (input: {
    shopName: string;
    ownerContact: string;
    planTier: AdminPlanTier;
  }): Promise<ShopInviteDTO> => {
    if (!user && !juryMode) throw new Error('Sign in required');
    const invite = juryMode
      ? await createJuryShopInvite(input)
      : await createShopInvite(user!.uid, input);
    await loadAdminWorkspace();
    showToast(`Invite ${invite.inviteCode} created for ${invite.shopName}.`, 'success');
    return invite;
  };

  const handleActivateInvite = async (input: { inviteCode: string; ownerContact: string }) => {
    if (!user && !juryMode) return;
    if (isMicActive) {
      await stopLiveVoice();
    }
    const currLang = langRef.current;
    const res = juryMode
      ? await activateJuryInvite(input, currLang)
      : await activateShopWithInvite(user!.uid, input, currLang);
    setTranscripts([]);
    setPendingConfirmation(null);
    setDuplicateWarning(null);
    setShopLoginOpen(false);
    setActiveTab('counter');
    await refreshBootstrap();
    showToast(UI_COPY[currLang].app.shopActivated(res.shopName), 'success');
  };

  const handleSwitchShop = async (shopId: string) => {
    if (!user && !juryMode) return;
    if (isMicActive) {
      await stopLiveVoice();
    }
    if (juryMode) {
      await switchJuryShop(shopId);
    } else {
      await switchActiveShop(user!.uid, shopId);
    }
    setTranscripts([]);
    setPendingConfirmation(null);
    setDuplicateWarning(null);
    setShopLoginOpen(false);
    setActiveTab('counter');
    await refreshBootstrap();
    showToast(UI_COPY[langRef.current].app.shopSwitched, 'success');
  };

  const handleSignOutOrExit = () => {
    if (juryMode) {
      void handleExitJuryMode();
    } else {
      void signOutUser();
    }
  };

  if (adminUnlocked && !juryMode) {
    return (
      <AdminDashboard
        shops={adminShops}
        ivrLogs={adminIvrLogs}
        invites={adminInvites}
        abuseAuditLogs={abuseAuditLogs}
        loading={adminLoading}
        onExitAdmin={handleExitAdmin}
        onChangePlan={handleAdminChangePlan}
        onToggleStatus={handleAdminToggleStatus}
        onCreateInvite={handleCreateShopInvite}
      />
    );
  }

  const handleCreateDelegationGrant = async (input: {
    delegateName: string;
    scopeNote: string;
    durationHours: number;
  }): Promise<DelegationGrantDTO> => {
    if (!DELEGATION_FEATURE_ACTIVE) {
      throw new Error('Delegation feature is disabled.');
    }
    const currShop = bootstrapRef.current;
    if (!currShop) throw new Error('Shop data not loaded.');
    const created = juryMode
      ? await createJuryDelegationGrant(input)
      : await createDelegationGrantInFirestore(user!.uid, {
          ownerName: user?.displayName || user?.email || 'Shop Owner',
          shopId: currShop.shop.id,
          shopName: currShop.shop.name,
          delegateName: input.delegateName,
          scopeNote: input.scopeNote,
          durationHours: input.durationHours,
        });
    await refreshBootstrap();
    showToast(`Delegate code ${created.inviteCode} created (${created.durationHours}h).`, 'success');
    return created;
  };

  const handleRevokeDelegationGrant = async (grant: DelegationGrantDTO) => {
    if (!DELEGATION_FEATURE_ACTIVE) return;
    if (juryMode) {
      await revokeJuryDelegationGrant(grant.id);
    } else if (user && bootstrapRef.current) {
      await revokeDelegationGrantInFirestore(user.uid, bootstrapRef.current.shop.id, grant);
    }
    await refreshBootstrap();
    showToast(`Revoked temporary access for ${grant.delegateName}.`, 'info');
  };

  const handleRedeemDelegateInvite = async (inviteCode: string) => {
    if (!DELEGATION_FEATURE_ACTIVE) {
      throw new Error('Delegation feature is disabled.');
    }
    if (isMicActive) {
      await stopLiveVoice();
    }
    if (juryMode) {
      const sess = await redeemJuryDelegationInvite(inviteCode);
      setTranscripts([]);
      setPendingConfirmation(null);
      setDuplicateWarning(null);
      setShopLoginOpen(false);
      setActiveTab('counter');
      await refreshBootstrap();
      showToast(`Delegate Sandbox active (${sess.delegateName}).`, 'success');
      return;
    }
    redeemingDelegateRef.current = true;
    try {
      let targetUser = user;
      if (!targetUser) {
        const res = await signInWithGoogle();
        targetUser = res.user;
        setHasDriveToken(Boolean(res.googleAccessToken));
      }
      const sess = await redeemDelegationInviteInFirestore(targetUser, inviteCode);
      setTranscripts([]);
      setPendingConfirmation(null);
      setDuplicateWarning(null);
      setShopLoginOpen(false);
      setActiveTab('counter');
      showToast(`Scoped delegate access active for ${sess.shopName}.`, 'success');
    } finally {
      redeemingDelegateRef.current = false;
    }
    await refreshBootstrap();
  };

  const handleApproveProposal = async (proposalId: string) => {
    if (!DELEGATION_FEATURE_ACTIVE) return;
    setProposalReviewBusyId(proposalId);
    try {
      if (juryMode) {
        await reviewJuryDelegationProposal(proposalId, 'approved');
      } else if (user && bootstrapRef.current) {
        await reviewDelegationProposalInFirestore(
          user.uid,
          bootstrapRef.current.shop.id,
          proposalId,
          'approved'
        );
      }
      showToast('Approved & applied to official shop ledger.', 'success');
      await refreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Approval failed', 'error');
    } finally {
      setProposalReviewBusyId(null);
    }
  };

  const handleRejectProposal = async (proposalId: string, reason?: string) => {
    if (!DELEGATION_FEATURE_ACTIVE) return;
    setProposalReviewBusyId(proposalId);
    try {
      if (juryMode) {
        await reviewJuryDelegationProposal(proposalId, 'rejected', reason);
      } else if (user && bootstrapRef.current) {
        await reviewDelegationProposalInFirestore(
          user.uid,
          bootstrapRef.current.shop.id,
          proposalId,
          'rejected',
          reason
        );
      }
      showToast('Proposal rejected.', 'info');
      await refreshBootstrap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Rejection failed', 'error');
    } finally {
      setProposalReviewBusyId(null);
    }
  };

  const handleSimulateJuryDelegateSession = async (grant?: DelegationGrantDTO) => {
    if (!DELEGATION_FEATURE_ACTIVE || !juryMode) return;
    const targetGrant =
      grant && !isGrantExpired(grant)
        ? grant
        : await createJuryDelegationGrant({
            delegateName: 'Ramesh (Branch Manager)',
            scopeNote: 'UAT counter & stock delegation preview',
            durationHours: 8,
          });
    await handleRedeemDelegateInvite(targetGrant.inviteCode);
  };

  const handleSimulateJuryOverdue2h = async () => {
    if (!DELEGATION_FEATURE_ACTIVE || !juryMode) return;
    const overdueProp = await simulateJuryOverdueProposal2h();
    await refreshBootstrap();
    const updated = getJuryBootstrap(langRef.current).delegationProposals || [];
    syncApprovalAlertsForOwner(updated, (pid) => {
      setFocusedProposalId(pid);
      setApprovalCardDismissed(false);
    });
    setFocusedProposalId(overdueProp.id);
    setApprovalCardDismissed(false);
    showToast('Simulated 2h+ unactioned delegate proposal alert.', 'info');
  };

  const handleExitDelegateToOwner = async () => {
    if (!juryMode) {
      void signOutUser();
      return;
    }
    if (isMicActive) {
      await stopLiveVoice();
    }
    await switchJuryBackToOwner();
    setTranscripts([]);
    setPendingConfirmation(null);
    setDuplicateWarning(null);
    setActiveTab('counter');
    await refreshBootstrap();
    showToast('Returned to Owner view.', 'success');
  };

  if (shopLoginOpen && bootstrap) {
    return (
      <ShopLoginGate
        currentShopId={bootstrap.shop.id}
        availableShops={bootstrap.availableShops}
        userEmail={bootstrap.user.email}
        lang={lang}
        onActivateInvite={handleActivateInvite}
        onSwitchShop={handleSwitchShop}
        onBackToShop={() => setShopLoginOpen(false)}
        onSignOut={handleSignOutOrExit}
        delegationEnabled={DELEGATION_FEATURE_ACTIVE}
        onOpenDelegateInvite={() => {
          setShopLoginOpen(false);
          setDelegateInviteOpen(true);
        }}
      />
    );
  }

  const activeRole = bootstrap?.user.activeRole || 'owner';
  const activeLangMeta = LANGUAGE_META_BY_CODE[lang];

  const allNavItems: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'counter', label: copy.nav.counter, icon: Mic },
    { key: 'stock', label: copy.nav.stock, icon: Package },
    { key: 'cashflow', label: copy.nav.cashflow, icon: IndianRupee },
    { key: 'analytics', label: copy.nav.analytics, icon: BarChart3 },
    { key: 'logs', label: copy.nav.logs, icon: History },
  ];
  const navItems =
    activeRole === 'delegate'
      ? allNavItems.filter((item) => item.key !== 'cashflow')
      : allNavItems;

  const effectiveProposals: DelegationProposalDTO[] = DELEGATION_FEATURE_ACTIVE
    ? !juryMode && user && activeRole === 'owner'
      ? liveDelegationProposals
      : bootstrap?.delegationProposals || []
    : [];
  const pendingProposals = effectiveProposals.filter((p) => p.status === 'pending');
  const delegateExpired = Boolean(
    DELEGATION_FEATURE_ACTIVE &&
      activeRole === 'delegate' &&
      bootstrap?.delegationSession &&
      isGrantExpired(bootstrap.delegationSession, delegationNowMs)
  );
  const delegateCountdownLabel =
    DELEGATION_FEATURE_ACTIVE &&
    activeRole === 'delegate' &&
    bootstrap?.delegationSession &&
    !delegateExpired
      ? formatRemainingGrantTime(bootstrap.delegationSession.expiresAtMs, delegationNowMs)
      : null;

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#FAF9F6] text-slate-900">
      {/* Offline Indicator */}
      {!isOnline && (
        <div className="flex items-center justify-center gap-2 bg-amber-600 px-4 py-1.5 text-xs font-semibold text-white">
          <WifiOff className="h-3.5 w-3.5" />
          <span>{copy.app.offlineBanner}</span>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-14 right-4 z-50 max-w-[calc(100vw-2rem)] sm:max-w-sm rounded-xl border px-4 py-3 text-xs font-semibold shadow-lg lg:top-16 ${
            toast.tone === 'error'
              ? 'border-red-200 bg-red-50 text-[#DC2626]'
              : toast.tone === 'success'
              ? 'border-green-200 bg-green-50 text-[#16A34A]'
              : 'border-[#E5E7EB] bg-white text-slate-800'
          }`}
          role="status"
        >
          {toast.text}
        </div>
      )}

      {/* Desktop Left Sidebar (lg+) */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-60 lg:flex-col lg:border-r lg:border-[#E5E7EB] lg:bg-white lg:p-4">
        <div className="px-2 pt-1 pb-4">
          <p className="text-base font-extrabold tracking-tight text-[#F97316]">Munim Ji</p>
          <p className="mt-0.5 text-[11px] font-medium leading-snug text-slate-600">
            by Team Sakhi Speaks · product by Thinkable &amp; Co
          </p>
          <p className="mt-1.5 truncate text-xs text-slate-500">
            {bootstrap?.shop.name || 'Kirana Operations'}
          </p>
        </div>

        <nav className="flex-1 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-[#F97316] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-orange-50 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-slate-200 pt-4">
          <PWAInstallButton />
          {activeRole === 'delegate' ? (
            <div className="space-y-1.5">
              <div className="flex min-h-[40px] w-full items-center justify-between rounded-xl border border-orange-200 bg-orange-50/70 px-3 text-xs font-semibold text-slate-800">
                <span className="inline-flex items-center gap-1.5 text-[#F97316]">
                  <UserCheck className="h-4 w-4" />
                  <span>Delegate</span>
                </span>
                <span className="font-mono text-[11px] text-slate-600">
                  {delegateCountdownLabel || 'Scoped'}
                </span>
              </div>
              {juryMode && (
                <button
                  type="button"
                  onClick={() => void handleExitDelegateToOwner()}
                  className="flex min-h-[36px] w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Return to Owner View
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setPinModalOpen(true)}
              className="flex min-h-[40px] w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              <span className="inline-flex items-center gap-1.5">
                {activeRole === 'owner' ? (
                  <ShieldCheck className="h-4 w-4 text-[#16A34A]" />
                ) : (
                  <Lock className="h-4 w-4 text-[#F97316]" />
                )}
                {activeRole === 'owner' ? copy.header.ownerMode : copy.header.staffMode}
              </span>
              <span className="text-slate-500">{copy.header.switchRole}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSignOutOrExit}
            className="flex min-h-[40px] w-full items-center gap-2 rounded-xl px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <LogOut className="h-4 w-4" />
            <span>{juryMode ? 'Exit Jury Mode' : copy.header.signOut}</span>
          </button>

          <button
            type="button"
            onClick={() => setLegalTermsOpen(true)}
            className="w-full px-3 pt-1 text-left text-[10px] font-medium text-slate-400 hover:text-[#F97316]"
          >
            © 2026 Thinkable &amp; Co · Terms &amp; IP Policy
          </button>
        </div>
      </aside>

      {/* Desktop Top Header Bar (lg+) */}
      <header className="hidden lg:sticky lg:top-0 lg:z-30 lg:ml-60 lg:flex lg:h-14 lg:items-center lg:justify-between lg:border-b lg:border-[#E5E7EB] lg:bg-white lg:px-8">
        <div className="flex min-w-0 items-center gap-2 text-xs text-slate-500">
          <span className="truncate font-semibold text-slate-900">
            {bootstrap?.shop.name || 'Gupta Kirana & General Store'}
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {DELEGATION_FEATURE_ACTIVE && activeRole === 'owner' && pendingProposals.length > 0 && (
            <button
              type="button"
              onClick={() => setApprovalCardDismissed(false)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-orange-300 bg-orange-50 px-3 text-xs font-bold text-[#F97316] hover:bg-orange-100 whitespace-nowrap shrink-0"
            >
              <Bell className="h-3.5 w-3.5" />
              <span>{pendingProposals.length} Pending</span>
            </button>
          )}

          {/* Native-Script Language Picker Button */}
          <button
            type="button"
            onClick={() => {
              setLanguagePickerFirstLaunch(false);
              setLanguagePickerOpen(true);
            }}
            aria-label={copy.header.languageAria}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:bg-orange-50 hover:border-orange-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5 text-[#F97316]" />
            <span>{activeLangMeta.nativeName}</span>
          </button>

          {activeRole === 'delegate' ? (
            <button
              type="button"
              onClick={() => {
                if (juryMode) void handleExitDelegateToOwner();
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3 text-xs font-semibold text-[#F97316] whitespace-nowrap shrink-0"
            >
              <UserCheck className="h-3.5 w-3.5" />
              <span>Delegate · {delegateCountdownLabel || 'Scoped'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setPinModalOpen(true)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              {activeRole === 'owner' ? (
                <ShieldCheck className="h-3.5 w-3.5 text-[#16A34A]" />
              ) : (
                <Lock className="h-3.5 w-3.5 text-[#F97316]" />
              )}
              <span>{activeRole === 'owner' ? copy.header.ownerShort : copy.header.staffShort}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            aria-label={copy.header.settings}
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Mobile Compact Header (<lg, Store Name + Language Picker + Owner Badge + Settings Gear) */}
      <header className="sticky top-0 z-30 flex h-12 items-center justify-between gap-2 border-b border-[#E5E7EB] bg-white px-3 lg:hidden">
        <div className="min-w-0 flex-1">
          <span className="block truncate text-sm font-extrabold text-slate-900">
            {bootstrap?.shop.name || 'Munim Ji'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {DELEGATION_FEATURE_ACTIVE && activeRole === 'owner' && pendingProposals.length > 0 && (
            <button
              type="button"
              onClick={() => setApprovalCardDismissed(false)}
              aria-label={`${pendingProposals.length} pending delegate approvals`}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-orange-300 bg-orange-50 px-2 text-xs font-bold text-[#F97316] whitespace-nowrap shrink-0"
            >
              <Bell className="h-3.5 w-3.5" />
              <span>{pendingProposals.length}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setLanguagePickerFirstLaunch(false);
              setLanguagePickerOpen(true);
            }}
            aria-label={copy.header.languageAria}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-800 hover:bg-orange-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5 text-[#F97316]" />
            <span>{activeLangMeta.nativeName}</span>
          </button>

          {activeRole === 'delegate' ? (
            <button
              type="button"
              onClick={() => {
                if (juryMode) void handleExitDelegateToOwner();
              }}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2.5 text-xs font-semibold text-[#F97316] whitespace-nowrap shrink-0"
            >
              <UserCheck className="h-3.5 w-3.5" />
              <span>{delegateCountdownLabel || 'Delegate'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setPinModalOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0"
            >
              {activeRole === 'owner' ? (
                <ShieldCheck className="h-3.5 w-3.5 text-[#16A34A]" />
              ) : (
                <Lock className="h-3.5 w-3.5 text-[#F97316]" />
              )}
              <span>{activeRole === 'owner' ? copy.header.ownerShort : copy.header.staffShort}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            className="flex h-[44px] w-[44px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 shrink-0"
            aria-label={copy.header.settings}
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="mx-auto max-w-6xl px-3.5 py-4 pb-24 sm:px-4 sm:py-5 lg:ml-60 lg:px-8 lg:py-6 lg:pb-10">
        {juryMode && (
          <JurySandboxBanner
            geminiConfigured={serverKeys.geminiConfigured}
            onJumpTab={(t) => setActiveTab(t)}
            onOpenExcel={() => setExcelModalOpen(true)}
            onOpenLanguages={() => {
              setLanguagePickerFirstLaunch(false);
              setLanguagePickerOpen(true);
            }}
            onOpenShopSwitch={() => setShopLoginOpen(true)}
            onResetDemo={() => void handleResetJuryDemo()}
            onExitJury={() => void handleExitJuryMode()}
          />
        )}

        {isSuperUser && showSuperUserBanner && !juryMode && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0F172A] px-4 py-3 text-white shadow-xs">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded bg-[#F97316] px-2 py-0.5 text-[11px] font-bold text-white">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Super User</span>
                </span>
                <span className="truncate font-mono text-xs text-slate-300">
                  {user?.email}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-300">
                Sample test data controls, 3 sample Kirana stores, Voice Logs, &amp; direct Admin Console unlocked.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={sampleDataBusy}
                onClick={() => void handleLoadSampleData()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#F97316] px-3 text-xs font-bold text-white transition-transform active:scale-[0.98] hover:bg-orange-600 disabled:opacity-50 cursor-pointer"
              >
                {sampleDataBusy ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Database className="h-3.5 w-3.5" />
                )}
                <span>{sampleDataBusy ? 'Loading Sample Data…' : 'Load Sample Data'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShopLoginOpen(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs font-semibold text-white hover:bg-slate-700 cursor-pointer"
              >
                <Store className="h-3.5 w-3.5 text-[#F97316]" />
                <span>Stores ({bootstrap?.availableShops.length || 3})</span>
              </button>

              <button
                type="button"
                onClick={() => void handleOpenAdminDirect()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs font-semibold text-white hover:bg-slate-700 cursor-pointer"
              >
                <ShieldEllipsis className="h-3.5 w-3.5 text-[#F97316]" />
                <span>Admin Console</span>
              </button>
            </div>
          </div>
        )}

        {bootstrapError && (
          <div className="mb-5 flex items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-[#DC2626]">
            <span>{bootstrapError}</span>
            <button
              type="button"
              onClick={() => void refreshBootstrap()}
              className="rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-semibold text-white shrink-0"
            >
              {copy.app.retry}
            </button>
          </div>
        )}

        {!bootstrap ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            {copy.app.syncingLedger}
          </div>
        ) : delegateExpired ? (
          <div className="mx-auto max-w-md rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
            <Clock className="mx-auto h-10 w-10 text-[#DC2626]" />
            <h2 className="mt-3 text-lg font-extrabold text-slate-900">
              Temporary Delegate Access Expired
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Your scheduled access window for {bootstrap.shop.name} has ended automatically. Ask the store owner for a new time-bound invite code if further access is needed.
            </p>
            <button
              type="button"
              onClick={() => void handleExitDelegateToOwner()}
              className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#F97316] px-5 text-xs font-bold text-white hover:bg-orange-600"
            >
              {juryMode ? 'Return to Owner View' : copy.header.signOut}
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'counter' && (
              <VoiceCounterView
                data={bootstrap}
                lang={lang}
                isLiveConnected={isLiveConnected}
                isMicActive={isMicActive}
                isSpeaking={isSpeaking}
                isWakeArmed={isWakeArmed}
                voiceMode={voiceMode}
                noiseMode={noiseMode}
                orbPulseRef={orbPulseRef}
                transcripts={transcripts}
                commandBusy={commandBusy}
                confirmationBusy={confirmationBusy}
                pendingConfirmationId={pendingConfirmation?.id ?? null}
                onChangeVoiceMode={handleChangeVoiceMode}
                onChangeNoiseMode={handleChangeNoiseMode}
                onToggleMic={handleToggleMic}
                onSendTextCommand={handleSendTextCommand}
                onConfirmAction={(id) => handleConfirmPending(id, Boolean(duplicateWarning))}
                onCancelAction={handleCancelPending}
                onUndoTx={handleUndoTx}
                onUndoLatest={handleUndoLatest}
                onOpenPinModal={() => setPinModalOpen(true)}
                onOpenAnalytics={() => setActiveTab('analytics')}
                isJuryMode={juryMode}
                isSuperUser={Boolean(isSuperUser && showSuperUserBanner)}
                geminiConfigured={serverKeys.geminiConfigured}
                voiceReplyEnabled={voiceReplyEnabled}
                audioOutputBlocked={audioOutputBlocked}
                onToggleVoiceReply={handleToggleVoiceReply}
                onUnlockAudioOutput={() => void handleUnlockAudioOutput()}
                onReplayMessageVoice={handleReplayMessageVoice}
                onRunJuryPreset={handleRunJuryPreset}
                onOpenLanguagePicker={() => {
                  setLanguagePickerFirstLaunch(false);
                  setLanguagePickerOpen(true);
                }}
                delegateCountdownLabel={delegateCountdownLabel}
                onOpenDelegateRequests={
                  DELEGATION_FEATURE_ACTIVE && activeRole === 'delegate'
                    ? () => setActiveTab('logs')
                    : undefined
                }
              />
            )}

            {activeTab === 'stock' && (
              <StockView
                data={bootstrap}
                lang={lang}
                onStageConfirmation={handleStageConfirmation}
                onOpenPinModal={() => setPinModalOpen(true)}
                delegateNoticeText={
                  DELEGATION_FEATURE_ACTIVE && activeRole === 'delegate'
                    ? 'Delegate scope: stock updates submit to the Owner Approval Queue before changing live balances.'
                    : undefined
                }
                onOpenPendingRequests={
                  DELEGATION_FEATURE_ACTIVE && activeRole === 'delegate'
                    ? () => setActiveTab('logs')
                    : undefined
                }
              />
            )}

            {activeTab === 'cashflow' && activeRole !== 'delegate' && (
              <CashflowView
                data={bootstrap}
                lang={lang}
                onOpenPinModal={() => setPinModalOpen(true)}
                onStageConfirmation={handleStageConfirmation}
                onToggleRoutine={handleToggleRoutine}
                onTriggerRoutine={handleTriggerRoutine}
              />
            )}

            {activeTab === 'analytics' && (
              <AnalyticsView
                data={bootstrap}
                lang={lang}
                timeSavedSummary={timeSavedSummary}
                timeSavedEvents={timeSavedEvents}
                onOpenPinModal={() => setPinModalOpen(true)}
              />
            )}

            {activeTab === 'logs' && (
              <VoiceLogsView
                data={bootstrap}
                lang={lang}
                abuseAuditLogs={abuseAuditLogs}
                onUndoTx={handleUndoTx}
                onSimulateWhatsappUndo={handleSimulateWhatsappUndo}
                delegationPanelSlot={
                  DELEGATION_FEATURE_ACTIVE ? (
                    <Suspense fallback={null}>
                      {activeRole === 'owner' && LazyDelegationHistoryView ? (
                        <LazyDelegationHistoryView
                          proposals={effectiveProposals}
                          lang={lang}
                          busyProposalId={proposalReviewBusyId}
                          onApprove={handleApproveProposal}
                          onReject={handleRejectProposal}
                          onOpenManager={() => setDelegationManagerOpen(true)}
                        />
                      ) : activeRole === 'delegate' && LazyDelegatePendingRequestsPanel ? (
                        <LazyDelegatePendingRequestsPanel
                          proposals={effectiveProposals}
                          lang={lang}
                        />
                      ) : null}
                    </Suspense>
                  ) : undefined
                }
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom Thumb Tab Bar (<lg, 60px height) */}
      <nav
        className={`fixed inset-x-0 bottom-0 z-30 grid h-[60px] ${
          navItems.length === 4 ? 'grid-cols-4' : 'grid-cols-5'
        } border-t border-[#E5E7EB] bg-white lg:hidden`}
        aria-label="Primary navigation"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setActiveTab(item.key)}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
                active ? 'text-[#F97316]' : 'text-slate-500'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-[#F97316]' : 'text-slate-400'}`} />
              <span className="max-w-full truncate px-0.5">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Read-Back Confirmation Drawer */}
      <ConfirmationDrawer
        confirmation={pendingConfirmation}
        duplicateWarning={duplicateWarning}
        busy={confirmationBusy}
        lang={lang}
        onConfirm={handleConfirmPending}
        onCancel={handleCancelPending}
        onExpired={handleExpiredConfirmation}
      />

      {/* Owner/Staff PIN Switch Modal */}
      {activeRole !== 'delegate' && (
        <PinModal
          open={pinModalOpen}
          currentRole={activeRole}
          lang={lang}
          onClose={() => setPinModalOpen(false)}
          onSwitchRole={handleSwitchRole}
        />
      )}

      {/* Excel (.xlsx / .csv) Upload & Live Import Modal */}
      <ExcelUploadModal
        open={excelModalOpen}
        lang={lang}
        isJuryMode={juryMode}
        onClose={() => setExcelModalOpen(false)}
        onImport={handleImportExcel}
      />

      {/* Settings Modal (Language + Excel Upload + Google Sheets Setup + Switch Shop + Account + Admin) */}
      <SettingsModal
        open={settingsModalOpen}
        lang={lang}
        data={bootstrap}
        activeRole={activeRole}
        hasGoogleDriveToken={hasDriveToken}
        syncBusy={syncBusy}
        onClose={() => setSettingsModalOpen(false)}
        onOpenLanguagePicker={() => {
          setLanguagePickerFirstLaunch(false);
          setLanguagePickerOpen(true);
        }}
        onOpenExcelModal={() => setExcelModalOpen(true)}
        onOpenPinModal={() => setPinModalOpen(true)}
        onOpenAdminPin={() => {
          if (!juryMode) setAdminPinModalOpen(true);
        }}
        onOpenShopLogin={() => setShopLoginOpen(true)}
        onSignOut={handleSignOutOrExit}
        onRefreshGoogleToken={handleRefreshGoogleToken}
        onCreateGoogleSheet={handleCreateGoogleSheet}
        onConnectExistingSheet={handleConnectExistingSheet}
        onSyncUnsyncedRows={handleSyncUnsyncedRows}
        isJuryMode={juryMode}
        firebaseConfigured={isFirebaseConfigured && serverKeys.firebaseConfigured}
        noiseMode={noiseMode}
        onChangeNoiseMode={handleChangeNoiseMode}
        onRunNoiseCheck={handleRunNoiseCheck}
        onOpenLegalTerms={() => setLegalTermsOpen(true)}
        isSuperUser={isSuperUser}
        superUserEmail={user?.email || null}
        showSuperUserBanner={showSuperUserBanner}
        onToggleSuperUserBanner={() => setShowSuperUserBanner((v) => !v)}
        sampleLoadBusy={sampleDataBusy}
        onLoadSampleData={handleLoadSampleData}
        onOpenAdminDirect={() => void handleOpenAdminDirect()}
        onSaveVoiceSettings={handleSaveVoiceSettings}
        onTestHumanVoice={handleTestHumanVoice}
        delegationEnabled={DELEGATION_FEATURE_ACTIVE}
        onOpenDelegationManager={() => setDelegationManagerOpen(true)}
      />

      {/* Native-Script Language Picker Modal */}
      <LanguagePickerModal
        open={languagePickerOpen}
        currentLang={lang}
        isFirstLaunch={languagePickerFirstLaunch}
        onSelectLanguage={(nextLang) => void handleSelectLanguage(nextLang)}
        onClose={() => {
          setLanguagePickerOpen(false);
          setLanguagePickerFirstLaunch(false);
        }}
      />

      {/* Binding Terms of Use & Proprietary IP Policy Modal */}
      <LegalTermsModal
        open={legalTermsOpen}
        acceptedAtIso={termsAcceptedAt}
        onClose={() => setLegalTermsOpen(false)}
        onAccept={termsAcceptedAt ? undefined : acceptTermsPolicy}
      />

      {/* Admin 4-Digit PIN Modal (disabled in Jury Mode) */}
      {!juryMode && (
        <AdminPinModal
          open={adminPinModalOpen}
          onClose={() => setAdminPinModalOpen(false)}
          onVerifyPin={handleVerifyAdminPin}
        />
      )}

      {/* UAT-Only Delegation Modals & One-Tap Floating Approval Card */}
      {DELEGATION_FEATURE_ACTIVE && (
        <Suspense fallback={null}>
          {activeRole === 'owner' &&
            !approvalCardDismissed &&
            pendingProposals.length > 0 &&
            LazyFloatingApprovalCard && (
              <LazyFloatingApprovalCard
                proposals={effectiveProposals}
                busyId={proposalReviewBusyId}
                focusedProposalId={focusedProposalId}
                onApprove={handleApproveProposal}
                onReject={handleRejectProposal}
                onOpenHistory={() => {
                  setApprovalCardDismissed(true);
                  setActiveTab('logs');
                }}
                onDismiss={() => setApprovalCardDismissed(true)}
              />
            )}

          {activeRole === 'owner' && LazyDelegationManagerModal && (
            <LazyDelegationManagerModal
              open={delegationManagerOpen}
              shopName={bootstrap?.shop.name || 'Kirana Store'}
              grants={bootstrap?.delegationGrants || []}
              isJuryMode={juryMode}
              onClose={() => setDelegationManagerOpen(false)}
              onCreateGrant={handleCreateDelegationGrant}
              onRevokeGrant={handleRevokeDelegationGrant}
              onOpenHistory={() => setActiveTab('logs')}
              onSimulateDelegateSession={juryMode ? handleSimulateJuryDelegateSession : undefined}
              onSimulateOverdue2h={juryMode ? handleSimulateJuryOverdue2h : undefined}
            />
          )}

          {LazyDelegateInviteModal && (
            <LazyDelegateInviteModal
              open={delegateInviteOpen}
              isJuryMode={juryMode}
              signedInEmail={user?.email || null}
              onClose={() => setDelegateInviteOpen(false)}
              onRedeem={handleRedeemDelegateInvite}
            />
          )}
        </Suspense>
      )}
    </div>
  );
}
