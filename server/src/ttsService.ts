import type { ServerConfig } from './config.js';
import type { ValidationResult } from './validation.js';

export interface TtsRequestInput {
  text: string;
  speed: number;
}

const MAX_TTS_LENGTH = 1_500;

function cleanSpeechText(input: string): string {
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/```[\s\S]*?```/g, 'code block omitted.')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function validateTtsRequest(body: unknown): ValidationResult<TtsRequestInput> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = body as Record<string, unknown>;
  if (typeof record.text !== 'string') {
    return { ok: false, error: 'Field "text" must be a non-empty string.' };
  }
  const text = cleanSpeechText(record.text);
  if (!text) {
    return { ok: false, error: 'Text cannot be empty.' };
  }
  if (text.length > MAX_TTS_LENGTH) {
    return { ok: false, error: `Text exceeds maximum TTS length of ${MAX_TTS_LENGTH} characters.` };
  }

  let speed = 1.0;
  if (typeof record.speed === 'number' && Number.isFinite(record.speed)) {
    // ElevenLabs accepts speed between 0.7 and 1.2.
    speed = Math.min(1.2, Math.max(0.7, record.speed));
  }

  return { ok: true, value: { text, speed } };
}

export class TtsError extends Error {
  readonly statusCode: number;
  readonly publicMessage: string;

  constructor(message: string, statusCode = 502, publicMessage?: string) {
    super(message);
    this.name = 'TtsError';
    this.statusCode = statusCode;
    this.publicMessage =
      publicMessage ?? 'ElevenLabs voice synthesis failed. Falling back to browser speech.';
  }
}

export async function synthesizeWithElevenLabs(
  input: TtsRequestInput,
  config: ServerConfig,
): Promise<Buffer> {
  if (!config.elevenlabsApiKey) {
    throw new TtsError(
      'ElevenLabs API key missing',
      503,
      'ElevenLabs voice is not yet activated on the server. Add ELEVENLABS_API_KEY to .env to enable it.',
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(config.aiTimeoutMs, 20_000));

  try {
    const url = `${config.elevenlabsBaseUrl}/text-to-speech/${encodeURIComponent(config.elevenlabsVoiceId)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
        'xi-api-key': config.elevenlabsApiKey,
      },
      body: JSON.stringify({
        text: input.text,
        model_id: config.elevenlabsModelId,
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
          style: 0.15,
          speed: input.speed,
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new TtsError(
        `ElevenLabs upstream HTTP ${res.status}`,
        res.status === 429 ? 429 : 502,
        res.status === 401
          ? 'ElevenLabs rejected the server API key. Check ELEVENLABS_API_KEY.'
          : res.status === 429
            ? 'ElevenLabs rate limit reached. Falling back to browser speech.'
            : 'ElevenLabs could not synthesize this reply right now.',
      );
    }

    const arrayBuffer = await res.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      throw new TtsError('ElevenLabs returned empty audio', 502);
    }
    return Buffer.from(arrayBuffer);
  } catch (err) {
    if (err instanceof TtsError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new TtsError('ElevenLabs request timed out', 504, 'Voice synthesis timed out.');
    }
    throw new TtsError('ElevenLabs network error', 502);
  } finally {
    clearTimeout(timer);
  }
}
