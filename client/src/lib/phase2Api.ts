import type {
  AiAnalyzeResponse,
  ChloeContextSummary,
  ContextPillId,
  Phase2HealthResponse,
  RedFlagId,
} from '../types/hud';

const PASSCODE_STORAGE_KEY = 'chloe_lens_family_passcode';

export function getStoredPasscode(): string {
  try {
    return window.localStorage.getItem(PASSCODE_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredPasscode(code: string): void {
  try {
    const clean = code.trim();
    if (clean) {
      window.localStorage.setItem(PASSCODE_STORAGE_KEY, clean);
    } else {
      window.localStorage.removeItem(PASSCODE_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function buildHeaders(passcode: string): HeadersInit {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (passcode.trim()) {
    headers['X-Family-Passcode'] = passcode.trim();
  }
  return headers;
}

export async function fetchPhase2Health(): Promise<Phase2HealthResponse | null> {
  try {
    const resp = await fetch('./api/health', { cache: 'no-store' });
    if (!resp.ok) return null;
    const ct = resp.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return null;
    return (await resp.json()) as Phase2HealthResponse;
  } catch {
    return null;
  }
}

export async function fetchChloeContext(passcode: string): Promise<ChloeContextSummary> {
  const resp = await fetch('./api/chloe-context', {
    method: 'GET',
    headers: buildHeaders(passcode),
    cache: 'no-store',
  });
  const ct = resp.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    throw new ApiError('此網址暫未啟用後端 API（如喺 GitHub Pages 靜態備援站，請改用 chloe-lens.pages.dev）。', resp.status, 'NO_API');
  }
  const data = await resp.json();
  if (!resp.ok || !data.ok) {
    throw new ApiError(data.error || '未能讀取成長檔案', resp.status, data.code);
  }
  return data.context as ChloeContextSummary;
}

export async function requestAiAnalysis(
  payload: {
    mode: 'camera' | 'video';
    frames: Array<{ mimeType: string; data: string }>;
    audio: { mimeType: string; data: string } | null;
    contextPills: ContextPillId[];
    redFlags: RedFlagId[];
    moodTimelineSummary: string;
    userNote: string;
  },
  passcode: string
): Promise<AiAnalyzeResponse> {
  const resp = await fetch('./api/analyze', {
    method: 'POST',
    headers: buildHeaders(passcode),
    body: JSON.stringify(payload),
  });
  const ct = resp.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    throw new ApiError('後端 API 暫時無法連線，請確認使用 chloe-lens.pages.dev 或已啟動本機 Express 伺服器。', resp.status, 'NO_API');
  }
  const data = await resp.json();
  if (!resp.ok || !data.ok) {
    throw new ApiError(data.error || 'AI 深度分析失敗', resp.status, data.code);
  }
  return data as AiAnalyzeResponse;
}
