import * as vscode from 'vscode';

import { LicenseService } from '../../BusinessLogicLayer/licensing/licenseService';
import { realTimeNotifications } from '../realTimeNotifications';

export function registerConfigureLicenseCommand(
  context: vscode.ExtensionContext,
): vscode.Disposable {
  return vscode.commands.registerCommand('self-healing-plugin.configureLicense', async () => {
    const licenseService = new LicenseService(context);
    const currentLicenseKey = await licenseService.getLicenseKey();

    const input = await vscode.window.showInputBox({
      title: 'Self-Healing License Key',
      prompt: 'Enter your subscription license key',
      placeHolder: 'shc_...',
      value: currentLicenseKey,
      password: true,
      ignoreFocusOut: true,
    });

    if (input === undefined) {
      return;
    }

    const trimmed = input.trim();
    if (trimmed.length === 0) {
      const shouldClear = await vscode.window.showWarningMessage(
        'Clear the stored license key?',
        { modal: true },
        'Clear',
      );

      if (shouldClear !== 'Clear') {
        return;
      }

      await licenseService.clearLicenseKey();
      realTimeNotifications.notificationLicenseKeyCleared();
      return;
    }

    await licenseService.setLicenseKey(trimmed);
    realTimeNotifications.notificationLicenseKeySaved();
  });
}
