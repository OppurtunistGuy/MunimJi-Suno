import { z } from 'zod';
import type { HumanVoiceName } from './voiceSafetyAndWake';

export type { HumanVoiceName };

export const USER_ROLES = ['owner', 'staff', 'delegate'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const APP_LANGS = ['hi', 'mr', 'gu', 'te', 'kn', 'bn', 'ta', 'en'] as const;
export type AppLang = (typeof APP_LANGS)[number];

export const SUPER_USER_EMAILS = ['nik.patil4696@gmail.com'] as const;

export function isSuperUserEmail(
  email?: string | null,
  emailVerified?: boolean | null
): boolean {
  if (!email || emailVerified === false) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return (SUPER_USER_EMAILS as readonly string[]).includes(normalized);
}

export interface LanguageMeta {
  code: AppLang;
  nativeName: string;
  englishName: string;
  regionHint: string;
}

export const LANGUAGE_META: readonly LanguageMeta[] = [
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', regionHint: 'भारत' },
  { code: 'mr', nativeName: 'मराठी', englishName: 'Marathi', regionHint: 'महाराष्ट्र' },
  { code: 'gu', nativeName: 'ગુજરાતી', englishName: 'Gujarati', regionHint: 'ગુજરાત' },
  { code: 'te', nativeName: 'తెలుగు', englishName: 'Telugu', regionHint: 'తెలంగాణ / ఆంధ్ర' },
  { code: 'kn', nativeName: 'ಕನ್ನಡ', englishName: 'Kannada', regionHint: 'ಕರ್ನಾಟಕ' },
  { code: 'bn', nativeName: 'বাংলা', englishName: 'Bengali', regionHint: 'বাংলা' },
  { code: 'ta', nativeName: 'தமிழ்', englishName: 'Tamil', regionHint: 'தமிழ்நாடு' },
  { code: 'en', nativeName: 'English', englishName: 'English', regionHint: 'India' },
] as const;

export const LANGUAGE_META_BY_CODE: Record<AppLang, LanguageMeta> = {
  hi: LANGUAGE_META[0],
  mr: LANGUAGE_META[1],
  gu: LANGUAGE_META[2],
  te: LANGUAGE_META[3],
  kn: LANGUAGE_META[4],
  bn: LANGUAGE_META[5],
  ta: LANGUAGE_META[6],
  en: LANGUAGE_META[7],
};

export function isValidAppLang(val: unknown): val is AppLang {
  return typeof val === 'string' && (APP_LANGS as readonly string[]).includes(val);
}

export function normalizeAppLang(val?: unknown): AppLang {
  return isValidAppLang(val) ? val : 'hi';
}

export const EXECUTION_MODES = ['NON_BLOCKING', 'BLOCKING'] as const;
export type ExecutionMode = (typeof EXECUTION_MODES)[number];

export const SCHEDULING_POLICIES = ['WHEN_IDLE', 'SILENT', 'BLOCKING'] as const;
export type SchedulingPolicy = (typeof SCHEDULING_POLICIES)[number];

export const ERROR_CODES = {
  FORBIDDEN_RBAC: '403_FORBIDDEN',
  ORIGIN_NOT_ALLOWED: 'ORIGIN_NOT_ALLOWED',
  RATE_LIMITED: 'RATE_LIMITED',
  UNKNOWN_ENTITY_ID: 'UNKNOWN_ENTITY_ID',
  DISAMBIGUATION_REQUIRED: 'DISAMBIGUATION_REQUIRED',
  CONFIRMATION_REQUIRED: 'CONFIRMATION_REQUIRED',
  CONFIRMATION_EXPIRED: 'CONFIRMATION_EXPIRED',
  DUPLICATE_WRITE_DETECTED: 'DUPLICATE_WRITE_DETECTED',
  INSUFFICIENT_STOCK: 'INSUFFICIENT_STOCK',
  UNDO_WINDOW_EXPIRED: 'UNDO_WINDOW_EXPIRED',
  NOTHING_TO_UNDO: 'NOTHING_TO_UNDO',
  INVALID_PIN: 'INVALID_PIN',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  ABUSIVE_CONTENT_BLOCKED: 'ABUSIVE_CONTENT_BLOCKED',
} as const;
export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export const CONFIRMATION_TTL_SECONDS = 25;
export const WRITE_DEDUP_WINDOW_SECONDS = 60;
export const UNDO_WINDOW_SECONDS = 300;
export const SKU_DISAMBIGUATION_THRESHOLD = 0.9;

export const EntityIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid entity ID format');

export const ConfirmationEnvelopeSchema = z.object({
  confirmedByUser: z.boolean().default(false),
  confirmationPromptedAt: z.string().datetime().optional().nullable(),
  confirmationId: EntityIdSchema.optional().nullable(),
});

export const GetSalesSummaryInputSchema = z.object({
  requestId: z.string().uuid().optional(),
  period: z.enum(['today', 'this_week', 'this_month', 'custom']).default('this_week'),
  rangeUnit: z.enum(['day', 'week', 'month']).optional(),
  rangeCount: z.number().int().min(1).max(12).optional(),
  comparePrevious: z.boolean().default(true),
  startDate: z.string().optional().nullable(),
  endDate: z.string().optional().nullable(),
});

export const ResolveSkuInputSchema = z.object({
  requestId: z.string().uuid().optional(),
  spokenQuery: z.string().min(1).max(150),
  spokenUnit: z.string().optional().nullable(),
  limit: z.number().int().min(1).max(10).default(5),
});

export const CheckStockAllLocationsInputSchema = z
  .object({
    requestId: z.string().uuid().optional(),
    skuId: z.string().trim().min(1).max(150).optional().nullable(),
    skuQuery: z.string().trim().min(1).max(150).optional().nullable(),
  })
  .refine((v) => Boolean(v.skuId || v.skuQuery), {
    message: 'Either skuId or skuQuery is required.',
  });

export const GetInventoryOverviewInputSchema = z.object({
  requestId: z.string().uuid().optional(),
  locationQuery: z.string().trim().max(120).optional().nullable(),
  onlyLowStock: z.boolean().default(false),
  limit: z.number().int().min(1).max(50).default(20),
});

export const UpdateStockInputSchema = z.object({
  requestId: z.string().uuid().optional(),
  skuId: EntityIdSchema,
  locationId: z.string().min(1).max(120),
  deltaQty: z.number().positive(),
  unit: z.string().min(1),
  actionType: z.enum(['add', 'deduct']).default('add'),
  confirmation: ConfirmationEnvelopeSchema.default({ confirmedByUser: false }),
  forceDuplicate: z.boolean().default(false),
});

export const TransferStockInputSchema = z
  .object({
    requestId: z.string().uuid().optional(),
    skuId: EntityIdSchema,
    sourceLocationId: z.string().min(1).max(120),
    destinationLocationId: z.string().min(1).max(120),
    qty: z.number().positive(),
    unit: z.string().min(1),
    confirmation: ConfirmationEnvelopeSchema.default({ confirmedByUser: false }),
    forceDuplicate: z.boolean().default(false),
  })
  .refine(
    (v) => v.sourceLocationId.trim().toLowerCase() !== v.destinationLocationId.trim().toLowerCase(),
    {
      message: 'Source and destination locations must be different.',
    }
  );

export const GetCashflowBriefingInputSchema = z.object({
  requestId: z.string().uuid().optional(),
  payableHorizonHours: z.number().int().min(1).max(720).default(48),
  maxItemsPerSection: z.number().int().min(1).max(50).default(10),
});

export const SplitPaymentLineSchema = z.object({
  amountInr: z.number().positive(),
  paymentMode: z.enum(['cash', 'upi', 'credit_note']),
  note: z.string().max(200).optional().nullable(),
});

export const LogUdhaarTransactionInputSchema = z
  .object({
    requestId: z.string().uuid().optional(),
    partyId: EntityIdSchema.optional().nullable(),
    partyQuery: z.string().optional().nullable(),
    entryType: z.enum(['payment_received', 'new_credit_given', 'payable_paid']),
    lines: z.array(SplitPaymentLineSchema).min(1).max(5),
    confirmation: ConfirmationEnvelopeSchema.default({ confirmedByUser: false }),
    forceDuplicate: z.boolean().default(false),
  })
  .refine((v) => Boolean(v.partyId || v.partyQuery), {
    message: 'Either partyId or partyQuery is required.',
  });

export const ScheduleReminderInputSchema = z
  .object({
    requestId: z.string().uuid().optional(),
    partyId: EntityIdSchema.optional().nullable(),
    partyQuery: z.string().optional().nullable(),
    channel: z.literal('whatsapp').default('whatsapp'),
    scheduledFor: z.string().datetime().optional().nullable(),
    customMessage: z.string().max(300).optional().nullable(),
    confirmation: ConfirmationEnvelopeSchema.default({ confirmedByUser: false }),
  })
  .refine((v) => Boolean(v.partyId || v.partyQuery), {
    message: 'Either partyId or partyQuery is required.',
  });

export const UndoLastActionInputSchema = z.object({
  requestId: z.string().uuid().optional(),
  targetTxId: EntityIdSchema.optional().nullable(),
});

export const ProposeSaleEntryInputSchema = z.object({
  requestId: z.string().uuid().optional(),
  skuId: EntityIdSchema,
  locationId: z.string().min(1).max(120),
  qty: z.number().positive(),
  unit: z.string().min(1),
  saleAmountInr: z.number().nonnegative().optional().nullable(),
  paymentMode: z.enum(['cash', 'upi', 'credit']).default('cash'),
  confirmation: ConfirmationEnvelopeSchema.default({ confirmedByUser: false }),
  forceDuplicate: z.boolean().default(false),
});

export const ANALYTICS_SECTIONS = [
  'all',
  'weekly_trend',
  'payment_split',
  'top_fast_moving',
  'slow_dead_stock',
  'branch_valuation',
  'time_saved',
] as const;
export type AnalyticsSection = (typeof ANALYTICS_SECTIONS)[number];

export const AnalyticsSectionSchema = z.enum(ANALYTICS_SECTIONS).default('all');

export const GetAnalyticsReportInputSchema = z.object({
  requestId: z.string().uuid().optional(),
  section: AnalyticsSectionSchema,
  locationQuery: z.string().trim().max(120).optional().nullable(),
});

export interface ToolSpec {
  name: string;
  executionMode: ExecutionMode;
  schedulingPolicy: SchedulingPolicy;
  allowedRoles: readonly UserRole[];
  requiresConfirmation: boolean;
  inputSchema: z.ZodTypeAny;
}

export const TOOL_REGISTRY = {
  get_sales_summary: {
    name: 'get_sales_summary',
    executionMode: 'NON_BLOCKING',
    schedulingPolicy: 'WHEN_IDLE',
    allowedRoles: ['owner'],
    requiresConfirmation: false,
    inputSchema: GetSalesSummaryInputSchema,
  },
  get_analytics_report: {
    name: 'get_analytics_report',
    executionMode: 'NON_BLOCKING',
    schedulingPolicy: 'WHEN_IDLE',
    allowedRoles: ['owner', 'delegate'],
    requiresConfirmation: false,
    inputSchema: GetAnalyticsReportInputSchema,
  },
  resolve_sku: {
    name: 'resolve_sku',
    executionMode: 'BLOCKING',
    schedulingPolicy: 'BLOCKING',
    allowedRoles: ['owner', 'staff', 'delegate'],
    requiresConfirmation: false,
    inputSchema: ResolveSkuInputSchema,
  },
  check_stock_all_locations: {
    name: 'check_stock_all_locations',
    executionMode: 'NON_BLOCKING',
    schedulingPolicy: 'WHEN_IDLE',
    allowedRoles: ['owner', 'staff', 'delegate'],
    requiresConfirmation: false,
    inputSchema: CheckStockAllLocationsInputSchema,
  },
  get_inventory_overview: {
    name: 'get_inventory_overview',
    executionMode: 'NON_BLOCKING',
    schedulingPolicy: 'WHEN_IDLE',
    allowedRoles: ['owner', 'staff', 'delegate'],
    requiresConfirmation: false,
    inputSchema: GetInventoryOverviewInputSchema,
  },
  update_stock: {
    name: 'update_stock',
    executionMode: 'BLOCKING',
    schedulingPolicy: 'BLOCKING',
    allowedRoles: ['owner', 'staff', 'delegate'],
    requiresConfirmation: true,
    inputSchema: UpdateStockInputSchema,
  },
  propose_sale_entry: {
    name: 'propose_sale_entry',
    executionMode: 'BLOCKING',
    schedulingPolicy: 'BLOCKING',
    allowedRoles: ['owner', 'delegate'],
    requiresConfirmation: true,
    inputSchema: ProposeSaleEntryInputSchema,
  },
  transfer_stock: {
    name: 'transfer_stock',
    executionMode: 'BLOCKING',
    schedulingPolicy: 'BLOCKING',
    allowedRoles: ['owner'],
    requiresConfirmation: true,
    inputSchema: TransferStockInputSchema,
  },
  get_cashflow_briefing: {
    name: 'get_cashflow_briefing',
    executionMode: 'NON_BLOCKING',
    schedulingPolicy: 'WHEN_IDLE',
    allowedRoles: ['owner'],
    requiresConfirmation: false,
    inputSchema: GetCashflowBriefingInputSchema,
  },
  log_udhaar_transaction: {
    name: 'log_udhaar_transaction',
    executionMode: 'BLOCKING',
    schedulingPolicy: 'BLOCKING',
    allowedRoles: ['owner'],
    requiresConfirmation: true,
    inputSchema: LogUdhaarTransactionInputSchema,
  },
  schedule_reminder: {
    name: 'schedule_reminder',
    executionMode: 'BLOCKING',
    schedulingPolicy: 'BLOCKING',
    allowedRoles: ['owner'],
    requiresConfirmation: true,
    inputSchema: ScheduleReminderInputSchema,
  },
  undo_last_action: {
    name: 'undo_last_action',
    executionMode: 'BLOCKING',
    schedulingPolicy: 'BLOCKING',
    allowedRoles: ['owner', 'staff'],
    requiresConfirmation: false,
    inputSchema: UndoLastActionInputSchema,
  },
} as const satisfies Record<string, ToolSpec>;

export type ToolName = keyof typeof TOOL_REGISTRY;

export function formatDigitSpacedNumber(val: number): string {
  const rounded = Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.00$/, '');
  if (rounded.length <= 1 || rounded.includes('.')) return rounded;
  return `${rounded} (${rounded.split('').join('-')})`;
}

