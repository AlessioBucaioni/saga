import * as path from 'path';

import * as vscode from 'vscode';

export const DEFAULT_EXECUTION_COMMANDS_BY_LANGUAGE: Record<string, string> = {
  javascript: 'node "${file}"',
  javascriptreact: 'node "${file}"',
  typescript: 'npx ts-node "${file}"',
  typescriptreact: 'npx ts-node "${file}"',
  go: 'go run "${file}"',
  // Java is handled by a dedicated runner with compile+run fallback for broader compatibility.
  ruby: 'ruby "${file}"',
  php: 'php "${file}"',
  lua: 'lua "${file}"',
  perl: 'perl "${file}"',
  r: 'Rscript "${file}"',
  shellscript: 'bash "${file}"',
  powershell: 'pwsh -File "${file}"',
};

export function resolveExecutionCommandTemplate(languageId: string): string | undefined {
  const config = vscode.workspace.getConfiguration('self-healing-plugin');
  const languageCommands = config.get<Record<string, string>>('executionCommands', {});
  const configuredForLanguage = languageCommands[languageId];

  if (typeof configuredForLanguage === 'string' && configuredForLanguage.trim().length > 0) {
    return configuredForLanguage.trim();
  }

  const defaultTemplate = config.get<string>('defaultExecutionCommand', '');
  if (typeof defaultTemplate === 'string' && defaultTemplate.trim().length > 0) {
    return defaultTemplate.trim();
  }

  const builtIn = DEFAULT_EXECUTION_COMMANDS_BY_LANGUAGE[languageId];
  if (builtIn && builtIn.trim().length > 0) {
    return builtIn;
  }

  return undefined;
}

export function interpolateCommandTemplate(
  template: string,
  scriptPath: string,
  languageId: string,
): string {
  const fileName = path.basename(scriptPath);
  const fileDir = path.dirname(scriptPath);
  const workspaceFolder = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(scriptPath));

  const replacements: Record<string, string> = {
    file: scriptPath,
    fileName,
    fileDir,
    workspaceFolder: workspaceFolder?.uri.fsPath ?? fileDir,
    languageId,
  };

  return template.replace(/\$\{(file|fileName|fileDir|workspaceFolder|languageId)\}/g, (_, key) =>
    replacements[key] ?? '',
  );
}
