import * as vscode from 'vscode';

import { validateLlmProviderConfiguration } from '../AdapterLayer/llm/validateLlmProviderConfiguration';
import { LicenseService } from '../BusinessLogicLayer/licensing/licenseService';
import { NewFixManager } from '../BusinessLogicLayer/newFix/newFixManager';
import { RollbackManager } from '../BusinessLogicLayer/rollbackManager/rollbackManager';
import { HealingProcessManager } from '../CoreOrchestrationLayer';
import { ConfigurationManager } from '../CoreOrchestrationLayer/ConfigurationManager';
import {
  AVAILABLE_MODELS_BY_PROVIDER,
  SUPPORTED_LLM_PROVIDERS,
  createDefaultLlmConfiguration,
  getLlmProviderDisplayName,
  mergeLlmConfiguration,
} from '../types/ConfigurationManager/LlmConfiguration';
import { PluginConfiguration } from '../types/ConfigurationManager/PluginConfiguration';
import { Logger } from '../utils/Logger';

import { ConfigUpdateRequest } from './config/configUpdateRequest';
import {
  buildUpdatedProviderConfiguration,
  performConfigurationValidation,
  resolveSelectedProvider,
} from './config/providerConfigurationHelpers';
import { realTimeNotifications } from './realTimeNotifications';

type LicensingWebviewConfig = {
  enabled: boolean;
  validationUrl: string;
  timeoutSeconds: number;
  cacheTtlSeconds: number;
  allowCachedLicenseWhenOffline: boolean;
  failOpen: boolean;
  licenseKey: string;
};

export class CommandHandler implements vscode.WebviewViewProvider {
  public static readonly viewType = 'myPlugin.configPanel';
  private _view?: vscode.WebviewView;
  private configManager: ConfigurationManager;
  private rollbackManager: RollbackManager;
  private newFixManager: NewFixManager;
  private healingProcessManager: HealingProcessManager;

  constructor(
    private readonly _extensionUri: vscode.Uri,
    private readonly context: vscode.ExtensionContext,
    healingProcessManager: HealingProcessManager,
  ) {
    this.configManager = new ConfigurationManager(context);
    this.rollbackManager = RollbackManager.getInstance(context);
    this.newFixManager = NewFixManager.getInstance(context);
    NewFixManager.setInstance(this.newFixManager);
    this.healingProcessManager = healingProcessManager;

    // Subscribe to rollback manager changes and refresh the webview
    this.rollbackManager.onSnapshotsChanged(() => {
      if (this._view) {
        void this._handleGetModifiedFiles(this._view.webview);
      }
    });
  }

