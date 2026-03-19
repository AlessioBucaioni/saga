import { LlmProviderConfiguration } from '../../types/ConfigurationManager/LlmConfiguration';

import { BaseHttpLlmClient } from './BaseHttpLlmClient';

interface AnthropicResponse {
  content?: Array<{ type?: string; text?: string }>;
  error?: {
    message?: string;
  };
}

export class AnthropicClient extends BaseHttpLlmClient {
  constructor(
    private readonly config: LlmProviderConfiguration,
    showUserErrors: boolean = true,
  ) {
    super('Anthropic', 'AnthropicClient', showUserErrors);
  }

  protected async performRequest(prompt: string, signal: AbortSignal): Promise<string> {
    const apiKey = this.config.apiKey.trim();
    if (!apiKey) {
      throw new Error('API key is empty.');
    }

    const model = this.config.model.trim();
    if (!model) {
      throw new Error('Model is required.');
    }

    const endpoint = resolveAnthropicEndpoint(this.config.baseUrl);
    const apiVersion = this.config.apiVersion?.trim() || '2023-06-01';

    const body: Record<string, unknown> = {
      model,
      max_tokens: this.config.maxTokens ?? 4096,
      messages: [{ role: 'user', content: prompt }],
    };

    if (typeof this.config.temperature === 'number') {
      body.temperature = this.config.temperature;
    }

    const payload = (await this.postJson({
      url: endpoint,
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': apiVersion,
      },
      body,
      signal,
    })) as AnthropicResponse;

    if (payload?.error?.message) {
      throw new Error(payload.error.message);
    }

    const text =
      payload?.content
        ?.filter((part) => part?.type === 'text' && typeof part.text === 'string')
        .map((part) => part.text)
        .join('') ?? '';

    if (!text || text.trim().length === 0) {
      throw new Error('Anthropic returned empty response.');
    }

    return text;
  }
}

function resolveAnthropicEndpoint(baseUrl: string | undefined): string {
  const resolvedBase = (baseUrl?.trim() || 'https://api.anthropic.com/v1').replace(/\/+$/, '');

  if (resolvedBase.endsWith('/messages')) {
    return resolvedBase;
  }

  if (resolvedBase.endsWith('/v1')) {
    return `${resolvedBase}/messages`;
  }

  return `${resolvedBase}/v1/messages`;
}
