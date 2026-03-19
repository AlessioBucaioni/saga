import { LlmProviderConfiguration } from '../../types/ConfigurationManager/LlmConfiguration';

import { BaseHttpLlmClient } from './BaseHttpLlmClient';

interface CohereResponse {
  text?: string;
  message?: {
    content?: unknown;
  };
  generations?: Array<{
    text?: string;
  }>;
  error?: {
    message?: string;
  };
}

export class CohereClient extends BaseHttpLlmClient {
  constructor(
    private readonly config: LlmProviderConfiguration,
    showUserErrors: boolean = true,
  ) {
    super('Cohere', 'CohereClient', showUserErrors);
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

    const endpoint = resolveCohereEndpoint(this.config.baseUrl);

    const body: Record<string, unknown> = {
      model,
      messages: [{ role: 'user', content: prompt }],
    };

    if (typeof this.config.temperature === 'number') {
      body.temperature = this.config.temperature;
    }

    if (typeof this.config.maxTokens === 'number') {
      body.max_tokens = this.config.maxTokens;
    }

    const payload = (await this.postJson({
      url: endpoint,
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body,
      signal,
    })) as CohereResponse;

    if (payload?.error?.message) {
      throw new Error(payload.error.message);
    }

    const text = extractCohereText(payload);
    if (!text || text.trim().length === 0) {
      throw new Error('Cohere returned empty response.');
    }

    return text;
  }
}

function resolveCohereEndpoint(baseUrl: string | undefined): string {
  const resolvedBase = (baseUrl?.trim() || 'https://api.cohere.com/v2').replace(/\/+$/, '');

  if (resolvedBase.endsWith('/chat')) {
    return resolvedBase;
  }

  if (resolvedBase.endsWith('/v2')) {
    return `${resolvedBase}/chat`;
  }

  return `${resolvedBase}/v2/chat`;
}

function extractCohereText(payload: CohereResponse): string {
  if (typeof payload.text === 'string' && payload.text.trim().length > 0) {
    return payload.text;
  }

  const messageContent = payload.message?.content;
  if (typeof messageContent === 'string') {
    return messageContent;
  }

  if (Array.isArray(messageContent)) {
    return messageContent
      .map((part) => {
        if (typeof part === 'string') {
          return part;
        }
        if (part && typeof part === 'object') {
          const maybeText = (part as { text?: unknown }).text;
          if (typeof maybeText === 'string') {
            return maybeText;
          }
        }
        return '';
      })
      .join('');
  }

  const generationText = payload.generations?.[0]?.text;
  return typeof generationText === 'string' ? generationText : '';
}
