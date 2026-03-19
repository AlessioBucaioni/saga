import * as vscode from 'vscode';

export class realTimeNotifications {
  private static notificationTitle: string = 'Self-Healing: ';

  static getNotificationTitle(): string {
    return realTimeNotifications.notificationTitle;
  }

  ///////////////////////////////////////
  ////  Configuration notifications  ////
  ///////////////////////////////////////

  static warningKeyNotConfigured(providerName: string = 'Gemini'): void {
    vscode.window.showWarningMessage(
      this.notificationTitle + `No ${providerName} API key configured. Please set it in settings.`,
    );
  }

  static notificationConfigurationSaved(maxIterations: number, maxTimeout: number): void {
    vscode.window.showInformationMessage(
      this.notificationTitle +
        `Configuration saved (max iterations: ${maxIterations}, max timeout: ${maxTimeout} seconds).`,
    );
  }

  static errorConfigurationSaveFailed(errorMessage: string): void {
    vscode.window.showErrorMessage(
      this.notificationTitle + `Failed to save configuration. ${errorMessage}`,
    );
  }

  static async warningConfigurationClearConfirmation(): Promise<string | undefined> {
    return vscode.window.showWarningMessage(
      this.notificationTitle + 'Are you sure you want to clear the configuration?',
      { modal: true },
      'Clear',
    );
  }

  

  static notificationConfigurationCleared(): void {
    vscode.window.showInformationMessage(
      this.notificationTitle + 'Configuration cleared successfully.',
    );
  }

  static errorConfigurationClearFailed(errorMessage: string): void {
    vscode.window.showErrorMessage(
      this.notificationTitle + `Failed to clear configuration, ${errorMessage}`,
    );
  }

  static errorKeyNotValidated(errorMessage: string): void {
    vscode.window.showErrorMessage(this.notificationTitle + errorMessage);
    vscode.window.showErrorMessage("The api key was not updated, the plugin will continue using the previous valid one" );
  }

  static notificationLicenseKeySaved(): void {
    vscode.window.showInformationMessage(
      this.notificationTitle + 'License key saved successfully.',
    );
  }

  static notificationLicenseKeyCleared(): void {
    vscode.window.showInformationMessage(
      this.notificationTitle + 'License key was cleared.',
    );
  }

  //////////////////////////////////////
  ////  Healing flow notifications  ////
  //////////////////////////////////////

  static errorConfigurationNotRetrieved(configError: string): void {
    vscode.window.showErrorMessage(
      this.notificationTitle + `Failed to retrieve configuration (${configError}).`,
    );
  }

  static warningNoActiveEditor(): void {
    vscode.window.showWarningMessage(
      this.notificationTitle + 'No active editor. Open a source file to run.',
    );
  }


  static warningNoApiKey(providerName?: string): void {
    if (providerName) {
      vscode.window.showWarningMessage(
        this.notificationTitle +
          `No API key configured for ${providerName}. Please set it in Configuration settings.`,
      );
      return;
    }
    vscode.window.showWarningMessage(
      this.notificationTitle + 'No api key configured. Please set it in Configuration settings.',
    );
  }

  static warningNotAPythonFile(): void {
    vscode.window.showWarningMessage(this.notificationTitle + 'active file is not a Python file.');
  }

  static warningNoExecutionCommandConfigured(languageId: string): void {
    vscode.window.showWarningMessage(
      this.notificationTitle +
        `No execution command configured for "${languageId}". Configure it in self-healing-plugin.executionCommands.`,
    );
  }

  static errorLicenseValidationFailed(reason: string): void {
    vscode.window.showErrorMessage(this.notificationTitle + `License validation failed. ${reason}`);
  }

  static warningLicenseValidationFallback(message: string): void {
    vscode.window.showWarningMessage(this.notificationTitle + message);
  }

  static notificationExecutionStarted(languageName?: string): void {
    const subject = languageName ? `${languageName} program` : 'program';
    vscode.window.showInformationMessage(
      this.notificationTitle + `Starting execution of the ${subject}.`,
    );
  }

  static errorExecutionFailed(languageName?: string): void {
    const subject = languageName ? `${languageName} program` : 'program';
    vscode.window.showErrorMessage(
      this.notificationTitle + `Failed to execute the ${subject}.`,
    );
  }

  static errorExecutionNotRecoverable(reason: string, languageName?: string): void {
    const subject = languageName ? `${languageName} program` : 'program';
    vscode.window.showErrorMessage(
      this.notificationTitle +
        `Execution of the ${subject} failed before a runtime exception could be healed. ${reason}`,
    );
  }

  static errorRuntimeErrorOccurred(exitCode: number | null, languageName?: string): void {
    const subject = languageName ? `${languageName} program` : 'program';
    vscode.window.showErrorMessage(
      this.notificationTitle +
        `${subject} crashed (exit code: ${exitCode}). See output for details.`,
    );
  }

