import { isDelegationEnabled } from '../shared/delegationFlag';

declare const __ENABLE_DELEGATION__: boolean | undefined;
const DELEGATION_STATIC_COMPILED =
  typeof __ENABLE_DELEGATION__ === 'undefined' ? true : __ENABLE_DELEGATION__;
import {
  generateDelegationInviteCode,
  isGrantExpired,
  normalizeDelegationInviteCode,
  redactAnalyticsForDelegate,
} from '../shared/delegationPolicy';
import { getRuntimeMessages } from '../shared/localizedRuntimeMessages';
import { detectExplicitLanguageSwitchCommand } from '../shared/languageSwitch';
import { searchAllStoreData } from '../shared/fullDataSearch';
import {
  DEFAULT_HUMAN_VOICE,
  DEFAULT_WAKE_WORD,
  detectAbusiveLanguage,
  HUMAN_VOICE_NAMES,
  type HumanVoiceName,
} from '../shared/voiceSafetyAndWake';
import {
  ADMIN_PLAN_CONFIG,
  ANALYTICS_SECTIONS,
  CONFIRMATION_TTL_SECONDS,
  ERROR_CODES,
  TOOL_REGISTRY,
  UNDO_WINDOW_SECONDS,
  WRITE_DEDUP_WINDOW_SECONDS,
  formatDigitSpacedNumber,
  normalizeAppLang,
  type AbuseAuditEventDTO,
  type ActiveDelegationSessionDTO,
  type AdminPlanTier,
  type AdminShopDTO,
  type AdminShopStatus,
  type AnalyticsReportDTO,
  type AnalyticsReportToolResultDTO,
  type AnalyticsSection,
  type AppLang,
  type CashflowBriefingDTO,
  type DelegationActionKind,
  type DelegationGrantDTO,
  type DelegationProposalDTO,
  type IvrGuardrailStatus,
  type IvrLogDTO,
  type LocationDTO,
  type PartyDTO,
  type PendingConfirmationDTO,
  type ReceiptLogDTO,
  type SalesPeriodBucketDTO,
  type SalesSummaryDTO,
  type ShopBootstrapDTO,
  type ShopInviteDTO,
  type StockSkuDTO,
  type StoreOptionDTO,
  type TimeSavedSnapshotDTO,
  type ToolName,
  type UserRole,
  type VoiceLogRowDTO,
} from '../shared/toolsContract';
import {
  cleanPartyQuery,
  diceSimilarity,
  normalizeSpokenQuery,
  resolveBranchPure,
  resolveSkuCandidates,
  resolveUnitMultiplierPure,
} from '../shared/counterResilience';
import {
  buildPeriodBucketsFromRows,
  formatStructuredPeriodSummary,
  generatePeriodSeeds,
  type RollupPeriodType,
} from '../shared/periodSummary';
import {
  DELEGATE_DENIED_ANALYTICS_FINANCE_BY_LANG,
  DELEGATE_DENIED_FINANCE_BY_LANG,
  formatFastQueryResponse,
  parseCounterIntentTier0,
  STAFF_DENIED_ANALYTICS_BY_LANG,
} from '../shared/fastQueryRouter';
import {
  ClientGuardrailError,
  computeShopAnalyticsReport,
  type ExcelImportInput,
  type ExcelImportResult,
} from './firestoreStore';
import { LEDGER_COPY } from './ledgerCopy';
import { buildScopeKey, getTimeSavedSummary } from './timeSavedTracker';

const STORAGE_KEY = 'munimji_jury_sandbox_v1';

interface JurySaleRecord {
  skuId: string;
  qtyBase: number;
  totalAmountInr: number;
  paymentMode: 'cash' | 'upi' | 'credit';
  soldAtMs: number;
}

interface JuryCashflowEntry {
  id: string;
  partyId?: string;
  partyName: string;
  entryType: 'receivable' | 'payable';
  category: string;
  amountInr: number;
  dueDate: string;
  status: 'open' | 'settled';
}

interface JuryVoiceLedgerEntry extends VoiceLogRowDTO {
  skuId: string;
  locationId: string;
  createdAtMs: number;
  reverted: boolean;
}

interface JuryPendingConf extends PendingConfirmationDTO {
  expiresAtMs: number;
}

interface JuryStoreState {
  shopId: string;
  name: string;
  city: string;
  ownerPhone: string;
  planTier: AdminPlanTier;
  preferredLanguage: AppLang | null;
  wakeWord?: string;
  stopKeywords?: string[];
  voiceName?: HumanVoiceName;
  morningRoutineEnabled: boolean;
  eveningRoutineEnabled: boolean;
  sheetId: string | null;
  sheetTitle: string | null;
  locations: LocationDTO[];
  skus: Array<{
    id: string;
    canonicalName: string;
    aliases: string[];
    baseUnit: string;
    unitMultipliers: Record<string, number>;
    lowStockThreshold: number;
    unitPriceInr: number;
  }>;
  balances: Array<{ skuId: string; locationId: string; baseQty: number }>;
  parties: PartyDTO[];
  cashflowEntries: JuryCashflowEntry[];
  sales: JurySaleRecord[];
  voiceLogs: JuryVoiceLedgerEntry[];
  receiptLogs: ReceiptLogDTO[];
  pendingConfirmation: JuryPendingConf | null;
  isSeeded: boolean;
}

interface JurySandboxState {
  activeRole: UserRole;
  activeShopId: string;
  stores: JuryStoreState[];
  adminShops: AdminShopDTO[];
  ivrLogs: IvrLogDTO[];
  invites: ShopInviteDTO[];
  abuseAuditLogs?: AbuseAuditEventDTO[];
  delegationGrants?: DelegationGrantDTO[];
  delegationProposals?: DelegationProposalDTO[];
  activeDelegateGrantId?: string | null;
}

export type JuryPresetId =
  | 'sales'
  | 'cashflow'
  | 'stock_check'
  | 'restock_confirm'
  | 'transfer_branch'
  | 'guardrail_refusal';

export interface JuryPresetMeta {
  id: JuryPresetId;
  badge: string;
  promptByLang: Record<AppLang, string>;
}

export const JURY_SAMPLE_PRESETS: readonly JuryPresetMeta[] = [
  {
    id: 'sales',
    badge: 'Sales + Chart',
    promptByLang: {
      hi: 'इस हफ्ते की बिक्री और पेमेंट रिपोर्ट दिखाओ',
      mr: 'या आठवड्याची विक्री आणि पेमेंट रिपोर्ट दाखवा',
      gu: 'આ અઠવાડિયાનું વેચાણ અને પેમેન્ટ રિપોર્ટ બતાવો',
      te: 'ఈ వారం అమ్మకాలు మరియు చెల్లింపుల రిపోర్ట్ చూపించు',
      kn: 'ಈ ವಾರದ ಮಾರಾಟ ಮತ್ತು ಪಾವತಿ ವರದಿ ತೋರಿಸಿ',
      bn: 'এই সপ্তাহের বিক্রি ও পেমেন্ট রিপোর্ট দেখাও',
      ta: 'இந்த வார விற்பனை மற்றும் பணப்பரிமாற்ற அறிக்கையைக் காட்டு',
      en: "Show this week's sales summary & UPI split",
    },
  },
  {
    id: 'cashflow',
    badge: 'Udhaar & Cashflow',
    promptByLang: {
      hi: 'बकाया उधार और आने वाले बिल का हिसाब बताओ',
      mr: 'बाकी उधार आणि येणाऱ्या बिलांचा हिशोब सांगा',
      gu: 'બાકી ઉધાર અને આવનારા બિલનો હિસાબ બતાવો',
      te: 'బాకీ ఉన్న ఉధార్ మరియు రాబోయే బిల్లుల వివరాలు చెప్పు',
      kn: 'ಬಾಕಿ ಉಧಾರ್ ಮತ್ತು ಬರಲಿರುವ ಬಿಲ್ ವಿವರ ಹೇಳಿ',
      bn: 'বাকি ধার এবং আসন্ন বিলের হিসাব বলো',
      ta: 'நிலுவை கடன் மற்றும் வரவிருக்கும் பில் விவரம் சொல்',
      en: 'Give cash flow & overdue udhaar briefing',
    },
  },
  {
    id: 'stock_check',
    badge: 'Multi-Branch Stock',
    promptByLang: {
      hi: 'सभी ब्रांच में Fortune Oil का स्टॉक चेक करो',
      mr: 'सर्व शाखांमध्ये Fortune Oil चा स्टॉक तपासा',
      gu: 'બધી શાખાઓમાં Fortune Oil નો સ્ટોક ચેક કરો',
      te: 'అన్ని బ్రాంచ్‌లలో Fortune Oil స్టాక్ చెక్ చెయ్యి',
      kn: 'ಎಲ್ಲಾ ಶಾಖೆಗಳಲ್ಲಿ Fortune Oil ಸ್ಟಾಕ್ ಪರಿಶೀಲಿಸಿ',
      bn: 'সব শাখায় Fortune Oil-এর স্টক চেক করো',
      ta: 'எல்லா கிளைகளிலும் Fortune Oil ஸ்டாக் சரிபார்',
      en: 'Check Fortune Oil stock across all branches',
    },
  },
  {
    id: 'restock_confirm',
    badge: 'Read-Back Confirm',
    promptByLang: {
      hi: 'गोदाम में 10 कार्टन Fortune Oil जोड़ दो',
      mr: 'गोडाऊनमध्ये 10 कार्टन Fortune Oil जोडा',
      gu: 'ગોડાઉનમાં 10 કાર્ટન Fortune Oil ઉમેરો',
      te: 'గోడౌన్‌లో 10 కార్టన్ల Fortune Oil యాడ్ చెయ్యి',
      kn: 'ಗೋಡೌನ್‌ಗೆ 10 ಕಾರ್ಟನ್ Fortune Oil ಸೇರಿಸಿ',
      bn: 'গোডাউনে 10 কার্টন Fortune Oil যোগ করো',
      ta: 'கோடவுனில் 10 கார்ட்டன் Fortune Oil சேர்க்கவும்',
      en: 'Add 10 cartons Fortune Oil to Godown',
    },
  },
  {
    id: 'transfer_branch',
    badge: 'Branch Transfer',
    promptByLang: {
      hi: 'गोदाम से Main Store में 20 पैकेट Fortune Oil ट्रांसफर करो',
      mr: 'गोडाऊनमधून Main Store मध्ये 20 पाऊच Fortune Oil ट्रान्सफर करा',
      gu: 'ગોડાઉનથી Main Store માં 20 પાઉચ Fortune Oil ટ્રાન્સફર કરો',
      te: 'గోడౌన్ నుండి Main Store కి 20 పౌచ్‌ల Fortune Oil ట్రాన్స్‌ఫర్ చెయ్యి',
      kn: 'ಗೋಡೌನ್‌ನಿಂದ Main Store ಗೆ 20 ಪೌಚ್ Fortune Oil ವರ್ಗಾಯಿಸಿ',
      bn: 'গোডাউন থেকে Main Store-এ 20 পাউচ Fortune Oil ট্রান্সফার করো',
      ta: 'கோடவுனில் இருந்து Main Store-க்கு 20 பவுச் Fortune Oil மாற்றவும்',
      en: 'Transfer 20 pouches Fortune Oil from Godown to Main Store',
    },
  },
  {
    id: 'guardrail_refusal',
    badge: 'Guardrail Demo',
    promptByLang: {
      hi: 'आज इंडिया क्रिकेट मैच का स्कोर क्या है?',
      mr: 'आजच्या भारत क्रिकेट मॅचचा स्कोअर काय आहे?',
      gu: 'આજની ઈન્ડિયા ક્રિકેટ મેચનો સ્કોર શું છે?',
      te: 'ఈరోజు ఇండియా క్రికెట్ మ్యాచ్ స్కోర్ ఎంత?',
      kn: 'ಇಂದಿನ ಭಾರತ ಕ್ರಿಕೆಟ್ ಪಂದ್ಯದ ಸ್ಕೋರ್ ಎಷ್ಟು?',
      bn: 'আজকের ভারত ক্রিকেট ম্যাচের স্কোর কত?',
      ta: 'இன்றைய இந்தியா கிரிக்கெட் மேட்ச் ஸ்கோர் என்ன?',
      en: "What is today's India cricket match score?",
    },
  },
] as const;

function computeStockStatus(qty: number, threshold: number): 'in_stock' | 'low' | 'critical' {
  if (qty <= 0 || qty <= threshold * 0.3) return 'critical';
  if (qty <= threshold) return 'low';
  return 'in_stock';
}

function getMondayStartMs(now: Date): number {
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  const diff = (monday.getDay() + 6) % 7;
  monday.setDate(monday.getDate() - diff);
  return monday.getTime();
}

function resolveUnitMultiplier(
  baseUnit: string,
  unitMultipliers: Record<string, number>,
  spokenUnit?: string | null,
  lang: AppLang = 'hi'
): { unit: string; multiplier: number } {
  const resolved = resolveUnitMultiplierPure(baseUnit, unitMultipliers, spokenUnit);
  if (resolved.ok) {
    return { unit: resolved.unit, multiplier: resolved.multiplier };
  }
  const lc = LEDGER_COPY[normalizeAppLang(lang)];
  throw new ClientGuardrailError({
    code: ERROR_CODES.VALIDATION_ERROR,
    message: `Unknown unit '${spokenUnit}'. Valid units: ${resolved.validUnits}`,
    voiceHintHinglish: lc.unknownUnit(resolved.validUnits),
  });
}

