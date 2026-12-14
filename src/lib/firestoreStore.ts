import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { isDelegationEnabled } from '../shared/delegationFlag';
import {
  generateDelegationInviteCode,
  isGrantExpired,
  normalizeDelegationInviteCode,
  redactAnalyticsForDelegate,
} from '../shared/delegationPolicy';
import { getRuntimeMessages } from '../shared/localizedRuntimeMessages';
import { searchAllStoreData } from '../shared/fullDataSearch';
import {
  DEFAULT_HUMAN_VOICE,
  DEFAULT_WAKE_WORD,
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
  isValidAppLang,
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
  type DelegationGrantStatus,
  type DelegationProposalDTO,
  type DelegationProposalStatus,
  type ErrorCode,
  type InviteStatus,
  type IvrGuardrailStatus,
  type IvrLogDTO,
  type PendingConfirmationDTO,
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
  type WeeklySalesPointDTO,
} from '../shared/toolsContract';
import {
  DELEGATE_DENIED_ANALYTICS_FINANCE_BY_LANG,
  DELEGATE_DENIED_FINANCE_BY_LANG,
  STAFF_DENIED_ANALYTICS_BY_LANG,
} from '../shared/fastQueryRouter';
import {
  cleanPartyQuery,
  diceSimilarity,
  resolveBranchPure,
  resolveSkuCandidates,
  resolveUnitMultiplierPure,
} from '../shared/counterResilience';
import {
  buildPeriodBucketsFromRows,
  buildRollupKeysForTimestamp,
  formatStructuredPeriodSummary,
  generatePeriodSeeds,
  type RollupPeriodType,
} from '../shared/periodSummary';
import {
  enqueueDeferredLedgerWrite,
  flushDeferredLedgerWrites,
  hasPendingIdempotencyKey,
} from './asyncLedgerQueue';
import { firestore, handleFirestoreError, OperationType } from './firebase';
import { LEDGER_COPY } from './ledgerCopy';

export interface ToolErrorPayload {
  code: ErrorCode;
  message: string;
  voiceHintHinglish: string;
  details?: Record<string, unknown>;
}

export class ClientGuardrailError extends Error {
  public readonly toolError: ToolErrorPayload;
  constructor(toolError: ToolErrorPayload) {
    super(toolError.message);
    this.toolError = toolError;
  }
}

export interface ClientExecContext {
  shopId: string;
  uid: string;
  role: UserRole;
  accountOwnerUid?: string;
  grantId?: string;
  delegateName?: string;
  delegateEmail?: string;
  lang?: AppLang;
  source?: 'voice' | 'ui' | 'undo' | 'whatsapp';
  timeSavedSummary?: TimeSavedSnapshotDTO | null;
}

function accountRootUid(ctx: ClientExecContext): string {
  return ctx.accountOwnerUid || ctx.uid;
}

async function sha256Hex(raw: string): Promise<string> {
  const bytes = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function computeStockStatus(qty: number, threshold: number): 'in_stock' | 'low' | 'critical' {
  if (qty <= 0 || qty <= threshold * 0.3) return 'critical';
  if (qty <= threshold) return 'low';
  return 'in_stock';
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

export function enforceRbac(role: UserRole, toolName: string, lang: AppLang = 'hi'): void {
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

function enforceConfirmationWindow(
  confirmation: {
    confirmedByUser?: boolean;
    confirmationPromptedAt?: string | null;
  },
  lang: AppLang = 'hi'
) {
  const lc = LEDGER_COPY[normalizeAppLang(lang)];
  if (!confirmation.confirmedByUser) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.CONFIRMATION_REQUIRED,
      message: 'Read-back confirmation is required before committing write.',
      voiceHintHinglish: lc.readbackRequired,
    });
  }
  if (confirmation.confirmationPromptedAt) {
    const promptedMs = new Date(confirmation.confirmationPromptedAt).getTime();
    if (!Number.isNaN(promptedMs)) {
      const elapsedSeconds = (Date.now() - promptedMs) / 1000;
      if (elapsedSeconds > CONFIRMATION_TTL_SECONDS) {
        throw new ClientGuardrailError({
          code: ERROR_CODES.CONFIRMATION_EXPIRED,
          message: `Pending confirmation expired after ${elapsedSeconds.toFixed(1)}s (limit ${CONFIRMATION_TTL_SECONDS}s).`,
          voiceHintHinglish: lc.confirmationWindowExpired,
        });
      }
    }
  }
}

function storeDocRef(accountUid: string, shopId: string) {
  return doc(firestore, 'shops', accountUid, 'stores', shopId);
}

function storeSubdocRef(accountUid: string, shopId: string, sub: string, docId: string) {
  return doc(firestore, 'shops', accountUid, 'stores', shopId, sub, docId);
}

