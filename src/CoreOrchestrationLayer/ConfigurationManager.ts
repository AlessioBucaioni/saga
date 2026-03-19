import * as vscode from 'vscode';

import { ConfigResult } from '../types/ConfigurationManager/ConfigResult';
import {
  LlmConfiguration,
  LlmProviderConfiguration,
  LlmProviderId,
  SUPPORTED_LLM_PROVIDERS,
  createDefaultLlmConfiguration,
  getProviderFieldValidationErrors,
  mergeLlmConfiguration,
  resolveActiveProviderConfiguration,
} from '../types/ConfigurationManager/LlmConfiguration';
import { PluginConfiguration } from '../types/ConfigurationManager/PluginConfiguration';

type ApiKeysByProvider = Partial<Record<LlmProviderId, string>>;

/**
 * Manages secure storage and retrieval of plugin configuration.
 * API keys are stored in SecretStorage.
 * Non-sensitive preferences are stored in globalState.
 */
export class ConfigurationManager {
  private static readonly API_KEY_SECRET = 'self-healing-plugin.apiKey'; // legacy single-key storage
  private static readonly API_KEYS_SECRET = 'self-healing-plugin.apiKeysByProvider';
  private static readonly LLM_CONFIGURATION_KEY = 'self-healing-plugin.llmConfiguration';
  private static readonly MAX_ITERATIONS_KEY = 'self-healing-plugin.maxIterations';
  private static readonly MAX_TIMEOUT_KEY = 'self-healing-plugin.maxTimeout';
  private static readonly LOG_LEVELS_KEY = 'self-healing-plugin.logLevels';
  private static readonly CAPTURE_RUNTIME_INPUTS_KEY = 'self-healing-plugin.captureRuntimeInputs';
  private static readonly DEFAULT_CAPTURE_RUNTIME_INPUTS = true;

  private static readonly DEFAULT_MAX_ITERATIONS = 3;
  private static readonly DEFAULT_MAX_TIMEOUT = 300;
  private static readonly DEFAULT_LOG_LEVELS = {
    showDebug: true,
    showInfo: true,
    showWarn: true,
    showError: true,
  };

  constructor(private readonly context: vscode.ExtensionContext) {}

