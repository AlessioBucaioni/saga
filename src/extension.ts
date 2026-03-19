import * as vscode from 'vscode';

import { PythonExecutionManager } from './BusinessLogicLayer/execution/pythonExecutionManager';
import { RollbackManager } from './BusinessLogicLayer/rollbackManager/rollbackManager';
import { ConfigurationManager } from './CoreOrchestrationLayer/ConfigurationManager';
import { HealingProcessManager } from './CoreOrchestrationLayer/HealingProcessManager';
import { CommandHandler } from './PresentationLayer/CommandHandler';
import { registerStartCommand } from './PresentationLayer/commandHandler/startCommand';
import { registerStopCommand } from './PresentationLayer/commandHandler/stopCommand';
import { Logger } from './utils/Logger';

// This method is called when your extension is activated
export async function activate(context: vscode.ExtensionContext): Promise<void> {
  // Store context globally for access by CodePatcher
  (global as { extensionContext?: vscode.ExtensionContext }).extensionContext = context;

  const channel = vscode.window.createOutputChannel('Self-Healing');
  context.subscriptions.push(channel);

  // Initialize Managers
  const configManager = new ConfigurationManager(context);

  // Get log level settings from configuration
  const configResult = await configManager.getConfiguration();
  const logLevelSettings =
    configResult.success && configResult.data
      ? configResult.data.logLevels
      : {
          showDebug: true,
          showInfo: true,
          showWarn: true,
          showError: true,
        };

  // Initialize Logger with log level settings
  Logger.initialize(channel, logLevelSettings);

  const rollbackManager = RollbackManager.getInstance(context);
  await rollbackManager.clearAllHistory();

  const pythonExecutionManager = new PythonExecutionManager(context);
  const healingProcessManager = new HealingProcessManager(
    context,
    pythonExecutionManager,
    configManager,
  );

  renderSettingsGUI(context, healingProcessManager);

  // Register commands
  context.subscriptions.push(
    registerStartCommand(healingProcessManager),
    registerStopCommand(healingProcessManager),
  );
}

// This method is called when your extension is deactivated
export function deactivate(): void {
  // Clean up global context reference
  delete (global as { extensionContext?: vscode.ExtensionContext }).extensionContext;
}

function renderSettingsGUI(
  context: vscode.ExtensionContext,
  healingProcessManager: HealingProcessManager,
): void {
  const commandHandler = new CommandHandler(context.extensionUri, context, healingProcessManager);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(CommandHandler.viewType, commandHandler),
  );
}