async function listAccountSubcollection<T extends Record<string, unknown>>(
  accountUid: string,
  sub: 'stores' | 'shop_invitations' | 'admin_shops' | 'ivr_logs' | 'abuse_audit_logs'
): Promise<Array<T & { id: string }>> {
  const path = `shops/${accountUid}/${sub}`;
  const filterField = sub === 'stores' || sub === 'shop_invitations' ? 'ownerUid' : 'shopId';
  try {
    const colRef = collection(firestore, 'shops', accountUid, sub);
    const q = query(colRef, where(filterField, '==', accountUid));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as T) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

async function listStoreSubcollection<T extends Record<string, unknown>>(
  accountUid: string,
  shopId: string,
  sub: string
): Promise<Array<T & { id: string }>> {
  const path = `shops/${accountUid}/stores/${shopId}/${sub}`;
  try {
    const colRef = collection(firestore, 'shops', accountUid, 'stores', shopId, sub);
    const q = query(colRef, where('ownerUid', '==', accountUid), where('shop_id', '==', shopId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as T) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

interface SeedStoreBlueprint {
  shopId: string;
  name: string;
  city: string;
  ownerPhone: string;
  planTier: AdminPlanTier;
  skus: Array<{
    id: string;
    canonicalName: string;
    aliases: string[];
    baseUnit: string;
    unitMultipliers: Record<string, number>;
    lowStockThreshold: number;
    unitPriceInr: number;
    balances: [number, number, number]; // [Main Store, Godown, Branch 2]
  }>;
  parties: Array<{
    id: string;
    name: string;
    partyType: 'customer' | 'supplier';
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
  weeklySalesMultiplier: number;
}

function buildSeedStoreBlueprints(): SeedStoreBlueprint[] {
  return [
    {
      shopId: 'shop_gupta',
      name: 'Gupta Kirana & General Store',
      city: 'Pune, MH',
      ownerPhone: '+919876543210',
      planTier: 'pro',
      weeklySalesMultiplier: 1,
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
          balances: [14, 50, 3],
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
        { id: 'gupta_p_sharma_traders', name: 'Sharma Traders', partyType: 'customer', phone: '+919800000001', currentBalanceInr: 15000, dueOffsetDays: -5 },
        { id: 'gupta_p_sharma_kirana', name: 'Sharma Kirana', partyType: 'customer', phone: '+919800000002', currentBalanceInr: 6500, dueOffsetDays: -3 },
        { id: 'gupta_p_rakesh', name: 'Rakesh Sharma', partyType: 'customer', phone: '+919800000003', currentBalanceInr: 3200, dueOffsetDays: 0 },
        { id: 'gupta_p_verma', name: 'Verma Provision', partyType: 'customer', phone: '+919800000004', currentBalanceInr: 4800, dueOffsetDays: -3 },
      ],
      payables: [
        { partyName: 'Shop Rent - Main Store', category: 'rent', amountInr: 18000, dueOffsetDays: 1 },
        { partyName: 'BESCOM Electricity Bill', category: 'electricity', amountInr: 3400, dueOffsetDays: 1 },
      ],
    },
    {
      shopId: 'shop_patil',
      name: 'Patil Kirana & General',
      city: 'Kolhapur, MH',
      ownerPhone: '+919822110044',
      planTier: 'starter',
      weeklySalesMultiplier: 0.78,
      skus: [
        {
          id: 'patil_sku_milk',
          canonicalName: 'Amul Taaza Milk 1L',
          aliases: ['milk', 'doodh', 'amul doodh', 'taaza'],
          baseUnit: 'pack',
          unitMultipliers: { crate: 12, carton: 12 },
          lowStockThreshold: 20,
          unitPriceInr: 68,
          balances: [40, 80, 15],
        },
        {
          id: 'patil_sku_saffola',
          canonicalName: 'Saffola Gold Oil 1L',
          aliases: ['saffola', 'saffola oil', 'tel', 'gold oil'],
          baseUnit: 'pouch',
          unitMultipliers: { carton: 12, peti: 12 },
          lowStockThreshold: 18,
          unitPriceInr: 175,
          balances: [28, 120, 20],
        },
        {
          id: 'patil_sku_tea',
          canonicalName: 'Wagh Bakri Tea 500g',
          aliases: ['chai', 'chai patti', 'wagh bakri', 'tea'],
          baseUnit: 'pack',
          unitMultipliers: { peti: 20, carton: 10 },
          lowStockThreshold: 12,
          unitPriceInr: 265,
          balances: [18, 45, 3],
        },
        {
          id: 'patil_sku_dal',
          canonicalName: 'Toor Dal Unpolished 1kg',
          aliases: ['toor dal', 'dal', 'arhar dal'],
          baseUnit: 'pack',
          unitMultipliers: { bag: 25, katta: 25 },
          lowStockThreshold: 15,
          unitPriceInr: 158,
          balances: [32, 95, 10],
        },
        {
          id: 'patil_sku_shrikhand',
          canonicalName: 'Chitale Shrikhand 500g',
          aliases: ['shrikhand', 'chitale'],
          baseUnit: 'pack',
          unitMultipliers: { box: 10 },
          lowStockThreshold: 10,
          unitPriceInr: 145,
          balances: [14, 20, 8],
        },
      ],
      parties: [
        { id: 'patil_p_deshmukh', name: 'Deshmukh Dairy & Sweets', partyType: 'customer', phone: '+919822334455', currentBalanceInr: 12400, dueOffsetDays: -4 },
        { id: 'patil_p_jadhav', name: 'Jadhav Provision', partyType: 'customer', phone: '+919822334466', currentBalanceInr: 8900, dueOffsetDays: -2 },
        { id: 'patil_p_kulkarni', name: 'Kulkarni Mess', partyType: 'customer', phone: '+919822334477', currentBalanceInr: 5100, dueOffsetDays: 0 },
      ],
      payables: [
        { partyName: 'Kolhapur Godown Rent', category: 'rent', amountInr: 12000, dueOffsetDays: 1 },
        { partyName: 'MSEDCL Power Bill', category: 'electricity', amountInr: 2800, dueOffsetDays: 1 },
      ],
    },
    {
      shopId: 'shop_ganesh',
      name: 'Shree Ganesh Supermart',
      city: 'Nagpur, MH',
      ownerPhone: '+919765009988',
      planTier: 'pro',
      weeklySalesMultiplier: 1.18,
      skus: [
        {
          id: 'ganesh_sku_surf',
          canonicalName: 'Surf Excel Easy Wash 1kg',
          aliases: ['surf', 'surf excel', 'detergent', 'washing powder'],
          baseUnit: 'pack',
          unitMultipliers: { carton: 16, peti: 16 },
          lowStockThreshold: 15,
          unitPriceInr: 132,
          balances: [24, 90, 18],
        },
        {
          id: 'ganesh_sku_maggi',
          canonicalName: 'Maggi Masala 12-Pack',
          aliases: ['maggi', 'noodles', 'maggi masala'],
          baseUnit: 'pack',
          unitMultipliers: { carton: 12, peti: 24 },
          lowStockThreshold: 12,
          unitPriceInr: 168,
          balances: [30, 75, 5],
        },
        {
          id: 'ganesh_sku_nescafe',
          canonicalName: 'Nescafe Classic 100g',
          aliases: ['coffee', 'nescafe', 'nescafe 100g'],
          baseUnit: 'jar',
          unitMultipliers: { box: 12 },
          lowStockThreshold: 10,
          unitPriceInr: 340,
          balances: [12, 36, 2],
        },
        {
          id: 'ganesh_sku_butter',
          canonicalName: 'Amul Butter 500g',
          aliases: ['butter', 'amul butter', 'makhan'],
          baseUnit: 'pack',
          unitMultipliers: { box: 20 },
          lowStockThreshold: 10,
          unitPriceInr: 285,
          balances: [22, 40, 14],
        },
        {
          id: 'ganesh_sku_bhujia',
          canonicalName: 'Haldiram Bhujia 1kg',
          aliases: ['bhujia', 'haldiram', 'namkeen'],
          baseUnit: 'pack',
          unitMultipliers: { carton: 10 },
          lowStockThreshold: 8,
          unitPriceInr: 230,
          balances: [15, 25, 10],
        },
      ],
      parties: [
        { id: 'ganesh_p_agrawal', name: 'Agrawal Hostel Canteen', partyType: 'customer', phone: '+919765112233', currentBalanceInr: 22500, dueOffsetDays: -6 },
        { id: 'ganesh_p_tiwari', name: 'Tiwari Kirana Depot', partyType: 'customer', phone: '+919765112244', currentBalanceInr: 9600, dueOffsetDays: -2 },
        { id: 'ganesh_p_bhosale', name: 'Bhosale Bakery', partyType: 'customer', phone: '+919765112255', currentBalanceInr: 4300, dueOffsetDays: 0 },
      ],
      payables: [
        { partyName: 'Supermart Cold Storage Bill', category: 'electricity', amountInr: 9500, dueOffsetDays: 1 },
        { partyName: 'Wholesale FMCG Dispatch', category: 'supplier_bill', amountInr: 14500, dueOffsetDays: 1 },
      ],
    },
  ];
}

function addSeedRollupsToBatch(
  batch: ReturnType<typeof writeBatch>,
  accountUid: string,
  shopId: string,
  salesRows: Array<{ totalAmountInr: number; paymentMode: string; soldAtMs: number }>
): number {
  const agg = new Map<
    string,
    {
      periodType: RollupPeriodType;
      periodKey: string;
      startMs: number;
      endMs: number;
      totalSalesInr: number;
      cashInr: number;
      upiInr: number;
      creditInr: number;
      transactionCount: number;
    }
  >();

  for (const sale of salesRows) {
    const keys = buildRollupKeysForTimestamp(sale.soldAtMs);
    const amt = Number(sale.totalAmountInr) || 0;
    const entries: Array<{ periodType: RollupPeriodType; periodKey: string; startMs: number; endMs: number }> = [
      { periodType: 'daily', periodKey: keys.dayKey, startMs: keys.dayStartMs, endMs: keys.dayEndMs },
      { periodType: 'weekly', periodKey: keys.weekKey, startMs: keys.weekStartMs, endMs: keys.weekEndMs },
      { periodType: 'monthly', periodKey: keys.monthKey, startMs: keys.monthStartMs, endMs: keys.monthEndMs },
    ];
    for (const e of entries) {
      const cur = agg.get(e.periodKey) || {
        ...e,
        totalSalesInr: 0,
        cashInr: 0,
        upiInr: 0,
        creditInr: 0,
        transactionCount: 0,
      };
      cur.totalSalesInr += amt;
      cur.transactionCount += 1;
      if (sale.paymentMode === 'cash') cur.cashInr += amt;
      else if (sale.paymentMode === 'upi') cur.upiInr += amt;
      else cur.creditInr += amt;
      agg.set(e.periodKey, cur);
    }
  }

  for (const r of agg.values()) {
    batch.set(storeSubdocRef(accountUid, shopId, 'sales_rollups', r.periodKey), {
      ownerUid: accountUid,
      shop_id: shopId,
      periodType: r.periodType,
      periodKey: r.periodKey,
      startMs: r.startMs,
      endMs: r.endMs,
      totalSalesInr: r.totalSalesInr,
      cashInr: r.cashInr,
      upiInr: r.upiInr,
      creditInr: r.creditInr,
      transactionCount: r.transactionCount,
      updatedAt: serverTimestamp(),
    });
  }
  return agg.size;
}

async function upsertSalesRollupsIncrement(
  accountUid: string,
  shopId: string,
  salesRows: Array<{ totalAmountInr: number; paymentMode: string; soldAtMs: number }>,
  overwriteExisting = false
): Promise<void> {
  if (salesRows.length === 0) return;
  const agg = new Map<
    string,
    {
      periodType: RollupPeriodType;
      periodKey: string;
      startMs: number;
      endMs: number;
      totalSalesInr: number;
      cashInr: number;
      upiInr: number;
      creditInr: number;
      transactionCount: number;
    }
  >();

  for (const sale of salesRows) {
    const keys = buildRollupKeysForTimestamp(sale.soldAtMs);
    const amt = Number(sale.totalAmountInr) || 0;
    const entries: Array<{ periodType: RollupPeriodType; periodKey: string; startMs: number; endMs: number }> = [
      { periodType: 'daily', periodKey: keys.dayKey, startMs: keys.dayStartMs, endMs: keys.dayEndMs },
      { periodType: 'weekly', periodKey: keys.weekKey, startMs: keys.weekStartMs, endMs: keys.weekEndMs },
      { periodType: 'monthly', periodKey: keys.monthKey, startMs: keys.monthStartMs, endMs: keys.monthEndMs },
    ];
    for (const e of entries) {
      const cur = agg.get(e.periodKey) || {
        ...e,
        totalSalesInr: 0,
        cashInr: 0,
        upiInr: 0,
        creditInr: 0,
        transactionCount: 0,
      };
      cur.totalSalesInr += amt;
      cur.transactionCount += 1;
      if (sale.paymentMode === 'cash') cur.cashInr += amt;
      else if (sale.paymentMode === 'upi') cur.upiInr += amt;
      else cur.creditInr += amt;
      agg.set(e.periodKey, cur);
    }
  }

  for (const r of agg.values()) {
    const ref = storeSubdocRef(accountUid, shopId, 'sales_rollups', r.periodKey);
    await runTransaction(firestore, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists() && !overwriteExisting) {
        const d = snap.data();
        tx.update(ref, {
          totalSalesInr: Number(d.totalSalesInr || 0) + r.totalSalesInr,
          cashInr: Number(d.cashInr || 0) + r.cashInr,
          upiInr: Number(d.upiInr || 0) + r.upiInr,
          creditInr: Number(d.creditInr || 0) + r.creditInr,
          transactionCount: Number(d.transactionCount || 0) + r.transactionCount,
          updatedAt: serverTimestamp(),
        });
      } else if (snap.exists()) {
        tx.update(ref, {
          totalSalesInr: r.totalSalesInr,
          cashInr: r.cashInr,
          upiInr: r.upiInr,
          creditInr: r.creditInr,
          transactionCount: r.transactionCount,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(ref, {
          ownerUid: accountUid,
          shop_id: shopId,
          periodType: r.periodType,
          periodKey: r.periodKey,
          startMs: r.startMs,
          endMs: r.endMs,
          totalSalesInr: r.totalSalesInr,
          cashInr: r.cashInr,
          upiInr: r.upiInr,
          creditInr: r.creditInr,
          transactionCount: r.transactionCount,
          updatedAt: serverTimestamp(),
        });
      }
    });
  }
}

async function seedSingleStore(accountUid: string, bp: SeedStoreBlueprint): Promise<void> {
  const batch = writeBatch(firestore);
  const storeRef = storeDocRef(accountUid, bp.shopId);

  batch.set(storeRef, {
    ownerUid: accountUid,
    shop_id: bp.shopId,
    name: bp.name,
    city: bp.city,
    ownerPhone: bp.ownerPhone,
    morningRoutineEnabled: true,
    eveningRoutineEnabled: true,
    isSeeded: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const locMainId = `${bp.shopId}_loc_main`;
  const locGodownId = `${bp.shopId}_loc_godown`;
  const locBranch2Id = `${bp.shopId}_loc_branch2`;
  const locs = [
    { id: locMainId, name: 'Main Store', isDefault: true },
    { id: locGodownId, name: 'Godown', isDefault: false },
    { id: locBranch2Id, name: 'Branch 2', isDefault: false },
  ];

  for (const loc of locs) {
    batch.set(storeSubdocRef(accountUid, bp.shopId, 'locations', loc.id), {
      ownerUid: accountUid,
      shop_id: bp.shopId,
      name: loc.name,
      isDefault: loc.isDefault,
      createdAt: serverTimestamp(),
    });
  }

  for (const s of bp.skus) {
    batch.set(storeSubdocRef(accountUid, bp.shopId, 'skus', s.id), {
      ownerUid: accountUid,
      shop_id: bp.shopId,
      canonicalName: s.canonicalName,
      aliases: s.aliases,
      baseUnit: s.baseUnit,
      unitMultipliers: s.unitMultipliers,
      lowStockThreshold: s.lowStockThreshold,
      unitPriceInr: s.unitPriceInr,
      createdAt: serverTimestamp(),
    });

    const locIds = [locMainId, locGodownId, locBranch2Id];
    for (let idx = 0; idx < 3; idx++) {
      const locId = locIds[idx];
      batch.set(storeSubdocRef(accountUid, bp.shopId, 'stock_balances', `${s.id}_${locId}`), {
        ownerUid: accountUid,
        shop_id: bp.shopId,
        skuId: s.id,
        locationId: locId,
        baseQty: s.balances[idx],
        updatedAt: serverTimestamp(),
      });
    }
  }

  const now = Date.now();
  const h = 3600 * 1000;
  const day = 24 * h;

  for (const p of bp.parties) {
    batch.set(storeSubdocRef(accountUid, bp.shopId, 'parties', p.id), {
      ownerUid: accountUid,
      shop_id: bp.shopId,
      name: p.name,
      partyType: p.partyType,
      phone: p.phone,
      currentBalanceInr: p.currentBalanceInr,
      createdAt: serverTimestamp(),
    });

    const dueDate = new Date(now + p.dueOffsetDays * day).toISOString().slice(0, 10);
    batch.set(storeSubdocRef(accountUid, bp.shopId, 'cashflow_ledger', `${bp.shopId}_cf_${p.id}`), {
      ownerUid: accountUid,
      shop_id: bp.shopId,
      partyId: p.id,
      partyName: p.name,
      entryType: 'receivable',
      category: 'udhaar',
      amountInr: p.currentBalanceInr,
      dueDate,
      status: 'open',
      actorUid: accountUid,
      createdAt: serverTimestamp(),
    });
  }

  for (let idx = 0; idx < bp.payables.length; idx++) {
    const pay = bp.payables[idx];
    const dueDate = new Date(now + pay.dueOffsetDays * day).toISOString().slice(0, 10);
    batch.set(storeSubdocRef(accountUid, bp.shopId, 'cashflow_ledger', `${bp.shopId}_pay_${idx}`), {
      ownerUid: accountUid,
      shop_id: bp.shopId,
      partyName: pay.partyName,
      entryType: 'payable',
      category: pay.category,
      amountInr: pay.amountInr,
      dueDate,
      status: 'open',
      actorUid: accountUid,
      createdAt: serverTimestamp(),
    });
  }

  // Deterministic 4-week sales data across first 4 active SKUs (leaving SKU 5 as slow/zero recent sale)
  const m = bp.weeklySalesMultiplier;
  const s0 = bp.skus[0];
  const s1 = bp.skus[1];
  const s2 = bp.skus[2];
  const s3 = bp.skus[3];

  const seedSales: Array<{
    skuId: string;
    qtyBase: number;
    totalAmountInr: number;
    paymentMode: 'cash' | 'upi' | 'credit';
    soldAtMs: number;
  }> = [
    // This Week
    { skuId: s0.id, qtyBase: Math.round(60 * m), totalAmountInr: Math.round(60 * m * s0.unitPriceInr), paymentMode: 'upi', soldAtMs: now - 2 * h },
    { skuId: s1.id, qtyBase: Math.round(22 * m), totalAmountInr: Math.round(22 * m * s1.unitPriceInr), paymentMode: 'cash', soldAtMs: now - 5 * h },
    { skuId: s2.id, qtyBase: Math.round(140 * m), totalAmountInr: Math.round(140 * m * s2.unitPriceInr), paymentMode: 'upi', soldAtMs: now - 16 * h },
    { skuId: s3.id, qtyBase: Math.round(48 * m), totalAmountInr: Math.round(48 * m * s3.unitPriceInr), paymentMode: 'credit', soldAtMs: now - 26 * h },
    // Week -1 (7 to 13 days ago)
    { skuId: s0.id, qtyBase: Math.round(52 * m), totalAmountInr: Math.round(52 * m * s0.unitPriceInr), paymentMode: 'upi', soldAtMs: now - 8 * day },
    { skuId: s1.id, qtyBase: Math.round(18 * m), totalAmountInr: Math.round(18 * m * s1.unitPriceInr), paymentMode: 'cash', soldAtMs: now - 9 * day },
    { skuId: s2.id, qtyBase: Math.round(110 * m), totalAmountInr: Math.round(110 * m * s2.unitPriceInr), paymentMode: 'credit', soldAtMs: now - 10 * day },
    // Week -2 (14 to 20 days ago)
    { skuId: s0.id, qtyBase: Math.round(44 * m), totalAmountInr: Math.round(44 * m * s0.unitPriceInr), paymentMode: 'cash', soldAtMs: now - 15 * day },
    { skuId: s1.id, qtyBase: Math.round(16 * m), totalAmountInr: Math.round(16 * m * s1.unitPriceInr), paymentMode: 'upi', soldAtMs: now - 16 * day },
    { skuId: s3.id, qtyBase: Math.round(36 * m), totalAmountInr: Math.round(36 * m * s3.unitPriceInr), paymentMode: 'credit', soldAtMs: now - 18 * day },
    // Week -3 (21 to 27 days ago)
    { skuId: s0.id, qtyBase: Math.round(38 * m), totalAmountInr: Math.round(38 * m * s0.unitPriceInr), paymentMode: 'upi', soldAtMs: now - 22 * day },
    { skuId: s1.id, qtyBase: Math.round(14 * m), totalAmountInr: Math.round(14 * m * s1.unitPriceInr), paymentMode: 'cash', soldAtMs: now - 24 * day },
  ];

  seedSales.forEach((sale, idx) => {
    batch.set(storeSubdocRef(accountUid, bp.shopId, 'sales_ledger', `${bp.shopId}_sale_${idx}`), {
      ownerUid: accountUid,
      shop_id: bp.shopId,
      ...sale,
      createdAt: serverTimestamp(),
    });
  });
  addSeedRollupsToBatch(batch, accountUid, bp.shopId, seedSales);

  const sParle = bp.skus[2] || s0;
  batch.set(storeSubdocRef(accountUid, bp.shopId, 'inventory_ledger', `${bp.shopId}_tx_seed_1`), {
    ownerUid: accountUid,
    shop_id: bp.shopId,
    skuId: sParle.id,
    skuName: sParle.canonicalName,
    locationId: locMainId,
    locationName: 'Main Store',
    deltaQty: Number(sParle.unitMultipliers.carton || 12),
    spokenQty: 1,
    unit: 'carton',
    baseUnit: sParle.baseUnit,
    actionType: 'add',
    actorUid: accountUid,
    actorRole: 'owner',
    idempotencyKey: `seed_${bp.shopId}_tx_1`,
    syncedToSheet: false,
    createdAtMs: now - 90 * 1000,
    createdAt: serverTimestamp(),
  });

  batch.set(storeSubdocRef(accountUid, bp.shopId, 'inventory_ledger', `${bp.shopId}_tx_seed_2`), {
    ownerUid: accountUid,
    shop_id: bp.shopId,
    skuId: s0.id,
    skuName: s0.canonicalName,
    locationId: locGodownId,
    locationName: 'Godown',
    deltaQty: 5 * Number(s0.unitMultipliers.carton || 12),
    spokenQty: 5,
    unit: 'carton',
    baseUnit: s0.baseUnit,
    actionType: 'add',
    actorUid: accountUid,
    actorRole: 'staff',
    idempotencyKey: `seed_${bp.shopId}_tx_2`,
    syncedToSheet: true,
    createdAtMs: now - 2 * h,
    createdAt: serverTimestamp(),
  });

  batch.set(storeSubdocRef(accountUid, bp.shopId, 'receipt_logs', `${bp.shopId}_welcome`), {
    ownerUid: accountUid,
    shop_id: bp.shopId,
    channel: 'whatsapp_preview',
    recipient: bp.ownerPhone,
    messageText: `Munim Ji ready for ${bp.name} (${bp.city}). Owner PIN: 1234 · Staff PIN: 0000.`,
    createdAtMs: now - 120 * 1000,
    createdAt: serverTimestamp(),
  });

  batch.set(storeSubdocRef(accountUid, bp.shopId, 'receipt_logs', `${bp.shopId}_seed_rec_2`), {
    ownerUid: accountUid,
    shop_id: bp.shopId,
    channel: 'whatsapp_preview',
    recipient: bp.parties[0]?.name || bp.ownerPhone,
    messageText: `Stock updated: +1 carton ${sParle.canonicalName} at Main Store.`,
    relatedTxId: `${bp.shopId}_tx_seed_1`,
    createdAtMs: now - 90 * 1000,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shops/${accountUid}/stores/${bp.shopId}`);
  }
}

async function repairOrLoadBlueprintStore(
  accountUid: string,
  bp: SeedStoreBlueprint,
  resetBalancesAndParties: boolean
): Promise<number> {
  const storeRef = storeDocRef(accountUid, bp.shopId);
  const storeSnap = await getDoc(storeRef).catch(() => null);
  if (!storeSnap || !storeSnap.exists()) {
    await seedSingleStore(accountUid, bp);
    return bp.skus.length;
  }

  const [locs, skus, balances, parties, cashflow, sales, logs, receipts] = await Promise.all([
    listStoreSubcollection<Record<string, unknown>>(accountUid, bp.shopId, 'locations'),
    listStoreSubcollection<Record<string, unknown>>(accountUid, bp.shopId, 'skus'),
    listStoreSubcollection<Record<string, unknown>>(accountUid, bp.shopId, 'stock_balances'),
    listStoreSubcollection<Record<string, unknown>>(accountUid, bp.shopId, 'parties'),
    listStoreSubcollection<Record<string, unknown>>(accountUid, bp.shopId, 'cashflow_ledger'),
    listStoreSubcollection<Record<string, unknown>>(accountUid, bp.shopId, 'sales_ledger'),
    listStoreSubcollection<Record<string, unknown>>(accountUid, bp.shopId, 'inventory_ledger'),
    listStoreSubcollection<Record<string, unknown>>(accountUid, bp.shopId, 'receipt_logs'),
  ]);

  const locIdsExisting = new Set(locs.map((d) => d.id));
  const skuIdsExisting = new Set(skus.map((d) => d.id));
  const balIdsExisting = new Set(balances.map((d) => d.id));
  const partyIdsExisting = new Set(parties.map((d) => d.id));
  const cfIdsExisting = new Set(cashflow.map((d) => d.id));
  const saleIdsExisting = new Set(sales.map((d) => d.id));
  const logIdsExisting = new Set(logs.map((d) => d.id));
  const recIdsExisting = new Set(receipts.map((d) => d.id));

  const batch = writeBatch(firestore);
  let ops = 0;

  const locMainId = `${bp.shopId}_loc_main`;
  const locGodownId = `${bp.shopId}_loc_godown`;
  const locBranch2Id = `${bp.shopId}_loc_branch2`;
  const locDefs = [
    { id: locMainId, name: 'Main Store', isDefault: true },
    { id: locGodownId, name: 'Godown', isDefault: false },
    { id: locBranch2Id, name: 'Branch 2', isDefault: false },
  ];

  for (const loc of locDefs) {
    if (!locIdsExisting.has(loc.id)) {
      batch.set(storeSubdocRef(accountUid, bp.shopId, 'locations', loc.id), {
        ownerUid: accountUid,
        shop_id: bp.shopId,
        name: loc.name,
        isDefault: loc.isDefault,
        createdAt: serverTimestamp(),
      });
      ops += 1;
    }
  }

  for (const s of bp.skus) {
    if (!skuIdsExisting.has(s.id)) {
      batch.set(storeSubdocRef(accountUid, bp.shopId, 'skus', s.id), {
        ownerUid: accountUid,
        shop_id: bp.shopId,
        canonicalName: s.canonicalName,
        aliases: s.aliases,
        baseUnit: s.baseUnit,
        unitMultipliers: s.unitMultipliers,
        lowStockThreshold: s.lowStockThreshold,
        unitPriceInr: s.unitPriceInr,
        createdAt: serverTimestamp(),
      });
      ops += 1;
    }

    const locIdArr = [locMainId, locGodownId, locBranch2Id];
    for (let idx = 0; idx < 3; idx++) {
      const locId = locIdArr[idx];
      const balId = `${s.id}_${locId}`;
      if (!balIdsExisting.has(balId)) {
        batch.set(storeSubdocRef(accountUid, bp.shopId, 'stock_balances', balId), {
          ownerUid: accountUid,
          shop_id: bp.shopId,
          skuId: s.id,
          locationId: locId,
          baseQty: s.balances[idx],
          updatedAt: serverTimestamp(),
        });
        ops += 1;
      } else if (resetBalancesAndParties) {
        batch.update(storeSubdocRef(accountUid, bp.shopId, 'stock_balances', balId), {
          baseQty: s.balances[idx],
          updatedAt: serverTimestamp(),
        });
        ops += 1;
      }
    }
  }

  const now = Date.now();
  const h = 3600 * 1000;
  const day = 24 * h;

  for (const p of bp.parties) {
    if (!partyIdsExisting.has(p.id)) {
      batch.set(storeSubdocRef(accountUid, bp.shopId, 'parties', p.id), {
        ownerUid: accountUid,
        shop_id: bp.shopId,
        name: p.name,
        partyType: p.partyType,
        phone: p.phone,
        currentBalanceInr: p.currentBalanceInr,
        createdAt: serverTimestamp(),
      });
      ops += 1;
    } else if (resetBalancesAndParties) {
      batch.update(storeSubdocRef(accountUid, bp.shopId, 'parties', p.id), {
        currentBalanceInr: p.currentBalanceInr,
      });
      ops += 1;
    }

    const cfId = `${bp.shopId}_cf_${p.id}`;
    if (!cfIdsExisting.has(cfId)) {
      const dueDate = new Date(now + p.dueOffsetDays * day).toISOString().slice(0, 10);
      batch.set(storeSubdocRef(accountUid, bp.shopId, 'cashflow_ledger', cfId), {
        ownerUid: accountUid,
        shop_id: bp.shopId,
        partyId: p.id,
        partyName: p.name,
        entryType: 'receivable',
        category: 'udhaar',
        amountInr: p.currentBalanceInr,
        dueDate,
        status: 'open',
        actorUid: accountUid,
        createdAt: serverTimestamp(),
      });
      ops += 1;
    }
  }

  for (let idx = 0; idx < bp.payables.length; idx++) {
    const pay = bp.payables[idx];
    const payId = `${bp.shopId}_pay_${idx}`;
    if (!cfIdsExisting.has(payId)) {
      const dueDate = new Date(now + pay.dueOffsetDays * day).toISOString().slice(0, 10);
      batch.set(storeSubdocRef(accountUid, bp.shopId, 'cashflow_ledger', payId), {
        ownerUid: accountUid,
        shop_id: bp.shopId,
        partyName: pay.partyName,
        entryType: 'payable',
        category: pay.category,
        amountInr: pay.amountInr,
        dueDate,
        status: 'open',
        actorUid: accountUid,
        createdAt: serverTimestamp(),
      });
      ops += 1;
    }
  }

  const m = bp.weeklySalesMultiplier;
  const s0 = bp.skus[0];
  const s1 = bp.skus[1];
  const s2 = bp.skus[2];
  const s3 = bp.skus[3];
  const seedSales = [
    { skuId: s0.id, qtyBase: Math.round(60 * m), totalAmountInr: Math.round(60 * m * s0.unitPriceInr), paymentMode: 'upi', soldAtMs: now - 2 * h },
    { skuId: s1.id, qtyBase: Math.round(22 * m), totalAmountInr: Math.round(22 * m * s1.unitPriceInr), paymentMode: 'cash', soldAtMs: now - 5 * h },
    { skuId: s2.id, qtyBase: Math.round(140 * m), totalAmountInr: Math.round(140 * m * s2.unitPriceInr), paymentMode: 'upi', soldAtMs: now - 16 * h },
    { skuId: s3.id, qtyBase: Math.round(48 * m), totalAmountInr: Math.round(48 * m * s3.unitPriceInr), paymentMode: 'credit', soldAtMs: now - 26 * h },
    { skuId: s0.id, qtyBase: Math.round(52 * m), totalAmountInr: Math.round(52 * m * s0.unitPriceInr), paymentMode: 'upi', soldAtMs: now - 8 * day },
    { skuId: s1.id, qtyBase: Math.round(18 * m), totalAmountInr: Math.round(18 * m * s1.unitPriceInr), paymentMode: 'cash', soldAtMs: now - 9 * day },
    { skuId: s2.id, qtyBase: Math.round(110 * m), totalAmountInr: Math.round(110 * m * s2.unitPriceInr), paymentMode: 'credit', soldAtMs: now - 10 * day },
    { skuId: s0.id, qtyBase: Math.round(44 * m), totalAmountInr: Math.round(44 * m * s0.unitPriceInr), paymentMode: 'cash', soldAtMs: now - 15 * day },
    { skuId: s1.id, qtyBase: Math.round(16 * m), totalAmountInr: Math.round(16 * m * s1.unitPriceInr), paymentMode: 'upi', soldAtMs: now - 16 * day },
    { skuId: s3.id, qtyBase: Math.round(36 * m), totalAmountInr: Math.round(36 * m * s3.unitPriceInr), paymentMode: 'credit', soldAtMs: now - 18 * day },
    { skuId: s0.id, qtyBase: Math.round(38 * m), totalAmountInr: Math.round(38 * m * s0.unitPriceInr), paymentMode: 'upi', soldAtMs: now - 22 * day },
    { skuId: s1.id, qtyBase: Math.round(14 * m), totalAmountInr: Math.round(14 * m * s1.unitPriceInr), paymentMode: 'cash', soldAtMs: now - 24 * day },
  ];

  seedSales.forEach((sale, idx) => {
    const saleId = `${bp.shopId}_sale_${idx}`;
    if (!saleIdsExisting.has(saleId)) {
      batch.set(storeSubdocRef(accountUid, bp.shopId, 'sales_ledger', saleId), {
        ownerUid: accountUid,
        shop_id: bp.shopId,
        ...sale,
        createdAt: serverTimestamp(),
      });
      ops += 1;
    }
  });
  if (saleIdsExisting.size === 0) {
    ops += addSeedRollupsToBatch(batch, accountUid, bp.shopId, seedSales);
  }

  const sParle = bp.skus[2] || s0;
  const tx1Id = `${bp.shopId}_tx_seed_1`;
  const tx2Id = `${bp.shopId}_tx_seed_2`;
  if (!logIdsExisting.has(tx1Id)) {
    batch.set(storeSubdocRef(accountUid, bp.shopId, 'inventory_ledger', tx1Id), {
      ownerUid: accountUid,
      shop_id: bp.shopId,
      skuId: sParle.id,
      skuName: sParle.canonicalName,
      locationId: locMainId,
      locationName: 'Main Store',
      deltaQty: Number(sParle.unitMultipliers.carton || 12),
      spokenQty: 1,
      unit: 'carton',
      baseUnit: sParle.baseUnit,
      actionType: 'add',
      actorUid: accountUid,
      actorRole: 'owner',
      idempotencyKey: `seed_${bp.shopId}_tx_1`,
      syncedToSheet: false,
      createdAtMs: now - 90 * 1000,
      createdAt: serverTimestamp(),
    });
    ops += 1;
  }
  if (!logIdsExisting.has(tx2Id)) {
    batch.set(storeSubdocRef(accountUid, bp.shopId, 'inventory_ledger', tx2Id), {
      ownerUid: accountUid,
      shop_id: bp.shopId,
      skuId: s0.id,
      skuName: s0.canonicalName,
      locationId: locGodownId,
      locationName: 'Godown',
      deltaQty: 5 * Number(s0.unitMultipliers.carton || 12),
      spokenQty: 5,
      unit: 'carton',
      baseUnit: s0.baseUnit,
      actionType: 'add',
      actorUid: accountUid,
      actorRole: 'staff',
      idempotencyKey: `seed_${bp.shopId}_tx_2`,
      syncedToSheet: true,
      createdAtMs: now - 2 * h,
      createdAt: serverTimestamp(),
    });
    ops += 1;
  }

  const rec1Id = `${bp.shopId}_welcome`;
  const rec2Id = `${bp.shopId}_seed_rec_2`;
  if (!recIdsExisting.has(rec1Id)) {
    batch.set(storeSubdocRef(accountUid, bp.shopId, 'receipt_logs', rec1Id), {
      ownerUid: accountUid,
      shop_id: bp.shopId,
      channel: 'whatsapp_preview',
      recipient: bp.ownerPhone,
      messageText: `Munim Ji ready for ${bp.name} (${bp.city}). Owner PIN: 1234 · Staff PIN: 0000.`,
      createdAtMs: now - 120 * 1000,
      createdAt: serverTimestamp(),
    });
    ops += 1;
  }
  if (!recIdsExisting.has(rec2Id)) {
    batch.set(storeSubdocRef(accountUid, bp.shopId, 'receipt_logs', rec2Id), {
      ownerUid: accountUid,
      shop_id: bp.shopId,
      channel: 'whatsapp_preview',
      recipient: bp.parties[0]?.name || bp.ownerPhone,
      messageText: `Stock updated: +1 carton ${sParle.canonicalName} at Main Store.`,
      relatedTxId: tx1Id,
      createdAtMs: now - 90 * 1000,
      createdAt: serverTimestamp(),
    });
    ops += 1;
  }

  if (ops > 0) {
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `shops/${accountUid}/stores/${bp.shopId}`);
    }
  }
  return ops;
}

export async function ensureMultiShopSeeded(user: User): Promise<string> {
  const shopPath = `shops/${user.uid}`;
  const shopRef = doc(firestore, 'shops', user.uid);
  let snap;
  try {
    snap = await getDoc(shopRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, shopPath);
  }

  let activeShopId = 'shop_gupta';

  if (!snap.exists()) {
    const ownerPinHash = await sha256Hex('1234');
    const staffPinHash = await sha256Hex('0000');
    const displayName = user.displayName?.trim() || user.email?.split('@')[0] || 'Ramesh Gupta';
    const email = user.email || `${user.uid}@voicemunim.local`;

    try {
      await setDoc(shopRef, {
        ownerUid: user.uid,
        email,
        ownerName: displayName,
        activeShopId,
        name: 'Gupta Kirana & General Store',
        ownerPhone: '+919876543210',
        activeRole: 'owner',
        ownerPinHash,
        staffPinHash,
        morningBriefingTime: '09:30',
        eveningBriefingTime: '21:00',
        morningRoutineEnabled: true,
        eveningRoutineEnabled: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, shopPath);
    }
  } else {
    const data = snap.data();
    if (typeof data.activeShopId === 'string' && data.activeShopId.trim()) {
      activeShopId = data.activeShopId.trim();
    } else {
      try {
        await updateDoc(shopRef, { activeShopId, updatedAt: serverTimestamp() });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, shopPath);
      }
    }
  }

  // Ensure all 3 sample isolated stores exist
  const existingStores = await listAccountSubcollection<{ shop_id: string }>(user.uid, 'stores');
  const existingStoreIds = new Set(existingStores.map((s) => s.id));
  const blueprints = buildSeedStoreBlueprints();

  for (const bp of blueprints) {
    if (!existingStoreIds.has(bp.shopId)) {
      await seedSingleStore(user.uid, bp);
    }
  }

  if (!existingStoreIds.has(activeShopId) && !blueprints.some((b) => b.shopId === activeShopId)) {
    activeShopId = 'shop_gupta';
    try {
      await updateDoc(shopRef, { activeShopId, updatedAt: serverTimestamp() });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, shopPath);
    }
  }

  // Auto-repair active blueprint store if SKUs or initial Voice Logs are missing
  const activeBp = blueprints.find((b) => b.shopId === activeShopId);
  if (activeBp) {
    const [skuSample, logSample] = await Promise.all([
      listStoreSubcollection<{ id: string }>(user.uid, activeShopId, 'skus').catch(() => []),
      listStoreSubcollection<{ id: string }>(user.uid, activeShopId, 'inventory_ledger').catch(() => []),
    ]);
    if (skuSample.length === 0 || logSample.length === 0) {
      await repairOrLoadBlueprintStore(user.uid, activeBp, false);
    }
  }

  return activeShopId;
}

export async function loadAllSampleTestDataInFirestore(
  user: User,
  activeShopId = 'shop_gupta',
  currentShopName = 'Gupta Kirana & General Store'
): Promise<{ storesSeeded: number; itemsUpdated: number }> {
  await ensureMultiShopSeeded(user);
  const blueprints = buildSeedStoreBlueprints();
  let itemsUpdated = 0;
  for (const bp of blueprints) {
    itemsUpdated += await repairOrLoadBlueprintStore(user.uid, bp, true);
  }
  await seedAndLoadAdminState(user.uid, activeShopId, currentShopName, 2);
  return { storesSeeded: blueprints.length, itemsUpdated };
}

export async function switchRoleInFirestore(
  uid: string,
  targetRole: UserRole,
  pin: string,
  lang: AppLang = 'hi'
): Promise<void> {
  const lc = LEDGER_COPY[normalizeAppLang(lang)];
  const shopPath = `shops/${uid}`;
  const shopRef = doc(firestore, 'shops', uid);
  let snap;
  try {
    snap = await getDoc(shopRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, shopPath);
  }
  if (!snap.exists()) {
    throw new Error('Shop profile not initialized.');
  }
  const shopData = snap.data();
  if (targetRole === 'owner') {
    const hash = await sha256Hex(pin);
    if (hash !== shopData.ownerPinHash) {
      throw new Error(lc.invalidOwnerPin);
    }
  }
  try {
    await updateDoc(shopRef, { activeRole: targetRole, updatedAt: serverTimestamp() });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, shopPath);
  }
}

export async function updateShopPreferredLanguage(
  accountUid: string,
  shopId: string,
  preferredLanguage: AppLang
): Promise<void> {
  const cleanLang = normalizeAppLang(preferredLanguage);
  const storePath = `shops/${accountUid}/stores/${shopId}`;
  try {
    await updateDoc(storeDocRef(accountUid, shopId), {
      preferredLanguage: cleanLang,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, storePath);
  }
}

export async function updateStoreVoiceSettings(
  accountUid: string,
  shopId: string,
  input: {
    wakeWord: string;
    stopKeywords: string[];
    voiceName: HumanVoiceName;
  }
): Promise<{ wakeWord: string; stopKeywords: string[]; voiceName: HumanVoiceName }> {
  const cleanWake = (input.wakeWord || DEFAULT_WAKE_WORD).trim().slice(0, 40);
  const safeWake = cleanWake.length >= 2 ? cleanWake : DEFAULT_WAKE_WORD;
  const safeStops = Array.from(
    new Set(
      (input.stopKeywords || [])
        .map((s) => String(s || '').trim().slice(0, 40))
        .filter((s) => s.length >= 1)
    )
  ).slice(0, 10);
  const safeVoice: HumanVoiceName = (HUMAN_VOICE_NAMES as readonly string[]).includes(input.voiceName)
    ? input.voiceName
    : DEFAULT_HUMAN_VOICE;

  const storePath = `shops/${accountUid}/stores/${shopId}`;
  try {
    await updateDoc(storeDocRef(accountUid, shopId), {
      wakeWord: safeWake,
      stopKeywords: safeStops,
      voiceName: safeVoice,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, storePath);
  }
  return { wakeWord: safeWake, stopKeywords: safeStops, voiceName: safeVoice };
}

export async function switchActiveShop(uid: string, targetShopId: string): Promise<void> {
  const storeSnap = await getDoc(storeDocRef(uid, targetShopId));
  if (!storeSnap.exists()) {
    throw new Error('Selected shop does not exist.');
  }
  const shopPath = `shops/${uid}`;
  try {
    await updateDoc(doc(firestore, 'shops', uid), {
      activeShopId: targetShopId,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, shopPath);
  }

  // Keep admin_shops isCurrentShop synced cleanly if seeded
  const existingAdminShops = await listAccountSubcollection<{ isCurrentShop: boolean }>(
    uid,
    'admin_shops'
  );
  if (existingAdminShops.length > 0) {
    const batch = writeBatch(firestore);
    let dirty = false;
    for (const s of existingAdminShops) {
      const shouldBeCurrent = s.id === targetShopId;
      if (Boolean(s.isCurrentShop) !== shouldBeCurrent) {
        batch.update(doc(firestore, 'shops', uid, 'admin_shops', s.id), {
          isCurrentShop: shouldBeCurrent,
          updatedAt: serverTimestamp(),
        });
        dirty = true;
      }
    }
    if (dirty) {
      await batch.commit().catch(() => undefined);
    }
  }
}

export async function toggleRoutineInFirestore(
  uid: string,
  shopId: string,
  slot: 'morning' | 'evening',
  enabled: boolean
): Promise<void> {
  const storePath = `shops/${uid}/stores/${shopId}`;
  const ref = storeDocRef(uid, shopId);
  try {
    await updateDoc(
      ref,
      slot === 'morning'
        ? { morningRoutineEnabled: enabled, updatedAt: serverTimestamp() }
        : { eveningRoutineEnabled: enabled, updatedAt: serverTimestamp() }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, storePath);
  }
}

export async function saveSheetConnectionInFirestore(
  uid: string,
  shopId: string,
  sheetId: string,
  sheetTitle: string
): Promise<void> {
  const storePath = `shops/${uid}/stores/${shopId}`;
  const ref = storeDocRef(uid, shopId);
  try {
    await updateDoc(ref, { sheetId, sheetTitle, updatedAt: serverTimestamp() });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, storePath);
  }
}

export async function markLedgerSyncedInFirestore(
  uid: string,
  shopId: string,
  txIds: string[]
): Promise<void> {
  if (txIds.length === 0) return;
  const batch = writeBatch(firestore);
  for (const txId of txIds) {
    batch.update(storeSubdocRef(uid, shopId, 'inventory_ledger', txId), { syncedToSheet: true });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shops/${uid}/stores/${shopId}/inventory_ledger`);
  }
}

export async function getUnsyncedVoiceLogs(
  accountUid: string,
  shopId: string
): Promise<
  Array<{
    txId: string;
    createdAtIso: string;
    skuName: string;
    locationName: string;
    deltaQty: number;
    baseUnit: string;
    actionType: string;
    actorRole: string;
  }>
> {
  const allLogs = await listStoreSubcollection<{
    skuName: string;
    locationName: string;
    deltaQty: number;
    baseUnit: string;
    actionType: string;
    actorRole: string;
    syncedToSheet: boolean;
    createdAtMs: number;
    createdAt: unknown;
  }>(accountUid, shopId, 'inventory_ledger');

  return allLogs
    .filter((r) => !r.syncedToSheet)
    .sort((a, b) => Number(a.createdAtMs) - Number(b.createdAtMs))
    .map((r) => ({
      txId: r.id,
      createdAtIso: tsToIso(r.createdAt),
      skuName: r.skuName,
      locationName: r.locationName,
      deltaQty: Number(r.deltaQty),
      baseUnit: r.baseUnit,
      actionType: r.actionType,
      actorRole: r.actorRole,
    }));
}

function getMondayStartMs(now: Date): number {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const day = startOfToday.getDay();
  const diffToMon = (day + 6) % 7;
  return startOfToday.getTime() - diffToMon * 24 * 3600 * 1000;
}

export function computeShopAnalyticsReport(
  locs: Array<{ id: string; name: string; isDefault: boolean }>,
  skus: Array<{
    id: string;
    canonicalName: string;
    baseUnit: string;
    lowStockThreshold: number;
    unitPriceInr?: number;
  }>,
  balances: Array<{ skuId: string; locationId: string; baseQty: number }>,
  allSales: Array<{
    skuId: string;
    qtyBase: number;
    totalAmountInr: number;
    paymentMode: string;
    soldAtMs: number;
  }>
): AnalyticsReportDTO {
  const now = new Date();
  const weekMs = 7 * 24 * 3600 * 1000;
  const thisWeekStart = getMondayStartMs(now);

  const buckets: WeeklySalesPointDTO[] = [
    { weekLabel: 'Wk -3', totalSalesInr: 0, cashInr: 0, upiInr: 0, creditInr: 0 },
    { weekLabel: 'Wk -2', totalSalesInr: 0, cashInr: 0, upiInr: 0, creditInr: 0 },
    { weekLabel: 'Last Wk', totalSalesInr: 0, cashInr: 0, upiInr: 0, creditInr: 0 },
    { weekLabel: 'This Wk', totalSalesInr: 0, cashInr: 0, upiInr: 0, creditInr: 0 },
  ];

  let upiInr = 0;
  let cashInr = 0;
  let creditInr = 0;
  const skuSalesMap = new Map<string, { units: number; rev: number }>();

  for (const row of allSales) {
    const soldAtMs = Number(row.soldAtMs);
    const amt = Number(row.totalAmountInr) || 0;
    const qty = Number(row.qtyBase) || 0;

    // 4-week window filter
    const minWindowMs = thisWeekStart - 3 * weekMs;
    if (soldAtMs >= minWindowMs) {
      let bucketIdx = 3;
      if (soldAtMs < thisWeekStart - 2 * weekMs) bucketIdx = 0;
      else if (soldAtMs < thisWeekStart - weekMs) bucketIdx = 1;
      else if (soldAtMs < thisWeekStart) bucketIdx = 2;

      const b = buckets[bucketIdx];
      b.totalSalesInr += amt;
      if (row.paymentMode === 'cash') {
        b.cashInr += amt;
        cashInr += amt;
      } else if (row.paymentMode === 'upi') {
        b.upiInr += amt;
        upiInr += amt;
      } else {
        b.creditInr += amt;
        creditInr += amt;
      }

      const prev = skuSalesMap.get(row.skuId) || { units: 0, rev: 0 };
      prev.units += qty;
      prev.rev += amt;
      skuSalesMap.set(row.skuId, prev);
    }
  }

  const skuMap = new Map(skus.map((s) => [s.id, s]));
  const topFastMoving = Array.from(skuSalesMap.entries())
    .map(([skuId, stats]) => {
      const sku = skuMap.get(skuId);
      return {
        skuId,
        canonicalName: sku?.canonicalName || 'Item',
        unitsSold: stats.units,
        unitLabel: sku?.baseUnit || 'unit',
        revenueInr: Math.round(stats.rev),
      };
    })
    .sort((a, b) => b.revenueInr - a.revenueInr)
    .slice(0, 5);

  const balMap = new Map(balances.map((b) => [`${b.skuId}:${b.locationId}`, Number(b.baseQty)]));
  const sortedLocs = [...locs].sort(
    (a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name)
  );

  let inStock = 0;
  let low = 0;
  let critical = 0;

  const branchInventoryValues = sortedLocs.map((loc) => {
    let totalValueInr = 0;
    let totalUnits = 0;
    let skuCount = 0;

    for (const sku of skus) {
      const qty = balMap.get(`${sku.id}:${loc.id}`) ?? 0;
      const threshold = Number(sku.lowStockThreshold || 0);
      const st = computeStockStatus(qty, threshold);
      if (st === 'critical') critical += 1;
      else if (st === 'low') low += 1;
      else inStock += 1;

      if (qty > 0) skuCount += 1;
      totalUnits += qty;
      const price = typeof sku.unitPriceInr === 'number' && sku.unitPriceInr > 0 ? sku.unitPriceInr : 100;
      totalValueInr += qty * price;
    }

    return {
      locationId: loc.id,
      locationName: loc.name,
      totalValueInr: Math.round(totalValueInr),
      totalUnits,
      skuCount,
    };
  });

  const slowOrDeadStock: AnalyticsReportDTO['slowOrDeadStock'] = [];
  for (const sku of skus) {
    let totalBaseQty = 0;
    let hasCritical = false;
    let hasLow = false;
    const threshold = Number(sku.lowStockThreshold || 0);
    for (const loc of sortedLocs) {
      const qty = balMap.get(`${sku.id}:${loc.id}`) ?? 0;
      totalBaseQty += qty;
      const st = computeStockStatus(qty, threshold);
      if (st === 'critical') hasCritical = true;
      else if (st === 'low') hasLow = true;
    }
    const sold = skuSalesMap.get(sku.id);
    if (hasCritical) {
      slowOrDeadStock.push({
        skuId: sku.id,
        canonicalName: sku.canonicalName,
        totalBaseQty,
        baseUnit: sku.baseUnit,
        reason: 'critical_stock',
      });
    } else if (!sold || sold.units === 0) {
      slowOrDeadStock.push({
        skuId: sku.id,
        canonicalName: sku.canonicalName,
        totalBaseQty,
        baseUnit: sku.baseUnit,
        reason: 'zero_sales',
      });
    } else if (hasLow) {
      slowOrDeadStock.push({
        skuId: sku.id,
        canonicalName: sku.canonicalName,
        totalBaseQty,
        baseUnit: sku.baseUnit,
        reason: 'low_stock',
      });
    }
  }

  return {
    weeklyTrend: buckets,
    paymentModeSplit: {
      upiInr: Math.round(upiInr),
      cashInr: Math.round(cashInr),
      creditInr: Math.round(creditInr),
      totalInr: Math.round(upiInr + cashInr + creditInr),
    },
    topFastMoving,
    slowOrDeadStock: slowOrDeadStock.slice(0, 6),
    branchInventoryValues,
    stockHealthCounts: {
      inStock,
      low,
      critical,
      totalCells: inStock + low + critical,
    },
  };
}

export async function getAnalyticsReportTool(
  ctx: ClientExecContext,
  args: { section?: AnalyticsSection; locationQuery?: string | null }
): Promise<AnalyticsReportToolResultDTO> {
  const activeLang = normalizeAppLang(ctx.lang);
  const lc = LEDGER_COPY[activeLang];
  enforceRbac(ctx.role, 'get_analytics_report', activeLang);

  const rawSection = String(args.section || 'all');
  const section: AnalyticsSection = (ANALYTICS_SECTIONS as readonly string[]).includes(rawSection)
    ? (rawSection as AnalyticsSection)
    : 'all';
  const ownerUid = accountRootUid(ctx);

  if (ctx.role === 'delegate') {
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

    const [locs, allSkus, allBalances, summarySnap] = await Promise.all([
      listStoreSubcollection<{ name: string; isDefault: boolean }>(ownerUid, ctx.shopId, 'locations'),
      listStoreSubcollection<{
        canonicalName: string;
        baseUnit: string;
        lowStockThreshold: number;
      }>(ownerUid, ctx.shopId, 'skus'),
      listStoreSubcollection<{ skuId: string; locationId: string; baseQty: number }>(
        ownerUid,
        ctx.shopId,
        'stock_balances'
      ),
      getDoc(storeSubdocRef(ownerUid, ctx.shopId, 'delegate_report_summary', 'latest')).catch(() => null),
    ]);

    const sortedLocs = [...locs].sort(
      (a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name)
    );
    const balLookup = new Map(allBalances.map((b) => [`${b.skuId}:${b.locationId}`, Number(b.baseQty)]));

    let topFastMovingNames: string[] = [];
    let slowStockItems: Array<{
      skuId: string;
      canonicalName: string;
      reason: 'zero_sales' | 'low_stock' | 'critical_stock';
    }> = [];

    if (summarySnap && summarySnap.exists()) {
      const sumData = summarySnap.data() as {
        topFastMovingNames?: string[];
        slowStockItems?: Array<{
          skuId: string;
          canonicalName: string;
          reason: 'zero_sales' | 'low_stock' | 'critical_stock';
        }>;
      };
      topFastMovingNames = Array.isArray(sumData.topFastMovingNames) ? sumData.topFastMovingNames : [];
      slowStockItems = Array.isArray(sumData.slowStockItems) ? sumData.slowStockItems : [];
    } else {
      slowStockItems = allSkus
        .map((sku) => {
          const threshold = Number(sku.lowStockThreshold || 0);
          let hasCritical = false;
          let hasLow = false;
          for (const loc of sortedLocs) {
            const qty = balLookup.get(`${sku.id}:${loc.id}`) ?? 0;
            const st = computeStockStatus(qty, threshold);
            if (st === 'critical') hasCritical = true;
            else if (st === 'low') hasLow = true;
          }
          if (!hasCritical && !hasLow) return null;
          return {
            skuId: sku.id,
            canonicalName: sku.canonicalName,
            reason: (hasCritical ? 'critical_stock' : 'low_stock') as 'critical_stock' | 'low_stock',
          };
        })
        .filter((x): x is { skuId: string; canonicalName: string; reason: 'critical_stock' | 'low_stock' } => Boolean(x))
        .slice(0, 6);
    }

    const redactedReport = redactAnalyticsForDelegate({
      weeklyTrend: [],
      paymentModeSplit: { upiInr: 0, cashInr: 0, creditInr: 0, totalInr: 0 },
      topFastMoving: topFastMovingNames.map((name, idx) => ({
        skuId: `top_${idx}`,
        canonicalName: name,
        unitsSold: null,
        unitLabel: '',
        revenueInr: null,
      })),
      slowOrDeadStock: slowStockItems.map((s) => ({
        skuId: s.skuId,
        canonicalName: s.canonicalName,
        totalBaseQty: null,
        baseUnit: '',
        reason: s.reason,
      })),
      branchInventoryValues: [],
      stockHealthCounts: { inStock: 0, low: 0, critical: 0, totalCells: 0 },
    });

    return {
      section,
      locationFilter: null,
      isDelegateRedacted: true,
      report: redactedReport,
      timeSaved: null,
    };
  }

  const [locs, allSkus, allBalances, allSales] = await Promise.all([
    listStoreSubcollection<{ name: string; isDefault: boolean }>(ownerUid, ctx.shopId, 'locations'),
    listStoreSubcollection<{
      canonicalName: string;
      baseUnit: string;
      lowStockThreshold: number;
      unitPriceInr?: number;
    }>(ownerUid, ctx.shopId, 'skus'),
    listStoreSubcollection<{ skuId: string; locationId: string; baseQty: number }>(
      ownerUid,
      ctx.shopId,
      'stock_balances'
    ),
    listStoreSubcollection<{
      skuId: string;
      qtyBase: number;
      totalAmountInr: number;
      paymentMode: string;
      soldAtMs: number;
    }>(ownerUid, ctx.shopId, 'sales_ledger').catch(() => []),
  ]);

  const rawReport = computeShopAnalyticsReport(
    locs,
    allSkus,
    allBalances,
    allSales.map((s) => ({
      skuId: s.skuId,
      qtyBase: Number(s.qtyBase),
      totalAmountInr: Number(s.totalAmountInr),
      paymentMode: s.paymentMode,
      soldAtMs: Number(s.soldAtMs),
    }))
  );

  const locationQuery = typeof args.locationQuery === 'string' ? args.locationQuery.trim() : '';
  const matchedLoc = locationQuery ? resolveBranchPure(locs, locationQuery) : null;
  const report: AnalyticsReportDTO = matchedLoc
    ? {
        ...rawReport,
        branchInventoryValues: rawReport.branchInventoryValues.filter(
          (b) => b.locationId === matchedLoc.id
        ),
      }
    : rawReport;

  return {
    section,
    locationFilter: matchedLoc ? matchedLoc.name : null,
    isDelegateRedacted: false,
    report,
    timeSaved: ctx.timeSavedSummary ?? null,
  };
}

export async function getSalesSummaryTool(
  ctx: ClientExecContext,
  args: {
    period?: 'today' | 'this_week' | 'this_month' | 'custom';
    rangeUnit?: 'day' | 'week' | 'month';
    rangeCount?: number;
    comparePrevious?: boolean;
  }
): Promise<SalesSummaryDTO> {
  const lang = normalizeAppLang(ctx.lang);
  const lc = LEDGER_COPY[lang];
  enforceRbac(ctx.role, 'get_sales_summary', lang);
  const period = args.period ?? 'this_week';
  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  const unit: RollupPeriodType =
    args.rangeUnit === 'day'
      ? 'daily'
      : args.rangeUnit === 'month'
      ? 'monthly'
      : args.rangeUnit === 'week'
      ? 'weekly'
      : period === 'today'
      ? 'daily'
      : period === 'this_month'
      ? 'monthly'
      : 'weekly';
  const rangeCount = Math.max(1, Math.min(12, Math.round(args.rangeCount ?? 1)));

  // Fast path: multi-period lookup reads pre-aggregated sales_rollups first
  if (rangeCount > 1) {
    const seeds = generatePeriodSeeds(unit, rangeCount, lang, now.getTime());
    const rollupDocs = await listStoreSubcollection<{
      periodType: RollupPeriodType;
      periodKey: string;
      startMs: number;
      endMs: number;
      totalSalesInr: number;
      cashInr: number;
      upiInr: number;
      creditInr: number;
      transactionCount: number;
    }>(ctx.uid, ctx.shopId, 'sales_rollups').catch(() => []);

    let periodBuckets: SalesPeriodBucketDTO[];
    if (rollupDocs.length > 0) {
      const byKey = new Map(rollupDocs.map((r) => [r.periodKey || r.id, r]));
      periodBuckets = seeds.map((seed) => {
        const hit = byKey.get(seed.periodKey);
        return {
          periodKey: seed.periodKey,
          label: seed.label,
          startDate: seed.startDate,
          endDate: seed.endDate,
          totalSalesInr: Number(hit?.totalSalesInr || 0),
          cashInr: Number(hit?.cashInr || 0),
          upiInr: Number(hit?.upiInr || 0),
          creditInr: Number(hit?.creditInr || 0),
          transactionCount: Number(hit?.transactionCount || 0),
        };
      });
    } else {
      const allSales = await listStoreSubcollection<{
        skuId: string;
        qtyBase: number;
        totalAmountInr: number;
        paymentMode: string;
        soldAtMs: number;
      }>(ctx.uid, ctx.shopId, 'sales_ledger');
      periodBuckets = buildPeriodBucketsFromRows(seeds, allSales);
      if (allSales.length > 0) {
        enqueueDeferredLedgerWrite({
          label: `backfill_rollups_${ctx.shopId}`,
          run: () => upsertSalesRollupsIncrement(ctx.uid, ctx.shopId, allSales, true),
        });
      }
    }

    const formatted = formatStructuredPeriodSummary(periodBuckets, unit, lang);
    const cashInr = periodBuckets.reduce((s, b) => s + b.cashInr, 0);
    const upiInr = periodBuckets.reduce((s, b) => s + b.upiInr, 0);
    const creditInr = periodBuckets.reduce((s, b) => s + b.creditInr, 0);
    const totalSalesInr = formatted.totalSalesInr;
    const transactionCount = periodBuckets.reduce((s, b) => s + b.transactionCount, 0);
    const cashPct = totalSalesInr > 0 ? Number(((cashInr / totalSalesInr) * 100).toFixed(1)) : 0;
    const upiPct = totalSalesInr > 0 ? Number(((upiInr / totalSalesInr) * 100).toFixed(1)) : 0;
    const oldest = seeds[seeds.length - 1];
    const newest = seeds[0];

    return {
      periodLabel: `${rangeCount} ${unit === 'daily' ? 'days' : unit === 'monthly' ? 'months' : 'weeks'}`,
      startDate: oldest?.startDate || now.toISOString().slice(0, 10),
      endDate: newest?.endDate || now.toISOString().slice(0, 10),
      totalSalesInr,
      previousPeriodSalesInr: null,
      changePct: null,
      transactionCount,
      paymentSplit: { cashInr, upiInr, creditInr, cashPct, upiPct },
      topMovingSkus: [],
      periods: periodBuckets,
      collapsedSummaryText: formatted.collapsedSummaryText,
    };
  }

  let curStart = new Date(startOfToday);
  let prevStart = new Date(startOfToday);
  let prevEnd = new Date(startOfToday);
  let periodLabel = lc.periodThisWeek;

  if (period === 'today') {
    periodLabel = lc.periodToday;
    prevStart = new Date(startOfToday.getTime() - 24 * 3600 * 1000);
    prevEnd = curStart;
  } else if (period === 'this_month') {
    periodLabel = lc.periodThisMonth;
    curStart = new Date(now.getFullYear(), now.getMonth(), 1);
    prevEnd = curStart;
    prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  } else {
    curStart = new Date(getMondayStartMs(now));
    prevEnd = curStart;
    prevStart = new Date(curStart.getTime() - 7 * 24 * 3600 * 1000);
  }

  const rollupKeysNow = buildRollupKeysForTimestamp(now.getTime());
  const rollupKeysPrev = buildRollupKeysForTimestamp(prevStart.getTime());
  const curRollupKey =
    period === 'today'
      ? rollupKeysNow.dayKey
      : period === 'this_month'
      ? rollupKeysNow.monthKey
      : rollupKeysNow.weekKey;
  const prevRollupKey =
    period === 'today'
      ? rollupKeysPrev.dayKey
      : period === 'this_month'
      ? rollupKeysPrev.monthKey
      : rollupKeysPrev.weekKey;

  const [curRollupSnap, prevRollupSnap, allSales, shopSkus] = await Promise.all([
    getDoc(storeSubdocRef(ctx.uid, ctx.shopId, 'sales_rollups', curRollupKey)).catch(() => null),
    args.comparePrevious !== false
      ? getDoc(storeSubdocRef(ctx.uid, ctx.shopId, 'sales_rollups', prevRollupKey)).catch(() => null)
      : Promise.resolve(null),
    listStoreSubcollection<{
      skuId: string;
      qtyBase: number;
      totalAmountInr: number;
      paymentMode: string;
      soldAtMs: number;
    }>(ctx.uid, ctx.shopId, 'sales_ledger'),
    listStoreSubcollection<{
      canonicalName: string;
      baseUnit: string;
    }>(ctx.uid, ctx.shopId, 'skus'),
  ]);
  const skuMap = new Map(shopSkus.map((s) => [s.id, s]));

  let totalSalesInr = 0;
  let cashInr = 0;
  let upiInr = 0;
  let creditInr = 0;
  let transactionCount = 0;
  let previousPeriodSalesInr = 0;
  const skuTotals = new Map<string, { units: number; rev: number }>();

  const curStartMs = curStart.getTime();
  const prevStartMs = prevStart.getTime();
  const prevEndMs = prevEnd.getTime();
  const nowMs = now.getTime();

  const useRollupTotals = Boolean(curRollupSnap && curRollupSnap.exists());
  if (useRollupTotals) {
    const d = curRollupSnap!.data()!;
    totalSalesInr = Number(d.totalSalesInr || 0);
    cashInr = Number(d.cashInr || 0);
    upiInr = Number(d.upiInr || 0);
    creditInr = Number(d.creditInr || 0);
    transactionCount = Number(d.transactionCount || 0);
    if (prevRollupSnap && prevRollupSnap.exists()) {
      previousPeriodSalesInr = Number(prevRollupSnap.data()!.totalSalesInr || 0);
    }
  }

  for (const row of allSales) {
    const amt = Number(row.totalAmountInr);
    const soldAtMs = Number(row.soldAtMs);
    if (soldAtMs >= curStartMs && soldAtMs <= nowMs) {
      if (!useRollupTotals) {
        totalSalesInr += amt;
        transactionCount += 1;
        if (row.paymentMode === 'cash') cashInr += amt;
        else if (row.paymentMode === 'upi') upiInr += amt;
        else creditInr += amt;
      }
      const cur = skuTotals.get(row.skuId) || { units: 0, rev: 0 };
      cur.units += Number(row.qtyBase);
      cur.rev += amt;
      skuTotals.set(row.skuId, cur);
    } else if (!useRollupTotals && soldAtMs >= prevStartMs && soldAtMs < prevEndMs) {
      previousPeriodSalesInr += amt;
    }
  }

  if (!useRollupTotals && allSales.length > 0) {
    enqueueDeferredLedgerWrite({
      label: `backfill_rollups_${ctx.shopId}`,
      run: () => upsertSalesRollupsIncrement(ctx.uid, ctx.shopId, allSales, true),
    });
  }

  const cashPct = totalSalesInr > 0 ? Number(((cashInr / totalSalesInr) * 100).toFixed(1)) : 0;
  const upiPct = totalSalesInr > 0 ? Number(((upiInr / totalSalesInr) * 100).toFixed(1)) : 0;
  const changePct =
    args.comparePrevious !== false && previousPeriodSalesInr > 0
      ? Number((((totalSalesInr - previousPeriodSalesInr) / previousPeriodSalesInr) * 100).toFixed(1))
      : null;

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
    previousPeriodSalesInr: args.comparePrevious !== false ? previousPeriodSalesInr : null,
    changePct,
    transactionCount,
    paymentSplit: { cashInr, upiInr, creditInr, cashPct, upiPct },
    topMovingSkus,
  };
}

export async function getCashflowBriefingTool(
  ctx: ClientExecContext,
  args: { payableHorizonHours?: number; maxItemsPerSection?: number }
): Promise<CashflowBriefingDTO> {
  enforceRbac(ctx.role, 'get_cashflow_briefing', normalizeAppLang(ctx.lang));
  const horizonHours = args.payableHorizonHours ?? 48;
  const maxItems = args.maxItemsPerSection ?? 10;
  const todayStr = new Date().toISOString().slice(0, 10);
  const horizonStr = new Date(Date.now() + horizonHours * 3600 * 1000).toISOString().slice(0, 10);

  const [shopParties, openLedger] = await Promise.all([
    listStoreSubcollection<{
      name: string;
      phone?: string;
      currentBalanceInr: number;
    }>(ctx.uid, ctx.shopId, 'parties'),
    listStoreSubcollection<{
      partyId?: string;
      partyName: string;
      entryType: string;
      category: string;
      amountInr: number;
      dueDate?: string;
      status: string;
    }>(ctx.uid, ctx.shopId, 'cashflow_ledger'),
  ]);

  const earliestDueByParty = new Map<string, string>();
  for (const row of openLedger) {
    if (row.entryType === 'receivable' && row.status === 'open' && row.partyId && row.dueDate) {
      const prev = earliestDueByParty.get(row.partyId);
      if (!prev || row.dueDate < prev) earliestDueByParty.set(row.partyId, row.dueDate);
    }
  }

  const todayMs = new Date(todayStr).getTime();
  const overdueReceivables = shopParties
    .filter((p) => Number(p.currentBalanceInr) > 0)
    .map((p) => {
      const earliest = earliestDueByParty.get(p.id) || todayStr;
      const diffDays = Math.max(0, Math.floor((todayMs - new Date(earliest).getTime()) / (24 * 3600 * 1000)));
      return {
        partyId: p.id,
        partyName: p.name,
        phone: p.phone || null,
        amountDueInr: Number(p.currentBalanceInr),
        earliestDueDate: earliest,
        overdueDays: diffDays,
      };
    })
    .filter((r) => r.earliestDueDate <= todayStr)
    .sort((a, b) => b.amountDueInr - a.amountDueInr)
    .slice(0, maxItems);

  const upcomingPayables = openLedger
    .filter((r) => r.entryType === 'payable' && r.status === 'open' && r.dueDate && r.dueDate <= horizonStr)
    .map((p) => {
      const dueMs = new Date(p.dueDate!).getTime();
      const hoursUntilDue = Math.max(0, Math.round((dueMs - todayMs) / (3600 * 1000)));
      return {
        entryId: p.id,
        partyName: p.partyName,
        category: p.category,
        amountDueInr: Number(p.amountInr),
        dueDate: p.dueDate!,
        hoursUntilDue,
      };
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, maxItems);

  return {
    asOf: new Date().toISOString(),
    totalOverdueReceivablesInr: overdueReceivables.reduce((s, x) => s + x.amountDueInr, 0),
    totalUpcomingPayablesInr: upcomingPayables.reduce((s, x) => s + x.amountDueInr, 0),
    overdueReceivables,
    upcomingPayables,
  };
}

export async function triggerRoutinePreviewInFirestore(ctx: ClientExecContext, slot: 'morning' | 'evening') {
  const lang = normalizeAppLang(ctx.lang);
  const lc = LEDGER_COPY[lang];
  const briefing = await getCashflowBriefingTool(ctx, {});
  const label = slot === 'evening' ? lc.routineEveningLabel : lc.routineMorningLabel;
  const topCustomer = briefing.overdueReceivables[0];
  const message = lc.routineBriefingMsg(
    label,
    briefing.totalOverdueReceivablesInr,
    topCustomer ? topCustomer.partyName : null,
    topCustomer ? topCustomer.amountDueInr : null,
    briefing.totalUpcomingPayablesInr
  );

  try {
    await setDoc(storeSubdocRef(ctx.uid, ctx.shopId, 'receipt_logs', crypto.randomUUID()), {
      ownerUid: ctx.uid,
      shop_id: ctx.shopId,
      channel: 'routine_briefing',
      recipient: 'Shop Owner',
      messageText: message,
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `shops/${ctx.uid}/stores/${ctx.shopId}/receipt_logs`);
  }
  return message;
}

export async function resolveActiveDelegateMembership(delegateUid: string): Promise<ActiveDelegationSessionDTO | null> {
  if (!isDelegationEnabled() || !delegateUid) return null;
  const memRef = doc(firestore, 'delegate_memberships', delegateUid);
  let snap;
  try {
    snap = await getDoc(memRef);
  } catch {
    return null;
  }
  if (!snap || !snap.exists()) return null;
  const d = snap.data() as {
    grantId: string;
    inviteCode: string;
    ownerUid: string;
    shopId: string;
    shopName: string;
    delegateName: string;
    delegateEmail: string;
    expiresAtMs: number;
    status: DelegationGrantStatus;
  };
  const expired = isGrantExpired({ status: d.status, expiresAtMs: Number(d.expiresAtMs) });
  return {
    grantId: d.grantId,
    inviteCode: d.inviteCode,
    ownerUid: d.ownerUid,
    shopId: d.shopId,
    shopName: d.shopName,
    delegateName: d.delegateName,
    delegateEmail: d.delegateEmail,
    expiresAtMs: Number(d.expiresAtMs),
    status: d.status === 'revoked' ? 'revoked' : expired ? 'expired' : 'active',
  };
}

function toDelegationGrantDTO(
  id: string,
  d: {
    inviteCode: string;
    ownerUid: string;
    ownerName: string;
    shop_id: string;
    shopName: string;
    delegateName: string;
    scopeNote: string;
    delegateUid?: string;
    delegateEmail?: string;
    durationHours: number;
    status: DelegationGrantStatus;
    expiresAtMs: number;
    claimedAtMs?: number;
    revokedAtMs?: number;
    createdAt: unknown;
  }
): DelegationGrantDTO {
  const expired =
    (d.status === 'active' || d.status === 'pending_claim') && Date.now() >= Number(d.expiresAtMs);
  return {
    id,
    inviteCode: d.inviteCode,
    ownerUid: d.ownerUid,
    ownerName: d.ownerName,
    shopId: d.shop_id,
    shopName: d.shopName,
    delegateName: d.delegateName,
    scopeNote: d.scopeNote || '',
    delegateUid: d.delegateUid || null,
    delegateEmail: d.delegateEmail || null,
    durationHours: Number(d.durationHours),
    status: d.status === 'revoked' ? 'revoked' : expired ? 'expired' : d.status,
    expiresAtMs: Number(d.expiresAtMs),
    claimedAtMs: typeof d.claimedAtMs === 'number' ? d.claimedAtMs : null,
    revokedAtMs: typeof d.revokedAtMs === 'number' ? d.revokedAtMs : null,
    createdAt: tsToIso(d.createdAt),
  };
}

function toDelegationProposalDTO(
  id: string,
  d: {
    ownerUid: string;
    shop_id: string;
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
    saleAmountInr?: number;
    paymentMode?: 'cash' | 'upi' | 'credit';
    status: DelegationProposalStatus;
    createdAtMs: number;
    reviewedAtMs?: number;
    reviewedByUid?: string;
    appliedTxId?: string;
    rejectionReason?: string;
    createdAt: unknown;
  }
): DelegationProposalDTO {
  return {
    id,
    ownerUid: d.ownerUid,
    shopId: d.shop_id,
    grantId: d.grantId,
    delegateUid: d.delegateUid,
    delegateName: d.delegateName,
    delegateEmail: d.delegateEmail,
    actionKind: d.actionKind,
    summaryText: d.summaryText,
    skuId: d.skuId,
    skuName: d.skuName,
    locationId: d.locationId,
    locationName: d.locationName,
    spokenQty: Number(d.spokenQty),
    unit: d.unit,
    baseDeltaQty: Number(d.baseDeltaQty),
    saleAmountInr: typeof d.saleAmountInr === 'number' ? d.saleAmountInr : null,
    paymentMode: d.paymentMode || null,
    status: d.status,
    createdAtMs: Number(d.createdAtMs),
    createdAt: tsToIso(d.createdAt),
    reviewedAtMs: typeof d.reviewedAtMs === 'number' ? d.reviewedAtMs : null,
    reviewedAt: typeof d.reviewedAtMs === 'number' ? new Date(d.reviewedAtMs).toISOString() : null,
    reviewedByUid: d.reviewedByUid || null,
    appliedTxId: d.appliedTxId || null,
    rejectionReason: d.rejectionReason || null,
  };
}

export async function syncDelegateReportSummary(
  ownerUid: string,
  shopId: string,
  report: AnalyticsReportDTO
): Promise<void> {
  if (!isDelegationEnabled()) return;
  const summaryRef = storeSubdocRef(ownerUid, shopId, 'delegate_report_summary', 'latest');
  const payload = {
    ownerUid,
    shop_id: shopId,
    topFastMovingNames: report.topFastMoving.slice(0, 10).map((t) => t.canonicalName.slice(0, 150)),
    slowStockItems: report.slowOrDeadStock.slice(0, 20).map((s) => ({
      skuId: s.skuId,
      canonicalName: s.canonicalName.slice(0, 150),
      reason: s.reason,
    })),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(summaryRef, payload);
  } catch (err) {
    console.warn('syncDelegateReportSummary warning:', err);
  }
}

async function loadDelegateBootstrap(
  user: User,
  session: ActiveDelegationSessionDTO,
  preferredLangHint?: AppLang
): Promise<ShopBootstrapDTO> {
  const { ownerUid, shopId } = session;
  const isActive = session.status === 'active';

  if (!isActive) {
    const emptyAnalytics: AnalyticsReportDTO = redactAnalyticsForDelegate({
      weeklyTrend: [],
      paymentModeSplit: { upiInr: 0, cashInr: 0, creditInr: 0, totalInr: 0 },
      topFastMoving: [],
      slowOrDeadStock: [],
      branchInventoryValues: [],
      stockHealthCounts: { inStock: 0, low: 0, critical: 0, totalCells: 0 },
    });
    return {
      shop: {
        id: shopId,
        name: session.shopName,
        city: 'India',
        ownerPhone: '',
        sheetId: null,
        sheetTitle: null,
        morningBriefingTime: '09:30',
        eveningBriefingTime: '21:00',
        morningRoutineEnabled: false,
        eveningRoutineEnabled: false,
        adminStatus: 'active',
        preferredLanguage: preferredLangHint || 'hi',
        wakeWord: DEFAULT_WAKE_WORD,
        stopKeywords: [],
        voiceName: DEFAULT_HUMAN_VOICE,
      },
      user: {
        uid: user.uid,
        email: user.email || session.delegateEmail,
        name: session.delegateName || user.displayName || 'Delegate',
        activeRole: 'delegate',
      },
      availableShops: [
        {
          shopId,
          name: session.shopName,
          city: 'India',
          planTier: 'starter',
          status: 'active',
          isSeeded: true,
        },
      ],
      locations: [],
      skus: [],
      parties: [],
      salesSummary: null,
      cashflowBriefing: null,
      analyticsReport: emptyAnalytics,
      voiceLogs: [],
      receiptLogs: [],
      pendingConfirmation: null,
      unsyncedCount: 0,
      delegationSession: session,
      delegationGrants: [],
      delegationProposals: [],
    };
  }

  const [storeSnap, locs, allSkus, allBalances, summarySnap, ownProposalsSnap] = await Promise.all([
    getDoc(storeDocRef(ownerUid, shopId)).catch((err) =>
      handleFirestoreError(err, OperationType.GET, `shops/${ownerUid}/stores/${shopId}`)
    ),
    listStoreSubcollection<{ name: string; isDefault: boolean }>(ownerUid, shopId, 'locations'),
    listStoreSubcollection<{
      canonicalName: string;
      aliases: string[];
      baseUnit: string;
      unitMultipliers: Record<string, number>;
      lowStockThreshold: number;
      unitPriceInr?: number;
    }>(ownerUid, shopId, 'skus'),
    listStoreSubcollection<{ skuId: string; locationId: string; baseQty: number }>(
      ownerUid,
      shopId,
      'stock_balances'
    ),
    getDoc(storeSubdocRef(ownerUid, shopId, 'delegate_report_summary', 'latest')).catch(() => null),
    getDocs(
      query(
        collection(firestore, 'shops', ownerUid, 'stores', shopId, 'delegation_proposals'),
        where('ownerUid', '==', ownerUid),
        where('shop_id', '==', shopId),
        where('delegateUid', '==', user.uid)
      )
    ).catch(() => null),
  ]);

  const storeData = storeSnap.exists() ? (storeSnap.data() as Record<string, unknown>) : {};
  const savedStoreLang = isValidAppLang(storeData.preferredLanguage) ? storeData.preferredLanguage : null;
  const sortedLocs = [...locs].sort(
    (a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name)
  );
  const balLookup = new Map(allBalances.map((b) => [`${b.skuId}:${b.locationId}`, Number(b.baseQty)]));

  const skuDtos: StockSkuDTO[] = allSkus
    .sort((a, b) => a.canonicalName.localeCompare(b.canonicalName))
    .map((sku) => {
      const threshold = Number(sku.lowStockThreshold);
      let totalBaseQty = 0;
      const cells = sortedLocs.map((loc) => {
        const qty = balLookup.get(`${sku.id}:${loc.id}`) ?? 0;
        totalBaseQty += qty;
        return {
          locationId: loc.id,
          locationName: loc.name,
          baseQty: qty,
          status: computeStockStatus(qty, threshold),
        };
      });
      return {
        id: sku.id,
        canonicalName: sku.canonicalName,
        aliases: sku.aliases || [],
        baseUnit: sku.baseUnit,
        unitMultipliers: sku.unitMultipliers || {},
        lowStockThreshold: threshold,
        unitPriceInr: null,
        totalBaseQty,
        locations: cells,
      };
    });

  let topFastMovingNames: string[] = [];
  let slowStockItems: Array<{ skuId: string; canonicalName: string; reason: 'zero_sales' | 'low_stock' | 'critical_stock' }> = [];
  if (summarySnap && summarySnap.exists()) {
    const sumData = summarySnap.data() as {
      topFastMovingNames?: string[];
      slowStockItems?: Array<{ skuId: string; canonicalName: string; reason: 'zero_sales' | 'low_stock' | 'critical_stock' }>;
    };
    topFastMovingNames = Array.isArray(sumData.topFastMovingNames) ? sumData.topFastMovingNames : [];
    slowStockItems = Array.isArray(sumData.slowStockItems) ? sumData.slowStockItems : [];
  } else {
    slowStockItems = skuDtos
      .filter((s) => s.locations.some((l) => l.status === 'critical' || l.status === 'low'))
      .slice(0, 6)
      .map((s) => ({
        skuId: s.id,
        canonicalName: s.canonicalName,
        reason: s.locations.some((l) => l.status === 'critical') ? 'critical_stock' : 'low_stock',
      }));
  }

  const analyticsReport: AnalyticsReportDTO = redactAnalyticsForDelegate({
    weeklyTrend: [],
    paymentModeSplit: { upiInr: 0, cashInr: 0, creditInr: 0, totalInr: 0 },
    topFastMoving: topFastMovingNames.map((name, idx) => ({
      skuId: `top_${idx}`,
      canonicalName: name,
      unitsSold: null,
      unitLabel: '',
      revenueInr: null,
    })),
    slowOrDeadStock: slowStockItems.map((s) => ({
      skuId: s.skuId,
      canonicalName: s.canonicalName,
      totalBaseQty: null,
      baseUnit: '',
      reason: s.reason,
    })),
    branchInventoryValues: [],
    stockHealthCounts: { inStock: 0, low: 0, critical: 0, totalCells: 0 },
  });

  const ownProposals: DelegationProposalDTO[] = ownProposalsSnap
    ? ownProposalsSnap.docs
        .map((d) => toDelegationProposalDTO(d.id, d.data() as Parameters<typeof toDelegationProposalDTO>[1]))
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
    : [];

  return {
    shop: {
      id: shopId,
      name: String(storeData.name || session.shopName),
      city: storeData.city ? String(storeData.city) : 'India',
      ownerPhone: '',
      sheetId: null,
      sheetTitle: null,
      morningBriefingTime: '09:30',
      eveningBriefingTime: '21:00',
      morningRoutineEnabled: false,
      eveningRoutineEnabled: false,
      adminStatus: 'active',
      preferredLanguage: savedStoreLang || preferredLangHint || 'hi',
      wakeWord:
        typeof storeData.wakeWord === 'string' && storeData.wakeWord.trim().length >= 2
          ? storeData.wakeWord.trim()
          : DEFAULT_WAKE_WORD,
      stopKeywords: Array.isArray(storeData.stopKeywords)
        ? storeData.stopKeywords.filter((s): s is string => typeof s === 'string').slice(0, 10)
        : [],
      voiceName: (HUMAN_VOICE_NAMES as readonly string[]).includes(String(storeData.voiceName))
        ? (storeData.voiceName as HumanVoiceName)
        : DEFAULT_HUMAN_VOICE,
    },
    user: {
      uid: user.uid,
      email: user.email || session.delegateEmail,
      name: session.delegateName || user.displayName || 'Delegate',
      activeRole: 'delegate',
    },
    availableShops: [
      {
        shopId,
        name: String(storeData.name || session.shopName),
        city: storeData.city ? String(storeData.city) : 'India',
        planTier: 'starter',
        status: 'active',
        isSeeded: true,
      },
    ],
    locations: sortedLocs.map((l) => ({ id: l.id, name: l.name, isDefault: Boolean(l.isDefault) })),
    skus: skuDtos,
    parties: [],
    salesSummary: null,
    cashflowBriefing: null,
    analyticsReport,
    voiceLogs: [],
    receiptLogs: [],
    pendingConfirmation: null,
    unsyncedCount: 0,
    delegationSession: session,
    delegationGrants: [],
    delegationProposals: ownProposals,
  };
}

export async function loadShopBootstrap(user: User, preferredLangHint?: AppLang): Promise<ShopBootstrapDTO> {
  if (isDelegationEnabled()) {
    const delegateSession = await resolveActiveDelegateMembership(user.uid);
    if (delegateSession) {
      if (delegateSession.status === 'active') {
        return loadDelegateBootstrap(user, delegateSession, preferredLangHint);
      }
      const ownAccountSnap = await getDoc(doc(firestore, 'shops', user.uid)).catch(() => null);
      if (!ownAccountSnap || !ownAccountSnap.exists()) {
        return loadDelegateBootstrap(user, delegateSession, preferredLangHint);
      }
    }
  }

  const activeShopId = await ensureMultiShopSeeded(user);
  const accountRef = doc(firestore, 'shops', user.uid);
  const activeStoreRef = storeDocRef(user.uid, activeShopId);

  const [accountSnap, activeStoreSnap, allStoresList, adminShopsList] = await Promise.all([
    getDoc(accountRef).catch((err) => handleFirestoreError(err, OperationType.GET, `shops/${user.uid}`)),
    getDoc(activeStoreRef).catch((err) =>
      handleFirestoreError(err, OperationType.GET, `shops/${user.uid}/stores/${activeShopId}`)
    ),
    listAccountSubcollection<{
      name: string;
      city: string;
      isSeeded: boolean;
    }>(user.uid, 'stores'),
    listAccountSubcollection<{
      planTier: AdminPlanTier;
      status: AdminShopStatus;
    }>(user.uid, 'admin_shops').catch(() => []),
  ]);

  const accountData = accountSnap.data()!;
  const storeData = activeStoreSnap.exists() ? activeStoreSnap.data()! : accountData;
  const savedStoreLang = isValidAppLang(storeData.preferredLanguage) ? storeData.preferredLanguage : null;
  const activeRole: UserRole = accountData.activeRole === 'staff' ? 'staff' : 'owner';
  const ctx: ClientExecContext = {
    shopId: activeShopId,
    uid: user.uid,
    role: activeRole,
    lang: savedStoreLang || preferredLangHint || 'hi',
    source: 'ui',
  };

  const [
    locs,
    allSkus,
    allBalances,
    allParties,
    allCashflow,
    allSales,
    allRawLogs,
    allRawReceipts,
    allRawPending,
    rawDelegationGrants,
    rawDelegationProposals,
  ] = await Promise.all([
    listStoreSubcollection<{ name: string; isDefault: boolean }>(user.uid, activeShopId, 'locations'),
    listStoreSubcollection<{
      canonicalName: string;
      aliases: string[];
      baseUnit: string;
      unitMultipliers: Record<string, number>;
      lowStockThreshold: number;
      unitPriceInr?: number;
      createdAt?: unknown;
    }>(user.uid, activeShopId, 'skus'),
    listStoreSubcollection<{ skuId: string; locationId: string; baseQty: number }>(
      user.uid,
      activeShopId,
      'stock_balances'
    ),
    listStoreSubcollection<{
      name: string;
      partyType: string;
      phone?: string;
      currentBalanceInr: number;
    }>(user.uid, activeShopId, 'parties'),
    listStoreSubcollection<{
      partyId?: string;
      entryType: string;
      dueDate?: string;
      status: string;
    }>(user.uid, activeShopId, 'cashflow_ledger'),
    listStoreSubcollection<{
      skuId: string;
      qtyBase: number;
      totalAmountInr: number;
      paymentMode: string;
      soldAtMs: number;
    }>(user.uid, activeShopId, 'sales_ledger'),
    listStoreSubcollection<{
      skuName: string;
      locationName: string;
      deltaQty: number;
      spokenQty: number;
      unit: string;
      baseUnit: string;
      actionType: string;
      actorUid: string;
      actorRole: string;
      transferGroupId?: string;
      revertedTxId?: string;
      syncedToSheet: boolean;
      createdAtMs: number;
      createdAt: unknown;
    }>(user.uid, activeShopId, 'inventory_ledger'),
    listStoreSubcollection<{
      channel: string;
      recipient: string;
      messageText: string;
      relatedTxId?: string;
      createdAtMs: number;
      createdAt: unknown;
    }>(user.uid, activeShopId, 'receipt_logs'),
    listStoreSubcollection<{
      toolName: string;
      summaryHinglish: string;
      spokenReadback: string;
      payloadJson: Record<string, unknown>;
      status: 'pending' | 'confirmed' | 'cancelled' | 'expired';
      expiresAtMs: number;
      createdAt: unknown;
    }>(user.uid, activeShopId, 'pending_confirmations'),
    isDelegationEnabled()
      ? listStoreSubcollection<Parameters<typeof toDelegationGrantDTO>[1]>(
          user.uid,
          activeShopId,
          'delegation_grants'
        ).catch(() => [])
      : Promise.resolve([]),
    isDelegationEnabled()
      ? listStoreSubcollection<Parameters<typeof toDelegationProposalDTO>[1]>(
          user.uid,
          activeShopId,
          'delegation_proposals'
        ).catch(() => [])
      : Promise.resolve([]),
  ]);

  const adminLookup = new Map(adminShopsList.map((a) => [a.id, a]));
  const activeAdminRow =
    adminLookup.get(activeShopId) ||
    (activeShopId === 'shop_gupta' ? adminLookup.get('current_shop') : undefined);
  const adminStatus: AdminShopStatus = activeAdminRow?.status === 'paused' ? 'paused' : 'active';

  const availableShops: StoreOptionDTO[] = allStoresList
    .map((s) => {
      const adm = adminLookup.get(s.id);
      return {
        shopId: s.id,
        name: s.name,
        city: s.city || 'India',
        planTier: adm?.planTier || 'starter',
        status: adm?.status || 'active',
        isSeeded: Boolean(s.isSeeded),
      };
    })
    .sort((a, b) => {
      if (a.shopId === activeShopId) return -1;
      if (b.shopId === activeShopId) return 1;
      return a.name.localeCompare(b.name);
    });

  const rawLogs = [...allRawLogs]
    .sort((a, b) => Number(b.createdAtMs) - Number(a.createdAtMs))
    .slice(0, 40);
  const rawReceipts = [...allRawReceipts]
    .sort((a, b) => Number(b.createdAtMs) - Number(a.createdAtMs))
    .slice(0, 15);
  const rawPending = allRawPending.filter((p) => p.status === 'pending');

  const sortedLocs = [...locs].sort(
    (a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name)
  );
  const balLookup = new Map(allBalances.map((b) => [`${b.skuId}:${b.locationId}`, Number(b.baseQty)]));

  const skuDtos: StockSkuDTO[] = allSkus
    .sort((a, b) => a.canonicalName.localeCompare(b.canonicalName))
    .map((sku) => {
      const threshold = Number(sku.lowStockThreshold);
      let totalBaseQty = 0;
      const cells = sortedLocs.map((loc) => {
        const qty = balLookup.get(`${sku.id}:${loc.id}`) ?? 0;
        totalBaseQty += qty;
        return {
          locationId: loc.id,
          locationName: loc.name,
          baseQty: qty,
          status: computeStockStatus(qty, threshold),
        };
      });
      return {
        id: sku.id,
        canonicalName: sku.canonicalName,
        aliases: sku.aliases || [],
        baseUnit: sku.baseUnit,
        unitMultipliers: sku.unitMultipliers || {},
        lowStockThreshold: threshold,
        unitPriceInr: typeof sku.unitPriceInr === 'number' ? sku.unitPriceInr : null,
        totalBaseQty,
        locations: cells,
      };
    });

  const analyticsReport = computeShopAnalyticsReport(locs, allSkus, allBalances, allSales);
  if (isDelegationEnabled() && activeRole === 'owner') {
    void syncDelegateReportSummary(user.uid, activeShopId, analyticsReport);
  }

  const revertedSet = new Set(allRawLogs.map((l) => l.revertedTxId).filter(Boolean));
  const nowMs = Date.now();
  const voiceLogs: VoiceLogRowDTO[] = rawLogs.map((r) => {
    const ageSec = (nowMs - Number(r.createdAtMs)) / 1000;
    const canUndo =
      r.actionType !== 'undo_reversal' &&
      !revertedSet.has(r.id) &&
      ageSec <= UNDO_WINDOW_SECONDS &&
      (activeRole === 'owner' || r.actorUid === user.uid);
    return {
      txId: r.id,
      transferGroupId: r.transferGroupId || null,
      revertedTxId: r.revertedTxId || null,
      skuName: r.skuName,
      locationName: r.locationName,
      deltaQty: Number(r.deltaQty),
      spokenQty: Number(r.spokenQty),
      unit: r.unit,
      baseUnit: r.baseUnit,
      actionType: r.actionType,
      actorRole: r.actorRole,
      syncedToSheet: Boolean(r.syncedToSheet),
      createdAt: tsToIso(r.createdAt),
      canUndo,
    };
  });

  const unsyncedCount = allRawLogs.filter((l) => !l.syncedToSheet).length;
  const activePending = rawPending.find((p) => Number(p.expiresAtMs) > nowMs) || null;

  let salesSummary: SalesSummaryDTO | null = null;
  let cashflowBriefing: CashflowBriefingDTO | null = null;
  if (activeRole === 'owner') {
    [salesSummary, cashflowBriefing] = await Promise.all([
      getSalesSummaryTool(ctx, { period: 'this_week', comparePrevious: true }),
      getCashflowBriefingTool(ctx, { payableHorizonHours: 48 }),
    ]);
  }

  const delegationGrants = rawDelegationGrants
    .map((g) => toDelegationGrantDTO(g.id, g))
    .sort((a, b) => b.expiresAtMs - a.expiresAtMs);
  const delegationProposals = rawDelegationProposals
    .map((p) => toDelegationProposalDTO(p.id, p))
    .sort((a, b) => b.createdAtMs - a.createdAtMs);

  return {
    shop: {
      id: activeShopId,
      name: String(storeData.name || accountData.name),
      city: storeData.city ? String(storeData.city) : 'Pune, MH',
      ownerPhone: String(storeData.ownerPhone || accountData.ownerPhone),
      sheetId: storeData.sheetId ? String(storeData.sheetId) : null,
      sheetTitle: storeData.sheetTitle ? String(storeData.sheetTitle) : null,
      morningBriefingTime: String(accountData.morningBriefingTime || '09:30'),
      eveningBriefingTime: String(accountData.eveningBriefingTime || '21:00'),
      morningRoutineEnabled: Boolean(storeData.morningRoutineEnabled ?? true),
      eveningRoutineEnabled: Boolean(storeData.eveningRoutineEnabled ?? true),
      adminStatus,
      preferredLanguage: savedStoreLang,
      wakeWord:
        typeof storeData.wakeWord === 'string' && storeData.wakeWord.trim().length >= 2
          ? storeData.wakeWord.trim()
          : DEFAULT_WAKE_WORD,
      stopKeywords: Array.isArray(storeData.stopKeywords)
        ? storeData.stopKeywords.filter((s): s is string => typeof s === 'string').slice(0, 10)
        : [],
      voiceName: (HUMAN_VOICE_NAMES as readonly string[]).includes(String(storeData.voiceName))
        ? (storeData.voiceName as HumanVoiceName)
        : DEFAULT_HUMAN_VOICE,
    },
    user: {
      uid: user.uid,
      email: String(accountData.email),
      name: String(accountData.ownerName),
      activeRole,
    },
    availableShops,
    locations: sortedLocs.map((l) => ({ id: l.id, name: l.name, isDefault: Boolean(l.isDefault) })),
    skus: skuDtos,
    parties: (() => {
      const todayStr = new Date().toISOString().slice(0, 10);
      const earliestDueByParty = new Map<string, string>();
      for (const cf of allCashflow) {
        if (cf.entryType === 'receivable' && cf.status === 'open' && cf.partyId && cf.dueDate) {
          const prev = earliestDueByParty.get(cf.partyId);
          if (!prev || cf.dueDate < prev) earliestDueByParty.set(cf.partyId, cf.dueDate);
        }
      }
      return allParties
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((p) => {
          const bal = Number(p.currentBalanceInr);
          const earliest = earliestDueByParty.get(p.id) || null;
          return {
            id: p.id,
            name: p.name,
            partyType: p.partyType,
            phone: p.phone || null,
            currentBalanceInr: bal,
            earliestDueDate: earliest,
            isOverdue: bal > 0 && Boolean(earliest && earliest < todayStr),
          };
        });
    })(),
    salesSummary,
    cashflowBriefing,
    analyticsReport:
      activeRole === 'staff' ? redactAnalyticsForDelegate(analyticsReport) : analyticsReport,
    voiceLogs,
    receiptLogs: rawReceipts.map((r) => ({
      id: r.id,
      channel: r.channel,
      recipient: r.recipient,
      messageText: r.messageText,
      relatedTxId: r.relatedTxId || null,
      createdAt: tsToIso(r.createdAt),
    })),
    pendingConfirmation: activePending
      ? {
          id: activePending.id,
          toolName: activePending.toolName,
          summaryHinglish: activePending.summaryHinglish,
          spokenReadback: activePending.spokenReadback,
          payloadJson: activePending.payloadJson,
          status: activePending.status,
          promptedAt: tsToIso(activePending.createdAt),
          expiresAt: new Date(Number(activePending.expiresAtMs)).toISOString(),
        }
      : null,
    unsyncedCount,
    delegationSession: null,
    delegationGrants,
    delegationProposals,
  };
}

async function resolveSkuTool(
  ctx: ClientExecContext,
  args: { spokenQuery: string; spokenUnit?: string | null; limit?: number }
) {
  enforceRbac(ctx.role, 'resolve_sku', normalizeAppLang(ctx.lang));
  const ownerUid = accountRootUid(ctx);
  const allSkus = await listStoreSubcollection<{
    canonicalName: string;
    aliases: string[];
    baseUnit: string;
    unitMultipliers: Record<string, number>;
    unitPriceInr?: number;
  }>(ownerUid, ctx.shopId, 'skus');
  const result = resolveSkuCandidates(allSkus, args.spokenQuery, args.spokenUnit, args.limit ?? 5);
  if (ctx.role === 'delegate') {
    const scrub = <T extends { unitPriceInr?: number | null }>(item: T): T => ({
      ...item,
      unitPriceInr: undefined,
    });
    return {
      ...result,
      selectedSku: result.selectedSku ? scrub(result.selectedSku) : null,
      candidates: result.candidates.map(scrub),
    };
  }
  return result;
}

async function checkStockAllLocationsTool(
  ctx: ClientExecContext,
  args: { skuId?: string | null; skuQuery?: string | null }
) {
  const lang = normalizeAppLang(ctx.lang);
  const lc = LEDGER_COPY[lang];
  const ownerUid = accountRootUid(ctx);
  enforceRbac(ctx.role, 'check_stock_all_locations', lang);

  const rawId = typeof args.skuId === 'string' ? args.skuId.trim() : '';
  const rawQuery = typeof args.skuQuery === 'string' ? args.skuQuery.trim() : '';

  let resolvedSkuId = rawId;
  let sku: Record<string, unknown> | null = null;

  if (rawId && /^[a-zA-Z0-9_-]+$/.test(rawId)) {
    let skuSnap;
    try {
      skuSnap = await getDoc(storeSubdocRef(ownerUid, ctx.shopId, 'skus', rawId));
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.GET,
        `shops/${ownerUid}/stores/${ctx.shopId}/skus/${rawId}`
      );
    }
    if (skuSnap?.exists()) {
      sku = skuSnap.data() as Record<string, unknown>;
    }
  }

  let prefetchedLocs: Array<{ id: string; name: string; isDefault: boolean }> | null = null;
  let prefetchedBalances: Array<{ skuId: string; locationId: string; baseQty: number }> | null = null;

  if (!sku) {
    const queryText = rawQuery || rawId;
    if (!queryText) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: 'Missing skuId or skuQuery',
        voiceHintHinglish: lc.itemNotFound,
      });
    }
    const [allSkus, locsNow, balsNow] = await Promise.all([
      listStoreSubcollection<{
        canonicalName: string;
        aliases: string[];
        baseUnit: string;
        unitMultipliers: Record<string, number>;
        lowStockThreshold?: number;
        unitPriceInr?: number;
      }>(ownerUid, ctx.shopId, 'skus'),
      listStoreSubcollection<{ name: string; isDefault: boolean }>(ownerUid, ctx.shopId, 'locations'),
      listStoreSubcollection<{ skuId: string; locationId: string; baseQty: number }>(
        ownerUid,
        ctx.shopId,
        'stock_balances'
      ),
    ]);
    prefetchedLocs = locsNow;
    prefetchedBalances = balsNow;
    const resolution = resolveSkuCandidates(allSkus, queryText, null, 5);
    const chosen =
      resolution.selectedSku ||
      (resolution.candidates.length > 0 &&
      resolution.candidates[0].confidence >= 0.34 &&
      (resolution.candidates.length === 1 ||
        resolution.candidates[0].confidence - resolution.candidates[1].confidence >= 0.25)
        ? resolution.candidates[0]
        : null);

    if (!chosen) {
      if (resolution.candidates.length > 0 && resolution.candidates[0].confidence >= 0.34) {
        return {
          requiresDisambiguation: true,
          query: queryText,
          candidates: resolution.candidates.slice(0, 3),
        };
      }
      const [allParties, allCashflow, allSales] =
        ctx.role === 'owner'
          ? await Promise.all([
              listStoreSubcollection<{
                name: string;
                phone?: string;
                currentBalanceInr: number;
              }>(ownerUid, ctx.shopId, 'parties'),
              listStoreSubcollection<{
                partyName: string;
                entryType: 'receivable' | 'payable';
                category?: string;
                amountInr: number;
                dueDate?: string;
                status?: string;
              }>(ownerUid, ctx.shopId, 'cashflow_entries'),
              listStoreSubcollection<{
                amountInr: number;
                paymentMode: 'cash' | 'upi' | 'credit';
                dateKey?: string;
              }>(ownerUid, ctx.shopId, 'sales'),
            ])
          : [[], [], []];
      const fullSearch = searchAllStoreData(
        {
          locations: locsNow,
          skus: allSkus,
          balances: balsNow,
          parties: allParties,
          cashflowEntries: allCashflow.map((c) => ({
            id: c.id,
            partyName: c.partyName,
            kind: c.entryType,
            category: c.category,
            amountInr: Number(c.amountInr || 0),
            dueDate: c.dueDate,
            settled: c.status !== 'open',
          })),
          sales: allSales,
          hideFinancials: ctx.role !== 'owner',
        },
        queryText,
        lang
      );
      if (fullSearch.matched) {
        return {
          customSearchReply: fullSearch.reply,
          requiresDisambiguation: fullSearch.requiresDisambiguation,
          query: queryText,
        };
      }
      throw new ClientGuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: `Unknown sku=${queryText}`,
        voiceHintHinglish: fullSearch.reply || lc.itemNotFound,
      });
    }

    const foundDoc = allSkus.find((s) => s.id === chosen.skuId);
    if (!foundDoc) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: `Unknown skuId=${chosen.skuId}`,
        voiceHintHinglish: lc.itemNotFound,
      });
    }
    resolvedSkuId = foundDoc.id;
    sku = foundDoc as unknown as Record<string, unknown>;
  }

  const [shopLocs, allBalances] =
    prefetchedLocs && prefetchedBalances
      ? [prefetchedLocs, prefetchedBalances]
      : await Promise.all([
          listStoreSubcollection<{ name: string; isDefault: boolean }>(
            ownerUid,
            ctx.shopId,
            'locations'
          ),
          listStoreSubcollection<{ skuId: string; locationId: string; baseQty: number }>(
            ownerUid,
            ctx.shopId,
            'stock_balances'
          ),
        ]);
  const balances = allBalances.filter((b) => b.skuId === resolvedSkuId);
  const balMap = new Map(balances.map((b) => [b.locationId, Number(b.baseQty)]));
  const threshold = Number(sku.lowStockThreshold ?? 10);
  let totalBaseQty = 0;

  const locationItems = [...shopLocs]
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name))
    .map((loc) => {
      const qty = balMap.get(loc.id) ?? 0;
      totalBaseQty += qty;
      return {
        locationId: loc.id,
        locationName: loc.name,
        baseQty: qty,
        baseUnit: String(sku!.baseUnit),
        lowStockThreshold: threshold,
        status: computeStockStatus(qty, threshold),
      };
    });

  return {
    skuId: resolvedSkuId,
    canonicalName: String(sku.canonicalName),
    totalBaseQty,
    baseUnit: String(sku.baseUnit),
    locations: locationItems,
  };
}

