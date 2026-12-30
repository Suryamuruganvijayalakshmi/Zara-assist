import {
  ProviderError,
  type AssistantProvider,
  type ProviderRequest,
  type ProviderResponse,
} from './types.js';

interface GeminiOptions {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export class GeminiProvider implements AssistantProvider {
  readonly id = 'gemini' as const;
  readonly model: string;
  readonly configured: boolean;
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(options: GeminiOptions) {
    this.apiKey = options.apiKey;
    this.baseUrl = options.baseUrl;
    this.model = options.model;
    this.configured = Boolean(options.apiKey);
  }

  async generate(request: ProviderRequest): Promise<ProviderResponse> {
    if (!this.configured) {
      throw new ProviderError(
        'Gemini API key missing',
        503,
        'Google Gemini is selected, but GEMINI_API_KEY is not configured on the server.',
      );
    }

    const contents = [
      ...request.history.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      { role: 'user', parts: [{ text: request.message }] },
    ];

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), request.timeoutMs);

    try {
      const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: request.systemPrompt }] },
          contents,
          generationConfig: {
            temperature: 0.6,
            maxOutputTokens: 600,
          },
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new ProviderError(
          `Gemini upstream HTTP ${res.status}`,
          res.status === 429 ? 429 : 502,
          res.status === 429
            ? 'The AI provider is rate-limiting requests right now. Please wait a moment and try again.'
            : 'The configured AI provider returned an error. Check server configuration and try again.',
        );
      }

      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim();
      if (!text) {
        throw new ProviderError('Gemini returned empty content', 502);
      }
      return { text, provider: this.id, model: this.model, mode: 'provider' };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ProviderError('Gemini request timed out', 504, 'The AI request timed out. Please try again.');
      }
      throw new ProviderError('Gemini network failure', 502);
    } finally {
      clearTimeout(timer);
    }
  }
}
