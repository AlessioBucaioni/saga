import { LlmProviderConfiguration } from '../../../types/ConfigurationManager/LlmConfiguration';
import { LlmClient } from '../../../types/llmClient';
import { AzureOpenAIClient } from '../AzureOpenAIClient';

export function createAzureOpenAiProviderClient(
  config: LlmProviderConfiguration,
  showUserErrors: boolean,
): LlmClient {
  return new AzureOpenAIClient(config, showUserErrors);
}