async function getInventoryOverviewTool(
  ctx: ClientExecContext,
  args: { locationQuery?: string | null; onlyLowStock?: boolean; limit?: number }
) {
  const lang = normalizeAppLang(ctx.lang);
  const ownerUid = accountRootUid(ctx);
  enforceRbac(ctx.role, 'get_inventory_overview', lang);

  const [shopLocs, allSkus, allBalances] = await Promise.all([
    listStoreSubcollection<{ name: string; isDefault: boolean }>(ownerUid, ctx.shopId, 'locations'),
    listStoreSubcollection<{
      canonicalName: string;
      aliases?: string[];
      baseUnit: string;
      lowStockThreshold?: number;
      unitPriceInr?: number | null;
    }>(ownerUid, ctx.shopId, 'skus'),
    listStoreSubcollection<{ skuId: string; locationId: string; baseQty: number }>(
      ownerUid,
      ctx.shopId,
      'stock_balances'
    ),
  ]);

  const sortedLocs = [...shopLocs].sort(
    (a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name)
  );
  const matchedLoc = args.locationQuery?.trim()
    ? resolveBranchPure(sortedLocs, args.locationQuery)
    : null;
  const targetLocs = matchedLoc ? [matchedLoc] : sortedLocs;

  const balLookup = new Map<string, number>();
  for (const b of allBalances) {
    balLookup.set(`${b.skuId}::${b.locationId}`, Number(b.baseQty));
  }

  let inStockCells = 0;
  let lowCells = 0;
  let criticalCells = 0;

  const rows = allSkus.map((sku) => {
    const threshold = Number(sku.lowStockThreshold ?? 10);
    let filteredTotalQty = 0;
    let overallTotalQty = 0;
    let worstStatus: 'in_stock' | 'low' | 'critical' = 'in_stock';

    for (const loc of sortedLocs) {
      overallTotalQty += balLookup.get(`${sku.id}::${loc.id}`) ?? 0;
    }

    const locations = targetLocs.map((loc) => {
      const qty = balLookup.get(`${sku.id}::${loc.id}`) ?? 0;
      filteredTotalQty += qty;
      const status = computeStockStatus(qty, threshold);
      if (status === 'critical') criticalCells += 1;
      else if (status === 'low') lowCells += 1;
      else inStockCells += 1;

      if (status === 'critical') worstStatus = 'critical';
      else if (status === 'low' && worstStatus === 'in_stock') worstStatus = 'low';

      return {
        locationId: loc.id,
        locationName: loc.name,
        baseQty: qty,
        status,
      };
    });

    const lowBranches = locations.filter((l) => l.status !== 'in_stock');
    return {
      skuId: sku.id,
      canonicalName: String(sku.canonicalName),
      baseUnit: String(sku.baseUnit),
      lowStockThreshold: threshold,
      unitPriceInr: ctx.role === 'delegate' ? null : typeof sku.unitPriceInr === 'number' ? sku.unitPriceInr : null,
      totalBaseQty: filteredTotalQty,
      overallTotalBaseQty: overallTotalQty,
      overallStatus: worstStatus,
      hasLowStockAlert: lowBranches.length > 0,
      locations,
    };
  });

  const filteredRows = args.onlyLowStock
    ? rows
        .filter((r) => r.hasLowStockAlert)
        .sort(
          (a, b) =>
            a.totalBaseQty / Math.max(1, a.lowStockThreshold) -
            b.totalBaseQty / Math.max(1, b.lowStockThreshold)
        )
    : rows;

  const maxItems = Math.max(1, Math.min(50, Number(args.limit ?? 20)));
  return {
    totalSkusCount: allSkus.length,
    matchedCount: filteredRows.length,
    onlyLowStock: Boolean(args.onlyLowStock),
    filteredLocation: matchedLoc
      ? { locationId: matchedLoc.id, locationName: matchedLoc.name }
      : null,
    summaryCounts: {
      inStock: inStockCells,
      low: lowCells,
      critical: criticalCells,
    },
    items: filteredRows.slice(0, maxItems),
  };
}

