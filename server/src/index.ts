import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { handleAssistantChat } from './assistantService.js';
import { loadConfig } from './config.js';
import { log } from './logger.js';
import { createAssistantProvider } from './providers/factory.js';
import { ProviderError } from './providers/types.js';
import { SlidingWindowRateLimiter } from './rateLimit.js';
import { EventBus } from './runtime/events.js';
import { ToolRegistry } from './runtime/toolRegistry.js';
import { TraceLogger } from './runtime/traces.js';
import { fetchWeather, type WeatherSnapshot } from './services/weather.js';
import { quickWebAnswer, type WebAnswerResult } from './services/webAnswer.js';
import {
  clearSessionCookie,
  hasValidCsrf,
  isOriginAllowed,
  issueSessionCookie,
  readSession,
} from './session.js';
import { synthesizeWithElevenLabs, TtsError, validateTtsRequest } from './ttsService.js';
import { validateChatRequest } from './validation.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const config = loadConfig();
const provider = createAssistantProvider(config);
const rateLimiter = new SlidingWindowRateLimiter(
  config.rateLimitWindowMs,
  config.rateLimitMaxRequests,
);

// Runtime primitives adapted from Harsh-1600/jarvis
const eventBus = new EventBus(200);
const traceLogger = new TraceLogger(500);
const toolRegistry = new ToolRegistry(eventBus, traceLogger);
const startedAt = Date.now();

toolRegistry.register<{ city?: string; lat?: number; lon?: number }, WeatherSnapshot>({
  name: 'weather_lookup',
  description: 'Fetch live current weather for an explicit city or coordinates using Open-Meteo (zero API key).',
  riskLevel: 'LOW',
  requiresConfirmation: false,
  execute: async (args) => {
    const snap = await fetchWeather(args);
    if (!snap) {
      return { ok: false, message: 'Could not find weather data for that location.' };
    }
    return { ok: true, message: snap.summary, target: snap.city, data: snap };
  },
  verify: (outcome) => Boolean(outcome.data && typeof outcome.data.tempC === 'number'),
});

toolRegistry.register<{ query: string }, WebAnswerResult>({
  name: 'quick_web_answer',
  description: 'Look up a concise instant answer via DuckDuckGo Instant Answer JSON API (zero API key).',
  riskLevel: 'LOW',
  requiresConfirmation: false,
  execute: async (args) => {
    const res = await quickWebAnswer(args.query);
    return { ok: res.found, message: res.message, target: res.query, data: res };
  },
  verify: (outcome) => Boolean(outcome.data?.answer),
});

toolRegistry.register<{ provider: string }, null>({
  name: 'assistant_chat',
  description: 'Generate conversational replies via the configured server-side AI provider.',
  riskLevel: 'LOW',
  requiresConfirmation: false,
  execute: async () => ({ ok: true, message: 'Handled via POST /api/chat.' }),
});

toolRegistry.register<{ voiceId: string }, null>({
  name: 'tts_elevenlabs',
  description: 'Synthesize spoken replies server-side via ElevenLabs voice synthesis.',
  riskLevel: 'LOW',
  requiresConfirmation: false,
  execute: async () => ({
    ok: Boolean(config.elevenlabsApiKey),
    message: config.elevenlabsApiKey ? 'ElevenLabs TTS active.' : 'Fallback to browser SpeechSynthesis.',
  }),
});

const app = express();
app.disable('x-powered-by');
if (config.trustProxy) {
  app.set('trust proxy', 1);
}

app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'microphone=(self), geolocation=(self), camera=(), payment=(), usb=()',
  );
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "media-src 'self' blob:",
      "connect-src 'self'",
      "worker-src 'self'",
      "manifest-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
  );
  if (config.isProduction && req.secure) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  const reqId = crypto.randomUUID().slice(0, 8);
  res.locals.reqId = reqId;
  res.setHeader('X-Request-Id', reqId);
  res.setHeader('Cache-Control', 'no-store');

  if (!isOriginAllowed(req, config.allowedOrigins, config.isProduction)) {
    log('warn', 'origin_rejected', { reqId, path: req.path });
    res.status(403).json({ error: 'Origin is not allowed.' });
    return;
  }

  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Zara-CSRF');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.use(express.json({ limit: '64kb' }));

