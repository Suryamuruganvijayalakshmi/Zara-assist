import type { AssistantProvider, ProviderRequest, ProviderResponse } from './types.js';

/**
 * Honest fallback when no AI provider key/server is configured.
 * Never fabricates AI intelligence or claims external actions succeeded.
 */
export class UnconfiguredProvider implements AssistantProvider {
  readonly id = 'none' as const;
  readonly model = '';
  readonly configured = false;

  async generate(_request: ProviderRequest): Promise<ProviderResponse> {
    return {
      text:
        "I don't have an AI provider connected on the server yet, so I can't generate full conversational answers right now. " +
        'You can still use my built-in local commands immediately: ask for the current date or time, create a note or reminder, ' +
        'control Zara’s media player, check your location (with permission), or ask to search the web / open a URL.\n\n' +
        'To enable AI responses, configure AI_PROVIDER and the matching API key (or OLLAMA_BASE_URL) in the server environment variables and restart the server.',
      provider: 'none',
      model: '',
      mode: 'local-tools-only',
    };
  }
}
