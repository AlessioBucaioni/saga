export const SUPPORTED_LLM_PROVIDERS = [
  'gemini',
  'openai',
  'anthropic',
  'cohere',
  'mistral',
  'azure-openai',
  'openai-compatible',
] as const;

export type LlmProviderId = (typeof SUPPORTED_LLM_PROVIDERS)[number];

export const AVAILABLE_MODELS_BY_PROVIDER: Record<LlmProviderId, string[]> = {
  gemini: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash', 'gemini-2.0-flash-lite'],
  openai: ['gpt-4.1', 'gpt-4.1-mini', 'gpt-4.1-nano', 'gpt-4o', 'gpt-4o-mini', 'o3', 'o3-mini'],
  anthropic: ['claude-3-7-sonnet-latest', 'claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest'],
  cohere: ['command-r-plus', 'command-r'],
  mistral: ['mistral-large-latest', 'mistral-medium-latest', 'mistral-small-latest', 'codestral-latest'],
  'azure-openai': ['gpt-4.1', 'gpt-4.1-mini', 'gpt-4o', 'gpt-4o-mini', 'o3', 'o3-mini'],
  'openai-compatible': ['gpt-4o', 'gpt-4o-mini', 'gpt-4.1-mini', 'mistral-large-latest'],
};

