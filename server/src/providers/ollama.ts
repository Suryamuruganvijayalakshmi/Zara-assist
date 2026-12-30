import {
  ProviderError,
  type AssistantProvider,
  type ProviderRequest,
  type ProviderResponse,
} from './types.js';

interface OllamaOptions {
  baseUrl: string;
  model: string;
}

export class OllamaProvider implements AssistantProvider {
  readonly id = 'ollama' as const;
  readonly model: string;
  readonly configured = true;
  private readonly baseUrl: string;

  constructor(options: OllamaOptions) {
    this.baseUrl = options.baseUrl;
    this.model = options.model;
  }

  async generate(request: ProviderRequest): Promise<ProviderResponse> {
    const messages = [
      { role: 'system', content: request.systemPrompt },
      ...request.history.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: request.message },
    ];

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), request.timeoutMs);

    try {
      const res = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          messages,
          stream: false,
          options: { temperature: 0.6 },
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new ProviderError(
          `Ollama upstream HTTP ${res.status}`,
          502,
          'Could not get a response from the configured Ollama server. Confirm Ollama is running and the model is pulled.',
        );
      }

      const data = (await res.json()) as { message?: { content?: string } };
      const text = data.message?.content?.trim();
      if (!text) {
        throw new ProviderError('Ollama returned empty content', 502);
      }
      return { text, provider: this.id, model: this.model, mode: 'provider' };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ProviderError('Ollama request timed out', 504, 'The local model timed out. Please try again.');
      }
      throw new ProviderError(
        'Ollama connection failed',
        503,
        'Unable to reach the local Ollama server configured in OLLAMA_BASE_URL.',
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