  public async resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken,
  ): Promise<void> {
    this._view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this._extensionUri],
    };

    // Load existing configuration and populate the form
    await this._loadAndPopulateConfiguration(webviewView.webview);

    this._setupMessageHandlers(webviewView.webview);

    // Refresh file list when webview becomes visible
    webviewView.onDidChangeVisibility(() => {
      if (webviewView.visible && this._view) {
        void this._handleGetModifiedFiles(this._view.webview);
      }
    });
  }

  private async _loadAndPopulateConfiguration(webview: vscode.Webview): Promise<void> {
    const result = await this.configManager.getConfiguration();
    const licensingConfig = await this._getLicensingWebviewConfig();

    if (result.success && result.data) {
      webview.html = this._getHtmlContent(webview, result.data, licensingConfig);
    } else {
      webview.html = this._getHtmlContent(webview, undefined, licensingConfig);
    }

    // Populate the file list after HTML is loaded
    await this._handleGetModifiedFiles(webview);
  }

  private _setupMessageHandlers(webview: vscode.Webview): void {
    webview.onDidReceiveMessage(async (message) => {
      switch (message.type) {
        case 'configUpdated':
          await this._handleConfigUpdate(message.config);
          break;
        case 'validate':
          await this._validateConfig(message.config, webview);
          break;
        case 'verifyLicense':
          await this._handleVerifyLicense(message.config);
          break;
        case 'requestClearConfig':
          await this._handleClearConfigWithConfirm(webview);
          break;
        case 'revertChanges':
          await this._handleRevertChanges();
          break;
        case 'logLevelChanged':
          await this._handleLogLevelChange(message.logLevels);
          break;
        case 'revertSingleFile':
          await this._handleRevertSingleFile(message.filePath);
          break;
        case 'showFileDiff':
          await this._handleShowFileDiff(message.filePath);
          break;
        case 'requestNewFix':
          await this._handleRequestNewFix(message.filePath);
          break;
        case 'stepBackVersion':
          await this._handleStepBackVersion(message.filePath);
          break;
        case 'stepForwardVersion':
          await this._handleStepForwardVersion(message.filePath);
          break;
        // NEW HANDLER FOR CLEARING HISTORY
        case 'clearAllHistory':
          await this._handleClearAllHistory();
          break;
      }
    });
  }

  private async _handleClearConfigWithConfirm(webview: vscode.Webview): Promise<void> {
    const choice = await realTimeNotifications.warningConfigurationClearConfirmation();

    if (choice !== 'Clear') {
      return;
    }

    const result = await this.configManager.clearConfiguration();

    if (result.success) {
      await this._clearLicensingConfiguration();
      realTimeNotifications.notificationConfigurationCleared();
      await this._loadAndPopulateConfiguration(webview); // re-render from empty storage
    } else {
      realTimeNotifications.errorConfigurationClearFailed(result.error ?? 'Unknown error');
    }
  }

  private async _handleStepBackVersion(filePath: string): Promise<void> {
    const success = await this.rollbackManager.stepBackOneVersion(filePath);

    if (success) {
      const versionInfo = this.rollbackManager.getVersionInfo(filePath);
      const fileName = filePath.split(/[\\/]/).pop() || filePath;
      vscode.window.showInformationMessage(
        `Stepped back to version ${versionInfo?.current} of ${fileName}`,
      );
    } else {
      vscode.window.showWarningMessage('Already at original version');
    }

    // Refresh the file list in the webview
    if (this._view) {
      await this._handleGetModifiedFiles(this._view.webview);
    }
  }

  private async _handleStepForwardVersion(filePath: string): Promise<void> {
    const success = await this.rollbackManager.stepForwardOneVersion(filePath);

    if (success) {
      const versionInfo = this.rollbackManager.getVersionInfo(filePath);
      const fileName = filePath.split(/[\\/]/).pop() || filePath;
      vscode.window.showInformationMessage(
        `Stepped forward to version ${versionInfo?.current} of ${fileName}`,
      );
    } else {
      vscode.window.showWarningMessage('Already at latest version');
    }

    // Refresh the file list in the webview
    if (this._view) {
      await this._handleGetModifiedFiles(this._view.webview);
    }
  }

  private async _handleConfigUpdate(config: ConfigUpdateRequest): Promise<void> {
    const existing = await this.configManager.getConfiguration();
    const existingConfig = existing.success && existing.data ? existing.data : undefined;
    const existingLlm = mergeLlmConfiguration(existingConfig?.llm);
    const selectedProvider = resolveSelectedProvider(config.selectedProvider, existingLlm);
    const previousProviderConfig = existingLlm.providers[selectedProvider];
    const providerName = getLlmProviderDisplayName(selectedProvider);

    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: realTimeNotifications.getNotificationTitle() + 'Saving configuration...',
        cancellable: false,
      },
      async () => {
        const updatedProviderConfig = buildUpdatedProviderConfiguration(
          selectedProvider,
          previousProviderConfig,
          config,
        );

        const providerChanged = existingLlm.activeProvider !== selectedProvider;
        const keyChanged =
          previousProviderConfig.apiKey.trim() !== updatedProviderConfig.apiKey.trim();
        const modelChanged = previousProviderConfig.model !== updatedProviderConfig.model;
        const endpointChanged =
          previousProviderConfig.baseUrl !== updatedProviderConfig.baseUrl ||
          previousProviderConfig.deployment !== updatedProviderConfig.deployment ||
          previousProviderConfig.apiVersion !== updatedProviderConfig.apiVersion;

        if (updatedProviderConfig.apiKey.trim().length > 0 && (providerChanged || keyChanged || modelChanged || endpointChanged)) {
          const validation = await validateLlmProviderConfiguration(updatedProviderConfig, 5000);
          if (!validation.ok) {
            realTimeNotifications.errorKeyNotValidated(
              validation.reason ?? `Failed to validate ${providerName} configuration.`,
            );
            return;
          }
        }

        const mergedProviders = {
          ...existingLlm.providers,
          [selectedProvider]: updatedProviderConfig,
        };

        const effectiveMaxIterations =
          config.maxIterations ?? updatedProviderConfig.maxIterations ?? existingConfig?.maxIterations ?? 10;
        const effectiveMaxTimeout =
          config.maxTimeout ?? updatedProviderConfig.maxTimeout ?? existingConfig?.maxTimeout ?? 300;

        const captureRuntimeInputs =
          config.captureRuntimeInputs ?? existingConfig?.captureRuntimeInputs ?? true;

        const fullConfig: PluginConfiguration = {
          apiKey: updatedProviderConfig.apiKey,
          maxIterations: effectiveMaxIterations,
          maxTimeout: effectiveMaxTimeout,
          captureRuntimeInputs,
          llm: {
            activeProvider: selectedProvider,
            providers: mergedProviders,
          },
          logLevels: config.logLevels ?? existingConfig?.logLevels ?? {
            showDebug: true,
            showInfo: true,
            showWarn: true,
            showError: true,
          },
        };

        const result = await this.configManager.saveConfiguration(fullConfig);

        if (result.success) {
          try {
            await this._applyLicensingConfiguration(config);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            realTimeNotifications.errorConfigurationSaveFailed(
              `Licensing settings were not saved: ${message}`,
            );
            return;
          }

          if (updatedProviderConfig.apiKey.trim().length > 0) {
            realTimeNotifications.notificationConfigurationSaved(
              fullConfig.maxIterations,
              fullConfig.maxTimeout,
            );
          } else {
            vscode.window.showInformationMessage(
              `Configuration saved (${providerName} API key removed)`,
            );
          }

          if (this._view) {
            await this._loadAndPopulateConfiguration(this._view.webview);
          }
        } else {
          realTimeNotifications.errorConfigurationSaveFailed(result.error ?? 'Unknown error');
        }
      },
    );
  }
  private async _validateConfig(
    config: ConfigUpdateRequest,
    webview: vscode.Webview,
  ): Promise<void> {
    const errors = performConfigurationValidation(config);

    webview.postMessage({
      type: 'validationResult',
      errors,
    });
  }

  private async _getLicensingWebviewConfig(): Promise<LicensingWebviewConfig> {
    const settings = vscode.workspace.getConfiguration('self-healing-plugin');
    const licenseService = new LicenseService(this.context);

    return {
      enabled: settings.get<boolean>('licensing.enabled', false),
      validationUrl: settings.get<string>('licensing.validationUrl', ''),
      timeoutSeconds: settings.get<number>('licensing.timeoutSeconds', 8),
      cacheTtlSeconds: settings.get<number>('licensing.cacheTtlSeconds', 3600),
      allowCachedLicenseWhenOffline: settings.get<boolean>(
        'licensing.allowCachedLicenseWhenOffline',
        true,
      ),
      failOpen: settings.get<boolean>('licensing.failOpen', false),
      licenseKey: await licenseService.getLicenseKey(),
    };
  }

  private async _applyLicensingConfiguration(config: ConfigUpdateRequest): Promise<void> {
    const settings = vscode.workspace.getConfiguration('self-healing-plugin');
    const target = vscode.ConfigurationTarget.Global;

    if (typeof config.licensingEnabled === 'boolean') {
      await settings.update('licensing.enabled', config.licensingEnabled, target);
    }

    if (typeof config.licensingValidationUrl === 'string') {
      await settings.update('licensing.validationUrl', config.licensingValidationUrl.trim(), target);
    }

    if (typeof config.licensingTimeoutSeconds === 'number' && Number.isFinite(config.licensingTimeoutSeconds)) {
      await settings.update('licensing.timeoutSeconds', Math.floor(config.licensingTimeoutSeconds), target);
    }

    if (typeof config.licensingCacheTtlSeconds === 'number' && Number.isFinite(config.licensingCacheTtlSeconds)) {
      await settings.update(
        'licensing.cacheTtlSeconds',
        Math.floor(config.licensingCacheTtlSeconds),
        target,
      );
    }

    if (typeof config.licensingAllowCachedWhenOffline === 'boolean') {
      await settings.update(
        'licensing.allowCachedLicenseWhenOffline',
        config.licensingAllowCachedWhenOffline,
        target,
      );
    }

    if (typeof config.licensingFailOpen === 'boolean') {
      await settings.update('licensing.failOpen', config.licensingFailOpen, target);
    }

    if (typeof config.licenseKey === 'string') {
      const licenseService = new LicenseService(this.context);
      const trimmed = config.licenseKey.trim();
      if (trimmed.length === 0) {
        await licenseService.clearLicenseKey();
      } else {
        await licenseService.setLicenseKey(trimmed);
      }
    }
  }

  private async _clearLicensingConfiguration(): Promise<void> {
    const settings = vscode.workspace.getConfiguration('self-healing-plugin');
    const target = vscode.ConfigurationTarget.Global;

    await settings.update('licensing.enabled', false, target);
    await settings.update('licensing.validationUrl', '', target);
    await settings.update('licensing.timeoutSeconds', 8, target);
    await settings.update('licensing.cacheTtlSeconds', 3600, target);
    await settings.update('licensing.allowCachedLicenseWhenOffline', true, target);
    await settings.update('licensing.failOpen', false, target);

    const licenseService = new LicenseService(this.context);
    await licenseService.clearLicenseKey();
  }

  private async _handleVerifyLicense(config: ConfigUpdateRequest): Promise<void> {
    try {
      await this._applyLicensingConfiguration(config);
      const licenseService = new LicenseService(this.context);
      const result = await licenseService.validateForExecution();

      if (!result.allowed) {
        realTimeNotifications.errorLicenseValidationFailed(result.reason ?? 'Unknown error.');
        return;
      }

      if (result.warning) {
        realTimeNotifications.warningLicenseValidationFallback(result.warning);
        return;
      }

      vscode.window.showInformationMessage('Self-Healing: License is active.');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      realTimeNotifications.errorLicenseValidationFailed(message);
    }
  }

  private async _handleRevertChanges(): Promise<void> {
    const modifiedFilesCount = this.rollbackManager.getModifiedFilesCount();

    if (modifiedFilesCount === 0) {
      realTimeNotifications.infoNoChangesToRevert();
      return;
    }

    try {
      const result = await this.rollbackManager.rollbackAllFiles();

      if (result.success > 0) {
        realTimeNotifications.infoRevertSuccess(result.success, result.failed);
      } else {
        realTimeNotifications.errorRevertFailed(result.failed);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      realTimeNotifications.errorRevertException(message);
    }
  }

  private async _handleLogLevelChange(logLevels: PluginConfiguration['logLevels']): Promise<void> {
    // Get existing configuration
    const existing = await this.configManager.getConfiguration();

    if (!existing.success || !existing.data) {
      return;
    }

    // Update only the log levels
    const updatedConfig: PluginConfiguration = {
      ...existing.data,
      logLevels,
    };

    // Save the updated configuration
    const result = await this.configManager.saveConfiguration(updatedConfig);

    if (result.success) {
      const logger = Logger.getInstance();
      logger.updateLogLevelSettings(logLevels);
    }
  }

  private async _handleGetModifiedFiles(webview: vscode.Webview): Promise<void> {
    try {
      const modifiedFiles = this.rollbackManager.getModifiedFiles();
      const filesWithSnapshots = modifiedFiles.map((filePath) => {
        const snapshot = this.rollbackManager.getSnapshot(filePath);

        // Safely get version info with null checks
        let versionInfo = { current: 0, total: 1 };
        let canStepBack = false;
        let canStepForward = false;

        // Get the timestamp of the CURRENT version (not just the original snapshot)
        let timestamp = new Date().toISOString(); // fallback

        if (snapshot) {
          // Safely attempt to use the new method to get current version's timestamp
          try {
            const maybeFn = (
              this.rollbackManager as unknown as {
                getCurrentVersionTimestamp?: (fp: string) => string | null;
              }
            ).getCurrentVersionTimestamp;
            const currentTimestamp = maybeFn ? maybeFn(filePath) : undefined;
            timestamp = currentTimestamp || snapshot.timestamp;
          } catch {
            // If the method doesn't exist or throws, fall back to snapshot timestamp
            timestamp = snapshot.timestamp;
          }
        }

        try {
          const info = this.rollbackManager.getVersionInfo(filePath);
          if (info) {
            versionInfo = info;
          }
        } catch {
          // Method might not exist, use defaults
        }

        try {
          canStepBack = this.rollbackManager.canStepBack(filePath);
        } catch {
          // Method might not exist, use default
        }

        try {
          canStepForward = this.rollbackManager.canStepForward(filePath);
        } catch {
          // Method might not exist, use default
        }

        return {
          filePath,
          timestamp, // NOW THIS WILL UPDATE WHEN YOU STEP BACK/FORWARD!
          versionInfo,
          canStepBack,
          canStepForward,
        };
      });

      webview.postMessage({
        type: 'modifiedFilesResponse',
        files: filesWithSnapshots,
      });
    } catch (error) {
      console.error('Error in _handleGetModifiedFiles:', error);
      // Send empty array on error
      webview.postMessage({
        type: 'modifiedFilesResponse',
        files: [],
      });
    }
  }

  private async _handleRevertSingleFile(filePath: string): Promise<void> {
    const success = await this.rollbackManager.rollbackFile(filePath, false);

    const fileName = filePath.split(/[\\/]/).pop() || filePath;

    if (success) {
      realTimeNotifications.infoRevertSingleFileSuccess(fileName);
    } else {
      realTimeNotifications.errorFailedRevertSingleFile(fileName);
    }

    // Refresh the file list in the webview
    if (this._view) {
      await this._handleGetModifiedFiles(this._view.webview);
    }
  }

  private async _handleShowFileDiff(filePath: string): Promise<void> {
    const snapshot = this.rollbackManager.getSnapshot(filePath);

    const fileName = filePath.split(/[\\/]/).pop() || 'file';

    if (!snapshot) {
      realTimeNotifications.errorBackupNotFound(fileName);
      return;
    }

    try {
      // Create URIs for the diff view
      const originalUri = vscode.Uri.parse(`self-healing-original:${filePath}`);
      const currentUri = vscode.Uri.file(filePath);

      // Register a temporary text document content provider for the original content
      const provider = new (class implements vscode.TextDocumentContentProvider {
        provideTextDocumentContent(): string {
          return snapshot.originalContent;
        }
      })();

      const registration = vscode.workspace.registerTextDocumentContentProvider(
        'self-healing-original',
        provider,
      );

      // Open the diff view
      await vscode.commands.executeCommand(
        'vscode.diff',
        originalUri,
        currentUri,
        `${fileName} (Original ↔ Current)`,
      );

      // Clean up the provider after a delay
      setTimeout(() => registration.dispose(), 1000);
    } catch (error) {
      realTimeNotifications.errorShowDiffFailed(
        fileName,
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  private async _handleRequestNewFix(filePath: string): Promise<void> {
    if (!this.healingProcessManager.hasPluginRunSuccesfully()) {
      //remove old fixes if plugin has not been started yet
      await this.newFixManager.clearAllFixes();
      realTimeNotifications.errorPluginNotStarted();
      return;
    }

    const success = await this.newFixManager.requestNewFix(filePath);

    const fileName = filePath.split(/[\\/]/).pop() || filePath;

    if (success) {
      realTimeNotifications.infoNewFixApplied(fileName);
    } else {
      realTimeNotifications.errorFailedNewFixRequest(fileName);
    }

    const fileToRun = this.healingProcessManager.getLastRunFilePath();

    if (!fileToRun) {
      realTimeNotifications.errorPreviouslyRunnedFileNotFound();
      return;
    } else {
      // Restart the healing process to pick up the new fix
      this.healingProcessManager.stop(true);
      const uri = vscode.Uri.file(fileToRun);
      await vscode.workspace.openTextDocument(uri);
      await vscode.window.showTextDocument(uri);
      await this.healingProcessManager.start(true);
    }
  }

  private async _handleClearFixesSnapshots(filePath: string): Promise<void> {
    const success = await this.newFixManager.clearFixesForFile(filePath);

    const fileName = filePath.split(/[\\/]/).pop() || filePath;

    if (success) {
      realTimeNotifications.infoSnapshotsCleared(fileName);
    } else {
      realTimeNotifications.errorFailedClearingSnapshots(fileName);
    }
  }

  private async _handleClearAllHistory(): Promise<void> {
    const modifiedFilesCount = this.rollbackManager.getModifiedFilesCount();

    if (modifiedFilesCount === 0) {
      vscode.window.showInformationMessage('No version history to clear');
      return;
    }

    const choice = await vscode.window.showWarningMessage(
      `Clear all version history for ${modifiedFilesCount} file(s)? This action cannot be undone. Files will remain in their current state, but you will lose the ability to rollback changes.`,
      { modal: true },
      'Clear History',
    );

    if (choice === 'Clear History') {
      try {
        await this.rollbackManager.clearAllHistory();
        vscode.window.showInformationMessage(
          `Successfully cleared version history for ${modifiedFilesCount} file(s)`,
        );

        // Refresh the file list in the webview
        if (this._view) {
          await this._handleGetModifiedFiles(this._view.webview);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        vscode.window.showErrorMessage(`Failed to clear history: ${message}`);
      }
    }
  }

  private _getHtmlContent(
    webview: vscode.Webview,
    existingConfig?: PluginConfiguration,
    licensingConfig?: LicensingWebviewConfig,
  ): string {
    const nonce = this._generateNonce();
    const defaultLlm = createDefaultLlmConfiguration();
    const defaultActive = defaultLlm.providers[defaultLlm.activeProvider];
    const incomingConfig = existingConfig || {
      apiKey: '',
      maxIterations: defaultActive.maxIterations,
      maxTimeout: defaultActive.maxTimeout,
      captureRuntimeInputs: true,
      llm: defaultLlm,
      logLevels: {
        showDebug: true,
        showInfo: true,
        showWarn: true,
        showError: true,
      },
    };
    const mergedLlm = mergeLlmConfiguration(incomingConfig.llm);
    const activeProviderConfig = mergedLlm.providers[mergedLlm.activeProvider];
    const config: PluginConfiguration = {
      ...incomingConfig,
      apiKey: incomingConfig.apiKey ?? activeProviderConfig.apiKey,
      maxIterations: incomingConfig.maxIterations ?? activeProviderConfig.maxIterations,
      maxTimeout: incomingConfig.maxTimeout ?? activeProviderConfig.maxTimeout,
      llm: mergedLlm,
    };
    const licensing: LicensingWebviewConfig = licensingConfig ?? {
      enabled: false,
      validationUrl: '',
      timeoutSeconds: 8,
      cacheTtlSeconds: 3600,
      allowCachedLicenseWhenOffline: true,
      failOpen: false,
      licenseKey: '',
    };

    const styleResetUri = webview.asWebviewUri(
      vscode.Uri.file(
        this._extensionUri.fsPath + '/node_modules/@vscode/codicons/dist/codicon.css',
      ),
    );

    return `<!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; font-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
                <link href="${styleResetUri}" rel="stylesheet">
                <title>Plugin Configuration</title>
                <style>${this._getStyles()}</style>
            </head>
            <body>
                ${this._getFormHtml(config, licensing)}
                <script nonce="${nonce}">${this._getScript(config, licensing)}</script>
            </body>
            </html>`;
  }

  private _getStyles(): string {
    return `
      body {
          padding: 10px;
          color: var(--vscode-foreground);
          font-family: var(--vscode-font-family);
          font-size: var(--vscode-font-size);
      }

      .form-group {
          margin-bottom: 16px;
      }

      .provider-field.hidden {
          display: none;
      }

      label {
          display: block;
          margin-bottom: 4px;
          font-weight: 600;
          color: var(--vscode-foreground);
      }

      input,
      select,
      textarea {
          width: 100%;
          padding: 6px 8px;
          background: var(--vscode-input-background);
          color: var(--vscode-input-foreground);
          border: 1px solid var(--vscode-input-border);
          border-radius: 2px;
          box-sizing: border-box;
      }

      input:focus,
      select:focus,
      textarea:focus {
          outline: 1px solid var(--vscode-focusBorder);
          outline-offset: -1px;
      }

      .helper-text {
          font-size: 12px;
          color: var(--vscode-descriptionForeground);
          margin-top: 4px;
      }

      .error-message {
          color: var(--vscode-errorForeground);
          font-size: 12px;
          margin-top: 4px;
          display: none;
      }

      .error-message.visible {
          display: block;
      }

      button {
          padding: 8px 14px;
          background: var(--vscode-button-background);
          color: var(--vscode-button-foreground);
          border: none;
          border-radius: 2px;
          cursor: pointer;
          width: 100%;
          font-size: 13px;
          font-weight: 500;
          margin-bottom: 8px;
      }

      button:hover {
          background: var(--vscode-button-hoverBackground);
      }

      button.secondary {
          background: var(--vscode-button-secondaryBackground);
          color: var(--vscode-button-secondaryForeground);
      }

      button.secondary:hover {
          background: var(--vscode-button-secondaryHoverBackground);
      }

      .section-title {
          font-size: 14px;
          font-weight: 600;
          margin-bottom: 12px;
          color: var(--vscode-foreground);
      }

      .section-divider {
          height: 1px;
          background: var(--vscode-widget-border);
          margin: 24px 0;
      }

      .button-group {
          margin-top: 16px;
      }

      .checkbox-label {
          display: flex;
          align-items: center;
          cursor: pointer;
          font-weight: normal;
      }

      .checkbox-label input[type="checkbox"] {
          width: auto;
          margin-right: 8px;
          cursor: pointer;
      }

      .checkbox-label span {
          flex: 1;
      }

      /* Collapsible section styles */
      .collapsible-section {
          border: 1px solid var(--vscode-widget-border);
          border-radius: 4px;
          margin-bottom: 12px;
          overflow: hidden;
      }

      .section-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 10px 12px;
          background: var(--vscode-sideBar-background);
          cursor: pointer;
          user-select: none;
      }

      .section-header:hover {
          background: var(--vscode-list-hoverBackground);
      }

      .section-header-title {
          font-size: 13px;
          font-weight: 600;
          color: var(--vscode-foreground);
          display: flex;
          align-items: center;
          gap: 6px;
      }

      .section-chevron {
          font-size: 16px;
          transition: transform 0.2s ease;
          color: var(--vscode-foreground);
      }

      .section-chevron.collapsed {
          transform: rotate(-90deg);
      }

      .section-content {
          padding: 12px;
          background: var(--vscode-editor-background);
          max-height: 2000px;
          overflow: hidden;
          transition: max-height 0.3s ease, padding 0.3s ease;
      }

      .section-content.collapsed {
          max-height: 0;
          padding: 0 12px;
      }

      /* File changes styles */
      .file-list {
          list-style: none;
          padding: 0;
          margin: 0;
      }

      .file-item {
          display: flex;
          align-items: center;
          padding: 6px 8px;
          border-radius: 3px;
          margin-bottom: 4px;
          background: var(--vscode-list-inactiveSelectionBackground);
      }

      .file-item:hover {
          background: var(--vscode-list-hoverBackground);
      }

      .file-name {
          flex: 1;
          cursor: pointer;
          font-size: 13px;
          color: var(--vscode-foreground);
          display: flex;
          align-items: center;
          gap: 6px;
      }

      .file-name:hover {
          text-decoration: underline;
      }

      .file-actions {
          display: flex;
          gap: 4px;
          align-items: center;
      }

      .file-action-btn {
          background: var(--vscode-button-secondaryBackground);
          border: 1px solid var(--vscode-button-border);
          padding: 6px 8px;
          cursor: pointer;
          color: var(--vscode-button-secondaryForeground);
          width: auto;
          margin-bottom: 0;
          border-radius: 3px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 28px;
          min-height: 28px;
      }

      .file-action-btn:hover {
          background: var(--vscode-button-secondaryHoverBackground);
      }

      .file-action-btn .codicon {
          font-size: 16px;
      }

      .file-timestamp {
          font-size: 11px;
          color: var(--vscode-descriptionForeground);
          margin-left: 8px;
      }

      .no-files-message {
          text-align: center;
          padding: 16px;
          color: var(--vscode-descriptionForeground);
      }

      .file-changes-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 12px;
      }

      .file-changes-actions {
          display: flex;
          gap: 8px;
      }

      .file-changes-actions button {
          padding: 6px 12px;
          font-size: 12px;
          margin-bottom: 0;
          white-space: nowrap;
          min-width: auto;
      }

      /* Modal styles */
      .modal-overlay {
          display: none;
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(0, 0, 0, 0.6);
          z-index: 1000;
          align-items: flex-start;
          justify-content: center;
          padding-top: 80px;
      }

      .modal-overlay.show {
          display: flex;
      }

      .modal-content {
          background: var(--vscode-editor-background);
          border: 1px solid var(--vscode-widget-border);
          border-radius: 4px;
          padding: 16px;
          min-width: 250px;
          max-width: 90%;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
      }

      .modal-title {
          font-size: 14px;
          font-weight: 600;
          margin-bottom: 8px;
          color: var(--vscode-foreground);
      }

      .modal-message {
          margin-bottom: 16px;
          color: var(--vscode-foreground);
          line-height: 1.4;
          font-size: 13px;
      }

      .modal-buttons {
          display: flex;
          gap: 8px;
      }

      .modal-buttons button {
          flex: 1;
          margin-bottom: 0;
      }

      /* Version control styles */
      .version-controls {
          display: flex;
          align-items: center;
          gap: 2px;
          margin-right: 8px;
          border: 1px solid var(--vscode-button-border);
          border-radius: 3px;
          padding: 2px;
          background: var(--vscode-editor-background);
      }

      .version-info {
          font-size: 10px;
          color: var(--vscode-descriptionForeground);
          margin: 0 4px;
          min-width: 28px;
          text-align: center;
          white-space: nowrap;
          font-weight: 500;
      }

      .version-btn {
          background: var(--vscode-button-secondaryBackground);
          border: 1px solid var(--vscode-button-border);
          padding: 2px;
          cursor: pointer;
          color: var(--vscode-button-secondaryForeground);
          width: 20px;
          height: 20px;
          margin-bottom: 0;
          border-radius: 2px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
      }

      .version-btn:hover:not(:disabled) {
          background: var(--vscode-button-secondaryHoverBackground);
      }

      .version-btn:disabled {
          opacity: 0.3;
          cursor: not-allowed;
          background: var(--vscode-button-secondaryBackground);
      }

      .version-btn .codicon {
          font-size: 12px;
      }
  `;
  }

  private _getFormHtml(
    config: PluginConfiguration,
    licensingConfig: LicensingWebviewConfig,
  ): string {
    const llmConfig = mergeLlmConfiguration(config.llm);
    const activeProvider = llmConfig.activeProvider;
    const activeProviderConfig = llmConfig.providers[activeProvider];
    const providerOptions = SUPPORTED_LLM_PROVIDERS.map((provider) => {
      const selected = provider === activeProvider ? 'selected' : '';
      return `<option value="${provider}" ${selected}>${getLlmProviderDisplayName(provider)}</option>`;
    }).join('');

    return `
    <!-- File Changes Section -->
    <div class="collapsible-section">
        <div class="section-header" data-section="fileChanges">
            <div class="section-header-title">
                <span class="codicon codicon-file-code"></span>
                File Changes
            </div>
            <span class="section-chevron">▼</span>
        </div>
        <div class="section-content" id="fileChangesContent">
            <div id="fileChangesContainer">
                <div class="helper-text">Modified files will appear here after fixes are applied.</div>
            </div>
        </div>
    </div>

    <!-- Logs Settings Section -->
    <div class="collapsible-section">
        <div class="section-header" data-section="logs">
            <div class="section-header-title">
                <span class="codicon codicon-output"></span>
                Logs Settings
            </div>
            <span class="section-chevron collapsed">▼</span>
        </div>
        <div class="section-content collapsed" id="logsContent">
            <div class="helper-text" style="margin-bottom: 12px;">Select which log levels to display in the output</div>

            <div class="form-group">
                <label class="checkbox-label">
                    <input type="checkbox" id="showDebug" name="showDebug" ${config.logLevels.showDebug ? 'checked' : ''}>
                    <span>DEBUG logs</span>
                </label>
                <div class="helper-text">Very verbose logging (LLM prompts, detailed state)</div>
            </div>

            <div class="form-group">
                <label class="checkbox-label">
                    <input type="checkbox" id="showInfo" name="showInfo" ${config.logLevels.showInfo ? 'checked' : ''}>
                    <span>INFO logs</span>
                </label>
                <div class="helper-text">Normal operation logs (recommended)</div>
            </div>

            <div class="form-group">
                <label class="checkbox-label">
                    <input type="checkbox" id="showWarn" name="showWarn" ${config.logLevels.showWarn ? 'checked' : ''}>
                    <span>WARN logs</span>
                </label>
                <div class="helper-text">Warning messages</div>
            </div>

            <div class="form-group">
                <label class="checkbox-label">
                    <input type="checkbox" id="showError" name="showError" ${config.logLevels.showError ? 'checked' : ''}>
                    <span>ERROR logs</span>
                </label>
                <div class="helper-text">Error messages (always recommended)</div>
            </div>
        </div>
    </div>

    <!-- Configuration Settings Section -->
    <div class="collapsible-section">
        <div class="section-header" data-section="configuration">
            <div class="section-header-title">
                <span class="codicon codicon-settings-gear"></span>
                Configuration Settings
            </div>
            <span class="section-chevron collapsed">▼</span>
        </div>
        <div class="section-content collapsed" id="configurationContent">
            <form id="configForm">
                <div class="form-group">
                    <label for="llmProvider">LLM Provider</label>
                    <select id="llmProvider" name="llmProvider">
                        ${providerOptions}
                    </select>
                    <div class="helper-text">Only one provider is used at a time for each healing run.</div>
                    <div class="error-message" id="providerError"></div>
                </div>

                <div class="form-group">
                    <label for="model">Model</label>
                    <select id="model" name="model"></select>
                    <input
                        type="text"
                        id="customModel"
                        name="customModel"
                        value=""
                        placeholder="Enter custom model id"
                        style="margin-top: 8px; display: none;"
                    />
                    <div class="helper-text">Choose one of the available models for the selected provider, or use custom.</div>
                    <div class="error-message" id="modelError"></div>
                </div>

                <div class="form-group">
                    <label for="apiKey">API Key (Optional)</label>
                    <input
                        type="password"
                        id="apiKey"
                        name="apiKey"
                        placeholder="${
                          activeProviderConfig.apiKey
                            ? '••••••••••••'
                            : 'Enter your API key or leave empty'
                        }"
                        value="${activeProviderConfig.apiKey ?? ''}"
                    />
                    <div class="helper-text">Leave empty to remove. Stored securely using VS Code's encrypted storage</div>
                    <div class="error-message" id="apiKeyError"></div>
                </div>

                <div class="form-group provider-field" data-visible-for="openai,anthropic,cohere,mistral,azure-openai,openai-compatible">
                    <label for="baseUrl">Base URL (Provider-specific)</label>
                    <input
                        type="text"
                        id="baseUrl"
                        name="baseUrl"
                        value="${activeProviderConfig.baseUrl ?? ''}"
                        placeholder="https://api.vendor.com/v1"
                    />
                    <div class="helper-text">Visible only for providers that support configurable endpoints.</div>
                    <div class="error-message" id="baseUrlError"></div>
                </div>

                <div class="form-group provider-field" data-visible-for="azure-openai">
                    <label for="deployment">Deployment (Azure OpenAI)</label>
                    <input
                        type="text"
                        id="deployment"
                        name="deployment"
                        value="${activeProviderConfig.deployment ?? ''}"
                        placeholder="your-deployment-name"
                    />
                    <div class="helper-text">Required only for Azure OpenAI.</div>
                    <div class="error-message" id="deploymentError"></div>
                </div>

                <div class="form-group provider-field" data-visible-for="azure-openai,anthropic">
                    <label for="apiVersion">API Version (Azure/Anthropic)</label>
                    <input
                        type="text"
                        id="apiVersion"
                        name="apiVersion"
                        value="${activeProviderConfig.apiVersion ?? ''}"
                        placeholder="2024-10-21"
                    />
                    <div class="helper-text">Required for Azure OpenAI. Optional override for Anthropic.</div>
                    <div class="error-message" id="apiVersionError"></div>
                </div>

                <div class="form-group provider-field" data-visible-for="openai,openai-compatible">
                    <label for="organization">Organization (OpenAI)</label>
                    <input
                        type="text"
                        id="organization"
                        name="organization"
                        value="${activeProviderConfig.organization ?? ''}"
                        placeholder="org_xxx"
                    />
                    <div class="helper-text">Optional. Used by OpenAI-compatible endpoints supporting org scoping.</div>
                </div>

                <div class="form-group provider-field" data-visible-for="openai,openai-compatible">
                    <label for="project">Project (OpenAI)</label>
                    <input
                        type="text"
                        id="project"
                        name="project"
                        value="${activeProviderConfig.project ?? ''}"
                        placeholder="proj_xxx"
                    />
                    <div class="helper-text">Optional. Used by OpenAI-compatible endpoints supporting project scoping.</div>
                </div>

                <div class="form-group">
                    <label for="temperature">Temperature (Optional)</label>
                    <input
                        type="number"
                        id="temperature"
                        name="temperature"
                        value="${
                          typeof activeProviderConfig.temperature === 'number'
                            ? activeProviderConfig.temperature
                            : ''
                        }"
                        step="0.1"
                    />
                </div>

                <div class="form-group">
                    <label for="maxTokens">Max Tokens (Optional)</label>
                    <input
                        type="number"
                        id="maxTokens"
                        name="maxTokens"
                        value="${
                          typeof activeProviderConfig.maxTokens === 'number'
                            ? activeProviderConfig.maxTokens
                            : ''
                        }"
                        min="1"
                    />
                </div>

                <div class="form-group">
                    <label for="maxIterations">Max Iterations</label>
                    <input
                        type="number"
                        id="maxIterations"
                        name="maxIterations"
                        value="${activeProviderConfig.maxIterations ?? config.maxIterations}"
                        min="1"
                        max="100"
                        required
                    />
                    <div class="helper-text">Number of iterations (1-100)</div>
                    <div class="error-message" id="maxIterationsError"></div>
                </div>

                <div class="form-group">
                    <label for="maxTimeout">Max Timeout (s)</label>
                    <input
                        type="number"
                        id="maxTimeout"
                        name="maxTimeout"
                        value="${activeProviderConfig.maxTimeout ?? config.maxTimeout}"
                        min="1"
                        max="1800"
                        required
                    />
                    <div class="helper-text">Timeout in seconds (60-1800)</div>
                    <div class="error-message" id="maxTimeoutError"></div>
                </div>

                <div class="form-group">
                  <label class="checkbox-label">
                    <input type="checkbox" id="captureRuntimeInputs" name="captureRuntimeInputs"
                      ${config.captureRuntimeInputs ? 'checked' : ''}>
                    <span>Include function inputs in LLM prompt</span>
                  </label>
                  <div class="helper-text">Captures the crashing function's arguments and sends them to the LLM.</div>
                </div>

                <div class="section-divider"></div>
                <div class="section-title">Licensing</div>

                <div class="form-group">
                    <label class="checkbox-label">
                        <input type="checkbox" id="licensingEnabled" name="licensingEnabled" ${
                          licensingConfig.enabled ? 'checked' : ''
                        }>
                        <span>Enable subscription validation before each run</span>
                    </label>
                </div>

                <div class="form-group">
                    <label for="licenseKey">License Key</label>
                    <input
                        type="password"
                        id="licenseKey"
                        name="licenseKey"
                        value="${licensingConfig.licenseKey ?? ''}"
                        placeholder="${
                          licensingConfig.licenseKey ? '••••••••••••' : 'Enter your license key'
                        }"
                    />
                    <div class="helper-text">Stored securely using VS Code secret storage.</div>
                    <div class="error-message" id="licenseKeyError"></div>
                </div>

                <div class="form-group">
                    <label for="licensingValidationUrl">Licensing Validation URL</label>
                    <input
                        type="text"
                        id="licensingValidationUrl"
                        name="licensingValidationUrl"
                        value="${licensingConfig.validationUrl ?? ''}"
                        placeholder="https://your-domain.com/api/license/validate"
                    />
                    <div class="helper-text">Endpoint called before each self-healing run.</div>
                    <div class="error-message" id="licensingValidationUrlError"></div>
                </div>

                <div class="form-group">
                    <label for="licensingTimeoutSeconds">Licensing Timeout (s)</label>
                    <input
                        type="number"
                        id="licensingTimeoutSeconds"
                        name="licensingTimeoutSeconds"
                        min="1"
                        max="120"
                        value="${licensingConfig.timeoutSeconds}"
                    />
                    <div class="error-message" id="licensingTimeoutSecondsError"></div>
                </div>

                <div class="form-group">
                    <label for="licensingCacheTtlSeconds">License Cache TTL (s)</label>
                    <input
                        type="number"
                        id="licensingCacheTtlSeconds"
                        name="licensingCacheTtlSeconds"
                        min="30"
                        max="604800"
                        value="${licensingConfig.cacheTtlSeconds}"
                    />
                    <div class="error-message" id="licensingCacheTtlSecondsError"></div>
                </div>

                <div class="form-group">
                    <label class="checkbox-label">
                        <input
                            type="checkbox"
                            id="licensingAllowCachedWhenOffline"
                            name="licensingAllowCachedWhenOffline"
                            ${licensingConfig.allowCachedLicenseWhenOffline ? 'checked' : ''}
                        >
                        <span>Allow cached active license when offline</span>
                    </label>
                </div>

                <div class="form-group">
                    <label class="checkbox-label">
                        <input type="checkbox" id="licensingFailOpen" name="licensingFailOpen" ${
                          licensingConfig.failOpen ? 'checked' : ''
                        }>
                        <span>Fail-open when licensing endpoint is unreachable</span>
                    </label>
                </div>

                <div class="button-group">
                    <button type="button" class="secondary" id="verifyLicenseBtn">Verify License</button>
                    <button type="submit">Save Configuration</button>
                    <button type="button" class="secondary" id="clearBtn">Clear Configuration</button>
                </div>
            </form>
        </div>
    </div>

    <!-- Custom Modal -->
    <div id="confirmModal" class="modal-overlay">
        <div class="modal-content">
            <div class="modal-title" id="modalTitle">Confirm Action</div>
            <div class="modal-message" id="modalMessage">Are you sure?</div>
            <div class="modal-buttons">
                <button type="button" class="secondary" id="modalCancel">Cancel</button>
                <button type="button" id="modalConfirm">Confirm</button>
            </div>
        </div>
    </div>
  `;
  }

  private _getScript(
    config?: PluginConfiguration,
    licensingConfig?: LicensingWebviewConfig,
  ): string {
    const defaultLlm = createDefaultLlmConfiguration();
    const effectiveConfig = config ?? {
      apiKey: '',
      maxIterations: defaultLlm.providers[defaultLlm.activeProvider].maxIterations,
      maxTimeout: defaultLlm.providers[defaultLlm.activeProvider].maxTimeout,
      captureRuntimeInputs: true,
      llm: defaultLlm,
      logLevels: {
        showDebug: true,
        showInfo: true,
        showWarn: true,
        showError: true,
      },
    };
    const llmConfig = mergeLlmConfiguration(effectiveConfig.llm);
    const serializedProviders = JSON.stringify(llmConfig.providers).replace(/</g, '\\u003c');
    const serializedProviderDefaults = JSON.stringify(createDefaultLlmConfiguration().providers).replace(
      /</g,
      '\\u003c',
    );
    const serializedProviderModelOptions = JSON.stringify(AVAILABLE_MODELS_BY_PROVIDER).replace(
      /</g,
      '\\u003c',
    );
    const effectiveLicensingConfig: LicensingWebviewConfig = licensingConfig ?? {
      enabled: false,
      validationUrl: '',
      timeoutSeconds: 8,
      cacheTtlSeconds: 3600,
      allowCachedLicenseWhenOffline: true,
      failOpen: false,
      licenseKey: '',
    };
    const serializedLicensingConfig = JSON.stringify(effectiveLicensingConfig).replace(
      /</g,
      '\\u003c',
    );

    return `
    const vscode = acquireVsCodeApi();
    const form = document.getElementById('configForm');
    const clearBtn = document.getElementById('clearBtn');
    const verifyLicenseBtn = document.getElementById('verifyLicenseBtn');
    const llmProviderSelect = document.getElementById('llmProvider');
    const modelSelect = document.getElementById('model');
    const customModelInput = document.getElementById('customModel');
    const confirmModal = document.getElementById('confirmModal');
    const modalTitle = document.getElementById('modalTitle');
    const modalMessage = document.getElementById('modalMessage');
    const modalConfirm = document.getElementById('modalConfirm');
    const modalCancel = document.getElementById('modalCancel');
    const fileChangesContainer = document.getElementById('fileChangesContainer');
    const providerConfigs = ${serializedProviders};
    const providerDefaults = ${serializedProviderDefaults};
    const providerModelOptions = ${serializedProviderModelOptions};
    const licensingConfig = ${serializedLicensingConfig};

    let currentAction = null;
    let currentProvider = '${llmConfig.activeProvider}';

    // Collapsible section functionality
    const sectionHeaders = document.querySelectorAll('.section-header');
    sectionHeaders.forEach(header => {
        header.addEventListener('click', () => {
            const section = header.getAttribute('data-section');
            const content = header.nextElementSibling;
            const chevron = header.querySelector('.section-chevron');

            // Toggle collapsed state
            if (content.classList.contains('collapsed')) {
                content.classList.remove('collapsed');
                chevron.classList.remove('collapsed');
            } else {
                content.classList.add('collapsed');
                chevron.classList.add('collapsed');
            }
        });
    });

    function showConfirmModal(title, message, action) {
        modalTitle.textContent = title;
        modalMessage.textContent = message;
        currentAction = action;
        confirmModal.classList.add('show');
    }

    function hideConfirmModal() {
        confirmModal.classList.remove('show');
        currentAction = null;
    }

    modalConfirm.addEventListener('click', () => {
        if (currentAction) {
            currentAction();
        }
        hideConfirmModal();
    });

    modalCancel.addEventListener('click', () => {
        hideConfirmModal();
    });

    // Close modal when clicking outside
    confirmModal.addEventListener('click', (e) => {
        if (e.target === confirmModal) {
            hideConfirmModal();
        }
    });

    // Log level checkboxes - save immediately on change
    const logLevelCheckboxes = ['showDebug', 'showInfo', 'showWarn', 'showError'];
    logLevelCheckboxes.forEach(checkboxId => {
        const checkbox = document.getElementById(checkboxId);
        if (checkbox) {
            checkbox.addEventListener('change', () => {
                const logLevels = {
                    showDebug: document.getElementById('showDebug').checked,
                    showInfo: document.getElementById('showInfo').checked,
                    showWarn: document.getElementById('showWarn').checked,
                    showError: document.getElementById('showError').checked
                };

                vscode.postMessage({
                    type: 'logLevelChanged',
                    logLevels
                });
            });
        }
    });

    function getText(id) {
        const el = document.getElementById(id);
        return el ? el.value : '';
    }

    function parseOptionalNumber(id) {
        const value = getText(id);
        if (!value || value.trim().length === 0) {
            return undefined;
        }
        const parsed = Number(value);
        return Number.isNaN(parsed) ? undefined : parsed;
    }

    function setCustomModelVisibility(visible) {
        if (!customModelInput) return;
        customModelInput.style.display = visible ? 'block' : 'none';
    }

    function getSelectedModelValue() {
        if (!modelSelect) return '';
        if (modelSelect.value === '__custom__') {
            return getText('customModel').trim();
        }
        return modelSelect.value ? modelSelect.value.trim() : '';
    }

    function renderModelOptions(provider, preferredModel) {
        if (!modelSelect) return;
        const knownModels = Array.isArray(providerModelOptions[provider])
            ? providerModelOptions[provider]
            : [];

        const currentModel = (preferredModel || '').trim();
        const options = [...knownModels];
        const hasKnownValue = currentModel.length > 0 && options.includes(currentModel);

        if (!hasKnownValue && currentModel.length > 0) {
            options.push(currentModel);
        }

        modelSelect.innerHTML = options
            .map(model => \`<option value="\${model}">\${model}</option>\`)
            .join('');
        modelSelect.insertAdjacentHTML(
            'beforeend',
            '<option value="__custom__">Custom model...</option>'
        );

        if (hasKnownValue) {
            modelSelect.value = currentModel;
            setCustomModelVisibility(false);
            if (customModelInput) customModelInput.value = '';
        } else if (currentModel.length > 0) {
            modelSelect.value = '__custom__';
            if (customModelInput) customModelInput.value = currentModel;
            setCustomModelVisibility(true);
        } else {
            modelSelect.value = options.length > 0 ? options[0] : '__custom__';
            setCustomModelVisibility(modelSelect.value === '__custom__');
            if (customModelInput) customModelInput.value = '';
        }
    }

    function updateProviderSpecificFields(provider) {
        document.querySelectorAll('.provider-field').forEach(field => {
            const attr = field.getAttribute('data-visible-for') || '';
            const providers = attr.split(',').map(p => p.trim()).filter(Boolean);
            const visible = providers.includes(provider);
            field.classList.toggle('hidden', !visible);
        });
    }

    function saveCurrentProviderDraft(providerOverride) {
        const selected = providerOverride || (llmProviderSelect ? llmProviderSelect.value : currentProvider);
        providerConfigs[selected] = {
            ...(providerDefaults[selected] || {}),
            ...(providerConfigs[selected] || {}),
            provider: selected,
            apiKey: getText('apiKey').trim(),
            model: getSelectedModelValue(),
            baseUrl: getText('baseUrl').trim(),
            deployment: getText('deployment').trim(),
            apiVersion: getText('apiVersion').trim(),
            organization: getText('organization').trim(),
            project: getText('project').trim(),
            temperature: parseOptionalNumber('temperature'),
            maxTokens: parseOptionalNumber('maxTokens'),
            maxIterations: parseOptionalNumber('maxIterations'),
            maxTimeout: parseOptionalNumber('maxTimeout')
        };
    }

    function loadProviderDraft(provider) {
        const providerConfig = {
            ...(providerDefaults[provider] || {}),
            ...(providerConfigs[provider] || {})
        };

        document.getElementById('apiKey').value = providerConfig.apiKey || '';
        renderModelOptions(provider, providerConfig.model || '');
        document.getElementById('baseUrl').value = providerConfig.baseUrl || '';
        document.getElementById('deployment').value = providerConfig.deployment || '';
        document.getElementById('apiVersion').value = providerConfig.apiVersion || '';
        document.getElementById('organization').value = providerConfig.organization || '';
        document.getElementById('project').value = providerConfig.project || '';
        document.getElementById('temperature').value =
            providerConfig.temperature === undefined ? '' : String(providerConfig.temperature);
        document.getElementById('maxTokens').value =
            providerConfig.maxTokens === undefined ? '' : String(providerConfig.maxTokens);
        document.getElementById('maxIterations').value =
            providerConfig.maxIterations === undefined ? '' : String(providerConfig.maxIterations);
        document.getElementById('maxTimeout').value =
            providerConfig.maxTimeout === undefined ? '' : String(providerConfig.maxTimeout);
        updateProviderSpecificFields(provider);
    }

    if (llmProviderSelect) {
        loadProviderDraft(currentProvider);
        llmProviderSelect.addEventListener('change', () => {
            const previousProvider = currentProvider;
            saveCurrentProviderDraft(previousProvider);
            currentProvider = llmProviderSelect.value;
            loadProviderDraft(currentProvider);
        });
    } else {
        loadProviderDraft(currentProvider);
    }

    if (modelSelect) {
        modelSelect.addEventListener('change', () => {
            setCustomModelVisibility(modelSelect.value === '__custom__');
        });
    }

    form.addEventListener('submit', (e) => {
        e.preventDefault();
        saveCurrentProviderDraft();
        const selectedProvider = llmProviderSelect ? llmProviderSelect.value : currentProvider;

        const config = {
            selectedProvider,
            apiKey: getText('apiKey').trim(),
            model: getSelectedModelValue(),
            baseUrl: getText('baseUrl').trim(),
            deployment: getText('deployment').trim(),
            apiVersion: getText('apiVersion').trim(),
            organization: getText('organization').trim(),
            project: getText('project').trim(),
            temperature: parseOptionalNumber('temperature'),
            maxTokens: parseOptionalNumber('maxTokens'),
            maxIterations: parseInt(getText('maxIterations')),
            maxTimeout: parseInt(getText('maxTimeout')),
            captureRuntimeInputs: document.getElementById('captureRuntimeInputs').checked,
            licensingEnabled: document.getElementById('licensingEnabled').checked,
            licensingValidationUrl: getText('licensingValidationUrl').trim(),
            licensingTimeoutSeconds: parseInt(getText('licensingTimeoutSeconds')),
            licensingCacheTtlSeconds: parseInt(getText('licensingCacheTtlSeconds')),
            licensingAllowCachedWhenOffline: document.getElementById('licensingAllowCachedWhenOffline').checked,
            licensingFailOpen: document.getElementById('licensingFailOpen').checked,
            licenseKey: getText('licenseKey')
        };

        vscode.postMessage({
            type: 'validate',
            config
        });
    });
    
    clearBtn.addEventListener('click', () => {
        vscode.postMessage({
            type: 'requestClearConfig'
        });
    });

    if (verifyLicenseBtn) {
        verifyLicenseBtn.addEventListener('click', () => {
            const config = {
                licensingEnabled: document.getElementById('licensingEnabled').checked,
                licensingValidationUrl: getText('licensingValidationUrl').trim(),
                licensingTimeoutSeconds: parseInt(getText('licensingTimeoutSeconds')),
                licensingCacheTtlSeconds: parseInt(getText('licensingCacheTtlSeconds')),
                licensingAllowCachedWhenOffline: document.getElementById('licensingAllowCachedWhenOffline').checked,
                licensingFailOpen: document.getElementById('licensingFailOpen').checked,
                licenseKey: getText('licenseKey')
            };

            vscode.postMessage({
                type: 'verifyLicense',
                config
            });
        });
    }

    // File changes functionality
    function renderFileChanges(files) {
        if (!files || files.length === 0) {
            fileChangesContainer.innerHTML = '<div class="no-files-message">No modified files</div>';
            return;
        }

        const header = \`
            <div class="file-changes-header">
                <span>\${files.length} file(s) modified</span>
                <div class="file-changes-actions">
                    <button type="button" id="clearHistoryBtn" class="secondary" style="background: var(--vscode-statusBarItem-warningBackground); color: var(--vscode-statusBarItem-warningForeground);">
                        <span class="codicon codicon-trash"></span> Clear History
                    </button>
                    <button type="button" id="revertAllBtn" class="secondary">
                        <span class="codicon codicon-discard"></span> Revert All
                    </button>
                </div>
            </div>
        \`;

        const fileList = files.map(file => {
            const fileName = file.filePath.split(/[\\\\/]/).pop();
            const timestamp = new Date(file.timestamp).toLocaleString();
            const vInfo = file.versionInfo || { current: 0, total: 1 };

            return \`
                <div class="file-item">
                    <div class="file-name" data-filepath="\${file.filePath}">
                        <div style="display: flex; flex-direction: column; gap: 2px;">
                            <div style="display: flex; align-items: center; gap: 6px;">
                                <span class="codicon codicon-file"></span>
                                <span>\${fileName}</span>
                            </div>
                            <span class="file-timestamp" style="margin-left: 22px;">\${timestamp}</span>
                        </div>
                    </div>
                    <div class="file-actions">
                        <div class="version-controls">
                            <button
                                class="version-btn"
                                data-action="stepBack"
                                data-filepath="\${file.filePath}"
                                title="Step back one version"
                                \${!file.canStepBack ? 'disabled' : ''}>
                                <span class="codicon codicon-chevron-left"></span>
                            </button>
                            <span class="version-info">\${vInfo.current}/\${vInfo.total - 1}</span>
                            <button
                                class="version-btn"
                                data-action="stepForward"
                                data-filepath="\${file.filePath}"
                                title="Step forward one version"
                                \${!file.canStepForward ? 'disabled' : ''}>
                                <span class="codicon codicon-chevron-right"></span>
                            </button>
                        </div>
                        <button
                            class="file-action-btn"
                            data-action="revert"
                            data-filepath="\${file.filePath}"
                            title="Revert to original">
                            <span class="codicon codicon-discard"></span>
                        </button>
                        <button
                            class="file-action-btn"
                            data-action="retry"
                            data-filepath="\${file.filePath}"
                            title="Request another fix">
                            <span class="codicon codicon-refresh"></span>
                        </button>
                    </div>
                </div>
            \`;
        }).join('');

        fileChangesContainer.innerHTML = header + '<div class="file-list">' + fileList + '</div>';

        // Add event listeners
        document.getElementById('revertAllBtn')?.addEventListener('click', () => {
            showConfirmModal(
                'Revert All Changes',
                'This will restore all modified files to their original state. Are you sure?',
                () => {
                    vscode.postMessage({ type: 'revertChanges' });
                }
            );
        });

        document.getElementById('clearHistoryBtn')?.addEventListener('click', () => {
            showConfirmModal(
                'Clear All History',
                'This will permanently delete all version history. Are you sure?',
                () => {
                    vscode.postMessage({ type: 'clearAllHistory' });
                }
            );
        });

        
        // File name click - show diff
        document.querySelectorAll('.file-name').forEach(el => {
            el.addEventListener('click', () => {
                const filePath = el.getAttribute('data-filepath');
                vscode.postMessage({ type: 'showFileDiff', filePath });
            });
        });

        // Version navigation buttons
        document.querySelectorAll('.version-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (btn.disabled) return;
                
                const action = btn.getAttribute('data-action');
                const filePath = btn.getAttribute('data-filepath');

                if (action === 'stepBack') {
                    vscode.postMessage({ type: 'stepBackVersion', filePath });
                } else if (action === 'stepForward') {
                    vscode.postMessage({ type: 'stepForwardVersion', filePath });
                }
            });
        });

        // File action buttons
        document.querySelectorAll('.file-action-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const action = btn.getAttribute('data-action');
                const filePath = btn.getAttribute('data-filepath');

                if (action === 'revert') {
                    const fileName = filePath.split(/[\\\\/]/).pop() || 'this file';
                    showConfirmModal(
                        'Revert File',
                        \`Are you sure you want to revert changes to \${fileName} to its original state?\`,
                        () => {
                            vscode.postMessage({ type: 'revertSingleFile', filePath });
                        }
                    );
                } else if (action === 'retry') {
                    const fileName = filePath.split(/[\\\\/]/).pop() || 'this file';
                    showConfirmModal(
                        'Request New Fix',
                        \`Are you sure you want to request a new fix to \${fileName}?\`,
                        () => {
                            vscode.postMessage({ type: 'requestNewFix', filePath: filePath});
                        }
                    );
                }    
            });
        });
    }

    window.addEventListener('message', event => {
        const message = event.data;

        if (message.type === 'validationResult') {
            handleValidationResult(message.errors);
        } else if (message.type === 'modifiedFilesResponse') {
            renderFileChanges(message.files);
        }
    });
    
    function handleValidationResult(errors) {
        clearErrors();

        if (errors.length === 0) {
            saveCurrentProviderDraft();
            const selectedProvider = llmProviderSelect ? llmProviderSelect.value : currentProvider;
            const config = {
                selectedProvider,
                apiKey: getText('apiKey').trim(),
                model: getSelectedModelValue(),
                baseUrl: getText('baseUrl').trim(),
                deployment: getText('deployment').trim(),
                apiVersion: getText('apiVersion').trim(),
                organization: getText('organization').trim(),
                project: getText('project').trim(),
                temperature: parseOptionalNumber('temperature'),
                maxTokens: parseOptionalNumber('maxTokens'),
                maxIterations: parseInt(getText('maxIterations')),
                maxTimeout: parseInt(getText('maxTimeout')),
                captureRuntimeInputs: document.getElementById('captureRuntimeInputs').checked,
                licensingEnabled: document.getElementById('licensingEnabled').checked,
                licensingValidationUrl: getText('licensingValidationUrl').trim(),
                licensingTimeoutSeconds: parseInt(getText('licensingTimeoutSeconds')),
                licensingCacheTtlSeconds: parseInt(getText('licensingCacheTtlSeconds')),
                licensingAllowCachedWhenOffline: document.getElementById('licensingAllowCachedWhenOffline').checked,
                licensingFailOpen: document.getElementById('licensingFailOpen').checked,
                licenseKey: getText('licenseKey'),
                logLevels: {
                    showDebug: document.getElementById('showDebug').checked,
                    showInfo: document.getElementById('showInfo').checked,
                    showWarn: document.getElementById('showWarn').checked,
                    showError: document.getElementById('showError').checked
                }
            };

            vscode.postMessage({
                type: 'configUpdated',
                config
            });
        } else {
            errors.forEach(error => {
                if (error.includes('provider')) {
                    showError('providerError', error);
                } else if (error.includes('Model')) {
                    showError('modelError', error);
                } else if (error.includes('Base URL')) {
                    showError('baseUrlError', error);
                } else if (error.includes('Deployment')) {
                    showError('deploymentError', error);
                } else if (error.includes('API Version')) {
                    showError('apiVersionError', error);
                } else
                if (error.includes('API Key')) {
                    showError('apiKeyError', error);
                } else if (error.includes('Licensing URL')) {
                    showError('licensingValidationUrlError', error);
                } else if (error.includes('Licensing timeout')) {
                    showError('licensingTimeoutSecondsError', error);
                } else if (error.includes('License cache TTL')) {
                    showError('licensingCacheTtlSecondsError', error);
                } else if (error.includes('Iterations')) {
                    showError('maxIterationsError', error);
                } else if (error.includes('Timeout')) {
                    showError('maxTimeoutError', error);
                }
            });
        }
    }
    
    function clearErrors() {
        document.querySelectorAll('.error-message').forEach(el => {
            el.classList.remove('visible');
            el.textContent = '';
        });
    }
    
    function showError(elementId, message) {
        const el = document.getElementById(elementId);
        el.textContent = message;
        el.classList.add('visible');
    }
  `;
  }

  private _generateNonce(): string {
    let text = '';
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < 32; i++) {
      text += possible.charAt(Math.floor(Math.random() * possible.length));
    }
    return text;
  }
}
