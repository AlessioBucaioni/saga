import * as vscode from 'vscode';

import { HealingProcessManager } from '../../CoreOrchestrationLayer/HealingProcessManager';

export function registerStopCommand(
  healingProcessManager: HealingProcessManager,
): vscode.Disposable {
  return vscode.commands.registerCommand('self-healing-plugin.stop', () => {
    healingProcessManager.stop(false);
  });
}
