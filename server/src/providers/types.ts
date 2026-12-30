import type { ChatHistoryItem } from '../validation.js';
import type { ProviderId } from '../config.js';

export interface ProviderRequest {
  systemPrompt: string;
  history: ChatHistoryItem[];
  message: string;
  timeoutMs: number;
}

export interface ProviderResponse {
  text: string;
  provider: ProviderId;
  model: string;
  mode: 'provider' | 'local-tools-only';
}

export interface AssistantProvider {
  readonly id: ProviderId;
  readonly model: string;
  readonly configured: boolean;
  generate(request: ProviderRequest): Promise<ProviderResponse>;
}

export class ProviderError extends Error {
  readonly statusCode: number;
  readonly publicMessage: string;

  constructor(message: string, statusCode = 502, publicMessage?: string) {
    super(message);
    this.name = 'ProviderError';
    this.statusCode = statusCode;
    this.publicMessage =
      publicMessage ?? 'The AI service could not complete your request right now. Please try again.';
  }
}