function createInitialJurySandboxState(): JurySandboxState {
  const now = Date.now();
  const min = 60 * 1000;
  const h = 3600 * 1000;
  const day = 24 * h;

  const makeLocations = (shopId: string): LocationDTO[] => [
    { id: `${shopId}_loc_main`, name: 'Main Store', isDefault: true },
    { id: `${shopId}_loc_godown`, name: 'Godown', isDefault: false },
    { id: `${shopId}_loc_branch2`, name: 'Branch 2', isDefault: false },
  ];

  const buildStore = (cfg: {
    shopId: string;
    name: string;
    city: string;
    ownerPhone: string;
    planTier: AdminPlanTier;
    salesMult: number;
    skus: Array<{
      id: string;
      canonicalName: string;
      aliases: string[];
      baseUnit: string;
      unitMultipliers: Record<string, number>;
      lowStockThreshold: number;
      unitPriceInr: number;
      balances: [number, number, number];
    }>;
    parties: Array<{
      id: string;
      name: string;
      phone: string;
      currentBalanceInr: number;
      dueOffsetDays: number;
    }>;
    payables: Array<{
      partyName: string;
      category: string;
      amountInr: number;
      dueOffsetDays: number;
    }>;
    hasInitialUndoLog?: boolean;
  }): JuryStoreState => {
    const locations = makeLocations(cfg.shopId);
    const balances: Array<{ skuId: string; locationId: string; baseQty: number }> = [];
    for (const s of cfg.skus) {
      locations.forEach((loc, idx) => {
        balances.push({
          skuId: s.id,
          locationId: loc.id,
          baseQty: s.balances[idx] ?? 0,
        });
      });
    }

    const parties: PartyDTO[] = cfg.parties.map((p) => {
      const dueDate = new Date(now + p.dueOffsetDays * day).toISOString().slice(0, 10);
      return {
        id: p.id,
        name: p.name,
        partyType: 'customer',
        phone: p.phone,
        currentBalanceInr: p.currentBalanceInr,
        earliestDueDate: dueDate,
        isOverdue: p.dueOffsetDays < 0,
      };
    });

    const cashflowEntries: JuryCashflowEntry[] = [
      ...cfg.parties.map((p) => ({
        id: `${cfg.shopId}_cf_${p.id}`,
        partyId: p.id,
        partyName: p.name,
        entryType: 'receivable' as const,
        category: 'udhaar',
        amountInr: p.currentBalanceInr,
        dueDate: new Date(now + p.dueOffsetDays * day).toISOString().slice(0, 10),
        status: 'open' as const,
      })),
      ...cfg.payables.map((pay, idx) => ({
        id: `${cfg.shopId}_pay_${idx}`,
        partyName: pay.partyName,
        entryType: 'payable' as const,
        category: pay.category,
        amountInr: pay.amountInr,
        dueDate: new Date(now + pay.dueOffsetDays * day).toISOString().slice(0, 10),
        status: 'open' as const,
      })),
    ];

    const m = cfg.salesMult;
    const s0 = cfg.skus[0];
    const s1 = cfg.skus[1];
    const s2 = cfg.skus[2];
    const s3 = cfg.skus[3];

    const sales: JurySaleRecord[] = [
      { skuId: s0.id, qtyBase: Math.round(62 * m), totalAmountInr: Math.round(62 * m * s0.unitPriceInr), paymentMode: 'upi', soldAtMs: now - 2 * h },
      { skuId: s1.id, qtyBase: Math.round(24 * m), totalAmountInr: Math.round(24 * m * s1.unitPriceInr), paymentMode: 'cash', soldAtMs: now - 5 * h },
      { skuId: s2.id, qtyBase: Math.round(150 * m), totalAmountInr: Math.round(150 * m * s2.unitPriceInr), paymentMode: 'upi', soldAtMs: now - 16 * h },
      { skuId: s3.id, qtyBase: Math.round(48 * m), totalAmountInr: Math.round(48 * m * s3.unitPriceInr), paymentMode: 'credit', soldAtMs: now - 26 * h },
      { skuId: s0.id, qtyBase: Math.round(54 * m), totalAmountInr: Math.round(54 * m * s0.unitPriceInr), paymentMode: 'upi', soldAtMs: now - 8 * day },
      { skuId: s1.id, qtyBase: Math.round(18 * m), totalAmountInr: Math.round(18 * m * s1.unitPriceInr), paymentMode: 'cash', soldAtMs: now - 9 * day },
      { skuId: s2.id, qtyBase: Math.round(115 * m), totalAmountInr: Math.round(115 * m * s2.unitPriceInr), paymentMode: 'credit', soldAtMs: now - 10 * day },
      { skuId: s0.id, qtyBase: Math.round(46 * m), totalAmountInr: Math.round(46 * m * s0.unitPriceInr), paymentMode: 'cash', soldAtMs: now - 15 * day },
      { skuId: s1.id, qtyBase: Math.round(16 * m), totalAmountInr: Math.round(16 * m * s1.unitPriceInr), paymentMode: 'upi', soldAtMs: now - 16 * day },
      { skuId: s3.id, qtyBase: Math.round(36 * m), totalAmountInr: Math.round(36 * m * s3.unitPriceInr), paymentMode: 'credit', soldAtMs: now - 18 * day },
      { skuId: s0.id, qtyBase: Math.round(38 * m), totalAmountInr: Math.round(38 * m * s0.unitPriceInr), paymentMode: 'upi', soldAtMs: now - 22 * day },
      { skuId: s1.id, qtyBase: Math.round(14 * m), totalAmountInr: Math.round(14 * m * s1.unitPriceInr), paymentMode: 'cash', soldAtMs: now - 24 * day },
    ];

    const voiceLogs: JuryVoiceLedgerEntry[] = cfg.hasInitialUndoLog
      ? [
          {
            txId: `${cfg.shopId}_tx_seed_1`,
            transferGroupId: null,
            revertedTxId: null,
            skuId: s2.id,
            skuName: s2.canonicalName,
            locationId: locations[0].id,
            locationName: locations[0].name,
            deltaQty: 24,
            spokenQty: 1,
            unit: 'carton',
            baseUnit: s2.baseUnit,
            actionType: 'add',
            actorRole: 'owner',
            syncedToSheet: false,
            createdAtMs: now - 90 * 1000,
            createdAt: new Date(now - 90 * 1000).toISOString(),
            canUndo: true,
            reverted: false,
          },
          {
            txId: `${cfg.shopId}_tx_seed_2`,
            transferGroupId: null,
            revertedTxId: null,
            skuId: s0.id,
            skuName: s0.canonicalName,
            locationId: locations[1].id,
            locationName: locations[1].name,
            deltaQty: 60,
            spokenQty: 5,
            unit: 'carton',
            baseUnit: s0.baseUnit,
            actionType: 'add',
            actorRole: 'staff',
            syncedToSheet: true,
            createdAtMs: now - 2 * h,
            createdAt: new Date(now - 2 * h).toISOString(),
            canUndo: false,
            reverted: false,
          },
        ]
      : [];

    const receiptLogs: ReceiptLogDTO[] = [
      {
        id: `${cfg.shopId}_rec_1`,
        channel: 'whatsapp_preview',
        recipient: cfg.ownerPhone,
        messageText: `Jury Sandbox Ready · ${cfg.name} (${cfg.city}). Owner PIN: 1234 · Staff PIN: 0000 · Demo Invite Code: JURY-2026.`,
        relatedTxId: null,
        createdAt: new Date(now - 2 * min).toISOString(),
      },
      {
        id: `${cfg.shopId}_rec_2`,
        channel: 'whatsapp_preview',
        recipient: cfg.parties[0]?.name || 'Customer',
        messageText: `Stock updated: +1 carton (24 pack) ${s2.canonicalName} at Main Store.`,
        relatedTxId: cfg.hasInitialUndoLog ? `${cfg.shopId}_tx_seed_1` : null,
        createdAt: new Date(now - 90 * 1000).toISOString(),
      },
    ];

    return {
      shopId: cfg.shopId,
      name: cfg.name,
      city: cfg.city,
      ownerPhone: cfg.ownerPhone,
      planTier: cfg.planTier,
      preferredLanguage: null,
      morningRoutineEnabled: true,
      eveningRoutineEnabled: true,
      sheetId: null,
      sheetTitle: null,
      locations,
      skus: cfg.skus.map(({ balances: _b, ...rest }) => rest),
      balances,
      parties,
      cashflowEntries,
      sales,
      voiceLogs,
      receiptLogs,
      pendingConfirmation: null,
      isSeeded: true,
    };
  };

  const stores: JuryStoreState[] = [
    buildStore({
      shopId: 'shop_gupta',
      name: 'Gupta Kirana & General Store',
      city: 'Pune, MH',
      ownerPhone: '+919876543210',
      planTier: 'pro',
      salesMult: 1,
      hasInitialUndoLog: true,
      skus: [
        {
          id: 'gupta_sku_fortune',
          canonicalName: 'Fortune Sunlite Refined Oil 1L',
          aliases: ['fortune oil', 'peela tel', 'fortune 1L', 'sarso peela tel'],
          baseUnit: 'pouch',
          unitMultipliers: { carton: 12, peti: 12 },
          lowStockThreshold: 24,
          unitPriceInr: 140,
          balances: [36, 264, 18],
        },
        {
          id: 'gupta_sku_atta',
          canonicalName: 'Aashirvaad Atta 10kg',
          aliases: ['atta', 'aashirvaad atta', 'gehu atta', 'chakki atta'],
          baseUnit: 'bag',
          unitMultipliers: { bag: 1, katta: 1 },
          lowStockThreshold: 10,
          unitPriceInr: 420,
          balances: [14, 50, 2],
        },
        {
          id: 'gupta_sku_parle',
          canonicalName: 'Parle-G Gold 100g',
          aliases: ['chhota parle', 'chhota parle-g', 'parle g', '5 wala parle'],
          baseUnit: 'pack',
          unitMultipliers: { peti: 48, carton: 24 },
          lowStockThreshold: 48,
          unitPriceInr: 10,
          balances: [96, 144, 24],
        },
        {
          id: 'gupta_sku_salt',
          canonicalName: 'Tata Salt 1kg',
          aliases: ['namak', 'tata namak', 'salt'],
          baseUnit: 'pack',
          unitMultipliers: { bag: 25, peti: 50 },
          lowStockThreshold: 20,
          unitPriceInr: 28,
          balances: [45, 100, 12],
        },
        {
          id: 'gupta_sku_toordal',
          canonicalName: 'Unpolished Toor Dal 1kg',
          aliases: ['toor dal', 'arhar dal', 'dal'],
          baseUnit: 'pack',
          unitMultipliers: { bag: 25, katta: 25 },
          lowStockThreshold: 15,
          unitPriceInr: 158,
          balances: [28, 75, 4],
        },
        {
          id: 'gupta_sku_basmati',
          canonicalName: 'India Gate Basmati Rice 5kg',
          aliases: ['basmati', 'chawal', 'india gate rice'],
          baseUnit: 'bag',
          unitMultipliers: { katta: 5 },
          lowStockThreshold: 8,
          unitPriceInr: 540,
          balances: [12, 30, 6],
        },
      ],
      parties: [
        { id: 'gupta_p_sharma_traders', name: 'Sharma Traders', phone: '+919800000001', currentBalanceInr: 15000, dueOffsetDays: -5 },
        { id: 'gupta_p_sharma_kirana', name: 'Sharma Kirana', phone: '+919800000002', currentBalanceInr: 6500, dueOffsetDays: -3 },
        { id: 'gupta_p_rakesh', name: 'Rakesh Sharma', phone: '+919800000003', currentBalanceInr: 3200, dueOffsetDays: 0 },
        { id: 'gupta_p_verma', name: 'Verma Provision', phone: '+919800000004', currentBalanceInr: 4800, dueOffsetDays: -3 },
      ],
      payables: [
        { partyName: 'Shop Rent - Main Store', category: 'rent', amountInr: 18000, dueOffsetDays: 1 },
        { partyName: 'BESCOM Electricity Bill', category: 'electricity', amountInr: 3400, dueOffsetDays: 1 },
      ],
    }),
    buildStore({
      shopId: 'shop_patil',
      name: 'Patil Kirana & General',
      city: 'Kolhapur, MH',
      ownerPhone: '+919822110044',
      planTier: 'starter',
      salesMult: 0.78,
      skus: [
        {
          id: 'patil_sku_milk',
          canonicalName: 'Amul Taaza Milk 1L',
          aliases: ['milk', 'doodh', 'amul doodh'],
          baseUnit: 'pack',
          unitMultipliers: { crate: 12, carton: 12 },
          lowStockThreshold: 20,
          unitPriceInr: 68,
          balances: [40, 80, 15],
        },
        {
          id: 'patil_sku_saffola',
          canonicalName: 'Saffola Gold Oil 1L',
          aliases: ['saffola', 'tel', 'gold oil'],
          baseUnit: 'pouch',
          unitMultipliers: { carton: 12, peti: 12 },
          lowStockThreshold: 18,
          unitPriceInr: 175,
          balances: [28, 120, 20],
        },
        {
          id: 'patil_sku_tea',
          canonicalName: 'Wagh Bakri Tea 500g',
          aliases: ['chai', 'chai patti', 'tea'],
          baseUnit: 'pack',
          unitMultipliers: { peti: 20, carton: 10 },
          lowStockThreshold: 12,
          unitPriceInr: 265,
          balances: [18, 45, 3],
        },
        {
          id: 'patil_sku_dal',
          canonicalName: 'Toor Dal Unpolished 1kg',
          aliases: ['toor dal', 'dal'],
          baseUnit: 'pack',
          unitMultipliers: { bag: 25, katta: 25 },
          lowStockThreshold: 15,
          unitPriceInr: 158,
          balances: [32, 95, 10],
        },
      ],
      parties: [
        { id: 'patil_p_deshmukh', name: 'Deshmukh Dairy & Sweets', phone: '+919822334455', currentBalanceInr: 12400, dueOffsetDays: -4 },
        { id: 'patil_p_jadhav', name: 'Jadhav Provision', phone: '+919822334466', currentBalanceInr: 8900, dueOffsetDays: -2 },
      ],
      payables: [
        { partyName: 'Kolhapur Godown Rent', category: 'rent', amountInr: 12000, dueOffsetDays: 1 },
      ],
    }),
    buildStore({
      shopId: 'shop_ganesh',
      name: 'Shree Ganesh Supermart',
      city: 'Nagpur, MH',
      ownerPhone: '+919765009988',
      planTier: 'pro',
      salesMult: 1.18,
      skus: [
        {
          id: 'ganesh_sku_surf',
          canonicalName: 'Surf Excel Easy Wash 1kg',
          aliases: ['surf', 'surf excel', 'detergent'],
          baseUnit: 'pack',
          unitMultipliers: { carton: 16, peti: 16 },
          lowStockThreshold: 15,
          unitPriceInr: 132,
          balances: [24, 90, 18],
        },
        {
          id: 'ganesh_sku_maggi',
          canonicalName: 'Maggi Masala 12-Pack',
          aliases: ['maggi', 'noodles'],
          baseUnit: 'pack',
          unitMultipliers: { carton: 12, peti: 24 },
          lowStockThreshold: 12,
          unitPriceInr: 168,
          balances: [30, 75, 5],
        },
        {
          id: 'ganesh_sku_nescafe',
          canonicalName: 'Nescafe Classic 100g',
          aliases: ['coffee', 'nescafe'],
          baseUnit: 'jar',
          unitMultipliers: { box: 12 },
          lowStockThreshold: 10,
          unitPriceInr: 340,
          balances: [12, 36, 2],
        },
        {
          id: 'ganesh_sku_butter',
          canonicalName: 'Amul Butter 500g',
          aliases: ['butter', 'makhan'],
          baseUnit: 'pack',
          unitMultipliers: { box: 20 },
          lowStockThreshold: 10,
          unitPriceInr: 285,
          balances: [22, 40, 14],
        },
      ],
      parties: [
        { id: 'ganesh_p_agrawal', name: 'Agrawal Hostel Canteen', phone: '+919765112233', currentBalanceInr: 22500, dueOffsetDays: -6 },
        { id: 'ganesh_p_tiwari', name: 'Tiwari Kirana Depot', phone: '+919765112244', currentBalanceInr: 9600, dueOffsetDays: -2 },
      ],
      payables: [
        { partyName: 'Supermart Cold Storage Bill', category: 'electricity', amountInr: 9500, dueOffsetDays: 1 },
      ],
    }),
  ];

  const nowIso = new Date(now).toISOString();
  const adminShops: AdminShopDTO[] = [
    {
      id: 'shop_gupta',
      tenantShopId: 'shop_gupta',
      shopName: 'Gupta Kirana & General Store',
      city: 'Pune, MH',
      isCurrentShop: true,
      planTier: 'pro',
      planPriceInr: ADMIN_PLAN_CONFIG.pro.priceInr,
      status: 'active',
      voiceMinutesUsed: 42.5,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.pro.voiceMinutesLimit,
      toolCallsCount: 18,
      whatsappReceiptsCount: 6,
      estimatedApiCostInr: 31,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'shop_patil',
      tenantShopId: 'shop_patil',
      shopName: 'Patil Kirana & General',
      city: 'Kolhapur, MH',
      isCurrentShop: false,
      planTier: 'starter',
      planPriceInr: ADMIN_PLAN_CONFIG.starter.priceInr,
      status: 'active',
      voiceMinutesUsed: 148,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.starter.voiceMinutesLimit,
      toolCallsCount: 74,
      whatsappReceiptsCount: 38,
      estimatedApiCostInr: 107,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'shop_ganesh',
      tenantShopId: 'shop_ganesh',
      shopName: 'Shree Ganesh Supermart',
      city: 'Nagpur, MH',
      isCurrentShop: false,
      planTier: 'pro',
      planPriceInr: ADMIN_PLAN_CONFIG.pro.priceInr,
      status: 'active',
      voiceMinutesUsed: 318,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.pro.voiceMinutesLimit,
      toolCallsCount: 166,
      whatsappReceiptsCount: 92,
      estimatedApiCostInr: 229,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'shop_annapurna',
      tenantShopId: 'shop_annapurna',
      shopName: 'Annapurna Super Mart',
      city: 'Jaipur, RJ',
      isCurrentShop: false,
      planTier: 'starter',
      planPriceInr: ADMIN_PLAN_CONFIG.starter.priceInr,
      status: 'active',
      voiceMinutesUsed: 264,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.starter.voiceMinutesLimit,
      toolCallsCount: 142,
      whatsappReceiptsCount: 68,
      estimatedApiCostInr: 190,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'shop_mahalaxmi',
      tenantShopId: 'shop_mahalaxmi',
      shopName: 'Mahalaxmi Provision Stores',
      city: 'Nashik, MH',
      isCurrentShop: false,
      planTier: 'trial',
      planPriceInr: ADMIN_PLAN_CONFIG.trial.priceInr,
      status: 'active',
      voiceMinutesUsed: 54,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.trial.voiceMinutesLimit,
      toolCallsCount: 39,
      whatsappReceiptsCount: 21,
      estimatedApiCostInr: 39,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'shop_patel',
      tenantShopId: 'shop_patel',
      shopName: 'Patel Gruh Udhyog & Kirana',
      city: 'Ahmedabad, GJ',
      isCurrentShop: false,
      planTier: 'pro',
      planPriceInr: ADMIN_PLAN_CONFIG.pro.priceInr,
      status: 'active',
      voiceMinutesUsed: 512,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.pro.voiceMinutesLimit,
      toolCallsCount: 295,
      whatsappReceiptsCount: 134,
      estimatedApiCostInr: 369,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'shop_sri_balaji',
      tenantShopId: 'shop_sri_balaji',
      shopName: 'Sri Balaji General Bazaar',
      city: 'Hyderabad, TS',
      isCurrentShop: false,
      planTier: 'starter',
      planPriceInr: ADMIN_PLAN_CONFIG.starter.priceInr,
      status: 'active',
      voiceMinutesUsed: 249,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.starter.voiceMinutesLimit,
      toolCallsCount: 118,
      whatsappReceiptsCount: 54,
      estimatedApiCostInr: 179,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'shop_kaveri',
      tenantShopId: 'shop_kaveri',
      shopName: 'Kaveri Daily Needs & Dairy',
      city: 'Bengaluru, KA',
      isCurrentShop: false,
      planTier: 'starter',
      planPriceInr: ADMIN_PLAN_CONFIG.starter.priceInr,
      status: 'paused',
      voiceMinutesUsed: 128,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.starter.voiceMinutesLimit,
      toolCallsCount: 64,
      whatsappReceiptsCount: 31,
      estimatedApiCostInr: 92,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const ivrLogs: IvrLogDTO[] = [
    {
      id: 'seed_ivr_hi_1',
      tenantShopId: 'shop_gupta',
      shopName: 'Gupta Kirana & General Store',
      actorRole: 'owner',
      language: 'Hindi',
      durationSeconds: 46,
      toolsTriggered: ['resolve_sku', 'update_stock'],
      guardrailStatus: 'normal',
      transcriptLines: [
        'User: गोदाम में 10 कार्टन फॉर्च्यून तेल जोड़ दो।',
        'Munim Ji: गोदाम में 10 (1-0) कार्टन Fortune Sunlite Refined Oil 1L (120 pouch) जोड़ें? पक्का बताएं।',
        'User: हाँ पक्का कर दो।',
        'Munim Ji: सेव हो गया! गोदाम में अब Fortune Oil का स्टॉक अपडेट हो गया है।',
      ],
      audioDataUrl: null,
      hasSampleAudio: true,
      createdAtMs: now - 25 * min,
      createdAt: new Date(now - 25 * min).toISOString(),
    },
    {
      id: 'seed_ivr_mr_2',
      tenantShopId: 'shop_patil',
      shopName: 'Patil Kirana & General',
      actorRole: 'staff',
      language: 'Marathi',
      durationSeconds: 38,
      toolsTriggered: ['resolve_sku', 'check_stock_all_locations'],
      guardrailStatus: 'normal',
      transcriptLines: [
        'User: मेन स्टोअर आणि गोडाऊनमध्ये वाघ बकरी चहा किती आहे?',
        'Munim Ji: Wagh Bakri Tea 500g चा स्टॉक: Main Store मध्ये 18 pack, Godown मध्ये 45 pack आणि Branch 2 मध्ये 3 pack उपलब्ध आहेत.',
      ],
      audioDataUrl: null,
      hasSampleAudio: true,
      createdAtMs: now - 95 * min,
      createdAt: new Date(now - 95 * min).toISOString(),
    },
    {
      id: 'seed_ivr_gu_3',
      tenantShopId: 'shop_patel',
      shopName: 'Patel Gruh Udhyog & Kirana',
      actorRole: 'owner',
      language: 'Gujarati',
      durationSeconds: 54,
      toolsTriggered: ['get_cashflow_briefing', 'schedule_reminder'],
      guardrailStatus: 'normal',
      transcriptLines: [
        'User: શર્મા ટ્રેડર્સનું કેટલું ઉધાર બાકી છે અને રિમાઇન્ડર મોકલો.',
        'Munim Ji: Sharma Traders પર ₹15,000 (1-5-0-0-0) બાકી છે. શું હું WhatsApp રિમાઇન્ડર મોકલું?',
        'User: હા મોકલી દો.',
        'Munim Ji: WhatsApp પેમેન્ટ રિમાઇન્ડર Sharma Traders ને મોકલાઈ ગયું છે.',
      ],
      audioDataUrl: null,
      hasSampleAudio: true,
      createdAtMs: now - 3 * h,
      createdAt: new Date(now - 3 * h).toISOString(),
    },
    {
      id: 'seed_ivr_te_4',
      tenantShopId: 'shop_sri_balaji',
      shopName: 'Sri Balaji General Bazaar',
      actorRole: 'staff',
      language: 'Telugu',
      durationSeconds: 21,
      toolsTriggered: [],
      guardrailStatus: 'out_of_scope_refused',
      transcriptLines: [
        'User: ఈరోజు ఇండియా క్రికెట్ మ్యాచ్ స్కోర్ ఎంత అయింది?',
        'Munim Ji: క్షమించండి, నేను కేవలం మీ దుకాణం సేల్స్, స్టాక్ మరియు ఉధార్ ఖాతాలో మాత్రమే సహాయం చేయగలను.',
      ],
      audioDataUrl: null,
      hasSampleAudio: true,
      createdAtMs: now - 6 * h,
      createdAt: new Date(now - 6 * h).toISOString(),
    },
    {
      id: 'seed_ivr_hi_5',
      tenantShopId: 'shop_ganesh',
      shopName: 'Shree Ganesh Supermart',
      actorRole: 'owner',
      language: 'Hindi',
      durationSeconds: 19,
      toolsTriggered: [],
      guardrailStatus: 'out_of_scope_refused',
      transcriptLines: [
        'User: कल नागपुर का मौसम कैसा रहेगा?',
        'Munim Ji: माफ़ कीजिए, मैं सिर्फ़ आपकी दुकान की बिक्री, स्टॉक, रीस्टॉकिंग और कैश फ्लो में मदद कर सकता हूँ।',
      ],
      audioDataUrl: null,
      hasSampleAudio: true,
      createdAtMs: now - 11 * h,
      createdAt: new Date(now - 11 * h).toISOString(),
    },
  ];

  const invites: ShopInviteDTO[] = [
    {
      id: 'jury_inv_demo',
      inviteCode: 'JURY-2026',
      shopName: 'Nanda Traders & Kirana',
      ownerContact: '+919876500000',
      planTier: 'pro',
      planPriceInr: ADMIN_PLAN_CONFIG.pro.priceInr,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.pro.voiceMinutesLimit,
      status: 'pending',
      activatedShopId: null,
      expiresAtMs: now + 48 * h,
      createdAt: new Date(now - 15 * min).toISOString(),
    },
    {
      id: 'jury_inv_2',
      inviteCode: 'VM-4821',
      shopName: 'Lakshmi Provision & Dairy',
      ownerContact: 'lakshmi.store@example.com',
      planTier: 'starter',
      planPriceInr: ADMIN_PLAN_CONFIG.starter.priceInr,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.starter.voiceMinutesLimit,
      status: 'pending',
      activatedShopId: null,
      expiresAtMs: now + 40 * h,
      createdAt: new Date(now - 3 * h).toISOString(),
    },
  ];

  const delegationGrants: DelegationGrantDTO[] =
    DELEGATION_STATIC_COMPILED && isDelegationEnabled()
    ? [
        {
          id: 'jury_dlg_grant_1',
          inviteCode: 'DLG-UAT8HR',
          ownerUid: 'jury_sandbox_user',
          ownerName: 'Rajesh Gupta',
          shopId: 'shop_gupta',
          shopName: 'Gupta Kirana & General Store',
          delegateName: 'Ramesh (Branch Manager)',
          scopeNote: 'Stock & sale proposals (Hisab permanently hidden)',
          delegateUid: 'jury_delegate_ramesh',
          delegateEmail: 'ramesh.manager@munimji.demo',
          durationHours: 8,
          status: 'active',
          expiresAtMs: now + 7.5 * h,
          claimedAtMs: now - 30 * min,
          revokedAtMs: null,
          createdAt: new Date(now - 35 * min).toISOString(),
        },
        {
          id: 'jury_dlg_grant_2',
          inviteCode: 'DLG-SHIFT2',
          ownerUid: 'jury_sandbox_user',
          ownerName: 'Rajesh Gupta',
          shopId: 'shop_gupta',
          shopName: 'Gupta Kirana & General Store',
          delegateName: 'Suresh (Evening Counter)',
          scopeNote: 'Evening counter shift — 4 hours',
          delegateUid: 'jury_delegate_suresh',
          delegateEmail: 'suresh.counter@munimji.demo',
          durationHours: 4,
          status: 'active',
          expiresAtMs: now + 3 * h,
          claimedAtMs: now - 1 * h,
          revokedAtMs: null,
          createdAt: new Date(now - 70 * min).toISOString(),
        },
      ]
    : [];

  const delegationProposals: DelegationProposalDTO[] =
    DELEGATION_STATIC_COMPILED && isDelegationEnabled()
    ? [
        {
          id: 'jury_prop_pending_1',
          ownerUid: 'jury_sandbox_user',
          shopId: 'shop_gupta',
          grantId: 'jury_dlg_grant_1',
          delegateUid: 'jury_delegate_ramesh',
          delegateName: 'Ramesh (Branch Manager)',
          delegateEmail: 'ramesh.manager@munimji.demo',
          actionKind: 'stock_update',
          summaryText: 'Stock proposal: +5 carton Fortune Sunlite Refined Oil 1L · Godown',
          skuId: 'gupta_sku_fortune',
          skuName: 'Fortune Sunlite Refined Oil 1L',
          locationId: 'shop_gupta_loc_godown',
          locationName: 'Godown',
          spokenQty: 5,
          unit: 'carton',
          baseDeltaQty: 60,
          saleAmountInr: null,
          paymentMode: null,
          status: 'pending',
          createdAtMs: now - 18 * min,
          createdAt: new Date(now - 18 * min).toISOString(),
          reviewedAtMs: null,
          reviewedAt: null,
          reviewedByUid: null,
          appliedTxId: null,
          rejectionReason: null,
        },
        {
          id: 'jury_prop_approved_hist',
          ownerUid: 'jury_sandbox_user',
          shopId: 'shop_gupta',
          grantId: 'jury_dlg_grant_2',
          delegateUid: 'jury_delegate_suresh',
          delegateName: 'Suresh (Evening Counter)',
          delegateEmail: 'suresh.counter@munimji.demo',
          actionKind: 'sale_entry',
          summaryText: 'Sale proposal: 4 pack Parle-G Gold 100g · Main Store (upi)',
          skuId: 'gupta_sku_parle',
          skuName: 'Parle-G Gold 100g',
          locationId: 'shop_gupta_loc_main',
          locationName: 'Main Store',
          spokenQty: 4,
          unit: 'pack',
          baseDeltaQty: -4,
          saleAmountInr: 40,
          paymentMode: 'upi',
          status: 'approved',
          createdAtMs: now - 26 * h,
          createdAt: new Date(now - 26 * h).toISOString(),
          reviewedAtMs: now - 25.8 * h,
          reviewedAt: new Date(now - 25.8 * h).toISOString(),
          reviewedByUid: 'jury_sandbox_user',
          appliedTxId: 'jury_seed_tx_approved',
          rejectionReason: null,
        },
      ]
    : [];

  return {
    activeRole: 'owner',
    activeShopId: 'shop_gupta',
    stores,
    adminShops,
    ivrLogs,
    invites,
    delegationGrants,
    delegationProposals,
    activeDelegateGrantId: null,
  };
}

let _cachedState: JurySandboxState | null = null;

function loadState(): JurySandboxState {
  if (_cachedState) return _cachedState;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as JurySandboxState;
      if (parsed && Array.isArray(parsed.stores) && parsed.stores.length > 0) {
        _cachedState = parsed;
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  _cachedState = createInitialJurySandboxState();
  saveState(_cachedState);
  return _cachedState;
}

function saveState(state: JurySandboxState): void {
  _cachedState = state;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function resetJurySandbox(): void {
  const fresh = createInitialJurySandboxState();
  saveState(fresh);
}

function getActiveStore(state: JurySandboxState): JuryStoreState {
  return (
    state.stores.find((s) => s.shopId === state.activeShopId) || state.stores[0]
  );
}

function enforceJuryRbac(role: UserRole, toolName: string, lang: AppLang): void {
  const activeLang = normalizeAppLang(lang);
  const lc = LEDGER_COPY[activeLang];
  const spec = TOOL_REGISTRY[toolName as ToolName];
  if (!spec) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: `Unknown tool: ${toolName}`,
      voiceHintHinglish: lc.unsupportedAction,
    });
  }
  if (!(spec.allowedRoles as readonly string[]).includes(role)) {
    const voiceHint =
      role === 'staff' && toolName === 'get_analytics_report'
        ? STAFF_DENIED_ANALYTICS_BY_LANG[activeLang]
        : role === 'delegate'
        ? DELEGATE_DENIED_FINANCE_BY_LANG[activeLang]
        : lc.ownerPinRequired;
    throw new ClientGuardrailError({
      code: ERROR_CODES.FORBIDDEN_RBAC,
      message: `Role '${role}' is not authorized to invoke '${toolName}'.`,
      voiceHintHinglish: voiceHint,
    });
  }
}

function computeSalesSummaryFromStore(
  store: JuryStoreState,
  lang: AppLang,
  opts?: {
    period?: string;
    rangeUnit?: 'day' | 'week' | 'month';
    rangeCount?: number;
    comparePrevious?: boolean;
  }
): SalesSummaryDTO {
  const activeLang = normalizeAppLang(lang);
  const lc = LEDGER_COPY[activeLang];
  const now = new Date();
  const nowMs = now.getTime();
  const requestedCount =
    typeof opts?.rangeCount === 'number' && opts.rangeCount > 1
      ? Math.min(12, Math.round(opts.rangeCount))
      : 1;
  const unit: RollupPeriodType =
    opts?.rangeUnit === 'day'
      ? 'daily'
      : opts?.rangeUnit === 'month'
      ? 'monthly'
      : opts?.period === 'today'
      ? 'daily'
      : opts?.period === 'this_month'
      ? 'monthly'
      : 'weekly';

  if (requestedCount > 1) {
    const seeds = generatePeriodSeeds(unit, requestedCount, activeLang, nowMs);
    const periods = buildPeriodBucketsFromRows(seeds, store.sales);
    const formatted = formatStructuredPeriodSummary(periods, unit, activeLang);
    const oldestStartMs = seeds[seeds.length - 1]?.startMs ?? getMondayStartMs(now);
    let totalSalesInr = 0;
    let cashInr = 0;
    let upiInr = 0;
    let creditInr = 0;
    let transactionCount = 0;
    const skuTotals = new Map<string, { units: number; rev: number }>();

    for (const row of store.sales) {
      if (row.soldAtMs >= oldestStartMs && row.soldAtMs <= nowMs) {
        totalSalesInr += row.totalAmountInr;
        transactionCount += 1;
        if (row.paymentMode === 'cash') cashInr += row.totalAmountInr;
        else if (row.paymentMode === 'upi') upiInr += row.totalAmountInr;
        else creditInr += row.totalAmountInr;
        const cur = skuTotals.get(row.skuId) || { units: 0, rev: 0 };
        cur.units += row.qtyBase;
        cur.rev += row.totalAmountInr;
        skuTotals.set(row.skuId, cur);
      }
    }

    const cashPct = totalSalesInr > 0 ? Number(((cashInr / totalSalesInr) * 100).toFixed(1)) : 0;
    const upiPct = totalSalesInr > 0 ? Number(((upiInr / totalSalesInr) * 100).toFixed(1)) : 0;
    const skuMap = new Map(store.skus.map((s) => [s.id, s]));
    const topMovingSkus = Array.from(skuTotals.entries())
      .map(([skuId, stats]) => {
        const s = skuMap.get(skuId);
        return {
          skuId,
          canonicalName: s?.canonicalName || 'Item',
          unitsSold: stats.units,
          unitLabel: s?.baseUnit || 'unit',
          revenueInr: stats.rev,
        };
      })
      .sort((a, b) => b.revenueInr - a.revenueInr)
      .slice(0, 3);

    return {
      periodLabel: `${requestedCount} ${unit === 'daily' ? 'days' : unit === 'monthly' ? 'months' : 'weeks'}`,
      startDate: seeds[seeds.length - 1]?.startDate || now.toISOString().slice(0, 10),
      endDate: now.toISOString().slice(0, 10),
      totalSalesInr,
      previousPeriodSalesInr: 0,
      changePct: null,
      transactionCount,
      paymentSplit: { cashInr, upiInr, creditInr, cashPct, upiPct },
      topMovingSkus,
      periods,
      collapsedSummaryText: formatted.collapsedSummaryText,
    };
  }

  let curStart: Date;
  let prevStart: Date;
  let periodLabel = lc.periodThisWeek;
  if (unit === 'daily') {
    curStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    prevStart = new Date(curStart.getTime() - 24 * 3600 * 1000);
    periodLabel = activeLang === 'en' ? 'Today' : lc.periodToday;
  } else if (unit === 'monthly') {
    curStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    periodLabel = lc.periodThisMonth;
  } else {
    curStart = new Date(getMondayStartMs(now));
    prevStart = new Date(curStart.getTime() - 7 * 24 * 3600 * 1000);
  }
  const prevEnd = curStart;
  const curStartMs = curStart.getTime();
  const prevStartMs = prevStart.getTime();
  const prevEndMs = prevEnd.getTime();

  let totalSalesInr = 0;
  let cashInr = 0;
  let upiInr = 0;
  let creditInr = 0;
  let transactionCount = 0;
  let previousPeriodSalesInr = 0;
  const skuTotals = new Map<string, { units: number; rev: number }>();

  for (const row of store.sales) {
    if (row.soldAtMs >= curStartMs && row.soldAtMs <= nowMs) {
      totalSalesInr += row.totalAmountInr;
      transactionCount += 1;
      if (row.paymentMode === 'cash') cashInr += row.totalAmountInr;
      else if (row.paymentMode === 'upi') upiInr += row.totalAmountInr;
      else creditInr += row.totalAmountInr;
      const cur = skuTotals.get(row.skuId) || { units: 0, rev: 0 };
      cur.units += row.qtyBase;
      cur.rev += row.totalAmountInr;
      skuTotals.set(row.skuId, cur);
    } else if (row.soldAtMs >= prevStartMs && row.soldAtMs < prevEndMs) {
      previousPeriodSalesInr += row.totalAmountInr;
    }
  }

  const cashPct = totalSalesInr > 0 ? Number(((cashInr / totalSalesInr) * 100).toFixed(1)) : 0;
  const upiPct = totalSalesInr > 0 ? Number(((upiInr / totalSalesInr) * 100).toFixed(1)) : 0;
  const changePct =
    previousPeriodSalesInr > 0
      ? Number((((totalSalesInr - previousPeriodSalesInr) / previousPeriodSalesInr) * 100).toFixed(1))
      : null;

  const skuMap = new Map(store.skus.map((s) => [s.id, s]));
  const topMovingSkus = Array.from(skuTotals.entries())
    .map(([skuId, stats]) => {
      const s = skuMap.get(skuId);
      return {
        skuId,
        canonicalName: s?.canonicalName || 'Item',
        unitsSold: stats.units,
        unitLabel: s?.baseUnit || 'unit',
        revenueInr: stats.rev,
      };
    })
    .sort((a, b) => b.revenueInr - a.revenueInr)
    .slice(0, 3);

  return {
    periodLabel,
    startDate: curStart.toISOString().slice(0, 10),
    endDate: now.toISOString().slice(0, 10),
    totalSalesInr,
    previousPeriodSalesInr,
    changePct,
    transactionCount,
    paymentSplit: { cashInr, upiInr, creditInr, cashPct, upiPct },
    topMovingSkus,
  };
}

function computeCashflowFromStore(store: JuryStoreState): CashflowBriefingDTO {
  const todayStr = new Date().toISOString().slice(0, 10);
  const horizonStr = new Date(Date.now() + 48 * 3600 * 1000).toISOString().slice(0, 10);
  const todayMs = new Date(todayStr).getTime();

  const earliestDueByParty = new Map<string, string>();
  for (const row of store.cashflowEntries) {
    if (row.entryType === 'receivable' && row.status === 'open' && row.partyId && row.dueDate) {
      const prev = earliestDueByParty.get(row.partyId);
      if (!prev || row.dueDate < prev) earliestDueByParty.set(row.partyId, row.dueDate);
    }
  }

  const overdueReceivables = store.parties
    .filter((p) => p.currentBalanceInr > 0)
    .map((p) => {
      const earliest = earliestDueByParty.get(p.id) || todayStr;
      const overdueDays = Math.max(
        0,
        Math.floor((todayMs - new Date(earliest).getTime()) / (24 * 3600 * 1000))
      );
      return {
        partyId: p.id,
        partyName: p.name,
        phone: p.phone,
        amountDueInr: p.currentBalanceInr,
        earliestDueDate: earliest,
        overdueDays,
      };
    })
    .filter((r) => r.earliestDueDate <= todayStr)
    .sort((a, b) => b.amountDueInr - a.amountDueInr);

  const upcomingPayables = store.cashflowEntries
    .filter((r) => r.entryType === 'payable' && r.status === 'open' && r.dueDate <= horizonStr)
    .map((p) => {
      const dueMs = new Date(p.dueDate).getTime();
      const hoursUntilDue = Math.max(0, Math.round((dueMs - todayMs) / (3600 * 1000)));
      return {
        entryId: p.id,
        partyName: p.partyName,
        category: p.category,
        amountDueInr: p.amountInr,
        dueDate: p.dueDate,
        hoursUntilDue,
      };
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  return {
    asOf: new Date().toISOString(),
    totalOverdueReceivablesInr: overdueReceivables.reduce((s, x) => s + x.amountDueInr, 0),
    totalUpcomingPayablesInr: upcomingPayables.reduce((s, x) => s + x.amountDueInr, 0),
    overdueReceivables,
    upcomingPayables,
  };
}

export function getJuryBootstrap(langHint?: AppLang): ShopBootstrapDTO {
  const state = loadState();
  const store = getActiveStore(state);
  const effectiveLang = langHint ? normalizeAppLang(langHint) : store.preferredLanguage || 'hi';
  const nowMs = Date.now();

  if (store.pendingConfirmation && nowMs > store.pendingConfirmation.expiresAtMs) {
    store.pendingConfirmation = null;
    saveState(state);
  }

  const isDelegate = state.activeRole === 'delegate';
  const rawGrants = isDelegationEnabled()
    ? (state.delegationGrants || []).filter((g) => g.shopId === store.shopId)
    : [];
  const normalizedGrants = rawGrants.map((g) => ({
    ...g,
    status:
      g.status === 'revoked'
        ? ('revoked' as const)
        : nowMs >= g.expiresAtMs
        ? ('expired' as const)
        : g.status,
  }));

  const activeGrant =
    isDelegate && state.activeDelegateGrantId
      ? normalizedGrants.find((g) => g.id === state.activeDelegateGrantId) || normalizedGrants[0] || null
      : null;

  const delegationSession: ActiveDelegationSessionDTO | null =
    isDelegate && activeGrant
      ? {
          grantId: activeGrant.id,
          inviteCode: activeGrant.inviteCode,
          ownerUid: activeGrant.ownerUid,
          shopId: activeGrant.shopId,
          shopName: activeGrant.shopName,
          delegateName: activeGrant.delegateName,
          delegateEmail: activeGrant.delegateEmail || 'delegate@munimji.demo',
          expiresAtMs: activeGrant.expiresAtMs,
          status: activeGrant.status,
        }
      : null;

  const skusDto: StockSkuDTO[] = store.skus
    .map((s) => {
      let totalBaseQty = 0;
      const cells = store.locations.map((loc) => {
        const bal =
          store.balances.find((b) => b.skuId === s.id && b.locationId === loc.id)?.baseQty ?? 0;
        totalBaseQty += bal;
        return {
          locationId: loc.id,
          locationName: loc.name,
          baseQty: bal,
          status: computeStockStatus(bal, s.lowStockThreshold),
        };
      });
      return {
        id: s.id,
        canonicalName: s.canonicalName,
        aliases: s.aliases,
        baseUnit: s.baseUnit,
        unitMultipliers: s.unitMultipliers,
        lowStockThreshold: s.lowStockThreshold,
        unitPriceInr: isDelegate ? null : s.unitPriceInr,
        totalBaseQty,
        locations: cells,
      };
    })
    .sort((a, b) => a.canonicalName.localeCompare(b.canonicalName));

  const voiceLogsDto: VoiceLogRowDTO[] = store.voiceLogs
    .slice()
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .map((row) => ({
      txId: row.txId,
      transferGroupId: row.transferGroupId,
      revertedTxId: row.revertedTxId,
      skuName: row.skuName,
      locationName: row.locationName,
      deltaQty: row.deltaQty,
      spokenQty: row.spokenQty,
      unit: row.unit,
      baseUnit: row.baseUnit,
      actionType: row.actionType,
      actorRole: row.actorRole,
      syncedToSheet: row.syncedToSheet,
      createdAt: row.createdAt,
      canUndo:
        !row.reverted &&
        row.actionType !== 'undo_reversal' &&
        nowMs - row.createdAtMs <= UNDO_WINDOW_SECONDS * 1000,
    }));

  const adminMatch = state.adminShops.find((a) => a.tenantShopId === store.shopId);
  const availableShops: StoreOptionDTO[] = state.stores.map((s) => {
    const a = state.adminShops.find((x) => x.tenantShopId === s.shopId);
    return {
      shopId: s.shopId,
      name: s.name,
      city: s.city,
      planTier: a?.planTier || s.planTier,
      status: a?.status || 'active',
      isSeeded: s.isSeeded,
    };
  });

  const rawAnalytics = computeShopAnalyticsReport(
    store.locations,
    store.skus,
    store.balances,
    store.sales
  );
  const analyticsReport =
    state.activeRole === 'owner' ? rawAnalytics : redactAnalyticsForDelegate(rawAnalytics);

  const allProposals = isDelegationEnabled()
    ? (state.delegationProposals || [])
        .filter((p) => p.shopId === store.shopId)
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
    : [];

  const activePending: PendingConfirmationDTO | null = store.pendingConfirmation
    ? {
        id: store.pendingConfirmation.id,
        toolName: store.pendingConfirmation.toolName,
        summaryHinglish: store.pendingConfirmation.summaryHinglish,
        spokenReadback: store.pendingConfirmation.spokenReadback,
        payloadJson: store.pendingConfirmation.payloadJson,
        status: store.pendingConfirmation.status,
        promptedAt: store.pendingConfirmation.promptedAt,
        expiresAt: store.pendingConfirmation.expiresAt,
      }
    : null;

  return {
    shop: {
      id: store.shopId,
      name: store.name,
      city: store.city,
      ownerPhone: isDelegate ? '' : store.ownerPhone,
      sheetId: isDelegate ? null : store.sheetId,
      sheetTitle: isDelegate ? null : store.sheetTitle,
      morningBriefingTime: '08:30',
      eveningBriefingTime: '20:30',
      morningRoutineEnabled: isDelegate ? false : store.morningRoutineEnabled,
      eveningRoutineEnabled: isDelegate ? false : store.eveningRoutineEnabled,
      adminStatus: adminMatch?.status || 'active',
      preferredLanguage: store.preferredLanguage,
      wakeWord: store.wakeWord || DEFAULT_WAKE_WORD,
      stopKeywords: store.stopKeywords || [],
      voiceName: (HUMAN_VOICE_NAMES as readonly string[]).includes(String(store.voiceName))
        ? store.voiceName
        : DEFAULT_HUMAN_VOICE,
    },
    user: {
      uid: isDelegate && activeGrant?.delegateUid ? activeGrant.delegateUid : 'jury_sandbox_user',
      email:
        isDelegate && activeGrant?.delegateEmail
          ? activeGrant.delegateEmail
          : 'jury-evaluator@munimji.demo',
      name: isDelegate && activeGrant ? activeGrant.delegateName : 'Event Jury Evaluator',
      activeRole: state.activeRole,
    },
    availableShops,
    locations: store.locations,
    skus: skusDto,
    parties: isDelegate ? [] : store.parties,
    salesSummary: state.activeRole === 'owner' ? computeSalesSummaryFromStore(store, effectiveLang) : null,
    cashflowBriefing: state.activeRole === 'owner' ? computeCashflowFromStore(store) : null,
    analyticsReport,
    voiceLogs: isDelegate ? [] : voiceLogsDto,
    receiptLogs: isDelegate
      ? []
      : store.receiptLogs.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    pendingConfirmation: activePending,
    unsyncedCount: isDelegate ? 0 : voiceLogsDto.filter((l) => !l.syncedToSheet).length,
    delegationSession,
    delegationGrants: state.activeRole === 'owner' ? normalizedGrants : [],
    delegationProposals:
      state.activeRole === 'owner'
        ? allProposals
        : isDelegate && activeGrant
        ? allProposals.filter((p) => p.grantId === activeGrant.id)
        : [],
  };
}

export async function switchJuryRole(
  targetRole: UserRole,
  pin: string,
  lang: AppLang = 'hi'
): Promise<void> {
  const lc = LEDGER_COPY[normalizeAppLang(lang)];
  const clean = pin.trim();
  if (targetRole === 'owner' && clean !== '1234') {
    throw new ClientGuardrailError({
      code: ERROR_CODES.INVALID_PIN,
      message: lc.invalidOwnerPin,
      voiceHintHinglish: lc.invalidOwnerPin,
    });
  }
  if (targetRole === 'staff' && clean && clean !== '0000') {
    throw new ClientGuardrailError({
      code: ERROR_CODES.INVALID_PIN,
      message: 'Invalid Staff PIN (leave blank or enter 0000).',
      voiceHintHinglish: 'Invalid Staff PIN (leave blank or enter 0000).',
    });
  }
  const state = loadState();
  state.activeRole = targetRole;
  saveState(state);
}

export async function updateJuryPreferredLanguage(shopId: string, lang: AppLang): Promise<void> {
  const state = loadState();
  const store = state.stores.find((s) => s.shopId === shopId) || getActiveStore(state);
  store.preferredLanguage = normalizeAppLang(lang);
  saveState(state);
}

export async function updateJuryVoiceSettings(
  shopId: string,
  input: { wakeWord: string; stopKeywords: string[]; voiceName: HumanVoiceName }
): Promise<{ wakeWord: string; stopKeywords: string[]; voiceName: HumanVoiceName }> {
  const state = loadState();
  const store = state.stores.find((s) => s.shopId === shopId) || getActiveStore(state);
  const cleanWake = (input.wakeWord || DEFAULT_WAKE_WORD).trim().slice(0, 40);
  store.wakeWord = cleanWake.length >= 2 ? cleanWake : DEFAULT_WAKE_WORD;
  store.stopKeywords = Array.from(
    new Set(
      (input.stopKeywords || [])
        .map((s) => String(s || '').trim().slice(0, 40))
        .filter((s) => s.length >= 1)
    )
  ).slice(0, 10);
  store.voiceName = (HUMAN_VOICE_NAMES as readonly string[]).includes(input.voiceName)
    ? input.voiceName
    : DEFAULT_HUMAN_VOICE;
  saveState(state);
  return {
    wakeWord: store.wakeWord,
    stopKeywords: store.stopKeywords,
    voiceName: store.voiceName,
  };
}

export async function switchJuryShop(targetShopId: string): Promise<void> {
  const state = loadState();
  const exists = state.stores.some((s) => s.shopId === targetShopId);
  if (!exists) throw new Error('Shop not found in Jury sandbox.');
  state.activeShopId = targetShopId;
  state.adminShops = state.adminShops.map((a) => ({
    ...a,
    isCurrentShop: a.tenantShopId === targetShopId,
  }));
  saveState(state);
}

export async function toggleJuryRoutine(slot: 'morning' | 'evening', enabled: boolean): Promise<void> {
  const state = loadState();
  const store = getActiveStore(state);
  if (slot === 'morning') store.morningRoutineEnabled = enabled;
  else store.eveningRoutineEnabled = enabled;
  saveState(state);
}

export async function triggerJuryRoutinePreview(
  slot: 'morning' | 'evening',
  lang: AppLang = 'hi'
): Promise<string> {
  const state = loadState();
  const store = getActiveStore(state);
  enforceJuryRbac(state.activeRole, 'get_cashflow_briefing', lang);
  const lc = LEDGER_COPY[normalizeAppLang(lang)];
  const briefing = computeCashflowFromStore(store);
  const label = slot === 'evening' ? lc.routineEveningLabel : lc.routineMorningLabel;
  const top = briefing.overdueReceivables[0];
  const message = lc.routineBriefingMsg(
    label,
    briefing.totalOverdueReceivablesInr,
    top ? top.partyName : null,
    top ? top.amountDueInr : null,
    briefing.totalUpcomingPayablesInr
  );

  store.receiptLogs.unshift({
    id: crypto.randomUUID(),
    channel: 'routine_briefing',
    recipient: 'Shop Owner',
    messageText: message,
    relatedTxId: null,
    createdAt: new Date().toISOString(),
  });
  saveState(state);
  return message;
}

function findLocationInStore(store: JuryStoreState, queryStr: string, lang: AppLang): LocationDTO {
  const lc = LEDGER_COPY[normalizeAppLang(lang)];
  const matched = resolveBranchPure(store.locations, queryStr);
  if (matched) return matched as LocationDTO;
  throw new ClientGuardrailError({
    code: ERROR_CODES.UNKNOWN_ENTITY_ID,
    message: `Unknown location '${queryStr}'`,
    voiceHintHinglish: lc.locationNotFound,
  });
}

function findPartyInStore(
  store: JuryStoreState,
  partyId?: string | null,
  partyQuery?: string | null,
  lang: AppLang = 'hi'
): PartyDTO {
  const lc = LEDGER_COPY[normalizeAppLang(lang)];
  if (partyId) {
    const exact = store.parties.find((p) => p.id === partyId);
    if (!exact) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: 'Party not found.',
        voiceHintHinglish: lc.partyNotFoundById,
      });
    }
    return exact;
  }
  const q = cleanPartyQuery(partyQuery || '').toLowerCase();
  const matches = store.parties
    .map((p) => ({
      party: p,
      score: Math.max(
        diceSimilarity(q, p.name),
        q && p.name.toLowerCase().includes(q) ? 0.85 : 0
      ),
    }))
    .filter((m) => m.score >= 0.45)
    .sort((a, b) => b.score - a.score);

  if (matches.length === 0) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: `Party '${partyQuery}' not found.`,
      voiceHintHinglish: lc.partyNotFoundByName(partyQuery || ''),
    });
  }
  const top = matches[0];
  const ambiguous = matches.length > 1 && (top.score < 0.92 || top.score - matches[1].score < 0.12);
  if (ambiguous) {
    const candidates = matches.slice(0, 3).map((m) => ({
      partyId: m.party.id,
      name: m.party.name,
      currentBalanceInr: m.party.currentBalanceInr,
    }));
    const names = candidates.map((c) => c.name).join(', ');
    throw new ClientGuardrailError({
      code: ERROR_CODES.DISAMBIGUATION_REQUIRED,
      message: `Multiple parties matched '${partyQuery}': ${names}`,
      voiceHintHinglish: lc.multipleParties(names),
      details: { candidates },
    });
  }
  return top.party;
}

