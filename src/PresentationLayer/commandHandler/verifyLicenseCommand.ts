import * as vscode from 'vscode';

import { LicenseService } from '../../BusinessLogicLayer/licensing/licenseService';
import { realTimeNotifications } from '../realTimeNotifications';

export function registerVerifyLicenseCommand(
  context: vscode.ExtensionContext,
): vscode.Disposable {
  return vscode.commands.registerCommand('self-healing-plugin.verifyLicense', async () => {
    const licensingEnabled = vscode.workspace
      .getConfiguration('self-healing-plugin')
      .get<boolean>('licensing.enabled', false);

    if (!licensingEnabled) {
      vscode.window.showInformationMessage(
        'Self-Healing: Licensing is currently disabled in settings.',
      );
      return;
    }

    const licenseService = new LicenseService(context);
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
  });
}
