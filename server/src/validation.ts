export interface ChatHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatRequestInput {
  message: string;
  history: ChatHistoryItem[];
  language: string;
  timezone?: string;
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

const MAX_MESSAGE_LENGTH = 4_000;
const MAX_HISTORY_ITEMS = 12;
const MAX_HISTORY_ITEM_LENGTH = 2_000;
const LANGUAGE_PATTERN = /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8}){0,2}$/;
const TIMEZONE_PATTERN = /^[A-Za-z0-9_+\-/]{1,64}$/;

function stripControlChars(input: string): string {
  // Keep \n and \t, remove other non-printable control characters.
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

export function validateChatRequest(body: unknown): ValidationResult<ChatRequestInput> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const record = body as Record<string, unknown>;
  if (typeof record.message !== 'string') {
    return { ok: false, error: 'Field "message" must be a non-empty string.' };
  }

  const message = stripControlChars(record.message).trim();
  if (!message) {
    return { ok: false, error: 'Message cannot be empty.' };
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    return {
      ok: false,
      error: `Message exceeds the maximum length of ${MAX_MESSAGE_LENGTH} characters.`,
    };
  }

  const history: ChatHistoryItem[] = [];
  if (record.history !== undefined) {
    if (!Array.isArray(record.history)) {
      return { ok: false, error: 'Field "history" must be an array.' };
    }
    const sliced = record.history.slice(-MAX_HISTORY_ITEMS);
    for (const item of sliced) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const entry = item as Record<string, unknown>;
      if (entry.role !== 'user' && entry.role !== 'assistant') continue;
      if (typeof entry.content !== 'string') continue;
      const content = stripControlChars(entry.content).trim().slice(0, MAX_HISTORY_ITEM_LENGTH);
      if (!content) continue;
      history.push({ role: entry.role, content });
    }
  }

  let language = 'en-US';
  if (typeof record.language === 'string' && LANGUAGE_PATTERN.test(record.language.trim())) {
    language = record.language.trim();
  }

  let timezone: string | undefined;
  if (typeof record.timezone === 'string' && TIMEZONE_PATTERN.test(record.timezone.trim())) {
    timezone = record.timezone.trim();
  }

  return {
    ok: true,
    value: {
      message,
      history,
      language,
      timezone,
    },
  };
}

/**
 * Only allow http/https URLs; blocks javascript:, data:, file:, etc.
 */
export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