  public async saveConfiguration(config: PluginConfiguration): Promise<ConfigResult<void>> {
    try {
      const normalized = this.normalizeConfiguration(config);
      const normalizedLlm = normalized.llm ?? createDefaultLlmConfiguration();
      const validation = this.validateConfiguration(normalized);
      if (!validation.success) {
        return validation;
      }

      const apiKeysByProvider = this.extractApiKeysByProvider(normalizedLlm);
      await this.context.secrets.store(
        ConfigurationManager.API_KEYS_SECRET,
        JSON.stringify(apiKeysByProvider),
      );

      // Keep legacy key for backward compatibility with existing tests/flows.
      await this.context.secrets.store(
        ConfigurationManager.API_KEY_SECRET,
        apiKeysByProvider.gemini ?? normalized.apiKey,
      );

      await this.context.globalState.update(
        ConfigurationManager.MAX_ITERATIONS_KEY,
        normalized.maxIterations,
      );

      await this.context.globalState.update(ConfigurationManager.MAX_TIMEOUT_KEY, normalized.maxTimeout);

      await this.context.globalState.update(
        ConfigurationManager.CAPTURE_RUNTIME_INPUTS_KEY,
        normalized.captureRuntimeInputs,
      );

      await this.context.globalState.update(ConfigurationManager.LOG_LEVELS_KEY, normalized.logLevels);

      await this.context.globalState.update(
        ConfigurationManager.LLM_CONFIGURATION_KEY,
        this.stripApiKeys(normalizedLlm),
      );

      return {
        success: true,
      };
    } catch (error) {
      return {
        success: false,
        error: `Failed to save configuration: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      };
    }
  }

  public async getConfiguration(): Promise<ConfigResult<PluginConfiguration>> {
    try {
      const legacyApiKey = (await this.context.secrets.get(ConfigurationManager.API_KEY_SECRET)) ?? '';
      const apiKeysByProvider = await this.readApiKeysByProvider();
      if (!apiKeysByProvider.gemini && legacyApiKey) {
        apiKeysByProvider.gemini = legacyApiKey;
      }

      const maxIterations = this.context.globalState.get<number>(
        ConfigurationManager.MAX_ITERATIONS_KEY,
        ConfigurationManager.DEFAULT_MAX_ITERATIONS,
      );

      const maxTimeout = this.context.globalState.get<number>(
        ConfigurationManager.MAX_TIMEOUT_KEY,
        ConfigurationManager.DEFAULT_MAX_TIMEOUT,
      );

      const captureRuntimeInputs = this.context.globalState.get<boolean>(
        ConfigurationManager.CAPTURE_RUNTIME_INPUTS_KEY,
        ConfigurationManager.DEFAULT_CAPTURE_RUNTIME_INPUTS,
      );

      const logLevels = this.context.globalState.get<PluginConfiguration['logLevels']>(
        ConfigurationManager.LOG_LEVELS_KEY,
        ConfigurationManager.DEFAULT_LOG_LEVELS,
      );

      const storedLlm = this.context.globalState.get<Partial<LlmConfiguration>>(
        ConfigurationManager.LLM_CONFIGURATION_KEY,
      );
      const mergedLlm = mergeLlmConfiguration(storedLlm);

      const providers: Record<LlmProviderId, LlmProviderConfiguration> = {
        gemini: mergedLlm.providers.gemini,
        openai: mergedLlm.providers.openai,
        anthropic: mergedLlm.providers.anthropic,
        cohere: mergedLlm.providers.cohere,
        mistral: mergedLlm.providers.mistral,
        'azure-openai': mergedLlm.providers['azure-openai'],
        'openai-compatible': mergedLlm.providers['openai-compatible'],
      };

      for (const providerId of SUPPORTED_LLM_PROVIDERS) {
        const current = mergedLlm.providers[providerId];
        providers[providerId] = {
          ...current,
          apiKey: apiKeysByProvider[providerId] ?? current.apiKey,
          maxIterations:
            typeof current.maxIterations === 'number' ? current.maxIterations : maxIterations,
          maxTimeout: typeof current.maxTimeout === 'number' ? current.maxTimeout : maxTimeout,
        };
      }

      const llm: LlmConfiguration = {
        activeProvider: mergedLlm.activeProvider,
        providers,
      };

      const activeProviderConfig = resolveActiveProviderConfiguration({
        llm,
        apiKey: legacyApiKey,
        maxIterations,
        maxTimeout,
      });

      return {
        success: true,
        data: {
          apiKey: activeProviderConfig.apiKey,
          maxIterations: activeProviderConfig.maxIterations,
          maxTimeout: activeProviderConfig.maxTimeout,
          logLevels,
          captureRuntimeInputs,
          llm,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: `Failed to retrieve configuration: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      };
    }
  }

  public async hasConfiguration(): Promise<boolean> {
    try {
      const legacyApiKey = await this.context.secrets.get(ConfigurationManager.API_KEY_SECRET);
      if (legacyApiKey && legacyApiKey.trim().length > 0) {
        return true;
      }

      const apiKeysByProvider = await this.readApiKeysByProvider();
      return Object.values(apiKeysByProvider).some((apiKey) => (apiKey ?? '').trim().length > 0);
    } catch {
      return false;
    }
  }

