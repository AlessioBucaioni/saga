import * as path from 'path';

import * as vscode from 'vscode';

import { realTimeNotifications } from '../../PresentationLayer/realTimeNotifications';
import { PythonRunOptions, PythonRunResult } from '../../types/pythonRun';
import { RuntimeErrorEvent } from '../../types/runtimeEvents';
import { ParsedTraceback } from '../../types/traceback';
import { getLanguageDisplayName } from '../../utils/languageUtils';
import { Logger, ModuleLogger } from '../../utils/Logger';
import { extractCodeContextForError } from '../context/codeContextExtractor';
import { createDocumentSnapshot, SnapshotResult } from '../context/snapshotManager';
import { analyzeExecutionFailure } from '../errorDetection/runtimeErrorParser';

import {
  interpolateCommandTemplate,
  resolveExecutionCommandTemplate,
} from './runtime/executionCommandTemplates';
import { runJavaFile } from './runtime/javaRuntimeExecutor';
import { runPythonWithWrapper } from './runtime/pythonRuntimeExecutor';
import { RuntimeProcessResult, RuntimeStdinRequest } from './runtime/runtimeProcessTypes';
import { spawnShellCommand } from './runtime/spawnProcess';

type ExecutionPlan =
  | {
      kind: 'python-wrapper';
      pythonPath: string;
      description: string;
    }
  | {
      kind: 'java-runner';
      description: string;
    }
  | {
      kind: 'shell-command';
      command: string;
      description: string;
    };

/**
 * Resolve which Python interpreter to use.
 * Later we can respect workspace settings (python.defaultInterpreterPath, etc.).
 */
export async function resolvePythonInterpreter(): Promise<string> {
  const config = vscode.workspace.getConfiguration('python');
  const configured = config.get<string>('defaultInterpreterPath');

  if (configured && configured.trim().length > 0) {
    return configured;
  }

  if (process.platform === 'win32') {
    return 'python';
  } else {
    return 'python3';
  }
}

/**
 * Backward-compatible class name; now supports Python and any language that has an execution command.
 */
export class PythonExecutionManager {
  private readonly _onRuntimeError = new vscode.EventEmitter<RuntimeErrorEvent>();
  public readonly onRuntimeError: vscode.Event<RuntimeErrorEvent> = this._onRuntimeError.event;

  private get logger(): ModuleLogger {
    return Logger.getInstance('Execution');
  }

  constructor(private readonly context: vscode.ExtensionContext) {}

  /**
   * Runs the active document without forcing a save.
   * If the document is dirty, creates a snapshot and runs that instead.
   */
  public async runPythonFile(options: PythonRunOptions): Promise<PythonRunResult> {
    const { document, timeoutMs, captureRuntimeInputs, stdinInputs } = options;

    let targetPath: string;
    let targetName: string;

    if (document.isUntitled || document.isDirty) {
      const snap: SnapshotResult = await createDocumentSnapshot(document, this.context);
      targetPath = snap.filePath;
      targetName = snap.fileName;
      this.logger.debug(`Running snapshot: ${targetName}`);
    } else {
      targetPath = document.uri.fsPath;
      targetName = path.basename(targetPath);
      this.logger.info(`Running file: ${targetName}`);
    }

    const languageId = (document.languageId || '').trim().toLowerCase() || 'plaintext';
    const languageName = getLanguageDisplayName(languageId, targetPath);
    const cwd = path.dirname(targetPath);
    const startedAt = new Date();

    const executionPlan = await this.resolveExecutionPlan(languageId, targetPath);
    this.logger.debug(`Execution plan: ${executionPlan.description}`);

    realTimeNotifications.notificationExecutionStarted(languageName);

    const processResult = await this.executeWithPlan(
      executionPlan,
      targetPath,
      cwd,
      timeoutMs,
      captureRuntimeInputs,
      stdinInputs,
      languageName,
    );

    const finishedAt = new Date();

    const runResult: PythonRunResult = {
      languageId,
      exitCode: processResult.exitCode,
      stdout: processResult.stdout,
      stderr: processResult.stderr,
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      ranFilePath: targetPath,
      ranFileName: targetName,
      capturedInputs: processResult.capturedInputs,
      stdinInputs: processResult.stdinInputs,
    };

    this.logRunResult(runResult, languageName);

    if (runResult.exitCode !== 0) {
      const analysis = analyzeExecutionFailure(
        runResult.stderr,
        runResult.exitCode,
        runResult.ranFilePath,
      );
      runResult.failureKind = analysis.kind;
      runResult.failureReason = analysis.reason;

      if (analysis.kind === 'runtime_exception') {
        const { errorFilePath, errorFileName } = this.resolveErrorFileFromParsedTraceback(
          runResult,
          analysis.parsedTraceback ?? null,
        );

        const baseEvent: RuntimeErrorEvent = {
          timestamp: runResult.finishedAt,
          languageId,
          fileName: errorFileName,
          filePath: errorFilePath,
          exitCode: runResult.exitCode,
          stdout: runResult.stdout,
          stderr: runResult.stderr,
          parsedTraceback: analysis.parsedTraceback ?? undefined,
          runtimeInputs: runResult.capturedInputs ?? undefined,
        };

        extractCodeContextForError(baseEvent)
          .then((codeContext) => {
            const finalEvent: RuntimeErrorEvent = {
              ...baseEvent,
              codeContext: codeContext ?? undefined,
            };

            this._onRuntimeError.fire(finalEvent);
          })
          .catch((err) => {
            this.logger.error(
              `Failed to extract code context: ${err instanceof Error ? err.message : String(err)}`,
            );
            this._onRuntimeError.fire(baseEvent);
          });
      }
    }

    return runResult;
  }

