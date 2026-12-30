import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type ProviderId = 'openai' | 'anthropic' | 'gemini' | 'ollama' | 'none';

export const DEFAULT_ELEVENLABS_VOICE_ID = 'EhH5lUuxEtdBUmmUNnQF';

export interface ServerConfig {
  port: number;
  nodeEnv: 'development' | 'production' | 'test';
  isProduction: boolean;
  allowedOrigins: Set<string>;
  sessionSecret: string;
  sessionSecretIsEphemeral: boolean;
  trustProxy: boolean;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  aiProvider: ProviderId;
  aiModel: string;
  aiTimeoutMs: number;
  openaiApiKey: string;
  openaiBaseUrl: string;
  anthropicApiKey: string;
  anthropicBaseUrl: string;
  geminiApiKey: string;
  geminiBaseUrl: string;
  ollamaBaseUrl: string;
  elevenlabsApiKey: string;
  elevenlabsVoiceId: string;
  elevenlabsModelId: string;
  elevenlabsBaseUrl: string;
}

/**
 * Lightweight .env loader (no external dependency) that respects already-set
 * process.env variables so platform-injected secrets always take precedence.
 */
function loadDotEnvIfPresent(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '..', '.env'),
  ];
  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      if (!/^[A-Z_][A-Z0-9_]*$/i.test(key)) continue;
      if (process.env[key] !== undefined) continue;
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
    break;
  }
}

function parseIntInRange(raw: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

function parseProvider(raw: string | undefined): ProviderId {
  const normalized = (raw ?? 'none').trim().toLowerCase();
  if (
    normalized === 'openai' ||
    normalized === 'anthropic' ||
    normalized === 'gemini' ||
    normalized === 'ollama' ||
    normalized === 'none'
  ) {
    return normalized;
  }
  return 'none';
}

function defaultModelFor(provider: ProviderId): string {
  switch (provider) {
    case 'openai':
      return 'gpt-4o-mini';
    case 'anthropic':
      return 'claude-3-5-haiku-latest';
    case 'gemini':
      return 'gemini-3.5-flash-lite';
    case 'ollama':
      return 'qwen3.5:2b';
    default:
      return '';
  }
}

function sanitizeBaseUrl(raw: string | undefined, fallback: string): string {
  const candidate = (raw ?? fallback).trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return fallback;
    }
    return candidate;
  } catch {
    return fallback;
  }
}

function sanitizeVoiceId(raw: string | undefined): string {
  const candidate = (raw ?? '').trim();
  if (/^[a-zA-Z0-9]{10,40}$/.test(candidate)) {
    return candidate;
  }
  return DEFAULT_ELEVENLABS_VOICE_ID;
}

export function loadConfig(): ServerConfig {
  loadDotEnvIfPresent();

  const nodeEnvRaw = (process.env.NODE_ENV ?? 'development').trim().toLowerCase();
  const nodeEnv: ServerConfig['nodeEnv'] =
    nodeEnvRaw === 'production' || nodeEnvRaw === 'test' ? nodeEnvRaw : 'development';
  const isProduction = nodeEnv === 'production';

  const port = parseIntInRange(process.env.PORT, 3001, 1, 65535);

  const defaultOrigins = isProduction
    ? []
    : [
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        `http://localhost:${port}`,
        `http://127.0.0.1:${port}`,
      ];
  const envOrigins = (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const allowedOrigins = new Set(envOrigins.length > 0 ? envOrigins : defaultOrigins);

  const providedSecret = (process.env.ZARA_SESSION_SECRET ?? '').trim();
  const hasStrongSecret =
    providedSecret.length >= 32 && !providedSecret.startsWith('replace-with-');
  const sessionSecret = hasStrongSecret
    ? providedSecret
    : crypto.randomBytes(32).toString('hex');

  const aiProvider = parseProvider(process.env.AI_PROVIDER);
  const aiModel = (process.env.AI_MODEL ?? '').trim() || defaultModelFor(aiProvider);

  return {
    port,
    nodeEnv,
    isProduction,
    allowedOrigins,
    sessionSecret,
    sessionSecretIsEphemeral: !hasStrongSecret,
    trustProxy: (process.env.TRUST_PROXY ?? 'false').trim().toLowerCase() === 'true',
    rateLimitWindowMs: parseIntInRange(process.env.RATE_LIMIT_WINDOW_MS, 60_000, 1_000, 3_600_000),
    rateLimitMaxRequests: parseIntInRange(process.env.RATE_LIMIT_MAX_REQUESTS, 30, 1, 10_000),
    aiProvider,
    aiModel,
    aiTimeoutMs: parseIntInRange(process.env.AI_TIMEOUT_MS, 25_000, 2_000, 120_000),
    openaiApiKey: (process.env.OPENAI_API_KEY ?? '').trim(),
    openaiBaseUrl: sanitizeBaseUrl(process.env.OPENAI_BASE_URL, 'https://api.openai.com/v1'),
    anthropicApiKey: (process.env.ANTHROPIC_API_KEY ?? '').trim(),
    anthropicBaseUrl: sanitizeBaseUrl(process.env.ANTHROPIC_BASE_URL, 'https://api.anthropic.com/v1'),
    geminiApiKey: (process.env.GEMINI_API_KEY ?? '').trim(),
    geminiBaseUrl: sanitizeBaseUrl(
      process.env.GEMINI_BASE_URL,
      'https://generativelanguage.googleapis.com/v1beta',
    ),
    ollamaBaseUrl: sanitizeBaseUrl(process.env.OLLAMA_BASE_URL, 'http://127.0.0.1:11434'),
    elevenlabsApiKey: (process.env.ELEVENLABS_API_KEY ?? '').trim(),
    elevenlabsVoiceId: sanitizeVoiceId(process.env.ELEVENLABS_VOICE_ID),
    elevenlabsModelId: (process.env.ELEVENLABS_MODEL_ID ?? '').trim() || 'eleven_flash_v2_5',
    elevenlabsBaseUrl: sanitizeBaseUrl(process.env.ELEVENLABS_BASE_URL, 'https://api.elevenlabs.io/v1'),
  };
}
