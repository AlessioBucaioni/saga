import {
  LlmProviderConfiguration,
  LlmProviderId,
  SUPPORTED_LLM_PROVIDERS,
  createDefaultLlmConfiguration,
  getProviderFieldValidationErrors,
} from '../../types/ConfigurationManager/LlmConfiguration';

import { ConfigUpdateRequest } from './configUpdateRequest';

export function performConfigurationValidation(config: ConfigUpdateRequest): string[] {
  const errors: string[] = [];

  if (config.maxIterations !== undefined) {
    if (config.maxIterations < 1 || config.maxIterations > 100) {
      errors.push('Max Iterations must be between 1 and 100');
    }
  }

  if (config.maxTimeout !== undefined) {
    if (config.maxTimeout < 1 || config.maxTimeout > 1800) {
      errors.push('Max Timeout must be between 60 and 1800 s');
    }
  }

  if (config.licensingEnabled && !config.licensingValidationUrl?.trim()) {
    errors.push('Licensing URL is required when licensing is enabled.');
  }

  if (config.licensingTimeoutSeconds !== undefined) {
    if (config.licensingTimeoutSeconds < 1 || config.licensingTimeoutSeconds > 120) {
      errors.push('Licensing timeout must be between 1 and 120 seconds.');
    }
  }

  if (config.licensingCacheTtlSeconds !== undefined) {
    if (config.licensingCacheTtlSeconds < 30 || config.licensingCacheTtlSeconds > 604800) {
      errors.push('License cache TTL must be between 30 and 604800 seconds.');
    }
  }

  const defaults = createDefaultLlmConfiguration();
  const selectedProvider = resolveSelectedProvider(config.selectedProvider, defaults);
  const providerConfig = buildUpdatedProviderConfiguration(
    selectedProvider,
    defaults.providers[selectedProvider],
    config,
  );
  errors.push(...getProviderFieldValidationErrors(providerConfig));

  return errors;
}

export function resolveSelectedProvider(
  selectedProvider: LlmProviderId | undefined,
  llmConfig: { activeProvider: LlmProviderId },
): LlmProviderId {
  if (selectedProvider && SUPPORTED_LLM_PROVIDERS.includes(selectedProvider)) {
    return selectedProvider;
  }
  return llmConfig.activeProvider;
}

export function buildUpdatedProviderConfiguration(
  selectedProvider: LlmProviderId,
  previousProviderConfig: LlmProviderConfiguration,
  update: ConfigUpdateRequest,
): LlmProviderConfiguration {
  const hasTemperature = Object.prototype.hasOwnProperty.call(update, 'temperature');
  const hasMaxTokens = Object.prototype.hasOwnProperty.call(update, 'maxTokens');

  return {
    ...previousProviderConfig,
    provider: selectedProvider,
    apiKey: typeof update.apiKey === 'string' ? update.apiKey.trim() : previousProviderConfig.apiKey,
    model: typeof update.model === 'string' ? update.model.trim() : previousProviderConfig.model,
    baseUrl: typeof update.baseUrl === 'string' ? update.baseUrl.trim() : previousProviderConfig.baseUrl,
    deployment:
      typeof update.deployment === 'string'
        ? update.deployment.trim()
        : previousProviderConfig.deployment,
    apiVersion:
      typeof update.apiVersion === 'string'
        ? update.apiVersion.trim()
        : previousProviderConfig.apiVersion,
    organization:
      typeof update.organization === 'string'
        ? update.organization.trim()
        : previousProviderConfig.organization,
    project: typeof update.project === 'string' ? update.project.trim() : previousProviderConfig.project,
    temperature: hasTemperature
      ? normalizeOptionalNumber(update.temperature)
      : previousProviderConfig.temperature,
    maxTokens: hasMaxTokens ? normalizeOptionalNumber(update.maxTokens) : previousProviderConfig.maxTokens,
    maxIterations: normalizeNumber(update.maxIterations, previousProviderConfig.maxIterations),
    maxTimeout: normalizeNumber(update.maxTimeout, previousProviderConfig.maxTimeout),
  };
}

function normalizeOptionalNumber(value: number | undefined): number | undefined {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return undefined;
  }
  return value;
}

function normalizeNumber(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return fallback;
  }
  return value;
}
