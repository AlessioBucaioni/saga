import { LlmProviderConfiguration } from '../../types/ConfigurationManager/LlmConfiguration';

import { BaseHttpLlmClient } from './BaseHttpLlmClient';

interface OpenAICompatibleClientOptions {
  providerDisplayName: string;
  config: LlmProviderConfiguration;
  fallbackBaseUrl?: string;
  showUserErrors?: boolean;
}

export class OpenAICompatibleClient extends BaseHttpLlmClient {
  private readonly config: LlmProviderConfiguration;
  private readonly fallbackBaseUrl?: string;

  constructor(options: OpenAICompatibleClientOptions) {
    super(
      options.providerDisplayName,
      `${options.providerDisplayName}Client`,
      options.showUserErrors ?? true,
    );
    this.config = options.config;
    this.fallbackBaseUrl = options.fallbackBaseUrl;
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

    const endpoint = resolveOpenAiEndpoint(this.config.baseUrl, this.fallbackBaseUrl);

    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
    };

    if (this.config.organization?.trim()) {
      headers['OpenAI-Organization'] = this.config.organization.trim();
    }

    if (this.config.project?.trim()) {
      headers['OpenAI-Project'] = this.config.project.trim();
    }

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

    const payload = await this.postJson({
      url: endpoint,
      headers,
      body,
      signal,
    });

    const text = this.extractTextFromOpenAiLikeResponse(payload);
    if (!text || text.trim().length === 0) {
      throw new Error('Provider returned empty response.');
    }
    return text;
  }
}

function resolveOpenAiEndpoint(baseUrl: string | undefined, fallbackBaseUrl?: string): string {
  const resolvedBase = (baseUrl?.trim() || fallbackBaseUrl || '').trim();
  if (!resolvedBase) {
    throw new Error('Base URL is required.');
  }

  const noTrailingSlash = resolvedBase.replace(/\/+$/, '');
  if (noTrailingSlash.endsWith('/chat/completions')) {
    return noTrailingSlash;
  }

  if (noTrailingSlash.endsWith('/v1')) {
    return `${noTrailingSlash}/chat/completions`;
  }

  return `${noTrailingSlash}/v1/chat/completions`;
}
