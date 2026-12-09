import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { Type, ThinkingLevel } from '@google/genai';
import { getGeminiClient, isGeminiConfigured } from '../src/server/lib/geminiClient.ts';
import type { FullSuiteReport, SuiteTestCaseRecord } from './runFullPrototypeSuite.ts';

interface SecondAgentAuditResult {
  overallApproved: boolean;
  reviewedCount: number;
  passedCount: number;
  failedCaseIds: string[];
  criticalObservations: string[];
  verdicts: Array<{
    id: string;
    verdict: 'PASS' | 'REJECT';
    rationale: string;
  }>;
}

const AUDIT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    overallApproved: { type: Type.BOOLEAN },
    criticalObservations: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    verdicts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          verdict: { type: Type.STRING },
          rationale: { type: Type.STRING },
        },
        required: ['id', 'verdict', 'rationale'],
      },
    },
  },
  required: ['overallApproved', 'criticalObservations', 'verdicts'],
};

async function auditBatch(batch: SuiteTestCaseRecord[]): Promise<{
  criticalObservations: string[];
  verdicts: Array<{ id: string; verdict: 'PASS' | 'REJECT'; rationale: string }>;
}> {
  if (!isGeminiConfigured()) {
    let lastErr = '';
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch('http://127.0.0.1:3000/__dev_qa_audit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cases: batch }),
        });
        if (!res.ok) {
          lastErr = `Dev QA audit endpoint failed (${res.status}): ${await res.text()}`;
          await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
          continue;
        }
        const parsed = (await res.json()) as {
          criticalObservations?: string[];
          verdicts?: Array<{ id: string; verdict: 'PASS' | 'REJECT'; rationale: string }>;
        };
        return {
          criticalObservations: Array.isArray(parsed.criticalObservations) ? parsed.criticalObservations : [],
          verdicts: Array.isArray(parsed.verdicts) ? parsed.verdicts : [],
        };
      } catch (e) {
        lastErr = e instanceof Error ? e.message : String(e);
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
      }
    }
    throw new Error(lastErr || 'Dev QA audit endpoint failed after retries');
  }

  const ai = getGeminiClient();
  const prompt = [
    'You are an adversarial independent QA Auditor Agent reviewing automated test execution evidence for "Munim Ji", an Indian kirana bookkeeping voice platform.',
    'Audit EVERY test case below strictly:',
    '1. Verify `passed === true`. If false, verdict MUST be REJECT.',
    '2. Verify `actualOutput` logically satisfies `expectedInvariant` given `inputSummary` (e.g., unit multipliers, stock conservation `src+dst`, grouped undo = 2 legs, admin denied in jury mode, RBAC blocking, tax marginal relief math ₹10,400, CSV quote escaping, live API/WS responses).',
    '3. Reject any test case whose actualOutput looks vacuous, contradictory, or missing proof.',
    '',
    'TEST CASES JSON:',
    JSON.stringify(
      batch.map((c) => ({
        id: c.id,
        module: c.module,
        functionName: c.functionName,
        title: c.title,
        inputSummary: c.inputSummary,
        expectedInvariant: c.expectedInvariant,
        actualOutput: c.actualOutput,
        passed: c.passed,
      })),
      null,
      2
    ),
  ].join('\n');

  const modelsToTry = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-3.1-flash-lite'] as const;
  let response: any = null;
  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    try {
      response = await ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          ...(model === 'gemini-4-hydrogen'
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: 'application/json',
          responseSchema: AUDIT_SCHEMA,
        },
      });
      break;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand/i.test(msg) && i < modelsToTry.length - 1) {
        await new Promise((r) => setTimeout(r, 1200 * (i + 1)));
        continue;
      }
      throw err;
    }
  }

  const text = response?.text || '{}';
  const parsed = JSON.parse(text) as {
    overallApproved: boolean;
    criticalObservations: string[];
    verdicts: Array<{ id: string; verdict: 'PASS' | 'REJECT'; rationale: string }>;
  };

  return {
    criticalObservations: Array.isArray(parsed.criticalObservations) ? parsed.criticalObservations : [],
    verdicts: Array.isArray(parsed.verdicts) ? parsed.verdicts : [],
  };
}

async function main() {
  const inPath = path.resolve(process.cwd(), '.aistudio_tmp', 'suite_results.json');
  if (!fs.existsSync(inPath)) {
    throw new Error(`Missing test suite results at ${inPath}. Run scripts/runFullPrototypeSuite.ts first.`);
  }
  const report = JSON.parse(fs.readFileSync(inPath, 'utf8')) as FullSuiteReport;
  const batchSize = 4;
  const verdictMap = new Map<string, { id: string; verdict: 'PASS' | 'REJECT'; rationale: string }>();
  const observations: string[] = [];

  for (let i = 0; i < report.cases.length; i += batchSize) {
    const slice = report.cases.slice(i, i + batchSize);
    const batchRes = await auditBatch(slice);
    for (const v of batchRes.verdicts) {
      if (v.id) verdictMap.set(v.id, v);
    }
    observations.push(...batchRes.criticalObservations);
  }

  // Targeted retry if the auditor model omitted any case IDs in the first pass
  const missingCases = report.cases.filter((c) => !verdictMap.has(c.id));
  if (missingCases.length > 0) {
    for (let i = 0; i < missingCases.length; i += batchSize) {
      const slice = missingCases.slice(i, i + batchSize);
      const retryRes = await auditBatch(slice);
      for (const v of retryRes.verdicts) {
        if (v.id) verdictMap.set(v.id, v);
      }
      observations.push(...retryRes.criticalObservations);
    }
  }

  const normalizedVerdicts = report.cases.map((c) => {
    const v = verdictMap.get(c.id);
    if (!v) {
      return { id: c.id, verdict: 'REJECT' as const, rationale: 'Auditor omitted verdict for test case.' };
    }
    if (!c.passed) {
      return { id: c.id, verdict: 'REJECT' as const, rationale: `Test runner failed: ${c.actualOutput}` };
    }
    return v;
  });

  const failedCaseIds = normalizedVerdicts.filter((v) => v.verdict !== 'PASS').map((v) => v.id);
  const auditOut: SecondAgentAuditResult = {
    overallApproved: failedCaseIds.length === 0 && report.failedCases === 0,
    reviewedCount: normalizedVerdicts.length,
    passedCount: normalizedVerdicts.filter((v) => v.verdict === 'PASS').length,
    failedCaseIds,
    criticalObservations: observations,
    verdicts: normalizedVerdicts,
  };

  const outPath = path.resolve(process.cwd(), '.aistudio_tmp', 'audit_results.json');
  fs.writeFileSync(outPath, JSON.stringify(auditOut, null, 2), 'utf8');

  console.log('\n=== INDEPENDENT SECOND-AGENT QA AUDIT ===');
  for (const v of normalizedVerdicts) {
    console.log(`${v.verdict} [${v.id}] — ${v.rationale}`);
  }
  console.log(
    `\nAUDIT SUMMARY: ${auditOut.passedCount}/${auditOut.reviewedCount} APPROVED | overallApproved=${auditOut.overallApproved}`
  );
  if (!auditOut.overallApproved) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Second-agent audit failed:', err);
  process.exit(1);
});