async function resolvePartyStrict(
  accountUid: string,
  shopId: string,
  partyId?: string | null,
  partyQuery?: string | null,
  lang: AppLang = 'hi'
) {
  const lc = LEDGER_COPY[normalizeAppLang(lang)];
  if (partyId) {
    const snap = await getDoc(storeSubdocRef(accountUid, shopId, 'parties', partyId));
    if (!snap.exists()) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: `Unknown partyId=${partyId}`,
        voiceHintHinglish: lc.partyNotFoundById,
      });
    }
    return {
      id: snap.id,
      ...(snap.data() as { name: string; partyType: string; phone?: string; currentBalanceInr: number }),
    };
  }

  const cleaned = cleanPartyQuery(partyQuery || '');
  const allParties = await listStoreSubcollection<{
    name: string;
    partyType: string;
    phone?: string;
    currentBalanceInr: number;
  }>(accountUid, shopId, 'parties');
  const matches = allParties
    .map((p) => ({
      party: p,
      score: Math.max(
        diceSimilarity(cleaned, p.name),
        p.name.toLowerCase().includes(cleaned.toLowerCase()) ? 0.85 : 0
      ),
    }))
    .filter((m) => m.score >= 0.45)
    .sort((a, b) => b.score - a.score);

  if (matches.length === 0) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: `No party matching '${partyQuery}'`,
      voiceHintHinglish: lc.partyNotFoundByName(partyQuery || ''),
    });
  }

  const top = matches[0];
  const ambiguous = matches.length > 1 && (top.score < 0.92 || top.score - matches[1].score < 0.12);
  if (ambiguous) {
    const candidates = matches.slice(0, 3).map((m) => ({
      partyId: m.party.id,
      name: m.party.name,
      currentBalanceInr: Number(m.party.currentBalanceInr),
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

async function resolveLocationStrict(
  accountUid: string,
  shopId: string,
  idOrName?: string | null,
  lang: AppLang = 'hi'
): Promise<{ id: string; name: string; isDefault: boolean }> {
  const lc = LEDGER_COPY[normalizeAppLang(lang)];
  const raw = String(idOrName || '').trim();
  if (!raw) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: 'Missing locationId or branch name.',
      voiceHintHinglish: lc.locationNotFound,
    });
  }
  const directSnap = await getDoc(storeSubdocRef(accountUid, shopId, 'locations', raw));
  if (directSnap.exists()) {
    const d = directSnap.data() as { name: string; isDefault: boolean };
    return { id: directSnap.id, name: d.name, isDefault: Boolean(d.isDefault) };
  }
  const allLocs = await listStoreSubcollection<{ name: string; isDefault: boolean }>(
    accountUid,
    shopId,
    'locations'
  );
  const matched = resolveBranchPure(allLocs, raw);
  if (!matched) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: `Unknown location=${raw}`,
      voiceHintHinglish: lc.locationNotFound,
    });
  }
  return { id: matched.id, name: matched.name, isDefault: Boolean(matched.isDefault) };
}

