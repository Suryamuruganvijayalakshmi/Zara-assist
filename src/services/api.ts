import type { ChatMessage, HealthInfo, TraceMetrics, WeatherData } from '../types/assistant';

let cachedCsrfToken: string | null = null;

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthInfo> {
  const res = await fetch('/api/health', {
    method: 'GET',
    credentials: 'same-origin',
    signal,
  });
  if (!res.ok) {
    throw new ApiError('Could not reach Zara’s backend health endpoint.', res.status);
  }
  return (await res.json()) as HealthInfo;
}

export async function ensureSession(forceRefresh = false): Promise<string> {
  if (cachedCsrfToken && !forceRefresh) return cachedCsrfToken;
  const res = await fetch('/api/session', {
    method: 'GET',
    credentials: 'same-origin',
  });
  if (!res.ok) {
    throw new ApiError('Could not establish a secure session with the server.', res.status);
  }
  const data = (await res.json()) as { csrfToken: string };
  cachedCsrfToken = data.csrfToken;
  return cachedCsrfToken;
}

export interface ChatApiResponse {
  reply: string;
  provider: string;
  model: string | null;
  mode: 'provider' | 'local-tools-only';
  disclaimer: string | null;
}

export async function sendChatMessage(params: {
  message: string;
  history: ChatMessage[];
  language: string;
  signal?: AbortSignal;
}): Promise<ChatApiResponse> {
  let csrfToken = await ensureSession();

  const payload = {
    message: params.message,
    history: params.history
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.text })),
    language: params.language,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };

  const makeRequest = async (token: string) =>
    fetch('/api/chat', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Zara-CSRF': token,
      },
      body: JSON.stringify(payload),
      signal: params.signal,
    });

  let res = await makeRequest(csrfToken);

  // Retry once automatically if the signed session rotated/expired.
  if (res.status === 403) {
    csrfToken = await ensureSession(true);
    res = await makeRequest(csrfToken);
  }

  if (!res.ok) {
    let message = 'Something went wrong talking to Zara’s server.';
    let code: string | undefined;
    try {
      const errBody = (await res.json()) as { error?: string; code?: string };
      if (errBody.error) message = errBody.error;
      code = errBody.code;
    } catch {
      // keep default message
    }
    throw new ApiError(message, res.status, code);
  }

  return (await res.json()) as ChatApiResponse;
}

export async function resetServerSession(): Promise<void> {
  cachedCsrfToken = null;
  await fetch('/api/session', {
    method: 'DELETE',
    credentials: 'same-origin',
  }).catch(() => undefined);
}

/**
 * Request ElevenLabs audio from Zara's server-side /api/tts endpoint.
 * Keeps ELEVENLABS_API_KEY strictly on the server.
 */
export async function synthesizeServerSpeech(params: {
  text: string;
  speed: number;
  signal?: AbortSignal;
}): Promise<Blob> {
  let csrfToken = await ensureSession();
  const makeRequest = (token: string) =>
    fetch('/api/tts', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Zara-CSRF': token,
      },
      body: JSON.stringify({
        text: params.text,
        speed: Math.min(1.2, Math.max(0.7, params.speed)),
      }),
      signal: params.signal,
    });

  let res = await makeRequest(csrfToken);
  if (res.status === 403) {
    csrfToken = await ensureSession(true);
    res = await makeRequest(csrfToken);
  }
  if (!res.ok) {
    throw new ApiError('ElevenLabs TTS unavailable right now.', res.status);
  }
  return await res.blob();
}

export async function fetchWeatherApi(params: {
  city?: string;
  lat?: number;
  lon?: number;
}): Promise<WeatherData> {
  const qs = new URLSearchParams();
  if (params.city) qs.set('city', params.city);
  if (params.lat !== undefined && params.lon !== undefined) {
    qs.set('lat', String(params.lat));
    qs.set('lon', String(params.lon));
  }
  const res = await fetch(`/api/weather?${qs.toString()}`, { credentials: 'same-origin' });
  if (!res.ok) {
    let message = 'Could not fetch live weather right now.';
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // ignore
    }
    throw new ApiError(message, res.status);
  }
  return (await res.json()) as WeatherData;
}

export interface QuickAnswerResponse {
  found: boolean;
  query: string;
  answer: string;
  sourceTitle: string;
  sourceUrl: string;
  message: string;
}

export async function fetchQuickAnswerApi(query: string): Promise<QuickAnswerResponse> {
  const res = await fetch(`/api/quick-answer?q=${encodeURIComponent(query)}`, {
    credentials: 'same-origin',
  });
  if (!res.ok) {
    throw new ApiError('Quick search is unavailable right now.', res.status);
  }
  return (await res.json()) as QuickAnswerResponse;
}

export async function fetchTraceMetrics(): Promise<TraceMetrics> {
  const res = await fetch('/api/traces/metrics', { credentials: 'same-origin' });
  if (!res.ok) {
    throw new ApiError('Could not load trace metrics.', res.status);
  }
  return (await res.json()) as TraceMetrics;
}
