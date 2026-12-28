import {
  buildChloeContextSummary,
  verifyFamilyPasscode,
} from '../../shared/phase2Core.js';

let cache = { data: null, fetchedAt: 0, url: '' };
const CACHE_TTL_MS = 60_000;

export async function fetchChloeContextFromEnv(env) {
  const rawUrl = env.CHLOE_RECORDS_RAW_URL;
  if (!rawUrl) {
    return buildChloeContextSummary(null, 'fallback');
  }

  const now = Date.now();
  if (cache.data && cache.url === rawUrl && now - cache.fetchedAt < CACHE_TTL_MS) {
    return buildChloeContextSummary(cache.data, 'github_raw');
  }

  try {
    const headers = { Accept: 'application/json' };
    if (env.GITHUB_TOKEN) {
      headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
    }
    const resp = await fetch(rawUrl, { headers });
    if (resp.ok) {
      const json = await resp.json();
      cache = { data: json, fetchedAt: now, url: rawUrl };
      return buildChloeContextSummary(json, 'github_raw');
    }
  } catch {
    // Fallback cleanly without exposing upstream credentials or URLs
  }

  return buildChloeContextSummary(null, 'fallback');
}

export async function onRequestGet({ request, env }) {
  const expected = env.FAMILY_PASSCODE || '';
  if (expected) {
    const provided = request.headers.get('X-Family-Passcode') || '';
    if (!verifyFamilyPasscode(provided, expected)) {
      return Response.json(
        {
          ok: false,
          code: 'PASSCODE_REQUIRED',
          error: '需要輸入正確嘅家庭通關碼先可以使用 AI 讀心功能。',
        },
        { status: 401 }
      );
    }
  }

  const context = await fetchChloeContextFromEnv(env);
  return Response.json({ ok: true, context });
}
