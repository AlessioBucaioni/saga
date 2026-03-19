import {
  LlmProviderConfiguration,
  getLlmProviderDisplayName,
  getProviderFieldValidationErrors,
} from '../../types/ConfigurationManager/LlmConfiguration';
import { Logger } from '../../utils/Logger';

import { createLlmClient } from './llmClientFactory';

export async function validateLlmProviderConfiguration(
  providerConfig: LlmProviderConfiguration,
  timeoutMs: number,
): Promise<{ ok: boolean; reason?: string }> {
  const logger = Logger.getInstance('Config');
  const providerName = getLlmProviderDisplayName(providerConfig.provider);

  const fieldErrors = getProviderFieldValidationErrors(providerConfig);
  if (fieldErrors.length > 0) {
    return {
      ok: false,
      reason: fieldErrors[0],
    };
  }

  if (!providerConfig.apiKey || providerConfig.apiKey.trim().length === 0) {
    return {
      ok: false,
      reason: `API key is required for ${providerName}.`,
    };
  }

  try {
    const client = createLlmClient(providerConfig, false);
    await client.call('ping', timeoutMs);
    logger.info(`${providerName} configuration validation succeeded`);
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error(`${providerName} configuration validation failed: ${message}`);

    return {
      ok: false,
      reason: `Could not validate ${providerName} configuration (${message}).`,
    };
  }
}
