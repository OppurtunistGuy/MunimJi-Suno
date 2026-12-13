import { Router, type Request, type Response } from 'express';
import { detectAbusiveLanguage } from '../../shared/voiceSafetyAndWake.ts';
import {
  ERROR_CODES,
  normalizeAppLang,
  type AppLang,
  type StockSkuDTO,
  type UserRole,
} from '../../shared/toolsContract.ts';
import { isFirebaseAdminConfigured } from '../lib/firebaseAdmin.ts';
import { isGeminiConfigured } from '../lib/geminiClient.ts';
import {
  MAX_PHRASE_QUERY_CHARS,
  MAX_PHRASE_SUMMARY_CHARS,
  RequestTooLargeError,
  sanitizeCommandContents,
  sanitizeLocations,
} from '../lib/requestLimits.ts';
import { DAILY_LIMIT_MESSAGE, tryConsumeDailyBudget, type UsageKind } from '../lib/usageBudget.ts';
import { requireAuth, type AuthedRequest } from '../middleware/auth.ts';
import {
  originProtectionMiddleware,
  rateLimitMiddleware,
} from '../middleware/securityGuard.ts';
import {
  phraseCompactReplyWithFlashLite,
  runTextCommandTurn,
  streamMunimSpeechPcm,
  synthesizeMunimSpeechWav,
} from '../services/geminiOrchestrator.ts';

const SERVER_ERROR_BY_LANG: Record<AppLang, string> = {
  hi: 'सर्वर में त्रुटि आई, कृपया फिर से प्रयास करें।',
  mr: 'सर्व्हरमध्ये त्रुटी आली, कृपया पुन्हा प्रयत्न करा.',
  gu: 'સર્વરમાં ભૂલ આવી, કૃપા કરીને ફરી પ્રયાસ કરો.',
  te: 'సర్వర్‌లో లోపం వచ్చింది, దయచేసి మళ్లీ ప్రయత్నించండి.',
  kn: 'ಸರ್ವರ್‌ನಲ್ಲಿ ದೋಷ ಉಂಟಾಗಿದೆ, ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
  bn: 'সার্ভারে সমস্যা হয়েছে, অনুগ্রহ করে আবার চেষ্টা করুন।',
  ta: 'சர்வரில் பிழை ஏற்பட்டது, தயவுசெய்து மீண்டும் முயற்சிக்கவும்.',
  en: 'A server error occurred. Please try again.',
};

export const apiRouter = Router();

apiRouter.use(originProtectionMiddleware);

const juryCommandRateLimiter = rateLimitMiddleware({
  maxRequests: 40,
  windowMs: 60_000,
  keyPrefix: 'jury_cmd',
});

const authenticatedApiRateLimiter = rateLimitMiddleware({
  maxRequests: 100,
  windowMs: 60_000,
  keyPrefix: 'authed_api',
});

apiRouter.get('/health', (_req, res) => {
  const isVercel = Boolean(process.env.VERCEL);
  res.json({
    status: 'ok',
    service: 'voicemunim-api',
    runtime: isVercel ? 'vercel-serverless' : 'node-server',
    liveWsSupported: !isVercel,
    keys: {
      geminiConfigured: isGeminiConfigured(),
      firebaseConfigured: isFirebaseAdminConfigured(),
    },
  });
});

/** Shared pre-checks for every Gemini-backed route. Returns false when a response was already sent. */
function guardGeminiRequest(res: Response, kind: UsageKind, withVoiceHint = false): boolean {
  if (!isGeminiConfigured()) {
    res.status(503).json({
      ok: false,
      error: {
        code: 'KEY_NOT_SET',
        message: 'GEMINI_API_KEY key not set',
        ...(withVoiceHint ? { voiceHintHinglish: 'GEMINI_API_KEY key not set' } : {}),
      },
    });
    return false;
  }
  if (!tryConsumeDailyBudget(kind)) {
    res.status(429).json({
      ok: false,
      error: {
        code: 'DAILY_LIMIT_REACHED',
        message: DAILY_LIMIT_MESSAGE,
        ...(withVoiceHint ? { voiceHintHinglish: DAILY_LIMIT_MESSAGE } : {}),
      },
    });
    return false;
  }
  return true;
}

function sendTooLarge(res: Response, err: RequestTooLargeError) {
  res.status(413).json({
    ok: false,
    error: { code: ERROR_CODES.VALIDATION_ERROR, message: err.message, voiceHintHinglish: err.message },
  });
}

