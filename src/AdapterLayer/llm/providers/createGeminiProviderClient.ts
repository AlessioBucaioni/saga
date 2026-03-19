import { LlmProviderConfiguration } from '../../../types/ConfigurationManager/LlmConfiguration';
import { LlmClient } from '../../../types/llmClient';
import { GeminiClient } from '../../gemini/geminiClient';

export function createGeminiProviderClient(
  config: LlmProviderConfiguration,
  showUserErrors: boolean,
): LlmClient {
  return new GeminiClient(config.apiKey, showUserErrors, config.model);
}
