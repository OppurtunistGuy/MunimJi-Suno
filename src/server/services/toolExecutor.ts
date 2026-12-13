import crypto from 'node:crypto';
import { and, desc, eq, gte, inArray, isNull, lte, ne } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  cashflowLedger,
  inventoryLedger,
  locations,
  parties,
  pendingConfirmations,
  receiptLogs,
  reminderJobs,
  salesLedger,
  shops,
  skus,
  stockBalances,
} from '../../db/schema.ts';
import {
  ANALYTICS_SECTIONS,
  CONFIRMATION_TTL_SECONDS,
  ERROR_CODES,
  SKU_DISAMBIGUATION_THRESHOLD,
  TOOL_REGISTRY,
  UNDO_WINDOW_SECONDS,
  formatDigitSpacedNumber,
  type AnalyticsReportDTO,
  type AnalyticsReportToolResultDTO,
  type AnalyticsSection,
  type CashflowBriefingDTO,
  type PendingConfirmationDTO,
  type SalesSummaryDTO,
  type ShopBootstrapDTO,
  type StockSkuDTO,
  type ToolName,
  type UserRole,
  type VoiceLogRowDTO,
  type WeeklySalesPointDTO,
} from '../../shared/toolsContract.ts';
import { redactAnalyticsForDelegate } from '../../shared/delegationPolicy.ts';
import {
  resolveBranchPure,
  resolveSkuCandidates,
} from '../../shared/counterResilience.ts';
import {
  GuardrailError,
  checkRecentDuplicateWrite,
  computeWriteIdempotencyKey,
  enforceConfirmationWindow,
  enforceRbac,
} from './rbacGuard.ts';

export interface ExecutionContext {
  shopId: string;
  uid: string;
  role: UserRole;
  source?: 'voice' | 'ui' | 'undo' | 'whatsapp';
}

function diceSimilarity(a: string, b: string): number {
  const s1 = a.toLowerCase().trim();
  const s2 = b.toLowerCase().trim();
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  if (s2.includes(s1) || s1.includes(s2)) {
    const ratio = Math.min(s1.length, s2.length) / Math.max(s1.length, s2.length);
    return Math.max(0.88, Math.min(0.97, 0.85 + ratio * 0.14));
  }
  const bigrams = (str: string) => {
    const set = new Map<string, number>();
    for (let i = 0; i < str.length - 1; i++) {
      const bg = str.slice(i, i + 2);
      set.set(bg, (set.get(bg) || 0) + 1);
    }
    return set;
  };
  const b1 = bigrams(s1);
  const b2 = bigrams(s2);
  let overlap = 0;
  for (const [k, v] of b1.entries()) {
    const v2 = b2.get(k);
    if (v2) overlap += Math.min(v, v2);
  }
  const total = Math.max(1, s1.length - 1 + (s2.length - 1));
  return (2 * overlap) / total;
}

function cleanPartyQuery(raw: string): string {
  return raw
    .replace(/\b(ji|bhai|sahab|saab|shri)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function computeStockStatus(qty: number, threshold: number): 'in_stock' | 'low' | 'critical' {
  if (qty <= 0 || qty <= threshold * 0.3) return 'critical';
  if (qty <= threshold) return 'low';
  return 'in_stock';
}

function resolveUnitMultiplier(
  baseUnit: string,
  unitMultipliers: Record<string, number>,
  spokenUnit?: string | null
): { unit: string; multiplier: number } {
  if (!spokenUnit) return { unit: baseUnit, multiplier: 1 };
  const norm = spokenUnit.trim().toLowerCase();
  if (norm === baseUnit.toLowerCase() || norm === `${baseUnit.toLowerCase()}s`) {
    return { unit: baseUnit, multiplier: 1 };
  }
  for (const [k, mult] of Object.entries(unitMultipliers)) {
    if (k.toLowerCase() === norm || `${k.toLowerCase()}s` === norm) {
      return { unit: k, multiplier: Number(mult) };
    }
  }
  const validUnits = [baseUnit, ...Object.keys(unitMultipliers)].join(', ');
  throw new GuardrailError({
    code: ERROR_CODES.VALIDATION_ERROR,
    message: `Unknown unit '${spokenUnit}'. Valid units: ${validUnits}`,
    voiceHintHinglish: `Is item ke liye sirf ${validUnits} unit valid hai.`,
  });
}

export async function resolveSkuTool(
  ctx: ExecutionContext,
  args: { spokenQuery: string; spokenUnit?: string | null; limit?: number }
) {
  enforceRbac(ctx.role, 'resolve_sku');
  const allSkus = await db.select().from(skus).where(eq(skus.shopId, ctx.shopId));
  const limit = args.limit ?? 5;

  const scored = allSkus
    .map((sku) => {
      const names = [sku.canonicalName, ...(sku.aliases || [])];
      let bestScore = 0;
      let matchedAlias: string | null = null;
      for (const candidate of names) {
        const s = diceSimilarity(args.spokenQuery, candidate);
        if (s > bestScore) {
          bestScore = s;
          matchedAlias = candidate;
        }
      }
      const mults = sku.unitMultipliers || {};
      let resolvedUnit = sku.baseUnit;
      let resolvedMultiplier = 1;
      if (args.spokenUnit) {
        const norm = args.spokenUnit.trim().toLowerCase();
        for (const [k, v] of Object.entries(mults)) {
          if (k.toLowerCase() === norm || `${k.toLowerCase()}s` === norm) {
            resolvedUnit = k;
            resolvedMultiplier = Number(v);
            break;
          }
        }
      }
      return {
        skuId: sku.id,
        canonicalName: sku.canonicalName,
        matchedAlias,
        confidence: Number(bestScore.toFixed(3)),
        baseUnit: sku.baseUnit,
        unitMultipliers: mults,
        resolvedUnit,
        resolvedMultiplier,
      };
    })
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, limit);

  if (scored.length === 0 || scored[0].confidence < 0.35) {
    return {
      query: args.spokenQuery,
      requiresDisambiguation: true,
      selectedSku: null,
      candidates: scored,
    };
  }

  const top = scored[0];
  const closeRunnerUp = scored.length > 1 && top.confidence - scored[1].confidence < 0.12;
  const requiresDisambiguation = top.confidence < SKU_DISAMBIGUATION_THRESHOLD || closeRunnerUp;

  return {
    query: args.spokenQuery,
    requiresDisambiguation,
    selectedSku: requiresDisambiguation ? null : top,
    candidates: scored,
  };
}

export async function checkStockAllLocationsTool(
  ctx: ExecutionContext,
  args: { skuId?: string | null; skuQuery?: string | null }
) {
  enforceRbac(ctx.role, 'check_stock_all_locations');
  const rawId = typeof args.skuId === 'string' ? args.skuId.trim() : '';
  const rawQuery = typeof args.skuQuery === 'string' ? args.skuQuery.trim() : '';

  let sku = rawId
    ? (
        await db
          .select()
          .from(skus)
          .where(and(eq(skus.shopId, ctx.shopId), eq(skus.id, rawId)))
          .limit(1)
      )[0]
    : undefined;

  if (!sku) {
    const queryText = rawQuery || rawId;
    if (!queryText) {
      throw new GuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: 'Missing skuId or skuQuery',
        voiceHintHinglish: 'Yeh item catalog mein nahi mila.',
      });
    }
    const allSkus = await db.select().from(skus).where(eq(skus.shopId, ctx.shopId));
    const resolution = resolveSkuCandidates(
      allSkus.map((s) => ({
        id: s.id,
        canonicalName: s.canonicalName,
        aliases: s.aliases || [],
        baseUnit: s.baseUnit,
        unitMultipliers: s.unitMultipliers || {},
      })),
      queryText,
      null,
      5
    );
    const chosen =
      resolution.selectedSku ||
      (resolution.candidates.length > 0 &&
      resolution.candidates[0].confidence >= 0.45 &&
      (resolution.candidates.length === 1 ||
        resolution.candidates[0].confidence - resolution.candidates[1].confidence >= 0.25)
        ? resolution.candidates[0]
        : null);
    if (!chosen) {
      if (resolution.candidates.length > 0 && resolution.candidates[0].confidence >= 0.45) {
        return {
          requiresDisambiguation: true,
          query: queryText,
          candidates: resolution.candidates.slice(0, 3),
        };
      }
      throw new GuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: `Unknown sku=${queryText}`,
        voiceHintHinglish: 'Yeh item catalog mein nahi mila.',
      });
    }
    sku = allSkus.find((s) => s.id === chosen.skuId);
  }

  if (!sku) {
    throw new GuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: `Unknown skuId=${args.skuId}`,
      voiceHintHinglish: 'Yeh item catalog mein nahi mila.',
    });
  }

  const shopLocs = await db
    .select()
    .from(locations)
    .where(eq(locations.shopId, ctx.shopId));
  const balances = await db
    .select()
    .from(stockBalances)
    .where(and(eq(stockBalances.shopId, ctx.shopId), eq(stockBalances.skuId, sku.id)));

  const balMap = new Map(balances.map((b) => [b.locationId, Number(b.baseQty)]));
  const threshold = Number(sku.lowStockThreshold);
  let totalBaseQty = 0;

  const locationItems = shopLocs
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name))
    .map((loc) => {
      const qty = balMap.get(loc.id) ?? 0;
      totalBaseQty += qty;
      return {
        locationId: loc.id,
        locationName: loc.name,
        baseQty: qty,
        baseUnit: sku.baseUnit,
        lowStockThreshold: threshold,
        status: computeStockStatus(qty, threshold),
      };
    });

  return {
    skuId: sku.id,
    canonicalName: sku.canonicalName,
    totalBaseQty,
    baseUnit: sku.baseUnit,
    locations: locationItems,
  };
}