export interface LocationDTO {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface StockBalanceCellDTO {
  locationId: string;
  locationName: string;
  baseQty: number;
  status: 'in_stock' | 'low' | 'critical';
}

export interface StockSkuDTO {
  id: string;
  canonicalName: string;
  aliases: string[];
  baseUnit: string;
  unitMultipliers: Record<string, number>;
  lowStockThreshold: number;
  unitPriceInr?: number | null;
  totalBaseQty: number;
  locations: StockBalanceCellDTO[];
}

export interface VoiceLogRowDTO {
  txId: string;
  transferGroupId: string | null;
  revertedTxId: string | null;
  skuName: string;
  locationName: string;
  deltaQty: number;
  spokenQty: number;
  unit: string;
  baseUnit: string;
  actionType: string;
  actorRole: string;
  syncedToSheet: boolean;
  createdAt: string;
  canUndo: boolean;
}

export interface PartyDTO {
  id: string;
  name: string;
  partyType: string;
  phone: string | null;
  currentBalanceInr: number;
  earliestDueDate?: string | null;
  isOverdue?: boolean;
}

export interface SalesPeriodBucketDTO {
  periodKey: string;
  label: string;
  startDate: string;
  endDate: string;
  totalSalesInr: number;
  cashInr: number;
  upiInr: number;
  creditInr: number;
  transactionCount: number;
}

export interface SalesSummaryDTO {
  periodLabel: string;
  startDate: string;
  endDate: string;
  totalSalesInr: number;
  previousPeriodSalesInr: number | null;
  changePct: number | null;
  transactionCount: number;
  paymentSplit: {
    cashInr: number;
    upiInr: number;
    creditInr: number;
    cashPct: number;
    upiPct: number;
  };
  topMovingSkus: Array<{
    skuId: string;
    canonicalName: string;
    unitsSold: number;
    unitLabel: string;
    revenueInr: number;
  }>;
  periods?: SalesPeriodBucketDTO[];
  collapsedSummaryText?: string;
}

export interface CashflowBriefingDTO {
  asOf: string;
  totalOverdueReceivablesInr: number;
  totalUpcomingPayablesInr: number;
  overdueReceivables: Array<{
    partyId: string;
    partyName: string;
    phone: string | null;
    amountDueInr: number;
    earliestDueDate: string;
    overdueDays: number;
  }>;
  upcomingPayables: Array<{
    entryId: string;
    partyName: string;
    category: string;
    amountDueInr: number;
    dueDate: string;
    hoursUntilDue: number;
  }>;
}

export interface PendingConfirmationDTO {
  id: string;
  toolName: string;
  summaryHinglish: string;
  spokenReadback: string;
  payloadJson: Record<string, unknown>;
  status: 'pending' | 'confirmed' | 'cancelled' | 'expired';
  promptedAt: string;
  expiresAt: string;
}

export interface ReceiptLogDTO {
  id: string;
  channel: string;
  recipient: string;
  messageText: string;
  relatedTxId: string | null;
  createdAt: string;
}

export type AdminPlanTier = 'trial' | 'starter' | 'pro';
export type AdminShopStatus = 'active' | 'paused';
export type IvrGuardrailStatus = 'normal' | 'out_of_scope_refused' | 'abusive_blocked';

export const ADMIN_PLAN_CONFIG: Record<
  AdminPlanTier,
  { label: string; badgeText: string; priceInr: number; voiceMinutesLimit: number }
> = {
  trial: {
    label: 'Trial',
    badgeText: 'Trial',
    priceInr: 0,
    voiceMinutesLimit: 60,
  },
  starter: {
    label: 'Starter ₹299',
    badgeText: 'Starter ₹299',
    priceInr: 299,
    voiceMinutesLimit: 300,
  },
  pro: {
    label: 'Pro ₹499',
    badgeText: 'Pro ₹499',
    priceInr: 499,
    voiceMinutesLimit: 900,
  },
};

export type InviteStatus = 'pending' | 'used' | 'expired';

export interface ShopInviteDTO {
  id: string;
  inviteCode: string;
  shopName: string;
  ownerContact: string;
  planTier: AdminPlanTier;
  planPriceInr: number;
  voiceMinutesLimit: number;
  status: InviteStatus;
  activatedShopId: string | null;
  expiresAtMs: number;
  createdAt: string;
}

export interface StoreOptionDTO {
  shopId: string;
  name: string;
  city: string;
  planTier: AdminPlanTier;
  status: AdminShopStatus;
  isSeeded: boolean;
}

export interface WeeklySalesPointDTO {
  weekLabel: string;
  totalSalesInr: number;
  cashInr: number;
  upiInr: number;
  creditInr: number;
}

export interface AnalyticsReportDTO {
  isDelegateRedacted?: boolean;
  weeklyTrend: WeeklySalesPointDTO[];
  paymentModeSplit: {
    upiInr: number;
    cashInr: number;
    creditInr: number;
    totalInr: number;
  };
  topFastMoving: Array<{
    skuId: string;
    canonicalName: string;
    unitsSold: number | null;
    unitLabel: string;
    revenueInr: number | null;
  }>;
  slowOrDeadStock: Array<{
    skuId: string;
    canonicalName: string;
    totalBaseQty: number | null;
    baseUnit: string;
    reason: 'zero_sales' | 'low_stock' | 'critical_stock';
  }>;
  branchInventoryValues: Array<{
    locationId: string;
    locationName: string;
    totalValueInr: number;
    totalUnits: number;
    skuCount: number;
  }>;
  stockHealthCounts: {
    inStock: number;
    low: number;
    critical: number;
    totalCells: number;
  };
}

export interface TimeSavedSnapshotDTO {
  tasksTimed: number;
  todaySavedSec: number;
  totalSavedSec: number;
  avgSpeedupX: number;
  byWorkflow?: Array<{
    workflow: string;
    count: number;
    totalSavedSec: number;
    speedupX: number;
  }>;
}

export interface AnalyticsReportToolResultDTO {
  section: AnalyticsSection;
  locationFilter: string | null;
  isDelegateRedacted: boolean;
  report: AnalyticsReportDTO;
  timeSaved: TimeSavedSnapshotDTO | null;
}

export interface AdminShopDTO {
  id: string;
  tenantShopId: string;
  shopName: string;
  city: string;
  isCurrentShop: boolean;
  planTier: AdminPlanTier;
  planPriceInr: number;
  status: AdminShopStatus;
  voiceMinutesUsed: number;
  voiceMinutesLimit: number;
  toolCallsCount: number;
  whatsappReceiptsCount: number;
  estimatedApiCostInr: number;
  createdAt: string;
  updatedAt: string;
}

export interface IvrLogDTO {
  id: string;
  tenantShopId: string;
  shopName: string;
  actorRole: UserRole;
  language: string;
  durationSeconds: number;
  toolsTriggered: string[];
  guardrailStatus: IvrGuardrailStatus;
  transcriptLines: string[];
  audioDataUrl: string | null;
  hasSampleAudio: boolean;
  createdAtMs: number;
  createdAt: string;
}

export interface AbuseAuditEventDTO {
  id: string;
  tenantShopId: string;
  shopName: string;
  actorRole: UserRole;
  language: AppLang;
  source: 'voice' | 'text' | 'live_ws' | 'wake_listener';
  matchedCategory: string;
  maskedSnippet: string;
  createdAtMs: number;
  createdAt: string;
}

export type DelegationGrantStatus = 'pending_claim' | 'active' | 'revoked' | 'expired';
export type DelegationProposalStatus = 'pending' | 'approved' | 'rejected';
export type DelegationActionKind = 'stock_update' | 'sale_entry';

export interface DelegationGrantDTO {
  id: string;
  inviteCode: string;
  ownerUid: string;
  ownerName: string;
  shopId: string;
  shopName: string;
  delegateName: string;
  scopeNote: string;
  delegateUid: string | null;
  delegateEmail: string | null;
  durationHours: number;
  status: DelegationGrantStatus;
  expiresAtMs: number;
  claimedAtMs: number | null;
  revokedAtMs: number | null;
  createdAt: string;
}

export interface DelegationProposalDTO {
  id: string;
  ownerUid: string;
  shopId: string;
  grantId: string;
  delegateUid: string;
  delegateName: string;
  delegateEmail: string;
  actionKind: DelegationActionKind;
  summaryText: string;
  skuId: string;
  skuName: string;
  locationId: string;
  locationName: string;
  spokenQty: number;
  unit: string;
  baseDeltaQty: number;
  saleAmountInr: number | null;
  paymentMode: 'cash' | 'upi' | 'credit' | null;
  status: DelegationProposalStatus;
  createdAtMs: number;
  createdAt: string;
  reviewedAtMs: number | null;
  reviewedAt: string | null;
  reviewedByUid: string | null;
  appliedTxId: string | null;
  rejectionReason: string | null;
}

export interface ActiveDelegationSessionDTO {
  grantId: string;
  inviteCode: string;
  ownerUid: string;
  shopId: string;
  shopName: string;
  delegateName: string;
  delegateEmail: string;
  expiresAtMs: number;
  status: DelegationGrantStatus;
}

export interface ShopBootstrapDTO {
  shop: {
    id: string;
    name: string;
    city?: string;
    ownerPhone: string;
    sheetId: string | null;
    sheetTitle: string | null;
    morningBriefingTime: string;
    eveningBriefingTime: string;
    morningRoutineEnabled: boolean;
    eveningRoutineEnabled: boolean;
    adminStatus?: AdminShopStatus;
    preferredLanguage?: AppLang | null;
    wakeWord?: string;
    stopKeywords?: string[];
    voiceName?: HumanVoiceName;
  };
  user: {
    uid: string;
    email: string;
    name: string;
    activeRole: UserRole;
  };
  availableShops: StoreOptionDTO[];
  locations: LocationDTO[];
  skus: StockSkuDTO[];
  parties: PartyDTO[];
  salesSummary: SalesSummaryDTO | null;
  cashflowBriefing: CashflowBriefingDTO | null;
  analyticsReport: AnalyticsReportDTO;
  voiceLogs: VoiceLogRowDTO[];
  receiptLogs: ReceiptLogDTO[];
  pendingConfirmation: PendingConfirmationDTO | null;
  unsyncedCount: number;
  delegationSession?: ActiveDelegationSessionDTO | null;
  delegationGrants?: DelegationGrantDTO[];
  delegationProposals?: DelegationProposalDTO[];
}