  private async executeWithPlan(
    executionPlan: ExecutionPlan,
    targetPath: string,
    cwd: string,
    timeoutMs: number | undefined,
    captureRuntimeInputs: boolean | undefined,
    stdinInputs: string[] | undefined,
    languageName: string,
  ): Promise<RuntimeProcessResult> {
    const stdinOptions = {
      initialInputs: stdinInputs,
      requestInput: (request: RuntimeStdinRequest): Promise<string | undefined> =>
        this.requestStdinInput(languageName, request),
      commandLabel: languageName,
    };

    switch (executionPlan.kind) {
      case 'python-wrapper':
        return runPythonWithWrapper(
          {
            pythonPath: executionPlan.pythonPath,
            scriptPath: targetPath,
            cwd,
            timeoutMs,
            captureRuntimeInputs,
          },
          this.logger,
          stdinOptions,
        );
      case 'java-runner':
        return runJavaFile(targetPath, cwd, timeoutMs, this.logger, stdinOptions);
      case 'shell-command':
        return spawnShellCommand(executionPlan.command, cwd, timeoutMs, this.logger, stdinOptions);
    }
  }

  private async requestStdinInput(
    languageName: string,
    request: RuntimeStdinRequest,
  ): Promise<string | undefined> {
    const value = await vscode.window.showInputBox({
      title: 'Self-Healing: Standard Input Required',
      prompt: `${languageName} execution is waiting for stdin value #${request.inputIndex}.`,
      placeHolder: request.promptHint
        ? `Prompt hint: ${request.promptHint}`
        : 'Enter the value and press Enter (Esc to cancel).',
      ignoreFocusOut: true,
    });

    if (value === undefined) {
      this.logger.warn(`Stdin input #${request.inputIndex} was canceled by the user.`);
      return undefined;
    }

    this.logger.info(`Stdin input #${request.inputIndex} collected.`);
    return value;
  }

  private async resolveExecutionPlan(
    languageId: string,
    scriptPath: string,
  ): Promise<ExecutionPlan> {
    if (languageId === 'python') {
      const pythonPath = await resolvePythonInterpreter();
      return {
        kind: 'python-wrapper',
        pythonPath,
        description: `python-wrapper (${pythonPath})`,
      };
    }

    if (languageId === 'java') {
      return {
        kind: 'java-runner',
        description: 'java-source-runner (with javac/java fallback)',
      };
    }

    const template = resolveExecutionCommandTemplate(languageId);
    if (!template) {
      realTimeNotifications.warningNoExecutionCommandConfigured(languageId);
      throw new Error(
        `No execution command configured for language "${languageId}". Configure self-healing-plugin.executionCommands.${languageId} or self-healing-plugin.defaultExecutionCommand.`,
      );
    }

    const command = interpolateCommandTemplate(template, scriptPath, languageId);

    return {
      kind: 'shell-command',
      command,
      description: `shell-command (${command})`,
    };
  }

  private resolveErrorFileFromParsedTraceback(
    runResult: PythonRunResult,
    parsed: ParsedTraceback | null,
  ): { errorFilePath: string; errorFileName: string } {
    let errorFilePath = runResult.ranFilePath;
    let errorFileName = runResult.ranFileName;

    if (!parsed || parsed.frames.length === 0) {
      return { errorFilePath, errorFileName };
    }

    const frames = [...parsed.frames].reverse();
    const userFrame = frames.find((frame) => {
      if (!frame.file) {
        return false;
      }

      const file = this.normalizeFrameFilePath(frame.file, runResult.ranFilePath);
      if (file.includes('<frozen')) return false;
      if (file.startsWith('<')) return false;
      if (file.endsWith('self_healing_wrapper.py')) return false;

      if (file === runResult.ranFilePath) return true;
      if (file.endsWith(path.sep + runResult.ranFileName)) return true;
      if (path.basename(file) === runResult.ranFileName) return true;

      return file.includes(path.sep) || file.includes('/');
    });

    if (!userFrame?.file) {
      return { errorFilePath, errorFileName };
    }

    errorFilePath = this.normalizeFrameFilePath(userFrame.file, runResult.ranFilePath);
    errorFileName = errorFilePath.split(/[\\/]/).pop() ?? errorFilePath;

    return { errorFilePath, errorFileName };
  }

  private normalizeFrameFilePath(frameFile: string, fallbackRunFilePath: string): string {
    const cleaned = frameFile.replace(/^file:\/\//, '').trim();
    if (path.isAbsolute(cleaned)) {
      return cleaned;
    }

    if (cleaned.startsWith('./') || cleaned.startsWith('../')) {
      return path.resolve(path.dirname(fallbackRunFilePath), cleaned);
    }

    if (!cleaned.includes('/') && !cleaned.includes('\\')) {
      return path.join(path.dirname(fallbackRunFilePath), cleaned);
    }

    return cleaned;
  }

  private logRunResult(result: PythonRunResult, languageName: string): void {
    const startTime = new Date(result.startedAt);
    const endTime = new Date(result.finishedAt);
    const duration = ((endTime.getTime() - startTime.getTime()) / 1000).toFixed(2);

    this.logger.logSummary({
      title: 'Run Summary',
      items: [
        { label: 'Language', value: languageName },
        { label: 'File', value: result.ranFileName },
        { label: 'Exit code', value: result.exitCode ?? 'null' },
        { label: 'Run Duration', value: `${duration}s` },
      ],
    });
  }
}
