// src/test/UnitTest/PresentationLayer/realTimeNotifications.test.ts
import * as assert from 'assert';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { realTimeNotifications } from '../../../PresentationLayer/realTimeNotifications';

suite('realTimeNotifications Test Suite', () => {
  let showInformationMessageStub: sinon.SinonStub;
  let showWarningMessageStub: sinon.SinonStub;
  let showErrorMessageStub: sinon.SinonStub;

  setup(() => {
    // Stub all VS Code window message methods
    showInformationMessageStub = sinon.stub(vscode.window, 'showInformationMessage');
    showWarningMessageStub = sinon.stub(vscode.window, 'showWarningMessage');
    showErrorMessageStub = sinon.stub(vscode.window, 'showErrorMessage');
  });

  teardown(() => {
    sinon.restore();
  });

  suite('Utility Methods', () => {
    test('getNotificationTitle should return correct title', () => {
      const title = realTimeNotifications.getNotificationTitle();
      assert.strictEqual(title, 'Self-Healing: ');
    });
  });

  suite('Configuration Notifications', () => {
    test('warningKeyNotConfigured should show warning message', () => {
      realTimeNotifications.warningKeyNotConfigured();

      assert.strictEqual(showWarningMessageStub.calledOnce, true);
      assert.strictEqual(
        showWarningMessageStub.calledWith(
          'Self-Healing: No Gemini API key configured. Please set it in settings.',
        ),
        true,
      );
    });

    test('notificationConfigurationSaved should show info message with parameters', () => {
      const maxIterations = 5;
      const maxTimeout = 180;

      realTimeNotifications.notificationConfigurationSaved(maxIterations, maxTimeout);

      assert.strictEqual(showInformationMessageStub.calledOnce, true);
      assert.strictEqual(
        showInformationMessageStub.calledWith(
          `Self-Healing: Configuration saved (max iterations: ${maxIterations}, max timeout: ${maxTimeout} seconds).`,
        ),
        true,
      );
    });

    test('errorConfigurationSaveFailed should show error message', () => {
      const errorMsg = 'Invalid configuration';

      realTimeNotifications.errorConfigurationSaveFailed(errorMsg);

      assert.strictEqual(showErrorMessageStub.calledOnce, true);
      assert.strictEqual(
        showErrorMessageStub.calledWith(`Self-Healing: Failed to save configuration. ${errorMsg}`),
        true,
      );
    });

    test('warningConfigurationClearConfirmation should show modal warning and return result', async () => {
      showWarningMessageStub.resolves('Clear');

      const result = await realTimeNotifications.warningConfigurationClearConfirmation();

      assert.strictEqual(showWarningMessageStub.calledOnce, true);
      assert.strictEqual(
        showWarningMessageStub.calledWith(
          'Self-Healing: Are you sure you want to clear the configuration?',
          { modal: true },
          'Clear',
        ),
        true,
      );
      assert.strictEqual(result, 'Clear');
    });

    test('warningConfigurationClearConfirmation should handle cancellation', async () => {
      showWarningMessageStub.resolves(undefined);

      const result = await realTimeNotifications.warningConfigurationClearConfirmation();

      assert.strictEqual(showWarningMessageStub.calledOnce, true);
      assert.strictEqual(result, undefined);
    });

    test('notificationConfigurationCleared should show success message', () => {
      realTimeNotifications.notificationConfigurationCleared();

      assert.strictEqual(showInformationMessageStub.calledOnce, true);
      assert.strictEqual(
        showInformationMessageStub.calledWith('Self-Healing: Configuration cleared successfully.'),
        true,
      );
    });

    test('errorConfigurationClearFailed should show error message', () => {
      const errorMsg = 'Permission denied';

      realTimeNotifications.errorConfigurationClearFailed(errorMsg);

      assert.strictEqual(showErrorMessageStub.calledOnce, true);
      assert.strictEqual(
        showErrorMessageStub.calledWith(`Self-Healing: Failed to clear configuration, ${errorMsg}`),
        true,
      );
    });

    test('errorKeyNotValidated should show error message', () => {
      const errorMsg = 'Invalid API key format';

      realTimeNotifications.errorKeyNotValidated(errorMsg);

      assert.strictEqual(showErrorMessageStub.calledTwice, true);
      assert.strictEqual(showErrorMessageStub.calledWith(`Self-Healing: ${errorMsg}`), true);
    });
  });

  suite('Healing Flow Notifications', () => {
    test('errorConfigurationNotRetrieved should show error message', () => {
      const configError = 'Config not found';

      realTimeNotifications.errorConfigurationNotRetrieved(configError);

      assert.strictEqual(showErrorMessageStub.calledOnce, true);
      assert.strictEqual(
        showErrorMessageStub.calledWith(
          `Self-Healing: Failed to retrieve configuration (${configError}).`,
        ),
        true,
      );
    });

    test('warningNoActiveEditor should show warning message', () => {
      realTimeNotifications.warningNoActiveEditor();

      assert.strictEqual(showWarningMessageStub.calledOnce, true);
      assert.strictEqual(
        showWarningMessageStub.calledWith(
          'Self-Healing: No active editor. Open a Python file to run.',
        ),
        true,
      );
    });

    test('warningNotAPythonFile should show warning message', () => {
      realTimeNotifications.warningNotAPythonFile();

      assert.strictEqual(showWarningMessageStub.calledOnce, true);
      assert.strictEqual(
        showWarningMessageStub.calledWith('Self-Healing: active file is not a Python file.'),
        true,
      );
    });

    test('notificationExecutionStarted should show info message', () => {
      realTimeNotifications.notificationExecutionStarted();

      assert.strictEqual(showInformationMessageStub.calledOnce, true);
      assert.strictEqual(
        showInformationMessageStub.calledWith(
          'Self-Healing: Starting execution of the Python program.',
        ),
        true,
      );
    });

    test('errorExecutionFailed should show error message', () => {
      realTimeNotifications.errorExecutionFailed();

      assert.strictEqual(showErrorMessageStub.calledOnce, true);
      assert.strictEqual(
        showErrorMessageStub.calledWith('Self-Healing: Failed to execute the Python program.'),
        true,
      );
    });

    test('errorRuntimeErrorOccurred should show error with exit code', () => {
      const exitCode = 1;

      realTimeNotifications.errorRuntimeErrorOccurred(exitCode);

      assert.strictEqual(showErrorMessageStub.calledOnce, true);
      assert.strictEqual(
        showErrorMessageStub.calledWith(
          `Self-Healing: Python program crashed (exit code: ${exitCode}). See output for details.`,
        ),
        true,
      );
    });

    test('errorRuntimeErrorOccurred should handle null exit code', () => {
      realTimeNotifications.errorRuntimeErrorOccurred(null);

      assert.strictEqual(showErrorMessageStub.calledOnce, true);
      assert.strictEqual(
        showErrorMessageStub.calledWith(
          'Self-Healing: Python program crashed (exit code: null). See output for details.',
        ),
        true,
      );
    });

    test('notificationExecutionCompleted should show success message', () => {
      realTimeNotifications.notificationExecutionCompleted();

      assert.strictEqual(showInformationMessageStub.calledOnce, true);
      assert.strictEqual(
        showInformationMessageStub.calledWith(
          'Self-Healing: Python program finished successfully.',
        ),
        true,
      );
    });

    test('errorGeminiClientFailed should show error message', () => {
      const errorMsg = 'API timeout';

      realTimeNotifications.errorGeminiClientFailed(errorMsg);

      assert.strictEqual(showErrorMessageStub.calledOnce, true);
      assert.strictEqual(
        showErrorMessageStub.calledWith(`Self-Healing: Gemini LLM request failed. ${errorMsg}`),
        true,
      );
    });

    test('notificationPatchApplied should show success message with file path', () => {
      const filePath = '/path/to/file.py';

      realTimeNotifications.notificationPatchApplied(filePath);

      assert.strictEqual(showInformationMessageStub.calledOnce, true);
      assert.strictEqual(
        showInformationMessageStub.calledWith(`Self-Healing: Patch applied to ${filePath}.`),
        true,
      );
    });

    test('warningMaxTimeoutReached should show warning message', () => {
      realTimeNotifications.warningMaxTimeoutReached();

      assert.strictEqual(showWarningMessageStub.calledOnce, true);
      assert.strictEqual(
        showWarningMessageStub.calledWith(
          'Self-Healing: Maximum timeout reached, the fix might not have been successful. Consider raising the maximum timeout in the settings.',
        ),
        true,
      );
    });

    test('warningMaxIterationsReached should show warning message', () => {
      realTimeNotifications.warningMaxIterationsReached();

      assert.strictEqual(showWarningMessageStub.calledOnce, true);
      assert.strictEqual(
        showWarningMessageStub.calledWith(
          'Self-Healing: Maximum number of iterations reached, the fix might not have been successful. Consider raising the maximum number of iterations in the settings.',
        ),
        true,
      );
    });
  });

  suite('Stop Button Notifications', () => {
    test('notificationPluginStopped should show info message', () => {
      realTimeNotifications.notificationPluginStopped();

      assert.strictEqual(showInformationMessageStub.calledOnce, true);
      assert.strictEqual(
        showInformationMessageStub.calledWith('Self-Healing: Plugin stopped.'),
        true,
      );
    });
  });

  suite('Revert Button Notifications', () => {
    test('warningNoBackupsAvailable should show warning message', () => {
      realTimeNotifications.warningNoBackupsAvailable();

      assert.strictEqual(showWarningMessageStub.calledOnce, true);
      assert.strictEqual(
        showWarningMessageStub.calledWith('Self-Healing: No backups available for these files.'),
        true,
      );
    });

    test('infoRevertSingleFileSuccess should show success message', () => {
      const fileName = 'test.py';

      realTimeNotifications.infoRevertSingleFileSuccess(fileName);

      assert.strictEqual(showInformationMessageStub.calledOnce, true);
      assert.strictEqual(
        showInformationMessageStub.calledWith(
          `Self-Healing: ${fileName} reverted to original state.`,
        ),
        true,
      );
    });

    test('errorFailedRevertSingleFile should show error message', () => {
      const fileName = 'test.py';

      realTimeNotifications.errorFailedRevertSingleFile(fileName);

      assert.strictEqual(showErrorMessageStub.calledOnce, true);
      assert.strictEqual(
        showErrorMessageStub.calledWith(
          `Self-Healing: Failed to revert ${fileName} to original state.`,
        ),
        true,
      );
    });

    test('infoNoChangesToRevert should show info message', () => {
      realTimeNotifications.infoNoChangesToRevert();

      assert.strictEqual(showInformationMessageStub.calledOnce, true);
      assert.strictEqual(
        showInformationMessageStub.calledWith('Self-Healing: No changes to revert.'),
        true,
      );
    });

    test('infoRevertSuccess should show warning when some files failed', () => {
      const successCount = 5;
      const failedCount = 2;

      realTimeNotifications.infoRevertSuccess(successCount, failedCount);

      assert.strictEqual(showWarningMessageStub.calledOnce, true);
      assert.strictEqual(
        showWarningMessageStub.calledWith(
          `Self-Healing: ${successCount} file(s) reverted, ${failedCount} failed.`,
        ),
        true,
      );
    });

    test('infoRevertSuccess should show info when all files succeeded', () => {
      const successCount = 5;
      const failedCount = 0;

      realTimeNotifications.infoRevertSuccess(successCount, failedCount);

      assert.strictEqual(showInformationMessageStub.calledOnce, true);
      assert.strictEqual(
        showInformationMessageStub.calledWith(
          `Self-Healing: ${successCount} file(s) reverted to original state.`,
        ),
        true,
      );
    });

    test('errorRevertFailed should show error message', () => {
      const failedCount = 3;

      realTimeNotifications.errorRevertFailed(failedCount);

      assert.strictEqual(showErrorMessageStub.calledOnce, true);
      assert.strictEqual(
        showErrorMessageStub.calledWith(`Self-Healing: Failed to revert ${failedCount} file(s).`),
        true,
      );
    });

    test('errorRevertException should show error message', () => {
      const message = 'File not found';

      realTimeNotifications.errorRevertException(message);

      assert.strictEqual(showErrorMessageStub.calledOnce, true);
      assert.strictEqual(
        showErrorMessageStub.calledWith(`Self-Healing: Error reverting changes: ${message}`),
        true,
      );
    });

    test('errorBackupNotFound should show error message', () => {
      const fileName = 'test.py';

      realTimeNotifications.errorBackupNotFound(fileName);

      assert.strictEqual(showErrorMessageStub.calledOnce, true);
      assert.strictEqual(
        showErrorMessageStub.calledWith(`Self-Healing: No backup found for ${fileName}.`),
        true,
      );
    });

    test('errorShowDiffFailed should show error message', () => {
      const fileName = 'test.py';
      const error = 'Cannot read file';

      realTimeNotifications.errorShowDiffFailed(fileName, error);

      assert.strictEqual(showErrorMessageStub.calledOnce, true);
      assert.strictEqual(
        showErrorMessageStub.calledWith(
          `Self-Healing: Failed to show diff for ${fileName}: ${error}`,
        ),
        true,
      );
    });
  });

  suite('New Fix Request Notifications', () => {
    test('infoNewFixApplied should show success message', () => {
      const fileName = 'test.py';

      realTimeNotifications.infoNewFixApplied(fileName);

      assert.strictEqual(showInformationMessageStub.calledOnce, true);
      assert.strictEqual(
        showInformationMessageStub.calledWith(
          `Self-Healing: New fix applied successfully for ${fileName}`,
        ),
        true,
      );
    });

    test('errorFailedNewFixRequest should show error message', () => {
      const fileName = 'test.py';

      realTimeNotifications.errorFailedNewFixRequest(fileName);

      assert.strictEqual(showErrorMessageStub.calledOnce, true);
      assert.strictEqual(
        showErrorMessageStub.calledWith(`Self-Healing: Failed to request new fix for ${fileName}.`),
        true,
      );
    });

    test('infoSnapshotsCleared should show success message', () => {
      const fileName = 'test.py';

      realTimeNotifications.infoSnapshotsCleared(fileName);

      assert.strictEqual(showInformationMessageStub.calledOnce, true);
      assert.strictEqual(
        showInformationMessageStub.calledWith(`Self-Healing: Snapshots cleared for ${fileName}.`),
        true,
      );
    });

    test('errorFailedClearingSnapshots should show error message', () => {
      const fileName = 'test.py';

      realTimeNotifications.errorFailedClearingSnapshots(fileName);

      assert.strictEqual(showErrorMessageStub.calledOnce, true);
      assert.strictEqual(
        showErrorMessageStub.calledWith(`Self-Healing: Failed to clear snapshots for ${fileName}.`),
        true,
      );
    });

    test('errorPluginNotStarted should show error message', () => {
      realTimeNotifications.errorPluginNotStarted();

      assert.strictEqual(showErrorMessageStub.calledOnce, true);
      assert.strictEqual(
        showErrorMessageStub.calledWith(
          'Self-Healing: Please start the plugin to request a new fix.',
        ),
        true,
      );
    });

    test('errorPreviouslyRunnedFileNotFound should show error message', () => {
      realTimeNotifications.errorPreviouslyRunnedFileNotFound();

      assert.strictEqual(showErrorMessageStub.calledOnce, true);
      assert.strictEqual(
        showErrorMessageStub.calledWith(
          'Self-Healing: Cannot restart healing process: no file to run found.',
        ),
        true,
      );
    });
  });
});
