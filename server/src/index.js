import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import {
  ANALYZE_RESPONSE_SCHEMA,
  DEFAULT_GEMINI_MODEL,
  RateLimiter,
  buildChloeContextSummary,
  buildInteractionsInput,
  buildSystemInstruction,
  buildVertexGenerateContentBody,
  buildVertexGenerateContentUrl,
  extractTextFromInteractionResponse,
  extractTextFromVertexResponse,
  formatGeminiErrorMessage,
  sanitizeAnalysisResult,
  validateAnalyzePayload,
  verifyFamilyPasscode,
} from '../../shared/phase2Core.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDistDir = path.resolve(__dirname, '..', '..', 'client', 'dist');

// Ensure root .env is also loaded even if server is started from server/ subdir
const rootEnvPath = path.resolve(__dirname, '..', '..', '.env');
if (fs.existsSync(rootEnvPath)) {
  const dotenv = await import('dotenv');
  dotenv.config({ path: rootEnvPath });
}

const app = express();
const PORT = Number(process.env.PORT) || 8080;
const GEMINI_MODEL = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
const GEMINI_BACKEND =
  process.env.GEMINI_BACKEND === 'vertex' ? 'vertex' : 'interactions';
const rateLimiter = new RateLimiter({ maxPerHour: 30, maxPerDay: 100 });

let remoteRecordsCache = { data: null, fetchedAt: 0, url: '' };
const REMOTE_CACHE_TTL_MS = 60_000;

app.use(cors());
app.use(express.json({ limit: '6mb' }));

function resolveLocalRecordsPath() {
  const configured = process.env.CHLOE_RECORDS_PATH;
  if (!configured) return null;
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(__dirname, '..', '..', configured);
}

function getContextSourceType() {
  const localPath = resolveLocalRecordsPath();
  if (localPath && fs.existsSync(localPath)) return 'local_file';
  if (process.env.CHLOE_RECORDS_RAW_URL) return 'github_raw';
  return 'fallback';
}

async function loadChloeContext() {
  // 1. Read-only local JSON (preferred for local dev)
  const localPath = resolveLocalRecordsPath();
  if (localPath && fs.existsSync(localPath)) {
    try {
      const raw = fs.readFileSync(localPath, 'utf8');
      return buildChloeContextSummary(JSON.parse(raw), 'local_file');
    } catch (err) {
      console.warn('[chloe-context] Failed to read local file:', err.message);
    }
  }

  // 2. Read-only GitHub raw JSON (with optional read-only token)
  const rawUrl = process.env.CHLOE_RECORDS_RAW_URL;
  if (rawUrl) {
    const now = Date.now();
    if (
      remoteRecordsCache.data &&
      remoteRecordsCache.url === rawUrl &&
      now - remoteRecordsCache.fetchedAt < REMOTE_CACHE_TTL_MS
    ) {
      return buildChloeContextSummary(remoteRecordsCache.data, 'github_raw');
    }
    try {
      const headers = { Accept: 'application/json' };
      if (process.env.GITHUB_TOKEN) {
        headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
      }
      const resp = await fetch(rawUrl, { headers });
      if (resp.ok) {
        const json = await resp.json();
        remoteRecordsCache = { data: json, fetchedAt: now, url: rawUrl };
        return buildChloeContextSummary(json, 'github_raw');
      }
      console.warn(`[chloe-context] Remote fetch returned HTTP ${resp.status}`);
    } catch (err) {
      console.warn('[chloe-context] Remote fetch failed:', err.message);
    }
  }

  return buildChloeContextSummary(null, 'fallback');
}

function requirePasscode(req, res) {
  const expected = process.env.FAMILY_PASSCODE || '';
  if (!expected) return true;
  const provided = req.get('X-Family-Passcode') || '';
  if (!verifyFamilyPasscode(provided, expected)) {
    res.status(401).json({
      ok: false,
      code: 'PASSCODE_REQUIRED',
      error: '需要輸入正確嘅家庭通關碼先可以使用 AI 讀心功能。',
    });
    return false;
  }
  return true;
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    app: 'chloe-mood-lens',
    phase: 2,
    backend: GEMINI_BACKEND,
    model: GEMINI_MODEL,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    passcodeRequired: Boolean(process.env.FAMILY_PASSCODE),
    contextSource: getContextSourceType(),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/chloe-context', async (req, res) => {
  if (!requirePasscode(req, res)) return;
  try {
    const context = await loadChloeContext();
    res.json({ ok: true, context });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: `未能讀取嵐嵐成長檔案：${err.message}`,
    });
  }
});