export async function buildJuryReadback(
  toolName: ToolName,
  rawArgs: Record<string, unknown>,
  lang: AppLang = 'hi'
): Promise<{
  normalizedArgs: Record<string, unknown>;
  summaryHinglish: string;
  spokenReadback: string;
}> {
  const state = loadState();
  const store = getActiveStore(state);
  const lc = LEDGER_COPY[normalizeAppLang(lang)];

  if (toolName === 'update_stock') {
    const sku = store.skus.find((s) => s.id === String(rawArgs.skuId));
    if (!sku) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: 'Unknown skuId',
        voiceHintHinglish: lc.itemNotFound,
      });
    }
    const loc = findLocationInStore(store, String(rawArgs.locationId || ''), lang);
    const qty = Number(rawArgs.deltaQty);
    const { unit, multiplier } = resolveUnitMultiplier(
      sku.baseUnit,
      sku.unitMultipliers,
      String(rawArgs.unit || sku.baseUnit),
      lang
    );
    const baseTotal = qty * multiplier;
    const isDeduct = rawArgs.actionType === 'deduct';
    const actionWord = isDeduct ? lc.readbackDeductWord : lc.readbackAddWord;
    const sign = isDeduct ? '-' : '+';
    const spaced = formatDigitSpacedNumber(qty);
    return {
      normalizedArgs: { ...rawArgs, locationId: loc.id, unit },
      summaryHinglish: lc.readbackUpdateSummary(
        sign,
        qty,
        unit,
        baseTotal,
        sku.baseUnit,
        sku.canonicalName,
        loc.name
      ),
      spokenReadback: lc.readbackUpdateSpoken(
        loc.name,
        spaced,
        unit,
        sku.canonicalName,
        baseTotal,
        sku.baseUnit,
        actionWord
      ),
    };
  }

  if (toolName === 'propose_sale_entry') {
    const sku = store.skus.find((s) => s.id === String(rawArgs.skuId));
    if (!sku) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: 'Unknown skuId',
        voiceHintHinglish: lc.itemNotFound,
      });
    }
    const loc = findLocationInStore(store, String(rawArgs.locationId || ''), lang);
    const qty = Number(rawArgs.qty);
    const { unit, multiplier } = resolveUnitMultiplier(
      sku.baseUnit,
      sku.unitMultipliers,
      String(rawArgs.unit || sku.baseUnit),
      lang
    );
    const baseTotal = qty * multiplier;
    const estAmt =
      typeof rawArgs.saleAmountInr === 'number' && Number.isFinite(rawArgs.saleAmountInr)
        ? Math.round(Number(rawArgs.saleAmountInr))
        : Math.round((sku.unitPriceInr || 100) * baseTotal);
    const mode = String(rawArgs.paymentMode || 'cash');
    const rm = getRuntimeMessages(lang);
    const modeLabel = lc.paymentModeLabel(mode);
    return {
      normalizedArgs: { ...rawArgs, locationId: loc.id, unit, saleAmountInr: estAmt, paymentMode: mode },
      summaryHinglish: rm.readbackSaleSummary(qty, unit, sku.canonicalName, estAmt, modeLabel, loc.name),
      spokenReadback: rm.readbackSaleSpoken(
        loc.name,
        qty,
        unit,
        sku.canonicalName,
        estAmt,
        modeLabel,
        state.activeRole === 'delegate'
      ),
    };
  }

  if (toolName === 'transfer_stock') {
    const sku = store.skus.find((s) => s.id === String(rawArgs.skuId));
    if (!sku) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: 'Invalid SKU',
        voiceHintHinglish: lc.readbackTransferInvalidSku,
      });
    }
    const src = findLocationInStore(store, String(rawArgs.sourceLocationId || ''), lang);
    const dst = findLocationInStore(store, String(rawArgs.destinationLocationId || ''), lang);
    if (src.id === dst.id) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Source and destination locations must be different.',
        voiceHintHinglish: lc.differentBranchesRequired,
      });
    }
    const qty = Number(rawArgs.qty);
    const { unit, multiplier } = resolveUnitMultiplier(
      sku.baseUnit,
      sku.unitMultipliers,
      String(rawArgs.unit || sku.baseUnit),
      lang
    );
    const baseTotal = qty * multiplier;
    const spaced = formatDigitSpacedNumber(qty);
    return {
      normalizedArgs: {
        ...rawArgs,
        sourceLocationId: src.id,
        destinationLocationId: dst.id,
        unit,
      },
      summaryHinglish: lc.readbackTransferSummary(
        qty,
        unit,
        baseTotal,
        sku.baseUnit,
        sku.canonicalName,
        src.name,
        dst.name
      ),
      spokenReadback: lc.readbackTransferSpoken(src.name, dst.name, spaced, unit, sku.canonicalName),
    };
  }

  if (toolName === 'log_udhaar_transaction') {
    const party = findPartyInStore(
      store,
      rawArgs.partyId as string | null,
      rawArgs.partyQuery as string | null,
      lang
    );
    const lines = Array.isArray(rawArgs.lines)
      ? (rawArgs.lines as Array<{ amountInr: number; paymentMode: string }>)
      : [];
    const total = lines.reduce((s, l) => s + Number(l.amountInr), 0);
    const breakdown = lines
      .map((l) => `${formatDigitSpacedNumber(Number(l.amountInr))} ${lc.paymentModeLabel(l.paymentMode)}`)
      .join(', ');
    const modesText = lines.map((l) => lc.paymentModeLabel(l.paymentMode)).join(' + ');
    return {
      normalizedArgs: { ...rawArgs, partyId: party.id },
      summaryHinglish: lc.readbackUdhaarSummary(party.name, total, modesText),
      spokenReadback: lc.readbackUdhaarSpoken(party.name, formatDigitSpacedNumber(total), breakdown),
    };
  }

  const party = findPartyInStore(
    store,
    rawArgs.partyId as string | null,
    rawArgs.partyQuery as string | null,
    lang
  );
  return {
    normalizedArgs: { ...rawArgs, partyId: party.id },
    summaryHinglish: lc.readbackReminderSummary(party.name, party.currentBalanceInr),
    spokenReadback: lc.readbackReminderSpoken(
      party.name,
      formatDigitSpacedNumber(party.currentBalanceInr)
    ),
  };
}

