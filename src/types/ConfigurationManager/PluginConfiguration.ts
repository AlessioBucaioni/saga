import { LlmConfiguration } from './LlmConfiguration';

/**
 * Configuration model representing plugin settings
 */
export interface PluginConfiguration {
  apiKey: string;
  maxIterations: number;
  maxTimeout: number;
  captureRuntimeInputs: boolean;
  llm?: LlmConfiguration;
  logLevels: {
    showDebug: boolean;
    showInfo: boolean;
    showWarn: boolean;
    showError: boolean;
  };
}