export interface LlmProviderConfiguration {
  provider: LlmProviderId;
  apiKey: string;
  model: string;
  maxIterations: number;
  maxTimeout: number;
  baseUrl?: string;
  deployment?: string;
  apiVersion?: string;
  organization?: string;
  project?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface LlmConfiguration {
  activeProvider: LlmProviderId;
  providers: Record<LlmProviderId, LlmProviderConfiguration>;
}

const DEFAULT_PROVIDER_SETTINGS: Record<
  LlmProviderId,
  Omit<LlmProviderConfiguration, 'provider' | 'apiKey'>
> = {
  gemini: {
    model: 'gemini-2.5-flash',
    maxIterations: 3,
    maxTimeout: 300,
  },
  openai: {
    model: 'gpt-4.1-mini',
    maxIterations: 3,
    maxTimeout: 300,
    baseUrl: 'https://api.openai.com/v1',
  },
  anthropic: {
    model: 'claude-3-5-sonnet-latest',
    maxIterations: 3,
    maxTimeout: 300,
    baseUrl: 'https://api.anthropic.com/v1',
    apiVersion: '2023-06-01',
  },
  cohere: {
    model: 'command-r-plus',
    maxIterations: 3,
    maxTimeout: 300,
    baseUrl: 'https://api.cohere.com/v2',
  },
  mistral: {
    model: 'mistral-large-latest',
    maxIterations: 3,
    maxTimeout: 300,
    baseUrl: 'https://api.mistral.ai/v1',
  },
  'azure-openai': {
    model: 'gpt-4o-mini',
    maxIterations: 3,
    maxTimeout: 300,
    baseUrl: '',
    deployment: '',
    apiVersion: '2024-10-21',
  },
  'openai-compatible': {
    model: 'gpt-4o-mini',
    maxIterations: 3,
    maxTimeout: 300,
    baseUrl: '',
  },
};

const DEFAULT_ACTIVE_PROVIDER: LlmProviderId = 'gemini';

export function isLlmProviderId(value: string): value is LlmProviderId {
  return (SUPPORTED_LLM_PROVIDERS as readonly string[]).includes(value);
}

export function getLlmProviderDisplayName(provider: LlmProviderId): string {
  switch (provider) {
    case 'gemini':
      return 'Gemini';
    case 'openai':
      return 'OpenAI';
    case 'anthropic':
      return 'Anthropic';
    case 'cohere':
      return 'Cohere';
    case 'mistral':
      return 'Mistral';
    case 'azure-openai':
      return 'Azure OpenAI';
    case 'openai-compatible':
      return 'OpenAI-Compatible';
  }
}

export function getAvailableModelsForProvider(provider: LlmProviderId): string[] {
  return [...AVAILABLE_MODELS_BY_PROVIDER[provider]];
}

export function createDefaultProviderConfiguration(provider: LlmProviderId): LlmProviderConfiguration {
  return {
    provider,
    apiKey: '',
    ...DEFAULT_PROVIDER_SETTINGS[provider],
  };
}

export function createDefaultLlmConfiguration(): LlmConfiguration {
  return {
    activeProvider: DEFAULT_ACTIVE_PROVIDER,
    providers: {
      gemini: createDefaultProviderConfiguration('gemini'),
      openai: createDefaultProviderConfiguration('openai'),
      anthropic: createDefaultProviderConfiguration('anthropic'),
      cohere: createDefaultProviderConfiguration('cohere'),
      mistral: createDefaultProviderConfiguration('mistral'),
      'azure-openai': createDefaultProviderConfiguration('azure-openai'),
      'openai-compatible': createDefaultProviderConfiguration('openai-compatible'),
    },
  };
}

export function mergeLlmConfiguration(
  incoming: Partial<LlmConfiguration> | undefined,
): LlmConfiguration {
  const defaults = createDefaultLlmConfiguration();
  const selectedActive =
    incoming?.activeProvider && isLlmProviderId(incoming.activeProvider)
      ? incoming.activeProvider
      : defaults.activeProvider;

  const providers: Record<LlmProviderId, LlmProviderConfiguration> = {
    gemini: defaults.providers.gemini,
    openai: defaults.providers.openai,
    anthropic: defaults.providers.anthropic,
    cohere: defaults.providers.cohere,
    mistral: defaults.providers.mistral,
    'azure-openai': defaults.providers['azure-openai'],
    'openai-compatible': defaults.providers['openai-compatible'],
  };

  for (const provider of SUPPORTED_LLM_PROVIDERS) {
    const override = incoming?.providers?.[provider];
    const base = defaults.providers[provider];

    providers[provider] = {
      ...base,
      ...(override ?? {}),
      provider,
      apiKey: override?.apiKey ?? base.apiKey,
      model: sanitizeString(override?.model) ?? base.model,
      maxIterations: sanitizeNumber(override?.maxIterations, base.maxIterations),
      maxTimeout: sanitizeNumber(override?.maxTimeout, base.maxTimeout),
      baseUrl: sanitizeOptionalString(override?.baseUrl) ?? base.baseUrl,
      deployment: sanitizeOptionalString(override?.deployment) ?? base.deployment,
      apiVersion: sanitizeOptionalString(override?.apiVersion) ?? base.apiVersion,
      organization: sanitizeOptionalString(override?.organization) ?? base.organization,
      project: sanitizeOptionalString(override?.project) ?? base.project,
      temperature: sanitizeOptionalNumber(override?.temperature),
      maxTokens: sanitizeOptionalNumber(override?.maxTokens),
    };
  }

  return {
    activeProvider: selectedActive,
    providers,
  };
}

export function resolveActiveProviderConfiguration(config: {
  llm?: Partial<LlmConfiguration>;
  apiKey?: string;
  maxIterations?: number;
  maxTimeout?: number;
}): LlmProviderConfiguration {
  const llm = mergeLlmConfiguration(config.llm);
  const active = llm.providers[llm.activeProvider];
  const fallbackIterations = sanitizeNumber(config.maxIterations, active.maxIterations);
  const fallbackTimeout = sanitizeNumber(config.maxTimeout, active.maxTimeout);

  return {
    ...active,
    apiKey: active.apiKey || (config.apiKey ?? ''),
    maxIterations: sanitizeNumber(active.maxIterations, fallbackIterations),
    maxTimeout: sanitizeNumber(active.maxTimeout, fallbackTimeout),
  };
}

export function getProviderFieldValidationErrors(
  config: Partial<LlmProviderConfiguration>,
): string[] {
  const errors: string[] = [];
  const provider = config.provider;

  if (!provider) {
    errors.push('LLM provider is required.');
    return errors;
  }

  if (config.maxIterations !== undefined && (config.maxIterations < 1 || config.maxIterations > 100)) {
    errors.push('Max Iterations must be between 1 and 100');
  }

  if (config.maxTimeout !== undefined && (config.maxTimeout < 1 || config.maxTimeout > 1800)) {
    errors.push('Max Timeout must be between 60 and 1800 s');
  }

  const hasApiKey = Boolean(sanitizeString(config.apiKey));
  if (!hasApiKey) {
    return errors;
  }

  const model = sanitizeString(config.model);
  if (!model) {
    errors.push('Model is required.');
  }

  if (provider === 'openai-compatible' && !sanitizeString(config.baseUrl)) {
    errors.push('Base URL is required for OpenAI-Compatible provider.');
  }

  if (provider === 'azure-openai') {
    if (!sanitizeString(config.baseUrl)) {
      errors.push('Base URL is required for Azure OpenAI.');
    }
    if (!sanitizeString(config.deployment)) {
      errors.push('Deployment is required for Azure OpenAI.');
    }
    if (!sanitizeString(config.apiVersion)) {
      errors.push('API Version is required for Azure OpenAI.');
    }
  }

  return errors;
}

function sanitizeString(value: string | undefined): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function sanitizeOptionalString(value: string | undefined): string | undefined {
  return sanitizeString(value);
}

function sanitizeOptionalNumber(value: number | undefined): number | undefined {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return undefined;
  }
  return value;
}

function sanitizeNumber(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return fallback;
  }
  return value;
}
