import { LlmProviderConfiguration } from '../../types/ConfigurationManager/LlmConfiguration';

import { BaseHttpLlmClient } from './BaseHttpLlmClient';

export class AzureOpenAIClient extends BaseHttpLlmClient {
  constructor(
    private readonly config: LlmProviderConfiguration,
    showUserErrors: boolean = true,
  ) {
    super('Azure OpenAI', 'AzureOpenAIClient', showUserErrors);
  }

  protected async performRequest(prompt: string, signal: AbortSignal): Promise<string> {
    const apiKey = this.config.apiKey.trim();
    if (!apiKey) {
      throw new Error('API key is empty.');
    }

    const endpoint = resolveAzureEndpoint(
      this.config.baseUrl,
      this.config.deployment,
      this.config.apiVersion,
    );

    const body: Record<string, unknown> = {
      messages: [{ role: 'user', content: prompt }],
    };

    const model = this.config.model.trim();
    if (model) {
      body.model = model;
    }

    if (typeof this.config.temperature === 'number') {
      body.temperature = this.config.temperature;
    }

    if (typeof this.config.maxTokens === 'number') {
      body.max_tokens = this.config.maxTokens;
    }

    const payload = await this.postJson({
      url: endpoint,
      headers: {
        'api-key': apiKey,
      },
      body,
      signal,
    });

    const text = this.extractTextFromOpenAiLikeResponse(payload);
    if (!text || text.trim().length === 0) {
      throw new Error('Azure OpenAI returned empty response.');
    }

    return text;
  }
}

function resolveAzureEndpoint(
  baseUrl: string | undefined,
  deployment: string | undefined,
  apiVersion: string | undefined,
): string {
  const trimmedBase = (baseUrl ?? '').trim().replace(/\/+$/, '');
  const trimmedDeployment = (deployment ?? '').trim();
  const trimmedApiVersion = (apiVersion ?? '').trim();

  if (!trimmedBase) {
    throw new Error('Base URL is required for Azure OpenAI.');
  }
  if (!trimmedDeployment) {
    throw new Error('Deployment is required for Azure OpenAI.');
  }
  if (!trimmedApiVersion) {
    throw new Error('API Version is required for Azure OpenAI.');
  }

  let endpoint: string;
  if (trimmedBase.includes('/openai/deployments/') && trimmedBase.includes('/chat/completions')) {
    endpoint = trimmedBase;
  } else {
    endpoint = `${trimmedBase}/openai/deployments/${encodeURIComponent(
      trimmedDeployment,
    )}/chat/completions`;
  }

  if (endpoint.includes('api-version=')) {
    return endpoint;
  }

  const separator = endpoint.includes('?') ? '&' : '?';
  return `${endpoint}${separator}api-version=${encodeURIComponent(trimmedApiVersion)}`;
}