  static notificationExecutionCompleted(languageName?: string): void {
    const subject = languageName ? `${languageName} program` : 'program';
    vscode.window.showInformationMessage(
      this.notificationTitle + `${subject} finished successfully.`,
    );
  }

  static errorLlmClientFailed(providerName: string, errorMessage: string): void {
    vscode.window.showErrorMessage(
      this.notificationTitle + `${providerName} LLM request failed. ${errorMessage}`,
    );
  }

  static errorGeminiClientFailed(errorMessage: string): void {
    vscode.window.showErrorMessage(
      this.notificationTitle + `Gemini LLM request failed. ${errorMessage}`,
    );
  }

  static notificationPatchApplied(filePath: string): void {
    vscode.window.showInformationMessage(this.notificationTitle + `Patch applied to ${filePath}.`);
  }

  static warningMaxTimeoutReached(): void {
    vscode.window.showWarningMessage(
      this.notificationTitle +
        'Maximum timeout reached, the fix might not have been successful. Consider raising the maximum timeout in the settings.',
    );
  }

  static warningMaxIterationsReached(): void {
    vscode.window.showWarningMessage(
      this.notificationTitle +
        'Maximum number of iterations reached, the fix might not have been successful. Consider raising the maximum number of iterations in the settings.',
    );
  }

  /////////////////////////////////////
  ////  Stop button notifications  ////
  /////////////////////////////////////

  static notificationPluginStopped(): void {
    vscode.window.showInformationMessage(this.notificationTitle + 'Plugin stopped.');
  }

  /////////////////////////////////////
  ///  Revert button notifications  ///
  /////////////////////////////////////

  static warningNoBackupsAvailable(): void {
    vscode.window.showWarningMessage(
      this.notificationTitle + 'No backups available for these files.',
    );
  }

  static infoRevertSingleFileSuccess(fileName: string): void {
    vscode.window.showInformationMessage(
      this.notificationTitle + `${fileName} reverted to original state.`,
    );
  }

  static errorFailedRevertSingleFile(fileName: string): void {
    vscode.window.showErrorMessage(
      this.notificationTitle + `Failed to revert ${fileName} to original state.`,
    );
  }

  static infoNoChangesToRevert(): void {
    vscode.window.showInformationMessage(this.notificationTitle + 'No changes to revert.');
  }

  static infoRevertSuccess(successCount: number, failedCount: number): void {
    if (failedCount > 0) {
      vscode.window.showWarningMessage(
        this.notificationTitle + `${successCount} file(s) reverted, ${failedCount} failed.`,
      );
    } else {
      vscode.window.showInformationMessage(
        this.notificationTitle + `${successCount} file(s) reverted to original state.`,
      );
    }
  }

  static errorRevertFailed(failedCount: number): void {
    vscode.window.showErrorMessage(
      this.notificationTitle + `Failed to revert ${failedCount} file(s).`,
    );
  }

  static errorRevertException(message: string): void {
    vscode.window.showErrorMessage(this.notificationTitle + `Error reverting changes: ${message}`);
  }

  static errorBackupNotFound(fileName: string): void {
    vscode.window.showErrorMessage(this.notificationTitle + `No backup found for ${fileName}.`);
  }

  static errorShowDiffFailed(fileName: string, error: string): void {
    vscode.window.showErrorMessage(
      this.notificationTitle + `Failed to show diff for ${fileName}: ${error}`,
    );
  }

  ///////////////////////////////////////
  ///  New fix request notifications  ///
  ///////////////////////////////////////

  static infoNewFixApplied(fileName: string): void {
    vscode.window.showInformationMessage(
      this.notificationTitle + `New fix applied successfully for ${fileName}`,
    );
  }

  static errorFailedNewFixRequest(fileName: string): void {
    vscode.window.showErrorMessage(
      this.notificationTitle + `Failed to request new fix for ${fileName}.`,
    );
  }

  static infoSnapshotsCleared(fileName: string): void {
    vscode.window.showInformationMessage(
      this.notificationTitle + `Snapshots cleared for ${fileName}.`,
    );
  }

  static errorFailedClearingSnapshots(fileName: string): void {
    vscode.window.showErrorMessage(
      this.notificationTitle + `Failed to clear snapshots for ${fileName}.`,
    );
  }

  static errorPluginNotStarted(): void {
    vscode.window.showErrorMessage(
      this.notificationTitle + `Please start the plugin to request a new fix.`,
    );
  }

  static errorPreviouslyRunnedFileNotFound(): void {
    vscode.window.showErrorMessage(
      this.notificationTitle + 'Cannot restart healing process: no file to run found.',
    );
  }
}