async function updateStockTool(
  ctx: ClientExecContext,
  args: {
    skuId: string;
    locationId: string;
    deltaQty: number;
    unit: string;
    actionType: 'add' | 'deduct';
    confirmation: { confirmedByUser: boolean; confirmationPromptedAt?: string | null };
    forceDuplicate?: boolean;
  }
) {
  const lang = normalizeAppLang(ctx.lang);
  const lc = LEDGER_COPY[lang];
  enforceRbac(ctx.role, 'update_stock', lang);
  enforceConfirmationWindow(args.confirmation, lang);

  const [skuSnap, loc] = await Promise.all([
    getDoc(storeSubdocRef(ctx.uid, ctx.shopId, 'skus', args.skuId)),
    resolveLocationStrict(ctx.uid, ctx.shopId, args.locationId, lang),
  ]);
  if (!skuSnap.exists()) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: `Unknown skuId=${args.skuId}`,
      voiceHintHinglish: lc.itemNotFound,
    });
  }

  const sku = skuSnap.data()!;
  const canonicalLocId = loc.id;
  const { unit: resolvedUnit, multiplier } = resolveUnitMultiplier(
    String(sku.baseUnit),
    (sku.unitMultipliers as Record<string, number>) || {},
    args.unit,
    lang
  );
  const signedBaseDelta =
    args.actionType === 'deduct' ? -(args.deltaQty * multiplier) : args.deltaQty * multiplier;
  const idemKey = await sha256Hex(
    `${ctx.shopId}:${args.skuId}:${canonicalLocId}:${signedBaseDelta.toFixed(3)}:${args.actionType}`
  );

  if (!args.forceDuplicate) {
    const queuedDup = hasPendingIdempotencyKey(idemKey, WRITE_DEDUP_WINDOW_SECONDS);
    if (queuedDup) {
      const secondsAgo = Math.max(1, Math.round((Date.now() - queuedDup.createdAtMs) / 1000));
      throw new ClientGuardrailError({
        code: ERROR_CODES.DUPLICATE_WRITE_DETECTED,
        message: `Identical write detected ${secondsAgo}s ago.`,
        voiceHintHinglish: lc.duplicateWrite(args.deltaQty, resolvedUnit, secondsAgo),
        details: { previousTxId: 'queued', secondsAgo },
      });
    }
    const cutoffMs = Date.now() - WRITE_DEDUP_WINDOW_SECONDS * 1000;
    const allLedger = await listStoreSubcollection<{
      idempotencyKey?: string;
      spokenQty: number;
      unit: string;
      actionType: string;
      createdAtMs: number;
    }>(ctx.uid, ctx.shopId, 'inventory_ledger');
    const dup = allLedger
      .filter(
        (r) =>
          r.idempotencyKey === idemKey &&
          r.actionType !== 'undo_reversal' &&
          Number(r.createdAtMs) >= cutoffMs
      )
      .sort((a, b) => Number(b.createdAtMs) - Number(a.createdAtMs))[0];
    if (dup) {
      const secondsAgo = Math.max(1, Math.round((Date.now() - Number(dup.createdAtMs)) / 1000));
      throw new ClientGuardrailError({
        code: ERROR_CODES.DUPLICATE_WRITE_DETECTED,
        message: `Identical write detected ${secondsAgo}s ago.`,
        voiceHintHinglish: lc.duplicateWrite(dup.spokenQty, dup.unit, secondsAgo),
        details: { previousTxId: dup.id, secondsAgo },
      });
    }
  }

  const balRef = storeSubdocRef(ctx.uid, ctx.shopId, 'stock_balances', `${args.skuId}_${canonicalLocId}`);
  const txId = crypto.randomUUID();
  const nowMs = Date.now();

  let newQty = 0;
  try {
    newQty = await runTransaction(firestore, async (tx) => {
      const balSnap = await tx.get(balRef);
      const currentQty = balSnap.exists() ? Number(balSnap.data().baseQty) : 0;
      const nextQty = currentQty + signedBaseDelta;
      if (nextQty < 0) {
        throw new ClientGuardrailError({
          code: ERROR_CODES.INSUFFICIENT_STOCK,
          message: `Insufficient stock at ${loc.name}: available=${currentQty}.`,
          voiceHintHinglish: lc.insufficientStock(loc.name, currentQty, String(sku.baseUnit)),
        });
      }

      if (balSnap.exists()) {
        tx.update(balRef, { baseQty: nextQty, updatedAt: serverTimestamp() });
      } else {
        tx.set(balRef, {
          ownerUid: ctx.uid,
          shop_id: ctx.shopId,
          skuId: args.skuId,
          locationId: canonicalLocId,
          baseQty: nextQty,
          updatedAt: serverTimestamp(),
        });
      }

      return nextQty;
    });
  } catch (err) {
    if (err instanceof ClientGuardrailError) throw err;
    handleFirestoreError(err, OperationType.WRITE, `shops/${ctx.uid}/stores/${ctx.shopId}/stock_balances`);
  }

  const signFull = args.actionType === 'add' ? '+' : '-';
  const receiptFullText = lc.stockReceiptFull(
    signFull,
    args.deltaQty,
    resolvedUnit,
    Math.abs(signedBaseDelta),
    String(sku.baseUnit),
    String(sku.canonicalName),
    loc.name,
    newQty
  );

  // Policy ("1 & 3"): stock_balances commits sync above; ledger & receipt flush async after response
  enqueueDeferredLedgerWrite({
    label: `inventory_ledger:${txId}`,
    idempotencyKey: idemKey,
    run: async () => {
      const bgBatch = writeBatch(firestore);
      bgBatch.set(storeSubdocRef(ctx.uid, ctx.shopId, 'inventory_ledger', txId), {
        ownerUid: ctx.uid,
        shop_id: ctx.shopId,
        skuId: args.skuId,
        skuName: String(sku.canonicalName),
        locationId: canonicalLocId,
        locationName: String(loc.name),
        deltaQty: signedBaseDelta,
        spokenQty: args.deltaQty,
        unit: resolvedUnit,
        baseUnit: String(sku.baseUnit),
        actionType: args.actionType,
        actorUid: ctx.uid,
        actorRole: ctx.role,
        idempotencyKey: idemKey,
        syncedToSheet: false,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      });
      bgBatch.set(storeSubdocRef(ctx.uid, ctx.shopId, 'receipt_logs', crypto.randomUUID()), {
        ownerUid: ctx.uid,
        shop_id: ctx.shopId,
        channel: 'whatsapp_preview',
        recipient: 'Shop Owner',
        messageText: receiptFullText,
        relatedTxId: txId,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      });
      await bgBatch.commit();
    },
  });

  const sign = args.actionType === 'add' ? '+' : '-';
  const receiptPreview = lc.stockReceiptShort(
    sign,
    args.deltaQty,
    resolvedUnit,
    Math.abs(signedBaseDelta),
    String(sku.baseUnit),
    String(sku.canonicalName),
    loc.name,
    newQty
  );

  return {
    txId,
    skuId: args.skuId,
    canonicalName: String(sku.canonicalName),
    locationId: canonicalLocId,
    locationName: String(loc.name),
    spokenQty: args.deltaQty,
    spokenUnit: resolvedUnit,
    baseDeltaQty: signedBaseDelta,
    baseUnit: String(sku.baseUnit),
    newLocationBaseQty: newQty,
    undoDeadline: new Date(nowMs + UNDO_WINDOW_SECONDS * 1000).toISOString(),
    receiptPreview,
  };
}

async function transferStockTool(
  ctx: ClientExecContext,
  args: {
    skuId: string;
    sourceLocationId: string;
    destinationLocationId: string;
    qty: number;
    unit: string;
    confirmation: { confirmedByUser: boolean; confirmationPromptedAt?: string | null };
  }
) {
  const lang = normalizeAppLang(ctx.lang);
  const lc = LEDGER_COPY[lang];
  enforceRbac(ctx.role, 'transfer_stock', lang);
  enforceConfirmationWindow(args.confirmation, lang);

  const [skuSnap, shopLocs, srcLoc, dstLoc, allBals] = await Promise.all([
    getDoc(storeSubdocRef(ctx.uid, ctx.shopId, 'skus', args.skuId)),
    listStoreSubcollection<{ name: string; isDefault: boolean }>(ctx.uid, ctx.shopId, 'locations'),
    resolveLocationStrict(ctx.uid, ctx.shopId, args.sourceLocationId, lang),
    resolveLocationStrict(ctx.uid, ctx.shopId, args.destinationLocationId, lang),
    listStoreSubcollection<{ skuId: string; locationId: string; baseQty: number }>(
      ctx.uid,
      ctx.shopId,
      'stock_balances'
    ),
  ]);
  if (!skuSnap.exists()) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: `Unknown skuId=${args.skuId}`,
      voiceHintHinglish: lc.itemNotFound,
    });
  }
  const sku = skuSnap.data()!;
  const { unit: resolvedUnit, multiplier } = resolveUnitMultiplier(
    String(sku.baseUnit),
    (sku.unitMultipliers as Record<string, number>) || {},
    args.unit,
    lang
  );
  const baseQty = args.qty * multiplier;

  if (srcLoc.id === dstLoc.id) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Source and destination locations must be different.',
      voiceHintHinglish: lc.differentBranchesRequired,
    });
  }

  const allBalsForSku = allBals.filter((b) => b.skuId === args.skuId);

  const transferGroupId = crypto.randomUUID();
  const txOutId = crypto.randomUUID();
  const txInId = crypto.randomUUID();
  const nowMs = Date.now();
  const keyOut = await sha256Hex(`${ctx.shopId}:${args.skuId}:${srcLoc.id}:${(-baseQty).toFixed(3)}:transfer_out`);
  const keyIn = await sha256Hex(`${ctx.shopId}:${args.skuId}:${dstLoc.id}:${baseQty.toFixed(3)}:transfer_in`);

  const srcBalRef = storeSubdocRef(ctx.uid, ctx.shopId, 'stock_balances', `${args.skuId}_${srcLoc.id}`);
  const dstBalRef = storeSubdocRef(ctx.uid, ctx.shopId, 'stock_balances', `${args.skuId}_${dstLoc.id}`);

  let txResult: {
    transferGroupId: string;
    txOutId: string;
    txInId: string;
    skuId: string;
    canonicalName: string;
    sourceLocationName: string;
    destinationLocationName: string;
    transferredBaseQty: number;
    baseUnit: string;
    sourceNewBaseQty: number;
    destinationNewBaseQty: number;
    undoDeadline: string;
    receiptPreview: string;
  };
  try {
    txResult = await runTransaction(firestore, async (tx) => {
      const [srcSnap, dstSnap] = await Promise.all([tx.get(srcBalRef), tx.get(dstBalRef)]);
      const srcQty = srcSnap.exists() ? Number(srcSnap.data().baseQty) : 0;
      const dstQty = dstSnap.exists() ? Number(dstSnap.data().baseQty) : 0;

      if (srcQty < baseQty) {
        const alternatives = shopLocs
          .filter((l) => l.id !== srcLoc.id && l.id !== dstLoc.id)
          .map((l) => {
            const avail = Number(allBalsForSku.find((b) => b.locationId === l.id)?.baseQty ?? 0);
            return {
              locationId: l.id,
              locationName: l.name,
              availableBaseQty: avail,
              canFulfillFullRequest: avail >= baseQty,
            };
          })
          .sort((a, b) => b.availableBaseQty - a.availableBaseQty);
        const bestAlt = alternatives.find((a) => a.canFulfillFullRequest);
        const hint = bestAlt
          ? lc.transferInsufficientHint(bestAlt.locationName, bestAlt.availableBaseQty, String(sku.baseUnit))
          : '';
        throw new ClientGuardrailError({
          code: ERROR_CODES.INSUFFICIENT_STOCK,
          message: `${srcLoc.name} has ${srcQty} ${sku.baseUnit}, requested ${baseQty}.`,
          voiceHintHinglish: lc.transferInsufficient(srcLoc.name, srcQty, String(sku.baseUnit), hint),
          details: { availableAtSource: srcQty, alternatives },
        });
      }

      const newSrcQty = srcQty - baseQty;
      const newDstQty = dstQty + baseQty;

      if (srcSnap.exists()) tx.update(srcBalRef, { baseQty: newSrcQty, updatedAt: serverTimestamp() });
      else {
        tx.set(srcBalRef, {
          ownerUid: ctx.uid,
          shop_id: ctx.shopId,
          skuId: args.skuId,
          locationId: srcLoc.id,
          baseQty: newSrcQty,
          updatedAt: serverTimestamp(),
        });
      }

      if (dstSnap.exists()) tx.update(dstBalRef, { baseQty: newDstQty, updatedAt: serverTimestamp() });
      else {
        tx.set(dstBalRef, {
          ownerUid: ctx.uid,
          shop_id: ctx.shopId,
          skuId: args.skuId,
          locationId: dstLoc.id,
          baseQty: newDstQty,
          updatedAt: serverTimestamp(),
        });
      }

      const receiptPreview = lc.transferReceipt(
        args.qty,
        resolvedUnit,
        String(sku.canonicalName),
        srcLoc.name,
        newSrcQty,
        dstLoc.name,
        newDstQty
      );

      return {
        transferGroupId,
        txOutId,
        txInId,
        skuId: args.skuId,
        canonicalName: String(sku.canonicalName),
        sourceLocationName: srcLoc.name,
        destinationLocationName: dstLoc.name,
        transferredBaseQty: baseQty,
        baseUnit: String(sku.baseUnit),
        sourceNewBaseQty: newSrcQty,
        destinationNewBaseQty: newDstQty,
        undoDeadline: new Date(nowMs + UNDO_WINDOW_SECONDS * 1000).toISOString(),
        receiptPreview,
      };
    });
  } catch (err) {
    if (err instanceof ClientGuardrailError) throw err;
    handleFirestoreError(err, OperationType.WRITE, `shops/${ctx.uid}/stores/${ctx.shopId}/stock_balances`);
  }

  enqueueDeferredLedgerWrite({
    label: `transfer_ledger:${transferGroupId}`,
    run: async () => {
      const bgBatch = writeBatch(firestore);
      bgBatch.set(storeSubdocRef(ctx.uid, ctx.shopId, 'inventory_ledger', txOutId), {
        ownerUid: ctx.uid,
        shop_id: ctx.shopId,
        skuId: args.skuId,
        skuName: String(sku.canonicalName),
        locationId: srcLoc.id,
        locationName: srcLoc.name,
        deltaQty: -baseQty,
        spokenQty: args.qty,
        unit: resolvedUnit,
        baseUnit: String(sku.baseUnit),
        actionType: 'transfer_out',
        transferGroupId,
        actorUid: ctx.uid,
        actorRole: ctx.role,
        idempotencyKey: keyOut,
        syncedToSheet: false,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      });
      bgBatch.set(storeSubdocRef(ctx.uid, ctx.shopId, 'inventory_ledger', txInId), {
        ownerUid: ctx.uid,
        shop_id: ctx.shopId,
        skuId: args.skuId,
        skuName: String(sku.canonicalName),
        locationId: dstLoc.id,
        locationName: dstLoc.name,
        deltaQty: baseQty,
        spokenQty: args.qty,
        unit: resolvedUnit,
        baseUnit: String(sku.baseUnit),
        actionType: 'transfer_in',
        transferGroupId,
        actorUid: ctx.uid,
        actorRole: ctx.role,
        idempotencyKey: keyIn,
        syncedToSheet: false,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      });
      bgBatch.set(storeSubdocRef(ctx.uid, ctx.shopId, 'receipt_logs', crypto.randomUUID()), {
        ownerUid: ctx.uid,
        shop_id: ctx.shopId,
        channel: 'whatsapp_preview',
        recipient: 'Shop Owner',
        messageText: txResult.receiptPreview,
        relatedTxId: txOutId,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      });
      await bgBatch.commit();
    },
  });

  return txResult;
}

async function logUdhaarTransactionTool(
  ctx: ClientExecContext,
  args: {
    partyId?: string | null;
    partyQuery?: string | null;
    entryType: 'payment_received' | 'new_credit_given' | 'payable_paid';
    lines: Array<{ amountInr: number; paymentMode: 'cash' | 'upi' | 'credit_note'; note?: string | null }>;
    confirmation: { confirmedByUser: boolean; confirmationPromptedAt?: string | null };
  }
) {
  const lang = normalizeAppLang(ctx.lang);
  const lc = LEDGER_COPY[lang];
  enforceRbac(ctx.role, 'log_udhaar_transaction', lang);
  enforceConfirmationWindow(args.confirmation, lang);

  const party = await resolvePartyStrict(ctx.uid, ctx.shopId, args.partyId, args.partyQuery, lang);
  const partyRef = storeSubdocRef(ctx.uid, ctx.shopId, 'parties', party.id);

  let udhaarResult: {
    entryIds: string[];
    partyId: string;
    partyName: string;
    totalSettledInr: number;
    previousBalanceInr: number;
    remainingBalanceInr: number;
    receiptPreview: string;
  };
  const entryIds = args.lines.map(() => crypto.randomUUID());
  try {
    udhaarResult = await runTransaction(firestore, async (tx) => {
      const pSnap = await tx.get(partyRef);
      const prevBalance = Number(pSnap.data()!.currentBalanceInr);
      const totalLineAmount = args.lines.reduce((s, l) => s + Number(l.amountInr), 0);
      const isCredit = args.entryType === 'new_credit_given';
      const newBalance = isCredit ? prevBalance + totalLineAmount : prevBalance - totalLineAmount;

      tx.update(partyRef, { currentBalanceInr: newBalance });

      const breakdown = args.lines
        .map((l) => `₹${Math.round(Number(l.amountInr)).toLocaleString('en-IN')} (${lc.paymentModeLabel(l.paymentMode)})`)
        .join(', ');
      const receiptPreview = lc.udhaarReceipt(party.name, breakdown, newBalance);

      return {
        entryIds,
        partyId: party.id,
        partyName: party.name,
        totalSettledInr: totalLineAmount,
        previousBalanceInr: prevBalance,
        remainingBalanceInr: newBalance,
        receiptPreview,
      };
    });
  } catch (err) {
    if (err instanceof ClientGuardrailError) throw err;
    handleFirestoreError(err, OperationType.WRITE, `shops/${ctx.uid}/stores/${ctx.shopId}/parties/${party.id}`);
  }

  enqueueDeferredLedgerWrite({
    label: `udhaar_ledger:${party.id}`,
    run: async () => {
      const bgBatch = writeBatch(firestore);
      args.lines.forEach((line, idx) => {
        const docPayload: Record<string, unknown> = {
          ownerUid: ctx.uid,
          shop_id: ctx.shopId,
          partyId: party.id,
          partyName: party.name,
          entryType: args.entryType,
          category: line.paymentMode === 'credit_note' ? 'damaged_return' : 'udhaar',
          amountInr: Number(line.amountInr),
          status: 'logged',
          paymentMode: line.paymentMode,
          actorUid: ctx.uid,
          createdAt: serverTimestamp(),
        };
        if (line.note) docPayload.note = line.note;
        bgBatch.set(storeSubdocRef(ctx.uid, ctx.shopId, 'cashflow_ledger', entryIds[idx]), docPayload);
      });
      bgBatch.set(storeSubdocRef(ctx.uid, ctx.shopId, 'receipt_logs', crypto.randomUUID()), {
        ownerUid: ctx.uid,
        shop_id: ctx.shopId,
        channel: 'whatsapp_preview',
        recipient: party.phone || party.name,
        messageText: udhaarResult.receiptPreview,
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
      });
      await bgBatch.commit();
    },
  });

  return udhaarResult;
}

