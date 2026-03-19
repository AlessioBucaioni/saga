import * as vscode from 'vscode';

import { PythonExecutionManager } from '../BusinessLogicLayer/execution/pythonExecutionManager';
import { LicenseService } from '../BusinessLogicLayer/licensing/licenseService';
import { RollbackManager } from '../BusinessLogicLayer/rollbackManager/rollbackManager';
import { realTimeNotifications } from '../PresentationLayer/realTimeNotifications';
import {
  LlmConfiguration,
  LlmProviderConfiguration,
  getLlmProviderDisplayName,
  resolveActiveProviderConfiguration,
} from '../types/ConfigurationManager/LlmConfiguration';
import { FilePath } from '../types/filePath';
import { PythonRunResult } from '../types/pythonRun';
import { RuntimeErrorEvent } from '../types/runtimeEvents';
import { getLanguageDisplayName } from '../utils/languageUtils';
import { Logger, ModuleLogger } from '../utils/Logger';

import { SelfHealingCoordinator } from './';
import { ConfigurationManager } from './';
import { DeadlineManager } from './';

export class HealingProcessManager {
  private coordinator: SelfHealingCoordinator | undefined;
  private lastRuntimeErrorEvent?: RuntimeErrorEvent;
  private readonly deadlineManager = DeadlineManager.getInstance();
  private readonly onHealingCompleteListener = new vscode.EventEmitter<void>();
  public readonly onHealingComplete = this.onHealingCompleteListener.event;
  private fixWasApplied = false;
  private modifiedFilesInCurrentRun: Set<string> = new Set();
  private outputChannel: vscode.OutputChannel;
  private lastRunFilePath: string | undefined;
  private pluginExecutedSuccessfully = false;
  private shouldStop = false;

