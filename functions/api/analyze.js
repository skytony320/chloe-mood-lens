import {
  ANALYZE_RESPONSE_SCHEMA,
  DEFAULT_GEMINI_MODEL,
  RateLimiter,
  buildInteractionsInput,
  buildSystemInstruction,
  extractTextFromInteractionResponse,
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

  if (payload.redFlags.length > 0 && !env.GEMINI_API_KEY) {
    return Response.json({
      ok: true,
      model: 'safety-circuit-breaker',
      context,
      analysis: sanitizeAnalysisResult({ redFlagTriggered: true }, payload.redFlags, context),
      remaining: { hour: rate.remainingHour, day: rate.remainingDay },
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

  try {
    const geminiResp = await fetch(
      'https://generativelanguage.googleapis.com/v1/interactions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': env.GEMINI_API_KEY,
        },
        body: JSON.stringify({
          model,
          system_instruction: buildSystemInstruction(),
          input: buildInteractionsInput(payload, context),
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: ANALYZE_RESPONSE_SCHEMA,
          },
        }),
      }
    );

    if (!geminiResp.ok) {
      const errText = await geminiResp.text();
      if (payload.redFlags.length > 0) {
        return Response.json({
          ok: true,
          model: 'safety-circuit-breaker',
          context,
          analysis: sanitizeAnalysisResult({ redFlagTriggered: true }, payload.redFlags, context),
          remaining: { hour: rate.remainingHour, day: rate.remainingDay },
        });
      }
      const formatted = formatGeminiErrorMessage(errText, geminiResp.status);
      return Response.json(
        {
          ok: false,
          code: formatted.code,
          error: formatted.error,
          remaining: { hour: rate.remainingHour, day: rate.remainingDay },
        },
        { status: formatted.status }
      );
    }

    const data = await geminiResp.json();
    const rawText = extractTextFromInteractionResponse(data);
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
    if (payload.redFlags.length > 0) {
      return Response.json({
        ok: true,
        model: 'safety-circuit-breaker',
        context,
        analysis: sanitizeAnalysisResult({ redFlagTriggered: true }, payload.redFlags, context),
        remaining: { hour: rate.remainingHour, day: rate.remainingDay },
      });
    }
    const formatted = formatGeminiErrorMessage(err, 502);
    return Response.json(
      {
        ok: false,
        code: formatted.code,
        error: formatted.error,
        remaining: { hour: rate.remainingHour, day: rate.remainingDay },
      },
      { status: formatted.status }
    );
  }
}
