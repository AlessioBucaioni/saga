import * as assert from 'assert';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { PythonExecutionManager } from '../../BusinessLogicLayer/execution/pythonExecutionManager';
import { SelfHealingCoordinator } from '../../CoreOrchestrationLayer';
import { ConfigurationManager } from '../../CoreOrchestrationLayer/ConfigurationManager';
import { HealingProcessManager } from '../../CoreOrchestrationLayer/HealingProcessManager';
import { realTimeNotifications } from '../../PresentationLayer/realTimeNotifications';
import { CodeContext } from '../../types/codeContext';
import { PluginConfiguration } from '../../types/ConfigurationManager/PluginConfiguration';
import { RuntimeErrorEvent } from '../../types/runtimeEvents';
import { Logger } from '../../utils/Logger';

suite('Integration: Self-Healing Workflow (Happy Path)', () => {
  let sandbox: sinon.SinonSandbox;
  let context: vscode.ExtensionContext;

  suiteSetup(() => {
    sinon.restore();

    Logger.initialize(vscode.window.createOutputChannel('Test'));

    const notificationMethods = [
      'warningNoActiveEditor',
      'warningNotAPythonFile',
      'notificationExecutionStarted',
      'notificationExecutionCompleted',
      'errorRuntimeErrorOccurred',
      'warningMaxTimeoutReached',
      'warningMaxIterationsReached',
      'warningKeyNotConfigured',
      'errorExecutionFailed',
      'errorConfigurationNotRetrieved',
      'errorGeminiClientFailed',
      'notificationPatchApplied',
    ];

    for (const method of notificationMethods) {
      if (!(realTimeNotifications as any)[method]) {
        Object.defineProperty(realTimeNotifications, method, {
          value: () => {},
          writable: true,
          configurable: true,
        });
      }

      sinon.replace(realTimeNotifications as any, method, () => {});
    }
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

  test('Error → LLM → Patch → Re-run → Success', async () => {
    const config: PluginConfiguration = {
      apiKey: 'fake-api-key-123456789012345678901234',
      maxIterations: 2,
      maxTimeout: 5,
      logLevels: {
        showDebug: false,
        showInfo: false,
        showWarn: false,
        showError: false,
      },
      captureRuntimeInputs: false,
    };

    const configManager = new ConfigurationManager(context);
    sandbox.stub(configManager, 'getConfiguration').resolves({
      success: true,
      data: config,
    });

    const pythonManager = new PythonExecutionManager(context);

    sandbox
      .stub(pythonManager, 'runPythonFile')
      .onFirstCall()
      .resolves({
        exitCode: 1,
        stdout: '',
        stderr: 'NameError: name x is not defined',
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        ranFilePath: '/test/file.py',
        ranFileName: 'file.py',
      })
      .onSecondCall()
      .resolves({
        exitCode: 0,
        stdout: 'OK',
        stderr: '',
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        ranFilePath: '/test/file.py',
        ranFileName: 'file.py',
      });

    sandbox.stub(SelfHealingCoordinator.prototype, 'handleRuntimeError').resolves(
      JSON.stringify({
        patchedCode: 'x = 1\nprint(x)',
      }),
    );

    const codeContext: CodeContext = {
      filePath: '/test/file.py',
      fileName: 'file.py',
      code: 'print(x)',
      startLine: 1,
      endLine: 1,
      errorLine: 1,
      errorLineInWindow: 1,
      totalLines: 1,
      isFullFile: true,
    };

    const runtimeError: RuntimeErrorEvent = {
      timestamp: new Date().toISOString(),
      fileName: 'file.py',
      filePath: '/test/file.py',
      exitCode: 1,
      stdout: '',
      stderr: 'NameError',
      parsedTraceback: {
        exceptionType: 'NameError',
        message: 'name x is not defined',
        frames: [
          {
            file: '/test/file.py',
            line: 1,
            function: '<module>',
            code: 'print(x)',
          },
        ],
      },
      codeContext,
    };

    sandbox.stub(vscode.window, 'activeTextEditor').value({
      document: {
        languageId: 'python',
        isDirty: false,
        isUntitled: false,
        uri: { fsPath: '/test/file.py' },
      },
    } as vscode.TextEditor);

    const manager = new HealingProcessManager(context, pythonManager, configManager);

    void manager.start(false);

    await new Promise((resolve) => setTimeout(resolve, 10));

    (pythonManager as any)._onRuntimeError.fire(runtimeError);

    // wait until second execution happens
    await new Promise<void>((resolve, reject) => {
      const stub = pythonManager.runPythonFile as sinon.SinonStub;

      const start = Date.now();
      const interval = setInterval(() => {
        if (stub.callCount === 2) {
          clearInterval(interval);
          resolve();
        }

        if (Date.now() - start > 5000) {
          clearInterval(interval);
          reject(new Error('Python was not executed twice'));
        }
      }, 10);
    });

    assert.strictEqual((pythonManager.runPythonFile as sinon.SinonStub).callCount, 2);
  });

  test('Fix introduces new runtime error → Healing retries → Success', async function () {
    this.timeout(30000);

    const config: PluginConfiguration = {
      apiKey: 'fake-api-key-123456789012345678901234',
      maxIterations: 3,
      maxTimeout: 5,
      logLevels: {
        showDebug: false,
        showInfo: false,
        showWarn: false,
        showError: false,
      },
      captureRuntimeInputs: false,
    };

    const configManager = new ConfigurationManager(context);
    sandbox.stub(configManager, 'getConfiguration').resolves({
      success: true,
      data: config,
    });

    const pythonManager = new PythonExecutionManager(context);

    sandbox
      .stub(pythonManager, 'runPythonFile')
      // Initial failure
      .onCall(0)
      .resolves({
        exitCode: 1,
        stdout: '',
        stderr: 'NameError: name x is not defined',
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        ranFilePath: '/test/file.py',
        ranFileName: 'file.py',
      })
      // Fix introduces new error
      .onCall(1)
      .resolves({
        exitCode: 1,
        stdout: '',
        stderr: 'IndexError: list index out of range',
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        ranFilePath: '/test/file.py',
        ranFileName: 'file.py',
      })
      // Success
      .onCall(2)
      .resolves({
        exitCode: 0,
        stdout: 'OK',
        stderr: '',
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        ranFilePath: '/test/file.py',
        ranFileName: 'file.py',
      });

    sandbox
      .stub(SelfHealingCoordinator.prototype, 'handleRuntimeError')
      // Fix for NameError
      .onCall(0)
      .resolves(
        JSON.stringify({
          patchedCode: 'x = 1\nprint(x)',
        }),
      )
      // Fix for IndexError
      .onCall(1)
      .resolves(
        JSON.stringify({
          patchedCode: 'items = [1]\nprint(items[0])',
        }),
      );

    sandbox.stub(vscode.window, 'activeTextEditor').value({
      document: {
        languageId: 'python',
        isDirty: false,
        isUntitled: false,
        uri: { fsPath: '/test/file.py' },
      },
    } as vscode.TextEditor);

    const manager = new HealingProcessManager(context, pythonManager, configManager);

    void manager.start(false);

    // first runtime error
    await new Promise((r) => setTimeout(r, 10));

    (pythonManager as any)._onRuntimeError.fire({
      timestamp: new Date().toISOString(),
      fileName: 'file.py',
      filePath: '/test/file.py',
      exitCode: 1,
      stdout: '',
      stderr: 'NameError',
    });

    // second runtime error (after first fix fails)
    await new Promise((r) => setTimeout(r, 10));

    (pythonManager as any)._onRuntimeError.fire({
      timestamp: new Date().toISOString(),
      fileName: 'file.py',
      filePath: '/test/file.py',
      exitCode: 1,
      stdout: '',
      stderr: 'IndexError',
    });

    await new Promise<void>((resolve, reject) => {
      const stub = pythonManager.runPythonFile as sinon.SinonStub;
      const start = Date.now();

      const interval = setInterval(() => {
        if (stub.callCount === 3) {
          clearInterval(interval);
          resolve();
        }

        if (Date.now() - start > 5000) {
          clearInterval(interval);
          reject(new Error('Healing did not retry and succeed'));
        }
      }, 20);
    });

    assert.strictEqual((pythonManager.runPythonFile as sinon.SinonStub).callCount, 3);
  });

  test('LLM fixes wrong file → Patch ignored → No successful re-run', async function () {
    this.timeout(30000);

    const config: PluginConfiguration = {
      apiKey: 'fake-api-key-123456789012345678901234',
      maxIterations: 2,
      maxTimeout: 5,
      logLevels: {
        showDebug: false,
        showInfo: false,
        showWarn: false,
        showError: false,
      },
      captureRuntimeInputs: false,
    };

    const configManager = new ConfigurationManager(context);
    sandbox.stub(configManager, 'getConfiguration').resolves({
      success: true,
      data: config,
    });

    const pythonManager = new PythonExecutionManager(context);

    sandbox
      .stub(pythonManager, 'runPythonFile')
      // Initial execution fails
      .onCall(0)
      .resolves({
        exitCode: 1,
        stdout: '',
        stderr: 'NameError: name x is not defined',
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        ranFilePath: '/test/file.py',
        ranFileName: 'file.py',
      });

    sandbox.stub(SelfHealingCoordinator.prototype, 'handleRuntimeError').resolves(
      JSON.stringify({
        patchedCode: 'x = 1\nprint(x)',
        filePath: '/wrong/file.py', //
      }),
    );

    sandbox.stub(vscode.window, 'activeTextEditor').value({
      document: {
        languageId: 'python',
        isDirty: false,
        isUntitled: false,
        uri: { fsPath: '/test/file.py' },
      },
    } as vscode.TextEditor);

    const manager = new HealingProcessManager(context, pythonManager, configManager);

    void manager.start(false);

    await new Promise((resolve) => setTimeout(resolve, 10));

    // Fire runtime error for /test/file.py
    (pythonManager as any)._onRuntimeError.fire({
      timestamp: new Date().toISOString(),
      fileName: 'file.py',
      filePath: '/test/file.py',
      exitCode: 1,
      stdout: '',
      stderr: 'NameError',
    });

    await new Promise((resolve) => setTimeout(resolve, 500));

    // Python should not be re-run successfully
    assert.strictEqual(
      (pythonManager.runPythonFile as sinon.SinonStub).callCount,
      2,
      'Python should not re-run when LLM fixes wrong file',
    );
  });

  test('Network failure mid-healing → Healing aborts gracefully', async function () {
    this.timeout(30000);

    const config: PluginConfiguration = {
      apiKey: 'fake-api-key-123456789012345678901234',
      maxIterations: 2,
      maxTimeout: 5,
      logLevels: {
        showDebug: false,
        showInfo: false,
        showWarn: false,
        showError: false,
      },
      captureRuntimeInputs: false,
    };

    const configManager = new ConfigurationManager(context);
    sandbox.stub(configManager, 'getConfiguration').resolves({
      success: true,
      data: config,
    });

    const pythonManager = new PythonExecutionManager(context);

    sandbox.stub(pythonManager, 'runPythonFile').onFirstCall().resolves({
      exitCode: 1,
      stdout: '',
      stderr: 'NameError: name x is not defined',
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      ranFilePath: '/test/file.py',
      ranFileName: 'file.py',
    });

    const _llmStub = sandbox
      .stub(SelfHealingCoordinator.prototype, 'handleRuntimeError')
      .rejects(new Error('Network error: timeout'));

    sandbox.stub(vscode.window, 'activeTextEditor').value({
      document: {
        languageId: 'python',
        isDirty: false,
        isUntitled: false,
        uri: { fsPath: '/test/file.py' },
      },
    } as vscode.TextEditor);

    const manager = new HealingProcessManager(context, pythonManager, configManager);

    void manager.start(false);

    await new Promise((resolve) => setTimeout(resolve, 10));

    (pythonManager as any)._onRuntimeError.fire({
      timestamp: new Date().toISOString(),
      fileName: 'file.py',
      filePath: '/test/file.py',
      exitCode: 1,
      stdout: '',
      stderr: 'NameError',
    });

    await new Promise((resolve) => setTimeout(resolve, 300));

    assert.strictEqual(
      (pythonManager.runPythonFile as sinon.SinonStub).callCount,
      2,
      'Python should not re-run after network failure',
    );
  });

  test('Fix introduces infinite loop → maxIterations reached → Healing stops', async function () {
    this.timeout(30000);

    const config: PluginConfiguration = {
      apiKey: 'fake-api-key-123456789012345678901234',
      maxIterations: 2, // IMPORTANT
      maxTimeout: 5,
      logLevels: {
        showDebug: false,
        showInfo: false,
        showWarn: false,
        showError: false,
      },
      captureRuntimeInputs: false,
    };

    const configManager = new ConfigurationManager(context);
    sandbox.stub(configManager, 'getConfiguration').resolves({
      success: true,
      data: config,
    });

    const pythonManager = new PythonExecutionManager(context);

    sandbox
      .stub(pythonManager, 'runPythonFile')
      // Every run fails → infinite loop scenario
      .onCall(0)
      .resolves({
        exitCode: 1,
        stdout: '',
        stderr: 'Error 1',
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        ranFilePath: '/test/file.py',
        ranFileName: 'file.py',
      })
      .onCall(1)
      .resolves({
        exitCode: 1,
        stdout: '',
        stderr: 'Error 2',
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        ranFilePath: '/test/file.py',
        ranFileName: 'file.py',
      })
      .onCall(2)
      .resolves({
        exitCode: 1,
        stdout: '',
        stderr: 'Error 3',
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        ranFilePath: '/test/file.py',
        ranFileName: 'file.py',
      });

    sandbox
      .stub(SelfHealingCoordinator.prototype, 'handleRuntimeError')
      .resolves(JSON.stringify({ patchedCode: 'print("still broken")' }));

    sandbox.stub(vscode.window, 'activeTextEditor').value({
      document: {
        languageId: 'python',
        isDirty: false,
        isUntitled: false,
        uri: { fsPath: '/test/file.py' },
      },
    } as vscode.TextEditor);

    const manager = new HealingProcessManager(context, pythonManager, configManager);

    void manager.start(false);

    // Fire runtime errors until maxIterations reached
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      (pythonManager as any)._onRuntimeError.fire({
        timestamp: new Date().toISOString(),
        fileName: 'file.py',
        filePath: '/test/file.py',
        exitCode: 1,
        stdout: '',
        stderr: `Error ${i}`,
      });
    }

    assert.strictEqual(
      (pythonManager.runPythonFile as sinon.SinonStub).callCount,
      2,
      'Healing should stop after maxIterations',
    );
  });
});