app.post('/api/analyze', async (req, res) => {
  if (!requirePasscode(req, res)) return;

  // Validate payload & config BEFORE consuming rate-limit quota
  const validation = validateAnalyzePayload(req.body);
  if (!validation.ok) {
    res.status(400).json({ ok: false, code: 'INVALID_PAYLOAD', error: validation.error });
    return;
  }

  const { payload } = validation;
  const context = await loadChloeContext();

  // Immediate deterministic red-flag circuit breaker when parent checks a red flag
  if (payload.redFlags.length > 0 && !process.env.GEMINI_API_KEY) {
    res.json({
      ok: true,
      model: 'safety-circuit-breaker',
      context,
      analysis: sanitizeAnalysisResult({ redFlagTriggered: true }, payload.redFlags, context),
    });
    return;
  }

  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      ok: false,
      code: 'GEMINI_NOT_CONFIGURED',
      error: '伺服器尚未設定 GEMINI_API_KEY。',
    });
    return;
  }

  const clientKey = req.get('X-Family-Passcode') || req.ip || 'family';
  const rate = rateLimiter.checkAndConsume(clientKey);
  if (!rate.allowed) {
    res.status(429).json({
      ok: false,
      code: 'RATE_LIMITED',
      error: rate.reason,
      remaining: { hour: rate.remainingHour, day: rate.remainingDay },
    });
    return;
  }

  try {
    let rawText = '';
    if (GEMINI_BACKEND === 'vertex') {
      const vertexUrl = buildVertexGenerateContentUrl(
        GEMINI_MODEL,
        process.env.GEMINI_API_KEY,
        process.env.GCP_PROJECT_ID,
        process.env.VERTEX_LOCATION || 'global'
      );
      const vertexResp = await fetch(vertexUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildVertexGenerateContentBody(payload, context)),
      });
      if (!vertexResp.ok) {
        const errText = await vertexResp.text();
        const err = new Error(errText);
        err.status = vertexResp.status;
        throw err;
      }
      const vertexData = await vertexResp.json();
      rawText = extractTextFromVertexResponse(vertexData);
    } else {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        system_instruction: buildSystemInstruction(),
        input: buildInteractionsInput(payload, context),
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ANALYZE_RESPONSE_SCHEMA,
        },
      });
      rawText = extractTextFromInteractionResponse(interaction);
    }

    let parsed = {};
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = { headlineZh: 'AI 分析已完成', visualObservationZh: rawText.slice(0, 300) };
      }
    }

    const analysis = sanitizeAnalysisResult(parsed, payload.redFlags, context);
    res.json({
      ok: true,
      model: GEMINI_MODEL,
      context,
      analysis,
      remaining: { hour: rate.remainingHour, day: rate.remainingDay },
    });
  } catch (err) {
    // Refund quota on upstream failure so errors don't burn family limits
    rateLimiter.refundLast(clientKey);

    // If parent ticked a red flag, always still return the safety card even if Gemini errors!
    if (payload.redFlags.length > 0) {
      res.json({
        ok: true,
        model: 'safety-circuit-breaker',
        context,
        analysis: sanitizeAnalysisResult({ redFlagTriggered: true }, payload.redFlags, context),
        remaining: {
          hour: Math.min(30, rate.remainingHour + 1),
          day: Math.min(100, rate.remainingDay + 1),
        },
      });
      return;
    }

    const formatted = formatGeminiErrorMessage(err, err?.status || 502);
    console.warn('[api/analyze] Gemini error:', formatted.code);
    res.status(formatted.status).json({
      ok: false,
      code: formatted.code,
      error: formatted.error,
      remaining: {
        hour: Math.min(30, rate.remainingHour + 1),
        day: Math.min(100, rate.remainingDay + 1),
      },
    });
  }
});

if (fs.existsSync(clientDistDir)) {
  app.use(
    express.static(clientDistDir, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.wasm')) {
          res.setHeader('Content-Type', 'application/wasm');
          res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
        } else if (filePath.endsWith('.task')) {
          res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
        } else if (filePath.endsWith('.webmanifest')) {
          res.setHeader('Content-Type', 'application/manifest+json');
        }
      },
    })
  );

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[chloe-mood-lens] Server (Phase 2) listening on http://localhost:${PORT}`);
  console.log(`[chloe-mood-lens] Model: ${GEMINI_MODEL} | Context: ${getContextSourceType()} | Gemini key: ${Boolean(process.env.GEMINI_API_KEY) ? 'configured' : 'missing'}`);
  if (fs.existsSync(clientDistDir)) {
    console.log(`[chloe-mood-lens] Serving static client from ${clientDistDir}`);
  }
});
