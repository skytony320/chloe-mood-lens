import {
  DEFAULT_CF_AI_MODEL,
  DEFAULT_GEMINI_MODEL,
} from '../../shared/phase2Core.js';

export async function onRequestGet({ env }) {
  const backend =
    env.GEMINI_BACKEND === 'cloudflare_ai'
      ? 'cloudflare_ai'
      : env.GEMINI_BACKEND === 'vertex'
        ? 'vertex'
        : 'interactions';

  const model =
    backend === 'cloudflare_ai'
      ? env.CF_AI_MODEL || DEFAULT_CF_AI_MODEL
      : env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;

  const geminiConfigured =
    backend === 'cloudflare_ai'
      ? Boolean(env.AI)
      : Boolean(env.GEMINI_API_KEY);

  const contextSource = env.CHLOE_RECORDS_RAW_URL ? 'github_raw' : 'fallback';
  return Response.json({
    ok: true,
    app: 'chloe-mood-lens',
    phase: 2,
    runtime: 'cloudflare-pages-functions',
    backend,
    model,
    geminiConfigured,
    passcodeRequired: Boolean(env.FAMILY_PASSCODE),
    contextSource,
    timestamp: new Date().toISOString(),
  });
}