app.use((err: Error, _req: Request, res: Response, next: NextFunction) => {
  if (err && 'status' in err && (err as { status?: number }).status === 400) {
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }
  next(err);
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    uptimeSeconds: Math.round((Date.now() - startedAt) / 100) / 10,
    provider: provider.id,
    providerConfigured: provider.configured,
    model: provider.configured ? provider.model : null,
    ttsProvider: config.elevenlabsApiKey ? 'elevenlabs' : 'browser',
    ttsConfigured: Boolean(config.elevenlabsApiKey),
    elevenlabsVoiceId: config.elevenlabsVoiceId,
    toolCount: toolRegistry.list().length,
    rateLimit: {
      windowMs: config.rateLimitWindowMs,
      maxRequests: config.rateLimitMaxRequests,
    },
    connectedServices: {
      calendar: false,
      email: false,
      smartHome: false,
      companionApp: false,
    },
  });
});

// Read-only tool manifest & redacted trace metrics (adapted from Harsh-1600/jarvis)
app.get('/api/tools', (_req: Request, res: Response) => {
  const tools = toolRegistry.toManifest();
  res.json({ count: tools.length, tools });
});

app.get('/api/traces/metrics', (_req: Request, res: Response) => {
  res.json(traceLogger.getMetrics());
});

// Free live weather via Open-Meteo (explicit city or user-provided coords)
app.get('/api/weather', async (req: Request, res: Response) => {
  const limit = rateLimiter.check(req.ip || 'unknown');
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    res.status(429).json({ error: 'Rate limit exceeded. Please wait a moment.' });
    return;
  }

  const city = typeof req.query.city === 'string' ? req.query.city.trim().slice(0, 80) : undefined;
  const latRaw = typeof req.query.lat === 'string' ? Number.parseFloat(req.query.lat) : undefined;
  const lonRaw = typeof req.query.lon === 'string' ? Number.parseFloat(req.query.lon) : undefined;

  if (!city && (latRaw === undefined || lonRaw === undefined || !Number.isFinite(latRaw) || !Number.isFinite(lonRaw))) {
    res.status(400).json({ error: 'Provide either ?city=<name> or ?lat=<num>&lon=<num>.' });
    return;
  }

  const outcome = await toolRegistry.execute<{ city?: string; lat?: number; lon?: number }, WeatherSnapshot>(
    'weather_lookup',
    { city, lat: latRaw, lon: lonRaw },
  );

  if (!outcome.success || !outcome.data) {
    res.status(404).json({ error: outcome.message });
    return;
  }
  res.json(outcome.data);
});

// Free instant answer lookup via DuckDuckGo Instant Answer JSON API
app.get('/api/quick-answer', async (req: Request, res: Response) => {
  const limit = rateLimiter.check(req.ip || 'unknown');
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    res.status(429).json({ error: 'Rate limit exceeded. Please wait a moment.' });
    return;
  }

  const query = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 200) : '';
  if (!query) {
    res.status(400).json({ error: 'Query parameter "q" is required.' });
    return;
  }

  const outcome = await toolRegistry.execute<{ query: string }, WebAnswerResult>(
    'quick_web_answer',
    { query },
  );

  if (!outcome.data) {
    res.status(502).json({ error: 'Instant search failed.' });
    return;
  }
  res.json(outcome.data);
});

app.get('/api/session', (req: Request, res: Response) => {
  const existing = readSession(req, config.sessionSecret);
  if (existing) {
    res.json({ csrfToken: existing.csrfToken, expiresAt: existing.expiresAt });
    return;
  }
  const issued = issueSessionCookie(res, config.sessionSecret, config.isProduction);
  res.json(issued);
});

app.delete('/api/session', (_req: Request, res: Response) => {
  clearSessionCookie(res, config.isProduction);
  res.json({ cleared: true });
});