export async function getInventoryOverviewTool(
  ctx: ExecutionContext,
  args: { locationQuery?: string | null; onlyLowStock?: boolean; limit?: number }
) {
  enforceRbac(ctx.role, 'get_inventory_overview');
  const [shopLocs, allSkus, allBalances] = await Promise.all([
    db.select().from(locations).where(eq(locations.shopId, ctx.shopId)),
    db.select().from(skus).where(eq(skus.shopId, ctx.shopId)),
    db.select().from(stockBalances).where(eq(stockBalances.shopId, ctx.shopId)),
  ]);

  const sortedLocs = [...shopLocs].sort(
    (a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name)
  );
  const matchedLoc = args.locationQuery?.trim()
    ? resolveBranchPure(
        sortedLocs.map((l) => ({ id: l.id, name: l.name, isDefault: Boolean(l.isDefault) })),
        args.locationQuery
      )
    : null;
  const targetLocs = matchedLoc ? sortedLocs.filter((l) => l.id === matchedLoc.id) : sortedLocs;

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

    const locItems = targetLocs.map((loc) => {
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

    return {
      skuId: sku.id,
      canonicalName: sku.canonicalName,
      baseUnit: sku.baseUnit,
      lowStockThreshold: threshold,
      totalBaseQty: filteredTotalQty,
      overallTotalBaseQty: overallTotalQty,
      overallStatus: worstStatus,
      hasLowStockAlert: locItems.some((l) => l.status !== 'in_stock'),
      locations: locItems,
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

export async function updateStockTool(
  ctx: ExecutionContext,
  args: {
    requestId?: string;
    skuId: string;
    locationId: string;
    deltaQty: number;
    unit: string;
    actionType: 'add' | 'deduct';
    confirmation: { confirmedByUser: boolean; confirmationPromptedAt?: string | null };
    forceDuplicate?: boolean;
  }
) {
  enforceRbac(ctx.role, 'update_stock');
  enforceConfirmationWindow(args.confirmation);

  const [sku] = await db
    .select()
    .from(skus)
    .where(and(eq(skus.shopId, ctx.shopId), eq(skus.id, args.skuId)))
    .limit(1);
  if (!sku) {
    throw new GuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: `Unknown skuId=${args.skuId}`,
      voiceHintHinglish: 'Yeh item catalog mein nahi mila.',
    });
  }

  const [loc] = await db
    .select()
    .from(locations)
    .where(and(eq(locations.shopId, ctx.shopId), eq(locations.id, args.locationId)))
    .limit(1);
  if (!loc) {
    throw new GuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: `Unknown locationId=${args.locationId}`,
      voiceHintHinglish: 'Yeh location store list mein nahi mili.',
    });
  }

  const { unit: resolvedUnit, multiplier } = resolveUnitMultiplier(
    sku.baseUnit,
    sku.unitMultipliers || {},
    args.unit
  );
  const signedBaseDelta =
    args.actionType === 'deduct' ? -(args.deltaQty * multiplier) : args.deltaQty * multiplier;
  const requestId = args.requestId || crypto.randomUUID();
  const idemKey = computeWriteIdempotencyKey({
    shopId: ctx.shopId,
    skuId: sku.id,
    locationId: loc.id,
    baseDeltaQty: signedBaseDelta,
    actionType: args.actionType,
  });

  const alreadyCommittedTx = await checkRecentDuplicateWrite({
    shopId: ctx.shopId,
    requestId,
    idempotencyKey: idemKey,
    forceDuplicate: Boolean(args.forceDuplicate),
  });
  if (alreadyCommittedTx) {
    const [existing] = await db
      .select()
      .from(inventoryLedger)
      .where(eq(inventoryLedger.txId, alreadyCommittedTx))
      .limit(1);
    return {
      txId: existing.txId,
      skuId: sku.id,
      canonicalName: sku.canonicalName,
      locationId: loc.id,
      locationName: loc.name,
      spokenQty: Number(existing.spokenQty),
      spokenUnit: existing.unit,
      baseDeltaQty: Number(existing.deltaQty),
      baseUnit: sku.baseUnit,
      newLocationBaseQty: 0,
      undoDeadline: new Date(existing.createdAt.getTime() + UNDO_WINDOW_SECONDS * 1000).toISOString(),
      receiptPreview: 'Already processed (idempotent replay).',
    };
  }

  const result = await db.transaction(async (tx) => {
    await tx
      .insert(stockBalances)
      .values({ shopId: ctx.shopId, skuId: sku.id, locationId: loc.id, baseQty: '0' })
      .onConflictDoNothing();

    const [bal] = await tx
      .select()
      .from(stockBalances)
      .where(
        and(
          eq(stockBalances.shopId, ctx.shopId),
          eq(stockBalances.skuId, sku.id),
          eq(stockBalances.locationId, loc.id)
        )
      )
      .for('update');

    const currentQty = Number(bal.baseQty);
    const newQty = currentQty + signedBaseDelta;
    if (newQty < 0) {
      throw new GuardrailError({
        code: ERROR_CODES.INSUFFICIENT_STOCK,
        message: `Insufficient stock at ${loc.name}: available=${currentQty}, requested deduction=${Math.abs(signedBaseDelta)}.`,
        voiceHintHinglish: `${loc.name} mein sirf ${currentQty} ${sku.baseUnit} available hai.`,
      });
    }

    await tx
      .update(stockBalances)
      .set({ baseQty: String(newQty), updatedAt: new Date() })
      .where(eq(stockBalances.id, bal.id));

    const txId = crypto.randomUUID();
    const now = new Date();

    await tx.insert(inventoryLedger).values({
      txId,
      shopId: ctx.shopId,
      skuId: sku.id,
      skuName: sku.canonicalName,
      locationId: loc.id,
      locationName: loc.name,
      deltaQty: String(signedBaseDelta),
      spokenQty: String(args.deltaQty),
      unit: resolvedUnit,
      baseUnit: sku.baseUnit,
      actionType: args.actionType,
      requestId,
      idempotencyKey: idemKey,
      source: ctx.source ?? 'voice',
      actorRole: ctx.role,
      actorUid: ctx.uid,
      syncedToSheet: false,
      createdAt: now,
    });

    const sign = args.actionType === 'add' ? '+' : '-';
    const receiptPreview = `VoiceMunim Update: ${sign}${args.deltaQty} ${resolvedUnit} (${sign}${Math.abs(signedBaseDelta)} ${sku.baseUnit}) | ${sku.canonicalName} at ${loc.name} · New Total: ${newQty} ${sku.baseUnit}. Reply UNDO within 5 mins to revert.`;

    await tx.insert(receiptLogs).values({
      shopId: ctx.shopId,
      channel: 'whatsapp_preview',
      recipient: 'Shop Owner',
      messageText: receiptPreview,
      relatedTxId: txId,
    });

    return {
      txId,
      skuId: sku.id,
      canonicalName: sku.canonicalName,
      locationId: loc.id,
      locationName: loc.name,
      spokenQty: args.deltaQty,
      spokenUnit: resolvedUnit,
      baseDeltaQty: signedBaseDelta,
      baseUnit: sku.baseUnit,
      newLocationBaseQty: newQty,
      undoDeadline: new Date(now.getTime() + UNDO_WINDOW_SECONDS * 1000).toISOString(),
      receiptPreview,
    };
  });

  return result;
}

