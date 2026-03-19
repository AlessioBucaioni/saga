import {
  LlmProviderConfiguration,
  getLlmProviderDisplayName,
} from '../../../types/ConfigurationManager/LlmConfiguration';
import { LlmClient } from '../../../types/llmClient';
import { OpenAICompatibleClient } from '../OpenAICompatibleClient';

export function createOpenAiProviderClient(
  config: LlmProviderConfiguration,
  showUserErrors: boolean,
): LlmClient {
  return new OpenAICompatibleClient({
    providerDisplayName: getLlmProviderDisplayName(config.provider),
    config,
    fallbackBaseUrl: 'https://api.openai.com/v1',
    showUserErrors,
  });
}