  private get logger(): ModuleLogger {
    return Logger.getInstance('Process Manager');
  }

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly pythonExecutionManager: PythonExecutionManager,
    private readonly configManager: ConfigurationManager,
  ) {
    this.pythonExecutionManager.onRuntimeError((event) => this.handleRuntimeError(event));
    this.outputChannel = vscode.window.createOutputChannel('Self-Healing');
  }

  public async start(hideMessages: boolean): Promise<void> {
    // Reset fix tracking at the start of each run
    this.shouldStop = false;
    this.fixWasApplied = false;
    this.modifiedFilesInCurrentRun.clear();
    this.coordinator = undefined;

    const licenseService = new LicenseService(this.context);
    const licenseValidation = await licenseService.validateForExecution();
    if (!licenseValidation.allowed) {
      const reason = licenseValidation.reason ?? 'License is not active.';
      this.logger.warn(`Execution blocked by licensing: ${reason}`);
      realTimeNotifications.errorLicenseValidationFailed(reason);
      return;
    }
    if (licenseValidation.warning) {
      this.logger.warn(licenseValidation.warning);
      realTimeNotifications.warningLicenseValidationFallback(licenseValidation.warning);
    }

    const configResult = await this.configManager.getConfiguration();
    if (!configResult.success) {
      realTimeNotifications.errorConfigurationNotRetrieved(configResult.error ?? 'Unknown error');
      return;
    }
    if (!configResult.data) {
      realTimeNotifications.errorConfigurationNotRetrieved('Configuration is empty.');
      return;
    }

    const activeLlmConfig = this.resolveActiveLlmConfiguration(configResult.data);
    const providerName = getLlmProviderDisplayName(activeLlmConfig.provider);

    if (!activeLlmConfig.apiKey || activeLlmConfig.apiKey.trim().length === 0) {
      realTimeNotifications.warningNoApiKey(providerName);
      return;
    }

    const maxTimeout = activeLlmConfig.maxTimeout ?? configResult.data.maxTimeout ?? 0;
    const maxIterations = activeLlmConfig.maxIterations ?? configResult.data.maxIterations ?? 0;
    this.deadlineManager.start(maxTimeout * 1000);

    if (!hideMessages) {
      this.logger.info('Plugin started');
      this.logger.info(`Provider: ${providerName} (${activeLlmConfig.model})`);
      this.logger.info(`Max Timeout: ${maxTimeout}s`);
      this.logger.info(`Max Iterations: ${maxIterations}`);
      this.logger.show(true);
    }

    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      realTimeNotifications.warningNoActiveEditor();
      return;
    }

    const document = editor.document;
    const languageName = getLanguageDisplayName(document.languageId, document.uri.fsPath);
    let stdinInputsForRun: string[] = [];

    for (let i = 0; i < maxIterations; i++) {
      const currentIteration = i + 1;
      this.logger.setIterationContext(currentIteration, maxIterations);

      if (this.deadlineManager.isDeadlineExceeded()) {
        this.logger.warn('Deadline exceeded');
        realTimeNotifications.warningMaxTimeoutReached();
        this.logger.clearIterationContext();
        return;
      }

      if (this.shouldStop) {
        this.logger.info('Healing process stopped by user');
        this.logger.clearIterationContext();
        return;
      }

      try {
        this.logger.info(`Execution attempt ${currentIteration}/${maxIterations}`);
        FilePath.setActiveFile(editor.document.uri);
        const captureRuntimeInputs = configResult.data?.captureRuntimeInputs ?? true;
        const result = await this.pythonExecutionManager.runPythonFile({
          document,
          context: this.context,
          timeoutMs: this.deadlineManager.getRemainingTime(),
          captureRuntimeInputs,
          stdinInputs: stdinInputsForRun,
        });
        stdinInputsForRun = result.stdinInputs ?? stdinInputsForRun;
        this.lastRunFilePath = result.ranFilePath;

        if (result.exitCode === 0) {
          const totalTime = maxTimeout * 1000 - this.deadlineManager.getRemainingTime();
          if (i === 0) {
            this.logNoErrorSelfHealingSummary(currentIteration, totalTime);
          } else {
            this.logErrorSelfHealingSummary(
              result,
              currentIteration,
              totalTime,
              this.lastRuntimeErrorEvent?.filePath || 'unknown file',
            );
          }

          if (this.fixWasApplied && this.modifiedFilesInCurrentRun.size > 0) {
            await this.showSuccessWithRevert();
          } else {
            realTimeNotifications.notificationExecutionCompleted(languageName);
          }
          this.logger.clearIterationContext();
          return;
        }

        if (result.failureKind && result.failureKind !== 'runtime_exception') {
          const reason = result.failureReason ?? 'No runtime exception detected.';
          this.logger.warn(`Execution stopped: ${reason}`);
          realTimeNotifications.errorExecutionNotRecoverable(reason, languageName);
          this.logger.clearIterationContext();
          this.deadlineManager.stop();
          return;
        }

        realTimeNotifications.errorRuntimeErrorOccurred(result.exitCode, languageName);
        await new Promise<void>((resolve) => {
          const disposable = this.onHealingComplete(() => {
            disposable.dispose();
            resolve();
          });
        });
      } catch (err) {
        this.logger.error(`Error while running program: ${String(err)}`);
        realTimeNotifications.errorExecutionFailed(languageName);
        this.logger.clearIterationContext();
        this.deadlineManager.stop();
        return;
      }
    }
    this.logger.clearIterationContext();
    this.logger.warn(
      `Max iterations (${maxIterations}) reached. The fix might not have been successful.`,
    );
    realTimeNotifications.warningMaxIterationsReached();
    this.deadlineManager.stop();
  }

  public stop(hideMessages: boolean): void {
    this.shouldStop = true;
    this.deadlineManager.stop();
    if (!hideMessages) {
      this.logger.info('Stopped');
      realTimeNotifications.notificationPluginStopped();
    }
  }

  public getLastRunFilePath(): string | undefined {
    return this.lastRunFilePath;
  }

  private async showSuccessWithRevert(): Promise<void> {
    const fileCount = this.modifiedFilesInCurrentRun.size;
    const fileList = Array.from(this.modifiedFilesInCurrentRun);

    let message: string;
    if (fileCount === 1) {
      const fileName = fileList[0].split(/[\\/]/).pop() ?? fileList[0];
      message = `✓ Self-Healing Code: Fix applied successfully to ${fileName}`;
    } else {
      message = `✓ Self-Healing Code: Fix applied successfully to ${fileCount} file(s)`;
    }

    const action = await vscode.window.showInformationMessage(message, 'Revert', 'Keep Fix');

    if (action === 'Revert') {
      const rollbackManager = RollbackManager.getInstance(this.context);
      await rollbackManager.revertFilesWithConfirmation(fileList);
    }
  }

  private async handleRuntimeError(event: RuntimeErrorEvent): Promise<void> {
    this.lastRuntimeErrorEvent = event;

    if (this.deadlineManager.isDeadlineExceeded()) {
      this.logger.warn('Deadline exceeded');
      realTimeNotifications.warningMaxTimeoutReached();
      this.onHealingCompleteListener.fire();
      return;
    }
    if (this.shouldStop) {
      this.logger.info('Healing process stopped by user - skipping error handling');
      this.onHealingCompleteListener.fire();
      return;
    }
    this.logger.error('Runtime error detected:');
    this.logger.error(`  File: ${event.filePath}`);
    const lastFrame = event.parsedTraceback?.frames.at(-1);
    this.logger.error(`  Line: ${lastFrame?.line ?? 'unknown'}`);
    this.logger.error(
      `  Exception: ${event.parsedTraceback?.exceptionType}: ${event.parsedTraceback?.message}`,
    );

    this.logger.debug(
      `Runtime inputs: ${event.runtimeInputs ? JSON.stringify(event.runtimeInputs) : 'none'}`,
    );

    if (!this.coordinator) {
      const configResult = await this.configManager.getConfiguration();
      const activeLlmConfig = configResult.data
        ? this.resolveActiveLlmConfiguration(configResult.data)
        : undefined;
      const providerName = activeLlmConfig
        ? getLlmProviderDisplayName(activeLlmConfig.provider)
        : 'selected provider';
      this.logger.debug(
        `Config success: ${configResult.success}, provider: ${providerName}, apiKey length: ${activeLlmConfig?.apiKey.length ?? 0}`,
      );
      if (!configResult.success || !configResult.data) {
        this.logger.error(
          `Failed to load configuration: ${configResult.error ?? 'Unknown error'}. Skipping LLM step.`,
        );
        this.logger.info('End of runtime error event');
        this.onHealingCompleteListener.fire();
        return;
      }

      if (!activeLlmConfig || !activeLlmConfig.apiKey || activeLlmConfig.apiKey.trim().length === 0) {
        this.logger.warn(`No ${providerName} API key configured. Skipping LLM step`);
        realTimeNotifications.warningKeyNotConfigured(providerName);
        this.logger.info('End of runtime error event');
        this.onHealingCompleteListener.fire();
        return;
      }

      this.coordinator = new SelfHealingCoordinator(activeLlmConfig);
    }

    if (event.codeContext) {
      const ctx = event.codeContext;
      this.logger.logCodeSnippet(ctx.code, {
        title: 'Code context:',
        highlightLine: ctx.errorLine,
        startLineNumber: ctx.startLine,
      });

      if (this.shouldStop) {
        // before calling the LLM
        this.logger.info('Healing process stopped by user - skipping LLM analysis');
        this.logger.info('End of runtime error event');
        this.onHealingCompleteListener.fire();
        return;
      }

      if (this.coordinator) {
        const llmResult = await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: realTimeNotifications.getNotificationTitle() + 'Analysing error with LLM...',
            cancellable: false,
          },
          async () => {
            if (this.deadlineManager.isDeadlineExceeded()) {
              this.logger.warn('Deadline exceeded');
              realTimeNotifications.warningMaxTimeoutReached();
              return 'Deadline exceeded';
            }
            if (this.coordinator) {
              const cfg = await this.configManager.getConfiguration();
              const captureEnabled = cfg.success ? (cfg.data?.captureRuntimeInputs ?? true) : true;
              return await this.coordinator.handleRuntimeError(event, ctx, captureEnabled);
            }
            return 'Coordinator not initialized';
          },
        );

        this.logger.debug('LLM Response (raw):');
        this.logger.debug(llmResult);

        if (this.shouldStop) {
          // after the LLM call: automatic rollback
          this.logger.info('Healing process stopped - reverting any applied patches');
          if (event.filePath) {
            const rollbackManager = RollbackManager.getInstance(this.context);
            await rollbackManager.rollbackFile(event.filePath);
          }
        } else {
          this.fixWasApplied = true;
          this.pluginExecutedSuccessfully = true;
          if (event.filePath) {
            this.modifiedFilesInCurrentRun.add(event.filePath);
          }
        }
      }
    }
    this.logger.info('End of runtime error event');
    this.onHealingCompleteListener.fire();
  }

  public getCoordinator(): SelfHealingCoordinator | undefined {
    return this.coordinator;
  }

  public hasPluginRunSuccesfully(): boolean {
    return this.pluginExecutedSuccessfully;
  }

  private resolveActiveLlmConfiguration(config: {
    llm?: Partial<LlmConfiguration>;
    apiKey?: string;
    maxIterations?: number;
    maxTimeout?: number;
  }): LlmProviderConfiguration {
    const maybeConfigManager = this.configManager as unknown as {
      getActiveLlmConfiguration?: (cfg: {
        llm?: Partial<LlmConfiguration>;
        apiKey?: string;
        maxIterations?: number;
        maxTimeout?: number;
      }) => LlmProviderConfiguration;
    };

    if (typeof maybeConfigManager.getActiveLlmConfiguration === 'function') {
      return maybeConfigManager.getActiveLlmConfiguration(config);
    }

    return resolveActiveProviderConfiguration(config);
  }

  private logErrorSelfHealingSummary(
    result: PythonRunResult,
    iterations: number,
    time: number,
    patchedFile: string,
  ): void {
    this.logger.logSummary({
      title: 'Self-Healing Summary',
      items: [
        { label: 'Error found in file', value: result.ranFilePath },
        { label: 'Patched file', value: patchedFile },
        { label: 'Total execution time', value: `${(time / 1000).toFixed(2)} s` },
        { label: 'Iterations completed', value: iterations },
      ],
    });
  }

  private logNoErrorSelfHealingSummary(iterations: number, time: number): void {
    this.logger.logSummary({
      title: 'Self-Healing Summary',
      items: [
        { label: 'Status', value: 'No errors found' },
        { label: 'Total execution time', value: `${(time / 1000).toFixed(2)} s` },
        { label: 'Iterations completed', value: iterations },
      ],
    });
  }
}
