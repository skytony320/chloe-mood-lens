import {
  ANALYZE_RESPONSE_SCHEMA,
  DEFAULT_GEMINI_MODEL,
  RateLimiter,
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
import { fetchChloeContextFromEnv } from './chloe-context.js';

const rateLimiter = new RateLimiter({ maxPerHour: 30, maxPerDay: 100 });

export async function onRequestPost({ request, env }) {
  const expected = env.FAMILY_PASSCODE || '';
  const providedPasscode = request.headers.get('X-Family-Passcode') || '';
  if (expected && !verifyFamilyPasscode(providedPasscode, expected)) {
    return Response.json(
      {
        ok: false,
        code: 'PASSCODE_REQUIRED',
        error: '需要輸入正確嘅家庭通關碼先可以使用 AI 讀心功能。',
      },
      { status: 401 }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { ok: false, code: 'INVALID_PAYLOAD', error: '請求 JSON 格式錯誤' },
      { status: 400 }
    );
  }

  const validation = validateAnalyzePayload(body);
  if (!validation.ok) {
    return Response.json(
      { ok: false, code: 'INVALID_PAYLOAD', error: validation.error },
      { status: 400 }
    );
  }

  const { payload } = validation;
  const context = await fetchChloeContextFromEnv(env);
  const model = env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const backend = env.GEMINI_BACKEND === 'vertex' ? 'vertex' : 'interactions';

  if (payload.redFlags.length > 0 && !env.GEMINI_API_KEY) {
    return Response.json({
      ok: true,
      model: 'safety-circuit-breaker',
      context,
      analysis: sanitizeAnalysisResult({ redFlagTriggered: true }, payload.redFlags, context),
    });
  }

  if (!env.GEMINI_API_KEY) {
    return Response.json(
      {
        ok: false,
        code: 'GEMINI_NOT_CONFIGURED',
        error: 'Cloudflare Pages 尚未設定 GEMINI_API_KEY Secret。',
      },
      { status: 503 }
    );
  }

  const clientKey =
    providedPasscode ||
    request.headers.get('CF-Connecting-IP') ||
    'family';
  const rate = rateLimiter.checkAndConsume(clientKey);
  if (!rate.allowed) {
    return Response.json(
      {
        ok: false,
        code: 'RATE_LIMITED',
        error: rate.reason,
        remaining: { hour: rate.remainingHour, day: rate.remainingDay },
      },
      { status: 429 }
    );
  }

  const refundedRemaining = {
    hour: Math.min(30, rate.remainingHour + 1),
    day: Math.min(100, rate.remainingDay + 1),
  };

  try {
    const isVertex = backend === 'vertex';
    const upstreamUrl = isVertex
      ? buildVertexGenerateContentUrl(
          model,
          env.GEMINI_API_KEY,
          env.GCP_PROJECT_ID,
          env.VERTEX_LOCATION || 'global'
        )
      : 'https://generativelanguage.googleapis.com/v1/interactions';

    const upstreamHeaders = isVertex
      ? { 'Content-Type': 'application/json' }
      : {
          'Content-Type': 'application/json',
          'x-goog-api-key': env.GEMINI_API_KEY,
        };

    const upstreamBody = isVertex
      ? buildVertexGenerateContentBody(payload, context)
      : {
          model,
          system_instruction: buildSystemInstruction(),
          input: buildInteractionsInput(payload, context),
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: ANALYZE_RESPONSE_SCHEMA,
          },
        };

    const geminiResp = await fetch(upstreamUrl, {
      method: 'POST',
      headers: upstreamHeaders,
      body: JSON.stringify(upstreamBody),
    });

    if (!geminiResp.ok) {
      rateLimiter.refundLast(clientKey);
      const errText = await geminiResp.text();
      if (payload.redFlags.length > 0) {
        return Response.json({
          ok: true,
          model: 'safety-circuit-breaker',
          context,
          analysis: sanitizeAnalysisResult({ redFlagTriggered: true }, payload.redFlags, context),
          remaining: refundedRemaining,
        });
      }
      const formatted = formatGeminiErrorMessage(errText, geminiResp.status);
      return Response.json(
        {
          ok: false,
          code: formatted.code,
          error: formatted.error,
          remaining: refundedRemaining,
        },
        { status: formatted.status }
      );
    }

    const data = await geminiResp.json();
    const rawText = isVertex
      ? extractTextFromVertexResponse(data)
      : extractTextFromInteractionResponse(data);
    let parsed = {};
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = { headlineZh: 'AI 分析已完成', visualObservationZh: rawText.slice(0, 300) };
      }
    }

    const analysis = sanitizeAnalysisResult(parsed, payload.redFlags, context);
    return Response.json({
      ok: true,
      model,
      context,
      analysis,
      remaining: { hour: rate.remainingHour, day: rate.remainingDay },
    });
  } catch (err) {
    rateLimiter.refundLast(clientKey);
    if (payload.redFlags.length > 0) {
      return Response.json({
        ok: true,
        model: 'safety-circuit-breaker',
        context,
        analysis: sanitizeAnalysisResult({ redFlagTriggered: true }, payload.redFlags, context),
        remaining: refundedRemaining,
      });
    }
    const formatted = formatGeminiErrorMessage(err, 502);
    return Response.json(
      {
        ok: false,
        code: formatted.code,
        error: formatted.error,
        remaining: refundedRemaining,
      },
      { status: formatted.status }
    );
  }
}
