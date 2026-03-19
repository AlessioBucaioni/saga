import { getLanguageDisplayName, isPythonLanguage } from '../../../utils/languageUtils';

export interface LanguagePromptProfile {
  languageName: string;
  functionSpecificRules: string;
  languageStyleRules: string[];
}

export function resolveLanguagePromptProfile(
  languageId: string | undefined,
  filePath: string | undefined,
): LanguagePromptProfile {
  const isPython = isPythonLanguage(languageId, filePath);
  if (isPython) {
    return {
      languageName: 'Python',
      functionSpecificRules: [
        '- Only make the minimal changes required to fix the error (typically inside the function containing the failing line).',
        '- You MUST NEVER rename the function that contains the bug.',
        '- The function name in "patchedCode" MUST remain identical to the original.',
        '- You MUST NOT change the function parameters (signature) of the function.',
      ].join('\n  '),
      languageStyleRules: [
        '- Keep Pythonic readability and preserve existing idioms in the file.',
        '- Prefer explicit guards and clear control flow over broad exception suppression.',
      ],
    };
  }

  const languageName = getLanguageDisplayName(languageId, filePath);
  return {
    languageName,
    functionSpecificRules:
      '- Only make the minimal changes required to fix the error. Preserve existing public names and signatures unless required.',
    languageStyleRules: getNonPythonLanguageStyleRules(languageId),
  };
}

function getNonPythonLanguageStyleRules(languageId: string | undefined): string[] {
  const normalized = (languageId ?? '').trim().toLowerCase();
  switch (normalized) {
    case 'java':
      return [
        '- Keep class/package structure unchanged unless the crash requires otherwise.',
        '- Favor explicit null checks and type-safe fixes over broad catch blocks.',
      ];
    case 'typescript':
    case 'typescriptreact':
      return [
        '- Preserve TypeScript type safety; avoid weakening types as a shortcut.',
        '- Keep imports and exported APIs stable unless required by the fix.',
      ];
    case 'javascript':
    case 'javascriptreact':
      return [
        '- Keep runtime behavior compatible with the current module style and environment.',
        '- Prefer precise checks over broad defensive wrappers.',
      ];
    default:
      return [
        '- Preserve existing coding conventions and runtime behavior.',
        '- Keep the patch focused on the crashing path and avoid broad refactors.',
      ];
  }
}
