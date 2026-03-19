import * as vscode from 'vscode';

export type RunFailureKind = 'runtime_exception' | 'execution_error';

export interface PythonRunOptions {
  document: vscode.TextDocument;
  context: vscode.ExtensionContext;
  timeoutMs?: number; // optional, can be wired to config later
  captureRuntimeInputs?: boolean;
  stdinInputs?: string[];
}

export interface PythonRunResult {
  exitCode: number | null;
  languageId?: string;
  failureKind?: RunFailureKind;
  failureReason?: string;
  stdout: string;
  stderr: string;
  startedAt: string;
  finishedAt: string;
  ranFilePath: string;
  ranFileName: string;
  capturedInputs?: Record<string, string>;
  stdinInputs?: string[];
}
