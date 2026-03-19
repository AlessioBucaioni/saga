import * as vscode from 'vscode';

import { HealingProcessManager } from '../../CoreOrchestrationLayer/HealingProcessManager';

export function registerStartCommand(
  healingProcessManager: HealingProcessManager,
): vscode.Disposable {
  return vscode.commands.registerCommand('self-healing-plugin.start', async () => {
    await healingProcessManager.start(false);
  });
}