export async function transferStockTool(
  ctx: ExecutionContext,
  args: {
    requestId?: string;
    skuId: string;
    sourceLocationId: string;
    destinationLocationId: string;
    qty: number;
    unit: string;
    confirmation: { confirmedByUser: boolean; confirmationPromptedAt?: string | null };
    forceDuplicate?: boolean;
  }
) {
  enforceRbac(ctx.role, 'transfer_stock');
  enforceConfirmationWindow(args.confirmation);

  const [sku] = await db
    .select()
    .from(skus)
    .where(and(eq(skus.shopId, ctx.shopId), eq(skus.id, args.skuId)))
    .limit(1);
  if (!sku) {
    throw new GuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: `Unknown skuId=${args.skuId}`,
      voiceHintHinglish: 'Yeh item catalog mein nahi mila.',
    });
  }

  const { unit: resolvedUnit, multiplier } = resolveUnitMultiplier(
    sku.baseUnit,
    sku.unitMultipliers || {},
    args.unit
  );
  const baseQty = args.qty * multiplier;
  const requestId = args.requestId || crypto.randomUUID();

  return db.transaction(async (tx) => {
    const sortedLocIds = [args.sourceLocationId, args.destinationLocationId].sort();
    for (const locId of sortedLocIds) {
      await tx
        .insert(stockBalances)
        .values({ shopId: ctx.shopId, skuId: sku.id, locationId: locId, baseQty: '0' })
        .onConflictDoNothing();
    }

    const lockedBals = await tx
      .select()
      .from(stockBalances)
      .where(
        and(
          eq(stockBalances.shopId, ctx.shopId),
          eq(stockBalances.skuId, sku.id),
          inArray(stockBalances.locationId, sortedLocIds)
        )
      )
      .orderBy(stockBalances.locationId)
      .for('update');

    const shopLocs = await tx.select().from(locations).where(eq(locations.shopId, ctx.shopId));
    const locMap = new Map(shopLocs.map((l) => [l.id, l]));
    const srcLoc = locMap.get(args.sourceLocationId);
    const dstLoc = locMap.get(args.destinationLocationId);
    if (!srcLoc || !dstLoc) {
      throw new GuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: 'Invalid source or destination locationId.',
        voiceHintHinglish: 'Source ya destination branch sahi nahi hai.',
      });
    }

    const srcBal = lockedBals.find((b) => b.locationId === srcLoc.id);
    const dstBal = lockedBals.find((b) => b.locationId === dstLoc.id);
    const srcQty = Number(srcBal?.baseQty ?? 0);
    const dstQty = Number(dstBal?.baseQty ?? 0);

    if (srcQty < baseQty) {
      const allBals = await tx
        .select()
        .from(stockBalances)
        .where(and(eq(stockBalances.shopId, ctx.shopId), eq(stockBalances.skuId, sku.id)));
      const alternatives = shopLocs
        .filter((l) => l.id !== srcLoc.id && l.id !== dstLoc.id)
        .map((l) => {
          const avail = Number(allBals.find((b) => b.locationId === l.id)?.baseQty ?? 0);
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
        ? ` Par ${bestAlt.locationName} mein ${bestAlt.availableBaseQty} ${sku.baseUnit} hain—kya ${bestAlt.locationName} se transfer karoon?`
        : '';

      throw new GuardrailError({
        code: ERROR_CODES.INSUFFICIENT_STOCK,
        message: `${srcLoc.name} has ${srcQty} ${sku.baseUnit}, requested ${baseQty}.`,
        voiceHintHinglish: `${srcLoc.name} mein sirf ${srcQty} ${sku.baseUnit} bache hain.${hint}`,
        details: { availableAtSource: srcQty, alternatives },
      });
    }

    const newSrcQty = srcQty - baseQty;
    const newDstQty = dstQty + baseQty;

    await tx
      .update(stockBalances)
      .set({ baseQty: String(newSrcQty), updatedAt: new Date() })
      .where(eq(stockBalances.id, srcBal!.id));
    await tx
      .update(stockBalances)
      .set({ baseQty: String(newDstQty), updatedAt: new Date() })
      .where(eq(stockBalances.id, dstBal!.id));

    const transferGroupId = crypto.randomUUID();
    const txOutId = crypto.randomUUID();
    const txInId = crypto.randomUUID();
    const now = new Date();

    await tx.insert(inventoryLedger).values([
      {
        txId: txOutId,
        transferGroupId,
        shopId: ctx.shopId,
        skuId: sku.id,
        skuName: sku.canonicalName,
        locationId: srcLoc.id,
        locationName: srcLoc.name,
        deltaQty: String(-baseQty),
        spokenQty: String(args.qty),
        unit: resolvedUnit,
        baseUnit: sku.baseUnit,
        actionType: 'transfer_out',
        requestId,
        idempotencyKey: computeWriteIdempotencyKey({
          shopId: ctx.shopId,
          skuId: sku.id,
          locationId: srcLoc.id,
          baseDeltaQty: -baseQty,
          actionType: 'transfer_out',
        }),
        source: ctx.source ?? 'voice',
        actorRole: ctx.role,
        actorUid: ctx.uid,
        syncedToSheet: false,
        createdAt: now,
      },
      {
        txId: txInId,
        transferGroupId,
        shopId: ctx.shopId,
        skuId: sku.id,
        skuName: sku.canonicalName,
        locationId: dstLoc.id,
        locationName: dstLoc.name,
        deltaQty: String(baseQty),
        spokenQty: String(args.qty),
        unit: resolvedUnit,
        baseUnit: sku.baseUnit,
        actionType: 'transfer_in',
        requestId: crypto.randomUUID(),
        idempotencyKey: computeWriteIdempotencyKey({
          shopId: ctx.shopId,
          skuId: sku.id,
          locationId: dstLoc.id,
          baseDeltaQty: baseQty,
          actionType: 'transfer_in',
        }),
        source: ctx.source ?? 'voice',
        actorRole: ctx.role,
        actorUid: ctx.uid,
        syncedToSheet: false,
        createdAt: now,
      },
    ]);

    const receiptPreview = `VoiceMunim Transfer: ${args.qty} ${resolvedUnit} | ${sku.canonicalName} · ${srcLoc.name} (${newSrcQty}) -> ${dstLoc.name} (${newDstQty}).`;
    await tx.insert(receiptLogs).values({
      shopId: ctx.shopId,
      channel: 'whatsapp_preview',
      recipient: 'Shop Owner',
      messageText: receiptPreview,
      relatedTxId: txOutId,
    });

    return {
      transferGroupId,
      txOutId,
      txInId,
      skuId: sku.id,
      canonicalName: sku.canonicalName,
      sourceLocationName: srcLoc.name,
      destinationLocationName: dstLoc.name,
      transferredBaseQty: baseQty,
      baseUnit: sku.baseUnit,
      sourceNewBaseQty: newSrcQty,
      destinationNewBaseQty: newDstQty,
      undoDeadline: new Date(now.getTime() + UNDO_WINDOW_SECONDS * 1000).toISOString(),
      receiptPreview,
    };
  });
}

