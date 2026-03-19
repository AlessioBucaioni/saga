import * as assert from 'assert';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { PythonExecutionManager } from '../../BusinessLogicLayer/execution/pythonExecutionManager';
import { ConfigurationManager } from '../../CoreOrchestrationLayer/ConfigurationManager';
import { HealingProcessManager } from '../../CoreOrchestrationLayer/HealingProcessManager';
import { PluginConfiguration } from '../../types/ConfigurationManager/PluginConfiguration';
import { Logger } from '../../utils/Logger';

suite('Integration: Healing Deadline & Iteration (Happy Path)', () => {
  let sandbox: sinon.SinonSandbox;
  let context: vscode.ExtensionContext;

  suiteSetup(() => {
    sinon.restore();
    Logger.initialize(vscode.window.createOutputChannel('Test'));
  });

  setup(() => {
    sandbox = sinon.createSandbox();

    context = {
      subscriptions: [],
      globalState: {
        get: sandbox.stub(),
        update: sandbox.stub(),
      },
    } as unknown as vscode.ExtensionContext;
  });

  teardown(() => {
    sandbox.restore();
  });

  test('Happy path → completes within timeout and iterations', async () => {
    const config: PluginConfiguration = {
      apiKey: 'fake-api-key',
      maxIterations: 3,
      maxTimeout: 5,
      captureRuntimeInputs: false,
      logLevels: {
        showDebug: false,
        showInfo: false,
        showWarn: false,
        showError: false,
      },
    };

    const configManager = new ConfigurationManager(context);
    sandbox.stub(configManager, 'getConfiguration').resolves({
      success: true,
      data: config,
    });

    const pythonManager = new PythonExecutionManager(context);

    sandbox.stub(pythonManager, 'runPythonFile').resolves({
      exitCode: 0,
      stdout: 'OK',
      stderr: '',
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      ranFilePath: '/test/file.py',
      ranFileName: 'file.py',
    });

    sandbox.stub(vscode.window, 'activeTextEditor').value({
      document: {
        languageId: 'python',
        isDirty: false,
        isUntitled: false,
        uri: { fsPath: '/test/file.py' },
      },
    } as vscode.TextEditor);

    const manager = new HealingProcessManager(context, pythonManager, configManager);

    await manager.start(true);

    assert.strictEqual(
      (pythonManager.runPythonFile as sinon.SinonStub).callCount,
      1,
      'Python should run exactly once in happy path',
    );
  });

  test('Exceeds timeout → healing aborts', async () => {
    const config: PluginConfiguration = {
      apiKey: 'fake-api-key',
      maxIterations: 3,
      maxTimeout: 1,
      captureRuntimeInputs: false,
      logLevels: {
        showDebug: false,
        showInfo: false,
        showWarn: false,
        showError: false,
      },
    };

    const configManager = new ConfigurationManager(context);
    sandbox.stub(configManager, 'getConfiguration').resolves({
      success: true,
      data: config,
    });

    const pythonManager = new PythonExecutionManager(context);

    sandbox.stub(pythonManager, 'runPythonFile').resolves({
      exitCode: 1,
      stdout: '',
      stderr: 'Simulated runtime error',
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      ranFilePath: '/test/file.py',
      ranFileName: 'file.py',
    });

    sandbox.stub(vscode.window, 'activeTextEditor').value({
      document: {
        languageId: 'python',
        isDirty: false,
        isUntitled: false,
        uri: { fsPath: '/test/file.py' },
      },
    } as vscode.TextEditor);

    const manager = new HealingProcessManager(context, pythonManager, configManager);

    const startPromise = manager.start(true);

    await new Promise((r) => setTimeout(r, 10));

    await new Promise((r) => setTimeout(r, 1100));

    (pythonManager as any)._onRuntimeError.fire({
      timestamp: new Date().toISOString(),
      fileName: 'file.py',
      filePath: '/test/file.py',
      exitCode: 1,
      stdout: '',
      stderr: 'Timeout',
      parsedTraceback: undefined,
    });

    await startPromise;

    assert.strictEqual(
      (pythonManager.runPythonFile as sinon.SinonStub).callCount,
      1,
      'Python should not retry after timeout',
    );
  });

  test('Max iteration count reached → healing stops', async () => {
    const config: PluginConfiguration = {
      apiKey: 'fake-api-key',
      maxIterations: 2,
      maxTimeout: 30,
      captureRuntimeInputs: false,
      logLevels: {
        showDebug: false,
        showInfo: false,
        showWarn: false,
        showError: false,
      },
    };

    const configManager = new ConfigurationManager(context);
    sandbox.stub(configManager, 'getConfiguration').resolves({
      success: true,
      data: config,
    });

    const pythonManager = new PythonExecutionManager(context);

    const runStub = sandbox.stub(pythonManager, 'runPythonFile').resolves({
      exitCode: 1,
      stdout: '',
      stderr: 'Runtime error',
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      ranFilePath: '/test/file.py',
      ranFileName: 'file.py',
    });

    sandbox.stub(vscode.window, 'activeTextEditor').value({
      document: {
        languageId: 'python',
        isDirty: false,
        isUntitled: false,
        uri: { fsPath: '/test/file.py' },
      },
    } as vscode.TextEditor);

    const manager = new HealingProcessManager(context, pythonManager, configManager);

    const startPromise = manager.start(true);

    await new Promise((r) => setTimeout(r, 10));
    (pythonManager as any)._onRuntimeError.fire({
      timestamp: new Date().toISOString(),
      fileName: 'file.py',
      filePath: '/test/file.py',
      exitCode: 1,
      stdout: '',
      stderr: 'Error 1',
      parsedTraceback: undefined,
    });

    await new Promise((r) => setTimeout(r, 10));
    (pythonManager as any)._onRuntimeError.fire({
      timestamp: new Date().toISOString(),
      fileName: 'file.py',
      filePath: '/test/file.py',
      exitCode: 1,
      stdout: '',
      stderr: 'Error 2',
      parsedTraceback: undefined,
    });

    await startPromise;

    assert.strictEqual(runStub.callCount, 2, 'Python should stop after reaching maxIterations');
  });

  test('Invalid config values → healing aborts safely', async () => {
    const invalidConfig: PluginConfiguration = {
      apiKey: 'fake-api-key',
      maxIterations: 0,
      maxTimeout: 0,
      captureRuntimeInputs: false,
      logLevels: {
        showDebug: false,
        showInfo: false,
        showWarn: false,
        showError: false,
      },
    };

    const configManager = new ConfigurationManager(context);
    sandbox.stub(configManager, 'getConfiguration').resolves({
      success: true,
      data: invalidConfig,
    });

    const pythonManager = new PythonExecutionManager(context);
    const runStub = sandbox.stub(pythonManager, 'runPythonFile');

    sandbox.stub(vscode.window, 'activeTextEditor').value({
      document: {
        languageId: 'python',
        isDirty: false,
        isUntitled: false,
        uri: { fsPath: '/test/file.py' },
      },
    } as vscode.TextEditor);

    const manager = new HealingProcessManager(context, pythonManager, configManager);

    await manager.start(true);

    assert.strictEqual(runStub.callCount, 0, 'Python should not run with invalid config values');

    assert.strictEqual(
      manager.hasPluginRunSuccesfully(),
      false,
      'Plugin should not mark execution as successful',
    );
  });
});
