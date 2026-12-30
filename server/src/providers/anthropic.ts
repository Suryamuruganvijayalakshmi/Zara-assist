import {
  ProviderError,
  type AssistantProvider,
  type ProviderRequest,
  type ProviderResponse,
} from './types.js';

interface AnthropicOptions {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export class AnthropicProvider implements AssistantProvider {
  readonly id = 'anthropic' as const;
  readonly model: string;
  readonly configured: boolean;
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(options: AnthropicOptions) {
    this.apiKey = options.apiKey;
    this.baseUrl = options.baseUrl;
    this.model = options.model;
    this.configured = Boolean(options.apiKey);
  }

  async generate(request: ProviderRequest): Promise<ProviderResponse> {
    if (!this.configured) {
      throw new ProviderError(
        'Anthropic API key missing',
        503,
        'Anthropic is selected, but ANTHROPIC_API_KEY is not configured on the server.',
      );
    }

    const messages = [
      ...request.history.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: request.message },
    ];

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), request.timeoutMs);

    try {
      const res = await fetch(`${this.baseUrl}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: this.model,
          system: request.systemPrompt,
          messages,
          max_tokens: 600,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new ProviderError(
          `Anthropic upstream HTTP ${res.status}`,
          res.status === 429 ? 429 : 502,
          res.status === 429
            ? 'The AI provider is rate-limiting requests right now. Please wait a moment and try again.'
            : 'The configured AI provider returned an error. Check server configuration and try again.',
        );
      }

      const data = (await res.json()) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      const text = data.content
        ?.filter((c) => c.type === 'text' && typeof c.text === 'string')
        .map((c) => c.text)
        .join('\n')
        .trim();
      if (!text) {
        throw new ProviderError('Anthropic returned empty content', 502);
      }
      return { text, provider: this.id, model: this.model, mode: 'provider' };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ProviderError('Anthropic request timed out', 504, 'The AI request timed out. Please try again.');
      }
      throw new ProviderError('Anthropic network failure', 502);
    } finally {
      clearTimeout(timer);
    }
  }
}
