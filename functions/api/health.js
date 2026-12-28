import { DEFAULT_GEMINI_MODEL } from '../../shared/phase2Core.js';

export async function onRequestGet({ env }) {
  const model = env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const backend = env.GEMINI_BACKEND === 'vertex' ? 'vertex' : 'interactions';
  const contextSource = env.CHLOE_RECORDS_RAW_URL ? 'github_raw' : 'fallback';
  return Response.json({
    ok: true,
    app: 'chloe-mood-lens',
    phase: 2,
    runtime: 'cloudflare-pages-functions',
    backend,
    model,
    geminiConfigured: Boolean(env.GEMINI_API_KEY),
    passcodeRequired: Boolean(env.FAMILY_PASSCODE),
    contextSource,
    timestamp: new Date().toISOString(),
  });
}