export async function getSalesSummaryTool(
  ctx: ExecutionContext,
  args: { period?: 'today' | 'this_week' | 'this_month' | 'custom'; comparePrevious?: boolean }
): Promise<SalesSummaryDTO> {
  enforceRbac(ctx.role, 'get_sales_summary');
  const period = args.period ?? 'this_week';
  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  let curStart = new Date(startOfToday);
  let prevStart = new Date(startOfToday);
  let prevEnd = new Date(startOfToday);
  let periodLabel = 'Is hafte';

  if (period === 'today') {
    periodLabel = 'Aaj';
    prevStart = new Date(startOfToday.getTime() - 24 * 3600 * 1000);
    prevEnd = curStart;
  } else if (period === 'this_month') {
    periodLabel = 'Is mahine';
    curStart = new Date(now.getFullYear(), now.getMonth(), 1);
    prevEnd = curStart;
    prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  } else {
    const day = startOfToday.getDay(); // 0 Sun..6 Sat
    const diffToMon = (day + 6) % 7;
    curStart = new Date(startOfToday.getTime() - diffToMon * 24 * 3600 * 1000);
    prevEnd = curStart;
    prevStart = new Date(curStart.getTime() - 7 * 24 * 3600 * 1000);
  }

  const allSales = await db
    .select()
    .from(salesLedger)
    .where(and(eq(salesLedger.shopId, ctx.shopId), gte(salesLedger.soldAt, prevStart)));

  const shopSkus = await db.select().from(skus).where(eq(skus.shopId, ctx.shopId));
  const skuMap = new Map(shopSkus.map((s) => [s.id, s]));

  let totalSalesInr = 0;
  let cashInr = 0;
  let upiInr = 0;
  let creditInr = 0;
  let transactionCount = 0;
  let previousPeriodSalesInr = 0;

  const skuTotals = new Map<string, { units: number; rev: number }>();

  for (const row of allSales) {
    const amt = Number(row.totalAmountInr);
    if (row.soldAt >= curStart && row.soldAt <= now) {
      totalSalesInr += amt;
      transactionCount += 1;
      if (row.paymentMode === 'cash') cashInr += amt;
      else if (row.paymentMode === 'upi') upiInr += amt;
      else creditInr += amt;

      const cur = skuTotals.get(row.skuId) || { units: 0, rev: 0 };
      cur.units += Number(row.qtyBase);
      cur.rev += amt;
      skuTotals.set(row.skuId, cur);
    } else if (row.soldAt >= prevStart && row.soldAt < prevEnd) {
      previousPeriodSalesInr += amt;
    }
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
    paymentSplit: {
      cashInr,
      upiInr,
      creditInr,
      cashPct,
      upiPct,
    },
    topMovingSkus,
  };
}