function makeCommandHandler(label: string) {
  return async (req: Request, res: Response) => {
    const preferredLanguage = normalizeAppLang(req.body?.preferredLanguage);
    let contents: Array<Record<string, unknown>>;
    try {
      contents = sanitizeCommandContents(req.body?.contents);
    } catch (err) {
      if (err instanceof RequestTooLargeError) return sendTooLarge(res, err);
      throw err;
    }
    if (contents.length === 0) {
      return res.status(400).json({
        ok: false,
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Command contents array is required',
        },
      });
    }
    if (!guardGeminiRequest(res, 'text', true)) return;
    try {
      const role: UserRole =
        req.body?.role === 'delegate'
          ? 'delegate'
          : req.body?.role === 'staff'
          ? 'staff'
          : 'owner';
      const locations = sanitizeLocations(req.body?.locations) as Parameters<
        typeof runTextCommandTurn
      >[0]['locations'];

      const result = await runTextCommandTurn({ role, preferredLanguage, locations, contents });
      res.json({ ok: true, ...result });
    } catch (err) {
      console.error(`POST ${label} error:`, err);
      res.status(500).json({
        ok: false,
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: err instanceof Error ? err.message : 'Gemini command processing failed',
          voiceHintHinglish: SERVER_ERROR_BY_LANG[preferredLanguage],
        },
      });
    }
  };
}

function makeTtsHandler(label: string) {
  return async (req: Request, res: Response) => {
    const preferredLanguage = normalizeAppLang(req.body?.preferredLanguage);
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text) {
      return res.status(400).json({
        ok: false,
        error: { code: ERROR_CODES.VALIDATION_ERROR, message: 'text is required' },
      });
    }
    if (!guardGeminiRequest(res, 'tts')) return;
    try {
      const voiceName = req.body?.voiceName;
      const wantStream = req.body?.stream === true;
      const abuse = detectAbusiveLanguage(text, preferredLanguage);
      const textToSpeak = abuse.blocked ? abuse.warningMessage : text;

      if (wantStream) {
        let clientClosed = false;
        res.on('close', () => {
          clientClosed = true;
        });
        let bytesSent = 0;
        let headersConfigured = false;
        for await (const pcmChunk of streamMunimSpeechPcm(textToSpeak, preferredLanguage, voiceName)) {
          if (clientClosed || res.writableEnded) break;
          if (!headersConfigured) {
            headersConfigured = true;
            res.setHeader('Content-Type', 'application/octet-stream');
            res.setHeader('X-Audio-Format', 'pcm-24k-s16le');
            res.setHeader('Cache-Control', 'no-store');
          }
          bytesSent += pcmChunk.length;
          res.write(pcmChunk);
        }
        if (bytesSent === 0 && !res.headersSent) {
          return res.status(502).json({
            ok: false,
            error: { code: ERROR_CODES.VALIDATION_ERROR, message: 'TTS audio unavailable' },
          });
        }
        if (!res.writableEnded) {
          res.end();
        }
        return;
      }

      const tts = await synthesizeMunimSpeechWav(textToSpeak, preferredLanguage, voiceName);
      if (!tts) {
        return res.status(502).json({
          ok: false,
          error: { code: ERROR_CODES.VALIDATION_ERROR, message: 'TTS audio unavailable' },
        });
      }
      res.json({ ok: true, ...tts });
    } catch (err) {
      console.error(`POST ${label} error:`, err);
      if (!res.headersSent) {
        res.status(500).json({
          ok: false,
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message: err instanceof Error ? err.message : 'TTS generation failed',
          },
        });
      } else {
        res.end();
      }
    }
  };
}

function makePhraseHandler(label: string) {
  return async (req: Request, res: Response) => {
    const preferredLanguage = normalizeAppLang(req.body?.preferredLanguage);
    const userQuery =
      typeof req.body?.userQuery === 'string'
        ? req.body.userQuery.trim().slice(0, MAX_PHRASE_QUERY_CHARS)
        : '';
    const computedSummary =
      req.body?.computedSummary && typeof req.body.computedSummary === 'object'
        ? (req.body.computedSummary as Record<string, unknown>)
        : {};
    if (JSON.stringify(computedSummary).length > MAX_PHRASE_SUMMARY_CHARS) {
      return sendTooLarge(res, new RequestTooLargeError('computedSummary is too large'));
    }
    if (!guardGeminiRequest(res, 'text')) return;
    try {
      const reply = await phraseCompactReplyWithFlashLite({
        preferredLanguage,
        userQuery,
        computedSummary,
      });
      res.json({ ok: true, reply });
    } catch (err) {
      console.error(`POST ${label} error:`, err);
      res.status(500).json({
        ok: false,
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: err instanceof Error ? err.message : 'Phrasing failed',
        },
      });
    }
  };
}

// Public Event Jury (no-login) routes: rate limited, size limited and daily-budgeted.
apiRouter.post('/jury-command', juryCommandRateLimiter, makeCommandHandler('/api/jury-command'));
apiRouter.post('/jury-tts', juryCommandRateLimiter, makeTtsHandler('/api/jury-tts'));
apiRouter.post('/jury-phrase', juryCommandRateLimiter, makePhraseHandler('/api/jury-phrase'));

apiRouter.use(requireAuth);
apiRouter.use(authenticatedApiRateLimiter);

