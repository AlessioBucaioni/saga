import {
  LlmProviderConfiguration,
  LlmProviderId,
} from '../../types/ConfigurationManager/LlmConfiguration';
import { LlmClient } from '../../types/llmClient';

import { createAnthropicProviderClient } from './providers/createAnthropicProviderClient';
import { createAzureOpenAiProviderClient } from './providers/createAzureOpenAiProviderClient';
import { createCohereProviderClient } from './providers/createCohereProviderClient';
import { createGeminiProviderClient } from './providers/createGeminiProviderClient';
import { createMistralProviderClient } from './providers/createMistralProviderClient';
import { createOpenAiCompatibleProviderClient } from './providers/createOpenAiCompatibleProviderClient';
import { createOpenAiProviderClient } from './providers/createOpenAiProviderClient';

type ProviderClientFactory = (
  config: LlmProviderConfiguration,
  showUserErrors: boolean,
) => LlmClient;

const PROVIDER_CLIENT_FACTORIES: Record<LlmProviderId, ProviderClientFactory> = {
  gemini: createGeminiProviderClient,
  openai: createOpenAiProviderClient,
  anthropic: createAnthropicProviderClient,
  cohere: createCohereProviderClient,
  mistral: createMistralProviderClient,
  'azure-openai': createAzureOpenAiProviderClient,
  'openai-compatible': createOpenAiCompatibleProviderClient,
};

export function createLlmClient(
  config: LlmProviderConfiguration,
  showUserErrors: boolean = true,
): LlmClient {
  return PROVIDER_CLIENT_FACTORIES[config.provider](config, showUserErrors);
}