export async function getAnalyticsReportTool(
  ctx: ExecutionContext,
  args: { section?: AnalyticsSection; locationQuery?: string | null }
): Promise<AnalyticsReportToolResultDTO> {
  enforceRbac(ctx.role, 'get_analytics_report');
  const rawSection = String(args.section || 'all');
  const section: AnalyticsSection = (ANALYTICS_SECTIONS as readonly string[]).includes(rawSection)
    ? (rawSection as AnalyticsSection)
    : 'all';

  if (
    ctx.role === 'delegate' &&
    section !== 'top_fast_moving' &&
    section !== 'slow_dead_stock' &&
    section !== 'all'
  ) {
    throw new GuardrailError(
      {
        code: ERROR_CODES.FORBIDDEN_RBAC,
        message: 'Financial analytics are restricted to the Store Owner.',
        voiceHintHinglish:
          'Sales trends, payment splits, and ₹ inventory valuations are owner-only.',
      },
      403
    );
  }

  const [shopLocs, shopSkus, shopBals, shopSales] = await Promise.all([
    db.select().from(locations).where(eq(locations.shopId, ctx.shopId)),
    db.select().from(skus).where(eq(skus.shopId, ctx.shopId)),
    db.select().from(stockBalances).where(eq(stockBalances.shopId, ctx.shopId)),
    ctx.role === 'delegate'
      ? Promise.resolve([])
      : db.select().from(salesLedger).where(eq(salesLedger.shopId, ctx.shopId)),
  ]);

  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const diffToMon = (startOfToday.getDay() + 6) % 7;
  const thisWeekStart = startOfToday.getTime() - diffToMon * 24 * 3600 * 1000;
  const weekMs = 7 * 24 * 3600 * 1000;
  const minWindowMs = thisWeekStart - 3 * weekMs;

  const weeklyTrend: WeeklySalesPointDTO[] = [
    { weekLabel: 'Wk -3', totalSalesInr: 0, cashInr: 0, upiInr: 0, creditInr: 0 },
    { weekLabel: 'Wk -2', totalSalesInr: 0, cashInr: 0, upiInr: 0, creditInr: 0 },
    { weekLabel: 'Last Wk', totalSalesInr: 0, cashInr: 0, upiInr: 0, creditInr: 0 },
    { weekLabel: 'This Wk', totalSalesInr: 0, cashInr: 0, upiInr: 0, creditInr: 0 },
  ];

  let upiInr = 0;
  let cashInr = 0;
  let creditInr = 0;
  const skuSalesMap = new Map<string, { units: number; rev: number }>();

  for (const row of shopSales) {
    const soldAtMs = row.soldAt.getTime();
    if (soldAtMs < minWindowMs) continue;
    const amt = Number(row.totalAmountInr) || 0;
    const qty = Number(row.qtyBase) || 0;
    let idx = 3;
    if (soldAtMs < thisWeekStart - 2 * weekMs) idx = 0;
    else if (soldAtMs < thisWeekStart - weekMs) idx = 1;
    else if (soldAtMs < thisWeekStart) idx = 2;

    weeklyTrend[idx].totalSalesInr += amt;
    if (row.paymentMode === 'cash') {
      weeklyTrend[idx].cashInr += amt;
      cashInr += amt;
    } else if (row.paymentMode === 'upi') {
      weeklyTrend[idx].upiInr += amt;
      upiInr += amt;
    } else {
      weeklyTrend[idx].creditInr += amt;
      creditInr += amt;
    }

    const prev = skuSalesMap.get(row.skuId) || { units: 0, rev: 0 };
    prev.units += qty;
    prev.rev += amt;
    skuSalesMap.set(row.skuId, prev);
  }

  const skuMap = new Map(shopSkus.map((s) => [s.id, s]));
  const topFastMoving = Array.from(skuSalesMap.entries())
    .map(([skuId, stats]) => {
      const s = skuMap.get(skuId);
      return {
        skuId,
        canonicalName: s?.canonicalName || 'Item',
        unitsSold: stats.units,
        unitLabel: s?.baseUnit || 'unit',
        revenueInr: Math.round(stats.rev),
      };
    })
    .sort((a, b) => b.revenueInr - a.revenueInr)
    .slice(0, 5);

  const balMap = new Map(shopBals.map((b) => [`${b.skuId}:${b.locationId}`, Number(b.baseQty)]));
  const sortedLocs = [...shopLocs].sort(
    (a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name)
  );
  let inStock = 0;
  let low = 0;
  let critical = 0;

  const branchInventoryValues = sortedLocs.map((loc) => {
    let totalValueInr = 0;
    let totalUnits = 0;
    let skuCount = 0;
    for (const s of shopSkus) {
      const qty = balMap.get(`${s.id}:${loc.id}`) ?? 0;
      const st = computeStockStatus(qty, Number(s.lowStockThreshold || 0));
      if (st === 'critical') critical += 1;
      else if (st === 'low') low += 1;
      else inStock += 1;
      if (qty > 0) skuCount += 1;
      totalUnits += qty;
      totalValueInr += qty * 100;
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
  for (const s of shopSkus) {
    let totalBaseQty = 0;
    let hasCritical = false;
    let hasLow = false;
    const threshold = Number(s.lowStockThreshold || 0);
    for (const loc of sortedLocs) {
      const qty = balMap.get(`${s.id}:${loc.id}`) ?? 0;
      totalBaseQty += qty;
      const st = computeStockStatus(qty, threshold);
      if (st === 'critical') hasCritical = true;
      else if (st === 'low') hasLow = true;
    }
    const sold = skuSalesMap.get(s.id);
    if (hasCritical) {
      slowOrDeadStock.push({
        skuId: s.id,
        canonicalName: s.canonicalName,
        totalBaseQty,
        baseUnit: s.baseUnit,
        reason: 'critical_stock',
      });
    } else if (!sold || sold.units === 0) {
      slowOrDeadStock.push({
        skuId: s.id,
        canonicalName: s.canonicalName,
        totalBaseQty,
        baseUnit: s.baseUnit,
        reason: 'zero_sales',
      });
    } else if (hasLow) {
      slowOrDeadStock.push({
        skuId: s.id,
        canonicalName: s.canonicalName,
        totalBaseQty,
        baseUnit: s.baseUnit,
        reason: 'low_stock',
      });
    }
  }

  const locationQuery = typeof args.locationQuery === 'string' ? args.locationQuery.trim() : '';
  const matchedLoc = locationQuery ? resolveBranchPure(shopLocs, locationQuery) : null;
  const rawReport: AnalyticsReportDTO = {
    weeklyTrend,
    paymentModeSplit: {
      upiInr: Math.round(upiInr),
      cashInr: Math.round(cashInr),
      creditInr: Math.round(creditInr),
      totalInr: Math.round(upiInr + cashInr + creditInr),
    },
    topFastMoving,
    slowOrDeadStock: slowOrDeadStock.slice(0, 6),
    branchInventoryValues: matchedLoc
      ? branchInventoryValues.filter((b) => b.locationId === matchedLoc.id)
      : branchInventoryValues,
    stockHealthCounts: { inStock, low, critical, totalCells: inStock + low + critical },
  };

  if (ctx.role === 'delegate') {
    return {
      section,
      locationFilter: null,
      isDelegateRedacted: true,
      report: redactAnalyticsForDelegate(rawReport),
      timeSaved: null,
    };
  }

  return {
    section,
    locationFilter: matchedLoc ? matchedLoc.name : null,
    isDelegateRedacted: false,
    report: rawReport,
    timeSaved: null,
  };
}

export async function getCashflowBriefingTool(
  ctx: ExecutionContext,
  args: { payableHorizonHours?: number; maxItemsPerSection?: number }
): Promise<CashflowBriefingDTO> {
  enforceRbac(ctx.role, 'get_cashflow_briefing');
  const horizonHours = args.payableHorizonHours ?? 48;
  const maxItems = args.maxItemsPerSection ?? 10;
  const todayStr = new Date().toISOString().slice(0, 10);
  const horizonStr = new Date(Date.now() + horizonHours * 3600 * 1000).toISOString().slice(0, 10);

  const shopParties = await db.select().from(parties).where(eq(parties.shopId, ctx.shopId));
  const openLedger = await db
    .select()
    .from(cashflowLedger)
    .where(and(eq(cashflowLedger.shopId, ctx.shopId), inArray(cashflowLedger.status, ['open', 'partial'])));

  const earliestDueByParty = new Map<string, string>();
  for (const row of openLedger) {
    if (row.entryType === 'receivable' && row.partyId && row.dueDate) {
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
        phone: p.phone,
        amountDueInr: Number(p.currentBalanceInr),
        earliestDueDate: earliest,
        overdueDays: diffDays,
      };
    })
    .filter((r) => r.earliestDueDate <= todayStr)
    .sort((a, b) => b.amountDueInr - a.amountDueInr)
    .slice(0, maxItems);

  const upcomingPayables = openLedger
    .filter((r) => r.entryType === 'payable' && r.dueDate && r.dueDate <= horizonStr)
    .map((p) => {
      const dueMs = new Date(p.dueDate!).getTime();
      const hoursUntilDue = Math.max(0, Math.round((dueMs - todayMs) / (3600 * 1000)));
      return {
        entryId: p.entryId,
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

async function resolvePartyStrict(
  shopId: string,
  partyId?: string | null,
  partyQuery?: string | null
) {
  if (partyId) {
    const [p] = await db
      .select()
      .from(parties)
      .where(and(eq(parties.shopId, shopId), eq(parties.id, partyId)))
      .limit(1);
    if (!p) {
      throw new GuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: `Unknown partyId=${partyId}`,
        voiceHintHinglish: 'Yeh party database mein nahi mili.',
      });
    }
    return p;
  }

  const cleaned = cleanPartyQuery(partyQuery || '');
  const allParties = await db.select().from(parties).where(eq(parties.shopId, shopId));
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
    throw new GuardrailError({
      code: ERROR_CODES.UNKNOWN_ENTITY_ID,
      message: `No party matching '${partyQuery}'`,
      voiceHintHinglish: `${partyQuery} naam ki koi party nahi mili.`,
    });
  }

  const top = matches[0];
  const ambiguous =
    matches.length > 1 && (top.score < 0.92 || top.score - matches[1].score < 0.12);
  if (ambiguous) {
    const candidates = matches.slice(0, 3).map((m) => ({
      partyId: m.party.id,
      name: m.party.name,
      currentBalanceInr: Number(m.party.currentBalanceInr),
    }));
    const names = candidates.map((c) => c.name).join(', ');
    throw new GuardrailError({
      code: ERROR_CODES.DISAMBIGUATION_REQUIRED,
      message: `Multiple parties matched '${partyQuery}': ${names}`,
      voiceHintHinglish: `Kaunsi party — ${names}?`,
      details: { candidates },
    });
  }

  return top.party;
}

export async function logUdhaarTransactionTool(
  ctx: ExecutionContext,
  args: {
    requestId?: string;
    partyId?: string | null;
    partyQuery?: string | null;
    entryType: 'payment_received' | 'new_credit_given' | 'payable_paid';
    lines: Array<{ amountInr: number; paymentMode: 'cash' | 'upi' | 'credit_note'; note?: string | null }>;
    confirmation: { confirmedByUser: boolean; confirmationPromptedAt?: string | null };
  }
) {
  enforceRbac(ctx.role, 'log_udhaar_transaction');
  enforceConfirmationWindow(args.confirmation);

  const party = await resolvePartyStrict(ctx.shopId, args.partyId, args.partyQuery);
  const requestId = args.requestId || crypto.randomUUID();

  return db.transaction(async (tx) => {
    const [lockedParty] = await tx
      .select()
      .from(parties)
      .where(eq(parties.id, party.id))
      .for('update');

    const prevBalance = Number(lockedParty.currentBalanceInr);
    const totalLineAmount = args.lines.reduce((s, l) => s + Number(l.amountInr), 0);

    const isCredit = args.entryType === 'new_credit_given';
    const newBalance = isCredit ? prevBalance + totalLineAmount : prevBalance - totalLineAmount;
    const sign = isCredit ? 1 : -1;
    const ledgerType = args.entryType === 'payable_paid' ? 'payable' : 'receivable';
    const rowStatus = isCredit ? 'open' : 'settled';

    const entryIds: string[] = [];
    for (const line of args.lines) {
      const entryId = crypto.randomUUID();
      entryIds.push(entryId);
      await tx.insert(cashflowLedger).values({
        entryId,
        shopId: ctx.shopId,
        partyId: lockedParty.id,
        partyName: lockedParty.name,
        entryType: ledgerType,
        category: line.paymentMode === 'credit_note' ? 'damaged_return' : 'udhaar',
        amountInr: String(sign * line.amountInr),
        paymentMode: line.paymentMode,
        note: line.note || null,
        status: rowStatus,
        requestId,
        actorUid: ctx.uid,
      });
    }

    await tx
      .update(parties)
      .set({ currentBalanceInr: String(newBalance) })
      .where(eq(parties.id, lockedParty.id));

    const breakdown = args.lines
      .map((l) => `Rs.${l.amountInr} (${l.paymentMode.replace('_', ' ')})`)
      .join(', ');
    const receiptPreview = `Udhaar Update | ${lockedParty.name}: ${breakdown}. Remaining Balance: Rs.${newBalance}.`;

    await tx.insert(receiptLogs).values({
      shopId: ctx.shopId,
      channel: 'whatsapp_preview',
      recipient: lockedParty.phone || lockedParty.name,
      messageText: receiptPreview,
    });

    return {
      entryIds,
      partyId: lockedParty.id,
      partyName: lockedParty.name,
      totalSettledInr: totalLineAmount,
      previousBalanceInr: prevBalance,
      remainingBalanceInr: newBalance,
      receiptPreview,
    };
  });
}

export async function scheduleReminderTool(
  ctx: ExecutionContext,
  args: {
    requestId?: string;
    partyId?: string | null;
    partyQuery?: string | null;
    scheduledFor?: string | null;
    customMessage?: string | null;
    confirmation: { confirmedByUser: boolean; confirmationPromptedAt?: string | null };
  }
) {
  enforceRbac(ctx.role, 'schedule_reminder');
  enforceConfirmationWindow(args.confirmation);

  const party = await resolvePartyStrict(ctx.shopId, args.partyId, args.partyQuery);
  const requestId = args.requestId || crypto.randomUUID();
  const bal = Number(party.currentBalanceInr);
  const messageText =
    args.customMessage?.trim() ||
    `Namaste ${party.name}, aapka Rs.${bal} ka payment pending hai. Kripya jald settle karein. - Gupta Kirana (VoiceMunim)`;

  const reminderId = crypto.randomUUID();
  const schedDate = args.scheduledFor ? new Date(args.scheduledFor) : new Date();

  await db
    .insert(reminderJobs)
    .values({
      reminderId,
      shopId: ctx.shopId,
      partyId: party.id,
      partyName: party.name,
      channel: 'whatsapp',
      amountDueInr: String(bal),
      messageText,
      scheduledFor: schedDate,
      status: 'sent',
      requestId,
    })
    .onConflictDoNothing();

  await db.insert(receiptLogs).values({
    shopId: ctx.shopId,
    channel: 'whatsapp_reminder',
    recipient: party.phone || party.name,
    messageText,
  });

  return {
    reminderId,
    partyId: party.id,
    partyName: party.name,
    amountDueInr: bal,
    channel: 'whatsapp',
    scheduledFor: schedDate.toISOString(),
    status: 'sent',
    messageText,
  };
}

export async function undoLastActionTool(
  ctx: ExecutionContext,
  args: { requestId?: string; targetTxId?: string | null }
) {
  enforceRbac(ctx.role, 'undo_last_action');

  const recentRows = await db
    .select()
    .from(inventoryLedger)
    .where(and(eq(inventoryLedger.shopId, ctx.shopId), ne(inventoryLedger.actionType, 'undo')))
    .orderBy(desc(inventoryLedger.createdAt))
    .limit(20);

  const revertedRows = await db
    .select({ revertedTxId: inventoryLedger.revertedTxId })
    .from(inventoryLedger)
    .where(and(eq(inventoryLedger.shopId, ctx.shopId), eq(inventoryLedger.actionType, 'undo')));
  const revertedSet = new Set(revertedRows.map((r) => r.revertedTxId).filter(Boolean));

  const target = recentRows.find((r) => {
    if (revertedSet.has(r.txId)) return false;
    if (ctx.role === 'staff' && r.actorUid !== ctx.uid) return false;
    if (args.targetTxId) {
      return r.txId === args.targetTxId || r.transferGroupId === args.targetTxId;
    }
    return true;
  });

  if (!target) {
    throw new GuardrailError({
      code: ERROR_CODES.NOTHING_TO_UNDO,
      message: 'No eligible recent transaction found to undo.',
      voiceHintHinglish: 'Undo karne ke liye koi recent entry nahi mili.',
    });
  }

  const ageSeconds = (Date.now() - target.createdAt.getTime()) / 1000;
  if (ageSeconds > UNDO_WINDOW_SECONDS) {
    throw new GuardrailError({
      code: ERROR_CODES.UNDO_WINDOW_EXPIRED,
      message: `Transaction is ${Math.round(ageSeconds)}s old; voice undo limit is ${UNDO_WINDOW_SECONDS}s.`,
      voiceHintHinglish: '5 minute se zyada ho gaye hain, ab manual stock adjustment log karna hoga.',
    });
  }

  const rowsToRevert = target.transferGroupId
    ? await db
        .select()
        .from(inventoryLedger)
        .where(
          and(
            eq(inventoryLedger.shopId, ctx.shopId),
            eq(inventoryLedger.transferGroupId, target.transferGroupId)
          )
        )
    : [target];

  return db.transaction(async (tx) => {
    const compensatingTxIds: string[] = [];
    const baseReqId = args.requestId || crypto.randomUUID();

    for (let i = 0; i < rowsToRevert.length; i++) {
      const row = rowsToRevert[i];
      const compDelta = -Number(row.deltaQty);
      const [bal] = await tx
        .select()
        .from(stockBalances)
        .where(
          and(
            eq(stockBalances.shopId, ctx.shopId),
            eq(stockBalances.skuId, row.skuId),
            eq(stockBalances.locationId, row.locationId)
          )
        )
        .for('update');

      if (bal) {
        const nextQty = Math.max(0, Number(bal.baseQty) + compDelta);
        await tx
          .update(stockBalances)
          .set({ baseQty: String(nextQty), updatedAt: new Date() })
          .where(eq(stockBalances.id, bal.id));
      }

      const compTxId = crypto.randomUUID();
      compensatingTxIds.push(compTxId);

      await tx.insert(inventoryLedger).values({
        txId: compTxId,
        revertedTxId: row.txId,
        shopId: ctx.shopId,
        skuId: row.skuId,
        skuName: row.skuName,
        locationId: row.locationId,
        locationName: row.locationName,
        deltaQty: String(compDelta),
        spokenQty: row.spokenQty,
        unit: row.unit,
        baseUnit: row.baseUnit,
        actionType: 'undo',
        requestId: i === 0 ? baseReqId : crypto.randomUUID(),
        idempotencyKey: `undo:${row.txId}`,
        source: 'undo',
        actorRole: ctx.role,
        actorUid: ctx.uid,
        syncedToSheet: false,
      });
    }

    const summary = `Reverted ${Number(target.spokenQty)} ${target.unit} ${target.skuName} (${target.locationName})`;
    await tx.insert(receiptLogs).values({
      shopId: ctx.shopId,
      channel: 'whatsapp_preview',
      recipient: 'Shop Owner',
      messageText: `Undo Applied: ${summary}`,
      relatedTxId: target.txId,
    });

    return {
      revertedTxId: target.txId,
      compensatingTxIds,
      revertedActionSummary: summary,
    };
  });
}

export async function dispatchTool(ctx: ExecutionContext, toolName: string, rawArgs: Record<string, unknown>) {
  enforceRbac(ctx.role, toolName);
  const spec = TOOL_REGISTRY[toolName as ToolName];
  const parsed = spec.inputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    throw new GuardrailError(
      {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: parsed.error.issues.map((i) => i.message).join('; '),
        voiceHintHinglish: 'Input details sahi format mein nahi hain.',
      },
      422
    );
  }

  const data = parsed.data as any;
  switch (toolName as ToolName) {
    case 'resolve_sku':
      return resolveSkuTool(ctx, data);
    case 'check_stock_all_locations':
      return checkStockAllLocationsTool(ctx, data);
    case 'get_inventory_overview':
      return getInventoryOverviewTool(ctx, data);
    case 'update_stock':
      return updateStockTool(ctx, data);
    case 'transfer_stock':
      return transferStockTool(ctx, data);
    case 'get_sales_summary':
      return getSalesSummaryTool(ctx, data);
    case 'get_cashflow_briefing':
      return getCashflowBriefingTool(ctx, data);
    case 'get_analytics_report':
      return getAnalyticsReportTool(ctx, data);
    case 'log_udhaar_transaction':
      return logUdhaarTransactionTool(ctx, data);
    case 'schedule_reminder':
      return scheduleReminderTool(ctx, data);
    case 'undo_last_action':
      return undoLastActionTool(ctx, data);
  }
}

export async function stagePendingConfirmation(
  ctx: ExecutionContext,
  toolName: ToolName,
  payloadJson: Record<string, unknown>,
  summaryHinglish: string,
  spokenReadback: string
): Promise<PendingConfirmationDTO> {
  enforceRbac(ctx.role, toolName);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + CONFIRMATION_TTL_SECONDS * 1000);

  // Expire any older pending confirmation for this shop
  await db
    .update(pendingConfirmations)
    .set({ status: 'expired' })
    .where(and(eq(pendingConfirmations.shopId, ctx.shopId), eq(pendingConfirmations.status, 'pending')));

  const [created] = await db
    .insert(pendingConfirmations)
    .values({
      shopId: ctx.shopId,
      actorUid: ctx.uid,
      actorRole: ctx.role,
      toolName,
      payloadJson,
      summaryHinglish,
      spokenReadback,
      status: 'pending',
      promptedAt: now,
      expiresAt,
    })
    .returning();

  return {
    id: created.id,
    toolName: created.toolName,
    summaryHinglish: created.summaryHinglish,
    spokenReadback: created.spokenReadback,
    payloadJson: created.payloadJson,
    status: 'pending',
    promptedAt: created.promptedAt.toISOString(),
    expiresAt: created.expiresAt.toISOString(),
  };
}

export async function confirmPendingAction(
  ctx: ExecutionContext,
  confirmationId: string,
  forceDuplicate = false
) {
  const [row] = await db
    .select()
    .from(pendingConfirmations)
    .where(and(eq(pendingConfirmations.id, confirmationId), eq(pendingConfirmations.shopId, ctx.shopId)))
    .limit(1);

  if (!row || row.status !== 'pending') {
    throw new GuardrailError({
      code: ERROR_CODES.CONFIRMATION_EXPIRED,
      message: 'Pending confirmation not found or already closed.',
      voiceHintHinglish: 'Yeh confirmation ab active nahi hai, dobara bolen.',
    });
  }

  if (Date.now() > row.expiresAt.getTime()) {
    await db
      .update(pendingConfirmations)
      .set({ status: 'expired' })
      .where(eq(pendingConfirmations.id, row.id));
    throw new GuardrailError({
      code: ERROR_CODES.CONFIRMATION_EXPIRED,
      message: 'Confirmation window (25s) expired.',
      voiceHintHinglish: '25 second ka time nikal gaya, dobara confirm karein.',
    });
  }

  const enrichedPayload = {
    ...row.payloadJson,
    forceDuplicate,
    confirmation: {
      confirmedByUser: true,
      confirmationPromptedAt: row.promptedAt.toISOString(),
      confirmationId: row.id,
    },
  };

  const result = await dispatchTool(ctx, row.toolName, enrichedPayload);

  await db
    .update(pendingConfirmations)
    .set({ status: 'confirmed' })
    .where(eq(pendingConfirmations.id, row.id));

  return { toolName: row.toolName, result };
}

export async function cancelPendingAction(ctx: ExecutionContext, confirmationId: string) {
  await db
    .update(pendingConfirmations)
    .set({ status: 'cancelled' })
    .where(and(eq(pendingConfirmations.id, confirmationId), eq(pendingConfirmations.shopId, ctx.shopId)));
}

export async function buildReadbackForWriteTool(
  ctx: ExecutionContext,
  toolName: ToolName,
  rawArgs: Record<string, unknown>
): Promise<{
  normalizedArgs: Record<string, unknown>;
  summaryHinglish: string;
  spokenReadback: string;
}> {
  if (toolName === 'update_stock') {
    const [sku] = await db
      .select()
      .from(skus)
      .where(and(eq(skus.shopId, ctx.shopId), eq(skus.id, String(rawArgs.skuId))))
      .limit(1);
    const [loc] = await db
      .select()
      .from(locations)
      .where(and(eq(locations.shopId, ctx.shopId), eq(locations.id, String(rawArgs.locationId))))
      .limit(1);
    if (!sku || !loc) {
      throw new GuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: 'Unknown skuId or locationId.',
        voiceHintHinglish: 'Item ya branch database mein nahi mili.',
      });
    }
    const qty = Number(rawArgs.deltaQty);
    const unit = String(rawArgs.unit || sku.baseUnit);
    const { unit: resolvedUnit, multiplier } = resolveUnitMultiplier(sku.baseUnit, sku.unitMultipliers || {}, unit);
    const baseTotal = qty * multiplier;
    const actionWord = rawArgs.actionType === 'deduct' ? 'minus' : 'add';
    const spaced = formatDigitSpacedNumber(qty);
    const summaryHinglish = `${actionWord === 'add' ? '+' : '-'}${qty} ${resolvedUnit} (${baseTotal} ${sku.baseUnit}) ${sku.canonicalName} · ${loc.name}`;
    const spokenReadback = `${loc.name} mein ${spaced} ${resolvedUnit} ${sku.canonicalName} (${baseTotal} ${sku.baseUnit}) ${actionWord} karoon?`;
    return { normalizedArgs: { ...rawArgs, unit: resolvedUnit }, summaryHinglish, spokenReadback };
  }

  if (toolName === 'transfer_stock') {
    const [sku] = await db
      .select()
      .from(skus)
      .where(and(eq(skus.shopId, ctx.shopId), eq(skus.id, String(rawArgs.skuId))))
      .limit(1);
    const shopLocs = await db.select().from(locations).where(eq(locations.shopId, ctx.shopId));
    const src = shopLocs.find((l) => l.id === rawArgs.sourceLocationId);
    const dst = shopLocs.find((l) => l.id === rawArgs.destinationLocationId);
    if (!sku || !src || !dst) {
      throw new GuardrailError({
        code: ERROR_CODES.UNKNOWN_ENTITY_ID,
        message: 'Invalid SKU or branch locations for transfer.',
        voiceHintHinglish: 'Transfer ke liye item ya branch sahi nahi hai.',
      });
    }
    const qty = Number(rawArgs.qty);
    const { unit: resolvedUnit, multiplier } = resolveUnitMultiplier(
      sku.baseUnit,
      sku.unitMultipliers || {},
      String(rawArgs.unit || sku.baseUnit)
    );
    const baseTotal = qty * multiplier;
    const spaced = formatDigitSpacedNumber(qty);
    const summaryHinglish = `Transfer ${qty} ${resolvedUnit} (${baseTotal} ${sku.baseUnit}) ${sku.canonicalName} · ${src.name} -> ${dst.name}`;
    const spokenReadback = `${src.name} se ${dst.name} mein ${spaced} ${resolvedUnit} ${sku.canonicalName} transfer karoon?`;
    return { normalizedArgs: { ...rawArgs, unit: resolvedUnit }, summaryHinglish, spokenReadback };
  }

  if (toolName === 'log_udhaar_transaction') {
    const party = await resolvePartyStrict(
      ctx.shopId,
      rawArgs.partyId ? String(rawArgs.partyId) : null,
      rawArgs.partyQuery ? String(rawArgs.partyQuery) : null
    );
    const lines = (rawArgs.lines as Array<{ amountInr: number; paymentMode: string }>) || [];
    const total = lines.reduce((s, l) => s + Number(l.amountInr), 0);
    const splitDesc = lines.map((l) => `Rs.${l.amountInr} ${l.paymentMode.replace('_', ' ')}`).join(' + ');
    const actionLabel = rawArgs.entryType === 'new_credit_given' ? 'udhaar likhoon' : 'jama karoon';
    const summaryHinglish = `${party.name}: Rs.${total} (${splitDesc})`;
    const spokenReadback = `${party.name} ke Rs.${formatDigitSpacedNumber(total)} (${splitDesc}) ${actionLabel}?`;
    return {
      normalizedArgs: { ...rawArgs, partyId: party.id },
      summaryHinglish,
      spokenReadback,
    };
  }

  if (toolName === 'schedule_reminder') {
    const party = await resolvePartyStrict(
      ctx.shopId,
      rawArgs.partyId ? String(rawArgs.partyId) : null,
      rawArgs.partyQuery ? String(rawArgs.partyQuery) : null
    );
    const bal = Number(party.currentBalanceInr);
    const summaryHinglish = `WhatsApp Reminder -> ${party.name} (Rs.${bal} due)`;
    const spokenReadback = `${party.name} ko Rs.${bal} payment reminder WhatsApp par bhej doon?`;
    return {
      normalizedArgs: { ...rawArgs, partyId: party.id },
      summaryHinglish,
      spokenReadback,
    };
  }

  return {
    normalizedArgs: rawArgs,
    summaryHinglish: `Execute ${toolName}`,
    spokenReadback: `Confirm ${toolName}?`,
  };
}

