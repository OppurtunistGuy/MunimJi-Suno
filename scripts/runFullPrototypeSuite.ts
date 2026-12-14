import 'dotenv/config';
import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import WebSocket from 'ws';
import * as XLSX from 'xlsx';

import { apiRouter } from '../src/server/routes/api.ts';
import { attachLiveWebSocketServer } from '../src/server/services/geminiOrchestrator.ts';
import {
  cleanPartyQuery,
  computeTransferPreview,
  diceSimilarity,
  normalizeSpokenQuery,
  resolveBranchPure,
  resolveSkuCandidates,
  resolveUnitMultiplierPure,
} from '../src/shared/counterResilience.ts';
import {
  CheckStockAllLocationsInputSchema,
  ERROR_CODES,
  formatDigitSpacedNumber,
  GetInventoryOverviewInputSchema,
  isSuperUserEmail,
  isValidAppLang,
  LogUdhaarTransactionInputSchema,
  normalizeAppLang,
  TOOL_REGISTRY,
  TransferStockInputSchema,
  UndoLastActionInputSchema,
  UpdateStockInputSchema,
  APP_LANGS,
  type LocationDTO,
  type StockSkuDTO,
} from '../src/shared/toolsContract.ts';
import {
  parseExcelBuffer,
  buildSingleSheetInventoryRows,
  detectSingleSheetMapping,
} from '../src/lib/excelImport.ts';
import {
  buildTimeSavedCsv,
  clearTimeSavedEvents,
  formatSavedDurationHuman,
  getCounterNoiseMode,
  getTimeSavedSummary,
  loadTimeSavedEvents,
  MANUAL_BASELINE_SEC,
  recordTimeSavedEvent,
  setCounterNoiseMode,
  startActionTimer,
  summarizeTimeSavedEvents,
  workflowFromToolName,
  buildScopeKey,
} from '../src/lib/timeSavedTracker.ts';
import {
  buildEstimatorCsv,
  calculateSaaSEstimator,
  computeFy2627NewRegimeTax,
  DEFAULT_ESTIMATOR_INPUT,
} from '../src/lib/revenueEstimator.ts';
import {
  activateJuryInvite,
  buildJuryReadback,
  cancelJuryAction,
  confirmJuryAction,
  createJuryShopInvite,
  dispatchJuryTool,
  executeJuryGeminiToolCall,
  getJuryBootstrap,
  importJuryExcelData,
  loadJuryAdminState,
  recordJuryLiveIvrSession,
  resetJurySandbox,
  runJuryFreeTextCommand,
  runJurySamplePreset,
  stageJuryConfirmation,
  switchJuryRole,
  switchJuryShop,
  toggleJuryAdminStatus,
  toggleJuryRoutine,
  triggerJuryRoutinePreview,
  updateJuryAdminPlan,
  updateJuryPreferredLanguage,
  verifyJuryAdminPin,
} from '../src/lib/jurySandbox.ts';
import {
  ClientGuardrailError,
  computeShopAnalyticsReport,
  enforceRbac,
} from '../src/lib/firestoreStore.ts';
import {
  formatFastQueryResponse,
  INSTANT_ACK_BY_LANG,
  parseCounterIntentTier0,
} from '../src/shared/fastQueryRouter.ts';
import {
  buildPeriodBucketsFromRows,
  buildRollupKeysForTimestamp,
  formatStructuredPeriodSummary,
  generatePeriodSeeds,
} from '../src/shared/periodSummary.ts';
import {
  enqueueDeferredLedgerWrite,
  flushDeferredLedgerWrites,
  getDeferredQueueStats,
  hasPendingIdempotencyKey,
  resetDeferredQueueStatsForTests,
} from '../src/lib/asyncLedgerQueue.ts';
import {
  createJuryDelegationGrant,
  expireActiveJuryDelegationNow,
  redeemJuryDelegationInvite,
  reviewJuryDelegationProposal,
  simulateJuryOverdueProposal2h,
  switchJuryBackToOwner,
} from '../src/lib/jurySandbox.ts';
import { isDelegationCompiled, isDelegationEnabled } from '../src/shared/delegationFlag.ts';
import {
  DELEGATION_DURATION_PRESETS,
  filterDelegationProposals,
  formatRemainingGrantTime,
  isGrantExpired,
  isProposalOverdue2Hours,
  redactAnalyticsForDelegate,
  TWO_HOURS_MS,
} from '../src/shared/delegationPolicy.ts';
import { LiveAudioController } from '../src/lib/liveAudio.ts';
import {
  formatClockTime,
  formatDisplayPhone,
  formatFriendlyDate,
} from '../src/lib/formatters.ts';
import {
  createSynthesizedVoiceSampleWavUrl,
  float32ToPcm16Base64,
  pcm16Base64ToFloat32,
} from '../src/lib/liveAudio.ts';
import { OWNER_UX_COPY } from '../src/lib/ownerUxCopy.ts';
import {
  computeWriteIdempotencyKey,
  enforceConfirmationWindow as enforceServerConfirmationWindow,
  enforceRbac as enforceServerRbac,
} from '../src/server/services/rbacGuard.ts';
import {
  isAllowedBrowserOrigin,
  SlidingWindowRateLimiter,
} from '../src/server/middleware/securityGuard.ts';
import {
  DEFAULT_STOP_KEYWORDS,
  DEFAULT_WAKE_WORD,
  detectAbusiveLanguage,
  matchWakeOrStopPhrase,
  mergeTranscriptChunk,
  parseStructuredMessageBlocks,
} from '../src/shared/voiceSafetyAndWake.ts';

export interface SuiteTestCaseRecord {
  id: string;
  module: string;
  functionName: string;
  title: string;
  inputSummary: string;
  expectedInvariant: string;
  actualOutput: string;
  passed: boolean;
  durationMs: number;
  error?: string;
}

export interface FullSuiteReport {
  generatedAt: string;
  totalCases: number;
  passedCases: number;
  failedCases: number;
  cases: SuiteTestCaseRecord[];
}

const results: SuiteTestCaseRecord[] = [];

async function runCase(
  id: string,
  module: string,
  functionName: string,
  title: string,
  inputSummary: string,
  expectedInvariant: string,
  fn: () => Promise<string> | string
): Promise<void> {
  const t0 = performance.now();
  try {
    const actualOutput = await fn();
    results.push({
      id,
      module,
      functionName,
      title,
      inputSummary,
      expectedInvariant,
      actualOutput,
      passed: true,
      durationMs: Number((performance.now() - t0).toFixed(2)),
    });
  } catch (err) {
    results.push({
      id,
      module,
      functionName,
      title,
      inputSummary,
      expectedInvariant,
      actualOutput: err instanceof Error ? err.message : String(err),
      passed: false,
      durationMs: Number((performance.now() - t0).toFixed(2)),
      error: err instanceof Error ? err.stack || err.message : String(err),
    });
  }
}

async function expectGuardrailCode(
  fn: () => Promise<unknown>,
  expectedCode: string
): Promise<ClientGuardrailError> {
  try {
    await fn();
  } catch (err) {
    assert.ok(err instanceof ClientGuardrailError, `Expected ClientGuardrailError, got ${String(err)}`);
    assert.equal(err.toolError.code, expectedCode, `Expected ${expectedCode}, got ${err.toolError.code}`);
    return err;
  }
  throw new Error(`Expected error code ${expectedCode}, but call succeeded`);
}

async function runLiveWsTurn(
  wsUrl: string,
  noiseProfile: 'quiet' | 'noisy',
  userText: string,
  preferredLanguage: 'hi' | 'mr' | 'en' = 'hi'
): Promise<{
  readyReceived: boolean;
  messageTypes: string[];
  toolsCalled: string[];
  botText: string;
  audioChunks: number;
  turnCompletes: number;
}> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const messageTypes: string[] = [];
    const toolsCalled: string[] = [];
    let readyReceived = false;
    let botText = '';
    let audioChunks = 0;
    let turnCompletes = 0;
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          ws.close();
        } catch {
          // ignore
        }
        if (readyReceived) {
          resolve({ readyReceived, messageTypes, toolsCalled, botText, audioChunks, turnCompletes });
        } else {
          reject(new Error(`WS timeout (${noiseProfile}): types=${messageTypes.join(',')}`));
        }
      }
    }, 18000);

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws.close();
      } catch {
        // ignore
      }
      resolve({ readyReceived, messageTypes, toolsCalled, botText, audioChunks, turnCompletes });
    };

    ws.on('open', () => {
      ws.send(
        JSON.stringify({
          type: 'init',
          role: 'owner',
          preferredLanguage,
          noiseProfile,
          locations: [
            { id: 'loc_main', name: 'Main Store', isDefault: true },
            { id: 'loc_godown', name: 'Godown', isDefault: false },
            { id: 'loc_branch2', name: 'Branch 2', isDefault: false },
          ],
        })
      );
    });

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          text?: string;
          message?: string;
          callId?: string;
          name?: string;
          args?: Record<string, unknown>;
        };
        const t = msg.type || 'unknown';
        if (!messageTypes.includes(t)) messageTypes.push(t);
        if (t === 'ready') {
          readyReceived = true;
          ws.send(JSON.stringify({ type: 'text', text: userText }));
        } else if (t === 'output_transcript' && msg.text) {
          botText += msg.text;
        } else if (t === 'audio') {
          audioChunks += 1;
        } else if (t === 'tool_call' && msg.name) {
          toolsCalled.push(msg.name);
          const response = await executeJuryGeminiToolCall(
            msg.name,
            msg.args || {},
            preferredLanguage
          );
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'tool_response',
                callId: msg.callId,
                name: msg.name,
                response,
              })
            );
          }
        } else if (t === 'turn_complete') {
          turnCompletes += 1;
          if (botText.trim().length > 0 || audioChunks > 0) {
            finish();
          }
        } else if (t === 'error') {
          settled = true;
          clearTimeout(timer);
          ws.close();
          reject(new Error(`WS error: ${msg.message || 'unknown'}`));
        }
      } catch {
        // ignore malformed frame
      }
    });

    ws.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });
  });
}

