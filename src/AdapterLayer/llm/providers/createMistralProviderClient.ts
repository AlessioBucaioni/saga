import {
  LlmProviderConfiguration,
  getLlmProviderDisplayName,
} from '../../../types/ConfigurationManager/LlmConfiguration';
import { LlmClient } from '../../../types/llmClient';
import { OpenAICompatibleClient } from '../OpenAICompatibleClient';

export function createMistralProviderClient(
  config: LlmProviderConfiguration,
  showUserErrors: boolean,
): LlmClient {
  return new OpenAICompatibleClient({
    providerDisplayName: getLlmProviderDisplayName(config.provider),
    config,
    fallbackBaseUrl: 'https://api.mistral.ai/v1',
    showUserErrors,
  });
}