async function scheduleReminderTool(
  ctx: ClientExecContext,
  args: {
    partyId?: string | null;
    partyQuery?: string | null;
    customMessage?: string | null;
    confirmation: { confirmedByUser: boolean; confirmationPromptedAt?: string | null };
  }
) {
  const lang = normalizeAppLang(ctx.lang);
  const lc = LEDGER_COPY[lang];
  enforceRbac(ctx.role, 'schedule_reminder', lang);
  enforceConfirmationWindow(args.confirmation, lang);

  const [party, storeSnap] = await Promise.all([
    resolvePartyStrict(ctx.uid, ctx.shopId, args.partyId, args.partyQuery, lang),
    getDoc(storeDocRef(ctx.uid, ctx.shopId)),
  ]);
  const shopName = storeSnap.exists() ? String(storeSnap.data()?.name || 'Munim Ji Store') : 'Munim Ji Store';
  const bal = Number(party.currentBalanceInr);
  const messageText = args.customMessage?.trim() || lc.whatsappReminder(party.name, bal, shopName);

  const reminderId = crypto.randomUUID();
  try {
    await setDoc(storeSubdocRef(ctx.uid, ctx.shopId, 'receipt_logs', reminderId), {
      ownerUid: ctx.uid,
      shop_id: ctx.shopId,
      channel: 'whatsapp_reminder',
      recipient: party.phone || party.name,
      messageText: messageText.slice(0, 400),
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `shops/${ctx.uid}/stores/${ctx.shopId}/receipt_logs`);
  }

  return {
    reminderId,
    partyId: party.id,
    partyName: party.name,
    amountDueInr: bal,
    channel: 'whatsapp',
    status: 'sent',
    messageText,
  };
}

export async function undoLastActionTool(
  ctx: ClientExecContext,
  args: { targetTxId?: string | null }
) {
  const lang = normalizeAppLang(ctx.lang);
  const lc = LEDGER_COPY[lang];
  enforceRbac(ctx.role, 'undo_last_action', lang);
  await flushDeferredLedgerWrites();

  const allLedgerRows = await listStoreSubcollection<{
    skuId: string;
    skuName: string;
    locationId: string;
    locationName: string;
    deltaQty: number;
    spokenQty: number;
    unit: string;
    baseUnit: string;
    actionType: string;
    actorUid: string;
    transferGroupId?: string;
    revertedTxId?: string;
    createdAtMs: number;
  }>(ctx.uid, ctx.shopId, 'inventory_ledger');

  const recentRows = [...allLedgerRows]
    .sort((a, b) => Number(b.createdAtMs) - Number(a.createdAtMs))
    .slice(0, 40);

  const revertedSet = new Set(
    recentRows.filter((r) => r.actionType === 'undo_reversal' && r.revertedTxId).map((r) => r.revertedTxId!)
  );

  const target = recentRows.find((r) => {
    if (r.actionType === 'undo_reversal') return false;
    if (revertedSet.has(r.id)) return false;
    if (ctx.role === 'staff' && r.actorUid !== ctx.uid) return false;
    if (args.targetTxId) {
      return r.id === args.targetTxId || r.transferGroupId === args.targetTxId;
    }
    return true;
  });

  if (!target) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.NOTHING_TO_UNDO,
      message: 'No eligible recent transaction found to undo.',
      voiceHintHinglish: lc.nothingToUndo,
    });
  }

  const ageSeconds = (Date.now() - Number(target.createdAtMs)) / 1000;
  if (ageSeconds > UNDO_WINDOW_SECONDS) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.UNDO_WINDOW_EXPIRED,
      message: `Transaction is ${Math.round(ageSeconds)}s old; voice undo limit is ${UNDO_WINDOW_SECONDS}s.`,
      voiceHintHinglish: lc.undoExpired,
    });
  }

  const rowsToRevert = target.transferGroupId
    ? recentRows.filter((r) => r.transferGroupId === target.transferGroupId)
    : [target];

  const nowMs = Date.now();
  try {
    return await runTransaction(firestore, async (tx) => {
      const balSnaps = await Promise.all(
        rowsToRevert.map((row) =>
          tx.get(storeSubdocRef(ctx.uid, ctx.shopId, 'stock_balances', `${row.skuId}_${row.locationId}`))
        )
      );

      const compensatingTxIds: string[] = [];
      for (let i = 0; i < rowsToRevert.length; i++) {
        const row = rowsToRevert[i];
        const compDelta = -Number(row.deltaQty);
        const balRef = storeSubdocRef(ctx.uid, ctx.shopId, 'stock_balances', `${row.skuId}_${row.locationId}`);
        const balSnap = balSnaps[i];
        if (balSnap.exists()) {
          const nextQty = Math.max(0, Number(balSnap.data().baseQty) + compDelta);
          tx.update(balRef, { baseQty: nextQty, updatedAt: serverTimestamp() });
        } else if (compDelta > 0) {
          tx.set(balRef, {
            ownerUid: ctx.uid,
            shop_id: ctx.shopId,
            skuId: row.skuId,
            locationId: row.locationId,
            baseQty: compDelta,
            updatedAt: serverTimestamp(),
          });
        }

        const compTxId = crypto.randomUUID();
        compensatingTxIds.push(compTxId);
        tx.set(storeSubdocRef(ctx.uid, ctx.shopId, 'inventory_ledger', compTxId), {
          ownerUid: ctx.uid,
          shop_id: ctx.shopId,
          skuId: row.skuId,
          skuName: row.skuName,
          locationId: row.locationId,
          locationName: row.locationName,
          deltaQty: compDelta,
          spokenQty: Number(row.spokenQty),
          unit: row.unit,
          baseUnit: row.baseUnit,
          actionType: 'undo_reversal',
          ...(row.transferGroupId ? { transferGroupId: row.transferGroupId } : {}),
          revertedTxId: row.id,
          actorUid: ctx.uid,
          actorRole: ctx.role,
          idempotencyKey: `undo_${row.id}`,
          syncedToSheet: false,
          createdAtMs: nowMs,
          createdAt: serverTimestamp(),
        });
      }

      const summary = lc.undoSummary(Number(target.spokenQty), target.unit, target.skuName, target.locationName);
      tx.set(storeSubdocRef(ctx.uid, ctx.shopId, 'receipt_logs', crypto.randomUUID()), {
        ownerUid: ctx.uid,
        shop_id: ctx.shopId,
        channel: 'whatsapp_preview',
        recipient: 'Shop Owner',
        messageText: lc.undoReceipt(summary),
        relatedTxId: target.id,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      });

      return {
        revertedTxId: target.id,
        compensatingTxIds,
        revertedActionSummary: summary,
      };
    });
  } catch (err) {
    if (err instanceof ClientGuardrailError) throw err;
    handleFirestoreError(err, OperationType.WRITE, `shops/${ctx.uid}/stores/${ctx.shopId}/inventory_ledger`);
  }
}

export async function buildClientReadback(
  ctx: ClientExecContext,
  toolName: ToolName,
  rawArgs: Record<string, unknown>
): Promise<{
  normalizedArgs: Record<string, unknown>;
  summaryHinglish: string;
  spokenReadback: string;
}> {
  const lang = normalizeAppLang(ctx.lang);
  const lc = LEDGER_COPY[lang];

  const ownerUid = accountRootUid(ctx);

  if (toolName === 'update_stock') {
    const [skuSnap, loc] = await Promise.all([
      getDoc(storeSubdocRef(ownerUid, ctx.shopId, 'skus', String(rawArgs.skuId))),
      resolveLocationStrict(ownerUid, ctx.shopId, String(rawArgs.locationId || ''), lang),
    ]);
    if (!skuSnap.exists()) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: 'Unknown skuId.',
        voiceHintHinglish: lc.itemNotFound,
      });
    }
    const sku = skuSnap.data()!;
    const qty = Number(rawArgs.deltaQty);
    const { unit: resolvedUnit, multiplier } = resolveUnitMultiplier(
      String(sku.baseUnit),
      (sku.unitMultipliers as Record<string, number>) || {},
      String(rawArgs.unit || sku.baseUnit),
      lang
    );
    const baseTotal = qty * multiplier;
    const isDeduct = rawArgs.actionType === 'deduct';
    const actionWord = isDeduct ? lc.readbackDeductWord : lc.readbackAddWord;
    const sign = isDeduct ? '-' : '+';
    const spaced = formatDigitSpacedNumber(qty);
    const summaryHinglish = lc.readbackUpdateSummary(
      sign,
      qty,
      resolvedUnit,
      baseTotal,
      String(sku.baseUnit),
      String(sku.canonicalName),
      loc.name
    );
    const spokenReadback = lc.readbackUpdateSpoken(
      loc.name,
      spaced,
      resolvedUnit,
      String(sku.canonicalName),
      baseTotal,
      String(sku.baseUnit),
      actionWord
    );
    return {
      normalizedArgs: { ...rawArgs, locationId: loc.id, unit: resolvedUnit },
      summaryHinglish,
      spokenReadback,
    };
  }

  if (toolName === 'propose_sale_entry') {
    const [skuSnap, loc] = await Promise.all([
      getDoc(storeSubdocRef(ownerUid, ctx.shopId, 'skus', String(rawArgs.skuId))),
      resolveLocationStrict(ownerUid, ctx.shopId, String(rawArgs.locationId || ''), lang),
    ]);
    if (!skuSnap.exists()) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: 'Unknown skuId.',
        voiceHintHinglish: lc.itemNotFound,
      });
    }
    const sku = skuSnap.data()!;
    const qty = Number(rawArgs.qty);
    const { unit: resolvedUnit, multiplier } = resolveUnitMultiplier(
      String(sku.baseUnit),
      (sku.unitMultipliers as Record<string, number>) || {},
      String(rawArgs.unit || sku.baseUnit),
      lang
    );
    const baseTotal = qty * multiplier;
    const explicitAmt =
      typeof rawArgs.saleAmountInr === 'number' && Number.isFinite(rawArgs.saleAmountInr)
        ? Number(rawArgs.saleAmountInr)
        : Math.round((Number(sku.unitPriceInr || 0) || 100) * baseTotal);
    const mode = String(rawArgs.paymentMode || 'cash');
    const rm = getRuntimeMessages(lang);
    const modeLabel = lc.paymentModeLabel(mode);
    const summaryHinglish = rm.readbackSaleSummary(
      qty,
      resolvedUnit,
      String(sku.canonicalName),
      explicitAmt,
      modeLabel,
      loc.name
    );
    const spokenReadback = rm.readbackSaleSpoken(
      loc.name,
      qty,
      resolvedUnit,
      String(sku.canonicalName),
      explicitAmt,
      modeLabel,
      ctx.role === 'delegate'
    );
    return {
      normalizedArgs: {
        ...rawArgs,
        locationId: loc.id,
        unit: resolvedUnit,
        saleAmountInr: explicitAmt,
        paymentMode: mode,
      },
      summaryHinglish,
      spokenReadback,
    };
  }

  if (toolName === 'transfer_stock') {
    const [skuSnap, src, dst] = await Promise.all([
      getDoc(storeSubdocRef(ctx.uid, ctx.shopId, 'skus', String(rawArgs.skuId))),
      resolveLocationStrict(ctx.uid, ctx.shopId, String(rawArgs.sourceLocationId || ''), lang),
      resolveLocationStrict(ctx.uid, ctx.shopId, String(rawArgs.destinationLocationId || ''), lang),
    ]);
    if (!skuSnap.exists()) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: 'Invalid SKU for transfer.',
        voiceHintHinglish: lc.readbackTransferInvalidSku,
      });
    }
    if (src.id === dst.id) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Source and destination locations must be different.',
        voiceHintHinglish: lc.differentBranchesRequired,
      });
    }
    const sku = skuSnap.data()!;
    const qty = Number(rawArgs.qty);
    const { unit: resolvedUnit, multiplier } = resolveUnitMultiplier(
      String(sku.baseUnit),
      (sku.unitMultipliers as Record<string, number>) || {},
      String(rawArgs.unit || sku.baseUnit),
      lang
    );
    const baseTotal = qty * multiplier;
    const spaced = formatDigitSpacedNumber(qty);
    const summaryHinglish = lc.readbackTransferSummary(
      qty,
      resolvedUnit,
      baseTotal,
      String(sku.baseUnit),
      String(sku.canonicalName),
      src.name,
      dst.name
    );
    const spokenReadback = lc.readbackTransferSpoken(
      src.name,
      dst.name,
      spaced,
      resolvedUnit,
      String(sku.canonicalName)
    );
    return {
      normalizedArgs: {
        ...rawArgs,
        sourceLocationId: src.id,
        destinationLocationId: dst.id,
        unit: resolvedUnit,
      },
      summaryHinglish,
      spokenReadback,
    };
  }

  if (toolName === 'log_udhaar_transaction') {
    const party = await resolvePartyStrict(
      ctx.uid,
      ctx.shopId,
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
    const summaryHinglish = lc.readbackUdhaarSummary(party.name, total, modesText);
    const spokenReadback = lc.readbackUdhaarSpoken(party.name, formatDigitSpacedNumber(total), breakdown);
    return { normalizedArgs: { ...rawArgs, partyId: party.id }, summaryHinglish, spokenReadback };
  }

  const party = await resolvePartyStrict(
    ctx.uid,
    ctx.shopId,
    rawArgs.partyId as string | null,
    rawArgs.partyQuery as string | null,
    lang
  );
  const bal = Number(party.currentBalanceInr);
  const summaryHinglish = lc.readbackReminderSummary(party.name, bal);
  const spokenReadback = lc.readbackReminderSpoken(party.name, formatDigitSpacedNumber(bal));
  return { normalizedArgs: { ...rawArgs, partyId: party.id }, summaryHinglish, spokenReadback };
}

export async function stageClientConfirmation(
  ctx: ClientExecContext,
  toolName: ToolName,
  payloadJson: Record<string, unknown>,
  summaryHinglish: string,
  spokenReadback: string
): Promise<PendingConfirmationDTO> {
  enforceRbac(ctx.role, toolName, normalizeAppLang(ctx.lang));
  const nowMs = Date.now();
  const expiresAtMs = nowMs + CONFIRMATION_TTL_SECONDS * 1000;
  const allPending = await listStoreSubcollection<{ status: string }>(
    ctx.uid,
    ctx.shopId,
    'pending_confirmations'
  );
  const oldPending = allPending.filter((p) => p.status === 'pending');
  if (oldPending.length > 0) {
    const b = writeBatch(firestore);
    for (const p of oldPending) {
      b.update(storeSubdocRef(ctx.uid, ctx.shopId, 'pending_confirmations', p.id), {
        status: 'expired',
        updatedAt: serverTimestamp(),
      });
    }
    await b.commit();
  }

  const confId = crypto.randomUUID();
  try {
    await setDoc(storeSubdocRef(ctx.uid, ctx.shopId, 'pending_confirmations', confId), {
      ownerUid: ctx.uid,
      shop_id: ctx.shopId,
      actorUid: ctx.uid,
      toolName,
      summaryHinglish: summaryHinglish.slice(0, 300),
      spokenReadback: spokenReadback.slice(0, 400),
      payloadJson,
      status: 'pending',
      expiresAtMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `shops/${ctx.uid}/stores/${ctx.shopId}/pending_confirmations/${confId}`
    );
  }

  return {
    id: confId,
    toolName,
    summaryHinglish,
    spokenReadback,
    payloadJson,
    status: 'pending',
    promptedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(expiresAtMs).toISOString(),
  };
}

export async function dispatchClientTool(
  ctx: ClientExecContext,
  toolName: string,
  rawArgs: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const lang = normalizeAppLang(ctx.lang);
  const lc = LEDGER_COPY[lang];
  enforceRbac(ctx.role, toolName, lang);
  const spec = TOOL_REGISTRY[toolName as ToolName];
  const parsed = spec.inputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: parsed.error.issues.map((i) => i.message).join('; '),
      voiceHintHinglish: lc.validationFormatError,
    });
  }
  const data = parsed.data as any;
  switch (toolName as ToolName) {
    case 'resolve_sku':
      return resolveSkuTool(ctx, data) as unknown as Promise<Record<string, unknown>>;
    case 'check_stock_all_locations':
      return checkStockAllLocationsTool(ctx, data);
    case 'get_inventory_overview':
      return getInventoryOverviewTool(ctx, data);
    case 'update_stock':
      if (ctx.role === 'delegate') {
        if (!isDelegationEnabled()) {
          throw new ClientGuardrailError({
            code: ERROR_CODES.FORBIDDEN_RBAC,
            message: 'Delegation is disabled in this environment.',
            voiceHintHinglish: lc.unsupportedAction,
          });
        }
        enforceConfirmationWindow(data.confirmation, lang);
        return submitDelegationProposalInFirestore(ctx, {
          actionKind: 'stock_update',
          skuId: data.skuId,
          locationId: data.locationId,
          deltaQty: data.deltaQty,
          unit: data.unit,
          actionType: data.actionType,
        });
      }
      return updateStockTool(ctx, data);
    case 'propose_sale_entry':
      if (ctx.role === 'delegate') {
        if (!isDelegationEnabled()) {
          throw new ClientGuardrailError({
            code: ERROR_CODES.FORBIDDEN_RBAC,
            message: 'Delegation is disabled in this environment.',
            voiceHintHinglish: lc.unsupportedAction,
          });
        }
        enforceConfirmationWindow(data.confirmation, lang);
        return submitDelegationProposalInFirestore(ctx, {
          actionKind: 'sale_entry',
          skuId: data.skuId,
          locationId: data.locationId,
          deltaQty: data.qty,
          unit: data.unit,
          actionType: 'deduct',
          saleAmountInr: data.saleAmountInr ?? null,
          paymentMode: data.paymentMode || 'cash',
        });
      }
      return applyOwnerSaleEntryTool(ctx, data);
    case 'transfer_stock':
      return transferStockTool(ctx, data);
    case 'get_sales_summary':
      return getSalesSummaryTool(ctx, data) as unknown as Promise<Record<string, unknown>>;
    case 'get_cashflow_briefing':
      return getCashflowBriefingTool(ctx, data) as unknown as Promise<Record<string, unknown>>;
    case 'get_analytics_report':
      return getAnalyticsReportTool(ctx, data) as unknown as Promise<Record<string, unknown>>;
    case 'log_udhaar_transaction':
      return logUdhaarTransactionTool(ctx, data);
    case 'schedule_reminder':
      return scheduleReminderTool(ctx, data);
    case 'undo_last_action':
      return undoLastActionTool(ctx, data);
  }
}

export async function confirmClientAction(
  ctx: ClientExecContext,
  confirmationId: string,
  forceDuplicate = false
) {
  const lang = normalizeAppLang(ctx.lang);
  const lc = LEDGER_COPY[lang];
  const confRef = storeSubdocRef(ctx.uid, ctx.shopId, 'pending_confirmations', confirmationId);
  let snap;
  try {
    snap = await getDoc(confRef);
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.GET,
      `shops/${ctx.uid}/stores/${ctx.shopId}/pending_confirmations/${confirmationId}`
    );
  }
  if (!snap.exists() || snap.data()!.status !== 'pending') {
    throw new ClientGuardrailError({
      code: ERROR_CODES.CONFIRMATION_EXPIRED,
      message: 'Pending confirmation not found or already closed.',
      voiceHintHinglish: lc.confirmationInactive,
    });
  }

  const row = snap.data()!;
  if (Date.now() > Number(row.expiresAtMs)) {
    await updateDoc(confRef, { status: 'expired', updatedAt: serverTimestamp() });
    throw new ClientGuardrailError({
      code: ERROR_CODES.CONFIRMATION_EXPIRED,
      message: 'Confirmation window (25s) expired.',
      voiceHintHinglish: lc.confirmation25sExpired,
    });
  }

  const enrichedPayload = {
    ...(row.payloadJson as Record<string, unknown>),
    forceDuplicate,
    confirmation: {
      confirmedByUser: true,
      confirmationPromptedAt: tsToIso(row.createdAt),
      confirmationId,
    },
  };

  const result = await dispatchClientTool(ctx, String(row.toolName), enrichedPayload);
  try {
    await updateDoc(confRef, { status: 'confirmed', updatedAt: serverTimestamp() });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `shops/${ctx.uid}/stores/${ctx.shopId}/pending_confirmations/${confirmationId}`
    );
  }
  return { toolName: String(row.toolName), result };
}

export async function cancelClientAction(ctx: ClientExecContext, confirmationId: string): Promise<void> {
  const confRef = storeSubdocRef(ctx.uid, ctx.shopId, 'pending_confirmations', confirmationId);
  try {
    const snap = await getDoc(confRef);
    if (snap.exists() && snap.data()!.status === 'pending') {
      await updateDoc(confRef, { status: 'cancelled', updatedAt: serverTimestamp() });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `shops/${ctx.uid}/stores/${ctx.shopId}/pending_confirmations/${confirmationId}`
    );
  }
}

export async function executeGeminiToolCallOnClient(
  ctx: ClientExecContext,
  name: string,
  args: Record<string, unknown>,
  onUiEvent?: (ev: { type: string; payload: unknown }) => void
): Promise<Record<string, unknown>> {
  const lang = normalizeAppLang(ctx.lang);
  const lc = LEDGER_COPY[lang];
  try {
    if (name === 'confirm_pending_action') {
      const confId = String(args.confirmationId || '');
      const out = await confirmClientAction(ctx, confId, Boolean(args.forceDuplicate));
      onUiEvent?.({ type: 'state:updated', payload: out });
      return { ok: true, ...out };
    }
    if (name === 'cancel_pending_action') {
      const confId = String(args.confirmationId || '');
      await cancelClientAction(ctx, confId);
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
      enforceRbac(ctx.role, name, lang);
      const { normalizedArgs, summaryHinglish, spokenReadback } = await buildClientReadback(
        ctx,
        name as ToolName,
        args
      );
      const staged = await stageClientConfirmation(
        ctx,
        name as ToolName,
        normalizedArgs,
        summaryHinglish,
        spokenReadback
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

    const normalizedForDispatch = spec.requiresConfirmation
      ? {
          ...args,
          confirmation: {
            confirmedByUser: Boolean(args.confirmedByUser),
            confirmationPromptedAt: new Date().toISOString(),
          },
        }
      : args;

    const result = await dispatchClientTool(ctx, name, normalizedForDispatch);
    if (spec.executionMode === 'BLOCKING') {
      onUiEvent?.({ type: 'state:updated', payload: { toolName: name, result } });
    }
    return { ok: true, result };
  } catch (err) {
    if (err instanceof ClientGuardrailError) {
      return { ok: false, error: err.toolError };
    }
    console.error(`Client tool ${name} error:`, err);
    return {
      ok: false,
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: err instanceof Error ? err.message : 'Internal tool error',
        voiceHintHinglish: lc.genericToolError,
      },
    };
  }
}

export interface ExcelImportInput {
  fileName: string;
  skus: Array<{
    canonicalName: string;
    aliases: string[];
    baseUnit: string;
    unitMultipliers: Record<string, number>;
    lowStockThreshold: number;
    unitPriceInr?: number;
  }>;
  inventoryRows: Array<{
    skuName: string;
    locationName: string;
    qty: number;
    baseUnit?: string;
    unitPriceInr?: number;
    lowStockThreshold?: number;
    aliases?: string[];
  }>;
  salesRows: Array<{
    skuName: string;
    qtyBase: number;
    totalAmountInr: number;
    paymentMode: 'cash' | 'upi' | 'credit';
    soldAtMs: number;
  }>;
  udhaarRows: Array<{
    partyName: string;
    partyType: 'customer' | 'supplier';
    phone?: string;
    balanceInr: number;
    dueDate?: string;
    entryType: 'receivable' | 'payable';
  }>;
}

export interface ExcelImportResult {
  skusUpserted: number;
  balancesUpdated: number;
  salesImported: number;
  partiesUpserted: number;
  summaryText: string;
}

export async function importExcelDataToFirestore(
  accountUid: string,
  shopId: string,
  input: ExcelImportInput,
  lang: AppLang = 'hi'
): Promise<ExcelImportResult> {
  const [existingLocs, existingSkus, existingBalances, existingParties] = await Promise.all([
    listStoreSubcollection<{ name: string; isDefault: boolean }>(accountUid, shopId, 'locations'),
    listStoreSubcollection<{
      canonicalName: string;
      aliases: string[];
      baseUnit: string;
      unitMultipliers: Record<string, number>;
      lowStockThreshold: number;
      unitPriceInr?: number;
      createdAt: unknown;
    }>(accountUid, shopId, 'skus'),
    listStoreSubcollection<{ skuId: string; locationId: string; baseQty: number }>(
      accountUid,
      shopId,
      'stock_balances'
    ),
    listStoreSubcollection<{ name: string; partyType: string; phone?: string; currentBalanceInr: number }>(
      accountUid,
      shopId,
      'parties'
    ),
  ]);

  const ops: Array<(b: ReturnType<typeof writeBatch>) => void> = [];

  const locByKey = new Map(existingLocs.map((l) => [l.name.toLowerCase().replace(/\s+/g, ''), l]));
  const ensureLoc = (name: string) => {
    const clean = name.trim().slice(0, 80) || 'Main Store';
    const key = clean.toLowerCase().replace(/\s+/g, '');
    const found = locByKey.get(key);
    if (found) return found.id;
    const newId = crypto.randomUUID();
    const record = { id: newId, name: clean, isDefault: locByKey.size === 0 };
    locByKey.set(key, record);
    ops.push((b) =>
      b.set(storeSubdocRef(accountUid, shopId, 'locations', newId), {
        ownerUid: accountUid,
        shop_id: shopId,
        name: clean,
        isDefault: record.isDefault,
        createdAt: serverTimestamp(),
      })
    );
    return newId;
  };

  const skuByKey = new Map(existingSkus.map((s) => [s.canonicalName.toLowerCase().trim(), s]));
  let skusUpserted = 0;

  const ensureSku = (spec: {
    canonicalName: string;
    aliases?: string[];
    baseUnit?: string;
    unitMultipliers?: Record<string, number>;
    lowStockThreshold?: number;
    unitPriceInr?: number;
  }): string => {
    const cleanName = spec.canonicalName.trim().slice(0, 150);
    const key = cleanName.toLowerCase();
    const existing = skuByKey.get(key);
    if (existing) {
      const nextAliases = Array.from(
        new Set([...(existing.aliases || []), ...(spec.aliases || []), cleanName.toLowerCase()])
      )
        .filter(Boolean)
        .slice(0, 10);
      const mergedPrice =
        typeof spec.unitPriceInr === 'number' && spec.unitPriceInr >= 0
          ? spec.unitPriceInr
          : existing.unitPriceInr;
      const mergedThreshold =
        typeof spec.lowStockThreshold === 'number' && spec.lowStockThreshold >= 0
          ? spec.lowStockThreshold
          : Number(existing.lowStockThreshold);

      const updatePayload: Record<string, unknown> = {
        aliases: nextAliases.length > 0 ? nextAliases : [key],
        lowStockThreshold: mergedThreshold,
      };
      if (typeof mergedPrice === 'number' && mergedPrice >= 0) {
        updatePayload.unitPriceInr = mergedPrice;
      }
      ops.push((b) => b.update(storeSubdocRef(accountUid, shopId, 'skus', existing.id), updatePayload));
      skusUpserted += 1;
      return existing.id;
    }

    const newId = crypto.randomUUID();
    const aliases = Array.from(new Set([key, ...(spec.aliases || [])]))
      .filter(Boolean)
      .slice(0, 10);
    const baseUnit = (spec.baseUnit || 'unit').trim().slice(0, 40) || 'unit';
    const threshold = Math.max(0, Number(spec.lowStockThreshold ?? 10));
    const unitMultipliers = spec.unitMultipliers || {};

    const createPayload: Record<string, unknown> = {
      ownerUid: accountUid,
      shop_id: shopId,
      canonicalName: cleanName,
      aliases: aliases.length > 0 ? aliases : [key],
      baseUnit,
      unitMultipliers,
      lowStockThreshold: threshold,
      createdAt: serverTimestamp(),
    };
    if (typeof spec.unitPriceInr === 'number' && spec.unitPriceInr >= 0) {
      createPayload.unitPriceInr = spec.unitPriceInr;
    }

    skuByKey.set(key, {
      id: newId,
      canonicalName: cleanName,
      aliases,
      baseUnit,
      unitMultipliers,
      lowStockThreshold: threshold,
      unitPriceInr: spec.unitPriceInr,
      createdAt: serverTimestamp(),
    });
    ops.push((b) => b.set(storeSubdocRef(accountUid, shopId, 'skus', newId), createPayload));
    skusUpserted += 1;
    return newId;
  };

  for (const s of input.skus) {
    ensureSku(s);
  }

  const existingBalSet = new Set(existingBalances.map((b) => `${b.skuId}_${b.locationId}`));
  let balancesUpdated = 0;
  for (const row of input.inventoryRows) {
    if (!row.skuName.trim()) continue;
    const skuId = ensureSku({
      canonicalName: row.skuName,
      aliases: row.aliases,
      baseUnit: row.baseUnit,
      lowStockThreshold: row.lowStockThreshold,
      unitPriceInr: row.unitPriceInr,
    });
    const locId = ensureLoc(row.locationName);
    const balId = `${skuId}_${locId}`;
    const qty = Math.max(0, Number(row.qty) || 0);
    const balRef = storeSubdocRef(accountUid, shopId, 'stock_balances', balId);

    if (existingBalSet.has(balId)) {
      ops.push((b) => b.update(balRef, { baseQty: qty, updatedAt: serverTimestamp() }));
    } else {
      existingBalSet.add(balId);
      ops.push((b) =>
        b.set(balRef, {
          ownerUid: accountUid,
          shop_id: shopId,
          skuId,
          locationId: locId,
          baseQty: qty,
          updatedAt: serverTimestamp(),
        })
      );
    }
    balancesUpdated += 1;
  }

  let salesImported = 0;
  const importedSalesForRollups: Array<{
    totalAmountInr: number;
    paymentMode: 'cash' | 'upi' | 'credit';
    soldAtMs: number;
  }> = [];
  for (const sale of input.salesRows) {
    if (!sale.skuName.trim()) continue;
    const skuId = ensureSku({ canonicalName: sale.skuName });
    const qtyBase = Math.max(1, Number(sale.qtyBase) || 1);
    const totalAmountInr = Math.max(0, Number(sale.totalAmountInr) || 0);
    const soldAtMs = sale.soldAtMs || Date.now();
    ops.push((b) =>
      b.set(storeSubdocRef(accountUid, shopId, 'sales_ledger', crypto.randomUUID()), {
        ownerUid: accountUid,
        shop_id: shopId,
        skuId,
        qtyBase,
        totalAmountInr,
        paymentMode: sale.paymentMode,
        soldAtMs,
        createdAt: serverTimestamp(),
      })
    );
    importedSalesForRollups.push({ totalAmountInr, paymentMode: sale.paymentMode, soldAtMs });
    salesImported += 1;
  }

  const partyByKey = new Map(existingParties.map((p) => [p.name.toLowerCase().trim(), p]));
  let partiesUpserted = 0;
  for (const p of input.udhaarRows) {
    const cleanName = p.partyName.trim().slice(0, 120);
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    const existing = partyByKey.get(key);
    let partyId: string;

    if (existing) {
      partyId = existing.id;
      const partyRef = storeSubdocRef(accountUid, shopId, 'parties', partyId);
      ops.push((b) => b.update(partyRef, { currentBalanceInr: Number(p.balanceInr) || 0 }));
    } else {
      partyId = crypto.randomUUID();
      const docPayload: Record<string, unknown> = {
        ownerUid: accountUid,
        shop_id: shopId,
        name: cleanName,
        partyType: p.partyType,
        currentBalanceInr: Number(p.balanceInr) || 0,
        createdAt: serverTimestamp(),
      };
      if (p.phone) docPayload.phone = p.phone.slice(0, 24);
      partyByKey.set(key, {
        id: partyId,
        name: cleanName,
        partyType: p.partyType,
        phone: p.phone,
        currentBalanceInr: Number(p.balanceInr) || 0,
      });
      ops.push((b) => b.set(storeSubdocRef(accountUid, shopId, 'parties', partyId), docPayload));
    }

    if (Number(p.balanceInr) > 0) {
      const cfPayload: Record<string, unknown> = {
        ownerUid: accountUid,
        shop_id: shopId,
        partyId,
        partyName: cleanName,
        entryType: p.entryType,
        category: p.entryType === 'payable' ? 'supplier_bill' : 'udhaar',
        amountInr: Number(p.balanceInr),
        status: 'open',
        actorUid: accountUid,
        createdAt: serverTimestamp(),
      };
      if (p.dueDate) cfPayload.dueDate = p.dueDate.slice(0, 20);
      ops.push((b) => b.set(storeSubdocRef(accountUid, shopId, 'cashflow_ledger', crypto.randomUUID()), cfPayload));
    }
    partiesUpserted += 1;
  }

  const lc = LEDGER_COPY[normalizeAppLang(lang)];
  const summaryText = lc.excelSummary(
    input.fileName,
    skusUpserted,
    balancesUpdated,
    salesImported,
    partiesUpserted
  );

  ops.push((b) =>
    b.set(storeSubdocRef(accountUid, shopId, 'receipt_logs', crypto.randomUUID()), {
      ownerUid: accountUid,
      shop_id: shopId,
      channel: 'whatsapp_preview',
      recipient: 'Shop Owner',
      messageText: summaryText.slice(0, 400),
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    })
  );

  const CHUNK_SIZE = 350;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(firestore);
    const slice = ops.slice(i, i + CHUNK_SIZE);
    for (const apply of slice) {
      apply(batch);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `shops/${accountUid}/stores/${shopId}`);
    }
  }

  if (importedSalesForRollups.length > 0) {
    enqueueDeferredLedgerWrite({
      label: `excel_sales_rollups:${shopId}`,
      run: () => upsertSalesRollupsIncrement(accountUid, shopId, importedSalesForRollups, false),
    });
  }

  return {
    skusUpserted,
    balancesUpdated,
    salesImported,
    partiesUpserted,
    summaryText,
  };
}

