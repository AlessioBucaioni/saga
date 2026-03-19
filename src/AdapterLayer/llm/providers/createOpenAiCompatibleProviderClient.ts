import {
  LlmProviderConfiguration,
  getLlmProviderDisplayName,
} from '../../../types/ConfigurationManager/LlmConfiguration';
import { LlmClient } from '../../../types/llmClient';
import { OpenAICompatibleClient } from '../OpenAICompatibleClient';

export function createOpenAiCompatibleProviderClient(
  config: LlmProviderConfiguration,
  showUserErrors: boolean,
): LlmClient {
  return new OpenAICompatibleClient({
    providerDisplayName: getLlmProviderDisplayName(config.provider),
    config,
    showUserErrors,
  });
}
