import * as assert from 'assert';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { RollbackManager } from '../../../BusinessLogicLayer/rollbackManager/rollbackManager';
import { ConfigurationManager } from '../../../CoreOrchestrationLayer/ConfigurationManager';
import { DeadlineManager } from '../../../CoreOrchestrationLayer/DeadlineManager';
import { HealingProcessManager } from '../../../CoreOrchestrationLayer/HealingProcessManager';
import { realTimeNotifications } from '../../../PresentationLayer/realTimeNotifications';
import { Logger } from '../../../utils/Logger';

suite('HealingProcessManager Test Suite', () => {
  let sandbox: sinon.SinonSandbox;
  let outputChannel: vscode.OutputChannel;
  let activeEditorStub: sinon.SinonStub;

  /* ------------------ Helpers ------------------ */

  const createMockContext = (): vscode.ExtensionContext =>
    ({
      subscriptions: [],
      workspaceState: {} as any,
      globalState: {
        get: sandbox.stub(),
        update: sandbox.stub().resolves(),
      } as any,
      secrets: {
        get: sandbox.stub(),
        store: sandbox.stub().resolves(),
        delete: sandbox.stub().resolves(),
      } as any,
      extensionUri: vscode.Uri.file('C:/'),
      extensionPath: 'C:/',
      globalStorageUri: vscode.Uri.file('C:/'),
      logUri: vscode.Uri.file('C:/'),
      environmentVariableCollection: {} as any,
      extensionMode: vscode.ExtensionMode.Test,
      asAbsolutePath: (rel: string) => rel,
      extension: {} as any,
      languageModelAccessInformation: {} as any,
    }) as unknown as vscode.ExtensionContext;

  const createMockEditor = (): vscode.TextEditor =>
    ({
      document: {
        uri: vscode.Uri.file('C:/test.py'),
        fileName: 'C:/test.py',
        languageId: 'python',
        getText: sandbox.stub().returns('print("hi")'),
      } as any,
    }) as any;

  /* ------------------ Setup ------------------ */

  setup(() => {
    sandbox = sinon.createSandbox();

    // Reset singletons
    (DeadlineManager as any).instance = undefined;
    (Logger as any).instance = undefined;

    outputChannel = {
      name: 'Test Channel',
      append: sandbox.stub(),
      appendLine: sandbox.stub(),
      clear: sandbox.stub(),
      show: sandbox.stub(),
      hide: sandbox.stub(),
      dispose: sandbox.stub(),
      replace: sandbox.stub(),
      logLevel: vscode.LogLevel.Info,
      onDidChangeLogLevel: sandbox.stub() as any,
      trace: sandbox.stub(),
      debug: sandbox.stub(),
      info: sandbox.stub(),
      warn: sandbox.stub(),
      error: sandbox.stub(),
    } as any;

    Logger.initialize(outputChannel);

    sandbox.stub(vscode.window, 'createOutputChannel').returns(outputChannel as any);

    activeEditorStub = sandbox.stub(vscode.window, 'activeTextEditor');
  });

  teardown(() => {
    sandbox.restore();
    (DeadlineManager as any).instance = undefined;
    (Logger as any).instance = undefined;
  });

  /* ------------------ Tests ------------------ */

  test('stop should stop deadline manager and notify user', () => {
    const notifyStoppedStub = sandbox.stub(realTimeNotifications, 'notificationPluginStopped');

    const pythonExecutionManager = {
      onRuntimeError: sandbox.stub(),
      runPythonFile: sandbox.stub(),
    } as any;

    const configManager = {
      getConfiguration: sandbox.stub().resolves({
        success: true,
        data: {
          apiKey: 'k',
          maxIterations: 1,
          maxTimeout: 1,
          logLevels: {
            showDebug: true,
            showInfo: true,
            showWarn: true,
            showError: true,
          },
        },
      }),
    } as unknown as ConfigurationManager;

    const manager = new HealingProcessManager(
      createMockContext(),
      pythonExecutionManager,
      configManager,
    );

    const deadline = DeadlineManager.getInstance();
    deadline.start(1000);
    assert.ok(deadline.getRemainingTime() > 0);

    manager.stop(false);

    assert.strictEqual(deadline.getRemainingTime(), 0);
    assert.ok(notifyStoppedStub.calledOnce);
  });

  test('start should notify when configuration retrieval fails', async () => {
    const notifyConfigError = sandbox.stub(realTimeNotifications, 'errorConfigurationNotRetrieved');

    activeEditorStub.get(() => createMockEditor());

    const pythonExecutionManager = {
      onRuntimeError: sandbox.stub(),
      runPythonFile: sandbox.stub(),
    } as any;

    const configManager = {
      getConfiguration: sandbox.stub().resolves({
        success: false,
        error: 'boom',
      }),
    } as unknown as ConfigurationManager;

    const manager = new HealingProcessManager(
      createMockContext(),
      pythonExecutionManager,
      configManager,
    );

    await manager.start(false);

    assert.ok(notifyConfigError.calledOnce);
    assert.ok(pythonExecutionManager.runPythonFile.notCalled);
  });

  test('start should warn when there is no active editor', async () => {
    const warnNoActiveEditor = sandbox.stub(realTimeNotifications, 'warningNoActiveEditor');

    activeEditorStub.get(() => undefined);

    const pythonExecutionManager = {
      onRuntimeError: sandbox.stub(),
      runPythonFile: sandbox.stub(),
    } as any;

    const configManager = {
      getConfiguration: sandbox.stub().resolves({
        success: true,
        data: {
          apiKey: 'k',
          maxIterations: 1,
          maxTimeout: 1,
          logLevels: {
            showDebug: true,
            showInfo: true,
            showWarn: true,
            showError: true,
          },
        },
      }),
    } as unknown as ConfigurationManager;

    const manager = new HealingProcessManager(
      createMockContext(),
      pythonExecutionManager,
      configManager,
    );

    await manager.start(false);

    assert.ok(warnNoActiveEditor.calledOnce);
    assert.ok(pythonExecutionManager.runPythonFile.notCalled);
  });

  test('start should complete successfully on first iteration when exitCode is 0', async () => {
    const notifyCompleted = sandbox.stub(realTimeNotifications, 'notificationExecutionCompleted');

    const editor = createMockEditor();
    activeEditorStub.get(() => editor);

    const pythonExecutionManager = {
      onRuntimeError: sandbox.stub(),
      runPythonFile: sandbox
        .stub()
        .resolves({ exitCode: 0, ranFilePath: editor.document.fileName }),
    } as any;

    const configManager = {
      getConfiguration: sandbox.stub().resolves({
        success: true,
        data: {
          apiKey: 'k',
          maxIterations: 1,
          maxTimeout: 2,
          logLevels: {
            showDebug: true,
            showInfo: true,
            showWarn: true,
            showError: true,
          },
        },
      }),
    } as unknown as ConfigurationManager;

    const manager = new HealingProcessManager(
      createMockContext(),
      pythonExecutionManager,
      configManager,
    );

    await manager.start(false);

    assert.ok(pythonExecutionManager.runPythonFile.calledOnce);
    assert.ok(notifyCompleted.calledOnce);
  });

  test('handleRuntimeError should skip LLM when API key is blank', async () => {
    const warnKeyNotConfigured = sandbox.stub(realTimeNotifications, 'warningKeyNotConfigured');

    sandbox
      .stub(vscode.window, 'withProgress')
      .callsFake(async (_opts, task) => task({} as any, {} as any));

    let runtimeErrorHandler!: (event: any) => void;

    const pythonExecutionManager = {
      onRuntimeError: sandbox.stub().callsFake((cb) => {
        runtimeErrorHandler = cb;
      }),
      runPythonFile: sandbox.stub(),
    } as any;

    const configManager = {
      getConfiguration: sandbox.stub().resolves({
        success: true,
        data: {
          apiKey: '   ',
          maxIterations: 1,
          maxTimeout: 5,
          logLevels: {
            showDebug: true,
            showInfo: true,
            showWarn: true,
            showError: true,
          },
        },
      }),
    } as unknown as ConfigurationManager;

    const manager = new HealingProcessManager(
      createMockContext(),
      pythonExecutionManager,
      configManager,
    );

    const done = new Promise<void>((resolve) => {
      const disp = manager.onHealingComplete(() => {
        disp.dispose();
        resolve();
      });
    });

    runtimeErrorHandler({
      filePath: 'C:/broken.py',
      parsedTraceback: {
        frames: [{ line: 10 }],
        exceptionType: 'ZeroDivisionError',
        message: 'division by zero',
      },
      codeContext: { code: '1/0', startLine: 10, errorLine: 10 },
    });

    await done;
    assert.ok(warnKeyNotConfigured.calledOnce);
  });

  test('handleRuntimeError should exit early when stopped before LLM dispatch', async () => {
    const withProgressSpy = sandbox.stub(vscode.window, 'withProgress');

    let runtimeErrorHandler!: (event: any) => void;

    const pythonExecutionManager = {
      onRuntimeError: sandbox.stub().callsFake((cb) => {
        runtimeErrorHandler = cb;
      }),
      runPythonFile: sandbox.stub(),
    } as any;

    const configManager = {
      getConfiguration: sandbox.stub().resolves({
        success: true,
        data: {
          apiKey: 'k',
          maxIterations: 1,
          maxTimeout: 5,
          logLevels: {
            showDebug: true,
            showInfo: true,
            showWarn: true,
            showError: true,
          },
        },
      }),
    } as unknown as ConfigurationManager;

    const manager = new HealingProcessManager(
      createMockContext(),
      pythonExecutionManager,
      configManager,
    );

    const done = new Promise<void>((resolve) => {
      const disp = manager.onHealingComplete(() => {
        disp.dispose();
        resolve();
      });
    });

    // Force stop before LLM dispatch
    (manager as any).shouldStop = true;

    runtimeErrorHandler({
      filePath: 'C:/broken.py',
      parsedTraceback: {
        frames: [{ line: 10 }],
        exceptionType: 'ZeroDivisionError',
        message: 'division by zero',
      },
      codeContext: { code: '1/0', startLine: 10, errorLine: 10 },
    });

    await done;

    assert.ok(withProgressSpy.notCalled, 'LLM dispatch should be skipped when stopped');
  });

  test('handleRuntimeError should rollback when stopped during LLM processing', async () => {
    const rollbackStub = sandbox.stub().resolves();
    sandbox.stub(RollbackManager as any, 'getInstance').returns({
      rollbackFile: rollbackStub,
    });

    sandbox
      .stub(vscode.window, 'withProgress')
      .callsFake(async (_opts, task) => task({} as any, {} as any));

    let runtimeErrorHandler!: (event: any) => void;

    const pythonExecutionManager = {
      onRuntimeError: sandbox.stub().callsFake((cb) => {
        runtimeErrorHandler = cb;
      }),
      runPythonFile: sandbox.stub(),
    } as any;

    const configManager = {
      getConfiguration: sandbox.stub().resolves({
        success: true,
        data: {
          apiKey: 'k',
          maxIterations: 1,
          maxTimeout: 5,
          logLevels: {
            showDebug: true,
            showInfo: true,
            showWarn: true,
            showError: true,
          },
        },
      }),
    } as unknown as ConfigurationManager;

    const manager = new HealingProcessManager(
      createMockContext(),
      pythonExecutionManager,
      configManager,
    );

    // Inject coordinator stub to simulate LLM patch application
    (manager as any).coordinator = {
      handleRuntimeError: sandbox.stub().callsFake(async () => {
        // Simulate stop request arriving while LLM finishes
        (manager as any).shouldStop = true;
        return 'ok';
      }),
    };

    const done = new Promise<void>((resolve) => {
      const disp = manager.onHealingComplete(() => {
        disp.dispose();
        resolve();
      });
    });

    runtimeErrorHandler({
      filePath: 'C:/file.py',
      parsedTraceback: {
        frames: [{ line: 5 }],
        exceptionType: 'ValueError',
        message: 'bad',
      },
      codeContext: { code: 'raise ValueError()', startLine: 5, errorLine: 5 },
    });

    await done;

    assert.ok(rollbackStub.calledOnceWithExactly('C:/file.py'));
    assert.strictEqual(
      (manager as any).fixWasApplied,
      false,
      'Fix should not be marked as applied',
    );
  });

  test('start should stop after execution failure and max iterations reached', async () => {
    const editor = createMockEditor();
    activeEditorStub.get(() => editor);

    const errorExecutionFailed = sandbox.stub(realTimeNotifications, 'errorExecutionFailed');
    const warningMaxIterationsReached = sandbox.stub(
      realTimeNotifications,
      'warningMaxIterationsReached',
    );

    const pythonExecutionManager = {
      onRuntimeError: sandbox.stub(),
      runPythonFile: sandbox.stub().rejects(new Error('spawn failed')),
    } as any;

    const configManager = {
      getConfiguration: sandbox.stub().resolves({
        success: true,
        data: {
          apiKey: 'k',
          maxIterations: 1,
          maxTimeout: 5,
          logLevels: {
            showDebug: true,
            showInfo: true,
            showWarn: true,
            showError: true,
          },
        },
      }),
    } as unknown as ConfigurationManager;

    const manager = new HealingProcessManager(
      createMockContext(),
      pythonExecutionManager,
      configManager,
    );

    await manager.start(false);

    assert.ok(errorExecutionFailed.calledOnce);
    assert.ok(warningMaxIterationsReached.calledOnce);
    assert.strictEqual(DeadlineManager.getInstance().getRemainingTime(), 0);
  });
});
