import * as path from 'path';

const LANGUAGE_ID_BY_EXTENSION: Record<string, string> = {
  '.py': 'python',
  '.js': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.ts': 'typescript',
  '.tsx': 'typescriptreact',
  '.jsx': 'javascriptreact',
  '.go': 'go',
  '.java': 'java',
  '.rb': 'ruby',
  '.php': 'php',
  '.rs': 'rust',
  '.c': 'c',
  '.cc': 'cpp',
  '.cpp': 'cpp',
  '.cxx': 'cpp',
  '.h': 'c',
  '.hpp': 'cpp',
  '.cs': 'csharp',
  '.swift': 'swift',
  '.kt': 'kotlin',
  '.kts': 'kotlin',
  '.lua': 'lua',
  '.pl': 'perl',
  '.r': 'r',
  '.sh': 'shellscript',
  '.bash': 'shellscript',
  '.zsh': 'shellscript',
  '.ps1': 'powershell',
};

const DISPLAY_NAME_BY_LANGUAGE_ID: Record<string, string> = {
  python: 'Python',
  javascript: 'JavaScript',
  javascriptreact: 'JavaScript',
  typescript: 'TypeScript',
  typescriptreact: 'TypeScript',
  go: 'Go',
  java: 'Java',
  ruby: 'Ruby',
  php: 'PHP',
  rust: 'Rust',
  c: 'C',
  cpp: 'C++',
  csharp: 'C#',
  swift: 'Swift',
  kotlin: 'Kotlin',
  lua: 'Lua',
  perl: 'Perl',
  r: 'R',
  shellscript: 'Shell',
  powershell: 'PowerShell',
};

const DEFAULT_EXTENSION_BY_LANGUAGE_ID: Record<string, string> = {
  python: '.py',
  javascript: '.js',
  javascriptreact: '.jsx',
  typescript: '.ts',
  typescriptreact: '.tsx',
  go: '.go',
  java: '.java',
  ruby: '.rb',
  php: '.php',
  rust: '.rs',
  c: '.c',
  cpp: '.cpp',
  csharp: '.cs',
  swift: '.swift',
  kotlin: '.kt',
  lua: '.lua',
  perl: '.pl',
  r: '.r',
  shellscript: '.sh',
  powershell: '.ps1',
};

export function inferLanguageIdFromFilePath(filePath: string | undefined): string | undefined {
  if (!filePath) {
    return undefined;
  }

  const extension = path.extname(filePath).toLowerCase();
  return LANGUAGE_ID_BY_EXTENSION[extension];
}

export function isPythonLanguage(languageId?: string, filePath?: string): boolean {
  if (typeof languageId === 'string' && languageId.trim().length > 0) {
    return languageId.trim().toLowerCase() === 'python';
  }

  return inferLanguageIdFromFilePath(filePath) === 'python';
}

export function resolveLanguageId(languageId?: string, filePath?: string): string | undefined {
  if (typeof languageId === 'string' && languageId.trim().length > 0) {
    return languageId.trim().toLowerCase();
  }

  return inferLanguageIdFromFilePath(filePath);
}

export function getLanguageDisplayName(languageId?: string, filePath?: string): string {
  const resolvedLanguageId = resolveLanguageId(languageId, filePath);
  if (!resolvedLanguageId) {
    return 'source code';
  }

  return DISPLAY_NAME_BY_LANGUAGE_ID[resolvedLanguageId] ?? resolvedLanguageId;
}

export function getDefaultFileExtensionForLanguage(languageId?: string, filePath?: string): string {
  const resolvedLanguageId = resolveLanguageId(languageId, filePath);
  if (!resolvedLanguageId) {
    return '.txt';
  }

  return DEFAULT_EXTENSION_BY_LANGUAGE_ID[resolvedLanguageId] ?? '.txt';
}
