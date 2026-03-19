import { LlmProviderId } from '../../types/ConfigurationManager/LlmConfiguration';
import { PluginConfiguration } from '../../types/ConfigurationManager/PluginConfiguration';

export type ConfigUpdateRequest = Partial<PluginConfiguration> & {
  selectedProvider?: LlmProviderId;
  model?: string;
  baseUrl?: string;
  deployment?: string;
  apiVersion?: string;
  organization?: string;
  project?: string;
  temperature?: number;
  maxTokens?: number;
  licensingEnabled?: boolean;
  licensingValidationUrl?: string;
  licensingTimeoutSeconds?: number;
  licensingCacheTtlSeconds?: number;
  licensingAllowCachedWhenOffline?: boolean;
  licensingFailOpen?: boolean;
  licenseKey?: string;
};