export async function getShopBootstrap(ctx: ExecutionContext, email: string, name: string): Promise<ShopBootstrapDTO> {
  const [shop] = await db.select().from(shops).where(eq(shops.id, ctx.shopId)).limit(1);
  const shopLocs = await db.select().from(locations).where(eq(locations.shopId, ctx.shopId));
  const shopSkus = await db.select().from(skus).where(eq(skus.shopId, ctx.shopId));
  const balances = await db.select().from(stockBalances).where(eq(stockBalances.shopId, ctx.shopId));
  const shopParties = await db.select().from(parties).where(eq(parties.shopId, ctx.shopId));

  const sortedLocs = shopLocs.sort(
    (a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name)
  );

  const skuDTOs: StockSkuDTO[] = shopSkus
    .sort((a, b) => a.canonicalName.localeCompare(b.canonicalName))
    .map((sku) => {
      const threshold = Number(sku.lowStockThreshold);
      let total = 0;
      const locCells = sortedLocs.map((loc) => {
        const b = balances.find((x) => x.skuId === sku.id && x.locationId === loc.id);
        const qty = Number(b?.baseQty ?? 0);
        total += qty;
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
        totalBaseQty: total,
        locations: locCells,
      };
    });

  const ledgerRows = await db
    .select()
    .from(inventoryLedger)
    .where(eq(inventoryLedger.shopId, ctx.shopId))
    .orderBy(desc(inventoryLedger.createdAt))
    .limit(40);

  const revertedSet = new Set(
    ledgerRows.filter((r) => r.actionType === 'undo' && r.revertedTxId).map((r) => r.revertedTxId!)
  );

  const nowMs = Date.now();
  const voiceLogs: VoiceLogRowDTO[] = ledgerRows.map((r) => {
    const within5m = (nowMs - r.createdAt.getTime()) / 1000 <= UNDO_WINDOW_SECONDS;
    const roleCanUndo = ctx.role === 'owner' || r.actorUid === ctx.uid;
    return {
      txId: r.txId,
      transferGroupId: r.transferGroupId,
      revertedTxId: r.revertedTxId,
      skuName: r.skuName,
      locationName: r.locationName,
      deltaQty: Number(r.deltaQty),
      spokenQty: Number(r.spokenQty),
      unit: r.unit,
      baseUnit: r.baseUnit,
      actionType: r.actionType,
      actorRole: r.actorRole,
      syncedToSheet: r.syncedToSheet,
      createdAt: r.createdAt.toISOString(),
      canUndo: r.actionType !== 'undo' && !revertedSet.has(r.txId) && within5m && roleCanUndo,
    };
  });

  const unsyncedCount = ledgerRows.filter((r) => !r.syncedToSheet).length;

  const recentReceipts = await db
    .select()
    .from(receiptLogs)
    .where(eq(receiptLogs.shopId, ctx.shopId))
    .orderBy(desc(receiptLogs.createdAt))
    .limit(12);

  const [activePending] = await db
    .select()
    .from(pendingConfirmations)
    .where(
      and(
        eq(pendingConfirmations.shopId, ctx.shopId),
        eq(pendingConfirmations.status, 'pending'),
        gte(pendingConfirmations.expiresAt, new Date())
      )
    )
    .orderBy(desc(pendingConfirmations.createdAt))
    .limit(1);

  const salesSummary = ctx.role === 'owner' ? await getSalesSummaryTool(ctx, { period: 'this_week', comparePrevious: true }) : null;
  const cashflowBriefing = ctx.role === 'owner' ? await getCashflowBriefingTool(ctx, {}) : null;

  return {
    shop: {
      id: shop.id,
      name: shop.name,
      ownerPhone: shop.ownerPhone,
      sheetId: shop.sheetId,
      sheetTitle: shop.sheetTitle,
      morningBriefingTime: shop.morningBriefingTime,
      eveningBriefingTime: shop.eveningBriefingTime,
      morningRoutineEnabled: shop.morningRoutineEnabled,
      eveningRoutineEnabled: shop.eveningRoutineEnabled,
    },
    user: {
      uid: ctx.uid,
      email,
      name,
      activeRole: ctx.role,
    },
    availableShops: [],
    locations: sortedLocs.map((l) => ({ id: l.id, name: l.name, isDefault: l.isDefault })),
    skus: skuDTOs,
    parties: shopParties.map((p) => ({
      id: p.id,
      name: p.name,
      partyType: p.partyType,
      phone: p.phone,
      currentBalanceInr: Number(p.currentBalanceInr),
    })),
    salesSummary,
    cashflowBriefing,
    analyticsReport: {
      weeklyTrend: [],
      paymentModeSplit: {
        upiInr: salesSummary?.paymentSplit.upiInr ?? 0,
        cashInr: salesSummary?.paymentSplit.cashInr ?? 0,
        creditInr: salesSummary?.paymentSplit.creditInr ?? 0,
        totalInr: salesSummary?.totalSalesInr ?? 0,
      },
      topFastMoving: salesSummary?.topMovingSkus ?? [],
      slowOrDeadStock: [],
      branchInventoryValues: [],
      stockHealthCounts: {
        inStock: 0,
        low: 0,
        critical: 0,
        totalCells: 0,
      },
    },
    voiceLogs,
    receiptLogs: recentReceipts.map((r) => ({
      id: r.id,
      channel: r.channel,
      recipient: r.recipient,
      messageText: r.messageText,
      relatedTxId: r.relatedTxId,
      createdAt: r.createdAt.toISOString(),
    })),
    pendingConfirmation: activePending
      ? {
          id: activePending.id,
          toolName: activePending.toolName,
          summaryHinglish: activePending.summaryHinglish,
          spokenReadback: activePending.spokenReadback,
          payloadJson: activePending.payloadJson,
          status: 'pending',
          promptedAt: activePending.promptedAt.toISOString(),
          expiresAt: activePending.expiresAt.toISOString(),
        }
      : null,
    unsyncedCount,
  };
}