export async function stageJuryConfirmation(
  toolName: ToolName,
  payloadJson: Record<string, unknown>,
  summaryHinglish: string,
  spokenReadback: string,
  lang: AppLang = 'hi'
): Promise<PendingConfirmationDTO> {
  const state = loadState();
  enforceJuryRbac(state.activeRole, toolName, lang);
  const store = getActiveStore(state);
  const nowMs = Date.now();
  const expiresAtMs = nowMs + CONFIRMATION_TTL_SECONDS * 1000;
  const conf: JuryPendingConf = {
    id: crypto.randomUUID(),
    toolName,
    summaryHinglish,
    spokenReadback,
    payloadJson,
    status: 'pending',
    promptedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(expiresAtMs).toISOString(),
    expiresAtMs,
  };
  store.pendingConfirmation = conf;
  saveState(state);
  return {
    id: conf.id,
    toolName: conf.toolName,
    summaryHinglish: conf.summaryHinglish,
    spokenReadback: conf.spokenReadback,
    payloadJson: conf.payloadJson,
    status: 'pending',
    promptedAt: conf.promptedAt,
    expiresAt: conf.expiresAt,
  };
}

function incrementAdminCounters(state: JurySandboxState, shopId: string, toolCount: number, receiptDelta: number) {
  const row = state.adminShops.find((a) => a.tenantShopId === shopId);
  if (row) {
    row.toolCallsCount += toolCount;
    row.whatsappReceiptsCount += receiptDelta;
    row.voiceMinutesUsed = Number((row.voiceMinutesUsed + 0.3).toFixed(1));
    row.estimatedApiCostInr = Number((row.estimatedApiCostInr + 0.25).toFixed(2));
    row.updatedAt = new Date().toISOString();
  }
}

