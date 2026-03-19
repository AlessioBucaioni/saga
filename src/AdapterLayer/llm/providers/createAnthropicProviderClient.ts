import { LlmProviderConfiguration } from '../../../types/ConfigurationManager/LlmConfiguration';
import { LlmClient } from '../../../types/llmClient';
import { AnthropicClient } from '../AnthropicClient';

export function createAnthropicProviderClient(
  config: LlmProviderConfiguration,
  showUserErrors: boolean,
): LlmClient {
  return new AnthropicClient(config, showUserErrors);
}
