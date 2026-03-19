import {
  LlmProviderId,
  getLlmProviderDisplayName,
} from '../../../types/ConfigurationManager/LlmConfiguration';

export interface ProviderPromptProfile {
  providerName?: string;
  styleRules: string[];
}

export function resolveProviderPromptProfile(provider: LlmProviderId | undefined): ProviderPromptProfile {
  if (!provider) {
    return { styleRules: [] };
  }

  const providerName = getLlmProviderDisplayName(provider);

  switch (provider) {
    case 'gemini':
      return {
        providerName,
        styleRules: [
          '- Keep the rationale concise and deterministic to reduce response variance.',
          '- Return strict JSON with no explanatory text outside the JSON object.',
        ],
      };
    case 'openai':
    case 'openai-compatible':
    case 'mistral':
      return {
        providerName,
        styleRules: [
          '- Favor precise, machine-parsable JSON output and avoid markdown wrappers.',
          '- Keep the patched code complete and avoid partial diffs.',
        ],
      };
    case 'anthropic':
      return {
        providerName,
        styleRules: [
          '- Keep reasoning short and focused on the direct root cause.',
          '- Avoid speculative alternatives; provide one concrete fix.',
        ],
      };
    case 'cohere':
      return {
        providerName,
        styleRules: [
          '- Keep the JSON compact and avoid redundant narration.',
          '- Prioritize minimal edits that preserve current file structure.',
        ],
      };
    case 'azure-openai':
      return {
        providerName,
        styleRules: [
          '- Keep JSON strict and stable for enterprise parsing pipelines.',
          '- Prefer conservative fixes with low behavioral risk.',
        ],
      };
  }
}
