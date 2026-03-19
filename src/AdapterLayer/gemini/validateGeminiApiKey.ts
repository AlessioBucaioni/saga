import { Logger } from '../../utils/Logger';

import { GeminiClient } from './geminiClient';

export async function validateGeminiApiKey(
  apiKey: string,
  timeoutMs: number,
): Promise<{ ok: boolean; reason?: string }> {
  const logger = Logger.getInstance('Config');

  if (!apiKey || apiKey.trim().length < 36) {
    return { ok: false, reason: 'API key looks too short to be a valid Gemini key.' };
  }

  const client = new GeminiClient(apiKey, false);

  try {
    await client.call('ping', timeoutMs);
    logger.info('API key validation succeeded');
    return { ok: true };
  } catch (err) {
    const message = String(err ?? 'Unknown error');
    logger.error(`API key validation failed: ${message}`);

    // Rough heuristics to distinguish bad key vs network
    const lower = message.toLowerCase();
    if (
      lower.includes('unauthenticated') ||
      lower.includes('permission_denied') ||
      lower.includes('invalid api key') ||
      (lower.includes('api key') && lower.includes('invalid'))
    ) {
      return {
        ok: false,
        reason: 'Gemini rejected the API key (unauthenticated / invalid).',
      };
    }

    return {
      ok: false,
      reason:
        'Could not verify API key (network/timeout or Gemini error). Please check your connection and try again.',
    };
  }
}