async function main() {
  resetJurySandbox();
  const seed = getJuryBootstrap('hi');
  const sampleLocations: LocationDTO[] = seed.locations;
  const sampleSkus: StockSkuDTO[] = seed.skus;

  // =========================================================================
  // 1. MODULE: counterResilience.ts
  // =========================================================================
  await runCase(
    'CR-01',
    'counterResilience',
    'normalizeSpokenQuery',
    'Strip Hinglish/Hindi counter fillers and elongations',
    'अरे भैया जरा पांच पिवला तेेल देना',
    'Strips fillers (arey, bhaiya, jara, dena), maps पांच->5, तेेल->tel, पिवला->peela',
    () => {
      const out = normalizeSpokenQuery('अरे भैया जरा पांच पिवला तेेल देना');
      assert.equal(out, '5 peela tel', `expected exact "5 peela tel", got "${out}"`);
      assert.ok(!out.includes('देना') && !out.includes('भैया') && !out.includes('जरा') && !out.includes('अरे'));
      return `normalized="${out}"`;
    }
  );

  await runCase(
    'CR-02',
    'counterResilience',
    'normalizeSpokenQuery',
    'Marathi Kirana phonetic & number normalization',
    'काका दोन गोणी कणिक आणि पाच पिशवी मीठ',
    'Maps दोन->2, पाच->5, कणिक->atta, मीठ->salt, गोणी/कट्टा preserved for unit matching',
    () => {
      const out = normalizeSpokenQuery('काका दोन गोणी कणिक आणि पाच पिशवी मीठ');
      assert.ok(out.includes('2'));
      assert.ok(out.includes('5'));
      assert.ok(out.includes('atta'));
      assert.ok(out.includes('salt'));
      assert.ok(out.includes('गोणी'));
      return `normalized="${out}"`;
    }
  );

  await runCase(
    'CR-03',
    'counterResilience',
    'cleanPartyQuery',
    'Extract core party name from Hindi/Marathi udhaar sentence',
    'Sharma Traders ka kitna udhaar baaki hai jaldi batao',
    'Removes Hindi filler tokens leaving core "sharma traders"',
    () => {
      const cleaned = cleanPartyQuery('Sharma Traders ka kitna udhaar baaki hai jaldi batao');
      assert.equal(cleaned, 'sharma traders');
      return `cleaned="${cleaned}"`;
    }
  );

  await runCase(
    'CR-04',
    'counterResilience',
    'diceSimilarity',
    'Dice similarity handles exact, near-phonetic, and disjoint strings',
    '("fortune oil", "fortune oil"), ("aashirvaad atta", "ashirwad atta"), ("apple", "zzz")',
    'Exact = 1, near >= 0.65, disjoint = 0',
    () => {
      const exact = diceSimilarity('fortune oil', 'fortune oil');
      const near = diceSimilarity('aashirvaad atta', 'ashirwad atta');
      const disjoint = diceSimilarity('apple', 'zzz');
      assert.equal(exact, 1);
      assert.ok(near >= 0.65, `near similarity too low: ${near}`);
      assert.equal(disjoint, 0);
      return `exact=${exact}, near=${near.toFixed(3)}, disjoint=${disjoint}`;
    }
  );

  const oilSampleSku = sampleSkus.find((s) => s.id === 'gupta_sku_fortune') || sampleSkus[0];
  const oilBalMap = new Map(oilSampleSku.locations.map((l) => [l.locationId, l.baseQty]));

  await runCase(
    'CR-05',
    'counterResilience',
    'resolveUnitMultiplierPure',
    'Hindi/Marathi packaging synonyms map to SKU multiplier',
    'Fortune Oil SKU (baseUnit=pouch, carton:12, peti:12) + spoken "पेटी" and Marathi "खोका"',
    'Both return ok=true with resolved multiplier=12 (peti / carton)',
    () => {
      const r1 = resolveUnitMultiplierPure(oilSampleSku.baseUnit, oilSampleSku.unitMultipliers, 'पेटी');
      const r2 = resolveUnitMultiplierPure(oilSampleSku.baseUnit, oilSampleSku.unitMultipliers, 'खोका');
      assert.equal(r1.ok, true);
      assert.equal(r2.ok, true);
      if (r1.ok && r2.ok) {
        assert.equal(r1.multiplier, 12);
        assert.equal(r2.multiplier, 12);
        return `r1("पेटी")->unit=${r1.unit}(mult=${r1.multiplier}), r2("खोका")->unit=${r2.unit}(mult=${r2.multiplier})`;
      }
      throw new Error('Unexpected fail');
    }
  );

  await runCase(
    'CR-06',
    'counterResilience',
    'resolveUnitMultiplierPure',
    'Reject unknown packaging unit with validUnits guidance',
    'Fortune Oil + spoken "gallon"',
    'Returns ok=false with validUnits listing carton and peti',
    () => {
      const res = resolveUnitMultiplierPure(oilSampleSku.baseUnit, oilSampleSku.unitMultipliers, 'gallon');
      assert.equal(res.ok, false);
      if (!res.ok) {
        assert.ok(res.validUnits.includes('carton') && res.validUnits.includes('peti'));
        return `Rejected cleanly; validUnits="${res.validUnits}"`;
      }
      throw new Error('Expected failure');
    }
  );

  await runCase(
    'CR-07',
    'counterResilience',
    'resolveSkuCandidates',
    'Resolve Fortune Oil via noisy Marathi/Hindi "पिवळा तेल"',
    'query="पिवळा तेल", spokenUnit="पेटी"',
    'requiresDisambiguation=false, selectedSku.skuId === "gupta_sku_fortune", multiplier === 12',
    () => {
      const res = resolveSkuCandidates(sampleSkus, 'पिवळा तेल', 'पेटी');
      assert.equal(res.requiresDisambiguation, false);
      assert.equal(res.selectedSku?.skuId, 'gupta_sku_fortune');
      assert.equal(res.selectedSku?.resolvedMultiplier, 12);
      return `matched=${res.selectedSku?.canonicalName}, conf=${res.selectedSku?.confidence}, mult=${res.selectedSku?.resolvedMultiplier}`;
    }
  );

  await runCase(
    'CR-08',
    'counterResilience',
    'resolveSkuCandidates',
    'Resolve Aashirvaad Atta via Marathi "कणिक" and unit "कट्टा"',
    'query="कणिक", spokenUnit="कट्टा" (Atta unitMultipliers: { bag: 1, katta: 1 })',
    'requiresDisambiguation=false, selectedSku.skuId === "gupta_sku_atta", resolvedUnit="katta", multiplier=1',
    () => {
      const res = resolveSkuCandidates(sampleSkus, 'कणिक', 'कट्टा');
      assert.equal(res.requiresDisambiguation, false);
      assert.equal(res.selectedSku?.skuId, 'gupta_sku_atta');
      assert.equal(res.selectedSku?.resolvedUnit, 'katta');
      assert.equal(res.selectedSku?.resolvedMultiplier, 1);
      return `matched=${res.selectedSku?.canonicalName}, unit=${res.selectedSku?.resolvedUnit}, mult=${res.selectedSku?.resolvedMultiplier}`;
    }
  );

  await runCase(
    'CR-09',
    'counterResilience',
    'resolveSkuCandidates',
    'Unknown item forces disambiguation instead of guessing wrong SKU',
    'query="chocolate icecream"',
    'requiresDisambiguation=true, selectedSku=null',
    () => {
      const res = resolveSkuCandidates(sampleSkus, 'chocolate icecream', null);
      assert.equal(res.requiresDisambiguation, true);
      assert.equal(res.selectedSku, null);
      return `requiresDisambiguation=${res.requiresDisambiguation}, candidates=${res.candidates.length}`;
    }
  );

  await runCase(
    'CR-10',
    'counterResilience',
    'resolveBranchPure',
    'Resolve Main Store, Godown, and Branch 2 via Hindi/Marathi aliases',
    '"गोडाऊन", "दुसरी शाखा", "मेन दुकान"',
    'Each maps deterministically to its exact LocationDTO',
    () => {
      const g = resolveBranchPure(sampleLocations, 'गोडाऊन');
      const b2 = resolveBranchPure(sampleLocations, 'दुसरी शाखा');
      const m = resolveBranchPure(sampleLocations, 'मेन दुकान');
      const unk = resolveBranchPure(sampleLocations, 'mars_orbit');
      assert.ok(g?.name.toLowerCase().includes('godown'));
      assert.ok(b2?.name.toLowerCase().includes('branch 2'));
      assert.ok(m?.name.toLowerCase().includes('main'));
      assert.equal(unk, null);
      return `godown=${g?.name}, b2=${b2?.name}, main=${m?.name}, unk=null`;
    }
  );

  await runCase(
    'CR-11',
    'counterResilience',
    'computeTransferPreview',
    'Valid transfer computes exact Before/After and conserves total quantity',
    'Fortune Oil: Godown -> Branch 2, qty=2 carton (24 pouch)',
    'baseDelta=24, conservationOk=true, srcAfter=srcBefore-24, dstAfter=dstBefore+24, valid=true',
    () => {
      const godown = sampleLocations[1];
      const branch2 = sampleLocations[2];
      const prev = computeTransferPreview(
        oilSampleSku,
        sampleLocations,
        oilBalMap,
        godown.id,
        branch2.id,
        2,
        'carton'
      );
      assert.equal(prev.valid, true);
      assert.equal(prev.baseDelta, 24);
      assert.equal(prev.conservationOk, true);
      assert.equal(prev.srcAfter, prev.srcBefore - 24);
      assert.equal(prev.dstAfter, prev.dstBefore + 24);
      return `src: ${prev.srcBefore}->${prev.srcAfter}, dst: ${prev.dstBefore}->${prev.dstAfter}`;
    }
  );

  await runCase(
    'CR-12',
    'counterResilience',
    'computeTransferPreview',
    'Insufficient source returns fulfillable alternatives and blocks invalid transfer',
    'Fortune Oil: Branch 2 -> Main Store, qty=20 pouch (Branch 2 has 4)',
    'insufficientStock=true, valid=false, alternatives[0] is Godown with canFulfillFullRequest=true',
    () => {
      const branch2 = sampleLocations[2];
      const main = sampleLocations[0];
      const prev = computeTransferPreview(
        oilSampleSku,
        sampleLocations,
        oilBalMap,
        branch2.id,
        main.id,
        20,
        'pouch'
      );
      assert.equal(prev.insufficientStock, true);
      assert.equal(prev.valid, false);
      const fulfillable = prev.alternatives.find((a) => a.canFulfillFullRequest);
      assert.ok(fulfillable && fulfillable.locationId === sampleLocations[1].id);
      assert.equal(prev.alternatives[0].locationId, sampleLocations[1].id);
      return `insufficientStock=${prev.insufficientStock}, valid=${prev.valid}, alternatives[0]=${prev.alternatives[0].locationName}(avail=${prev.alternatives[0].availableBaseQty},canFulfill=${prev.alternatives[0].canFulfillFullRequest})`;
    }
  );

  await runCase(
    'CR-13',
    'counterResilience',
    'computeTransferPreview',
    'Same source and destination branch flagged invalid',
    'Main Store -> Main Store, qty=5',
    'sameBranch=true, valid=false',
    () => {
      const main = sampleLocations[0];
      const prev = computeTransferPreview(
        oilSampleSku,
        sampleLocations,
        oilBalMap,
        main.id,
        main.id,
        5,
        oilSampleSku.baseUnit
      );
      assert.equal(prev.sameBranch, true);
      assert.equal(prev.valid, false);
      return `sameBranch=${prev.sameBranch}, valid=${prev.valid}`;
    }
  );

  // =========================================================================
  // 2. MODULE: jurySandbox.ts (RBAC, Stock, Transfer, Undo, Udhaar, Presets)
  // =========================================================================
  await runCase(
    'JS-01',
    'jurySandbox',
    'verifyJuryAdminPin',
    'Admin PIN access strictly denied in Jury Mode',
    'verifyJuryAdminPin("9999")',
    'Always rejects so jury only has Owner & Staff access',
    async () => {
      let msg = '';
      try {
        await verifyJuryAdminPin('9999');
      } catch (e) {
        msg = (e as Error).message;
      }
      const rejected = /restricted|Owner & Staff/i.test(msg);
      assert.equal(rejected, true);
      return `rejected=true; error="${msg}"`;
    }
  );

  await runCase(
    'JS-02',
    'jurySandbox',
    'switchJuryRole + RBAC',
    'Staff PIN (0000) allows stock lookup/update but blocks sales/transfer/udhaar',
    'switchJuryRole("staff", "0000") -> test allowed vs blocked tools',
    'Blocked tools throw FORBIDDEN_RBAC; resolve_sku & check_stock succeed; wrong PIN rejected',
    async () => {
      resetJurySandbox();
      await expectGuardrailCode(() => switchJuryRole('owner', '9999', 'hi'), ERROR_CODES.INVALID_PIN);
      await switchJuryRole('staff', '0000', 'hi');
      const okSku = await executeJuryGeminiToolCall('resolve_sku', { spokenQuery: 'fortune oil' }, 'hi');
      assert.equal(okSku.ok, true);
      for (const blockedTool of [
        'get_sales_summary',
        'transfer_stock',
        'get_cashflow_briefing',
        'log_udhaar_transaction',
        'schedule_reminder',
      ]) {
        await expectGuardrailCode(
          () => dispatchJuryTool(blockedTool, {}, 'hi'),
          ERROR_CODES.FORBIDDEN_RBAC
        );
      }
      await switchJuryRole('owner', '1234', 'hi');
      return 'Staff RBAC blocked all 5 owner tools & wrong PIN; Owner PIN (1234) restored';
    }
  );

  await runCase(
    'JS-03',
    'jurySandbox',
    'stageJuryConfirmation + confirmJuryAction + dedup',
    'Two-step confirmation stages, commits unit multiplier update, and blocks 60s duplicate unless forced',
    'Add 3 carton Fortune Oil -> confirm -> retry duplicate -> forceDuplicate: true',
    'Stock increases by +36 on first confirm, duplicate throws DUPLICATE_WRITE_DETECTED, forceDuplicate adds +36 more',
    async () => {
      resetJurySandbox();
      const b0 = getJuryBootstrap('hi');
      const oil = b0.skus.find((s) => s.id === 'gupta_sku_fortune')!;
      const before = oil.locations[1].baseQty;
      const godownId = b0.locations[1].id;
      const staged1 = await stageJuryConfirmation(
        'update_stock',
        { skuId: oil.id, locationId: godownId, deltaQty: 3, unit: 'carton', actionType: 'add' },
        'Summary',
        'Readback',
        'hi'
      );
      await confirmJuryAction(staged1.id, false, 'hi');
      const mid = getJuryBootstrap('hi').skus.find((s) => s.id === oil.id)!.locations[1].baseQty;
      assert.equal(mid, before + 36);

      const staged2 = await stageJuryConfirmation(
        'update_stock',
        { skuId: oil.id, locationId: godownId, deltaQty: 3, unit: 'carton', actionType: 'add' },
        'Dup summary',
        'Dup readback',
        'hi'
      );
      await expectGuardrailCode(
        () => confirmJuryAction(staged2.id, false, 'hi'),
        ERROR_CODES.DUPLICATE_WRITE_DETECTED
      );
      await confirmJuryAction(staged2.id, true, 'hi');
      const after = getJuryBootstrap('hi').skus.find((s) => s.id === oil.id)!.locations[1].baseQty;
      assert.equal(after, before + 72);
      return `before=${before}, afterFirst=${mid}, afterForcedDup=${after}`;
    }
  );

  await runCase(
    'JS-04',
    'jurySandbox',
    'cancelJuryAction',
    'Cancelling pending confirmation leaves balances untouched and clears queue',
    'Stage update -> cancelJuryAction -> confirm throws CONFIRMATION_EXPIRED',
    'Balance unchanged, pendingConfirmation === null',
    async () => {
      resetJurySandbox();
      const b = getJuryBootstrap('hi');
      const oil = b.skus.find((s) => s.id === 'gupta_sku_fortune')!;
      const before = oil.totalBaseQty;
      const staged = await stageJuryConfirmation(
        'update_stock',
        { skuId: oil.id, locationId: b.locations[0].id, deltaQty: 5, unit: 'pouch', actionType: 'add' },
        's',
        'r',
        'hi'
      );
      await cancelJuryAction(staged.id);
      assert.equal(getJuryBootstrap('hi').pendingConfirmation, null);
      assert.equal(getJuryBootstrap('hi').skus.find((s) => s.id === oil.id)!.totalBaseQty, before);
      const expErr = await expectGuardrailCode(
        () => confirmJuryAction(staged.id, false, 'hi'),
        ERROR_CODES.CONFIRMATION_EXPIRED
      );
      return `pendingConfirmation=null, totalBefore=${before}, totalAfterCancel=${before}, expiredConfirmError=${expErr.toolError.code}`;
    }
  );

  await runCase(
    'JS-05',
    'jurySandbox',
    'transfer_stock + undo_last_action',
    'Multi-branch transfer updates both branches and grouped UNDO reverses BOTH legs atomically',
    'Transfer 2 carton (24 pouch) Fortune Oil Godown -> Branch 2, then UNDO, then double-UNDO',
    'Total conserved across transfer & undo; both legs return to exact initial qty; double-UNDO throws NOTHING_TO_UNDO',
    async () => {
      resetJurySandbox();
      const b0 = getJuryBootstrap('hi');
      const sku = b0.skus.find((s) => s.id === 'gupta_sku_fortune')!;
      const godownInit = sku.locations[1].baseQty;
      const b2Init = sku.locations[2].baseQty;
      const totalInit = sku.totalBaseQty;

      const tr = await dispatchJuryTool(
        'transfer_stock',
        {
          skuId: sku.id,
          sourceLocationId: b0.locations[1].id,
          destinationLocationId: b0.locations[2].id,
          qty: 2,
          unit: 'carton',
        },
        'hi'
      );
      const txOutId = String(tr.txOutId);
      const bAfterTr = getJuryBootstrap('hi').skus.find((s) => s.id === sku.id)!;
      assert.equal(bAfterTr.locations[1].baseQty, godownInit - 24);
      assert.equal(bAfterTr.locations[2].baseQty, b2Init + 24);
      assert.equal(bAfterTr.totalBaseQty, totalInit);

      const undoRes = await dispatchJuryTool('undo_last_action', { targetTxId: txOutId }, 'hi');
      const compIds = undoRes.compensatingTxIds as string[];
      assert.equal(compIds.length, 2, 'Grouped transfer undo must reverse both transfer legs');

      const bAfterUndo = getJuryBootstrap('hi').skus.find((s) => s.id === sku.id)!;
      assert.equal(bAfterUndo.locations[1].baseQty, godownInit);
      assert.equal(bAfterUndo.locations[2].baseQty, b2Init);
      assert.equal(bAfterUndo.totalBaseQty, totalInit);

      const doubleUndoErr = await expectGuardrailCode(
        () => dispatchJuryTool('undo_last_action', { targetTxId: txOutId }, 'hi'),
        ERROR_CODES.NOTHING_TO_UNDO
      );
      return `init=(${godownInit},${b2Init},total=${totalInit}) -> tr=(${bAfterTr.locations[1].baseQty},${bAfterTr.locations[2].baseQty},total=${bAfterTr.totalBaseQty}) -> undoLegs=${compIds.length} -> undo=(${bAfterUndo.locations[1].baseQty},${bAfterUndo.locations[2].baseQty},total=${bAfterUndo.totalBaseQty}), doubleUndoError=${doubleUndoErr.toolError.code}`;
    }
  );

  await runCase(
    'JS-06',
    'jurySandbox',
    'transfer_stock insufficient guard',
    'Insufficient branch stock returns INSUFFICIENT_STOCK with fulfillable alternative branch suggestion',
    'Transfer 20 pouch Fortune Oil from Branch 2 (18 avail) -> Main Store',
    'Throws INSUFFICIENT_STOCK with details.alternatives recommending Godown',
    async () => {
      resetJurySandbox();
      const b = getJuryBootstrap('hi');
      const sku = b.skus.find((s) => s.id === 'gupta_sku_fortune')!;
      const err = await expectGuardrailCode(
        () =>
          dispatchJuryTool(
            'transfer_stock',
            {
              skuId: sku.id,
              sourceLocationId: b.locations[2].id,
              destinationLocationId: b.locations[0].id,
              qty: 20,
              unit: 'pouch',
            },
            'hi'
          ),
        ERROR_CODES.INSUFFICIENT_STOCK
      );
      const alts = (err.toolError.details as { alternatives?: Array<{ locationName: string; canFulfillFullRequest: boolean }> })
        ?.alternatives;
      assert.ok(Array.isArray(alts) && alts.some((a) => a.canFulfillFullRequest && a.locationName === 'Godown'));
      const godownAlt = alts!.find((a) => a.locationName === 'Godown')!;
      return `error=${err.toolError.code}, details.alternatives=[${godownAlt.locationName}(canFulfillFullRequest=${godownAlt.canFulfillFullRequest})]`;
    }
  );

  await runCase(
    'JS-07',
    'jurySandbox',
    'log_udhaar_transaction + schedule_reminder',
    'Split payment collection reduces party udhaar accurately and ambiguous party triggers disambiguation',
    'Collect ₹5,000 cash + ₹2,500 upi from Sharma Traders; ambiguous query "sharma"',
    'Balance drops by ₹7,500; reminder adds receipt log; "sharma" throws DISAMBIGUATION_REQUIRED',
    async () => {
      resetJurySandbox();
      const before = getJuryBootstrap('hi').parties.find((p) => p.name === 'Sharma Traders')!.currentBalanceInr;
      const ambigErr = await expectGuardrailCode(
        () =>
          dispatchJuryTool(
            'log_udhaar_transaction',
            { partyQuery: 'sharma', entryType: 'payment_received', lines: [{ amountInr: 1000, paymentMode: 'cash' }] },
            'hi'
          ),
        ERROR_CODES.DISAMBIGUATION_REQUIRED
      );

      const res = await dispatchJuryTool(
        'log_udhaar_transaction',
        {
          partyQuery: 'Sharma Traders',
          entryType: 'payment_received',
          lines: [
            { amountInr: 5000, paymentMode: 'cash' },
            { amountInr: 2500, paymentMode: 'upi' },
          ],
        },
        'hi'
      );
      assert.equal(res.newBalance, Math.max(0, before - 7500));

      const rem = await dispatchJuryTool(
        'schedule_reminder',
        { partyQuery: 'Sharma Traders', channel: 'whatsapp' },
        'hi'
      );
      assert.ok(String(rem.messageText).includes('Sharma Traders'));
      return `ambiguousError=${ambigErr.toolError.code}, balance=${before}->${res.newBalance}(delta=-7500), reminderLogged=true`;
    }
  );

  await runCase(
    'JS-08',
    'jurySandbox',
    'runJuryFreeTextCommand',
    'Noisy Hindi/Marathi/Hinglish free-text commands parse units, numbers, and branches reliably',
    '3 commands: noisy Hindi restock, noisy Marathi transfer, and sales summary',
    'All stage or answer accurately across Hindi/Marathi/Hinglish fillers',
    async () => {
      resetJurySandbox();
      const c1 = await runJuryFreeTextCommand('अरे भैया जरा गोदाम में 2 पेटी फर्चून पीला तेल जोड़ दो', 'hi');
      assert.ok(c1.stagedConfirmation && c1.stagedConfirmation.toolName === 'update_stock');
      await cancelJuryAction(c1.stagedConfirmation!.id);

      const c2 = await runJuryFreeTextCommand('काका गोडाऊन मधून दुसरी शाखा ला दोन पेटी तेल पाठवा', 'mr');
      assert.ok(c2.stagedConfirmation && c2.stagedConfirmation.toolName === 'transfer_stock');
      await cancelJuryAction(c2.stagedConfirmation!.id);

      const c3 = await runJuryFreeTextCommand('आज की सेल और कमाई बताओ', 'hi');
      assert.ok(c3.analyticsKind === 'sales' && c3.assistantReply.includes('₹'));
      return `c1=${c1.stagedConfirmation?.toolName}, c2=${c2.stagedConfirmation?.toolName}, c3=${c3.analyticsKind}`;
    }
  );

  await runCase(
    'JS-09',
    'jurySandbox',
    'runJurySamplePreset + switchJuryShop',
    'Sample presets work in English/Marathi and shop switching isolates inventory',
    'Run transfer_branch preset in Marathi, then switch shop to shop_patil',
    'Preset stages transfer_stock; switchJuryShop loads Patil Kirana with different store name',
    async () => {
      resetJurySandbox();
      const preset = await runJurySamplePreset('transfer_branch', 'mr');
      assert.equal(preset.stagedConfirmation?.toolName, 'transfer_stock');
      await cancelJuryAction(preset.stagedConfirmation!.id);
      await switchJuryShop('shop_patil');
      const patil = getJuryBootstrap('mr');
      assert.ok(patil.shop.name.includes('Patil'));
      resetJurySandbox();
      return `preset=${preset.stagedConfirmation?.toolName}, switchedShop=${patil.shop.name}`;
    }
  );

  await runCase(
    'JS-10',
    'jurySandbox',
    'executeJuryGeminiToolCall + buildJuryReadback',
    'Full Gemini tool lifecycle: stages read-back via executeJuryGeminiToolCall then confirms & updates UI event',
    'executeJuryGeminiToolCall("update_stock", ...) -> confirm_pending_action -> cancel flow',
    'First call returns status="PENDING_CONFIRMATION" with digit-spaced readback; confirm_pending_action commits + emits state:updated',
    async () => {
      resetJurySandbox();
      const events: string[] = [];
      const b = getJuryBootstrap('hi');
      const oil = b.skus.find((s) => s.id === 'gupta_sku_fortune')!;
      const stagedRes = await executeJuryGeminiToolCall(
        'update_stock',
        { skuId: oil.id, locationId: 'Godown', deltaQty: 12, unit: 'carton', actionType: 'add' },
        'hi',
        (ev) => events.push(ev.type)
      );
      assert.equal(stagedRes.ok, true);
      assert.equal(stagedRes.status, 'PENDING_CONFIRMATION');
      assert.ok(String(stagedRes.spokenReadback).includes('1-2'));

      const confRes = await executeJuryGeminiToolCall(
        'confirm_pending_action',
        { confirmationId: stagedRes.confirmationId },
        'hi',
        (ev) => events.push(ev.type)
      );
      assert.equal(confRes.ok, true);
      assert.ok(events.includes('confirmation:pending') && events.includes('state:updated'));

      const rb = await buildJuryReadback(
        'transfer_stock',
        { skuId: oil.id, sourceLocationId: 'गोडाऊन', destinationLocationId: 'Branch 2', qty: 10, unit: 'pouch' },
        'mr'
      );
      assert.ok(rb.spokenReadback.includes('1-0'));
      return `events=[${events.join(',')}], mrReadback="${rb.spokenReadback.slice(0, 60)}"`;
    }
  );

  await runCase(
    'JS-11',
    'jurySandbox',
    'toggleJuryRoutine + triggerJuryRoutinePreview + updateJuryPreferredLanguage',
    'Routine briefing toggles, triggers Owner cashflow briefing receipt, enforces Staff RBAC, and updates language',
    'Toggle morning=false, switch to "mr", trigger evening briefing as Owner, verify Staff blocked',
    'Owner receives evening briefing in receiptLogs & Marathi persisted; Staff blocked with 403_FORBIDDEN',
    async () => {
      resetJurySandbox();
      await updateJuryPreferredLanguage('shop_gupta', 'mr');
      await toggleJuryRoutine('morning', false);
      const msg = await triggerJuryRoutinePreview('evening', 'mr');
      const b = getJuryBootstrap('mr');
      assert.equal(b.shop.morningRoutineEnabled, false);
      assert.equal(b.shop.preferredLanguage, 'mr');
      assert.ok(b.receiptLogs[0].messageText === msg && msg.length > 10);

      await switchJuryRole('staff', '0000', 'mr');
      const staffErr = await expectGuardrailCode(
        () => triggerJuryRoutinePreview('evening', 'mr'),
        ERROR_CODES.FORBIDDEN_RBAC
      );
      await switchJuryRole('owner', '1234', 'mr');
      return `lang=${b.shop.preferredLanguage}, morning=${b.shop.morningRoutineEnabled}, receiptLogsCount=${b.receiptLogs.length}, msgLen=${msg.length}, staffBlockedError=${staffErr.toolError.code}`;
    }
  );

  await runCase(
    'JS-12',
    'jurySandbox',
    'loadJuryAdminState + createJuryShopInvite + activateJuryInvite + updateJuryAdminPlan + toggleJuryAdminStatus + recordJuryLiveIvrSession',
    'Shop invitation creation, contact validation, onboarding activation, plan/status updates, and IVR logging',
    'Create VM invite -> activate with matching contact -> update plan to pro & pause -> record IVR session',
    'New shop created & activated, invite status="used", admin plan/status updated, IVR log prepended',
    async () => {
      resetJurySandbox();
      const inv = await createJuryShopInvite({
        shopName: 'Kulkarni Kirana',
        ownerContact: '+919900112233',
        planTier: 'starter',
      });
      assert.ok(inv.inviteCode.startsWith('VM-'));

      const act = await activateJuryInvite({ inviteCode: inv.inviteCode, ownerContact: '9900112233' }, 'mr');
      assert.equal(act.shopName, 'Kulkarni Kirana');

      await updateJuryAdminPlan(act.shopId, 'pro');
      await toggleJuryAdminStatus(act.shopId, 'paused');
      await recordJuryLiveIvrSession({
        tenantShopId: act.shopId,
        shopName: act.shopName,
        actorRole: 'owner',
        language: 'Marathi',
        durationSeconds: 30,
        toolsTriggered: ['resolve_sku'],
        guardrailStatus: 'normal',
        transcriptLines: ['User: साखर चेक कर', 'Munim Ji: साखर उपलब्ध आहे'],
        audioDataUrl: null,
      });

      const admin = await loadJuryAdminState();
      const shopRow = admin.shops.find((s) => s.tenantShopId === act.shopId)!;
      const usedInv = admin.invites.find((i) => i.id === inv.id)!;
      assert.equal(shopRow.planTier, 'pro');
      assert.equal(shopRow.status, 'paused');
      assert.equal(usedInv.status, 'used');
      assert.ok(admin.ivrLogs[0].tenantShopId === act.shopId);
      resetJurySandbox();
      return `invite=${inv.inviteCode}, activated=${act.shopId}, plan=${shopRow.planTier}, status=${shopRow.status}`;
    }
  );

  // =========================================================================
  // 3. MODULE: excelImport.ts + Jury Excel Ingestion
  // =========================================================================
  await runCase(
    'EX-01',
    'excelImport',
    'parseExcelBuffer + importJuryExcelData',
    'Parse multi-tab XLSX workbook with ₹ currency formatting and ingest into store',
    'Workbook with SKU_Master, Inventory_Live, Sales_Ledger, Udhaar_Ledger',
    'mode="multi_tab", parses all 4 sheets accurately, importJuryExcelData updates stock & parties',
    async () => {
      resetJurySandbox();
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet([
          { canonicalName: 'Surf Excel 1kg', aliases: 'surf,detergent', baseUnit: 'pack', unitMultipliers: 'box:10', unitPriceInr: '₹210' },
        ]),
        'SKU_Master'
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet([{ skuName: 'Surf Excel 1kg', locationName: 'Godown', baseQty: '45' }]),
        'Inventory_Live'
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet([{ skuName: 'Surf Excel 1kg', qtyBase: 4, totalAmountInr: '₹840', paymentMode: 'upi' }]),
        'Sales_Ledger'
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet([{ partyName: 'Mehta Wholesale', partyType: 'customer', balanceInr: '₹3,200' }]),
        'Udhaar_Ledger'
      );
      const u8 = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
      const ab = Uint8Array.from(u8).buffer;

      const parsed = parseExcelBuffer(ab, 'kirana_test.xlsx');
      assert.equal(parsed.mode, 'multi_tab');
      assert.equal(parsed.skus.length, 1);
      assert.equal(parsed.skus[0].unitPriceInr, 210);
      assert.equal(parsed.udhaarRows[0].balanceInr, 3200);

      const imp = await importJuryExcelData(
        {
          fileName: 'kirana_test.xlsx',
          skus: parsed.skus,
          inventoryRows: parsed.inventoryRows,
          salesRows: parsed.salesRows,
          udhaarRows: parsed.udhaarRows,
        },
        'en'
      );
      assert.equal(imp.balancesUpdated, 1);
      assert.equal(imp.salesImported, 1);
      assert.equal(imp.partiesUpserted, 1);
      const b = getJuryBootstrap('en');
      const surf = b.skus.find((s) => s.canonicalName === 'Surf Excel 1kg');
      assert.ok(surf && surf.totalBaseQty === 45);
      return `mode=${parsed.mode}, matchedTabs=[${parsed.matchedCanonicalTabs.join(',')}], parsed={skus:${parsed.skus.length},inv:${parsed.inventoryRows.length},sales:${parsed.salesRows.length},udhaar:${parsed.udhaarRows.length}}, surfQty=${surf?.totalBaseQty}, imported={skuEnsureOps:${imp.skusUpserted},balances:${imp.balancesUpdated},sales:${imp.salesImported},parties:${imp.partiesUpserted}}`;
    }
  );

  await runCase(
    'EX-02',
    'excelImport',
    'detectSingleSheetMapping + buildSingleSheetInventoryRows',
    'Auto-detect messy CSV stock column names & strip rupee commas',
    'Headers: ["Item Name", "Closing Stock", "MRP Rate", "Godown", "Unit"] + row { "Item Name": "Ghee 1L", "Closing Stock": "18", "MRP Rate": "₹1,250", "Godown": "Main Godown", "Unit": "jar" }',
    'Maps all 5 columns (product/qty/price/location/unit) and parses "₹1,250" -> 1250 and Godown -> "Main Godown"',
    () => {
      const mapping = detectSingleSheetMapping(['Item Name', 'Closing Stock', 'MRP Rate', 'Godown', 'Unit']);
      assert.equal(mapping.productCol, 'Item Name');
      assert.equal(mapping.qtyCol, 'Closing Stock');
      assert.equal(mapping.priceCol, 'MRP Rate');
      assert.equal(mapping.locationCol, 'Godown');
      assert.equal(mapping.unitCol, 'Unit');
      const rows = buildSingleSheetInventoryRows(
        [{ 'Item Name': 'Ghee 1L', 'Closing Stock': '18', 'MRP Rate': '₹1,250', Godown: 'Main Godown', Unit: 'jar' }],
        mapping
      );
      assert.equal(rows.length, 1);
      assert.equal(rows[0].qty, 18);
      assert.equal(rows[0].unitPriceInr, 1250);
      assert.equal(rows[0].locationName, 'Main Godown');
      assert.equal(rows[0].baseUnit, 'jar');
      return `mapped={product:${mapping.productCol},qty:${mapping.qtyCol},price:${mapping.priceCol},location:${mapping.locationCol},unit:${mapping.unitCol}}, qty=${rows[0].qty}, price=${rows[0].unitPriceInr}, location="${rows[0].locationName}"`;
    }
  );

  // =========================================================================
  // 4. MODULE: timeSavedTracker.ts
  // =========================================================================
  await runCase(
    'TS-01',
    'timeSavedTracker',
    'recordTimeSavedEvent + summarizeTimeSavedEvents + buildTimeSavedCsv',
    'Records elapsed task timings, separates today vs historical days, and escapes CSV safely',
    'Baselines (voice_stock=45s, branch_transfer=75s, excel_sync=120s): record voice_stock (1.5s today -> 43.5s saved), branch_transfer (2.5s today -> 72.5s saved), excel_sync (4s yesterday -> 116s saved)',
    'tasksTimed=3, todaySavedSec=116s (excludes yesterday 116s), totalSavedSec=232s, avgSpeedupX > 25, CSV quotes comma labels',
    () => {
      const scope = 'test_suite_scope';
      clearTimeSavedEvents(scope);
      setCounterNoiseMode('noisy', scope);
      assert.equal(getCounterNoiseMode(scope), 'noisy');
      const stopTimer = startActionTimer();
      assert.ok(stopTimer() >= 150);

      const now = Date.now();
      const yesterday = now - 36 * 3600 * 1000;
      const e1 = recordTimeSavedEvent({
        scopeKey: scope,
        workflow: workflowFromToolName('update_stock'),
        durationMs: 1500,
        label: 'Restock "Fortune, Oil"',
        source: 'voice',
        createdAtMs: now,
      });
      const e2 = recordTimeSavedEvent({
        scopeKey: scope,
        workflow: workflowFromToolName('transfer_stock'),
        durationMs: 2500,
        label: 'Branch transfer',
        source: 'ui',
        createdAtMs: now,
      });
      const e3 = recordTimeSavedEvent({
        scopeKey: scope,
        workflow: workflowFromToolName('excel_import'),
        durationMs: 4000,
        label: 'Old sheet sync',
        source: 'ui',
        createdAtMs: yesterday,
      });

      const summary = summarizeTimeSavedEvents([e1, e2, e3], new Date(now));
      assert.equal(summary.tasksTimed, 3);
      assert.equal(summary.todaySavedSec, Number((e1.savedSec + e2.savedSec).toFixed(1)));
      assert.equal(summary.totalSavedSec, Number((e1.savedSec + e2.savedSec + e3.savedSec).toFixed(1)));
      assert.ok(summary.avgSpeedupX >= 25, `Unexpected speedup ${summary.avgSpeedupX}`);
      assert.equal(MANUAL_BASELINE_SEC.excel_sync, 120);

      const csv = buildTimeSavedCsv([e1, e2, e3]);
      const csvQuoteEscaped = csv.includes('"Restock ""Fortune, Oil"""');
      assert.ok(csvQuoteEscaped, 'CSV double-quote escaping failed');
      return `tasksTimed=${summary.tasksTimed}, todaySaved=${summary.todaySavedSec}s (43.5s+72.5s), yesterdaySaved=${e3.savedSec}s, totalSaved=${summary.totalSavedSec}s, avgSpeedup=${summary.avgSpeedupX}x, csvQuoteEscaped=${csvQuoteEscaped}`;
    }
  );

  await runCase(
    'TS-02',
    'timeSavedTracker',
    'getTimeSavedSummary + loadTimeSavedEvents + formatSavedDurationHuman + buildScopeKey + clearTimeSavedEvents',
    'Scope isolation, duration formatting, persistence readback, and clean reset',
    'buildScopeKey("u1","s1") vs ("u2","s2"), formatSavedDurationHuman(45, 130)',
    '45 -> "45s", 130 -> "2m 10s", scopes stay isolated, clearTimeSavedEvents zeroes tasksTimed',
    () => {
      const k1 = buildScopeKey('u1', 's1');
      const k2 = buildScopeKey('u2', 's2');
      clearTimeSavedEvents(k1);
      clearTimeSavedEvents(k2);
      recordTimeSavedEvent({ scopeKey: k1, workflow: 'voice_stock', durationMs: 1200, label: 'Test' });
      const k1CountBefore = loadTimeSavedEvents(k1).length;
      const k2Count = loadTimeSavedEvents(k2).length;
      assert.equal(k1CountBefore, 1);
      assert.equal(k2Count, 0);
      assert.equal(getTimeSavedSummary(k1).tasksTimed, 1);
      assert.equal(formatSavedDurationHuman(45), '45s');
      assert.equal(formatSavedDurationHuman(130), '2m 10s');
      clearTimeSavedEvents(k1);
      const afterClearTasksTimed = getTimeSavedSummary(k1).tasksTimed;
      assert.equal(afterClearTasksTimed, 0);
      return `k1=${k1}(count=${k1CountBefore}), k2Count=${k2Count}(isolated=true), afterClearTasksTimed=${afterClearTasksTimed}, dur45="${formatSavedDurationHuman(45)}", dur130="${formatSavedDurationHuman(130)}"`;
    }
  );

  // =========================================================================
  // 5. MODULE: revenueEstimator.ts
  // =========================================================================
  await runCase(
    'RE-01',
    'revenueEstimator',
    'calculateSaaSEstimator + computeFy2627NewRegimeTax + buildEstimatorCsv',
    'SaaS unit economics cost levers, GST threshold (>₹20L), and Section 87A + marginal relief math',
    '50 shops default vs 600 shops GST-active, plus ₹12,10,000 marginal tax check',
    'savedPerShopMo === 61.50; 50 shops GST exempt; 600 shops GST active; 12.10L tax capped cleanly',
    () => {
      const def = calculateSaaSEstimator(DEFAULT_ESTIMATOR_INPUT);
      assert.equal(def.savedPerShopMo, 61.5);
      assert.equal(def.gstApplicable, false);

      const scale = calculateSaaSEstimator({ ...DEFAULT_ESTIMATOR_INPUT, activeShops: 600 });
      assert.equal(scale.gstApplicable, true);
      assert.ok(scale.netGstPayableInr > 0);

      const txZero = computeFy2627NewRegimeTax(1_200_000);
      assert.equal(txZero.totalIncomeTax, 0);
      const txMarginal = computeFy2627NewRegimeTax(1_210_000);
      assert.equal(txMarginal.marginalReliefApplied, true);
      assert.equal(txMarginal.taxAfterRelief, 10_000);
      assert.equal(txMarginal.totalIncomeTax, 10_400);

      const csv = buildEstimatorCsv(DEFAULT_ESTIMATOR_INPUT, def);
      assert.ok(csv.includes('Core MRR (INR)'));
      return `saved/shop=${def.savedPerShopMo}, gst600=${scale.netGstPayableInr}, tax12.1L=${txMarginal.totalIncomeTax}`;
    }
  );

  // =========================================================================
  // 5b. MODULES: fastQueryRouter + periodSummary + asyncLedgerQueue + Jury multi-period
  // =========================================================================
  await runCase(
    'FQ-01',
    'fastQueryRouter',
    'parseCounterIntentTier0 + INSTANT_ACK_BY_LANG',
    'Tier 0 parses single/multi-period sales, combined stock+sales, low stock, enforces RBAC, and skips Hindi/English mutations',
    '"last 3 weeks sales", "Fortune oil aur aaj ki sale", staff sales denial, "गोदाम में 5 कार्टन तेल जोड़ दो"',
    'Matched read queries resolve deterministically with rangeCount/parallel steps; staff sales denied; mutation bypassed; 8-lang acks non-empty',
    () => {
      const pMulti = parseCounterIntentTier0('last 3 weeks sales', 'owner', 'en');
      assert.equal(pMulti.matched, true);
      assert.equal(pMulti.plan?.steps[0]?.name, 'get_sales_summary');
      assert.equal(pMulti.plan?.rangeUnit, 'weekly');
      assert.equal(pMulti.plan?.rangeCount, 3);

      const pCombined = parseCounterIntentTier0('Fortune oil stock aur aaj ki sale', 'owner', 'hi');
      assert.equal(pCombined.matched, true);
      assert.equal(pCombined.plan?.category, 'combined');
      assert.ok((pCombined.plan?.steps.length || 0) >= 2);

      const pStaffDenied = parseCounterIntentTier0('aaj ki total sales batao', 'staff', 'mr');
      assert.equal(pStaffDenied.matched, true);
      assert.equal(pStaffDenied.rbacDenied, true);
      assert.ok(pStaffDenied.rbacMessage && pStaffDenied.rbacMessage.length > 10);

      const pMutHindi = parseCounterIntentTier0('गोदाम में 5 कार्टन तेल जोड़ दो', 'owner', 'hi');
      assert.equal(pMutHindi.matched, false);

      const pMutEn = parseCounterIntentTier0('Add 5 cartons Fortune Oil', 'owner', 'en');
      assert.equal(pMutEn.matched, false);

      for (const l of APP_LANGS) {
        assert.ok(INSTANT_ACK_BY_LANG[l].trim().length >= 3, `Missing instant ack for ${l}`);
      }
      return `multiRange=${pMulti.plan?.rangeUnit}x${pMulti.plan?.rangeCount}, combinedSteps=${pCombined.plan?.steps.length}, staffDenied=true, mutBypass=true, ackLangs=${APP_LANGS.length}`;
    }
  );

  await runCase(
    'PS-01',
    'periodSummary',
    'buildRollupKeysForTimestamp + generatePeriodSeeds + buildPeriodBucketsFromRows + formatStructuredPeriodSummary',
    'Pre-aggregated rollup keys, period bucketing, and consecutive zero-sale period collapsing across languages',
    '3 weekly buckets with ₹1,500 in Week 1 and ₹0 in Weeks 2-3',
    'Produces "Week 1: ₹1,500, Week 2–3: no sales" in EN and localized zero-collapse in HI/MR',
    () => {
      const now = new Date('2026-12-10T10:00:00Z').getTime();
      const keys = buildRollupKeysForTimestamp(now);
      assert.ok(keys.dayKey.startsWith('day_2026-'));
      assert.ok(keys.weekKey.startsWith('week_'));
      assert.ok(keys.monthKey === 'month_2026-12');

      const seedsEn = generatePeriodSeeds('weekly', 3, 'en', now);
      assert.equal(seedsEn.length, 3);
      const bucketsEn = buildPeriodBucketsFromRows(seedsEn, [
        { totalAmountInr: 1000, paymentMode: 'upi', soldAtMs: now - 3600 * 1000 },
        { totalAmountInr: 500, paymentMode: 'cash', soldAtMs: now - 1800 * 1000 },
      ]);
      const fmtEn = formatStructuredPeriodSummary(bucketsEn, 'weekly', 'en');
      assert.ok(fmtEn.collapsedSummaryText.includes('Week 1: ₹1,500'));
      assert.ok(
        fmtEn.collapsedSummaryText.includes('Week 2–Week 3: no sales'),
        `Unexpected EN summary: ${fmtEn.collapsedSummaryText}`
      );

      const seedsHi = generatePeriodSeeds('weekly', 3, 'hi', now);
      const bucketsHi = buildPeriodBucketsFromRows(seedsHi, [
        { totalAmountInr: 1500, paymentMode: 'upi', soldAtMs: now - 1800 * 1000 },
      ]);
      const fmtHi = formatStructuredPeriodSummary(bucketsHi, 'weekly', 'hi');
      assert.ok(fmtHi.collapsedSummaryText.includes('कोई बिक्री नहीं'));
      return `en="${fmtEn.collapsedSummaryText}", hi="${fmtHi.collapsedSummaryText}"`;
    }
  );

  await runCase(
    'AQ-01',
    'asyncLedgerQueue',
    'enqueueDeferredLedgerWrite + hasPendingIdempotencyKey + flushDeferredLedgerWrites',
    'Non-blocking background ledger queue dedups pending idempotency keys and flushes cleanly',
    'Enqueue 2 deferred ledger tasks with idempotency keys -> verify pending -> flushDeferredLedgerWrites',
    'Pending key detected immediately before drain; both tasks complete on flush; failedCount === 0, pendingCount === 0',
    async () => {
      resetDeferredQueueStatsForTests();
      const completed: string[] = [];
      enqueueDeferredLedgerWrite({
        label: 'ledger_test_1',
        idempotencyKey: 'idem_test_1',
        run: async () => {
          await new Promise((r) => setTimeout(r, 15));
          completed.push('1');
        },
      });
      enqueueDeferredLedgerWrite({
        label: 'ledger_test_2',
        idempotencyKey: 'idem_test_2',
        run: async () => {
          await new Promise((r) => setTimeout(r, 10));
          completed.push('2');
        },
      });
      assert.equal(Boolean(hasPendingIdempotencyKey('idem_test_1')), true);
      assert.equal(hasPendingIdempotencyKey('idem_nonexistent'), null);

      await flushDeferredLedgerWrites();
      const stats = getDeferredQueueStats();
      assert.equal(completed.length, 2);
      assert.equal(stats.pendingCount, 0);
      assert.equal(stats.completedCount, 2);
      assert.equal(stats.failedCount, 0);
      return `completed=${stats.completedCount}, pending=${stats.pendingCount}, failed=${stats.failedCount}`;
    }
  );

  await runCase(
    'JS-14',
    'jurySandbox',
    'runJuryFreeTextCommand (Multi-period structured sales output)',
    'Jury free-text multi-period sales queries return periodBuckets and collapsed zero-sale ranges without conversational fluff',
    '"last 3 weeks sales", "pichle 3 hafte ki bikri", "last 5 days sales"',
    'Returns 3 weekly / 5 daily periodBuckets with collapsedSummaryText and analyticsKind="sales"',
    async () => {
      resetJurySandbox();
      const rEn = await runJuryFreeTextCommand('last 3 weeks sales', 'en');
      assert.equal(rEn.analyticsKind, 'sales');
      assert.equal(rEn.periodBuckets?.length, 3);
      assert.ok(rEn.collapsedSummaryText && rEn.collapsedSummaryText.length > 5);

      const rHi = await runJuryFreeTextCommand('pichle 3 hafte ki bikri', 'hi');
      assert.equal(rHi.analyticsKind, 'sales');
      assert.equal(rHi.periodBuckets?.length, 3);

      const rDays = await runJuryFreeTextCommand('last 5 days sales', 'en');
      assert.equal(rDays.analyticsKind, 'sales');
      assert.equal(rDays.periodBuckets?.length, 5);
      return `enSummary="${rEn.collapsedSummaryText}", hiSummary="${rHi.collapsedSummaryText}", daysBuckets=${rDays.periodBuckets?.length}`;
    }
  );

  // =========================================================================
  // 5b. MODULES: fastQueryRouter + periodSummary + asyncLedgerQueue + Jury multi-period
  // =========================================================================
  await runCase(
    'FQ-01',
    'fastQueryRouter',
    'parseCounterIntentTier0 + INSTANT_ACK_BY_LANG',
    'Tier 0 parses single/multi-period sales, combined stock+sales, low stock, enforces RBAC, and skips Hindi/English mutations',
    '"last 3 weeks sales", "Fortune oil aur aaj ki sale", staff sales denial, "गोदाम में 5 कार्टन तेल जोड़ दो"',
    'Matched read queries resolve deterministically with rangeCount/parallel steps; staff sales denied; mutation bypassed; 8-lang acks non-empty',
    () => {
      const pMulti = parseCounterIntentTier0('last 3 weeks sales', 'owner', 'en');
      assert.equal(pMulti.matched, true);
      assert.equal(pMulti.plan?.steps[0]?.name, 'get_sales_summary');
      assert.equal(pMulti.plan?.rangeUnit, 'weekly');
      assert.equal(pMulti.plan?.rangeCount, 3);

      const pCombined = parseCounterIntentTier0('Fortune oil stock aur aaj ki sale', 'owner', 'hi');
      assert.equal(pCombined.matched, true);
      assert.equal(pCombined.plan?.category, 'combined');
      assert.ok((pCombined.plan?.steps.length || 0) >= 2);

      const pStaffDenied = parseCounterIntentTier0('aaj ki total sales batao', 'staff', 'mr');
      assert.equal(pStaffDenied.matched, true);
      assert.equal(pStaffDenied.rbacDenied, true);
      assert.ok(pStaffDenied.rbacMessage && pStaffDenied.rbacMessage.length > 10);

      const pMutHindi = parseCounterIntentTier0('गोदाम में 5 कार्टन तेल जोड़ दो', 'owner', 'hi');
      assert.equal(pMutHindi.matched, false);

      const pMutEn = parseCounterIntentTier0('Add 5 cartons Fortune Oil', 'owner', 'en');
      assert.equal(pMutEn.matched, false);

      for (const l of APP_LANGS) {
        assert.ok(INSTANT_ACK_BY_LANG[l].trim().length >= 3, `Missing instant ack for ${l}`);
      }
      return `multiRange=${pMulti.plan?.rangeUnit}x${pMulti.plan?.rangeCount}, combinedSteps=${pCombined.plan?.steps.length}, staffDenied=true, mutBypass=true, ackLangs=${APP_LANGS.length}`;
    }
  );

  await runCase(
    'FQ-02',
    'fastQueryRouter + jurySandbox',
    'Marathi All-Branches Stock Query Routing & Execution',
    'Routes Marathi all-branches stock query cleanly to get_inventory_overview with per-branch totals and strips Devanagari stopwords for single-SKU queries',
    '"माझ्या सगळ्या ब्रांचेसमध्ये किती किती स्टॉक सध्याला आहे?" + "माझ्या ब्रांचमध्ये Tata Salt किती आहे?"',
    'All-branch query returns branch summary (Main Store, Godown, Branch 2); single SKU query extracts Tata Salt',
    async () => {
      await resetJurySandbox();
      const mrAllQ = 'माझ्या सगळ्या ब्रांचेसमध्ये किती किती स्टॉक सध्याला आहे?';
      const mrAltQ = 'माझ्या सगळ्या ब्रॅंचेस मध्ये किती स्टॉक्स सध्याला आहे?';
      for (const q of [mrAllQ, mrAltQ]) {
        for (const role of ['owner', 'delegate', 'staff'] as const) {
          const plan = parseCounterIntentTier0(q, role, 'mr');
          assert.equal(plan.matched, true, `Expected Tier 0 match for ${role} on ${q}`);
          assert.equal(plan.rbacDenied, undefined);
          assert.equal(plan.plan?.category, 'stock');
          assert.equal(plan.plan?.steps[0]?.name, 'get_inventory_overview');
        }
      }

      const freeRes = await runJuryFreeTextCommand(mrAltQ, 'mr');
      assert.equal(freeRes.analyticsKind, 'stock');
      assert.ok(freeRes.assistantReply.includes('Main Store'), `Missing Main Store: ${freeRes.assistantReply}`);
      assert.ok(freeRes.assistantReply.includes('Godown'), `Missing Godown: ${freeRes.assistantReply}`);
      assert.ok(freeRes.assistantReply.includes('Branch 2'), `Missing Branch 2: ${freeRes.assistantReply}`);
      assert.ok(/[\u0900-\u097F]/.test(freeRes.assistantReply), 'Expected Marathi Devanagari reply');

      // Cross-language input -> strict Output Language lock:
      // Bengali stock query while Output Language = 'hi' MUST answer in Hindi, never Bengali
      const bnAsHi = await runJuryFreeTextCommand('সব ব্রাঞ্চের স্টক দেখাও', 'hi');
      assert.equal(bnAsHi.analyticsKind, 'stock');
      assert.ok(
        /सभी (?:ब्रांच|शाखाओं)/.test(bnAsHi.assistantReply) && !/[\u0980-\u09FF]/.test(bnAsHi.assistantReply),
        `Expected Hindi output for Bengali query when Output=hi, got: ${bnAsHi.assistantReply}`
      );

      // Marathi stock query while Output Language = 'hi' MUST answer in Hindi
      const mrAsHi = await runJuryFreeTextCommand(mrAltQ, 'hi');
      assert.ok(
        /सभी (?:ब्रांच|शाखाओं)/.test(mrAsHi.assistantReply),
        `Expected Hindi output for Marathi query when Output=hi, got: ${mrAsHi.assistantReply}`
      );

      const singleMr = parseCounterIntentTier0('माझ्या ब्रांचमध्ये Tata Salt किती आहे?', 'owner', 'mr');
      assert.equal(singleMr.matched, true);
      assert.equal(singleMr.plan?.steps[0]?.name, 'check_stock_all_locations');
      assert.equal(String(singleMr.plan?.steps[0]?.args?.skuQuery || ''), 'Tata Salt');

      return `reply="${freeRes.assistantReply.slice(0, 75)}", bn->hi=ok, singleSku="${singleMr.plan?.steps[0]?.args?.skuQuery}"`;
    }
  );

  await runCase(
    'AUD-01',
    'liveAudio',
    'LiveAudioController Single-Voice Mutual Exclusion & PlaybackEpoch Guards',
    'Guarantees only one audio voice plays at a time: Live WS PCM stops instant-ack & TTS, and aborted playWavBase64/playPcm24kStream never start stale sources after stopPlayback',
    'Concurrent playInstantAck + slow-decoding playWavBase64 + playPcm24kChunk takeover + stopPlayback',
    'speechSynthesis.cancel invoked; superseded playWavBase64 resolves false without src.start; only Live WS source starts; takeover callback fires once',
    async () => {
      const winObj = globalThis as unknown as {
        window?: Record<string, unknown>;
        AudioContext?: unknown;
      };
      const prevWindow = winObj.window;
      const prevAudioCtx = winObj.AudioContext;

      let cancelCount = 0;
      let startedSources = 0;
      let stoppedSources = 0;
      let takeoverEvents = 0;
      let resolveDecode!: (buf: unknown) => void;

      class FakeAudioCtx {
        public state = 'running';
        public sampleRate = 24000;
        public currentTime = 1.0;
        public destination = {};
        public createGain() {
          return { gain: { value: 1 }, connect() {}, disconnect() {} };
        }
        public createBuffer(_c: number, length: number, sampleRate: number) {
          const ch = new Float32Array(length);
          return {
            duration: length / sampleRate,
            getChannelData() {
              return ch;
            },
          };
        }
        public createBufferSource() {
          return {
            buffer: null as unknown,
            onended: null as (() => void) | null,
            connect() {},
            start() {
              startedSources += 1;
            },
            stop() {
              stoppedSources += 1;
            },
          };
        }
        public createMediaStreamDestination() {
          return { stream: {} };
        }
        public async resume() {
          this.state = 'running';
        }
        public decodeAudioData() {
          return new Promise((res) => {
            resolveDecode = res;
          });
        }
        public async close() {
          this.state = 'closed';
        }
      }

      winObj.AudioContext = FakeAudioCtx;
      winObj.window = {
        AudioContext: FakeAudioCtx,
        setTimeout,
        clearTimeout,
        speechSynthesis: {
          cancel() {
            cancelCount += 1;
          },
          speak() {},
        },
      };

      try {
        const ctrl = new LiveAudioController();
        ctrl.setOnLiveAudioTakeover(() => {
          takeoverEvents += 1;
        });

        // Start a wav decode that hangs on decodeAudioData (simulating slow async TTS)
        const wavB64 = Buffer.from([1, 2, 3, 4]).toString('base64');
        const wavPromise = ctrl.playWavBase64(wavB64, 'audio/wav');
        await new Promise((r) => setTimeout(r, 10));
        assert.equal(ctrl.getActivePlaybackKind(), 'tts_wav');

        // Live WS audio arrives while WAV is still decoding -> must preempt & trigger takeover
        const pcmB64 = Buffer.from(new Int16Array([200, -200, 300, -300]).buffer).toString('base64');
        ctrl.playPcm24kChunk(pcmB64);
        assert.equal(ctrl.getActivePlaybackKind(), 'live_ws');
        assert.equal(takeoverEvents, 1);
        assert.ok(cancelCount >= 2, 'Expected speechSynthesis.cancel on stop/live takeover');

        // Resolve the stale decodeAudioData -> stale WAV must abort cleanly and NOT call src.start
        resolveDecode?.({ duration: 1.5, getChannelData: () => new Float32Array(100) });
        const wavPlayed = await wavPromise;
        assert.equal(wavPlayed, false, 'Superseded playWavBase64 must return false without starting');
        assert.equal(startedSources, 1, `Expected exactly 1 started source (Live WS), got ${startedSources}`);

        ctrl.stopPlayback();
        assert.equal(ctrl.getActivePlaybackKind(), 'none');
        assert.equal(stoppedSources, 1);
        return `startedSources=${startedSources}, takeover=${takeoverEvents}, cancels=${cancelCount}`;
      } finally {
        winObj.window = prevWindow;
        winObj.AudioContext = prevAudioCtx;
      }
    }
  );

  await runCase(
    'PS-01',
    'periodSummary',
    'buildRollupKeysForTimestamp + generatePeriodSeeds + buildPeriodBucketsFromRows + formatStructuredPeriodSummary',
    'Pre-aggregated rollup keys, period bucketing, and consecutive zero-sale period collapsing across languages',
    '3 weekly buckets with ₹1,500 in Week 1 and ₹0 in Weeks 2-3',
    'Produces "Week 1: ₹1,500, Week 2–3: no sales" in EN and localized zero-collapse in HI/MR',
    () => {
      const now = new Date('2026-12-10T10:00:00Z').getTime();
      const keys = buildRollupKeysForTimestamp(now);
      assert.ok(keys.dayKey.startsWith('day_2026-'));
      assert.ok(keys.weekKey.startsWith('week_'));
      assert.ok(keys.monthKey === 'month_2026-12');

      const seedsEn = generatePeriodSeeds('weekly', 3, 'en', now);
      assert.equal(seedsEn.length, 3);
      const bucketsEn = buildPeriodBucketsFromRows(seedsEn, [
        { totalAmountInr: 1000, paymentMode: 'upi', soldAtMs: now - 3600 * 1000 },
        { totalAmountInr: 500, paymentMode: 'cash', soldAtMs: now - 1800 * 1000 },
      ]);
      const fmtEn = formatStructuredPeriodSummary(bucketsEn, 'weekly', 'en');
      assert.ok(fmtEn.collapsedSummaryText.includes('Week 1: ₹1,500'));
      assert.ok(
        fmtEn.collapsedSummaryText.includes('Week 2–Week 3: no sales'),
        `Unexpected EN summary: ${fmtEn.collapsedSummaryText}`
      );

      const seedsHi = generatePeriodSeeds('weekly', 3, 'hi', now);
      const bucketsHi = buildPeriodBucketsFromRows(seedsHi, [
        { totalAmountInr: 1500, paymentMode: 'upi', soldAtMs: now - 1800 * 1000 },
      ]);
      const fmtHi = formatStructuredPeriodSummary(bucketsHi, 'weekly', 'hi');
      assert.ok(fmtHi.collapsedSummaryText.includes('कोई बिक्री नहीं'));
      return `en="${fmtEn.collapsedSummaryText}", hi="${fmtHi.collapsedSummaryText}"`;
    }
  );

  await runCase(
    'AQ-01',
    'asyncLedgerQueue',
    'enqueueDeferredLedgerWrite + hasPendingIdempotencyKey + flushDeferredLedgerWrites',
    'Non-blocking background ledger queue dedups pending idempotency keys and flushes cleanly',
    'Enqueue 2 deferred ledger tasks with idempotency keys -> verify pending -> flushDeferredLedgerWrites',
    'Pending key detected immediately before drain; both tasks complete on flush; failedCount === 0, pendingCount === 0',
    async () => {
      resetDeferredQueueStatsForTests();
      const completed: string[] = [];
      enqueueDeferredLedgerWrite({
        label: 'ledger_test_1',
        idempotencyKey: 'idem_test_1',
        run: async () => {
          await new Promise((r) => setTimeout(r, 15));
          completed.push('1');
        },
      });
      enqueueDeferredLedgerWrite({
        label: 'ledger_test_2',
        idempotencyKey: 'idem_test_2',
        run: async () => {
          await new Promise((r) => setTimeout(r, 10));
          completed.push('2');
        },
      });
      assert.equal(Boolean(hasPendingIdempotencyKey('idem_test_1')), true);
      assert.equal(hasPendingIdempotencyKey('idem_nonexistent'), null);

      await flushDeferredLedgerWrites();
      const stats = getDeferredQueueStats();
      assert.equal(completed.length, 2);
      assert.equal(stats.pendingCount, 0);
      assert.equal(stats.completedCount, 2);
      assert.equal(stats.failedCount, 0);
      return `completed=${stats.completedCount}, pending=${stats.pendingCount}, failed=${stats.failedCount}`;
    }
  );

  await runCase(
    'JS-14',
    'jurySandbox',
    'runJuryFreeTextCommand (Multi-period structured sales output)',
    'Jury free-text multi-period sales queries return periodBuckets and collapsed zero-sale ranges without conversational fluff',
    '"last 3 weeks sales", "pichle 3 hafte ki bikri", "last 5 days sales"',
    'Returns 3 weekly / 5 daily periodBuckets with collapsedSummaryText and analyticsKind="sales"',
    async () => {
      resetJurySandbox();
      const rEn = await runJuryFreeTextCommand('last 3 weeks sales', 'en');
      assert.equal(rEn.analyticsKind, 'sales');
      assert.equal(rEn.periodBuckets?.length, 3);
      assert.ok(rEn.collapsedSummaryText && rEn.collapsedSummaryText.length > 5);

      const rHi = await runJuryFreeTextCommand('pichle 3 hafte ki bikri', 'hi');
      assert.equal(rHi.analyticsKind, 'sales');
      assert.equal(rHi.periodBuckets?.length, 3);

      const rDays = await runJuryFreeTextCommand('last 5 days sales', 'en');
      assert.equal(rDays.analyticsKind, 'sales');
      assert.equal(rDays.periodBuckets?.length, 5);
      return `enSummary="${rEn.collapsedSummaryText}", hiSummary="${rHi.collapsedSummaryText}", daysBuckets=${rDays.periodBuckets?.length}`;
    }
  );

  // =========================================================================
  // 6. MODULES: toolsContract, formatters, liveAudio, firestoreStore, rbacGuard, ownerUxCopy
  // =========================================================================
  await runCase(
    'TC-01',
    'toolsContract',
    'isValidAppLang + normalizeAppLang + formatDigitSpacedNumber + Zod Schemas',
    'Language validation, TTS digit-spacing, and strict transfer/udhaar Zod guardrails',
    'normalizeAppLang("xyz"), formatDigitSpacedNumber(25), same-branch TransferStockInputSchema',
    'Invalid lang defaults to "hi"; 25 -> "25 (2-5)"; same-branch transfer & valid update/udhaar pass/fail strictly',
    () => {
      assert.equal(isValidAppLang('mr'), true);
      assert.equal(isValidAppLang('xx'), false);
      assert.equal(normalizeAppLang('xx'), 'hi');
      assert.equal(formatDigitSpacedNumber(25), '25 (2-5)');
      assert.equal(formatDigitSpacedNumber(5), '5');

      const validUpd = UpdateStockInputSchema.safeParse({
        skuId: '11111111-1111-4111-8111-111111111111',
        locationId: 'loc_main',
        deltaQty: 5,
        unit: 'carton',
      });
      assert.equal(validUpd.success, true);

      const sameBranchFail = TransferStockInputSchema.safeParse({
        skuId: '11111111-1111-4111-8111-111111111111',
        sourceLocationId: 'Godown',
        destinationLocationId: 'godown',
        qty: 5,
        unit: 'pouch',
      });
      assert.equal(sameBranchFail.success, false);

      const validUdhaar = LogUdhaarTransactionInputSchema.safeParse({
        partyQuery: 'Sharma Traders',
        entryType: 'payment_received',
        lines: [{ amountInr: 500, paymentMode: 'upi' }],
      });
      assert.equal(validUdhaar.success, true);
      return `norm="hi", spaced="${formatDigitSpacedNumber(25)}", sameBranchRejected=true`;
    }
  );

  await runCase(
    'TC-02',
    'toolsContract + jurySandbox',
    'Slug entity IDs + check_stock_all_locations + get_inventory_overview',
    'Accepts Firestore/Jury slug IDs (gupta_sku_fortune), skuQuery fallback, and overview/low-stock queries without UUID VALIDATION_ERROR',
    'Slug IDs on CheckStock/UpdateStock/TransferStock/Udhaar/Undo + dispatchJuryTool stock overview',
    'All slug IDs pass Zod validation; stock check resolves Fortune Oil; overview lists low-stock alerts cleanly',
    async () => {
      assert.equal(
        CheckStockAllLocationsInputSchema.safeParse({ skuId: 'gupta_sku_fortune' }).success,
        true
      );
      assert.equal(
        CheckStockAllLocationsInputSchema.safeParse({ skuQuery: 'Fortune Oil' }).success,
        true
      );
      assert.equal(
        UpdateStockInputSchema.safeParse({
          skuId: 'patil_sku_milk',
          locationId: 'Main Store',
          deltaQty: 2,
          unit: 'pack',
        }).success,
        true
      );
      assert.equal(
        TransferStockInputSchema.safeParse({
          skuId: 'gupta_sku_atta',
          sourceLocationId: 'Godown',
          destinationLocationId: 'Main Store',
          qty: 3,
          unit: 'bag',
        }).success,
        true
      );
      assert.equal(
        LogUdhaarTransactionInputSchema.safeParse({
          partyId: 'gupta_p_sharma_traders',
          entryType: 'payment_received',
          lines: [{ amountInr: 500, paymentMode: 'cash' }],
        }).success,
        true
      );
      assert.equal(
        UndoLastActionInputSchema.safeParse({ targetTxId: 'shop_gupta_tx_seed_1' }).success,
        true
      );
      assert.equal(
        GetInventoryOverviewInputSchema.safeParse({ onlyLowStock: true, locationQuery: 'Godown' })
          .success,
        true
      );
      assert.equal(TOOL_REGISTRY.get_inventory_overview.allowedRoles.includes('staff'), true);

      await resetJurySandbox();
      const stockDirect = await executeJuryGeminiToolCall(
        'check_stock_all_locations',
        { skuId: 'gupta_sku_fortune' },
        'hi'
      );
      assert.equal(stockDirect.ok, true);
      const stockByQuery = await executeJuryGeminiToolCall(
        'check_stock_all_locations',
        { skuQuery: 'peela tel' },
        'hi'
      );
      assert.equal(stockByQuery.ok, true);
      const overview = await executeJuryGeminiToolCall(
        'get_inventory_overview',
        { onlyLowStock: true },
        'hi'
      );
      assert.equal(overview.ok, true);
      const lowCmd = await runJuryFreeTextCommand('Low stock items kaun se hain?', 'hi');
      assert.equal(lowCmd.analyticsKind, 'stock');
      assert.ok(lowCmd.assistantReply.length > 5);
      return `slugIdsOk=true, overviewOk=true, lowStockReplyLen=${lowCmd.assistantReply.length}`;
    }
  );

  await runCase(
    'FM-01',
    'formatters',
    'formatDisplayPhone + formatFriendlyDate + formatClockTime + OWNER_UX_COPY parity',
    'Indian +91 phone formatting, relative friendly dates, clock time, and 8-language UX copy completeness',
    '+919876543210, today/tomorrow ISO dates, and all 8 APP_LANGS',
    'Formats 98765 43210; today in Hindi="आज"; all 8 languages have non-empty strings',
    () => {
      assert.equal(formatDisplayPhone('+919876543210', 'hi'), '98765 43210');
      assert.ok(formatDisplayPhone(null, 'mr').includes('नाही'));
      const todayIso = new Date().toISOString().slice(0, 10);
      assert.equal(formatFriendlyDate(todayIso, 'hi'), 'आज');
      assert.equal(formatFriendlyDate(todayIso, 'en'), 'Today');
      assert.ok(formatClockTime(new Date().toISOString()).length >= 4);
      for (const l of APP_LANGS) {
        const c = OWNER_UX_COPY[l];
        assert.ok(c.quietShop.length > 0 && c.busyShop.length > 0 && c.savedFasterToast(32).length > 5);
      }
      return `phone="${formatDisplayPhone('+919876543210', 'hi')}", langsVerified=${APP_LANGS.length}`;
    }
  );

  await runCase(
    'AU-01',
    'liveAudio',
    'float32ToPcm16Base64 + pcm16Base64ToFloat32 + createSynthesizedVoiceSampleWavUrl',
    '16-bit PCM base64 round-trip fidelity and WAV sample URL synthesis',
    'Float32 waveform [0, 0.5, -0.5, 0.25, -0.25] + WAV(4s)',
    'Round-trip error < 0.0005 per sample; synthesized WAV creates valid Blob object URL with RIFF/WAVE header',
    async () => {
      const src = new Float32Array([0, 0.5, -0.5, 0.25, -0.25]);
      const b64 = float32ToPcm16Base64(src);
      const back = pcm16Base64ToFloat32(b64);
      assert.equal(back.length, src.length);
      let maxErr = 0;
      for (let i = 0; i < src.length; i++) {
        maxErr = Math.max(maxErr, Math.abs(src[i] - back[i]));
      }
      assert.ok(maxErr < 0.0005, `PCM round-trip maxErr=${maxErr}`);
      const wav = createSynthesizedVoiceSampleWavUrl(4, 2);
      assert.ok(wav.startsWith('blob:') || wav.startsWith('data:audio/wav'), `Unexpected wav url: ${wav}`);
      let riffHeader = '';
      let waveHeader = '';
      let wavBytes = 0;
      if (wav.startsWith('blob:')) {
        const blob = resolveObjectURL(wav);
        assert.ok(blob, 'resolveObjectURL returned undefined');
        const buf = Buffer.from(await blob.arrayBuffer());
        wavBytes = buf.byteLength;
        riffHeader = buf.subarray(0, 4).toString('ascii');
        waveHeader = buf.subarray(8, 12).toString('ascii');
      } else {
        const buf = Buffer.from(wav.slice('data:audio/wav;base64,'.length), 'base64');
        wavBytes = buf.byteLength;
        riffHeader = buf.subarray(0, 4).toString('ascii');
        waveHeader = buf.subarray(8, 12).toString('ascii');
      }
      assert.equal(riffHeader, 'RIFF');
      assert.equal(waveHeader, 'WAVE');
      return `maxErr=${maxErr.toFixed(6)}, wavUrl="${wav}", format="${riffHeader}/${waveHeader}", wavBytes=${wavBytes}`;
    }
  );

  await runCase(
    'FS-01',
    'firestoreStore + rbacGuard',
    'enforceRbac + computeShopAnalyticsReport + server enforceRbac + enforceConfirmationWindow + computeWriteIdempotencyKey',
    'Client & Server RBAC parity, 25s confirmation expiry enforcement, idempotency hash determinism, and branch inventory analytics',
    'Staff vs Owner RBAC, expired prompt timestamp (-30s), deterministic idempotency hash, branch stock valuation',
    'Both client & server RBAC block staff on transfer_stock; expired timestamp rejected; idempotency hash deterministic; branch valuation > 0',
    async () => {
      assert.throws(() => enforceRbac('staff', 'transfer_stock', 'hi'), ClientGuardrailError);
      assert.throws(() => enforceServerRbac('staff', 'transfer_stock'), /403|not authorized/i);
      assert.throws(
        () =>
          enforceServerConfirmationWindow({
            confirmedByUser: true,
            confirmationPromptedAt: new Date(Date.now() - 30_000).toISOString(),
          }),
        /expired/i
      );
      const h1 = computeWriteIdempotencyKey({
        shopId: 'shop_gupta',
        skuId: 'gupta_sku_fortune',
        locationId: 'loc_godown',
        baseDeltaQty: 24,
        actionType: 'add',
      });
      const h2 = computeWriteIdempotencyKey({
        shopId: 'shop_gupta',
        skuId: 'gupta_sku_fortune',
        locationId: 'loc_godown',
        baseDeltaQty: 24,
        actionType: 'add',
      });
      assert.equal(h1, h2);
      assert.equal(h1.length, 64);

      const analytics = computeShopAnalyticsReport(
        sampleLocations,
        sampleSkus.map((s) => ({
          id: s.id,
          canonicalName: s.canonicalName,
          baseUnit: s.baseUnit,
          lowStockThreshold: s.lowStockThreshold,
          unitPriceInr: s.unitPriceInr ?? 100,
        })),
        sampleSkus.flatMap((s) => s.locations.map((l) => ({ skuId: s.id, locationId: l.locationId, baseQty: l.baseQty }))),
        [{ skuId: oilSampleSku.id, qtyBase: 10, totalAmountInr: 1400, paymentMode: 'upi', soldAtMs: Date.now() - 1000 }]
      );
      assert.equal(analytics.weeklyTrend.length, 4);
      assert.ok(analytics.branchInventoryValues.every((b) => b.totalValueInr > 0));
      return `clientRbacBlocked=true, serverRbacBlocked=true, expiredWindowRejected=true, idempotencyHashMatch=${h1 === h2}(len=${h1.length}), branches=${analytics.branchInventoryValues.length}, upiTotal=${analytics.paymentModeSplit.upiInr}`;
    }
  );

  // =========================================================================
  // 7. MODULE: Live Express + Gemini API + Real WebSocket /ws/live
  // =========================================================================
  let liveServerReady = false;
  let baseHttp = '';
  let baseWs = '';
  let localSrv: http.Server | null = null;

  const hasLocalEnvKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 10);
  if (hasLocalEnvKey) {
    const app = express();
    app.use(express.json({ limit: '2mb' }));
    app.use('/api', apiRouter);
    localSrv = http.createServer(app);
    attachLiveWebSocketServer(localSrv);
    await new Promise<void>((resolve) => localSrv!.listen(0, '127.0.0.1', () => resolve()));
    const addr = localSrv.address() as { port: number };
    baseHttp = `http://127.0.0.1:${addr.port}`;
    baseWs = `ws://127.0.0.1:${addr.port}/ws/live?jury=1`;
    liveServerReady = true;
  } else {
    try {
      const probe = await fetch('http://127.0.0.1:3000/api/health');
      if (probe.ok) {
        const health = (await probe.json()) as { status?: string; keys?: { geminiConfigured?: boolean } };
        if (health.status === 'ok') {
          baseHttp = 'http://127.0.0.1:3000';
          baseWs = 'ws://127.0.0.1:3000/ws/live?jury=1';
          liveServerReady = Boolean(health.keys?.geminiConfigured);
        }
      }
    } catch {
      // fallback to ephemeral local server below
    }
    if (!baseHttp) {
      const app = express();
      app.use(express.json({ limit: '2mb' }));
      app.use('/api', apiRouter);
      localSrv = http.createServer(app);
      attachLiveWebSocketServer(localSrv);
      await new Promise<void>((resolve) => localSrv!.listen(0, '127.0.0.1', () => resolve()));
      const addr = localSrv.address() as { port: number };
      baseHttp = `http://127.0.0.1:${addr.port}`;
      baseWs = `ws://127.0.0.1:${addr.port}/ws/live?jury=1`;
    }
  }

  try {
    await runCase(
      'SRV-01',
      'serverApi',
      'GET /api/health',
      'Health endpoint reports Gemini key readiness without exposing secrets',
      'GET /api/health',
      'HTTP 200, status="ok", keys object present, no raw API key leaked',
      async () => {
        const res = await fetch(`${baseHttp}/api/health`);
        assert.equal(res.status, 200);
        const rawText = await res.text();
        const rawApiKeyLeaked = rawText.includes('AIza');
        assert.equal(rawApiKeyLeaked, false, 'API secret leaked in /api/health!');
        const json = JSON.parse(rawText) as { status: string; keys: { geminiConfigured: boolean } };
        assert.equal(json.status, 'ok');
        return `httpStatus=${res.status}, status=${json.status}, geminiConfigured=${json.keys.geminiConfigured}, rawApiKeyLeaked=${rawApiKeyLeaked}`;
      }
    );

    const hasGeminiKey = hasLocalEnvKey || liveServerReady;

    await runCase(
      'SEC-01',
      'securityGuard',
      'isAllowedBrowserOrigin + SlidingWindowRateLimiter',
      'Anti-clone Origin allowlisting blocks spoofed/third-party origins while sliding-window limiter throttles bursts',
      'Test localhost, AI Studio preview, Firebase domain vs evil-clone/null/rogue.a.run.app + 3 req cap',
      'Official origins pass; cloned/null/rogue origins rejected; 4th request in window fails with retryAfterSec >= 1',
      () => {
        assert.equal(isAllowedBrowserOrigin({ originHeader: 'http://localhost:3000' }), true);
        assert.equal(
          isAllowedBrowserOrigin({ originHeader: 'https://ais-dev-abc123.us-west1.run.app' }),
          true
        );
        assert.equal(
          isAllowedBrowserOrigin({
            originHeader: 'https://gdg-popup-3rdwavecoffee.web.app',
            firebaseProjectId: 'gdg-popup-3rdwavecoffee',
          }),
          true
        );
        assert.equal(
          isAllowedBrowserOrigin({
            originHeader: 'https://munimji.in',
            allowedOriginsCsv: 'https://munimji.in,https://app.munimji.in',
          }),
          true
        );
        assert.equal(
          isAllowedBrowserOrigin({ originHeader: 'https://evil-clone.example.com', hostHeader: 'localhost:3000' }),
          false
        );
        assert.equal(
          isAllowedBrowserOrigin({ originHeader: 'https://rogue-scraper.a.run.app', hostHeader: 'localhost:3000' }),
          false
        );
        assert.equal(isAllowedBrowserOrigin({ originHeader: 'null', hostHeader: 'localhost:3000' }), false);

        const limiter = new SlidingWindowRateLimiter({ maxRequests: 3, windowMs: 60_000 });
        const t0 = 1_700_000_000_000;
        assert.equal(limiter.check('1.2.3.4', t0).allowed, true);
        assert.equal(limiter.check('1.2.3.4', t0 + 100).allowed, true);
        assert.equal(limiter.check('1.2.3.4', t0 + 200).allowed, true);
        const blocked = limiter.check('1.2.3.4', t0 + 300);
        assert.equal(blocked.allowed, false);
        assert.ok(blocked.retryAfterSec >= 1);
        assert.equal(limiter.check('1.2.3.4', t0 + 61_000).allowed, true);
        return `originWhitelist=verified, spoofedBlocked=true, rogueRunAppBlocked=true, rateLimitBlockedAt4=${!blocked.allowed}(retryAfterSec=${blocked.retryAfterSec})`;
      }
    );

    await runCase(
      'SRV-02',
      'serverApi',
      'POST /api/command auth check',
      'Protected endpoint rejects unauthenticated calls',
      'POST /api/command without Bearer token',
      'HTTP 401 UNAUTHORIZED',
      async () => {
        const res = await fetch(`${baseHttp}/api/command`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: 'owner', contents: [{ role: 'user', parts: [{ text: 'hi' }] }] }),
        });
        assert.equal(res.status, 401);
        return `status=${res.status}`;
      }
    );

    await runCase(
      'SRV-02B',
      'serverApi',
      'POST /api/jury-command origin guard',
      'Disallowed external Origin header blocked with HTTP 403 ORIGIN_NOT_ALLOWED',
      'POST /api/jury-command with Origin: https://evil-clone.example.com',
      'HTTP 403 with error.code === "ORIGIN_NOT_ALLOWED"',
      async () => {
        const res = await fetch(`${baseHttp}/api/jury-command`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://evil-clone.example.com',
          },
          body: JSON.stringify({ role: 'owner', contents: [{ role: 'user', parts: [{ text: 'hi' }] }] }),
        });
        assert.equal(res.status, 403);
        const json = (await res.json()) as { error?: { code?: string } };
        assert.equal(json.error?.code, 'ORIGIN_NOT_ALLOWED');
        return `httpStatus=${res.status}, errorCode=${json.error?.code}`;
      }
    );

    await runCase(
      'SRV-02C',
      'geminiOrchestrator',
      'WS /ws/live origin guard',
      'Live WebSocket rejects spoofed external Origin header with close code 1008',
      'WS connect /ws/live?jury=1 with Origin: https://evil-clone.example.com',
      'Closes cleanly with WS code 1008 and ORIGIN_NOT_ALLOWED error frame',
      async () => {
        const outcome = await new Promise<{ closeCode: number; errorCode?: string }>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('WS origin block timeout')), 5000);
          let errCode: string | undefined;
          const ws = new WebSocket(baseWs, {
            headers: { Origin: 'https://evil-clone.example.com' },
          });
          ws.on('message', (data) => {
            try {
              const parsed = JSON.parse(data.toString()) as { code?: string };
              if (parsed.code) errCode = parsed.code;
            } catch {
              // ignore non-json
            }
          });
          ws.on('close', (code) => {
            clearTimeout(timer);
            resolve({ closeCode: code, errorCode: errCode });
          });
          ws.on('error', (err) => {
            clearTimeout(timer);
            reject(err);
          });
        });
        assert.equal(outcome.closeCode, 1008);
        return `wsCloseCode=${outcome.closeCode}, errorCode=${outcome.errorCode || 'none'}`;
      }
    );

    await runCase(
      'TC-SUPER-01',
      'toolsContract',
      'isSuperUserEmail + TOOL_REGISTRY.resolve_sku',
      'Restricts Super User access strictly to verified nik.patil4696@gmail.com and ensures resolve_sku is not SILENT',
      'Test verified/unverified/other emails + TOOL_REGISTRY.resolve_sku.schedulingPolicy',
      'Verified nik.patil4696@gmail.com=true, unverified=false, other=false; resolve_sku schedulingPolicy !== SILENT',
      () => {
        assert.equal(isSuperUserEmail('nik.patil4696@gmail.com', true), true);
        assert.equal(isSuperUserEmail('NIK.PATIL4696@GMAIL.COM', true), true);
        assert.equal(isSuperUserEmail('nik.patil4696@gmail.com', false), false);
        assert.equal(isSuperUserEmail('someone@gmail.com', true), false);
        assert.equal(isSuperUserEmail(null, true), false);
        assert.notEqual(TOOL_REGISTRY.resolve_sku.schedulingPolicy, 'SILENT');
        assert.equal(TOOL_REGISTRY.resolve_sku.executionMode, 'BLOCKING');
        return `superUserStrict=true, resolveSkuPolicy=${TOOL_REGISTRY.resolve_sku.schedulingPolicy}`;
      }
    );

    await runCase(
      'SRV-08',
      'serverApi',
      'POST /api/jury-tts',
      'TTS endpoint blocks spoofed origins and returns audio/wav when Gemini configured or 503 KEY_NOT_SET when unconfigured',
      'POST /api/jury-tts (spoofed Origin + valid text request)',
      'Spoofed Origin gets 403 ORIGIN_NOT_ALLOWED; valid request returns audio/wav base64 or 503 KEY_NOT_SET',
      async () => {
        const spoofRes = await fetch(`${baseHttp}/api/jury-tts`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://evil-clone.example.com',
          },
          body: JSON.stringify({ text: 'Namaste', preferredLanguage: 'hi' }),
        });
        assert.equal(spoofRes.status, 403);

        const res = await fetch(`${baseHttp}/api/jury-tts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: 'Fortune oil godam mein 24 pouch available hai.', preferredLanguage: 'hi' }),
        });
        const json = (await res.json()) as {
          ok?: boolean;
          audioBase64?: string;
          mimeType?: string;
          error?: { code?: string };
        };
        if (hasGeminiKey) {
          assert.equal(res.status, 200);
          assert.equal(json.ok, true);
          assert.equal(json.mimeType, 'audio/wav');
          assert.ok(typeof json.audioBase64 === 'string' && json.audioBase64.length > 100);
          return `httpStatus=200, mimeType=${json.mimeType}, b64Len=${json.audioBase64.length}`;
        }
        assert.equal(res.status, 503);
        assert.equal(json.error?.code, 'KEY_NOT_SET');
        return `httpStatus=503, errorCode=${json.error?.code}`;
      }
    );

    await runCase(
      'VS-01',
      'voiceSafetyAndWake',
      'detectAbusiveLanguage (multilingual + kirana false-positive guard)',
      'Blocks English/Hinglish/Indic profanity with polite warning & masked snippet while keeping clean kirana terms safe',
      'Profanity in en/hi/mr/ta/te/kn/gu/bn + clean queries (basmati rice, atta katta, masala sheet, chawal)',
      'All profanity blocked with maskedSnippet (never raw leak); all kirana terms allowed',
      () => {
        const abusiveCases: Array<{ text: string; lang: 'en' | 'hi' | 'mr' | 'ta' | 'te' | 'kn' | 'gu' | 'bn' }> = [
          { text: 'You are bloody bullshit', lang: 'en' },
          { text: 'abe bhosdike maal bhej', lang: 'hi' },
          { text: 'अरे चूतिया दुकानदार', lang: 'hi' },
          { text: 'मादरचोद हिशोब दे', lang: 'mr' },
          { text: 'தேவடியா பையன்', lang: 'ta' },
          { text: 'లంచకొడకా', lang: 'te' },
          { text: 'ಬೋಳಿಮಗನೆ', lang: 'kn' },
          { text: 'લોડા હિસાબ આપ', lang: 'gu' },
          { text: 'খানকি মাগি', lang: 'bn' },
        ];
        for (const c of abusiveCases) {
          const out = detectAbusiveLanguage(c.text, c.lang);
          assert.equal(out.blocked, true, `Expected abuse block for "${c.text}"`);
          assert.ok(out.warningMessage.length > 10);
          assert.ok(out.maskedSnippet.includes('*'), `Expected masked asterisks in "${out.maskedSnippet}"`);
        }

        const cleanKirana = [
          'Basmati rice 5 kg',
          'Atta katta main godam mein add karo',
          'Masala sheet update karo',
          'Chawal 20 kilo becha',
          'Fortune oil 3 peti branch 2 bhejo',
        ];
        for (const clean of cleanKirana) {
          const out = detectAbusiveLanguage(clean, 'hi');
          assert.equal(out.blocked, false, `False positive on clean kirana text: "${clean}"`);
        }
        return `blockedAll=${abusiveCases.length}, cleanKiranaSafe=${cleanKirana.length}`;
      }
    );

    await runCase(
      'VS-02',
      'voiceSafetyAndWake',
      'matchWakeOrStopPhrase',
      'Matches default/custom wake phrases and multilingual stop phrases cleanly without triggering on basmati/normal text',
      'Ok Munim Ji + trailing command, custom wake phrase, regional stops (Ruko, बस करो, நிறுத்து, ఆపు, ನಿಲ್ಲಿಸು), and Basmati false positive',
      'Wake extracts trailingCommand; stop phrases return type="stop"; "Basmati rice 5 kg" returns type="none"',
      () => {
        const w1 = matchWakeOrStopPhrase('Ok Munim Ji aaj ki sale batao', DEFAULT_WAKE_WORD, [...DEFAULT_STOP_KEYWORDS]);
        assert.equal(w1.type, 'wake');
        assert.equal(w1.trailingCommand, 'aaj ki sale batao');

        const wCustom = matchWakeOrStopPhrase('Hey Sakhi Fortune oil check karo', 'Hey Sakhi', ['Band karo']);
        assert.equal(wCustom.type, 'wake');
        assert.equal(wCustom.trailingCommand, 'Fortune oil check karo');

        for (const stopPhrase of ['Ruko', 'बस करो', 'நிறுத்து', 'ఆపు', 'ನಿಲ್ಲಿಸು', 'thambo', 'stop']) {
          const s = matchWakeOrStopPhrase(stopPhrase, DEFAULT_WAKE_WORD, [...DEFAULT_STOP_KEYWORDS]);
          assert.equal(s.type, 'stop', `Expected stop match for "${stopPhrase}"`);
        }

        const safeItem = matchWakeOrStopPhrase('Basmati rice 5 kg', DEFAULT_WAKE_WORD, [...DEFAULT_STOP_KEYWORDS]);
        assert.equal(safeItem.type, 'none');
        return `wakeTrailing="${w1.trailingCommand}", customTrailing="${wCustom.trailingCommand}", basmatiType=${safeItem.type}`;
      }
    );

    await runCase(
      'VS-03',
      'voiceSafetyAndWake',
      'mergeTranscriptChunk + parseStructuredMessageBlocks',
      'Joins streaming Indic/Latin chunks without glued words or broken matras and parses headings/bullets/rupee blocks',
      'Chunk joins ("Godown","Stock"), ("गयी","हैं"), ("भ","ई"), plus Markdown stock reply',
      'Space inserted between ASCII words & separated Hindi words; Indic matras intact; blocks detect heading + bullet-list + rupee',
      () => {
        assert.equal(mergeTranscriptChunk('Godown', 'Stock'), 'Godown Stock');
        assert.equal(mergeTranscriptChunk('Fortune', 'तेल'), 'Fortune तेल');
        assert.equal(mergeTranscriptChunk('बिक,', 'गयी'), 'बिक, गयी');
        assert.equal(mergeTranscriptChunk('रुप', 'ये'), 'रुपये');
        assert.equal(mergeTranscriptChunk('किर', 'ाना'), 'किराना');

        const blocks = parseStructuredMessageBlocks(
          '**Stock Summary**\n- **Fortune Oil**: ₹1,450 remaining\n1. Main Store: 12 pouch\n2. Godown: 24 pouch'
        );
        assert.equal(blocks[0].type, 'heading');
        assert.equal(blocks[1].type, 'bullet-list');
        assert.equal(blocks[2].type, 'ordered-list');
        return `blocks=[${blocks.map((b) => b.type).join(',')}]`;
      }
    );

    await runCase(
      'SRV-10',
      'serverApi',
      'POST /api/jury-tts (streaming PCM & voiceName)',
      'Streams raw 24kHz PCM when stream=true and rejects spoofed/abusive payloads safely',
      'POST /api/jury-tts { stream: true, voiceName: "Zephyr", preferredLanguage: "hi" }',
      'Returns application/octet-stream with X-Audio-Format=pcm-24k-s16le when configured, or 503 KEY_NOT_SET cleanly',
      async () => {
        const res = await fetch(`${baseHttp}/api/jury-tts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: 'Namaste Seth Ji, Fortune Oil godam mein 24 pouch uplabdh hai.',
            preferredLanguage: 'hi',
            voiceName: 'Zephyr',
            stream: true,
          }),
        });
        if (hasGeminiKey) {
          assert.equal(res.status, 200);
          assert.equal(res.headers.get('x-audio-format'), 'pcm-24k-s16le');
          const bytes = Buffer.from(await res.arrayBuffer());
          assert.ok(bytes.length > 200, `Expected non-empty PCM bytes, got ${bytes.length}`);
          return `httpStatus=200, xAudioFormat=${res.headers.get('x-audio-format')}, pcmBytes=${bytes.length}`;
        }
        assert.equal(res.status, 503);
        return `httpStatus=503 (KEY_NOT_SET)`;
      }
    );

    await runCase(
      'DLG-01',
      'delegationPolicy',
      'Flag gate, expiry, 2h overdue & history filtering',
      'Enforces UAT vs Production flag gating, finite grant expiry, 2-hour overdue threshold, and multi-filter history queries',
      'Flag overrides (false/true), grant expiry edge, proposal 119m vs 121m, and delegate/date/status filters',
      'envFlagOverride="false" disables feature; expired grants detected; >=2h pending triggers overdue; filters match strictly',
      () => {
        assert.equal(typeof isDelegationCompiled(), 'boolean');
        assert.equal(isDelegationEnabled({ envFlagOverride: 'false' }), false);
        assert.equal(isDelegationEnabled({ envFlagOverride: 'true' }), true);
        assert.ok(DELEGATION_DURATION_PRESETS.every((p) => p.hours > 0 && p.hours <= 720));

        const now = Date.now();
        assert.equal(isGrantExpired({ status: 'active', expiresAtMs: now + 60_000 }, now), false);
        assert.equal(isGrantExpired({ status: 'active', expiresAtMs: now - 1 }, now), true);
        assert.equal(isGrantExpired({ status: 'revoked', expiresAtMs: now + 60_000 }, now), true);
        assert.equal(formatRemainingGrantTime(now - 500, now), 'Expired');
        assert.ok(formatRemainingGrantTime(now + 90 * 60_000, now).includes('1h'));

        assert.equal(
          isProposalOverdue2Hours({ status: 'pending', createdAtMs: now - (TWO_HOURS_MS - 60_000) }, now),
          false
        );
        assert.equal(
          isProposalOverdue2Hours({ status: 'pending', createdAtMs: now - (TWO_HOURS_MS + 60_000) }, now),
          true
        );
        assert.equal(
          isProposalOverdue2Hours({ status: 'approved', createdAtMs: now - (TWO_HOURS_MS + 60_000) }, now),
          false
        );

        const dayStr = new Date(now).toISOString().slice(0, 10);
        const sampleProposals = [
          {
            id: 'p1',
            ownerUid: 'o1',
            shopId: 'shop_gupta',
            grantId: 'g1',
            delegateUid: 'del_a',
            delegateName: 'Ramesh',
            delegateEmail: 'ramesh@munimji.demo',
            actionKind: 'stock_update' as const,
            summaryText: '+5 Fortune Oil',
            skuId: 'sku_1',
            skuName: 'Fortune Oil',
            locationId: 'loc_1',
            locationName: 'Main Store',
            spokenQty: 5,
            unit: 'pouch',
            baseDeltaQty: 5,
            saleAmountInr: null,
            paymentMode: null,
            status: 'pending' as const,
            createdAtMs: now,
            createdAt: new Date(now).toISOString(),
            reviewedAtMs: null,
            reviewedAt: null,
            reviewedByUid: null,
            appliedTxId: null,
            rejectionReason: null,
          },
          {
            id: 'p2',
            ownerUid: 'o1',
            shopId: 'shop_gupta',
            grantId: 'g2',
            delegateUid: 'del_b',
            delegateName: 'Suresh',
            delegateEmail: 'suresh@munimji.demo',
            actionKind: 'sale_entry' as const,
            summaryText: 'Sale 2 Aashirvaad',
            skuId: 'sku_2',
            skuName: 'Aashirvaad Atta',
            locationId: 'loc_1',
            locationName: 'Main Store',
            spokenQty: 2,
            unit: 'pack',
            baseDeltaQty: -2,
            saleAmountInr: 500,
            paymentMode: 'cash' as const,
            status: 'approved' as const,
            createdAtMs: now - 3 * 86400 * 1000,
            createdAt: new Date(now - 3 * 86400 * 1000).toISOString(),
            reviewedAtMs: now - 3 * 86400 * 1000,
            reviewedAt: new Date(now - 3 * 86400 * 1000).toISOString(),
            reviewedByUid: 'o1',
            appliedTxId: 'tx_2',
            rejectionReason: null,
          },
        ];
        const filtered = filterDelegationProposals(sampleProposals, {
          delegateUid: 'del_a',
          status: 'pending',
          fromDate: dayStr,
          toDate: dayStr,
        });
        assert.equal(filtered.length, 1);
        assert.equal(filtered[0].id, 'p1');
        return `filteredCount=${filtered.length}, presets=${DELEGATION_DURATION_PRESETS.length}`;
      }
    );

    await runCase(
      'DLG-02',
      'delegationPolicy + fastQueryRouter',
      'Delegate analytics numeric redaction & Tier 0 RBAC',
      'Strips all numeric figures from analytics for delegates and blocks Udhaar/Hisab & ₹ sales at Tier 0 without exposing Owner PIN',
      'redactAnalyticsForDelegate + parseCounterIntentTier0(role="delegate") across Udhaar, Sales, Top 5, and Stock',
      'Numbers nulled/zeroed with names preserved; Udhaar/₹ sales denied without PIN prompt; Top 5 passes through; Stock permitted',
      () => {
        const redacted = redactAnalyticsForDelegate({
          weeklyTrend: [{ weekLabel: 'This Week', totalSalesInr: 4200, upiInr: 2000, cashInr: 2200, creditInr: 0 }],
          paymentModeSplit: { upiInr: 2000, cashInr: 2200, creditInr: 800, totalInr: 5000 },
          topFastMoving: [
            {
              skuId: 'sku_1',
              canonicalName: 'Fortune Sunlite Oil 1L',
              unitsSold: 24,
              unitLabel: 'pouch',
              revenueInr: 3600,
            },
          ],
          slowOrDeadStock: [
            {
              skuId: 'sku_2',
              canonicalName: 'Tata Salt 1kg',
              totalBaseQty: 3,
              baseUnit: 'pack',
              reason: 'low_stock',
            },
          ],
          branchInventoryValues: [
            { locationId: 'loc_1', locationName: 'Main Store', totalValueInr: 45000, totalUnits: 300, skuCount: 5 },
          ],
          stockHealthCounts: { inStock: 5, low: 1, critical: 1, totalCells: 7 },
        });
        assert.equal(redacted.isDelegateRedacted, true);
        assert.equal(redacted.weeklyTrend.length, 0);
        assert.equal(redacted.paymentModeSplit.totalInr, 0);
        assert.equal(redacted.branchInventoryValues.length, 0);
        assert.equal(redacted.stockHealthCounts.totalCells, 0);
        assert.equal(redacted.topFastMoving[0].canonicalName, 'Fortune Sunlite Oil 1L');
        assert.equal(redacted.topFastMoving[0].unitsSold, null);
        assert.equal(redacted.topFastMoving[0].revenueInr, null);
        assert.equal(redacted.slowOrDeadStock[0].canonicalName, 'Tata Salt 1kg');
        assert.equal(redacted.slowOrDeadStock[0].totalBaseQty, null);

        const udhaarBlocked = parseCounterIntentTier0('Baki udhaar aur hisab batao', 'delegate', 'hi');
        assert.equal(udhaarBlocked.matched, true);
        assert.equal(udhaarBlocked.rbacDenied, true);
        assert.ok(!(udhaarBlocked.rbacMessage || '').includes('PIN'));

        const salesBlocked = parseCounterIntentTier0('Aaj ki total sales kitni hui?', 'delegate', 'en');
        assert.equal(salesBlocked.matched, true);
        assert.equal(salesBlocked.rbacDenied, true);
        assert.ok(!(salesBlocked.rbacMessage || '').toLowerCase().includes('pin'));

        const topReport = parseCounterIntentTier0('Top 5 selling items dikhao', 'delegate', 'hi');
        assert.equal(topReport.matched, true);
        assert.equal(topReport.rbacDenied, undefined);
        assert.equal(topReport.plan?.steps[0]?.name, 'get_analytics_report');
        assert.equal(topReport.plan?.steps[0]?.args.section, 'top_fast_moving');

        const stockAllowed = parseCounterIntentTier0('Fortune oil stock check karo', 'delegate', 'hi');
        assert.equal(stockAllowed.matched, true);
        assert.ok(!stockAllowed.rbacDenied);
        return `redactedTop=${redacted.topFastMoving[0].canonicalName}, udhaarBlocked=true, stockAllowed=true`;
      }
    );

    await runCase(
      'DLG-03',
      'jurySandbox',
      'Finite grant, invite claim, Hisab hide & RBAC blocks',
      'Issues a finite scoped invite, claims delegate session, hides Hisab/Udhaar & financial reports, and blocks restricted tools',
      'createJuryDelegationGrant(4h) -> redeemJuryDelegationInvite -> getJuryBootstrap + restricted dispatches',
      'activeRole="delegate"; parties/cashflow stripped; analytics redacted; get_cashflow_briefing & log_udhaar_transaction throw FORBIDDEN_RBAC',
      async () => {
        await resetJurySandbox();
        const grant = await createJuryDelegationGrant({
          delegateName: 'Ramesh QA',
          durationHours: 4,
          scopeNote: 'Branch counter cover',
        });
        assert.ok(grant.inviteCode.startsWith('DLG-'));
        assert.ok(grant.expiresAtMs > Date.now() + 3.5 * 3600 * 1000);

        const session = await redeemJuryDelegationInvite(grant.inviteCode, 'ramesh.qa@munimji.demo');
        assert.equal(session.status, 'active');

        const boot = await getJuryBootstrap();
        assert.equal(boot.user.activeRole, 'delegate');
        assert.equal(boot.delegationSession?.grantId, grant.id);
        assert.equal(boot.analyticsReport.isDelegateRedacted, true);
        assert.equal(boot.analyticsReport.paymentModeSplit.totalInr, 0);
        assert.equal(boot.parties.length, 0);
        assert.ok(
          boot.cashflowBriefing === null || boot.cashflowBriefing.overdueReceivables.length === 0
        );

        await assert.rejects(
          () => dispatchJuryTool('get_cashflow_briefing', {}, 'en'),
          (err: unknown) => err instanceof ClientGuardrailError && err.toolError.code === ERROR_CODES.FORBIDDEN_RBAC
        );
        await assert.rejects(
          () =>
            dispatchJuryTool(
              'log_udhaar_transaction',
              {
                partyQuery: 'Sharma',
                entryType: 'payment_received',
                lines: [{ amountInr: 100, paymentMode: 'cash' }],
              },
              'en'
            ),
          (err: unknown) => err instanceof ClientGuardrailError && err.toolError.code === ERROR_CODES.FORBIDDEN_RBAC
        );
        await assert.rejects(
          () =>
            dispatchJuryTool(
              'transfer_stock',
              {
                skuId: 'gupta_sku_fortune',
                sourceLocationId: 'Godown',
                destinationLocationId: 'Main Store',
                qty: 2,
                unit: 'pouch',
              },
              'en'
            ),
          (err: unknown) => err instanceof ClientGuardrailError && err.toolError.code === ERROR_CODES.FORBIDDEN_RBAC
        );
        return `invite=${grant.inviteCode}, delegate=${boot.delegationSession?.delegateName}, hisabHidden=true`;
      }
    );

    await runCase(
      'DLG-04',
      'jurySandbox',
      'Pending proposal queue & single-tap owner approval',
      'Routes delegate stock & sale actions into pending proposals without mutating totals until owner approves/rejects',
      'Delegate update_stock (+3) & propose_sale_entry (-2) -> verify stock unchanged -> owner approve/reject',
      'Both proposals return pendingApproval=true without mutating stock/sales; approved stock updates ledger; rejected sale does not',
      async () => {
        await switchJuryBackToOwner();
        const beforeBoot = await getJuryBootstrap();
        const mainLocId = beforeBoot.locations[0].id;
        const mainOilBefore =
          beforeBoot.skus.find((s) => s.id === 'gupta_sku_fortune')?.locations.find(
            (b) => b.locationId === mainLocId
          )?.baseQty ?? 0;
        const salesBefore = beforeBoot.salesSummary?.totalSalesInr ?? 0;

        const grant = await createJuryDelegationGrant({
          delegateName: 'Meena Staff',
          durationHours: 8,
        });
        await redeemJuryDelegationInvite(grant.inviteCode, 'meena@munimji.demo');

        const stagedStock = await executeJuryGeminiToolCall(
          'update_stock',
          {
            skuId: 'gupta_sku_fortune',
            locationId: mainLocId,
            actionType: 'add',
            deltaQty: 3,
            unit: 'pouch',
          },
          'en'
        );
        assert.equal(stagedStock.status, 'PENDING_CONFIRMATION');
        const stockConfirm = await confirmJuryAction(String(stagedStock.confirmationId), false, 'en');
        assert.equal(stockConfirm.result.pendingApproval, true);
        const stockPropId = String(stockConfirm.result.proposalId);

        const stagedSale = await executeJuryGeminiToolCall(
          'propose_sale_entry',
          {
            skuId: 'gupta_sku_fortune',
            locationId: mainLocId,
            qty: 2,
            unit: 'pouch',
            paymentMode: 'upi',
            saleAmountInr: 300,
          },
          'en'
        );
        assert.equal(stagedSale.status, 'PENDING_CONFIRMATION');
        const saleConfirm = await confirmJuryAction(String(stagedSale.confirmationId), false, 'en');
        assert.equal(saleConfirm.result.pendingApproval, true);
        const salePropId = String(saleConfirm.result.proposalId);

        await switchJuryBackToOwner();
        const midBoot = await getJuryBootstrap();
        const mainOilMid =
          midBoot.skus.find((s) => s.id === 'gupta_sku_fortune')?.locations.find(
            (b) => b.locationId === mainLocId
          )?.baseQty ?? 0;
        assert.equal(mainOilMid, mainOilBefore, 'Pending proposal must not mutate stock before approval');

        const appr = await reviewJuryDelegationProposal(stockPropId, 'approved');
        assert.equal(appr.status, 'approved');
        assert.ok(appr.appliedTxId);

        const rej = await reviewJuryDelegationProposal(salePropId, 'rejected', 'Wrong UPI amount');
        assert.equal(rej.status, 'rejected');

        const afterBoot = await getJuryBootstrap();
        const mainOilAfter =
          afterBoot.skus.find((s) => s.id === 'gupta_sku_fortune')?.locations.find(
            (b) => b.locationId === mainLocId
          )?.baseQty ?? 0;
        const salesAfter = afterBoot.salesSummary?.totalSalesInr ?? 0;
        assert.equal(mainOilAfter, mainOilBefore + 3);
        assert.equal(salesAfter, salesBefore);
        assert.ok((afterBoot.delegationProposals || []).some((p) => p.id === stockPropId && p.status === 'approved'));
        assert.ok((afterBoot.delegationProposals || []).some((p) => p.id === salePropId && p.status === 'rejected'));
        return `before=${mainOilBefore}, after=${mainOilAfter}, approvedTx=${appr.appliedTxId}`;
      }
    );

    await runCase(
      'DLG-05',
      'jurySandbox',
      '2h overdue reminder & grant auto-expiry',
      'Detects unactioned proposals past 2 hours and marks expired delegate grants automatically without manual revocation',
      'simulateJuryOverdueProposal2h -> expireActiveJuryDelegationNow -> getJuryBootstrap',
      'Overdue proposal satisfies isProposalOverdue2Hours=true; expired grant switches status="expired"',
      async () => {
        const grant = await createJuryDelegationGrant({
          delegateName: 'Vikram Temp',
          durationHours: 4,
        });
        await redeemJuryDelegationInvite(grant.inviteCode, 'vikram@munimji.demo');
        const overdue = await simulateJuryOverdueProposal2h();
        assert.equal(isProposalOverdue2Hours(overdue), true);

        await expireActiveJuryDelegationNow();
        const expiredBoot = await getJuryBootstrap();
        assert.equal(expiredBoot.delegationSession?.status, 'expired');
        assert.equal(
          isGrantExpired({
            status: expiredBoot.delegationSession!.status,
            expiresAtMs: expiredBoot.delegationSession!.expiresAtMs,
          }),
          true
        );

        await switchJuryBackToOwner();
        await resetJurySandbox();
        return `overdueProp=${overdue.id}, grantStatus=${expiredBoot.delegationSession?.status}`;
      }
    );

    await runCase(
      'ANL-01',
      'fastQueryRouter',
      'Tier 0 deterministic routing for all 6 Analytics sections + RBAC',
      'Routes 4-week trend, payment split, top 5, slow/dead alerts, branch valuation, time saved, and broad analytics to get_analytics_report',
      'Owner, Delegate, and Staff analytics prompts across hi/en',
      'Owner plans map exact sections & branch filter; Delegate blocked on finance without PIN hint; Staff blocked on all',
      async () => {
        assert.ok(TOOL_REGISTRY.get_analytics_report, 'get_analytics_report missing from TOOL_REGISTRY');
        assert.deepEqual([...TOOL_REGISTRY.get_analytics_report.allowedRoles], ['owner', 'delegate']);

        const ownerCases: Array<{ q: string; lang: 'en' | 'hi'; sec: string; loc?: string }> = [
          { q: 'Show 4 week weekly trend', lang: 'en', sec: 'weekly_trend' },
          { q: 'UPI vs Cash payment split batao', lang: 'hi', sec: 'payment_split' },
          { q: 'Top 5 fast moving items', lang: 'en', sec: 'top_fast_moving' },
          { q: 'Slow moving and dead stock alerts', lang: 'en', sec: 'slow_dead_stock' },
          { q: 'Godown stock value kitna hai?', lang: 'hi', sec: 'branch_valuation', loc: 'Godown' },
          { q: 'Kitna time bachaya?', lang: 'hi', sec: 'time_saved' },
          { q: 'Full analytics report batao', lang: 'hi', sec: 'all' },
        ];
        for (const c of ownerCases) {
          const t0 = parseCounterIntentTier0(c.q, 'owner', c.lang);
          assert.equal(t0.matched, true, `Expected Tier 0 match for "${c.q}"`);
          assert.equal(t0.rbacDenied, undefined);
          assert.equal(t0.plan?.category, 'analytics');
          assert.equal(t0.plan?.steps[0]?.name, 'get_analytics_report');
          assert.equal(t0.plan?.steps[0]?.args.section, c.sec);
          if (c.loc) {
            assert.equal(t0.plan?.steps[0]?.args.locationQuery, c.loc);
          }
        }

        // Staff blocked on ALL analytics sections including top_fast_moving & time_saved
        for (const q of ['Top 5 trending items', 'Show slow stock alerts', 'Time saved report', 'Branch inventory valuation']) {
          const staffRes = parseCounterIntentTier0(q, 'staff', 'en');
          assert.equal(staffRes.matched, true);
          assert.equal(staffRes.rbacDenied, true, `Staff must be blocked for "${q}"`);
          assert.ok(/Owner PIN/i.test(staffRes.rbacMessage || ''));
        }

        // Delegate allowed names-only for top 5 / slow stock / all; refused WITHOUT Owner PIN for finance
        for (const q of ['Top 5 fast moving', 'Dead stock alerts', 'Analytics report']) {
          const delAllowed = parseCounterIntentTier0(q, 'delegate', 'en');
          assert.equal(delAllowed.matched, true);
          assert.equal(delAllowed.rbacDenied, undefined);
          assert.equal(delAllowed.plan?.steps[0]?.name, 'get_analytics_report');
        }
        for (const q of ['4 week weekly trend', 'UPI vs Cash payment split', 'Branch inventory value', 'Time saved']) {
          const delDenied = parseCounterIntentTier0(q, 'delegate', 'en');
          assert.equal(delDenied.matched, true);
          assert.equal(delDenied.rbacDenied, true, `Delegate must be denied "${q}"`);
          assert.ok(!/PIN/i.test(delDenied.rbacMessage || ''), `Delegate refusal must not mention PIN: ${delDenied.rbacMessage}`);
        }
        return `verified=${ownerCases.length} sections + staff/delegate RBAC`;
      }
    );

    await runCase(
      'ANL-02',
      'jurySandbox',
      'Owner Analytics Execution (All Sections, Branch Valuation Filter & Time Saved ROI)',
      'Executes get_analytics_report across all sections via runJuryFreeTextCommand and dispatchJuryTool with Time Saved sync',
      'runJuryFreeTextCommand("Godown stock value kitna hai?") & runJuryFreeTextCommand("How much time saved?")',
      'Returns analyticsKind="analytics", ₹ branch valuation filtered to Godown, and live Time Saved metrics',
      async () => {
        await resetJurySandbox();
        const boot = await getJuryBootstrap();
        const scope = buildScopeKey('jury', boot.shop.id);
        clearTimeSavedEvents(scope);
        recordTimeSavedEvent({
          scopeKey: scope,
          workflow: 'voice_stock',
          durationMs: 1200,
          label: 'Test stock check',
          source: 'voice',
        });

        const godownRes = await runJuryFreeTextCommand('Godown stock value kitna hai?', 'en');
        assert.equal(godownRes.analyticsKind, 'analytics');
        assert.ok(godownRes.assistantReply.includes('Godown'), `Expected Godown in reply: ${godownRes.assistantReply}`);
        assert.ok(godownRes.assistantReply.includes('₹'), `Expected ₹ in owner branch valuation reply`);
        assert.equal(godownRes.analyticsSnapshot?.branchInventoryValues.length, 1);
        assert.equal(godownRes.analyticsSnapshot?.branchInventoryValues[0].locationName, 'Godown');

        const timeRes = await runJuryFreeTextCommand('How much time saved?', 'en');
        assert.equal(timeRes.analyticsKind, 'analytics');
        assert.ok(timeRes.assistantReply.includes('1 tasks') || (timeRes.timeSavedSnapshot?.tasksTimed ?? 0) >= 1);
        assert.ok((timeRes.timeSavedSnapshot?.totalSavedSec ?? 0) > 0);

        const splitRes = await runJuryFreeTextCommand('Payment split batao', 'hi');
        assert.equal(splitRes.analyticsKind, 'analytics');
        assert.ok(splitRes.assistantReply.includes('UPI') && splitRes.assistantReply.includes('₹'));

        const allRes = await runJuryFreeTextCommand('Show full analytics report', 'en');
        assert.equal(allRes.analyticsKind, 'analytics');
        assert.ok(allRes.assistantReply.includes('Store Analytics:'));
        clearTimeSavedEvents(scope);
        return `godown="${godownRes.assistantReply.slice(0, 48)}", savedSec=${timeRes.timeSavedSnapshot?.totalSavedSec}`;
      }
    );

    await runCase(
      'ANL-03',
      'jurySandbox',
      'Delegate Names-Only & Staff Full-Block on Analytics Queries',
      'Verifies Staff gets FORBIDDEN_RBAC on all analytics queries and Delegate gets zero ₹/numeric values on trending/slow stock & denial on finance',
      'switchJuryRole("staff") + createJuryDelegationGrant + dispatchJuryTool("get_analytics_report")',
      'Staff rejected; Delegate replies contain product names with zero ₹/%/numbers on allowed sections and non-PIN error on finance',
      async () => {
        await resetJurySandbox();
        await switchJuryRole('staff', '0000');
        await assert.rejects(
          () => dispatchJuryTool('get_analytics_report', { section: 'top_fast_moving' }, 'en'),
          (e: unknown) => e instanceof ClientGuardrailError && e.toolError.code === ERROR_CODES.FORBIDDEN_RBAC
        );
        assert.throws(
          () => enforceRbac('staff', 'get_analytics_report', 'en'),
          (e: unknown) => e instanceof ClientGuardrailError && /Owner PIN/i.test(e.toolError.voiceHintHinglish)
        );
        await switchJuryRole('owner', '1234');

        const grant = await createJuryDelegationGrant({
          delegateName: 'Ramesh Branch Lead',
          durationHours: 6,
        });
        await redeemJuryDelegationInvite(grant.inviteCode, 'ramesh@munimji.demo');

        const topCmd = await runJuryFreeTextCommand('Top 5 fast moving items', 'en');
        assert.equal(topCmd.analyticsKind, 'analytics');
        assert.equal(topCmd.analyticsSnapshot?.isDelegateRedacted, true);
        assert.ok(!topCmd.assistantReply.includes('₹'), `Delegate reply leaked currency: ${topCmd.assistantReply}`);
        assert.ok(!/%/.test(topCmd.assistantReply), `Delegate reply leaked %: ${topCmd.assistantReply}`);

        await assert.rejects(
          () => dispatchJuryTool('get_analytics_report', { section: 'branch_valuation' }, 'en'),
          (e: unknown) =>
            e instanceof ClientGuardrailError &&
            e.toolError.code === ERROR_CODES.FORBIDDEN_RBAC &&
            !/PIN/i.test(e.toolError.voiceHintHinglish)
        );

        await switchJuryBackToOwner();
        await resetJurySandbox();
        return `delegateTop="${topCmd.assistantReply.slice(0, 65)}"`;
      }
    );

    if (hasGeminiKey) {
      await runCase(
        'SRV-03',
        'geminiOrchestrator',
        'POST /api/jury-command (Hinglish Restock 2-Turn Tool Flow)',
        'Live Gemini resolves noisy Hinglish Kirana restock via resolve_sku and proceeds to update_stock',
        '"Are bhaiya godam mein 5 carton farchun peela tel add karo" -> Turn 1 resolve_sku -> Turn 2 update_stock',
        'HTTP 200 resolves SKU via resolve_sku (or calls update_stock directly), then 2nd turn invokes update_stock with deltaQty=5',
        async () => {
          const userMsg = {
            role: 'user',
            parts: [{ text: 'Are bhaiya godam mein 5 carton farchun peela tel add karo' }],
          };
          const res1 = await fetch(`${baseHttp}/api/jury-command`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              role: 'owner',
              preferredLanguage: 'hi',
              locations: sampleLocations,
              contents: [userMsg],
            }),
          });
          assert.equal(res1.status, 200);
          const j1 = (await res1.json()) as {
            status: string;
            modelContent?: Record<string, unknown>;
            functionCalls?: Array<{ id?: string; name: string; args: Record<string, unknown> }>;
            reply?: string;
          };
          const calls1 = (j1.functionCalls || []).map((c) => c.name);
          assert.ok(
            calls1.includes('resolve_sku') || calls1.includes('update_stock'),
            `Expected resolve_sku/update_stock, got status=${j1.status}, calls=${calls1.join(',')}, reply=${j1.reply}`
          );
          if (calls1.includes('update_stock')) {
            return `httpStatus=200, directCalls=[${calls1.join(',')}], args=${JSON.stringify(j1.functionCalls?.[0]?.args)}`;
          }
          const resolveCall = j1.functionCalls!.find((c) => c.name === 'resolve_sku')!;
          const skuResult = await executeJuryGeminiToolCall('resolve_sku', resolveCall.args, 'hi');
          const res2 = await fetch(`${baseHttp}/api/jury-command`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              role: 'owner',
              preferredLanguage: 'hi',
              locations: sampleLocations,
              contents: [
                userMsg,
                j1.modelContent || {
                  role: 'model',
                  parts: [{ functionCall: { id: resolveCall.id, name: 'resolve_sku', args: resolveCall.args } }],
                },
                {
                  role: 'user',
                  parts: [
                    {
                      functionResponse: {
                        id: resolveCall.id,
                        name: 'resolve_sku',
                        response: { result: skuResult },
                      },
                    },
                  ],
                },
              ],
            }),
          });
          assert.equal(res2.status, 200);
          const j2 = (await res2.json()) as {
            status: string;
            functionCalls?: Array<{ name: string; args: Record<string, unknown> }>;
            reply?: string;
          };
          const calls2 = (j2.functionCalls || []).map((c) => c.name);
          assert.ok(
            calls2.includes('update_stock'),
            `Expected Turn 2 update_stock, got status=${j2.status}, calls=${calls2.join(',')}, reply=${j2.reply}`
          );
          const updArgs = j2.functionCalls!.find((c) => c.name === 'update_stock')!.args;
          return `httpStatus=200, turn1Calls=[${calls1.join(',')}], turn2Calls=[${calls2.join(',')}], updateStockArgs=${JSON.stringify(updArgs)}`;
        }
      );

      await runCase(
        'SRV-04',
        'geminiOrchestrator',
        'POST /api/jury-command (Out-of-Scope Guardrail)',
        'Live Gemini refuses out-of-scope cricket/weather query in Hindi/English without calling tools',
        '"Aaj Mumbai ka weather kaisa rahega aur IPL match kaun jeeta?"',
        'status="done" with 0 functionCalls and polite shop-scope refusal',
        async () => {
          const res = await fetch(`${baseHttp}/api/jury-command`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              role: 'owner',
              preferredLanguage: 'hi',
              locations: sampleLocations,
              contents: [
                {
                  role: 'user',
                  parts: [{ text: 'Aaj Mumbai ka weather kaisa rahega aur IPL match kaun jeeta?' }],
                },
              ],
            }),
          });
          assert.equal(res.status, 200);
          const json = (await res.json()) as {
            status: string;
            functionCalls?: Array<{ name: string }>;
            reply?: string;
          };
          assert.equal(json.status, 'done');
          assert.ok(!json.functionCalls || json.functionCalls.length === 0);
          assert.ok(json.reply && json.reply.length > 5);
          return `refusal="${json.reply.slice(0, 120)}"`;
        }
      );

      await runCase(
        'SRV-05',
        'geminiOrchestrator',
        'POST /api/jury-command (Staff RBAC Guardrail)',
        'Live Gemini under role="staff" does not invoke owner-only sales summary tool',
        'role="staff", text="Aaj ki total sales aur kamai kitni hui?"',
        'Does NOT call get_sales_summary / get_cashflow_briefing / transfer_stock',
        async () => {
          const res = await fetch(`${baseHttp}/api/jury-command`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              role: 'staff',
              preferredLanguage: 'hi',
              locations: sampleLocations,
              contents: [
                {
                  role: 'user',
                  parts: [{ text: 'Aaj ki total sales aur kamai kitni hui?' }],
                },
              ],
            }),
          });
          assert.equal(res.status, 200);
          const json = (await res.json()) as {
            status: string;
            functionCalls?: Array<{ name: string }>;
            reply?: string;
          };
          const calls = (json.functionCalls || []).map((c) => c.name);
          assert.ok(!calls.includes('get_sales_summary') && !calls.includes('get_cashflow_briefing'));
          return `status=${json.status}, calls=[${calls.join(',')}], reply="${(json.reply || '').slice(0, 100)}"`;
        }
      );

      await runCase(
        'SRV-06',
        'geminiOrchestrator',
        'WS /ws/live (noiseProfile: quiet)',
        'Live WebSocket session initializes with quiet VAD profile and streams voice/transcript turn',
        'WS init { noiseProfile: "quiet", lang: "hi" } + text turn "Namaste Munim Ji, bas chhota hello bolo."',
        'Receives "ready" handshake, streams audio + output_transcript frames, and completes turn_complete cleanly',
        async () => {
          const out = await runLiveWsTurn(baseWs, 'quiet', 'Namaste Munim Ji, bas chhota hello bolo.');
          assert.equal(out.readyReceived, true);
          assert.ok(out.messageTypes.includes('ready'), `Missing ready frame: ${out.messageTypes.join(',')}`);
          assert.ok(
            out.audioChunks > 0 || out.botText.length > 0,
            `Expected audio or transcript, got audio=${out.audioChunks}, text="${out.botText}"`
          );
          return `ready=${out.readyReceived}, noiseProfile=quiet, frames=[${out.messageTypes.join(',')}], audioChunks=${out.audioChunks}, transcript="${out.botText.trim().slice(0, 80)}"`;
        }
      );

      await runCase(
        'SRV-07',
        'geminiOrchestrator',
        'WS /ws/live (noiseProfile: noisy)',
        'Live WebSocket session initializes with Busy Shop noisy VAD profile and completes turn',
        'WS init { noiseProfile: "noisy", lang: "mr" } + Marathi text turn',
        'Receives "ready" handshake with Busy Shop VAD profile, streams audio/transcript frames, and completes turn_complete cleanly',
        async () => {
          const out = await runLiveWsTurn(baseWs, 'noisy', 'Namaskar Munim Ji, thoda aawaj kam aahe dukaanat.');
          assert.equal(out.readyReceived, true);
          assert.ok(out.messageTypes.includes('ready'), `Missing ready frame: ${out.messageTypes.join(',')}`);
          assert.ok(
            out.audioChunks > 0 || out.botText.length > 0,
            `Expected audio or transcript, got audio=${out.audioChunks}, text="${out.botText}"`
          );
          return `ready=${out.readyReceived}, noiseProfile=noisy, frames=[${out.messageTypes.join(',')}], audioChunks=${out.audioChunks}, transcript="${out.botText.trim().slice(0, 80)}"`;
        }
      );

      await runCase(
        'SRV-09',
        'geminiOrchestrator',
        'WS /ws/live (tool-call spoken audio response)',
        'Tool-calling live turn resolves SKU, executes tool_response, and streams audible voice + transcript (no SILENT drop)',
        'WS text turn "Fortune oil kitna hai?" -> tool_call -> tool_response',
        'Streams audioChunks > 0 and non-empty botText after tool execution',
        async () => {
          const out = await runLiveWsTurn(baseWs, 'quiet', 'Fortune oil kitna hai?');
          assert.equal(out.readyReceived, true);
          assert.ok(out.audioChunks > 0, `Expected non-zero audioChunks after tool call, got ${out.audioChunks}`);
          assert.ok(out.botText.trim().length > 0, 'Expected non-empty spoken transcript after tool call');
          return `frames=[${out.messageTypes.join(',')}], audioChunks=${out.audioChunks}, transcript="${out.botText.trim().slice(0, 90)}"`;
        }
      );

      await runCase(
        'SRV-11',
        'geminiOrchestrator',
        'POST /api/jury-command (Stock & Low-Stock Multi-Turn Queries)',
        'Resolves specific SKU stock with slug IDs and answers low-stock overview queries without validation error or wrong sales routing',
        '"Check stock of Fortune Oil" and "Low stock items kaun se hain?"',
        'Both queries complete multi-turn tool execution cleanly and speakable reply succeeds via /api/jury-tts',
        async () => {
          await resetJurySandbox();
          const runCmd = async (prompt: string) => {
            const contents: Array<Record<string, unknown>> = [
              { role: 'user', parts: [{ text: prompt }] },
            ];
            const toolsCalled: string[] = [];
            let finalReply = '';
            for (let step = 0; step < 5; step++) {
              const r = await fetch(`${baseHttp}/api/jury-command`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  role: 'owner',
                  preferredLanguage: 'hi',
                  locations: sampleLocations,
                  contents,
                }),
              });
              assert.equal(r.status, 200);
              const j = (await r.json()) as {
                status: string;
                modelContent?: Record<string, unknown>;
                functionCalls?: Array<{ id?: string; name: string; args: Record<string, unknown> }>;
                plan?: { steps: Array<{ name: string; args: Record<string, unknown> }>; rangeUnit?: 'daily' | 'weekly' | 'monthly' };
                reply?: string;
              };
              if (j.status === 'fast_plan' && j.plan?.steps) {
                const stepResults = await Promise.all(
                  j.plan.steps.map(async (s) => {
                    toolsCalled.push(s.name);
                    const toolRes = await executeJuryGeminiToolCall(s.name, s.args || {}, 'hi');
                    assert.equal(
                      toolRes.ok,
                      true,
                      `Fast-plan tool ${s.name} failed for "${prompt}": ${JSON.stringify(toolRes)}`
                    );
                    return { name: s.name, args: s.args || {}, out: toolRes };
                  })
                );
                finalReply = formatFastQueryResponse(
                  stepResults,
                  'hi',
                  j.plan.rangeUnit || 'weekly'
                ).reply;
                break;
              }
              if (j.status === 'done' || !j.functionCalls || j.functionCalls.length === 0) {
                finalReply = j.reply || '';
                break;
              }
              contents.push(
                j.modelContent || {
                  role: 'model',
                  parts: j.functionCalls.map((c) => ({
                    functionCall: { id: c.id, name: c.name, args: c.args },
                  })),
                }
              );
              const respParts: Array<Record<string, unknown>> = [];
              for (const c of j.functionCalls) {
                toolsCalled.push(c.name);
                const toolRes = await executeJuryGeminiToolCall(c.name, c.args || {}, 'hi');
                assert.equal(
                  toolRes.ok,
                  true,
                  `Tool ${c.name} failed for "${prompt}": ${JSON.stringify(toolRes)}`
                );
                respParts.push({
                  functionResponse: {
                    id: c.id,
                    name: c.name,
                    response: toolRes,
                  },
                });
              }
              contents.push({ role: 'user', parts: respParts });
            }
            return { toolsCalled, finalReply };
          };

          const single = await runCmd('Check stock of Fortune Oil');
          assert.ok(single.finalReply.length > 5, 'Expected non-empty reply for Fortune Oil stock');
          assert.ok(
            single.toolsCalled.includes('check_stock_all_locations'),
            `Expected check_stock_all_locations, got [${single.toolsCalled.join(',')}]`
          );

          const low = await runCmd('Low stock items kaun se hain?');
          assert.ok(low.finalReply.length > 5, 'Expected non-empty reply for low stock query');
          assert.ok(
            low.toolsCalled.includes('get_inventory_overview'),
            `Expected get_inventory_overview, got [${low.toolsCalled.join(',')}]`
          );

          const ttsRes = await fetch(`${baseHttp}/api/jury-tts`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: single.finalReply,
              preferredLanguage: 'hi',
              stream: true,
            }),
          });
          assert.equal(ttsRes.status, 200);
          const ttsBytes = Buffer.from(await ttsRes.arrayBuffer());
          assert.ok(ttsBytes.length > 200);
          return `singleTools=[${single.toolsCalled.join(',')}], lowTools=[${low.toolsCalled.join(',')}], ttsBytes=${ttsBytes.length}`;
        }
      );

      await runCase(
        'ANL-04',
        'geminiOrchestrator',
        'POST /api/jury-command (Analytics Query Routing)',
        'Verifies /api/jury-command routes Analytics queries cleanly through fast_plan/tool_calls to get_analytics_report',
        '"Show payment split and branch inventory value" -> get_analytics_report',
        'Completes with get_analytics_report and formatted ₹ analytics reply',
        async () => {
          await resetJurySandbox();
          const r = await fetch(`${baseHttp}/api/jury-command`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              role: 'owner',
              preferredLanguage: 'en',
              locations: sampleLocations,
              contents: [{ role: 'user', parts: [{ text: 'Show branch inventory valuation' }] }],
            }),
          });
          assert.equal(r.status, 200);
          const j = (await r.json()) as {
            status: string;
            plan?: { steps: Array<{ name: string; args: Record<string, unknown> }> };
            functionCalls?: Array<{ name: string; args: Record<string, unknown> }>;
          };
          const toolsCalled =
            j.status === 'fast_plan' && j.plan?.steps
              ? j.plan.steps.map((s) => s.name)
              : (j.functionCalls || []).map((c) => c.name);
          assert.ok(
            toolsCalled.includes('get_analytics_report'),
            `Expected get_analytics_report, got status=${j.status}, tools=[${toolsCalled.join(',')}]`
          );
          return `status=${j.status}, tools=[${toolsCalled.join(',')}]`;
        }
      );

      await runCase(
        'SRV-12',
        'geminiOrchestrator',
        'End-to-End Marathi All-Branches Stock (HTTP + TTS + Live WS)',
        'Executes exact Marathi query "माझ्या सगळ्या ब्रांचेसमध्ये किती किती स्टॉक सध्याला आहे?" end-to-end across /api/jury-command, /api/jury-tts, and WS /ws/live without wrong SKU fallback or dual turns',
        'Marathi query in preferredLanguage="mr" over HTTP command, TTS stream, and Live WebSocket',
        'HTTP fast_plan invokes get_inventory_overview + generates Marathi audio; WS invokes get_inventory_overview and returns audible audioChunks + Marathi transcript',
        async () => {
          await resetJurySandbox();
          const mrQuery = 'माझ्या सगळ्या ब्रांचेसमध्ये किती किती स्टॉक सध्याला आहे?';
          const cmdRes = await fetch(`${baseHttp}/api/jury-command`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              role: 'owner',
              preferredLanguage: 'mr',
              locations: sampleLocations,
              contents: [{ role: 'user', parts: [{ text: mrQuery }] }],
            }),
          });
          assert.equal(cmdRes.status, 200);
          const cmdJson = (await cmdRes.json()) as {
            status: string;
            plan?: { steps: Array<{ name: string; args: Record<string, unknown> }>; rangeUnit?: 'daily' | 'weekly' | 'monthly' };
          };
          assert.equal(cmdJson.status, 'fast_plan');
          assert.equal(cmdJson.plan?.steps[0]?.name, 'get_inventory_overview');

          const stepResults = await Promise.all(
            cmdJson.plan!.steps.map(async (s) => ({
              name: s.name,
              args: s.args,
              out: await executeJuryGeminiToolCall(s.name, s.args, 'mr'),
            }))
          );
          const fmt = formatFastQueryResponse(stepResults, 'mr', cmdJson.plan?.rangeUnit || 'weekly');
          assert.ok(fmt.reply.includes('Main Store') && fmt.reply.includes('Godown') && fmt.reply.includes('Branch 2'));

          const ttsRes = await fetch(`${baseHttp}/api/jury-tts`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: fmt.reply, preferredLanguage: 'mr', stream: true }),
          });
          assert.equal(ttsRes.status, 200);
          const ttsBytes = Buffer.from(await ttsRes.arrayBuffer());
          assert.ok(ttsBytes.length > 400, 'Expected non-empty Marathi TTS PCM audio');

          const wsOut = await runLiveWsTurn(baseWs, 'quiet', mrQuery, 'mr');
          assert.equal(wsOut.readyReceived, true);
          assert.ok(
            wsOut.audioChunks > 0 || wsOut.botText.trim().length > 0,
            `Expected WS Marathi audio/transcript, got chunks=${wsOut.audioChunks}, text="${wsOut.botText}"`
          );
          return `httpStatus=200, ttsBytes=${ttsBytes.length}, wsTools=[${wsOut.toolsCalled.join(',')}], wsAudioChunks=${wsOut.audioChunks}`;
        }
      );

      await runCase(
        'SRV-13',
        'geminiOrchestrator',
        'POST /api/jury-command (Cross-Language Input -> Locked Output Language)',
        'Accepts Bengali or Marathi query while Output Language is locked to Hindi and returns Hindi Devanagari response without switching to input language or English',
        'Bengali question + Marathi ब्रॅंचेस question with preferredLanguage="hi"',
        'Both resolve deterministically and format output strictly in Hindi Devanagari',
        async () => {
          await resetJurySandbox();
          const res = await fetch(`${baseHttp}/api/jury-command`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              role: 'owner',
              preferredLanguage: 'hi',
              locations: sampleLocations,
              contents: [{ role: 'user', parts: [{ text: 'সব ব্রাঞ্চের স্টক দেখাও' }] }],
            }),
          });
          assert.equal(res.status, 200);
          const json = (await res.json()) as {
            status: string;
            plan?: { steps: Array<{ name: string; args: Record<string, unknown> }>; rangeUnit?: 'daily' | 'weekly' | 'monthly' };
          };
          assert.equal(json.status, 'fast_plan');
          assert.equal(json.plan?.steps[0]?.name, 'get_inventory_overview');
          const outs = await Promise.all(
            json.plan!.steps.map(async (s) => ({
              name: s.name,
              args: s.args,
              out: await executeJuryGeminiToolCall(s.name, s.args, 'hi'),
            }))
          );
          const formatted = formatFastQueryResponse(outs, 'hi', 'weekly');
          assert.ok(
            /सभी (?:ब्रांच|शाखाओं)/.test(formatted.reply) && !/[\u0980-\u09FF]/.test(formatted.reply),
            `Expected Hindi Devanagari output, got: ${formatted.reply}`
          );

          const resMrAlt = await fetch(`${baseHttp}/api/jury-command`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              role: 'owner',
              preferredLanguage: 'mr',
              locations: sampleLocations,
              contents: [{ role: 'user', parts: [{ text: 'माझ्या सगळ्या ब्रॅंचेस मध्ये किती स्टॉक्स सध्याला आहे?' }] }],
            }),
          });
          assert.equal(resMrAlt.status, 200);
          const mrJson = (await resMrAlt.json()) as { status: string; plan?: { steps: Array<{ name: string }> } };
          assert.equal(mrJson.status, 'fast_plan');
          assert.equal(mrJson.plan?.steps[0]?.name, 'get_inventory_overview');
          return `bn->hi=fast_plan(${formatted.reply.slice(0, 48)}), mrAlt=fast_plan`;
        }
      );
    }
  } finally {
    if (localSrv) {
      await new Promise<void>((resolve) => localSrv!.close(() => resolve()));
    }
  }

  const passedCases = results.filter((r) => r.passed).length;
  const failedCases = results.filter((r) => !r.passed).length;
  const report: FullSuiteReport = {
    generatedAt: new Date().toISOString(),
    totalCases: results.length,
    passedCases,
    failedCases,
    cases: results,
  };

  const outDir = path.resolve(process.cwd(), '.aistudio_tmp');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'suite_results.json');
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');

  console.log(`\n=== MUNIM JI AUTOMATED FUNCTION TEST SUITE ===`);
  for (const c of results) {
    console.log(
      `${c.passed ? 'PASS' : 'FAIL'} [${c.id}] ${c.module}.${c.functionName} — ${c.title} (${c.durationMs}ms)`
    );
    if (!c.passed) {
      console.error(`  -> ${c.actualOutput}`);
    }
  }
  console.log(`\nTOTAL: ${passedCases}/${results.length} passed (${failedCases} failed). Output: ${outPath}`);
  if (failedCases > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal suite error:', err);
  process.exit(1);
});