apiRouter.post('/tts', makeTtsHandler('/api/tts'));
apiRouter.post('/command', makeCommandHandler('/api/command'));
apiRouter.post('/phrase', makePhraseHandler('/api/phrase'));

apiRouter.post('/sheets/create', async (req: AuthedRequest, res) => {
  try {
    const googleToken = String(req.headers['x-google-access-token'] || '').trim();
    if (!googleToken) {
      return res.status(401).json({
        ok: false,
        error: { message: 'Google Sheets permission token missing. Please reconnect Google Drive.' },
      });
    }

    const shopName = String(req.body?.shopName || 'Kirana Store').trim();
    const skus = Array.isArray(req.body?.skus) ? (req.body.skus as StockSkuDTO[]) : [];
    const title = `Munim Ji - ${shopName}`;

    const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${googleToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        properties: { title },
        sheets: [
          { properties: { title: 'Inventory' } },
          { properties: { title: 'Voice_Logs' } },
        ],
      }),
    });

    const created = await createRes.json();
    if (!createRes.ok) {
      return res.status(createRes.status).json({
        ok: false,
        error: { message: created?.error?.message || 'Failed to create Google Sheet' },
      });
    }

    const spreadsheetId = created.spreadsheetId as string;

    const inventoryRows: Array<Array<string | number>> = [
      ['SKU', 'Branch', 'Opening_Stock', 'Voice_Delta (SUMIFS)', 'Live_Stock'],
    ];
    let rowIdx = 2;
    for (const sku of skus) {
      for (const loc of sku.locations || []) {
        inventoryRows.push([
          sku.canonicalName,
          loc.locationName,
          loc.baseQty,
          `=SUMIFS(Voice_Logs!E:E, Voice_Logs!C:C, A${rowIdx}, Voice_Logs!D:D, B${rowIdx})`,
          `=C${rowIdx}+D${rowIdx}`,
        ]);
        rowIdx += 1;
      }
    }

    const voiceLogHeader = [
      ['Timestamp', 'Tx_ID', 'SKU', 'Location', 'Delta_Qty', 'Unit', 'Action', 'Role'],
    ];

    const seedRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${googleToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: [
            { range: 'Inventory!A1:E100', values: inventoryRows },
            { range: 'Voice_Logs!A1:H1', values: voiceLogHeader },
          ],
        }),
      }
    );

    if (!seedRes.ok) {
      const seedErr = await seedRes.json().catch(() => ({}));
      return res.status(seedRes.status).json({
        ok: false,
        error: { message: seedErr?.error?.message || 'Created sheet but failed seeding headers' },
      });
    }

    res.json({ ok: true, sheetId: spreadsheetId, sheetTitle: title });
  } catch (err) {
    console.error('POST /api/sheets/create error:', err);
    res.status(500).json({
      ok: false,
      error: { message: err instanceof Error ? err.message : 'Failed to create Google Sheet' },
    });
  }
});

interface SheetSyncRow {
  txId: string;
  createdAtIso: string;
  skuName: string;
  locationName: string;
  deltaQty: number;
  baseUnit: string;
  actionType: string;
  actorRole: string;
}

apiRouter.post('/sheets/sync', async (req: AuthedRequest, res) => {
  try {
    const googleToken = String(req.headers['x-google-access-token'] || '').trim();
    if (!googleToken) {
      return res.status(401).json({
        ok: false,
        error: { message: 'Google Sheets permission token missing. Sign in again to grant access.' },
      });
    }

    const sheetId = String(req.body?.sheetId || '').trim();
    if (!sheetId) {
      return res.status(400).json({
        ok: false,
        error: { message: 'No Google Sheet connected yet. Create or connect a sheet first.' },
      });
    }

    const rows = Array.isArray(req.body?.rows) ? (req.body.rows as SheetSyncRow[]) : [];
    if (rows.length === 0) {
      return res.json({ ok: true, appendedCount: 0, appendedTxIds: [] });
    }

    const values = rows.map((r) => [
      String(r.createdAtIso),
      String(r.txId),
      String(r.skuName),
      String(r.locationName),
      Number(r.deltaQty),
      String(r.baseUnit),
      String(r.actionType),
      String(r.actorRole),
    ]);

    const appendRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/Voice_Logs!A:H:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${googleToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ values }),
      }
    );

    const appendJson = await appendRes.json().catch(() => ({}));
    if (!appendRes.ok) {
      return res.status(appendRes.status).json({
        ok: false,
        error: { message: appendJson?.error?.message || 'Google Sheets append failed' },
      });
    }

    res.json({
      ok: true,
      appendedCount: rows.length,
      appendedTxIds: rows.map((r) => String(r.txId)),
    });
  } catch (err) {
    console.error('POST /api/sheets/sync error:', err);
    res.status(500).json({
      ok: false,
      error: { message: err instanceof Error ? err.message : 'Google Sheets append failed' },
    });
  }
});
