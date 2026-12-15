const PRODUCTION_BACKEND_URL = 'https://stephen-by-google.onrender.com';

function resolveApiBaseUrl(): string {
  const envUrl = ((import.meta as any).env?.VITE_API_URL || '').trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, '');
  }
  if (
    typeof window !== 'undefined' &&
    window.location?.hostname &&
    !['localhost', '127.0.0.1'].includes(window.location.hostname)
  ) {
    return PRODUCTION_BACKEND_URL;
  }
  return 'http://localhost:8000';
}

export const API_BASE_URL = resolveApiBaseUrl();

export const WS_BASE_URL = API_BASE_URL.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://');

export interface ParsedApiError {
  status: number;
  code: string;
  message: string;
  isQuotaOrSuspension: boolean;
}

export async function parseApiError(res: Response, fallbackMsg = 'Request failed'): Promise<ParsedApiError> {
  let code = '';
  let message = `${fallbackMsg} (${res.status})`;
  try {
    const body = await res.json();
    const detail = body?.detail;
    if (detail && typeof detail === 'object') {
      code = String(detail.code || body.code || '');
      message = String(detail.detail || detail.message || message);
    } else if (typeof detail === 'string' && detail.trim()) {
      code = String(body?.code || '');
      message = detail;
    } else if (typeof body?.message === 'string' && body.message.trim()) {
      code = String(body?.code || '');
      message = body.message;
    }
  } catch {
    // ignore JSON parse issues
  }

  if (code === 'ORG_SUSPENDED') {
    message = message || 'This coaching workspace is currently suspended. Contact your coaching admin or Super Admin.';
  } else if (code === 'AI_CREDITS_EXHAUSTED') {
    message = message || 'Monthly AI credit limit reached for your coaching workspace. Contact your admin.';
  } else if (code === 'RATE_LIMIT_EXCEEDED') {
    message = message || 'Too many requests. Please wait a moment and try again.';
  } else if (code === 'AI_SERVICE_UNAVAILABLE' || res.status === 503) {
    message = message || 'AI grading service is temporarily unavailable. Please retry.';
  }

  return {
    status: res.status,
    code,
    message,
    isQuotaOrSuspension: code === 'ORG_SUSPENDED' || code === 'AI_CREDITS_EXHAUSTED',
  };
}