app.post('/api/chat', async (req: Request, res: Response) => {
  const reqId = String(res.locals.reqId ?? 'unknown');
  const started = Date.now();

  const session = readSession(req, config.sessionSecret);
  if (!session || !hasValidCsrf(req, session.csrfToken)) {
    log('warn', 'session_csrf_rejected', { reqId });
    res.status(403).json({
      error: 'Your session expired or could not be verified. Please refresh and try again.',
      code: 'INVALID_SESSION',
    });
    return;
  }

  const clientKey = req.ip || 'unknown';
  const limit = rateLimiter.check(clientKey);
  res.setHeader('X-RateLimit-Limit', String(limit.limit));
  res.setHeader('X-RateLimit-Remaining', String(limit.remaining));
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    log('warn', 'rate_limited', { reqId, retryAfter: limit.retryAfterSeconds });
    res.status(429).json({
      error: `Too many requests. Please wait ${limit.retryAfterSeconds} seconds and try again.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds: limit.retryAfterSeconds,
    });
    return;
  }

  const parsed = validateChatRequest(req.body);
  if (!parsed.ok) {
    log('warn', 'validation_failed', { reqId });
    res.status(400).json({ error: parsed.error, code: 'VALIDATION_ERROR' });
    return;
  }

  try {
    const { response, disclaimer } = await handleAssistantChat(parsed.value, provider, config);
    const latencyMs = Date.now() - started;
    traceLogger.record({
      source: 'web',
      category: 'CHAT',
      engine: response.provider,
      toolName: 'assistant_chat',
      success: true,
      latencyMs,
    });
    eventBus.emit('chat.completed', { provider: response.provider, latencyMs });
    log('info', 'chat_completed', {
      reqId,
      provider: response.provider,
      mode: response.mode,
      status: 200,
      latencyMs,
    });
    res.json({
      reply: response.text,
      provider: response.provider,
      model: response.model || null,
      mode: response.mode,
      disclaimer: disclaimer ?? null,
    });
  } catch (err) {
    const latencyMs = Date.now() - started;
    const isProviderErr = err instanceof ProviderError;
    const status = isProviderErr ? err.statusCode : 500;
    const message = isProviderErr
      ? err.publicMessage
      : 'An unexpected server error occurred. Please try again.';
    traceLogger.record({
      source: 'web',
      category: 'CHAT',
      engine: provider.id,
      toolName: 'assistant_chat',
      success: false,
      latencyMs,
      errorCode: err instanceof Error ? err.name : 'Error',
    });
    log('error', 'chat_failed', {
      reqId,
      provider: provider.id,
      status,
      latencyMs,
      errorName: err instanceof Error ? err.name : 'UnknownError',
    });
    res.status(status).json({ error: message, code: 'PROVIDER_ERROR' });
  }
});

app.post('/api/tts', async (req: Request, res: Response) => {
  const reqId = String(res.locals.reqId ?? 'unknown');
  const started = Date.now();

  const session = readSession(req, config.sessionSecret);
  if (!session || !hasValidCsrf(req, session.csrfToken)) {
    log('warn', 'tts_csrf_rejected', { reqId });
    res.status(403).json({
      error: 'Session verification failed. Please refresh and try again.',
      code: 'INVALID_SESSION',
    });
    return;
  }

  const clientKey = req.ip || 'unknown';
  const limit = rateLimiter.check(clientKey);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    res.status(429).json({
      error: `Too many voice requests. Please wait ${limit.retryAfterSeconds} seconds.`,
      code: 'RATE_LIMITED',
    });
    return;
  }

  const parsed = validateTtsRequest(req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error, code: 'VALIDATION_ERROR' });
    return;
  }

  try {
    const audio = await synthesizeWithElevenLabs(parsed.value, config);
    const latencyMs = Date.now() - started;
    traceLogger.record({
      source: 'voice',
      category: 'TTS',
      engine: 'elevenlabs',
      toolName: 'tts_elevenlabs',
      success: true,
      latencyMs,
    });
    log('info', 'tts_completed', {
      reqId,
      provider: 'elevenlabs',
      status: 200,
      bytes: audio.byteLength,
      latencyMs,
    });
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', String(audio.byteLength));
    res.send(audio);
  } catch (err) {
    const latencyMs = Date.now() - started;
    const isTtsErr = err instanceof TtsError;
    const status = isTtsErr ? err.statusCode : 500;
    const message = isTtsErr ? err.publicMessage : 'Voice synthesis failed right now.';
    traceLogger.record({
      source: 'voice',
      category: 'TTS',
      engine: 'elevenlabs',
      toolName: 'tts_elevenlabs',
      success: false,
      latencyMs,
      errorCode: String(status),
    });
    log('warn', 'tts_failed', { reqId, provider: 'elevenlabs', status, latencyMs });
    res.status(status).json({ error: message, code: 'TTS_ERROR' });
  }
});

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

const staticDir = path.resolve(__dirname, '..', '..', 'dist');
if (fs.existsSync(staticDir)) {
  app.use(
    express.static(staticDir, {
      setHeaders(res, filePath) {
        if (filePath.endsWith('sw.js') || filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }),
  );
  app.get('/{*splat}', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(staticDir, 'index.html'));
  });
}

if (config.sessionSecretIsEphemeral) {
  log('warn', 'ephemeral_session_secret', {
    hint: 'Set ZARA_SESSION_SECRET (32+ chars) in production so sessions survive restarts.',
  });
}

app.listen(config.port, () => {
  log('info', 'server_started', {
    port: config.port,
    nodeEnv: config.nodeEnv,
    provider: provider.id,
    providerConfigured: provider.configured,
    ttsConfigured: Boolean(config.elevenlabsApiKey),
    toolCount: toolRegistry.list().length,
    staticServed: fs.existsSync(staticDir),
  });
});
