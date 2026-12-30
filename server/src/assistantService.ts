import type { ServerConfig } from './config.js';
import type { AssistantProvider, ProviderResponse } from './providers/types.js';
import type { ChatRequestInput } from './validation.js';

export interface SuggestedAction {
  type: 'open_url' | 'web_search' | 'create_reminder' | 'create_note' | 'read_time';
  label: string;
  requiresConfirmation: boolean;
  payload: Record<string, string>;
}

export function buildSystemPrompt(language: string, timezone?: string): string {
  const tzLine = timezone ? `The user's timezone is ${timezone}.` : '';
  return [
    'You are Zara, a friendly, capable, privacy-first personal AI voice assistant running in a web app (PWA).',
    `Respond naturally and concisely in language code "${language}" (suitable for being read aloud).`,
    tzLine,
    'Core honesty and safety rules:',
    '- Ask a short clarifying question whenever a request is ambiguous.',
    '- Clearly distinguish suggestions from actions that have actually been performed.',
    '- NEVER claim you deleted data, sent a message, made a purchase, changed system settings, launched another app, read local files, or called an external service — a normal web app cannot perform those actions unless explicitly confirmed through a connected API.',
    '- If asked to control OS settings, launch arbitrary apps, read device files, send texts, or control other apps, explain honestly that the browser cannot do this and mention the optional companion app integration.',
    '- Keep replies concise (typically 1–4 short sentences unless the user asks for detail) and avoid heavy markdown clutter so speech synthesis sounds natural.',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function handleAssistantChat(
  input: ChatRequestInput,
  provider: AssistantProvider,
  config: ServerConfig,
): Promise<{ response: ProviderResponse; disclaimer?: string }> {
  const systemPrompt = buildSystemPrompt(input.language, input.timezone);
  const response = await provider.generate({
    systemPrompt,
    history: input.history,
    message: input.message,
    timeoutMs: config.aiTimeoutMs,
  });

  const disclaimer =
    response.mode === 'local-tools-only'
      ? 'No AI provider is configured on the server yet. Built-in local commands still work.'
      : undefined;

  return { response, disclaimer };
}