export async function verifyAdminPinInFirestore(uid: string, pin: string): Promise<void> {
  const cleanPin = pin.trim();
  if (!cleanPin) {
    throw new Error('Please enter the 4-digit Admin PIN (Demo PIN: 1234)');
  }
  const shopPath = `shops/${uid}`;
  let snap;
  try {
    snap = await getDoc(doc(firestore, 'shops', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, shopPath);
  }
  if (!snap.exists()) {
    throw new Error('Shop profile not initialized.');
  }
  const shopData = snap.data();
  const hash = await sha256Hex(cleanPin);
  if (hash !== shopData.ownerPinHash) {
    throw new Error('Incorrect Admin PIN. Demo PIN: 1234');
  }
}

interface SeedAdminShopRow {
  shopId: string;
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
}

function buildSeedAdminShops(
  accountUid: string,
  activeShopId: string,
  currentShopName: string,
  totalReceiptsCount: number
): SeedAdminShopRow[] {
  const rows: Array<Omit<SeedAdminShopRow, 'shopId'>> = [
    {
      tenantShopId: 'shop_gupta',
      shopName:
        activeShopId === 'shop_gupta' && currentShopName
          ? currentShopName.slice(0, 120)
          : 'Gupta Kirana & General Store',
      city: 'Pune, MH',
      isCurrentShop: activeShopId === 'shop_gupta',
      planTier: 'pro',
      planPriceInr: ADMIN_PLAN_CONFIG.pro.priceInr,
      status: 'active',
      voiceMinutesUsed: 42.5,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.pro.voiceMinutesLimit,
      toolCallsCount: 18,
      whatsappReceiptsCount: activeShopId === 'shop_gupta' ? Math.max(totalReceiptsCount, 6) : 6,
      estimatedApiCostInr: 31,
    },
    {
      tenantShopId: 'shop_patil',
      shopName: 'Patil Kirana & General',
      city: 'Kolhapur, MH',
      isCurrentShop: activeShopId === 'shop_patil',
      planTier: 'starter',
      planPriceInr: ADMIN_PLAN_CONFIG.starter.priceInr,
      status: 'active',
      voiceMinutesUsed: 148,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.starter.voiceMinutesLimit,
      toolCallsCount: 74,
      whatsappReceiptsCount: 38,
      estimatedApiCostInr: 107,
    },
    {
      tenantShopId: 'shop_ganesh',
      shopName: 'Shree Ganesh Supermart',
      city: 'Nagpur, MH',
      isCurrentShop: activeShopId === 'shop_ganesh',
      planTier: 'pro',
      planPriceInr: ADMIN_PLAN_CONFIG.pro.priceInr,
      status: 'active',
      voiceMinutesUsed: 318,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.pro.voiceMinutesLimit,
      toolCallsCount: 166,
      whatsappReceiptsCount: 92,
      estimatedApiCostInr: 229,
    },
    {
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
    },
    {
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
    },
    {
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
    },
    {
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
    },
    {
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
    },
  ];
  return rows.map((row) => ({ ...row, shopId: accountUid }));
}

function buildSeedIvrLogs(currentShopName: string): Array<{
  id: string;
  tenantShopId: string;
  shopName: string;
  actorRole: UserRole;
  language: string;
  durationSeconds: number;
  toolsTriggered: string[];
  guardrailStatus: IvrGuardrailStatus;
  transcriptLines: string[];
  hasSampleAudio: boolean;
  createdAtMs: number;
}> {
  const now = Date.now();
  const min = 60 * 1000;
  return [
    {
      id: 'seed_ivr_hi_1',
      tenantShopId: 'shop_gupta',
      shopName: (currentShopName || 'Gupta Kirana & General Store').slice(0, 120),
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
      hasSampleAudio: true,
      createdAtMs: now - 25 * min,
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
      hasSampleAudio: true,
      createdAtMs: now - 95 * min,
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
      hasSampleAudio: true,
      createdAtMs: now - 3 * 60 * min,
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
        'Munim Ji: క్షమించండి, నేను కేవలం మీ దుకాణం సేల్స్, స్టాక్ మరియు ఉధార్ ఖాతాలో మాత్రమే సహాయం చేయగలను. మీకు ఏదైనా ఐటమ్ స్టాక్ చెక్ చేయాలా?',
      ],
      hasSampleAudio: true,
      createdAtMs: now - 6 * 60 * min,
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
        'User: कल नागपुर का मौसम कैसा रहेगा और कोई बढ़िया जोक सुनाओ।',
        'Munim Ji: माफ़ कीजिए, मैं सिर्फ़ आपकी दुकान की बिक्री, स्टॉक, रीस्टॉकिंग और कैश फ्लो में मदद कर सकता हूँ। क्या आपको कोई स्टॉक या हिसाब चेक करना है?',
      ],
      hasSampleAudio: true,
      createdAtMs: now - 11 * 60 * min,
    },
  ];
}