  public async clearConfiguration(): Promise<ConfigResult<void>> {
    try {
      await this.context.secrets.delete(ConfigurationManager.API_KEY_SECRET);
      await this.context.secrets.delete(ConfigurationManager.API_KEYS_SECRET);

      await this.context.globalState.update(ConfigurationManager.MAX_ITERATIONS_KEY, undefined);
      await this.context.globalState.update(ConfigurationManager.MAX_TIMEOUT_KEY, undefined);
      await this.context.globalState.update(ConfigurationManager.CAPTURE_RUNTIME_INPUTS_KEY, undefined);
      await this.context.globalState.update(ConfigurationManager.LOG_LEVELS_KEY, undefined);
      await this.context.globalState.update(ConfigurationManager.LLM_CONFIGURATION_KEY, undefined);

      return {
        success: true,
      };
    } catch (error) {
      return {
        success: false,
        error: `Failed to clear configuration: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      };
    }
  }

  public async getApiKey(): Promise<string | undefined> {
    return await this.context.secrets.get(ConfigurationManager.API_KEY_SECRET);
  }

  public getMaxIterations(): number {
    return this.context.globalState.get<number>(
      ConfigurationManager.MAX_ITERATIONS_KEY,
      ConfigurationManager.DEFAULT_MAX_ITERATIONS,
    );
  }

  public getMaxTimeout(): number {
    return this.context.globalState.get<number>(
      ConfigurationManager.MAX_TIMEOUT_KEY,
      ConfigurationManager.DEFAULT_MAX_TIMEOUT,
    );
  }

  public getActiveLlmConfiguration(config: PluginConfiguration): LlmProviderConfiguration {
    return resolveActiveProviderConfiguration(config);
  }

  private normalizeConfiguration(config: PluginConfiguration): PluginConfiguration {
    const llm = mergeLlmConfiguration(config.llm);
    const activeProvider = llm.activeProvider;

    const activeProviderConfig = llm.providers[activeProvider];
    const incomingApiKey = config.apiKey ?? activeProviderConfig.apiKey;
    const incomingIterations = config.maxIterations ?? activeProviderConfig.maxIterations;
    const incomingTimeout = config.maxTimeout ?? activeProviderConfig.maxTimeout;

    llm.providers[activeProvider] = {
      ...activeProviderConfig,
      apiKey: incomingApiKey,
      maxIterations: incomingIterations,
      maxTimeout: incomingTimeout,
    };

    // Legacy configs without llm object are migrated to Gemini defaults.
    if (!config.llm) {
      llm.activeProvider = 'gemini';
      llm.providers.gemini = {
        ...llm.providers.gemini,
        apiKey: config.apiKey ?? '',
        maxIterations: config.maxIterations ?? llm.providers.gemini.maxIterations,
        maxTimeout: config.maxTimeout ?? llm.providers.gemini.maxTimeout,
      };
    }

    const active = llm.providers[llm.activeProvider];

    return {
      apiKey: active.apiKey,
      maxIterations: active.maxIterations,
      maxTimeout: active.maxTimeout,
      captureRuntimeInputs: config.captureRuntimeInputs,
      logLevels: config.logLevels,
      llm,
    };
  }

  private validateConfiguration(config: PluginConfiguration): ConfigResult<void> {
    const errors: string[] = [];

    if (config.maxIterations < 1 || config.maxIterations > 100) {
      errors.push('Max Iterations must be between 1 and 100');
    }

    if (config.maxTimeout < 1 || config.maxTimeout > 1800) {
      errors.push('Max Timeout must be between 60 and 1800 seconds');
    }

    const activeProviderConfig = resolveActiveProviderConfiguration(config);
    const providerErrors = getProviderFieldValidationErrors(activeProviderConfig);
    if (providerErrors.length > 0) {
      errors.push(...providerErrors);
    }

    if (errors.length > 0) {
      return {
        success: false,
        error: errors.join('; '),
      };
    }

    return {
      success: true,
    };
  }

  private extractApiKeysByProvider(llmConfig: LlmConfiguration | undefined): ApiKeysByProvider {
    const merged = mergeLlmConfiguration(llmConfig ?? createDefaultLlmConfiguration());
    const byProvider: ApiKeysByProvider = {};

    for (const provider of SUPPORTED_LLM_PROVIDERS) {
      byProvider[provider] = merged.providers[provider].apiKey ?? '';
    }

    return byProvider;
  }

  private stripApiKeys(llmConfig: LlmConfiguration): LlmConfiguration {
    const sanitized = mergeLlmConfiguration(llmConfig);

    for (const provider of SUPPORTED_LLM_PROVIDERS) {
      sanitized.providers[provider] = {
        ...sanitized.providers[provider],
        apiKey: '',
      };
    }

    return sanitized;
  }

  private async readApiKeysByProvider(): Promise<ApiKeysByProvider> {
    const serialized = await this.context.secrets.get(ConfigurationManager.API_KEYS_SECRET);
    if (!serialized) {
      return {};
    }

    try {
      const parsed = JSON.parse(serialized) as Record<string, unknown>;
      const result: ApiKeysByProvider = {};

      for (const provider of SUPPORTED_LLM_PROVIDERS) {
        const raw = parsed[provider];
        if (typeof raw === 'string') {
          result[provider] = raw;
        }
      }

      return result;
    } catch {
      return {};
    }
  }
}
