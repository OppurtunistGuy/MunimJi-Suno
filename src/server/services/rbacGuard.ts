import crypto from 'node:crypto';
import { and, desc, eq, gte, ne } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { inventoryLedger } from '../../db/schema.ts';
import {
  CONFIRMATION_TTL_SECONDS,
  ERROR_CODES,
  TOOL_REGISTRY,
  WRITE_DEDUP_WINDOW_SECONDS,
  type ErrorCode,
  type ToolName,
  type UserRole,
} from '../../shared/toolsContract.ts';

export interface ToolErrorPayload {
  code: ErrorCode;
  message: string;
  voiceHintHinglish: string;
  details?: Record<string, unknown>;
}

export class GuardrailError extends Error {
  public readonly toolError: ToolErrorPayload;
  public readonly httpStatus: number;

  constructor(toolError: ToolErrorPayload, httpStatus = 400) {
    super(toolError.message);
    this.toolError = toolError;
    this.httpStatus = httpStatus;
  }
}

export function enforceRbac(role: UserRole, toolName: string): void {
  const spec = TOOL_REGISTRY[toolName as ToolName];
  if (!spec) {
    throw new GuardrailError(
      {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: `Unknown tool: ${toolName}`,
        voiceHintHinglish: 'Yeh action supported nahi hai.',
      },
      404
    );
  }
  if (!(spec.allowedRoles as readonly string[]).includes(role)) {
    const voiceHint =
      role === 'delegate'
        ? 'Yeh financial details sirf store owner ke liye hain.'
        : 'Yeh financial details sirf owner PIN ke saath available hain.';
    throw new GuardrailError(
      {
        code: ERROR_CODES.FORBIDDEN_RBAC,
        message: `Role '${role}' is not authorized to invoke '${toolName}'.`,
        voiceHintHinglish: voiceHint,
      },
      403
    );
  }
}

export function enforceConfirmationWindow(confirmation: {
  confirmedByUser?: boolean;
  confirmationPromptedAt?: string | null;
}): void {
  if (!confirmation.confirmedByUser) {
    throw new GuardrailError({
      code: ERROR_CODES.CONFIRMATION_REQUIRED,
      message: 'Read-back confirmation is required before committing write.',
      voiceHintHinglish: 'Pehle user se read-back confirmation lein.',
    });
  }
  if (confirmation.confirmationPromptedAt) {
    const promptedMs = new Date(confirmation.confirmationPromptedAt).getTime();
    if (!Number.isNaN(promptedMs)) {
      const elapsedSeconds = (Date.now() - promptedMs) / 1000;
      if (elapsedSeconds > CONFIRMATION_TTL_SECONDS) {
        throw new GuardrailError({
          code: ERROR_CODES.CONFIRMATION_EXPIRED,
          message: `Pending confirmation expired after ${elapsedSeconds.toFixed(1)}s (limit ${CONFIRMATION_TTL_SECONDS}s).`,
          voiceHintHinglish: 'Confirmation ka 25 second time nikal gaya, dobara confirm karwayein.',
        });
      }
    }
  }
}

export function computeWriteIdempotencyKey(params: {
  shopId: string;
  skuId: string;
  locationId: string;
  baseDeltaQty: number;
  actionType: string;
}): string {
  const normalizedQty = Number(params.baseDeltaQty).toFixed(3);
  const raw = `${params.shopId}:${params.skuId}:${params.locationId}:${normalizedQty}:${params.actionType}`;
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export async function checkRecentDuplicateWrite(params: {
  shopId: string;
  requestId: string;
  idempotencyKey: string;
  forceDuplicate: boolean;
}): Promise<string | null> {
  const existingReq = await db
    .select({ txId: inventoryLedger.txId })
    .from(inventoryLedger)
    .where(and(eq(inventoryLedger.shopId, params.shopId), eq(inventoryLedger.requestId, params.requestId)))
    .limit(1);

  if (existingReq.length > 0) {
    return existingReq[0].txId;
  }

  if (!params.forceDuplicate) {
    const cutoff = new Date(Date.now() - WRITE_DEDUP_WINDOW_SECONDS * 1000);
    const recentDup = await db
      .select({
        txId: inventoryLedger.txId,
        spokenQty: inventoryLedger.spokenQty,
        unit: inventoryLedger.unit,
        createdAt: inventoryLedger.createdAt,
      })
      .from(inventoryLedger)
      .where(
        and(
          eq(inventoryLedger.shopId, params.shopId),
          eq(inventoryLedger.idempotencyKey, params.idempotencyKey),
          ne(inventoryLedger.actionType, 'undo'),
          gte(inventoryLedger.createdAt, cutoff)
        )
      )
      .orderBy(desc(inventoryLedger.createdAt))
      .limit(1);

    if (recentDup.length > 0) {
      const dup = recentDup[0];
      const secondsAgo = Math.max(1, Math.round((Date.now() - dup.createdAt.getTime()) / 1000));
      throw new GuardrailError({
        code: ERROR_CODES.DUPLICATE_WRITE_DETECTED,
        message: `Identical write detected ${secondsAgo}s ago (txId=${dup.txId}).`,
        voiceHintHinglish: `${Number(dup.spokenQty)} ${dup.unit} abhi ${secondsAgo} second pehle add hua tha—ek aur baar add karoon?`,
        details: { previousTxId: dup.txId, secondsAgo },
      });
    }
  }

  return null;
}
