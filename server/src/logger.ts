/**
 * Privacy-safe structured logger.
 * Never logs prompt content, assistant replies, API keys, cookies, or location data.
 */
export type LogLevel = 'info' | 'warn' | 'error';

type SafeMeta = Record<string, string | number | boolean | undefined>;

const REDACT_KEY_PATTERN = /(key|token|secret|authorization|cookie|password|prompt|message|reply|content|location|\blat\b|\blon\b|coord)/i;

function sanitizeMeta(meta?: SafeMeta): SafeMeta | undefined {
  if (!meta) return undefined;
  const cleaned: SafeMeta = {};
  for (const [k, v] of Object.entries(meta)) {
    if (REDACT_KEY_PATTERN.test(k)) {
      cleaned[k] = '[redacted]';
    } else if (v !== undefined) {
      cleaned[k] = v;
    }
  }
  return cleaned;
}

export function log(level: LogLevel, event: string, meta?: SafeMeta): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(sanitizeMeta(meta) ?? {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}