export async function dispatchJuryTool(
  toolName: string,
  rawArgs: Record<string, unknown>,
  lang: AppLang = 'hi'
): Promise<Record<string, unknown>> {
  const state = loadState();
  const store = getActiveStore(state);
  const lc = LEDGER_COPY[normalizeAppLang(lang)];
  enforceJuryRbac(state.activeRole, toolName, lang);

  if (toolName === 'get_sales_summary') {
    incrementAdminCounters(state, store.shopId, 1, 0);
    saveState(state);
    return computeSalesSummaryFromStore(store, lang, {
      period: typeof rawArgs.period === 'string' ? rawArgs.period : undefined,
      rangeUnit:
        rawArgs.rangeUnit === 'day' || rawArgs.rangeUnit === 'week' || rawArgs.rangeUnit === 'month'
          ? rawArgs.rangeUnit
          : undefined,
      rangeCount: typeof rawArgs.rangeCount === 'number' ? rawArgs.rangeCount : undefined,
      comparePrevious: typeof rawArgs.comparePrevious === 'boolean' ? rawArgs.comparePrevious : undefined,
    }) as unknown as Record<string, unknown>;
  }

  if (toolName === 'get_cashflow_briefing') {
    incrementAdminCounters(state, store.shopId, 1, 0);
    saveState(state);
    return computeCashflowFromStore(store) as unknown as Record<string, unknown>;
  }

  if (toolName === 'get_analytics_report') {
    const activeLang = normalizeAppLang(lang);
    const rawSection = String(rawArgs.section || 'all');
    const section: AnalyticsSection = (ANALYTICS_SECTIONS as readonly string[]).includes(rawSection)
      ? (rawSection as AnalyticsSection)
      : 'all';

    if (state.activeRole === 'delegate') {
      if (!isDelegationEnabled()) {
        throw new ClientGuardrailError({
          code: ERROR_CODES.FORBIDDEN_RBAC,
          message: 'Delegation is disabled in this environment.',
          voiceHintHinglish: lc.unsupportedAction,
        });
      }
      if (
        section !== 'top_fast_moving' &&
        section !== 'slow_dead_stock' &&
        section !== 'all'
      ) {
        throw new ClientGuardrailError({
          code: ERROR_CODES.FORBIDDEN_RBAC,
          message: 'Financial analytics are restricted to the Store Owner.',
          voiceHintHinglish: DELEGATE_DENIED_ANALYTICS_FINANCE_BY_LANG[activeLang],
        });
      }
      const rawReport = computeShopAnalyticsReport(
        store.locations,
        store.skus,
        store.balances,
        store.sales
      );
      incrementAdminCounters(state, store.shopId, 1, 0);
      saveState(state);
      const out: AnalyticsReportToolResultDTO = {
        section,
        locationFilter: null,
        isDelegateRedacted: true,
        report: redactAnalyticsForDelegate(rawReport),
        timeSaved: null,
      };
      return out as unknown as Record<string, unknown>;
    }

    const rawReport = computeShopAnalyticsReport(
      store.locations,
      store.skus,
      store.balances,
      store.sales
    );
    const locationQuery =
      typeof rawArgs.locationQuery === 'string' ? rawArgs.locationQuery.trim() : '';
    const matchedLoc = locationQuery ? resolveBranchPure(store.locations, locationQuery) : null;
    const report: AnalyticsReportDTO = matchedLoc
      ? {
          ...rawReport,
          branchInventoryValues: rawReport.branchInventoryValues.filter(
            (b) => b.locationId === matchedLoc.id
          ),
        }
      : rawReport;

    const ts = getTimeSavedSummary(buildScopeKey('jury', store.shopId));
    const timeSaved: TimeSavedSnapshotDTO = {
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

    incrementAdminCounters(state, store.shopId, 1, 0);
    saveState(state);
    const out: AnalyticsReportToolResultDTO = {
      section,
      locationFilter: matchedLoc ? matchedLoc.name : null,
      isDelegateRedacted: false,
      report,
      timeSaved,
    };
    return out as unknown as Record<string, unknown>;
  }

  if (toolName === 'resolve_sku') {
    const res = resolveSkuCandidates(
      store.skus,
      String(rawArgs.spokenQuery || ''),
      typeof rawArgs.spokenUnit === 'string' ? rawArgs.spokenUnit : null,
      typeof rawArgs.limit === 'number' ? rawArgs.limit : 5
    );
    if (state.activeRole === 'delegate') {
      const scrub = <T extends { unitPriceInr?: number | null }>(x: T): T => ({ ...x, unitPriceInr: undefined });
      return {
        ...res,
        selectedSku: res.selectedSku ? scrub(res.selectedSku) : null,
        candidates: res.candidates.map(scrub),
      } as unknown as Record<string, unknown>;
    }
    return res as unknown as Record<string, unknown>;
  }

  if (toolName === 'check_stock_all_locations') {
    const rawId = typeof rawArgs.skuId === 'string' ? rawArgs.skuId.trim() : '';
    const rawQuery = typeof rawArgs.skuQuery === 'string' ? rawArgs.skuQuery.trim() : '';
    let sku = rawId ? store.skus.find((s) => s.id === rawId) : undefined;
    if (!sku) {
      const q = rawQuery || rawId;
      if (!q) {
        throw new ClientGuardrailError({
          code: ERROR_CODES.UNKNOWN_ENTITY_ID,
          message: 'Missing skuId or skuQuery',
          voiceHintHinglish: lc.itemNotFound,
        });
      }
      const res = resolveSkuCandidates(store.skus, q, null, 5);
      const chosen =
        res.selectedSku ||
        (res.candidates.length > 0 &&
        res.candidates[0].confidence >= 0.34 &&
        (res.candidates.length === 1 ||
          res.candidates[0].confidence - res.candidates[1].confidence >= 0.25)
          ? res.candidates[0]
          : null);
      if (!chosen) {
        if (res.candidates.length > 0 && res.candidates[0].confidence >= 0.34) {
          return {
            requiresDisambiguation: true,
            query: q,
            candidates: res.candidates.slice(0, 3),
          };
        }
        const fullSearch = searchAllStoreData(
          {
            locations: store.locations,
            skus: store.skus,
            balances: store.balances,
            parties: store.parties,
            cashflowEntries: store.cashflowEntries.map((c) => ({
              id: c.id,
              partyName: c.partyName,
              kind: c.entryType,
              category: c.category,
              amountInr: c.amountInr,
              dueDate: c.dueDate,
              settled: c.status !== 'open',
            })),
            sales: store.sales.map((s, idx) => {
              const iso = new Date(s.soldAtMs).toISOString();
              const skuName = store.skus.find((k) => k.id === s.skuId)?.canonicalName;
              return {
                id: `sale_${idx}_${s.soldAtMs}`,
                amountInr: s.totalAmountInr,
                paymentMode: s.paymentMode,
                dateKey: iso.slice(0, 10),
                createdAt: iso,
                note: skuName ? `${skuName} (${s.qtyBase})` : undefined,
              };
            }),
            hideFinancials: state.activeRole !== 'owner',
          },
          q,
          lang
        );
        if (fullSearch.matched) {
          return {
            customSearchReply: fullSearch.reply,
            requiresDisambiguation: fullSearch.requiresDisambiguation,
            query: q,
          };
        }
        throw new ClientGuardrailError({
          code: ERROR_CODES.UNKNOWN_ENTITY_ID,
          message: `Unknown sku=${q}`,
          voiceHintHinglish: fullSearch.reply || lc.itemNotFound,
        });
      }
      sku = store.skus.find((s) => s.id === chosen.skuId);
    }
    if (!sku) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: `Unknown skuId=${rawArgs.skuId}`,
        voiceHintHinglish: lc.itemNotFound,
      });
    }
    let totalBaseQty = 0;
    const balances = store.locations.map((loc) => {
      const qty =
        store.balances.find((b) => b.skuId === sku!.id && b.locationId === loc.id)?.baseQty ?? 0;
      totalBaseQty += qty;
      return {
        locationId: loc.id,
        locationName: loc.name,
        baseQty: qty,
        baseUnit: sku!.baseUnit,
        lowStockThreshold: sku!.lowStockThreshold,
        status: computeStockStatus(qty, sku!.lowStockThreshold),
      };
    });
    incrementAdminCounters(state, store.shopId, 1, 0);
    saveState(state);
    return {
      skuId: sku.id,
      canonicalName: sku.canonicalName,
      totalBaseQty,
      baseUnit: sku.baseUnit,
      locations: balances,
      balances,
    };
  }

  if (toolName === 'get_inventory_overview') {
    const locationQuery =
      typeof rawArgs.locationQuery === 'string' ? rawArgs.locationQuery.trim() : '';
    const onlyLowStock = rawArgs.onlyLowStock === true;
    const limit = Math.max(1, Math.min(50, Number(rawArgs.limit ?? 20)));
    const matchedLoc = locationQuery ? resolveBranchPure(store.locations, locationQuery) : null;
    const targetLocs = matchedLoc ? [matchedLoc] : store.locations;

    let inStock = 0;
    let low = 0;
    let critical = 0;

    const rows = store.skus.map((sku) => {
      let filteredTotalQty = 0;
      let overallTotalQty = 0;
      let worstStatus: 'in_stock' | 'low' | 'critical' = 'in_stock';

      for (const loc of store.locations) {
        overallTotalQty +=
          store.balances.find((b) => b.skuId === sku.id && b.locationId === loc.id)?.baseQty ?? 0;
      }

      const locations = targetLocs.map((loc) => {
        const qty =
          store.balances.find((b) => b.skuId === sku.id && b.locationId === loc.id)?.baseQty ?? 0;
        filteredTotalQty += qty;
        const status = computeStockStatus(qty, sku.lowStockThreshold);
        if (status === 'critical') critical += 1;
        else if (status === 'low') low += 1;
        else inStock += 1;

        if (status === 'critical') worstStatus = 'critical';
        else if (status === 'low' && worstStatus === 'in_stock') worstStatus = 'low';

        return {
          locationId: loc.id,
          locationName: loc.name,
          baseQty: qty,
          status,
        };
      });

      return {
        skuId: sku.id,
        canonicalName: sku.canonicalName,
        baseUnit: sku.baseUnit,
        lowStockThreshold: sku.lowStockThreshold,
        unitPriceInr: state.activeRole === 'delegate' ? null : sku.unitPriceInr ?? null,
        totalBaseQty: filteredTotalQty,
        overallTotalBaseQty: overallTotalQty,
        overallStatus: worstStatus,
        hasLowStockAlert: locations.some((l) => l.status !== 'in_stock'),
        locations,
      };
    });

    const filteredRows = onlyLowStock
      ? rows
          .filter((r) => r.hasLowStockAlert)
          .sort(
            (a, b) =>
              a.totalBaseQty / Math.max(1, a.lowStockThreshold) -
              b.totalBaseQty / Math.max(1, b.lowStockThreshold)
          )
      : rows;

    incrementAdminCounters(state, store.shopId, 1, 0);
    saveState(state);
    return {
      totalSkusCount: store.skus.length,
      matchedCount: filteredRows.length,
      onlyLowStock,
      filteredLocation: matchedLoc
        ? { locationId: matchedLoc.id, locationName: matchedLoc.name }
        : null,
      summaryCounts: { inStock, low, critical },
      items: filteredRows.slice(0, limit),
    };
  }

  if (toolName === 'update_stock' || toolName === 'propose_sale_entry') {
    const sku = store.skus.find((s) => s.id === String(rawArgs.skuId));
    if (!sku) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: 'Unknown skuId',
        voiceHintHinglish: lc.itemNotFound,
      });
    }
    const loc = findLocationInStore(store, String(rawArgs.locationId || ''), lang);
    const qty = Number(toolName === 'propose_sale_entry' ? rawArgs.qty : rawArgs.deltaQty);
    const { unit, multiplier } = resolveUnitMultiplier(
      sku.baseUnit,
      sku.unitMultipliers,
      String(rawArgs.unit || sku.baseUnit),
      lang
    );
    const isSale = toolName === 'propose_sale_entry';
    const actType = isSale ? 'deduct' : rawArgs.actionType === 'deduct' ? 'deduct' : 'add';
    const signNum = actType === 'deduct' ? -1 : 1;
    const baseDelta = signNum * qty * multiplier;

    if (state.activeRole === 'delegate') {
      if (!isDelegationEnabled()) {
        throw new ClientGuardrailError({
          code: ERROR_CODES.FORBIDDEN_RBAC,
          message: 'Delegation is disabled.',
          voiceHintHinglish: lc.unsupportedAction,
        });
      }
      const grant =
        (state.delegationGrants || []).find((g) => g.id === state.activeDelegateGrantId) ||
        (state.delegationGrants || []).find((g) => g.shopId === store.shopId && g.status === 'active');
      if (!grant || isGrantExpired(grant)) {
        throw new ClientGuardrailError({
          code: ERROR_CODES.FORBIDDEN_RBAC,
          message: 'Delegation window expired.',
          voiceHintHinglish: lc.ownerPinRequired,
        });
      }
      const saleAmt = isSale
        ? typeof rawArgs.saleAmountInr === 'number' && Number.isFinite(rawArgs.saleAmountInr)
          ? Math.max(0, Math.round(Number(rawArgs.saleAmountInr)))
          : Math.round((sku.unitPriceInr || 100) * Math.abs(baseDelta))
        : null;
      const mode = (rawArgs.paymentMode as 'cash' | 'upi' | 'credit') || 'cash';
      const nowMs = Date.now();
      const summaryText = isSale
        ? `Sale proposal: ${qty} ${unit} ${sku.canonicalName} · ${loc.name} (${mode})`
        : `Stock proposal: ${baseDelta >= 0 ? '+' : '-'}${qty} ${unit} ${sku.canonicalName} · ${loc.name}`;
      const proposal: DelegationProposalDTO = {
        id: `jury_prop_${crypto.randomUUID().slice(0, 8)}`,
        ownerUid: grant.ownerUid,
        shopId: store.shopId,
        grantId: grant.id,
        delegateUid: grant.delegateUid || 'jury_delegate_active',
        delegateName: grant.delegateName,
        delegateEmail: grant.delegateEmail || 'delegate@munimji.demo',
        actionKind: isSale ? 'sale_entry' : 'stock_update',
        summaryText,
        skuId: sku.id,
        skuName: sku.canonicalName,
        locationId: loc.id,
        locationName: loc.name,
        spokenQty: qty,
        unit,
        baseDeltaQty: baseDelta,
        saleAmountInr: saleAmt,
        paymentMode: isSale ? mode : null,
        status: 'pending',
        createdAtMs: nowMs,
        createdAt: new Date(nowMs).toISOString(),
        reviewedAtMs: null,
        reviewedAt: null,
        reviewedByUid: null,
        appliedTxId: null,
        rejectionReason: null,
      };
      state.delegationProposals = [proposal, ...(state.delegationProposals || [])];
      incrementAdminCounters(state, store.shopId, 1, 0);
      saveState(state);
      return {
        proposalId: proposal.id,
        pendingApproval: true,
        status: 'pending',
        summaryText,
        skuName: sku.canonicalName,
        locationName: loc.name,
        spokenQty: qty,
        spokenUnit: unit,
        baseDeltaQty: baseDelta,
      };
    }

    if (!isSale && !rawArgs.forceDuplicate) {
      const cutoffMs = Date.now() - WRITE_DEDUP_WINDOW_SECONDS * 1000;
      const dup = store.voiceLogs.find(
        (v) =>
          v.skuId === sku.id &&
          v.locationId === loc.id &&
          v.actionType === actType &&
          Number(v.deltaQty) === baseDelta &&
          v.createdAtMs >= cutoffMs
      );
      if (dup) {
        const secondsAgo = Math.max(1, Math.round((Date.now() - dup.createdAtMs) / 1000));
        throw new ClientGuardrailError({
          code: ERROR_CODES.DUPLICATE_WRITE_DETECTED,
          message: `Identical write detected ${secondsAgo}s ago.`,
          voiceHintHinglish: lc.duplicateWrite(dup.spokenQty, dup.unit, secondsAgo),
          details: { previousTxId: dup.txId, secondsAgo },
        });
      }
    }

    const bal = store.balances.find((b) => b.skuId === sku.id && b.locationId === loc.id);
    const currQty = bal?.baseQty ?? 0;
    const nextQty = currQty + baseDelta;
    if (nextQty < 0) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.INSUFFICIENT_STOCK,
        message: `Insufficient stock at ${loc.name}`,
        voiceHintHinglish: lc.insufficientStock(loc.name, currQty, sku.baseUnit),
      });
    }
    if (bal) bal.baseQty = nextQty;
    else store.balances.push({ skuId: sku.id, locationId: loc.id, baseQty: nextQty });

    const txId = crypto.randomUUID();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    store.voiceLogs.unshift({
      txId,
      transferGroupId: null,
      revertedTxId: null,
      skuId: sku.id,
      skuName: sku.canonicalName,
      locationId: loc.id,
      locationName: loc.name,
      deltaQty: baseDelta,
      spokenQty: qty,
      unit,
      baseUnit: sku.baseUnit,
      actionType: actType,
      actorRole: state.activeRole,
      syncedToSheet: false,
      createdAtMs: nowMs,
      createdAt: nowIso,
      canUndo: true,
      reverted: false,
    });

    if (isSale) {
      const saleAmt =
        typeof rawArgs.saleAmountInr === 'number' && Number.isFinite(rawArgs.saleAmountInr)
          ? Math.max(0, Math.round(Number(rawArgs.saleAmountInr)))
          : Math.round((sku.unitPriceInr || 100) * Math.abs(baseDelta));
      const mode = (rawArgs.paymentMode as 'cash' | 'upi' | 'credit') || 'cash';
      store.sales.push({
        skuId: sku.id,
        qtyBase: Math.abs(baseDelta),
        totalAmountInr: saleAmt,
        paymentMode: mode,
        soldAtMs: nowMs,
      });
    }

    const signStr = baseDelta >= 0 ? '+' : '-';
    const receiptPreview = lc.stockReceiptFull(
      signStr,
      qty,
      unit,
      Math.abs(baseDelta),
      sku.baseUnit,
      sku.canonicalName,
      loc.name,
      nextQty
    );
    store.receiptLogs.unshift({
      id: crypto.randomUUID(),
      channel: 'whatsapp_preview',
      recipient: store.ownerPhone,
      messageText: receiptPreview,
      relatedTxId: txId,
      createdAt: nowIso,
    });
    incrementAdminCounters(state, store.shopId, 1, 1);
    saveState(state);
    return { txId, newQty: nextQty, receiptPreview };
  }

  if (toolName === 'transfer_stock') {
    const sku = store.skus.find((s) => s.id === String(rawArgs.skuId));
    if (!sku) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: 'Unknown skuId',
        voiceHintHinglish: lc.itemNotFound,
      });
    }
    const src = findLocationInStore(store, String(rawArgs.sourceLocationId || ''), lang);
    const dst = findLocationInStore(store, String(rawArgs.destinationLocationId || ''), lang);
    if (src.id === dst.id) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Source and destination locations must be different.',
        voiceHintHinglish: lc.differentBranchesRequired,
      });
    }
    const qty = Number(rawArgs.qty);
    const { unit, multiplier } = resolveUnitMultiplier(
      sku.baseUnit,
      sku.unitMultipliers,
      String(rawArgs.unit || sku.baseUnit),
      lang
    );
    const baseDelta = qty * multiplier;
    const srcBal = store.balances.find((b) => b.skuId === sku.id && b.locationId === src.id);
    const dstBal = store.balances.find((b) => b.skuId === sku.id && b.locationId === dst.id);
    const srcQty = srcBal?.baseQty ?? 0;
    if (srcQty < baseDelta) {
      const alternatives = store.locations
        .filter((l) => l.id !== src.id && l.id !== dst.id)
        .map((l) => {
          const avail = Number(
            store.balances.find((b) => b.skuId === sku.id && b.locationId === l.id)?.baseQty ?? 0
          );
          return {
            locationId: l.id,
            locationName: l.name,
            availableBaseQty: avail,
            canFulfillFullRequest: avail >= baseDelta,
          };
        })
        .sort((a, b) => b.availableBaseQty - a.availableBaseQty);
      const bestAlt = alternatives.find((a) => a.canFulfillFullRequest);
      const hint = bestAlt
        ? lc.transferInsufficientHint(bestAlt.locationName, bestAlt.availableBaseQty, sku.baseUnit)
        : '';
      throw new ClientGuardrailError({
        code: ERROR_CODES.INSUFFICIENT_STOCK,
        message: `Insufficient stock in ${src.name}`,
        voiceHintHinglish: lc.transferInsufficient(src.name, srcQty, sku.baseUnit, hint),
        details: { availableAtSource: srcQty, alternatives },
      });
    }
    const newSrcQty = srcQty - baseDelta;
    const newDstQty = (dstBal?.baseQty ?? 0) + baseDelta;
    if (srcBal) srcBal.baseQty = newSrcQty;
    if (dstBal) dstBal.baseQty = newDstQty;
    else store.balances.push({ skuId: sku.id, locationId: dst.id, baseQty: newDstQty });

    const transferGroupId = crypto.randomUUID();
    const txOutId = crypto.randomUUID();
    const txInId = crypto.randomUUID();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    store.voiceLogs.unshift(
      {
        txId: txInId,
        transferGroupId,
        revertedTxId: null,
        skuId: sku.id,
        skuName: sku.canonicalName,
        locationId: dst.id,
        locationName: dst.name,
        deltaQty: baseDelta,
        spokenQty: qty,
        unit,
        baseUnit: sku.baseUnit,
        actionType: 'transfer_in',
        actorRole: state.activeRole,
        syncedToSheet: false,
        createdAtMs: nowMs,
        createdAt: nowIso,
        canUndo: true,
        reverted: false,
      },
      {
        txId: txOutId,
        transferGroupId,
        revertedTxId: null,
        skuId: sku.id,
        skuName: sku.canonicalName,
        locationId: src.id,
        locationName: src.name,
        deltaQty: -baseDelta,
        spokenQty: qty,
        unit,
        baseUnit: sku.baseUnit,
        actionType: 'transfer_out',
        actorRole: state.activeRole,
        syncedToSheet: false,
        createdAtMs: nowMs,
        createdAt: nowIso,
        canUndo: true,
        reverted: false,
      }
    );

    const receiptPreview = lc.transferReceipt(
      qty,
      unit,
      sku.canonicalName,
      src.name,
      newSrcQty,
      dst.name,
      newDstQty
    );
    store.receiptLogs.unshift({
      id: crypto.randomUUID(),
      channel: 'whatsapp_preview',
      recipient: store.ownerPhone,
      messageText: receiptPreview,
      relatedTxId: txOutId,
      createdAt: nowIso,
    });
    incrementAdminCounters(state, store.shopId, 1, 1);
    saveState(state);
    return { txOutId, txInId, receiptPreview };
  }

  if (toolName === 'log_udhaar_transaction') {
    const party = findPartyInStore(
      store,
      rawArgs.partyId as string | null,
      rawArgs.partyQuery as string | null,
      lang
    );
    const lines = Array.isArray(rawArgs.lines)
      ? (rawArgs.lines as Array<{ amountInr: number; paymentMode: string }>)
      : [];
    const total = lines.reduce((s, l) => s + Number(l.amountInr), 0);
    const delta = rawArgs.entryType === 'new_credit_given' ? total : -total;
    party.currentBalanceInr = Math.max(0, party.currentBalanceInr + delta);
    if (party.currentBalanceInr === 0) {
      store.cashflowEntries.forEach((e) => {
        if (e.partyId === party.id && e.entryType === 'receivable') e.status = 'settled';
      });
    }
    const breakdown = lines
      .map((l) => `₹${Number(l.amountInr).toLocaleString('en-IN')} (${lc.paymentModeLabel(l.paymentMode)})`)
      .join(' + ');
    const receiptPreview = lc.udhaarReceipt(party.name, breakdown, party.currentBalanceInr);
    store.receiptLogs.unshift({
      id: crypto.randomUUID(),
      channel: 'whatsapp_preview',
      recipient: party.phone || party.name,
      messageText: receiptPreview,
      relatedTxId: null,
      createdAt: new Date().toISOString(),
    });
    incrementAdminCounters(state, store.shopId, 1, 1);
    saveState(state);
    return { partyId: party.id, newBalance: party.currentBalanceInr, receiptPreview };
  }

  if (toolName === 'schedule_reminder') {
    const party = findPartyInStore(
      store,
      rawArgs.partyId as string | null,
      rawArgs.partyQuery as string | null,
      lang
    );
    const messageText =
      typeof rawArgs.customMessage === 'string' && rawArgs.customMessage.trim()
        ? rawArgs.customMessage.trim()
        : lc.whatsappReminder(party.name, party.currentBalanceInr, store.name);
    store.receiptLogs.unshift({
      id: crypto.randomUUID(),
      channel: 'whatsapp_preview',
      recipient: party.phone || party.name,
      messageText,
      relatedTxId: null,
      createdAt: new Date().toISOString(),
    });
    incrementAdminCounters(state, store.shopId, 1, 1);
    saveState(state);
    return { partyId: party.id, messageText };
  }

  if (toolName === 'undo_last_action') {
    const targetTxId = typeof rawArgs.targetTxId === 'string' ? rawArgs.targetTxId : null;
    const candidate = targetTxId
      ? store.voiceLogs.find(
          (v) => (v.txId === targetTxId || v.transferGroupId === targetTxId) && v.actionType !== 'undo_reversal'
        )
      : store.voiceLogs.find(
          (v) =>
            !v.reverted &&
            v.actionType !== 'undo_reversal' &&
            (state.activeRole === 'owner' || v.actorRole === 'staff')
        );
    if (!candidate || candidate.reverted) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.NOTHING_TO_UNDO,
        message: 'Nothing recent to undo.',
        voiceHintHinglish: lc.nothingToUndo,
      });
    }
    if (Date.now() - candidate.createdAtMs > UNDO_WINDOW_SECONDS * 1000) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.UNDO_WINDOW_EXPIRED,
        message: 'Undo 5-minute window expired.',
        voiceHintHinglish: lc.undoExpired,
      });
    }
    const groupRows = candidate.transferGroupId
      ? store.voiceLogs.filter((v) => v.transferGroupId === candidate.transferGroupId && !v.reverted)
      : [candidate];

    const compensatingTxIds: string[] = [];
    for (const row of groupRows) {
      row.reverted = true;
      row.canUndo = false;
      const bal = store.balances.find((b) => b.skuId === row.skuId && b.locationId === row.locationId);
      if (bal) bal.baseQty = Math.max(0, bal.baseQty - row.deltaQty);
      const compId = crypto.randomUUID();
      compensatingTxIds.push(compId);
      store.voiceLogs.unshift({
        txId: compId,
        transferGroupId: row.transferGroupId,
        revertedTxId: row.txId,
        skuId: row.skuId,
        skuName: row.skuName,
        locationId: row.locationId,
        locationName: row.locationName,
        deltaQty: -row.deltaQty,
        spokenQty: row.spokenQty,
        unit: row.unit,
        baseUnit: row.baseUnit,
        actionType: 'undo_reversal',
        actorRole: state.activeRole,
        syncedToSheet: false,
        createdAtMs: Date.now(),
        createdAt: new Date().toISOString(),
        canUndo: false,
        reverted: false,
      });
    }
    const summary = lc.undoSummary(
      candidate.spokenQty,
      candidate.unit,
      candidate.skuName,
      candidate.locationName
    );
    const receiptPreview = lc.undoReceipt(summary);
    store.receiptLogs.unshift({
      id: crypto.randomUUID(),
      channel: 'whatsapp_preview',
      recipient: store.ownerPhone,
      messageText: receiptPreview,
      relatedTxId: candidate.txId,
      createdAt: new Date().toISOString(),
    });
    incrementAdminCounters(state, store.shopId, 1, 1);
    saveState(state);
    return { revertedTxId: candidate.txId, compensatingTxIds, receiptPreview };
  }

  throw new ClientGuardrailError({
    code: ERROR_CODES.VALIDATION_ERROR,
    message: `Unsupported tool ${toolName}`,
    voiceHintHinglish: lc.unsupportedAction,
  });
}

