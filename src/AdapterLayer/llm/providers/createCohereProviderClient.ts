import { LlmProviderConfiguration } from '../../../types/ConfigurationManager/LlmConfiguration';
import { LlmClient } from '../../../types/llmClient';
import { CohereClient } from '../CohereClient';

export function createCohereProviderClient(
  config: LlmProviderConfiguration,
  showUserErrors: boolean,
): LlmClient {
  return new CohereClient(config, showUserErrors);
}
