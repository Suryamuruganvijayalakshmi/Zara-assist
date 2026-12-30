import {
  ProviderError,
  type AssistantProvider,
  type ProviderRequest,
  type ProviderResponse,
} from './types.js';

interface OpenAIOptions {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export class OpenAIProvider implements AssistantProvider {
  readonly id = 'openai' as const;
  readonly model: string;
  readonly configured: boolean;
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(options: OpenAIOptions) {
    this.apiKey = options.apiKey;
    this.baseUrl = options.baseUrl;
    this.model = options.model;
    this.configured = Boolean(options.apiKey);
  }

  async generate(request: ProviderRequest): Promise<ProviderResponse> {
    if (!this.configured) {
      throw new ProviderError(
        'OpenAI API key missing',
        503,
        'OpenAI is selected, but OPENAI_API_KEY is not configured on the server.',
      );
    }

    const messages = [
      { role: 'system', content: request.systemPrompt },
      ...request.history.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: request.message },
    ];

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), request.timeoutMs);

    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          messages,
          temperature: 0.6,
          max_tokens: 600,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new ProviderError(
          `OpenAI upstream HTTP ${res.status}`,
          res.status === 429 ? 429 : 502,
          res.status === 429
            ? 'The AI provider is rate-limiting requests right now. Please wait a moment and try again.'
            : 'The configured AI provider returned an error. Check server configuration and try again.',
        );
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content?.trim();
      if (!text) {
        throw new ProviderError('OpenAI returned empty content', 502);
      }
      return { text, provider: this.id, model: this.model, mode: 'provider' };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ProviderError('OpenAI request timed out', 504, 'The AI request timed out. Please try again.');
      }
      throw new ProviderError('OpenAI network failure', 502);
    } finally {
      clearTimeout(timer);
    }
  }
}