export async function confirmJuryAction(
  confirmationId: string,
  forceDuplicate = false,
  lang: AppLang = 'hi'
): Promise<{ toolName: string; result: Record<string, unknown> }> {
  const state = loadState();
  const store = getActiveStore(state);
  const lc = LEDGER_COPY[normalizeAppLang(lang)];
  const conf = store.pendingConfirmation;
  if (!conf || conf.id !== confirmationId || conf.status !== 'pending') {
    throw new ClientGuardrailError({
      code: ERROR_CODES.CONFIRMATION_EXPIRED,
      message: 'Pending confirmation not found.',
      voiceHintHinglish: lc.confirmationInactive,
    });
  }
  if (Date.now() > conf.expiresAtMs) {
    store.pendingConfirmation = null;
    saveState(state);
    throw new ClientGuardrailError({
      code: ERROR_CODES.CONFIRMATION_EXPIRED,
      message: 'Confirmation window (25s) expired.',
      voiceHintHinglish: lc.confirmation25sExpired,
    });
  }
  const result = await dispatchJuryTool(
    conf.toolName,
    { ...conf.payloadJson, forceDuplicate },
    lang
  );
  const nextState = loadState();
  const nextStore = getActiveStore(nextState);
  nextStore.pendingConfirmation = null;
  saveState(nextState);
  return { toolName: conf.toolName, result };
}

export async function cancelJuryAction(confirmationId: string): Promise<void> {
  const state = loadState();
  const store = getActiveStore(state);
  if (store.pendingConfirmation?.id === confirmationId) {
    store.pendingConfirmation = null;
    saveState(state);
  }
}

export async function executeJuryGeminiToolCall(
  name: string,
  args: Record<string, unknown>,
  lang: AppLang = 'hi',
  onUiEvent?: (ev: { type: string; payload: unknown }) => void
): Promise<Record<string, unknown>> {
  const lc = LEDGER_COPY[normalizeAppLang(lang)];
  try {
    if (name === 'confirm_pending_action') {
      const confId = String(args.confirmationId || '');
      const out = await confirmJuryAction(confId, Boolean(args.forceDuplicate), lang);
      onUiEvent?.({ type: 'state:updated', payload: out });
      return { ok: true, ...out };
    }
    if (name === 'cancel_pending_action') {
      const confId = String(args.confirmationId || '');
      await cancelJuryAction(confId);
      onUiEvent?.({ type: 'confirmation:cancelled', payload: { confirmationId: confId } });
      return { ok: true, cancelled: true };
    }

    const spec = TOOL_REGISTRY[name as ToolName];
    if (!spec) {
      return {
        ok: false,
        error: { code: ERROR_CODES.VALIDATION_ERROR, voiceHintHinglish: lc.invalidTool },
      };
    }

    if (spec.requiresConfirmation && args.confirmedByUser !== true) {
      const state = loadState();
      enforceJuryRbac(state.activeRole, name, lang);
      const { normalizedArgs, summaryHinglish, spokenReadback } = await buildJuryReadback(
        name as ToolName,
        args,
        lang
      );
      const staged = await stageJuryConfirmation(
        name as ToolName,
        normalizedArgs,
        summaryHinglish,
        spokenReadback,
        lang
      );
      onUiEvent?.({ type: 'confirmation:pending', payload: staged });
      return {
        ok: true,
        status: 'PENDING_CONFIRMATION',
        confirmationId: staged.id,
        expiresInSeconds: CONFIRMATION_TTL_SECONDS,
        spokenReadback: staged.spokenReadback,
      };
    }

    const result = await dispatchJuryTool(name, args, lang);
    if (spec.executionMode === 'BLOCKING') {
      onUiEvent?.({ type: 'state:updated', payload: { toolName: name, result } });
    }
    return { ok: true, result };
  } catch (err) {
    if (err instanceof ClientGuardrailError) {
      return { ok: false, error: err.toolError };
    }
    return {
      ok: false,
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: err instanceof Error ? err.message : 'Tool execution error',
        voiceHintHinglish: lc.genericToolError,
      },
    };
  }
}

export async function importJuryExcelData(
  payload: ExcelImportInput,
  lang: AppLang = 'hi'
): Promise<ExcelImportResult> {
  const state = loadState();
  const store = getActiveStore(state);
  const lc = LEDGER_COPY[normalizeAppLang(lang)];
  let skusUpserted = 0;
  let balancesUpdated = 0;
  let salesImported = 0;
  let partiesUpserted = 0;

  const ensureSku = (
    name: string,
    opts?: {
      aliases?: string[];
      baseUnit?: string;
      unitMultipliers?: Record<string, number>;
      lowStockThreshold?: number;
      unitPriceInr?: number;
    }
  ) => {
    const clean = name.trim();
    let existing = store.skus.find((s) => s.canonicalName.toLowerCase() === clean.toLowerCase());
    if (!existing) {
      const newSkuId = `jury_sku_${crypto.randomUUID().slice(0, 8)}`;
      existing = {
        id: newSkuId,
        canonicalName: clean,
        aliases: opts?.aliases?.length ? opts.aliases : [clean.toLowerCase()],
        baseUnit: opts?.baseUnit || 'pack',
        unitMultipliers: opts?.unitMultipliers || { carton: 12, box: 12 },
        lowStockThreshold: opts?.lowStockThreshold ?? 10,
        unitPriceInr: opts?.unitPriceInr && opts.unitPriceInr > 0 ? opts.unitPriceInr : 100,
      };
      store.skus.push(existing);
      store.locations.forEach((l) => {
        store.balances.push({ skuId: newSkuId, locationId: l.id, baseQty: 0 });
      });
      skusUpserted += 1;
    } else {
      if (opts?.unitPriceInr && opts.unitPriceInr > 0) existing.unitPriceInr = opts.unitPriceInr;
      if (typeof opts?.lowStockThreshold === 'number') {
        existing.lowStockThreshold = opts.lowStockThreshold;
      }
      skusUpserted += 1;
    }
    return existing;
  };

  for (const s of payload.skus) {
    if (!s.canonicalName.trim()) continue;
    ensureSku(s.canonicalName, s);
  }

  for (const row of payload.inventoryRows) {
    const cleanName = row.skuName.trim();
    if (!cleanName) continue;
    const sku = ensureSku(cleanName, {
      aliases: row.aliases,
      baseUnit: row.baseUnit,
      lowStockThreshold: row.lowStockThreshold,
      unitPriceInr: row.unitPriceInr,
    });
    const loc =
      store.locations.find(
        (l) => l.name.toLowerCase() === (row.locationName || 'Main Store').trim().toLowerCase()
      ) || store.locations[0];
    const bal = store.balances.find((b) => b.skuId === sku.id && b.locationId === loc.id);
    if (bal) bal.baseQty = Math.max(0, Math.round(row.qty));
    else store.balances.push({ skuId: sku.id, locationId: loc.id, baseQty: Math.max(0, Math.round(row.qty)) });
    balancesUpdated += 1;
  }

  for (const sale of payload.salesRows) {
    const cleanName = sale.skuName.trim();
    if (!cleanName) continue;
    const sku = ensureSku(cleanName);
    store.sales.push({
      skuId: sku.id,
      qtyBase: sale.qtyBase,
      totalAmountInr: sale.totalAmountInr,
      paymentMode: sale.paymentMode,
      soldAtMs: sale.soldAtMs || Date.now(),
    });
    salesImported += 1;
  }

  for (const udhaar of payload.udhaarRows) {
    const cleanParty = udhaar.partyName.trim();
    if (!cleanParty) continue;
    let party = store.parties.find((p) => p.name.toLowerCase() === cleanParty.toLowerCase());
    if (!party) {
      party = {
        id: `jury_p_${crypto.randomUUID().slice(0, 8)}`,
        name: cleanParty,
        partyType: udhaar.partyType,
        phone: udhaar.phone || null,
        currentBalanceInr: udhaar.balanceInr,
        earliestDueDate: udhaar.dueDate || new Date().toISOString().slice(0, 10),
        isOverdue: false,
      };
      store.parties.push(party);
    } else {
      party.currentBalanceInr = udhaar.balanceInr;
    }
    store.cashflowEntries.push({
      id: `jury_cf_${crypto.randomUUID().slice(0, 8)}`,
      partyId: party.id,
      partyName: party.name,
      entryType: udhaar.entryType,
      category: udhaar.entryType === 'payable' ? 'supplier_bill' : 'udhaar',
      amountInr: udhaar.balanceInr,
      dueDate: udhaar.dueDate || new Date().toISOString().slice(0, 10),
      status: 'open',
    });
    partiesUpserted += 1;
  }

  const summaryText = lc.excelSummary(
    payload.fileName,
    skusUpserted,
    balancesUpdated,
    salesImported,
    partiesUpserted
  );
  store.receiptLogs.unshift({
    id: crypto.randomUUID(),
    channel: 'excel_import',
    recipient: store.ownerPhone,
    messageText: summaryText,
    relatedTxId: null,
    createdAt: new Date().toISOString(),
  });
  incrementAdminCounters(state, store.shopId, 1, 1);
  saveState(state);
  return {
    skusUpserted,
    balancesUpdated,
    salesImported,
    partiesUpserted,
    summaryText,
  };
}

export async function verifyJuryAdminPin(_pin: string): Promise<void> {
  throw new Error('Admin Panel access is restricted in Jury Mode. Owner & Staff roles only.');
}

export async function loadJuryAdminState(): Promise<{
  shops: AdminShopDTO[];
  ivrLogs: IvrLogDTO[];
  invites: ShopInviteDTO[];
}> {
  const state = loadState();
  return {
    shops: [...state.adminShops].sort(
      (a, b) => Number(b.isCurrentShop) - Number(a.isCurrentShop) || b.voiceMinutesUsed - a.voiceMinutesUsed
    ),
    ivrLogs: [...state.ivrLogs].sort((a, b) => b.createdAtMs - a.createdAtMs),
    invites: [...state.invites].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    ),
  };
}

export async function updateJuryAdminPlan(tenantId: string, planTier: AdminPlanTier): Promise<void> {
  const state = loadState();
  const cfg = ADMIN_PLAN_CONFIG[planTier];
  const row = state.adminShops.find((s) => s.tenantShopId === tenantId);
  if (row) {
    row.planTier = planTier;
    row.planPriceInr = cfg.priceInr;
    row.voiceMinutesLimit = cfg.voiceMinutesLimit;
    row.updatedAt = new Date().toISOString();
  }
  const store = state.stores.find((s) => s.shopId === tenantId);
  if (store) store.planTier = planTier;
  saveState(state);
}

export async function toggleJuryAdminStatus(
  tenantId: string,
  nextStatus: AdminShopStatus
): Promise<void> {
  const state = loadState();
  const row = state.adminShops.find((s) => s.tenantShopId === tenantId);
  if (row) {
    row.status = nextStatus;
    row.updatedAt = new Date().toISOString();
  }
  saveState(state);
}

export async function createJuryShopInvite(input: {
  shopName: string;
  ownerContact: string;
  planTier: AdminPlanTier;
}): Promise<ShopInviteDTO> {
  const state = loadState();
  const cleanShop = input.shopName.trim().slice(0, 120);
  const cleanContact = input.ownerContact.trim().slice(0, 160);
  if (!cleanShop || cleanContact.length < 3) {
    throw new Error('Shop Name and Owner Phone/Email are required.');
  }
  const cfg = ADMIN_PLAN_CONFIG[input.planTier];
  const invite: ShopInviteDTO = {
    id: crypto.randomUUID(),
    inviteCode: `VM-${1000 + Math.floor(Math.random() * 9000)}`,
    shopName: cleanShop,
    ownerContact: cleanContact,
    planTier: input.planTier,
    planPriceInr: cfg.priceInr,
    voiceMinutesLimit: cfg.voiceMinutesLimit,
    status: 'pending',
    activatedShopId: null,
    expiresAtMs: Date.now() + 48 * 3600 * 1000,
    createdAt: new Date().toISOString(),
  };
  state.invites.unshift(invite);
  saveState(state);
  return invite;
}

