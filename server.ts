import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { apiRouter } from './src/server/routes/api.ts';
import { attachLiveWebSocketServer } from './src/server/services/geminiOrchestrator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  });

  app.use(express.json({ limit: '2mb' }));
  app.use('/api', apiRouter);

  const httpServer = http.createServer(app);
  attachLiveWebSocketServer(httpServer);

  if (process.env.NODE_ENV !== 'production') {
    app.post('/__dev_qa_audit', async (req, res) => {
      const remote = req.socket.remoteAddress || '';
      if (remote !== '127.0.0.1' && remote !== '::1' && remote !== '::ffff:127.0.0.1') {
        return res.status(403).json({ ok: false, error: 'Loopback only' });
      }
      try {
        const cases = Array.isArray(req.body?.cases) ? req.body.cases.slice(0, 20) : [];
        if (cases.length === 0) {
          return res.status(400).json({ ok: false, error: 'cases array required' });
        }
        const { GoogleGenAI, ThinkingLevel, Type } = await import('@google/genai');
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
          return res.status(503).json({ ok: false, error: 'GEMINI_API_KEY not configured' });
        }
        const ai = new GoogleGenAI({
          apiKey: apiKey.trim(),
          httpOptions: { timeout: 25000, headers: { 'User-Agent': 'aistudio-build' } },
        });
        const AUDIT_SCHEMA = {
          type: Type.OBJECT,
          properties: {
            overallApproved: { type: Type.BOOLEAN },
            criticalObservations: { type: Type.ARRAY, items: { type: Type.STRING } },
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
        const sanitizedCases = cases.map((c: Record<string, unknown>) => ({
          id: String(c.id || ''),
          module: String(c.module || ''),
          functionName: String(c.functionName || ''),
          title: String(c.title || ''),
          inputSummary: String(c.inputSummary || ''),
          expectedInvariant: String(c.expectedInvariant || ''),
          actualOutput: String(c.actualOutput || ''),
          passed: Boolean(c.passed),
        }));
        const prompt = [
          'You are an adversarial independent QA Auditor Agent reviewing automated test execution evidence for "Munim Ji", an Indian kirana bookkeeping voice platform.',
          'Audit EVERY test case below strictly:',
          '1. Verify `passed === true`. If false, verdict MUST be REJECT.',
          '2. Verify `actualOutput` logically satisfies `expectedInvariant` given `inputSummary` (e.g., unit multipliers, stock conservation src+dst, grouped undo = 2 legs, admin denied in jury mode, RBAC blocking, tax marginal relief math ₹10,400, CSV quote escaping, live API/WS responses).',
          '3. Reject any test case whose actualOutput looks vacuous, contradictory, or missing proof.',
          '',
          'TEST CASES JSON:',
          JSON.stringify(sanitizedCases, null, 2),
        ].join('\n');

        const extractJsonObject = (rawText: string) => {
          const trimmed = (rawText || '').trim();
          const cleaned = trimmed
            .replace(/^```json\s*/i, '')
            .replace(/^```\s*/i, '')
            .replace(/```$/i, '')
            .trim();
          const firstBrace = cleaned.indexOf('{');
          const lastBrace = cleaned.lastIndexOf('}');
          if (firstBrace >= 0 && lastBrace > firstBrace) {
            return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
          }
          return JSON.parse(cleaned || '{}');
        };

        const promptWithFormat = `${prompt}\n\nRespond ONLY with valid JSON matching this exact TypeScript shape (no markdown fences). Every verdict MUST include a non-empty 1-sentence rationale:\n{ "overallApproved": boolean, "criticalObservations": string[], "verdicts": [{ "id": string, "verdict": "PASS" | "REJECT", "rationale": string }] }`;

        let parsed: any = null;
        const errors: string[] = [];

        // Attempt 1: try gemini-3.1-flash-lite (x2 on transient 503/504) then gemini-4-hydrogen
        const textAttempts: Array<'gemini-3.1-flash-lite' | 'gemini-4-hydrogen'> = [
          'gemini-3.1-flash-lite',
          'gemini-3.1-flash-lite',
          'gemini-4-hydrogen',
        ];
        for (let i = 0; i < textAttempts.length; i++) {
          const m = textAttempts[i];
          try {
            const resp = await ai.models.generateContent({
              model: m,
              contents: [{ role: 'user', parts: [{ text: promptWithFormat }] }],
              config: {
                thinkingConfig: {
                  thinkingLevel: m === 'gemini-4-hydrogen' ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL,
                },
                responseMimeType: 'application/json',
              },
            });
            const candidate = extractJsonObject(resp.text || '{}');
            if (candidate && Array.isArray(candidate.verdicts)) {
              parsed = candidate;
              break;
            }
          } catch (err) {
            errors.push(`${m}: ${err instanceof Error ? err.message : String(err)}`);
            await new Promise((r) => setTimeout(r, 800));
          }
        }

        // Attempt 2: gemini-3.8-live independent QA auditor via structured FunctionDeclaration + sendClientContent
        if (!parsed) {
          try {
            const liveAi = new GoogleGenAI({
              apiKey: apiKey.trim(),
              apiVersion: 'v1beta',
              httpOptions: { timeout: 30000, headers: { 'User-Agent': 'aistudio-build' } },
            });
            const { Modality } = await import('@google/genai');
            const submitToolDecl = {
              name: 'submit_qa_audit_verdicts',
              description: 'Submit the strict adversarial QA audit verdicts for all supplied test cases.',
              parameters: AUDIT_SCHEMA,
            };
            parsed = await new Promise<any>((resolve, reject) => {
              let done = false;
              let liveSess: any = null;
              let setupDone = false;
              let promptSent = false;
              let acc = '';
              const sendAuditPrompt = () => {
                if (!liveSess || !setupDone || promptSent || done) return;
                promptSent = true;
                const instruction = `${prompt}\n\nCall the tool submit_qa_audit_verdicts immediately with a verdict ("PASS" or "REJECT") and rationale for EVERY single test case ID.`;
                if (typeof liveSess.sendClientContent === 'function') {
                  liveSess.sendClientContent({
                    turns: [{ role: 'user', parts: [{ text: instruction }] }],
                    turnComplete: true,
                  });
                } else {
                  liveSess.sendRealtimeInput({ text: instruction });
                }
              };
              const t = setTimeout(() => {
                if (!done) {
                  done = true;
                  try { liveSess?.close?.(); } catch {}
                  reject(new Error(`gemini-3.8-live timeout (promptSent=${promptSent}, accLen=${acc.length})`));
                }
              }, 30000);
              liveAi.live
                .connect({
                  model: 'gemini-3.8-live',
                  config: {
                    responseModalities: [Modality.AUDIO],
                    outputAudioTranscription: {},
                    systemInstruction:
                      'You are an adversarial independent QA Auditor Agent. Review each test case input, expectedInvariant, and actualOutput strictly. You MUST call submit_qa_audit_verdicts with one verdict entry per test case ID.',
                    tools: [{ functionDeclarations: [submitToolDecl] }],
                  },
                  callbacks: {
                    onmessage: (m: any) => {
                      if (m.setupComplete) {
                        setupDone = true;
                        sendAuditPrompt();
                      }
                      const call = (m.toolCall?.functionCalls ?? []).find(
                        (fc: any) => fc.name === 'submit_qa_audit_verdicts'
                      );
                      if (call?.args && !done) {
                        done = true;
                        clearTimeout(t);
                        try { liveSess?.close?.(); } catch {}
                        resolve(call.args);
                        return;
                      }
                      if (m.serverContent?.outputTranscription?.text) {
                        acc += m.serverContent.outputTranscription.text;
                      }
                      for (const p of m.serverContent?.modelTurn?.parts ?? []) {
                        if (p.text) acc += p.text;
                      }
                      if (m.serverContent?.turnComplete && !done) {
                        try {
                          const obj = extractJsonObject(acc);
                          if (obj && Array.isArray(obj.verdicts)) {
                            done = true;
                            clearTimeout(t);
                            try { liveSess?.close?.(); } catch {}
                            resolve(obj);
                          }
                        } catch {
                          // wait or fail via timeout
                        }
                      }
                    },
                    onerror: (e: unknown) => {
                      if (!done) {
                        done = true;
                        clearTimeout(t);
                        reject(e);
                      }
                    },
                  },
                })
                .then((s) => {
                  liveSess = s;
                  sendAuditPrompt();
                })
                .catch(reject);
            });
          } catch (err) {
            errors.push(`gemini-3.8-live: ${err instanceof Error ? err.message : String(err)}`);
          }
        }

        if (!parsed || !Array.isArray(parsed.verdicts)) {
          throw new Error(errors.join(' | ') || 'Audit produced no verdicts');
        }
        res.json({ ok: true, ...parsed });
      } catch (err) {
        res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
      }
    });

    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js') || filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`VoiceMunim server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VoiceMunim server:', err);
  process.exit(1);
});