export async function listShopInvites(accountUid: string): Promise<ShopInviteDTO[]> {
  const rows = await listAccountSubcollection<{
    inviteCode: string;
    shopName: string;
    ownerContact: string;
    planTier: AdminPlanTier;
    planPriceInr: number;
    voiceMinutesLimit: number;
    status: InviteStatus;
    activatedShopId?: string;
    expiresAtMs: number;
    createdAt: unknown;
  }>(accountUid, 'shop_invitations');

  const nowMs = Date.now();
  return rows
    .map((r) => {
      const effectiveStatus: InviteStatus =
        r.status === 'pending' && nowMs > Number(r.expiresAtMs) ? 'expired' : r.status;
      return {
        id: r.id,
        inviteCode: r.inviteCode,
        shopName: r.shopName,
        ownerContact: r.ownerContact,
        planTier: r.planTier,
        planPriceInr: Number(r.planPriceInr),
        voiceMinutesLimit: Number(r.voiceMinutesLimit),
        status: effectiveStatus,
        activatedShopId: r.activatedShopId || null,
        expiresAtMs: Number(r.expiresAtMs),
        createdAt: tsToIso(r.createdAt),
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function createShopInvite(
  accountUid: string,
  input: { shopName: string; ownerContact: string; planTier: AdminPlanTier }
): Promise<ShopInviteDTO> {
  const cleanShop = input.shopName.trim().slice(0, 120);
  const cleanContact = input.ownerContact.trim().slice(0, 160);
  if (!cleanShop || cleanContact.length < 3) {
    throw new Error('Shop Name and Owner Phone/Email are required.');
  }
  const existingInvites = await listShopInvites(accountUid);
  const existingCodes = new Set(existingInvites.map((i) => i.inviteCode));
  let inviteCode = '';
  for (let i = 0; i < 10; i++) {
    const candidate = `VM-${1000 + Math.floor(Math.random() * 9000)}`;
    if (!existingCodes.has(candidate)) {
      inviteCode = candidate;
      break;
    }
  }
  if (!inviteCode) inviteCode = `VM-${Date.now().toString().slice(-4)}`;

  const cfg = ADMIN_PLAN_CONFIG[input.planTier];
  const inviteId = crypto.randomUUID();
  const expiresAtMs = Date.now() + 48 * 3600 * 1000;

  try {
    await setDoc(doc(firestore, 'shops', accountUid, 'shop_invitations', inviteId), {
      ownerUid: accountUid,
      inviteCode,
      shopName: cleanShop,
      ownerContact: cleanContact,
      planTier: input.planTier,
      planPriceInr: cfg.priceInr,
      voiceMinutesLimit: cfg.voiceMinutesLimit,
      status: 'pending',
      expiresAtMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `shops/${accountUid}/shop_invitations/${inviteId}`);
  }

  return {
    id: inviteId,
    inviteCode,
    shopName: cleanShop,
    ownerContact: cleanContact,
    planTier: input.planTier,
    planPriceInr: cfg.priceInr,
    voiceMinutesLimit: cfg.voiceMinutesLimit,
    status: 'pending',
    activatedShopId: null,
    expiresAtMs,
    createdAt: new Date().toISOString(),
  };
}

function contactsMatch(expectedContact: string, enteredContact: string): boolean {
  const exp = expectedContact.trim().toLowerCase();
  const ent = enteredContact.trim().toLowerCase();
  if (!exp || !ent) return false;
  if (exp === ent) return true;
  const expDigits = exp.replace(/\D/g, '');
  const entDigits = ent.replace(/\D/g, '');
  if (expDigits.length >= 10 && entDigits.length >= 10) {
    return expDigits.slice(-10) === entDigits.slice(-10);
  }
  return false;
}

export async function activateShopWithInvite(
  accountUid: string,
  input: { inviteCode: string; ownerContact: string },
  lang: AppLang = 'hi'
): Promise<{ shopId: string; shopName: string }> {
  const lc = LEDGER_COPY[normalizeAppLang(lang)];
  const cleanCode = input.inviteCode.trim().toUpperCase();
  const cleanContact = input.ownerContact.trim();
  if (!cleanCode || !cleanContact) {
    throw new Error(lc.inviteFieldsRequired);
  }

  const invites = await listShopInvites(accountUid);
  const match = invites.find((i) => i.inviteCode.toUpperCase() === cleanCode);
  if (!match) {
    throw new Error(lc.inviteInvalidOrMissing);
  }
  if (match.status === 'used') {
    throw new Error(lc.inviteAlreadyUsed);
  }
  if (match.status === 'expired' || Date.now() > match.expiresAtMs) {
    await updateDoc(doc(firestore, 'shops', accountUid, 'shop_invitations', match.id), {
      status: 'expired',
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
    throw new Error(lc.inviteExpired);
  }
  if (!contactsMatch(match.ownerContact, cleanContact)) {
    throw new Error(lc.inviteWrongContact(match.ownerContact));
  }

  const newShopId = `shop_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const existingAdminShops = await listAccountSubcollection<{ isCurrentShop: boolean }>(
    accountUid,
    'admin_shops'
  );

  const batch = writeBatch(firestore);

  batch.set(storeDocRef(accountUid, newShopId), {
    ownerUid: accountUid,
    shop_id: newShopId,
    name: match.shopName,
    city: 'India',
    ownerPhone: match.ownerContact,
    morningRoutineEnabled: true,
    eveningRoutineEnabled: true,
    isSeeded: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const locs = [
    { id: `${newShopId}_loc_main`, name: 'Main Store', isDefault: true },
    { id: `${newShopId}_loc_godown`, name: 'Godown', isDefault: false },
    { id: `${newShopId}_loc_branch2`, name: 'Branch 2', isDefault: false },
  ];
  for (const loc of locs) {
    batch.set(storeSubdocRef(accountUid, newShopId, 'locations', loc.id), {
      ownerUid: accountUid,
      shop_id: newShopId,
      name: loc.name,
      isDefault: loc.isDefault,
      createdAt: serverTimestamp(),
    });
  }

  batch.set(storeSubdocRef(accountUid, newShopId, 'receipt_logs', `${newShopId}_welcome`), {
    ownerUid: accountUid,
    shop_id: newShopId,
    channel: 'whatsapp_preview',
    recipient: match.ownerContact,
    messageText: lc.welcomeInviteReceipt(
      match.shopName,
      ADMIN_PLAN_CONFIG[match.planTier].label,
      match.inviteCode
    ),
    createdAtMs: Date.now(),
    createdAt: serverTimestamp(),
  });

  batch.update(doc(firestore, 'shops', accountUid, 'shop_invitations', match.id), {
    status: 'used',
    activatedShopId: newShopId,
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(firestore, 'shops', accountUid), {
    activeShopId: newShopId,
    updatedAt: serverTimestamp(),
  });

  for (const s of existingAdminShops) {
    if (s.isCurrentShop) {
      batch.update(doc(firestore, 'shops', accountUid, 'admin_shops', s.id), {
        isCurrentShop: false,
        updatedAt: serverTimestamp(),
      });
    }
  }

  batch.set(doc(firestore, 'shops', accountUid, 'admin_shops', newShopId), {
    shopId: accountUid,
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
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shops/${accountUid}/stores/${newShopId}`);
  }

  return { shopId: newShopId, shopName: match.shopName };
}

export async function seedAndLoadAdminState(
  accountUid: string,
  activeShopId: string,
  currentShopName: string,
  totalReceiptsCount: number
): Promise<{ shops: AdminShopDTO[]; ivrLogs: IvrLogDTO[]; invites: ShopInviteDTO[] }> {
  const [existingShops, existingIvr, existingInvites] = await Promise.all([
    listAccountSubcollection<{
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
      createdAt: unknown;
      updatedAt: unknown;
    }>(accountUid, 'admin_shops'),
    listAccountSubcollection<{
      tenantShopId: string;
      shopName: string;
      actorRole: UserRole;
      language: string;
      durationSeconds: number;
      toolsTriggered: string[];
      guardrailStatus: IvrGuardrailStatus;
      transcriptLines: string[];
      audioDataUrl?: string;
      hasSampleAudio: boolean;
      createdAtMs: number;
      createdAt: unknown;
    }>(accountUid, 'ivr_logs'),
    listShopInvites(accountUid),
  ]);

  const existingShopIds = new Set(existingShops.map((s) => s.id));
  const existingIvrIds = new Set(existingIvr.map((l) => l.id));
  const seedShops = buildSeedAdminShops(accountUid, activeShopId, currentShopName, totalReceiptsCount);
  const seedLogs = buildSeedIvrLogs(currentShopName);

  const batch = writeBatch(firestore);
  let pendingWrites = 0;

  for (const s of seedShops) {
    if (!existingShopIds.has(s.tenantShopId)) {
      batch.set(doc(firestore, 'shops', accountUid, 'admin_shops', s.tenantShopId), {
        ...s,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      pendingWrites += 1;
    }
  }

  for (const l of seedLogs) {
    if (!existingIvrIds.has(l.id)) {
      batch.set(doc(firestore, 'shops', accountUid, 'ivr_logs', l.id), {
        shopId: accountUid,
        tenantShopId: l.tenantShopId,
        shopName: l.shopName,
        actorRole: l.actorRole,
        language: l.language,
        durationSeconds: l.durationSeconds,
        toolsTriggered: l.toolsTriggered,
        guardrailStatus: l.guardrailStatus,
        transcriptLines: l.transcriptLines,
        hasSampleAudio: l.hasSampleAudio,
        createdAtMs: l.createdAtMs,
        createdAt: serverTimestamp(),
      });
      pendingWrites += 1;
    }
  }

  for (const existing of existingShops) {
    if (existing.id === 'current_shop') continue;
    const shouldBeCurrent = existing.id === activeShopId;
    if (shouldBeCurrent) {
      const cleanName = (currentShopName || existing.shopName).slice(0, 120);
      const nextReceipts = Math.max(Number(existing.whatsappReceiptsCount), totalReceiptsCount);
      if (
        cleanName !== existing.shopName ||
        nextReceipts !== existing.whatsappReceiptsCount ||
        !existing.isCurrentShop
      ) {
        batch.update(doc(firestore, 'shops', accountUid, 'admin_shops', existing.id), {
          shopName: cleanName,
          isCurrentShop: true,
          whatsappReceiptsCount: nextReceipts,
          updatedAt: serverTimestamp(),
        });
        pendingWrites += 1;
      }
    } else if (existing.isCurrentShop) {
      batch.update(doc(firestore, 'shops', accountUid, 'admin_shops', existing.id), {
        isCurrentShop: false,
        updatedAt: serverTimestamp(),
      });
      pendingWrites += 1;
    }
  }

  if (pendingWrites > 0) {
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `shops/${accountUid}/admin_shops`);
    }
  }

  const [finalShops, finalIvr] =
    pendingWrites > 0
      ? await Promise.all([
          listAccountSubcollection<{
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
            createdAt: unknown;
            updatedAt: unknown;
          }>(accountUid, 'admin_shops'),
          listAccountSubcollection<{
            tenantShopId: string;
            shopName: string;
            actorRole: UserRole;
            language: string;
            durationSeconds: number;
            toolsTriggered: string[];
            guardrailStatus: IvrGuardrailStatus;
            transcriptLines: string[];
            audioDataUrl?: string;
            hasSampleAudio: boolean;
            createdAtMs: number;
            createdAt: unknown;
          }>(accountUid, 'ivr_logs'),
        ])
      : [existingShops, existingIvr];

  const shops: AdminShopDTO[] = finalShops
    .filter((s) => s.id !== 'current_shop')
    .map((s) => ({
      id: s.id,
      tenantShopId: s.tenantShopId,
      shopName: s.shopName,
      city: s.city,
      isCurrentShop: Boolean(s.isCurrentShop),
      planTier: s.planTier,
      planPriceInr: Number(s.planPriceInr),
      status: s.status,
      voiceMinutesUsed: Number(s.voiceMinutesUsed),
      voiceMinutesLimit: Number(s.voiceMinutesLimit),
      toolCallsCount: Number(s.toolCallsCount),
      whatsappReceiptsCount: Number(s.whatsappReceiptsCount),
      estimatedApiCostInr: Number(s.estimatedApiCostInr),
      createdAt: tsToIso(s.createdAt),
      updatedAt: tsToIso(s.updatedAt),
    }))
    .sort((a, b) => Number(b.isCurrentShop) - Number(a.isCurrentShop) || b.voiceMinutesUsed - a.voiceMinutesUsed);

  const ivrLogs: IvrLogDTO[] = finalIvr
    .map((l) => ({
      id: l.id,
      tenantShopId: l.tenantShopId,
      shopName: l.shopName,
      actorRole: l.actorRole,
      language: l.language,
      durationSeconds: Number(l.durationSeconds),
      toolsTriggered: Array.isArray(l.toolsTriggered) ? l.toolsTriggered : [],
      guardrailStatus: l.guardrailStatus,
      transcriptLines: Array.isArray(l.transcriptLines) ? l.transcriptLines : [],
      audioDataUrl: l.audioDataUrl || null,
      hasSampleAudio: Boolean(l.hasSampleAudio),
      createdAtMs: Number(l.createdAtMs),
      createdAt: tsToIso(l.createdAt),
    }))
    .sort((a, b) => b.createdAtMs - a.createdAtMs);

  return { shops, ivrLogs, invites: existingInvites };
}

export async function updateAdminShopPlan(
  accountUid: string,
  tenantId: string,
  planTier: AdminPlanTier
): Promise<void> {
  const cfg = ADMIN_PLAN_CONFIG[planTier];
  const path = `shops/${accountUid}/admin_shops/${tenantId}`;
  try {
    await updateDoc(doc(firestore, 'shops', accountUid, 'admin_shops', tenantId), {
      planTier,
      planPriceInr: cfg.priceInr,
      voiceMinutesLimit: cfg.voiceMinutesLimit,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleAdminShopStatus(
  accountUid: string,
  tenantId: string,
  nextStatus: AdminShopStatus
): Promise<void> {
  const path = `shops/${accountUid}/admin_shops/${tenantId}`;
  try {
    await updateDoc(doc(firestore, 'shops', accountUid, 'admin_shops', tenantId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function recordLiveIvrSession(
  accountUid: string,
  input: {
    tenantShopId: string;
    shopName: string;
    actorRole: UserRole;
    language: string;
    durationSeconds: number;
    toolsTriggered: string[];
    guardrailStatus: IvrGuardrailStatus;
    transcriptLines: string[];
    audioDataUrl: string | null;
    totalReceiptsCount: number;
  }
): Promise<void> {
  const cleanShopName = (input.shopName || 'Gupta Kirana & General Store').slice(0, 120);
  const tenantId = (input.tenantShopId || 'shop_gupta').slice(0, 120);
  const logId = crypto.randomUUID();
  const durationSec = Math.max(1, Math.round(input.durationSeconds));
  const boundedTools = Array.from(new Set(input.toolsTriggered)).slice(0, 20);
  const boundedLines = input.transcriptLines
    .map((line) => line.trim().slice(0, 420))
    .filter(Boolean)
    .slice(0, 60);

  const logPayload: Record<string, unknown> = {
    shopId: accountUid,
    tenantShopId: tenantId,
    shopName: cleanShopName,
    actorRole: input.actorRole,
    language: (input.language || 'Hindi').slice(0, 40),
    durationSeconds: durationSec,
    toolsTriggered: boundedTools,
    guardrailStatus: input.guardrailStatus,
    transcriptLines: boundedLines.length > 0 ? boundedLines : ['Session recorded (no speech transcribed).'],
    hasSampleAudio: !input.audioDataUrl,
    createdAtMs: Date.now(),
    createdAt: serverTimestamp(),
  };
  if (input.audioDataUrl && input.audioDataUrl.length <= 450000) {
    logPayload.audioDataUrl = input.audioDataUrl;
  }

  const currentShopRef = doc(firestore, 'shops', accountUid, 'admin_shops', tenantId);
  let currentSnap;
  try {
    currentSnap = await getDoc(currentShopRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `shops/${accountUid}/admin_shops/${tenantId}`);
  }

  const addedMinutes = Math.max(0.1, Number((durationSec / 60).toFixed(1)));
  const addedCostInr = Math.max(0.2, Number((addedMinutes * 0.72).toFixed(2)));
  const batch = writeBatch(firestore);
  batch.set(doc(firestore, 'shops', accountUid, 'ivr_logs', logId), logPayload);

  if (currentSnap.exists()) {
    const prev = currentSnap.data();
    batch.update(currentShopRef, {
      shopName: cleanShopName,
      voiceMinutesUsed: Number((Number(prev.voiceMinutesUsed || 0) + addedMinutes).toFixed(1)),
      toolCallsCount: Number(prev.toolCallsCount || 0) + input.toolsTriggered.length,
      whatsappReceiptsCount: Math.max(Number(prev.whatsappReceiptsCount || 0), input.totalReceiptsCount),
      estimatedApiCostInr: Number((Number(prev.estimatedApiCostInr || 0) + addedCostInr).toFixed(2)),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(currentShopRef, {
      shopId: accountUid,
      tenantShopId: tenantId,
      shopName: cleanShopName,
      city: 'India',
      isCurrentShop: true,
      planTier: 'starter',
      planPriceInr: ADMIN_PLAN_CONFIG.starter.priceInr,
      status: 'active',
      voiceMinutesUsed: addedMinutes,
      voiceMinutesLimit: ADMIN_PLAN_CONFIG.starter.voiceMinutesLimit,
      toolCallsCount: input.toolsTriggered.length,
      whatsappReceiptsCount: Math.max(1, input.totalReceiptsCount),
      estimatedApiCostInr: addedCostInr,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shops/${accountUid}/ivr_logs/${logId}`);
  }
}

export async function recordAbuseAuditInFirestore(
  accountUid: string,
  input: {
    tenantShopId: string;
    shopName: string;
    actorRole: UserRole;
    language: AppLang;
    source: 'voice' | 'text' | 'live_ws' | 'wake_listener';
    matchedCategory: string;
    maskedSnippet: string;
  }
): Promise<AbuseAuditEventDTO> {
  const auditId = crypto.randomUUID();
  const createdAtMs = Date.now();
  const payload = {
    shopId: accountUid,
    tenantShopId: (input.tenantShopId || 'shop_gupta').slice(0, 120),
    shopName: (input.shopName || 'Gupta Kirana & General Store').slice(0, 120),
    actorRole: input.actorRole,
    language: normalizeAppLang(input.language),
    source: input.source,
    matchedCategory: (input.matchedCategory || 'abusive_language').slice(0, 80),
    maskedSnippet: (input.maskedSnippet || '***').slice(0, 40),
    createdAtMs,
    createdAt: serverTimestamp(),
  };

  const path = `shops/${accountUid}/abuse_audit_logs/${auditId}`;
  try {
    await setDoc(doc(firestore, 'shops', accountUid, 'abuse_audit_logs', auditId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  return {
    id: auditId,
    tenantShopId: payload.tenantShopId,
    shopName: payload.shopName,
    actorRole: payload.actorRole,
    language: payload.language,
    source: payload.source,
    matchedCategory: payload.matchedCategory,
    maskedSnippet: payload.maskedSnippet,
    createdAtMs,
    createdAt: new Date(createdAtMs).toISOString(),
  };
}

export async function listAbuseAuditLogsInFirestore(accountUid: string): Promise<AbuseAuditEventDTO[]> {
  const rows = await listAccountSubcollection<{
    tenantShopId: string;
    shopName: string;
    actorRole: UserRole;
    language: AppLang;
    source: 'voice' | 'text' | 'live_ws' | 'wake_listener';
    matchedCategory: string;
    maskedSnippet: string;
    createdAtMs: number;
    createdAt: unknown;
  }>(accountUid, 'abuse_audit_logs').catch(() => []);

  return rows
    .map((r) => ({
      id: r.id,
      tenantShopId: r.tenantShopId,
      shopName: r.shopName,
      actorRole: r.actorRole,
      language: normalizeAppLang(r.language),
      source: r.source,
      matchedCategory: r.matchedCategory,
      maskedSnippet: r.maskedSnippet,
      createdAtMs: Number(r.createdAtMs || 0),
      createdAt: tsToIso(r.createdAt),
    }))
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, 40);
}

// ---------------------------------------------------------------------------
// Delegation & Approval Access (UAT feature-gated via isDelegationEnabled())
// ---------------------------------------------------------------------------

async function applyOwnerSaleEntryTool(
  ctx: ClientExecContext,
  args: {
    skuId: string;
    locationId: string;
    qty: number;
    unit: string;
    saleAmountInr?: number | null;
    paymentMode?: 'cash' | 'upi' | 'credit';
    confirmation: { confirmedByUser: boolean; confirmationPromptedAt?: string | null };
  }
) {
  const lang = normalizeAppLang(ctx.lang);
  const lc = LEDGER_COPY[lang];
  enforceRbac(ctx.role, 'propose_sale_entry', lang);
  enforceConfirmationWindow(args.confirmation, lang);

  const [skuSnap, loc] = await Promise.all([
    getDoc(storeSubdocRef(ctx.uid, ctx.shopId, 'skus', args.skuId)),
    resolveLocationStrict(ctx.uid, ctx.shopId, args.locationId, lang),
  ]);
  if (!skuSnap.exists()) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: `Unknown skuId=${args.skuId}`,
      voiceHintHinglish: lc.itemNotFound,
    });
  }
  const sku = skuSnap.data()!;
  const { unit: resolvedUnit, multiplier } = resolveUnitMultiplier(
    String(sku.baseUnit),
    (sku.unitMultipliers as Record<string, number>) || {},
    args.unit,
    lang
  );
  const baseQty = args.qty * multiplier;
  const amountInr =
    typeof args.saleAmountInr === 'number' && Number.isFinite(args.saleAmountInr)
      ? Math.max(0, Math.round(args.saleAmountInr))
      : Math.round((Number(sku.unitPriceInr || 0) || 100) * baseQty);
  const paymentMode = args.paymentMode || 'cash';
  const balRef = storeSubdocRef(ctx.uid, ctx.shopId, 'stock_balances', `${args.skuId}_${loc.id}`);
  const txId = crypto.randomUUID();
  const saleId = crypto.randomUUID();
  const nowMs = Date.now();
  const idemKey = await sha256Hex(`${ctx.shopId}:sale:${args.skuId}:${loc.id}:${baseQty}:${nowMs}`);

  const newQty = await runTransaction(firestore, async (tx) => {
    const balSnap = await tx.get(balRef);
    const currentQty = balSnap.exists() ? Number(balSnap.data().baseQty) : 0;
    const nextQty = currentQty - baseQty;
    if (nextQty < 0) {
      throw new ClientGuardrailError({
        code: ERROR_CODES.INSUFFICIENT_STOCK,
        message: `Insufficient stock at ${loc.name}: available=${currentQty}.`,
        voiceHintHinglish: lc.insufficientStock(loc.name, currentQty, String(sku.baseUnit)),
      });
    }
    if (balSnap.exists()) {
      tx.update(balRef, { baseQty: nextQty, updatedAt: serverTimestamp() });
    } else {
      tx.set(balRef, {
        ownerUid: ctx.uid,
        shop_id: ctx.shopId,
        skuId: args.skuId,
        locationId: loc.id,
        baseQty: nextQty,
        updatedAt: serverTimestamp(),
      });
    }
    return nextQty;
  });

  enqueueDeferredLedgerWrite({
    label: `owner_sale:${saleId}`,
    idempotencyKey: idemKey,
    run: async () => {
      const b = writeBatch(firestore);
      b.set(storeSubdocRef(ctx.uid, ctx.shopId, 'inventory_ledger', txId), {
        ownerUid: ctx.uid,
        shop_id: ctx.shopId,
        skuId: args.skuId,
        skuName: String(sku.canonicalName),
        locationId: loc.id,
        locationName: loc.name,
        deltaQty: -baseQty,
        spokenQty: args.qty,
        unit: resolvedUnit,
        baseUnit: String(sku.baseUnit),
        actionType: 'deduct',
        actorUid: ctx.uid,
        actorRole: ctx.role,
        idempotencyKey: idemKey,
        syncedToSheet: false,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      });
      b.set(storeSubdocRef(ctx.uid, ctx.shopId, 'sales_ledger', saleId), {
        ownerUid: ctx.uid,
        shop_id: ctx.shopId,
        skuId: args.skuId,
        qtyBase: baseQty,
        totalAmountInr: amountInr,
        paymentMode,
        soldAtMs: nowMs,
        createdAt: serverTimestamp(),
      });
      await b.commit();
      await upsertSalesRollupsIncrement(ctx.uid, ctx.shopId, [
        { totalAmountInr: amountInr, paymentMode, soldAtMs: nowMs },
      ]);
    },
  });

  return {
    txId,
    saleId,
    skuId: args.skuId,
    canonicalName: String(sku.canonicalName),
    locationId: loc.id,
    locationName: loc.name,
    spokenQty: args.qty,
    spokenUnit: resolvedUnit,
    baseDeltaQty: -baseQty,
    saleAmountInr: amountInr,
    paymentMode,
    newLocationBaseQty: newQty,
  };
}

export async function createDelegationGrantInFirestore(
  ownerUid: string,
  input: {
    ownerName: string;
    shopId: string;
    shopName: string;
    delegateName: string;
    scopeNote?: string;
    durationHours: number;
  }
): Promise<DelegationGrantDTO> {
  if (!isDelegationEnabled()) {
    throw new Error('Delegation feature is disabled in this environment.');
  }
  const cleanDelegateName = input.delegateName.trim().slice(0, 120);
  if (!cleanDelegateName) {
    throw new Error('Delegate name is required.');
  }
  const durationHours = Math.max(0.5, Math.min(720, Number(input.durationHours)));
  if (!Number.isFinite(durationHours)) {
    throw new Error('Finite delegation duration is required (never indefinite).');
  }
  const nowMs = Date.now();
  const expiresAtMs = Math.round(nowMs + durationHours * 3600 * 1000);
  const grantId = crypto.randomUUID();
  const inviteCode = generateDelegationInviteCode();
  const cleanOwnerName = (input.ownerName || 'Shop Owner').trim().slice(0, 120);
  const cleanShopName = (input.shopName || 'Kirana Store').trim().slice(0, 120);
  const cleanScopeNote = (input.scopeNote || 'Stock & sale proposals (Hisab permanently hidden)')
    .trim()
    .slice(0, 200);

  const batch = writeBatch(firestore);
  batch.set(storeSubdocRef(ownerUid, input.shopId, 'delegation_grants', grantId), {
    ownerUid,
    ownerName: cleanOwnerName,
    shop_id: input.shopId,
    shopName: cleanShopName,
    inviteCode,
    delegateName: cleanDelegateName,
    scopeNote: cleanScopeNote,
    durationHours,
    status: 'pending_claim',
    expiresAtMs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(firestore, 'delegation_invites', inviteCode), {
    inviteCode,
    grantId,
    ownerUid,
    ownerName: cleanOwnerName,
    shopId: input.shopId,
    shopName: cleanShopName,
    delegateName: cleanDelegateName,
    scopeNote: cleanScopeNote,
    durationHours,
    status: 'pending_claim',
    expiresAtMs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `shops/${ownerUid}/stores/${input.shopId}/delegation_grants/${grantId}`
    );
  }

  return {
    id: grantId,
    inviteCode,
    ownerUid,
    ownerName: cleanOwnerName,
    shopId: input.shopId,
    shopName: cleanShopName,
    delegateName: cleanDelegateName,
    scopeNote: cleanScopeNote,
    delegateUid: null,
    delegateEmail: null,
    durationHours,
    status: 'pending_claim',
    expiresAtMs,
    claimedAtMs: null,
    revokedAtMs: null,
    createdAt: new Date(nowMs).toISOString(),
  };
}

export async function revokeDelegationGrantInFirestore(
  ownerUid: string,
  shopId: string,
  grant: DelegationGrantDTO
): Promise<void> {
  if (!isDelegationEnabled()) return;
  const batch = writeBatch(firestore);
  batch.update(storeSubdocRef(ownerUid, shopId, 'delegation_grants', grant.id), {
    status: 'revoked',
    revokedAtMs: Date.now(),
    updatedAt: serverTimestamp(),
  });

  const inviteRef = doc(firestore, 'delegation_invites', grant.inviteCode);
  const inviteSnap = await getDoc(inviteRef).catch(() => null);
  if (inviteSnap?.exists()) {
    const invStatus = String(inviteSnap.data()?.status || '');
    if (invStatus === 'pending_claim' || invStatus === 'claimed') {
      batch.update(inviteRef, { status: 'revoked', updatedAt: serverTimestamp() });
    }
  }

  if (grant.delegateUid) {
    const memRef = doc(firestore, 'delegate_memberships', grant.delegateUid);
    const memSnap = await getDoc(memRef).catch(() => null);
    if (
      memSnap?.exists() &&
      memSnap.data()?.grantId === grant.id &&
      memSnap.data()?.status === 'active'
    ) {
      batch.update(memRef, { status: 'revoked', updatedAt: serverTimestamp() });
    }
    const storeDelRef = storeSubdocRef(ownerUid, shopId, 'delegates', grant.delegateUid);
    const storeDelSnap = await getDoc(storeDelRef).catch(() => null);
    if (
      storeDelSnap?.exists() &&
      storeDelSnap.data()?.grantId === grant.id &&
      storeDelSnap.data()?.status === 'active'
    ) {
      batch.update(storeDelRef, { status: 'revoked', updatedAt: serverTimestamp() });
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `shops/${ownerUid}/stores/${shopId}/delegation_grants/${grant.id}`
    );
  }
}

export async function redeemDelegationInviteInFirestore(
  user: User,
  rawInviteCode: string
): Promise<ActiveDelegationSessionDTO> {
  if (!isDelegationEnabled()) {
    throw new Error('Delegation feature is disabled in this environment.');
  }
  const code = normalizeDelegationInviteCode(rawInviteCode);
  if (code.length < 4) {
    throw new Error('Please enter a valid delegation invite code (e.g. DLG-XXXXXX).');
  }
  const inviteRef = doc(firestore, 'delegation_invites', code);
  const inviteSnap = await getDoc(inviteRef).catch((err) =>
    handleFirestoreError(err, OperationType.GET, `delegation_invites/${code}`)
  );
  if (!inviteSnap.exists()) {
    throw new Error('Delegation invite code not found. Check with the shop owner.');
  }
  const inv = inviteSnap.data() as {
    inviteCode: string;
    grantId: string;
    ownerUid: string;
    ownerName: string;
    shopId: string;
    shopName: string;
    delegateName: string;
    scopeNote: string;
    durationHours: number;
    status: string;
    claimedByUid?: string;
    expiresAtMs: number;
  };
  if (inv.ownerUid === user.uid) {
    throw new Error('Sign in with the delegate’s own Google account — owner account cannot claim its own invite.');
  }
  if (Date.now() >= Number(inv.expiresAtMs)) {
    throw new Error('This delegation invite has expired.');
  }
  if (inv.status === 'claimed' && inv.claimedByUid === user.uid) {
    return {
      grantId: inv.grantId,
      inviteCode: inv.inviteCode,
      ownerUid: inv.ownerUid,
      shopId: inv.shopId,
      shopName: inv.shopName,
      delegateName: inv.delegateName,
      delegateEmail: user.email || 'delegate@munimji.app',
      expiresAtMs: Number(inv.expiresAtMs),
      status: 'active',
    };
  }
  if (inv.status !== 'pending_claim') {
    throw new Error('This delegation invite has already been claimed or revoked.');
  }

  const delegateEmail = (user.email || `${user.uid.slice(0, 8)}@delegate.local`).slice(0, 200);
  const delegateName = (inv.delegateName || user.displayName || 'Trusted Delegate').slice(0, 120);
  const claimedAtMs = Date.now();

  const memRef = doc(firestore, 'delegate_memberships', user.uid);
  const storeDelRef = storeSubdocRef(inv.ownerUid, inv.shopId, 'delegates', user.uid);
  const [memSnap, storeDelSnap] = await Promise.all([
    getDoc(memRef).catch(() => null),
    getDoc(storeDelRef).catch(() => null),
  ]);

  const batch = writeBatch(firestore);
  batch.update(inviteRef, {
    status: 'claimed',
    claimedByUid: user.uid,
    updatedAt: serverTimestamp(),
  });
  batch.update(storeSubdocRef(inv.ownerUid, inv.shopId, 'delegation_grants', inv.grantId), {
    status: 'active',
    delegateUid: user.uid,
    delegateEmail,
    claimedAtMs,
    updatedAt: serverTimestamp(),
  });

  if (storeDelSnap?.exists()) {
    batch.update(storeDelRef, {
      grantId: inv.grantId,
      inviteCode: inv.inviteCode,
      delegateName,
      delegateEmail,
      status: 'active',
      expiresAtMs: Number(inv.expiresAtMs),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(storeDelRef, {
      ownerUid: inv.ownerUid,
      shop_id: inv.shopId,
      delegateUid: user.uid,
      grantId: inv.grantId,
      inviteCode: inv.inviteCode,
      delegateName,
      delegateEmail,
      status: 'active',
      expiresAtMs: Number(inv.expiresAtMs),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  if (memSnap?.exists()) {
    batch.update(memRef, {
      ownerUid: inv.ownerUid,
      shopId: inv.shopId,
      shopName: inv.shopName,
      grantId: inv.grantId,
      inviteCode: inv.inviteCode,
      delegateName,
      delegateEmail,
      status: 'active',
      expiresAtMs: Number(inv.expiresAtMs),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(memRef, {
      delegateUid: user.uid,
      ownerUid: inv.ownerUid,
      shopId: inv.shopId,
      shopName: inv.shopName,
      grantId: inv.grantId,
      inviteCode: inv.inviteCode,
      delegateName,
      delegateEmail,
      status: 'active',
      expiresAtMs: Number(inv.expiresAtMs),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `delegation_invites/${inv.inviteCode}`);
  }

  return {
    grantId: inv.grantId,
    inviteCode: inv.inviteCode,
    ownerUid: inv.ownerUid,
    shopId: inv.shopId,
    shopName: inv.shopName,
    delegateName,
    delegateEmail,
    expiresAtMs: Number(inv.expiresAtMs),
    status: 'active',
  };
}

export function subscribeOwnerDelegationProposals(
  ownerUid: string,
  shopId: string,
  onProposals: (proposals: DelegationProposalDTO[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  if (!isDelegationEnabled() || !ownerUid || !shopId) {
    return () => undefined;
  }
  const q = query(
    collection(firestore, 'shops', ownerUid, 'stores', shopId, 'delegation_proposals'),
    where('ownerUid', '==', ownerUid),
    where('shop_id', '==', shopId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => toDelegationProposalDTO(d.id, d.data() as Parameters<typeof toDelegationProposalDTO>[1]))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onProposals(list);
    },
    (err) => {
      console.error('subscribeOwnerDelegationProposals error:', err);
      onError?.(err);
    }
  );
}

export async function submitDelegationProposalInFirestore(
  ctx: ClientExecContext,
  input: {
    actionKind: DelegationActionKind;
    skuId: string;
    locationId: string;
    deltaQty: number;
    unit: string;
    actionType: 'add' | 'deduct';
    saleAmountInr?: number | null;
    paymentMode?: 'cash' | 'upi' | 'credit';
  }
): Promise<Record<string, unknown>> {
  if (!isDelegationEnabled()) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.FORBIDDEN_RBAC,
      message: 'Delegation is disabled in this environment.',
      voiceHintHinglish: LEDGER_COPY[normalizeAppLang(ctx.lang)].unsupportedAction,
    });
  }
  const lang = normalizeAppLang(ctx.lang);
  const lc = LEDGER_COPY[lang];
  const ownerUid = accountRootUid(ctx);
  if (!ctx.grantId) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.FORBIDDEN_RBAC,
      message: 'Active delegation grant missing.',
      voiceHintHinglish: lc.ownerPinRequired,
    });
  }

  const [skuSnap, loc] = await Promise.all([
    getDoc(storeSubdocRef(ownerUid, ctx.shopId, 'skus', input.skuId)),
    resolveLocationStrict(ownerUid, ctx.shopId, input.locationId, lang),
  ]);
  if (!skuSnap.exists()) {
    throw new ClientGuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: `Unknown skuId=${input.skuId}`,
      voiceHintHinglish: lc.itemNotFound,
    });
  }
  const sku = skuSnap.data()!;
  const { unit: resolvedUnit, multiplier } = resolveUnitMultiplier(
    String(sku.baseUnit),
    (sku.unitMultipliers as Record<string, number>) || {},
    input.unit,
    lang
  );
  const baseQtyAbs = Number(input.deltaQty) * multiplier;
  const baseDeltaQty =
    input.actionKind === 'sale_entry' || input.actionType === 'deduct' ? -baseQtyAbs : baseQtyAbs;

  const saleAmountInr =
    input.actionKind === 'sale_entry'
      ? typeof input.saleAmountInr === 'number' && Number.isFinite(input.saleAmountInr)
        ? Math.max(0, Math.round(input.saleAmountInr))
        : Math.round((Number(sku.unitPriceInr || 0) || 100) * baseQtyAbs)
      : undefined;

  const signLabel = baseDeltaQty >= 0 ? `+${input.deltaQty}` : `-${input.deltaQty}`;
  const summaryText =
    input.actionKind === 'sale_entry'
      ? `Sale proposal: ${input.deltaQty} ${resolvedUnit} ${String(sku.canonicalName)} · ${loc.name} (${input.paymentMode || 'cash'})`
      : `Stock proposal: ${signLabel} ${resolvedUnit} ${String(sku.canonicalName)} · ${loc.name}`;

  const proposalId = crypto.randomUUID();
  const nowMs = Date.now();
  const payload: Record<string, unknown> = {
    ownerUid,
    shop_id: ctx.shopId,
    grantId: ctx.grantId,
    delegateUid: ctx.uid,
    delegateName: (ctx.delegateName || 'Delegate').slice(0, 120),
    delegateEmail: (ctx.delegateEmail || 'delegate@munimji.app').slice(0, 200),
    actionKind: input.actionKind,
    summaryText: summaryText.slice(0, 300),
    skuId: input.skuId,
    skuName: String(sku.canonicalName).slice(0, 150),
    locationId: loc.id,
    locationName: loc.name.slice(0, 80),
    spokenQty: Number(input.deltaQty),
    unit: resolvedUnit.slice(0, 40),
    baseDeltaQty,
    status: 'pending',
    createdAtMs: nowMs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.actionKind === 'sale_entry') {
    payload.saleAmountInr = saleAmountInr ?? 0;
    payload.paymentMode = input.paymentMode || 'cash';
  }

  try {
    await setDoc(storeSubdocRef(ownerUid, ctx.shopId, 'delegation_proposals', proposalId), payload);
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `shops/${ownerUid}/stores/${ctx.shopId}/delegation_proposals/${proposalId}`
    );
  }

  return {
    proposalId,
    pendingApproval: true,
    status: 'pending',
    summaryText,
    skuName: String(sku.canonicalName),
    locationName: loc.name,
    spokenQty: Number(input.deltaQty),
    spokenUnit: resolvedUnit,
    baseDeltaQty,
  };
}

export async function reviewDelegationProposalInFirestore(
  ownerUid: string,
  shopId: string,
  proposalId: string,
  decision: 'approved' | 'rejected',
  rejectionReason?: string
): Promise<{ status: 'approved' | 'rejected'; appliedTxId: string | null }> {
  if (!isDelegationEnabled()) {
    throw new Error('Delegation feature is disabled in this environment.');
  }
  const proposalRef = storeSubdocRef(ownerUid, shopId, 'delegation_proposals', proposalId);
  const nowMs = Date.now();
  const appliedTxId = decision === 'approved' ? crypto.randomUUID() : null;

  try {
    await runTransaction(firestore, async (tx) => {
      const propSnap = await tx.get(proposalRef);
      if (!propSnap.exists()) {
        throw new Error('Delegation proposal not found.');
      }
      const p = propSnap.data() as Parameters<typeof toDelegationProposalDTO>[1];
      if (p.status !== 'pending') {
        throw new Error(`Proposal is already ${p.status}.`);
      }

      if (decision === 'rejected') {
        const updatePayload: Record<string, unknown> = {
          status: 'rejected',
          reviewedAtMs: nowMs,
          reviewedByUid: ownerUid,
          updatedAt: serverTimestamp(),
        };
        if (rejectionReason && rejectionReason.trim()) {
          updatePayload.rejectionReason = rejectionReason.trim().slice(0, 200);
        }
        tx.update(proposalRef, updatePayload);
        return;
      }

      const balRef = storeSubdocRef(ownerUid, shopId, 'stock_balances', `${p.skuId}_${p.locationId}`);
      const skuRef = storeSubdocRef(ownerUid, shopId, 'skus', p.skuId);
      const rollupKeys = p.actionKind === 'sale_entry' ? buildRollupKeysForTimestamp(nowMs) : null;
      const dayRef = rollupKeys ? storeSubdocRef(ownerUid, shopId, 'sales_rollups', rollupKeys.dayKey) : null;
      const weekRef = rollupKeys ? storeSubdocRef(ownerUid, shopId, 'sales_rollups', rollupKeys.weekKey) : null;
      const monthRef = rollupKeys ? storeSubdocRef(ownerUid, shopId, 'sales_rollups', rollupKeys.monthKey) : null;

      const [balSnap, skuSnap, daySnap, weekSnap, monthSnap] = await Promise.all([
        tx.get(balRef),
        tx.get(skuRef),
        dayRef ? tx.get(dayRef) : Promise.resolve(null),
        weekRef ? tx.get(weekRef) : Promise.resolve(null),
        monthRef ? tx.get(monthRef) : Promise.resolve(null),
      ]);

      const currentQty = balSnap.exists() ? Number(balSnap.data().baseQty) : 0;
      const deltaQty = Number(p.baseDeltaQty);
      const nextQty = currentQty + deltaQty;
      const skuBaseUnit = skuSnap.exists() ? String(skuSnap.data().baseUnit || p.unit) : p.unit;

      if (nextQty < 0) {
        throw new Error(
          `Insufficient stock at ${p.locationName}: available ${currentQty}, needed ${Math.abs(deltaQty)}.`
        );
      }

      if (balSnap.exists()) {
        tx.update(balRef, { baseQty: nextQty, updatedAt: serverTimestamp() });
      } else {
        tx.set(balRef, {
          ownerUid,
          shop_id: shopId,
          skuId: p.skuId,
          locationId: p.locationId,
          baseQty: nextQty,
          updatedAt: serverTimestamp(),
        });
      }

      const txId = appliedTxId!;
      tx.set(storeSubdocRef(ownerUid, shopId, 'inventory_ledger', txId), {
        ownerUid,
        shop_id: shopId,
        skuId: p.skuId,
        skuName: p.skuName,
        locationId: p.locationId,
        locationName: p.locationName,
        deltaQty,
        spokenQty: Number(p.spokenQty),
        unit: p.unit,
        baseUnit: skuBaseUnit,
        actionType: deltaQty >= 0 ? 'add' : 'deduct',
        actorUid: ownerUid,
        actorRole: 'delegate',
        idempotencyKey: `dlg_${proposalId}`.slice(0, 128),
        syncedToSheet: false,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      });

      if (p.actionKind === 'sale_entry' && rollupKeys && dayRef && weekRef && monthRef) {
        const amt = Math.max(0, Number(p.saleAmountInr || 0));
        const mode = p.paymentMode || 'cash';
        tx.set(storeSubdocRef(ownerUid, shopId, 'sales_ledger', crypto.randomUUID()), {
          ownerUid,
          shop_id: shopId,
          skuId: p.skuId,
          qtyBase: Math.abs(deltaQty),
          totalAmountInr: amt,
          paymentMode: mode,
          soldAtMs: nowMs,
          createdAt: serverTimestamp(),
        });

        const applyRollup = (
          ref: ReturnType<typeof storeSubdocRef>,
          snap: typeof daySnap,
          periodType: RollupPeriodType,
          periodKey: string,
          startMs: number,
          endMs: number
        ) => {
          const addCash = mode === 'cash' ? amt : 0;
          const addUpi = mode === 'upi' ? amt : 0;
          const addCredit = mode === 'credit' ? amt : 0;
          if (snap && snap.exists()) {
            const d = snap.data();
            tx.update(ref, {
              totalSalesInr: Number(d.totalSalesInr || 0) + amt,
              cashInr: Number(d.cashInr || 0) + addCash,
              upiInr: Number(d.upiInr || 0) + addUpi,
              creditInr: Number(d.creditInr || 0) + addCredit,
              transactionCount: Number(d.transactionCount || 0) + 1,
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.set(ref, {
              ownerUid,
              shop_id: shopId,
              periodType,
              periodKey,
              startMs,
              endMs,
              totalSalesInr: amt,
              cashInr: addCash,
              upiInr: addUpi,
              creditInr: addCredit,
              transactionCount: 1,
              updatedAt: serverTimestamp(),
            });
          }
        };

        applyRollup(dayRef, daySnap, 'daily', rollupKeys.dayKey, rollupKeys.dayStartMs, rollupKeys.dayEndMs);
        applyRollup(weekRef, weekSnap, 'weekly', rollupKeys.weekKey, rollupKeys.weekStartMs, rollupKeys.weekEndMs);
        applyRollup(
          monthRef,
          monthSnap,
          'monthly',
          rollupKeys.monthKey,
          rollupKeys.monthStartMs,
          rollupKeys.monthEndMs
        );
      }

      tx.set(storeSubdocRef(ownerUid, shopId, 'receipt_logs', crypto.randomUUID()), {
        ownerUid,
        shop_id: shopId,
        channel: 'whatsapp_preview',
        recipient: 'Shop Owner',
        messageText: `Delegate Approved (${p.delegateName}): ${p.summaryText}`.slice(0, 400),
        relatedTxId: txId,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      });

      tx.update(proposalRef, {
        status: 'approved',
        reviewedAtMs: nowMs,
        reviewedByUid: ownerUid,
        appliedTxId: txId,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof ClientGuardrailError) throw err;
    throw err instanceof Error ? err : new Error('Failed to review delegation proposal.');
  }

  return { status: decision, appliedTxId };
}
