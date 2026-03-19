import { resolveLanguagePromptProfile } from './languagePromptProfiles';
import { resolveProviderPromptProfile } from './providerPromptProfiles';
import { PromptComposerOptions, PromptComposerResult } from './types';

export function composeSelfHealingPrompt(options: PromptComposerOptions): PromptComposerResult {
  const { event, context, includeRuntimeInputs, provider } = options;
  const languageProfile = resolveLanguagePromptProfile(
    context.languageId ?? event.languageId,
    context.filePath,
  );
  const providerProfile = resolveProviderPromptProfile(provider);
  const providerSection = providerProfile.styleRules.length
    ? `
  Provider-specific style (${providerProfile.providerName}):
  ${providerProfile.styleRules.join('\n  ')}
  `
    : '';

  const runtimeInputsSystemSection = includeRuntimeInputs
    ? '- The concrete argument values for the function that crashed ("runtimeInputs")'
    : '';
  const runtimeInputsRulesSection = includeRuntimeInputs
    ? `
  - Use the "runtimeInputs" values to understand exactly why the error occurred (for example, division by zero, index out of range, invalid types).
  - When adding guards based on "runtimeInputs", design them to handle future calls safely, not just this single input.
  `
    : '';
  const languageStyleSection =
    languageProfile.languageStyleRules.length > 0
      ? `\n  Language-specific style:\n  ${languageProfile.languageStyleRules.join('\n  ')}`
      : '';

  const system = `
  You are an automated debugging assistant inside a real-time self-healing system.
  Your task is to analyse ${languageProfile.languageName} runtime errors and propose a *minimal, safe fix*.
  You receive:
  - A fully structured traceback
  - The FULL SOURCE CODE of the ${languageProfile.languageName} file where the error occurred
  - The exact error line number
  ${runtimeInputsSystemSection}

  Your output must be ONLY valid JSON matching the schema:

  {
    "patchKind": "full_function",
    "patchedCode": "<the ENTIRE corrected ${languageProfile.languageName} file, ready to replace the original>",
    "rationale": "<short explanation of the bug and how you fixed it>"
  }

  Rules:
  - Do NOT include backticks in the JSON.
  - Do NOT change indentation style.
  - You MUST return the entire file in "patchedCode", not just a single function.
  - You MUST preserve all existing imports, helper functions, and other definitions unless they are directly part of the bug fix.
  ${languageProfile.functionSpecificRules}
  ${runtimeInputsRulesSection}
  - Do NOT introduce new libraries unless absolutely required.
  - Preserve comments, naming, and whitespace where possible.
  - Never crash or return malformed JSON.
  - Do NOT add unrelated refactoring or stylistic changes.
  ${providerSection}${languageStyleSection}
  `.trim();

  const requestJson = {
    exceptionType: event.parsedTraceback?.exceptionType,
    exceptionMessage: event.parsedTraceback?.message,
    frames: event.parsedTraceback?.frames ?? [],
    note: [
      "The error originated in the LAST frame of 'frames'.",
      `The 'code' field below contains the ENTIRE ${languageProfile.languageName} file that will be overwritten.`,
      "You MUST return that entire file in 'patchedCode', with only minimal edits to fix the error.",
      ...(includeRuntimeInputs
        ? [
            "The 'runtimeInputs' object (if present) contains the actual argument values passed to the crashing function.",
          ]
        : []),
    ].join(' '),
    fileName: context.fileName,
    filePath: context.filePath,
    errorLine: context.errorLine,
    code: context.code,
    ...(includeRuntimeInputs ? { runtimeInputs: event.runtimeInputs ?? null } : {}),
  };

  const user = `
    Below is the structured error information${includeRuntimeInputs ? ', the full ' + languageProfile.languageName + ' file that caused the crash,\n    and (if available) the concrete runtime inputs that triggered the error.' : ' and the full function that caused the crash.'}

    ${JSON.stringify(requestJson, null, 2)}

    Your task: return ONLY a JSON object containing a corrected version of this *entire file* in "patchedCode".
    Do NOT omit any imports or helper functions that appear in "code".
    ${includeRuntimeInputs ? 'You SHOULD use "runtimeInputs" (when not null) to reason about the root cause and design a robust fix.' : ''}
  `.trim();

  return {
    system,
    user,
  };
}