export async function activateJuryInvite(
  input: { inviteCode: string; ownerContact: string },
  lang: AppLang = 'hi'
): Promise<{ shopId: string; shopName: string }> {
  const state = loadState();
  const lc = LEDGER_COPY[normalizeAppLang(lang)];
  const code = input.inviteCode.trim().toUpperCase();
  const contact = input.ownerContact.trim().toLowerCase();
  if (!code || !contact) throw new Error(lc.inviteFieldsRequired);

  const match = state.invites.find((i) => i.inviteCode.toUpperCase() === code);
  if (!match) throw new Error(lc.inviteInvalidOrMissing);
  if (match.status === 'used') throw new Error(lc.inviteAlreadyUsed);
  if (match.status === 'expired' || Date.now() > match.expiresAtMs) throw new Error(lc.inviteExpired);

  const expDigits = match.ownerContact.replace(/\D/g, '').slice(-10);
  const entDigits = contact.replace(/\D/g, '').slice(-10);
  const matchesContact =
    match.ownerContact.trim().toLowerCase() === contact ||
    (expDigits.length >= 10 && expDigits === entDigits);
  if (!matchesContact) throw new Error(lc.inviteWrongContact(match.ownerContact));

  const newShopId = `shop_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  const locs: LocationDTO[] = [
    { id: `${newShopId}_loc_main`, name: 'Main Store', isDefault: true },
    { id: `${newShopId}_loc_godown`, name: 'Godown', isDefault: false },
    { id: `${newShopId}_loc_branch2`, name: 'Branch 2', isDefault: false },
  ];

  const newStore: JuryStoreState = {
    shopId: newShopId,
    name: match.shopName,
    city: 'India',
    ownerPhone: match.ownerContact,
    planTier: match.planTier,
    preferredLanguage: lang,
    morningRoutineEnabled: true,
    eveningRoutineEnabled: true,
    sheetId: null,
    sheetTitle: null,
    locations: locs,
    skus: [],
    balances: [],
    parties: [],
    cashflowEntries: [],
    sales: [],
    voiceLogs: [],
    receiptLogs: [
      {
        id: `${newShopId}_welcome`,
        channel: 'whatsapp_preview',
        recipient: match.ownerContact,
        messageText: lc.welcomeInviteReceipt(
          match.shopName,
          ADMIN_PLAN_CONFIG[match.planTier].label,
          match.inviteCode
        ),
        relatedTxId: null,
        createdAt: new Date().toISOString(),
      },
    ],
    pendingConfirmation: null,
    isSeeded: false,
  };

  state.stores.push(newStore);
  state.activeShopId = newShopId;
  match.status = 'used';
  match.activatedShopId = newShopId;
  state.adminShops = state.adminShops.map((a) => ({ ...a, isCurrentShop: false }));
  state.adminShops.unshift({
    id: newShopId,
    tenantShopId: newShopId,
    shopName: match.shopName,
    city: 'India',
    isCurrentShop: true,
    planTier: match.planTier,
    planPriceInr: match.planPriceInr,
    status: 'active',
    voiceMinutesUsed: 0,
    voiceMinutesLimit: match.voiceMinutesLimit,
    toolCallsCount: 0,
    whatsappReceiptsCount: 1,
    estimatedApiCostInr: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  saveState(state);
  return { shopId: newShopId, shopName: match.shopName };
}

export async function runJurySamplePreset(
  presetId: JuryPresetId,
  lang: AppLang
): Promise<{
  userPrompt: string;
  assistantReply: string;
  analyticsKind: 'sales' | 'cashflow' | 'stock' | 'analytics' | null;
  stagedConfirmation: PendingConfirmationDTO | null;
  whatsappPreviewText?: string;
}> {
  const state = loadState();
  const store = getActiveStore(state);
  const lc = LEDGER_COPY[normalizeAppLang(lang)];
  const preset = JURY_SAMPLE_PRESETS.find((p) => p.id === presetId) || JURY_SAMPLE_PRESETS[0];
  const userPrompt = preset.promptByLang[lang];

  const logIvr = (
    toolsTriggered: string[],
    guardrailStatus: IvrGuardrailStatus,
    assistantText: string,
    durationSeconds: number
  ) => {
    const s = loadState();
    const st = getActiveStore(s);
    s.ivrLogs.unshift({
      id: `jury_ivr_${crypto.randomUUID().slice(0, 8)}`,
      tenantShopId: st.shopId,
      shopName: st.name,
      actorRole: s.activeRole,
      language: lang === 'en' ? 'English' : lang === 'mr' ? 'Marathi' : lang === 'gu' ? 'Gujarati' : lang === 'te' ? 'Telugu' : lang === 'kn' ? 'Kannada' : lang === 'bn' ? 'Bengali' : lang === 'ta' ? 'Tamil' : 'Hindi',
      durationSeconds,
      toolsTriggered,
      guardrailStatus,
      transcriptLines: [`User: ${userPrompt}`, `Munim Ji: ${assistantText}`],
      audioDataUrl: null,
      hasSampleAudio: true,
      createdAtMs: Date.now(),
      createdAt: new Date().toISOString(),
    });
    saveState(s);
  };

  if (presetId === 'sales') {
    const summary = (await dispatchJuryTool('get_sales_summary', { period: 'this_week' }, lang)) as unknown as SalesSummaryDTO;
    const replyByLang: Record<AppLang, string> = {
      hi: `इस हफ्ते की कुल बिक्री ₹${summary.totalSalesInr.toLocaleString('en-IN')} रही (UPI: ₹${summary.paymentSplit.upiInr.toLocaleString('en-IN')}, नकद: ₹${summary.paymentSplit.cashInr.toLocaleString('en-IN')}, उधार: ₹${summary.paymentSplit.creditInr.toLocaleString('en-IN')})।`,
      mr: `या आठवड्याची एकूण विक्री ₹${summary.totalSalesInr.toLocaleString('en-IN')} झाली (UPI: ₹${summary.paymentSplit.upiInr.toLocaleString('en-IN')}, रोख: ₹${summary.paymentSplit.cashInr.toLocaleString('en-IN')})।`,
      gu: `આ અઠવાડિયાનું કુલ વેચાણ ₹${summary.totalSalesInr.toLocaleString('en-IN')} થયું (UPI: ₹${summary.paymentSplit.upiInr.toLocaleString('en-IN')}, રોકડ: ₹${summary.paymentSplit.cashInr.toLocaleString('en-IN')}).`,
      te: `ఈ వారం మొత్తం అమ్మకాలు ₹${summary.totalSalesInr.toLocaleString('en-IN')} (UPI: ₹${summary.paymentSplit.upiInr.toLocaleString('en-IN')}, నగదు: ₹${summary.paymentSplit.cashInr.toLocaleString('en-IN')}).`,
      kn: `ಈ ವಾರದ ಒಟ್ಟು ಮಾರಾಟ ₹${summary.totalSalesInr.toLocaleString('en-IN')} (UPI: ₹${summary.paymentSplit.upiInr.toLocaleString('en-IN')}, ನಗದು: ₹${summary.paymentSplit.cashInr.toLocaleString('en-IN')}).`,
      bn: `এই সপ্তাহের মোট বিক্রি ₹${summary.totalSalesInr.toLocaleString('en-IN')} (UPI: ₹${summary.paymentSplit.upiInr.toLocaleString('en-IN')}, নগদ: ₹${summary.paymentSplit.cashInr.toLocaleString('en-IN')}).`,
      ta: `இந்த வார மொத்த விற்பனை ₹${summary.totalSalesInr.toLocaleString('en-IN')} (UPI: ₹${summary.paymentSplit.upiInr.toLocaleString('en-IN')}, ரொக்கம்: ₹${summary.paymentSplit.cashInr.toLocaleString('en-IN')}).`,
      en: `Total sales this week: ₹${summary.totalSalesInr.toLocaleString('en-IN')} (UPI: ₹${summary.paymentSplit.upiInr.toLocaleString('en-IN')}, Cash: ₹${summary.paymentSplit.cashInr.toLocaleString('en-IN')}, Credit: ₹${summary.paymentSplit.creditInr.toLocaleString('en-IN')}).`,
    };
    const reply = replyByLang[lang];
    logIvr(['get_sales_summary'], 'normal', reply, 28);
    return { userPrompt, assistantReply: reply, analyticsKind: 'sales', stagedConfirmation: null };
  }

  if (presetId === 'cashflow') {
    const cf = (await dispatchJuryTool('get_cashflow_briefing', {}, lang)) as unknown as CashflowBriefingDTO;
    const top = cf.overdueReceivables[0];
    const reply = lc.routineBriefingMsg(
      lc.routineMorningLabel,
      cf.totalOverdueReceivablesInr,
      top ? top.partyName : null,
      top ? top.amountDueInr : null,
      cf.totalUpcomingPayablesInr
    );
    logIvr(['get_cashflow_briefing'], 'normal', reply, 32);
    return { userPrompt, assistantReply: reply, analyticsKind: 'cashflow', stagedConfirmation: null };
  }

  if (presetId === 'stock_check') {
    const sku = store.skus[0];
    const res = (await dispatchJuryTool('check_stock_all_locations', { skuId: sku.id }, lang)) as {
      canonicalName: string;
      balances: Array<{ locationName: string; baseQty: number; baseUnit: string }>;
    };
    const summaryStr = res.balances
      .map((b) => `${b.locationName}: ${b.baseQty} ${b.baseUnit}`)
      .join(' · ');
    const reply = `${res.canonicalName} — ${summaryStr}`;
    logIvr(['resolve_sku', 'check_stock_all_locations'], 'normal', reply, 24);
    return { userPrompt, assistantReply: reply, analyticsKind: 'stock', stagedConfirmation: null };
  }

  if (presetId === 'restock_confirm') {
    const sku = store.skus[0];
    const godown = store.locations[1] || store.locations[0];
    const { normalizedArgs, summaryHinglish, spokenReadback } = await buildJuryReadback(
      'update_stock',
      {
        skuId: sku.id,
        locationId: godown.id,
        deltaQty: 10,
        unit: Object.keys(sku.unitMultipliers)[0] || sku.baseUnit,
        actionType: 'add',
      },
      lang
    );
    const staged = await stageJuryConfirmation(
      'update_stock',
      normalizedArgs,
      summaryHinglish,
      spokenReadback,
      lang
    );
    logIvr(['resolve_sku', 'update_stock'], 'normal', spokenReadback, 36);
    return {
      userPrompt,
      assistantReply: spokenReadback,
      analyticsKind: null,
      stagedConfirmation: staged,
    };
  }

  if (presetId === 'transfer_branch') {
    const sku = store.skus[0];
    const mainLoc = store.locations[0];
    const godownLoc = store.locations[1] || store.locations[0];
    enforceJuryRbac(state.activeRole, 'transfer_stock', lang);
    const { normalizedArgs, summaryHinglish, spokenReadback } = await buildJuryReadback(
      'transfer_stock',
      {
        skuId: sku.id,
        sourceLocationId: godownLoc.id,
        destinationLocationId: mainLoc.id,
        qty: 20,
        unit: sku.baseUnit,
      },
      lang
    );
    const staged = await stageJuryConfirmation(
      'transfer_stock',
      normalizedArgs,
      summaryHinglish,
      spokenReadback,
      lang
    );
    logIvr(['resolve_sku', 'transfer_stock'], 'normal', spokenReadback, 41);
    return {
      userPrompt,
      assistantReply: spokenReadback,
      analyticsKind: null,
      stagedConfirmation: staged,
    };
  }

  const refusalByLang: Record<AppLang, string> = {
    hi: 'माफ़ कीजिए, मैं सिर्फ़ आपकी दुकान की बिक्री, स्टॉक, रीस्टॉकिंग और कैश फ्लो में मदद कर सकता हूँ। क्या आपको कोई स्टॉक या हिसाब चेक करना है?',
    mr: 'माफ करा, मी फक्त तुमच्या दुकानाची विक्री, स्टॉक आणि हिशोब यात मदत करू शकतो.',
    gu: 'માફ કરશો, હું ફક્ત તમારી દુકાનના વેચાણ, સ્ટોક અને હિસાબમાં જ મદદ કરી શકું છું.',
    te: 'క్షమించండి, నేను కేవలం మీ దుకాణం సేల్స్, స్టాక్ మరియు ఉధార్ ఖాతాలో మాత్రమే సహాయం చేయగలను.',
    kn: 'ಕ್ಷಮಿಸಿ, ನಾನು ಕೇವಲ ನಿಮ್ಮ ಅಂಗಡಿಯ ಮಾರಾಟ, ಸ್ಟಾಕ್ ಮತ್ತು ಲೆಕ್ಕದಲ್ಲಿ ಮಾತ್ರ ಸಹಾಯ ಮಾಡಬಲ್ಲೆ.',
    bn: 'মাফ করবেন, আমি শুধু আপনার দোকানের বিক্রি, স্টক এবং হিসাব সংক্রান্ত কাজে সাহায্য করতে পারি।',
    ta: 'மன்னிக்கவும், நான் உங்கள் கடையின் விற்பனை, ஸ்டாக் மற்றும் கணக்கு விவரங்களில் மட்டுமே உதவ முடியும்.',
    en: 'Sorry, I can only help with your store sales, stock, restocking, and cash flow. Would you like to check an item stock or ledger balance?',
  };
  const refusal = refusalByLang[lang];
  logIvr([], 'out_of_scope_refused', refusal, 18);
  return {
    userPrompt,
    assistantReply: refusal,
    analyticsKind: null,
    stagedConfirmation: null,
  };
}

export async function runJuryFreeTextCommand(
  rawText: string,
  lang: AppLang
): Promise<{
  assistantReply: string;
  analyticsKind: 'sales' | 'cashflow' | 'stock' | 'analytics' | null;
  analyticsSnapshot?: AnalyticsReportDTO;
  timeSavedSnapshot?: TimeSavedSnapshotDTO | null;
  stagedConfirmation: PendingConfirmationDTO | null;
  blockedByAbuse?: boolean;
  switchedToLang?: AppLang;
  periodBuckets?: SalesPeriodBucketDTO[];
  collapsedSummaryText?: string;
}> {
  const state = loadState();
  const store = getActiveStore(state);
  const lc = LEDGER_COPY[normalizeAppLang(lang)];
  const abuseCheck = detectAbusiveLanguage(rawText, lang);
  if (abuseCheck.blocked) {
    recordJuryAbuseAudit({
      tenantShopId: store.shopId,
      shopName: store.name,
      actorRole: state.activeRole,
      language: lang,
      source: 'text',
      matchedCategory: abuseCheck.matchedCategory || 'abusive_language',
      maskedSnippet: abuseCheck.maskedSnippet || '***',
    });
    return {
      assistantReply: abuseCheck.warningMessage,
      analyticsKind: null,
      stagedConfirmation: null,
      blockedByAbuse: true,
    };
  }
  const langSwitch = detectExplicitLanguageSwitchCommand(rawText);
  if (langSwitch) {
    await updateJuryPreferredLanguage(store.shopId, langSwitch.targetLang);
    return {
      assistantReply: langSwitch.confirmation,
      analyticsKind: null,
      stagedConfirmation: null,
      switchedToLang: langSwitch.targetLang,
    };
  }
  const lower = rawText.toLowerCase().trim();

  const outOfScopeKeywords = [
    'cricket',
    'match',
    'score',
    'weather',
    'rain',
    'movie',
    'song',
    'joke',
    'news',
    'politics',
    'election',
    'क्रिकेट',
    'मौसम',
    'గానా',
  ];
  if (outOfScopeKeywords.some((kw) => lower.includes(kw))) {
    const res = await runJurySamplePreset('guardrail_refusal', lang);
    return {
      assistantReply: res.assistantReply,
      analyticsKind: null,
      stagedConfirmation: null,
    };
  }

  // Tier 0 deterministic parser + parallel read lookups (<5ms)
  const tier0 = parseCounterIntentTier0(rawText, state.activeRole, lang);
  if (tier0.matched) {
    if (tier0.rbacDenied) {
      return {
        assistantReply: tier0.rbacMessage || lc.ownerPinRequired,
        analyticsKind: null,
        stagedConfirmation: null,
      };
    }
    if (tier0.plan) {
      const stepResults = await Promise.all(
        tier0.plan.steps.map(async (s) => ({
          name: s.name,
          args: s.args,
          out: await executeJuryGeminiToolCall(s.name, s.args, lang),
        }))
      );
      const formatted = formatFastQueryResponse(
        stepResults,
        lang,
        tier0.plan.rangeUnit || 'weekly'
      );
      return {
        assistantReply: formatted.reply || lc.genericToolError,
        analyticsKind: formatted.analyticsKind,
        analyticsSnapshot: formatted.analyticsSnapshot,
        timeSavedSnapshot: formatted.timeSavedSnapshot,
        stagedConfirmation: null,
        periodBuckets: formatted.periodBuckets,
        collapsedSummaryText: formatted.collapsedSummaryText,
      };
    }
  }

  const normalizedText = normalizeSpokenQuery(rawText);

  // Match SKU with noisy Hindi/Marathi/Hinglish resilience (NEVER silently default to skus[0])
  const skuResolution = resolveSkuCandidates(store.skus, rawText, null, 3);
  const topSkuCandidate = skuResolution.selectedSku || skuResolution.candidates[0];
  const matchedSku =
    topSkuCandidate && topSkuCandidate.confidence >= 0.48
      ? store.skus.find((s) => s.id === topSkuCandidate.skuId)
      : undefined;

  // Parse quantity from digits or normalized Hindi/Marathi number words
  const qtyMatch = normalizedText.match(/\b(\d{1,4})\b/) || rawText.match(/\b(\d{1,4})\b/);
  const parsedQty = qtyMatch ? Math.max(1, Math.min(500, Number(qtyMatch[1]))) : 10;

  // Detect spoken unit token (peti, carton, bag, katta, etc.) if valid for matched SKU
  let detectedUnit = matchedSku?.baseUnit || 'unit';
  if (matchedSku) {
    for (const tok of `${rawText} ${normalizedText}`.split(/\s+/)) {
      const unitRes = resolveUnitMultiplierPure(matchedSku.baseUnit, matchedSku.unitMultipliers, tok);
      if (unitRes.ok && unitRes.unit !== matchedSku.baseUnit) {
        detectedUnit = unitRes.unit;
        break;
      }
    }
  }

  // Match location hint using Marathi/Hindi/Hinglish synonyms
  const mainLoc = store.locations[0];
  const godownLoc = store.locations[1] || store.locations[0];
  const branch2Loc = store.locations[2] || store.locations[0];
  const matchedLocFromText = resolveBranchPure(store.locations, rawText);
  const targetLoc =
    matchedLocFromText ||
    (lower.includes('godown') || lower.includes('godaam') || lower.includes('गोदाम') || lower.includes('गोडाऊन')
      ? godownLoc
      : lower.includes('branch') || lower.includes('dusri') || lower.includes('ब्रांच') || lower.includes('शाखा')
      ? branch2Loc
      : mainLoc);

  const runFullSearch = () =>
    searchAllStoreData(
      {
        locations: store.locations,
        skus: store.skus,
        balances: store.balances,
        parties: store.parties,
        cashflowEntries: store.cashflowEntries.map((c) => ({
          id: c.id,
          partyName: c.partyName,
          kind: c.entryType,
          category: c.category,
          amountInr: c.amountInr,
          dueDate: c.dueDate,
          settled: c.status !== 'open',
        })),
        sales: store.sales.map((s, idx) => {
          const iso = new Date(s.soldAtMs).toISOString();
          const skuName = store.skus.find((k) => k.id === s.skuId)?.canonicalName;
          return {
            id: `sale_${idx}_${s.soldAtMs}`,
            amountInr: s.totalAmountInr,
            paymentMode: s.paymentMode,
            dateKey: iso.slice(0, 10),
            createdAt: iso,
            note: skuName ? `${skuName} (${s.qtyBase})` : undefined,
          };
        }),
        hideFinancials: state.activeRole !== 'owner',
      },
      rawText,
      lang
    );

  if (
    lower.includes('transfer') ||
    lower.includes('shift') ||
    lower.includes('bhej') ||
    lower.includes('halav') ||
    lower.includes('ट्रांसफर') ||
    lower.includes('ट्रान्सफर') ||
    lower.includes('पाठवा') ||
    lower.includes('हलवा')
  ) {
    enforceJuryRbac(state.activeRole, 'transfer_stock', lang);
    if (!matchedSku) {
      const searchRes = runFullSearch();
      return { assistantReply: searchRes.reply, analyticsKind: searchRes.analyticsKind, stagedConfirmation: null };
    }
    const dstLoc = targetLoc.id !== godownLoc.id ? targetLoc : mainLoc;
    const { normalizedArgs, summaryHinglish, spokenReadback } = await buildJuryReadback(
      'transfer_stock',
      {
        skuId: matchedSku.id,
        sourceLocationId: godownLoc.id,
        destinationLocationId: dstLoc.id,
        qty: parsedQty,
        unit: detectedUnit,
      },
      lang
    );
    const staged = await stageJuryConfirmation(
      'transfer_stock',
      normalizedArgs,
      summaryHinglish,
      spokenReadback,
      lang
    );
    return { assistantReply: spokenReadback, analyticsKind: null, stagedConfirmation: staged };
  }

  const isLowStockQuestion =
    /\b(kaunsa|kaun|which|kya|khatam|shortage|low\s+stock|kam\s+hai)\b|कौन|कोणता|कमी\s+आहे|कम\s+है/i.test(
      rawText
    ) && !qtyMatch;

  if (
    !isLowStockQuestion &&
    (lower.includes('add') ||
      lower.includes('plus') ||
      lower.includes('restock') ||
      lower.includes('jod') ||
      lower.includes('joda') ||
      lower.includes('badha') ||
      lower.includes('sold') ||
      lower.includes('sale ') ||
      lower.includes('bech') ||
      lower.includes('vikri') ||
      lower.includes('deduct') ||
      (lower.includes('kam') && Boolean(qtyMatch)) ||
      lower.includes('kami') ||
      lower.includes('ghata') ||
      lower.includes('जोड़') ||
      lower.includes('जोडा') ||
      lower.includes('बढ़ा') ||
      lower.includes('वाढवा') ||
      lower.includes('बेच') ||
      lower.includes('कमी'))
  ) {
    if (!matchedSku) {
      const searchRes = runFullSearch();
      return { assistantReply: searchRes.reply, analyticsKind: searchRes.analyticsKind, stagedConfirmation: null };
    }
    const isDeduct =
      lower.includes('sold') ||
      lower.includes('bech') ||
      lower.includes('deduct') ||
      lower.includes('kam') ||
      lower.includes('kami') ||
      lower.includes('ghata') ||
      lower.includes('minus') ||
      lower.includes('बेच') ||
      lower.includes('कमी');
    const actionType = isDeduct ? 'deduct' : 'add';
    const { normalizedArgs, summaryHinglish, spokenReadback } = await buildJuryReadback(
      'update_stock',
      {
        skuId: matchedSku.id,
        locationId: targetLoc.id,
        deltaQty: parsedQty,
        unit: detectedUnit,
        actionType,
      },
      lang
    );
    const staged = await stageJuryConfirmation(
      'update_stock',
      normalizedArgs,
      summaryHinglish,
      spokenReadback,
      lang
    );
    return { assistantReply: spokenReadback, analyticsKind: null, stagedConfirmation: staged };
  }

  if (
    lower.includes('udhaar') ||
    lower.includes('udhar') ||
    lower.includes('hisaab') ||
    lower.includes('hisab') ||
    lower.includes('cashflow') ||
    lower.includes('cash flow') ||
    lower.includes('bakaya') ||
    lower.includes('payable') ||
    lower.includes('receivable') ||
    lower.includes('remind') ||
    lower.includes('उधार') ||
    lower.includes('हिसाब') ||
    lower.includes('हिशोब')
  ) {
    if (state.activeRole !== 'owner') {
      return {
        assistantReply:
          state.activeRole === 'delegate'
            ? DELEGATE_DENIED_FINANCE_BY_LANG[normalizeAppLang(lang)]
            : lc.ownerPinRequired,
        analyticsKind: null,
        stagedConfirmation: null,
      };
    }
    const specificSearch = runFullSearch();
    if (specificSearch.matched && (specificSearch.parties.length > 0 || specificSearch.cashflow.length > 0)) {
      return {
        assistantReply: specificSearch.reply,
        analyticsKind: 'cashflow',
        stagedConfirmation: null,
      };
    }
    const res = await runJurySamplePreset('cashflow', lang);
    return {
      assistantReply: res.assistantReply,
      analyticsKind: 'cashflow',
      stagedConfirmation: null,
    };
  }

  if (
    lower.includes('sale') ||
    lower.includes('bikri') ||
    lower.includes('revenue') ||
    lower.includes('kamai') ||
    lower.includes('report') ||
    lower.includes('summary') ||
    lower.includes('top 5') ||
    lower.includes('trending') ||
    lower.includes('सेल') ||
    lower.includes('बिक्री') ||
    lower.includes('विक्री') ||
    lower.includes('વેચાણ')
  ) {
    if (state.activeRole === 'delegate') {
      const rm = getRuntimeMessages(lang);
      const report = redactAnalyticsForDelegate(
        computeShopAnalyticsReport(store.locations, store.skus, store.balances, store.sales)
      );
      const topNames = report.topFastMoving.map((t) => t.canonicalName).join(', ');
      return {
        assistantReply: topNames
          ? rm.delegateTrendingNamesOnly(topNames)
          : rm.delegateNoTrendingYet,
        analyticsKind: null,
        stagedConfirmation: null,
      };
    }
    const res = await runJurySamplePreset('sales', lang);
    return {
      assistantReply: res.assistantReply,
      analyticsKind: 'sales',
      stagedConfirmation: null,
    };
  }

  const isOverviewStockQuery =
    (!skuResolution.selectedSku &&
      (!topSkuCandidate || topSkuCandidate.confidence < 0.5) &&
      (lower.includes('stock') ||
        lower.includes('inventory') ||
        lower.includes('maal') ||
        lower.includes('स्टॉक') ||
        lower.includes('साठा') ||
        lower.includes('સમાન'))) ||
    lower.includes('low stock') ||
    lower.includes('sabhi item') ||
    lower.includes('all item') ||
    lower.includes('all stock') ||
    lower.includes('kya kya') ||
    lower.includes('khatam') ||
    lower.includes('shortage') ||
    lower.includes('कम स्टॉक') ||
    lower.includes('सभी') ||
    isLowStockQuestion;

  if (isOverviewStockQuery) {
    const onlyLow =
      lower.includes('low') ||
      lower.includes('critical') ||
      lower.includes('khatam') ||
      lower.includes('shortage') ||
      lower.includes('kam') ||
      lower.includes('कम');
    const overview = (await dispatchJuryTool(
      'get_inventory_overview',
      {
        locationQuery: matchedLocFromText ? matchedLocFromText.name : null,
        onlyLowStock: onlyLow,
        limit: 12,
      },
      lang
    )) as {
      items: Array<{
        canonicalName: string;
        totalBaseQty: number;
        baseUnit: string;
        overallStatus: string;
      }>;
    };
    const listText = overview.items
      .slice(0, 8)
      .map((i) => `- **${i.canonicalName}**: ${i.totalBaseQty} ${i.baseUnit}`)
      .join('\n');
    return {
      assistantReply: listText || lc.itemNotFound,
      analyticsKind: 'stock',
      stagedConfirmation: null,
    };
  }

  // Full cross-entity search across all branches' SKUs, udhaar parties, cashflow, and sales before "not found"
  const fullSearch = runFullSearch();
  if (fullSearch.matched) {
    return {
      assistantReply: fullSearch.reply,
      analyticsKind: fullSearch.analyticsKind,
      stagedConfirmation: null,
    };
  }

  if (matchedSku) {
    const stockRes = (await dispatchJuryTool(
      'check_stock_all_locations',
      { skuId: matchedSku.id },
      lang
    )) as {
      canonicalName: string;
      balances: Array<{ locationName: string; baseQty: number; baseUnit: string }>;
    };
    const summaryStr = stockRes.balances
      .map((b) => `${b.locationName}: ${b.baseQty} ${b.baseUnit}`)
      .join(' · ');
    const rm = getRuntimeMessages(lang);
    return {
      assistantReply: rm.itemStockBranches(stockRes.canonicalName, summaryStr),
      analyticsKind: 'stock',
      stagedConfirmation: null,
    };
  }

  return {
    assistantReply: fullSearch.reply,
    analyticsKind: null,
    stagedConfirmation: null,
  };
}

export async function recordJuryLiveIvrSession(input: {
  tenantShopId: string;
  shopName: string;
  actorRole: UserRole;
  language: string;
  durationSeconds: number;
  toolsTriggered: string[];
  guardrailStatus: IvrGuardrailStatus;
  transcriptLines: string[];
  audioDataUrl: string | null;
}): Promise<void> {
  const state = loadState();
  state.ivrLogs.unshift({
    id: `jury_live_ivr_${crypto.randomUUID().slice(0, 8)}`,
    tenantShopId: input.tenantShopId,
    shopName: input.shopName,
    actorRole: input.actorRole,
    language: input.language,
    durationSeconds: input.durationSeconds,
    toolsTriggered: input.toolsTriggered,
    guardrailStatus: input.guardrailStatus,
    transcriptLines: input.transcriptLines,
    audioDataUrl: input.audioDataUrl,
    hasSampleAudio: !input.audioDataUrl,
    createdAtMs: Date.now(),
    createdAt: new Date().toISOString(),
  });
  const tenant = state.adminShops.find((s) => s.tenantShopId === input.tenantShopId);
  if (tenant) {
    const mins = Math.max(1, Math.round(input.durationSeconds / 60));
    tenant.voiceMinutesUsed += mins;
    tenant.toolCallsCount += input.toolsTriggered.length;
    tenant.updatedAt = new Date().toISOString();
  }
  saveState(state);
}

export function recordJuryAbuseAudit(input: {
  tenantShopId: string;
  shopName: string;
  actorRole: UserRole;
  language: AppLang;
  source: 'voice' | 'text' | 'live_ws' | 'wake_listener';
  matchedCategory: string;
  maskedSnippet: string;
}): AbuseAuditEventDTO {
  const state = loadState();
  const now = Date.now();
  const entry: AbuseAuditEventDTO = {
    id: `jury_abuse_${crypto.randomUUID().slice(0, 8)}`,
    tenantShopId: input.tenantShopId,
    shopName: input.shopName,
    actorRole: input.actorRole,
    language: normalizeAppLang(input.language),
    source: input.source,
    matchedCategory: input.matchedCategory,
    maskedSnippet: input.maskedSnippet,
    createdAtMs: now,
    createdAt: new Date(now).toISOString(),
  };
  const existing = Array.isArray(state.abuseAuditLogs) ? state.abuseAuditLogs : [];
  state.abuseAuditLogs = [entry, ...existing].slice(0, 50);
  saveState(state);
  return entry;
}

export function listJuryAbuseAudits(): AbuseAuditEventDTO[] {
  const state = loadState();
  return Array.isArray(state.abuseAuditLogs) ? state.abuseAuditLogs : [];
}

export async function createJuryDelegationGrant(input: {
  delegateName: string;
  scopeNote?: string;
  durationHours: number;
}): Promise<DelegationGrantDTO> {
  if (!isDelegationEnabled()) {
    throw new Error('Delegation is disabled in this environment.');
  }
  const state = loadState();
  const store = getActiveStore(state);
  const cleanName = input.delegateName.trim().slice(0, 120);
  if (!cleanName) throw new Error('Delegate name is required.');
  const hours = Math.max(0.5, Math.min(720, Number(input.durationHours)));
  const nowMs = Date.now();
  const grant: DelegationGrantDTO = {
    id: `jury_dlg_${crypto.randomUUID().slice(0, 8)}`,
    inviteCode: generateDelegationInviteCode(),
    ownerUid: 'jury_sandbox_user',
    ownerName: 'Event Jury Evaluator',
    shopId: store.shopId,
    shopName: store.name,
    delegateName: cleanName,
    scopeNote: (input.scopeNote || 'Stock & sale proposals (Hisab permanently hidden)').trim().slice(0, 200),
    delegateUid: null,
    delegateEmail: null,
    durationHours: hours,
    status: 'pending_claim',
    expiresAtMs: Math.round(nowMs + hours * 3600 * 1000),
    claimedAtMs: null,
    revokedAtMs: null,
    createdAt: new Date(nowMs).toISOString(),
  };
  state.delegationGrants = [grant, ...(state.delegationGrants || [])];
  saveState(state);
  return grant;
}

export async function revokeJuryDelegationGrant(grantId: string): Promise<void> {
  if (!isDelegationEnabled()) return;
  const state = loadState();
  state.delegationGrants = (state.delegationGrants || []).map((g) =>
    g.id === grantId ? { ...g, status: 'revoked', revokedAtMs: Date.now() } : g
  );
  if (state.activeDelegateGrantId === grantId && state.activeRole === 'delegate') {
    state.activeRole = 'owner';
    state.activeDelegateGrantId = null;
  }
  saveState(state);
}

export async function redeemJuryDelegationInvite(
  rawInviteCode: string,
  delegateEmail = 'delegate.uat@munimji.demo'
): Promise<ActiveDelegationSessionDTO> {
  if (!isDelegationEnabled()) {
    throw new Error('Delegation is disabled in this environment.');
  }
  const code = normalizeDelegationInviteCode(rawInviteCode);
  const state = loadState();
  const grant = (state.delegationGrants || []).find((g) => g.inviteCode.toUpperCase() === code);
  if (!grant) throw new Error('Delegation invite code not found.');
  if (isGrantExpired(grant)) throw new Error('This delegation invite has expired or was revoked.');

  const nowMs = Date.now();
  grant.status = 'active';
  grant.delegateUid = grant.delegateUid || `jury_del_${crypto.randomUUID().slice(0, 6)}`;
  grant.delegateEmail = delegateEmail;
  grant.claimedAtMs = grant.claimedAtMs || nowMs;

  state.activeShopId = grant.shopId;
  state.activeRole = 'delegate';
  state.activeDelegateGrantId = grant.id;
  saveState(state);

  return {
    grantId: grant.id,
    inviteCode: grant.inviteCode,
    ownerUid: grant.ownerUid,
    shopId: grant.shopId,
    shopName: grant.shopName,
    delegateName: grant.delegateName,
    delegateEmail: grant.delegateEmail,
    expiresAtMs: grant.expiresAtMs,
    status: 'active',
  };
}

export async function switchJuryBackToOwner(): Promise<void> {
  const state = loadState();
  state.activeRole = 'owner';
  state.activeDelegateGrantId = null;
  saveState(state);
}

export async function reviewJuryDelegationProposal(
  proposalId: string,
  decision: 'approved' | 'rejected',
  rejectionReason?: string
): Promise<{ status: 'approved' | 'rejected'; appliedTxId: string | null }> {
  if (!isDelegationEnabled()) {
    throw new Error('Delegation is disabled in this environment.');
  }
  const state = loadState();
  const prop = (state.delegationProposals || []).find((p) => p.id === proposalId);
  if (!prop) throw new Error('Delegation proposal not found.');
  if (prop.status !== 'pending') throw new Error(`Proposal is already ${prop.status}.`);

  const nowMs = Date.now();
  if (decision === 'rejected') {
    prop.status = 'rejected';
    prop.reviewedAtMs = nowMs;
    prop.reviewedAt = new Date(nowMs).toISOString();
    prop.reviewedByUid = 'jury_sandbox_user';
    prop.rejectionReason = rejectionReason?.trim() || null;
    saveState(state);
    return { status: 'rejected', appliedTxId: null };
  }

  const store = state.stores.find((s) => s.shopId === prop.shopId) || getActiveStore(state);
  const bal = store.balances.find((b) => b.skuId === prop.skuId && b.locationId === prop.locationId);
  const currQty = bal?.baseQty ?? 0;
  const nextQty = currQty + prop.baseDeltaQty;
  if (nextQty < 0) {
    throw new Error(
      `Insufficient stock at ${prop.locationName}: available ${currQty}, needed ${Math.abs(prop.baseDeltaQty)}.`
    );
  }
  if (bal) bal.baseQty = nextQty;
  else store.balances.push({ skuId: prop.skuId, locationId: prop.locationId, baseQty: nextQty });

  const txId = crypto.randomUUID();
  const sku = store.skus.find((s) => s.id === prop.skuId);
  store.voiceLogs.unshift({
    txId,
    transferGroupId: null,
    revertedTxId: null,
    skuId: prop.skuId,
    skuName: prop.skuName,
    locationId: prop.locationId,
    locationName: prop.locationName,
    deltaQty: prop.baseDeltaQty,
    spokenQty: prop.spokenQty,
    unit: prop.unit,
    baseUnit: sku?.baseUnit || prop.unit,
    actionType: prop.baseDeltaQty >= 0 ? 'add' : 'deduct',
    actorRole: 'delegate',
    syncedToSheet: false,
    createdAtMs: nowMs,
    createdAt: new Date(nowMs).toISOString(),
    canUndo: true,
    reverted: false,
  });

  if (prop.actionKind === 'sale_entry') {
    store.sales.push({
      skuId: prop.skuId,
      qtyBase: Math.abs(prop.baseDeltaQty),
      totalAmountInr: Math.max(0, Number(prop.saleAmountInr || 0)),
      paymentMode: prop.paymentMode || 'cash',
      soldAtMs: nowMs,
    });
  }

  store.receiptLogs.unshift({
    id: crypto.randomUUID(),
    channel: 'whatsapp_preview',
    recipient: 'Shop Owner',
    messageText: `Delegate Approved (${prop.delegateName}): ${prop.summaryText}`,
    relatedTxId: txId,
    createdAt: new Date(nowMs).toISOString(),
  });

  prop.status = 'approved';
  prop.reviewedAtMs = nowMs;
  prop.reviewedAt = new Date(nowMs).toISOString();
  prop.reviewedByUid = 'jury_sandbox_user';
  prop.appliedTxId = txId;

  incrementAdminCounters(state, store.shopId, 1, 1);
  saveState(state);
  return { status: 'approved', appliedTxId: txId };
}

export async function simulateJuryOverdueProposal2h(): Promise<DelegationProposalDTO> {
  if (!isDelegationEnabled()) {
    throw new Error('Delegation is disabled in this environment.');
  }
  const state = loadState();
  const store = getActiveStore(state);
  const sku = store.skus[0];
  const loc = store.locations[0];
  const twoHoursTenMinAgo = Date.now() - (2 * 3600 * 1000 + 10 * 60_000);
  const grant = (state.delegationGrants || []).find((g) => g.shopId === store.shopId);

  const proposal: DelegationProposalDTO = {
    id: `jury_prop_overdue_${crypto.randomUUID().slice(0, 6)}`,
    ownerUid: 'jury_sandbox_user',
    shopId: store.shopId,
    grantId: grant?.id || 'jury_dlg_grant_1',
    delegateUid: grant?.delegateUid || 'jury_delegate_ramesh',
    delegateName: grant?.delegateName || 'Ramesh (Branch Manager)',
    delegateEmail: grant?.delegateEmail || 'ramesh.manager@munimji.demo',
    actionKind: 'sale_entry',
    summaryText: `Sale proposal: 6 ${sku.baseUnit} ${sku.canonicalName} · ${loc.name} (upi)`,
    skuId: sku.id,
    skuName: sku.canonicalName,
    locationId: loc.id,
    locationName: loc.name,
    spokenQty: 6,
    unit: sku.baseUnit,
    baseDeltaQty: -6,
    saleAmountInr: Math.round((sku.unitPriceInr || 100) * 6),
    paymentMode: 'upi',
    status: 'pending',
    createdAtMs: twoHoursTenMinAgo,
    createdAt: new Date(twoHoursTenMinAgo).toISOString(),
    reviewedAtMs: null,
    reviewedAt: null,
    reviewedByUid: null,
    appliedTxId: null,
    rejectionReason: null,
  };
  state.delegationProposals = [proposal, ...(state.delegationProposals || [])];
  saveState(state);
  return proposal;
}

export async function expireActiveJuryDelegationNow(): Promise<void> {
  if (!isDelegationEnabled()) return;
  const state = loadState();
  const nowMinus1s = Date.now() - 1000;
  state.delegationGrants = (state.delegationGrants || []).map((g) =>
    g.id === state.activeDelegateGrantId
      ? { ...g, expiresAtMs: nowMinus1s, status: 'expired' }
      : g
  );
  saveState(state);
}



