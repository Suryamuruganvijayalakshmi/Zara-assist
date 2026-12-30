import type { ServerConfig } from '../config.js';
import { AnthropicProvider } from './anthropic.js';
import { GeminiProvider } from './gemini.js';
import { OllamaProvider } from './ollama.js';
import { OpenAIProvider } from './openai.js';
import type { AssistantProvider } from './types.js';
import { UnconfiguredProvider } from './unconfigured.js';

export function createAssistantProvider(config: ServerConfig): AssistantProvider {
  switch (config.aiProvider) {
    case 'openai':
      return new OpenAIProvider({
        apiKey: config.openaiApiKey,
        baseUrl: config.openaiBaseUrl,
        model: config.aiModel,
      });
    case 'anthropic':
      return new AnthropicProvider({
        apiKey: config.anthropicApiKey,
        baseUrl: config.anthropicBaseUrl,
        model: config.aiModel,
      });
    case 'gemini':
      return new GeminiProvider({
        apiKey: config.geminiApiKey,
        baseUrl: config.geminiBaseUrl,
        model: config.aiModel,
      });
    case 'ollama':
      return new OllamaProvider({
        baseUrl: config.ollamaBaseUrl,
        model: config.aiModel,
      });
    default:
      return new UnconfiguredProvider();
  }
}
