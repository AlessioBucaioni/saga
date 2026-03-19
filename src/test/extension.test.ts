import * as assert from 'assert';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { ConfigurationManager } from '../CoreOrchestrationLayer/ConfigurationManager';
import { activate, deactivate } from '../extension';
import { CommandHandler } from '../PresentationLayer/CommandHandler';
import { Logger } from '../utils/Logger';

suite('Extension Test Suite', () => {
  let sandbox: sinon.SinonSandbox;
  let mockContext: sinon.SinonStubbedInstance<vscode.ExtensionContext>;
  let mockChannel: sinon.SinonStubbedInstance<vscode.OutputChannel>;

  setup(() => {
    sandbox = sinon.createSandbox();

    // Create mock output channel
    mockChannel = {
      name: 'Self-Healing',
      append: sandbox.stub(),
      appendLine: sandbox.stub(),
      replace: sandbox.stub(),
      clear: sandbox.stub(),
      show: sandbox.stub(),
      hide: sandbox.stub(),
      dispose: sandbox.stub(),
    } as any;

    // Create mock extension context
    mockContext = {
      subscriptions: [],
      extensionUri: vscode.Uri.parse('file:///test'),
      extensionPath: '/test/path',
      globalState: {
        get: sandbox.stub(),
        update: sandbox.stub(),
        keys: sandbox.stub().returns([]),
        setKeysForSync: sandbox.stub(),
      } as any,
      workspaceState: {
        get: sandbox.stub(),
        update: sandbox.stub(),
        keys: sandbox.stub().returns([]),
      } as any,
      secrets: {
        get: sandbox.stub(),
        store: sandbox.stub(),
        delete: sandbox.stub(),
        onDidChange: sandbox.stub(),
      } as any,
      storageUri: vscode.Uri.parse('file:///test/storage'),
      globalStorageUri: vscode.Uri.parse('file:///test/globalStorage'),
      logUri: vscode.Uri.parse('file:///test/log'),
      extensionMode: vscode.ExtensionMode.Test,
      extension: {} as any,
      environmentVariableCollection: {} as any,
      asAbsolutePath: sandbox.stub().returnsArg(0),
      storagePath: '/test/storage',
      globalStoragePath: '/test/globalStorage',
      logPath: '/test/log',
    } as any;

    // Reset Logger singleton
    (Logger as any).instance = undefined;

    // Stub vscode.window methods
    sandbox.stub(vscode.window, 'createOutputChannel').returns(mockChannel as any);
    sandbox.stub(vscode.window, 'registerWebviewViewProvider').returns({
      dispose: sandbox.stub(),
    } as any);

    // Stub vscode.commands.registerCommand to prevent actual command registration
    sandbox.stub(vscode.commands, 'registerCommand').returns({
      dispose: sandbox.stub(),
    } as any);
  });

  teardown(() => {
    sandbox.restore();
    (Logger as any).instance = undefined;
    delete (global as any).extensionContext;
  });

  suite('activate', () => {
    test('Should initialize extension context globally', async () => {
      // Stub ConfigurationManager to avoid actual configuration reads
      sandbox.stub(ConfigurationManager.prototype, 'getConfiguration').resolves({
        success: true,
        data: {
          apiKey: 'test-key',
          maxTimeout: 180,
          maxIterations: 3,
          logLevels: {
            showDebug: true,
            showInfo: true,
            showWarn: true,
            showError: true,
          },
          captureRuntimeInputs: false,
        },
      });

      await activate(mockContext as any);

      assert.strictEqual((global as any).extensionContext, mockContext);
    });

    test('Should create output channel and add to subscriptions', async () => {
      sandbox.stub(ConfigurationManager.prototype, 'getConfiguration').resolves({
        success: true,
        data: {
          apiKey: 'test-key',
          maxTimeout: 180,
          maxIterations: 3,
          logLevels: {
            showDebug: true,
            showInfo: true,
            showWarn: true,
            showError: true,
          },
          captureRuntimeInputs: false,
        },
      });

      await activate(mockContext as any);

      assert.ok((vscode.window.createOutputChannel as sinon.SinonStub).calledWith('Self-Healing'));
      assert.ok(mockContext.subscriptions.includes(mockChannel as any));
    });

    test('Should initialize Logger with configuration log levels', async () => {
      const customLogLevels = {
        showDebug: false,
        showInfo: true,
        showWarn: true,
        showError: true,
      };

      sandbox.stub(ConfigurationManager.prototype, 'getConfiguration').resolves({
        success: true,
        data: {
          apiKey: 'test-key',
          maxTimeout: 180,
          maxIterations: 3,
          logLevels: customLogLevels,
          captureRuntimeInputs: false,
        },
      });

      await activate(mockContext as any);

      assert.strictEqual(Logger.isInitialized(), true);
      const logger = Logger.getInstance('Test');
      assert.ok(logger);
    });

    test('Should use default log levels when configuration fails', async () => {
      sandbox.stub(ConfigurationManager.prototype, 'getConfiguration').resolves({
        success: false,
        error: 'Configuration error',
      });

      await activate(mockContext as any);

      assert.strictEqual(Logger.isInitialized(), true);
    });

    test('Should use default log levels when configuration data is undefined', async () => {
      sandbox.stub(ConfigurationManager.prototype, 'getConfiguration').resolves({
        success: true,
        data: undefined,
      });

      await activate(mockContext as any);

      assert.strictEqual(Logger.isInitialized(), true);
    });

    test('Should initialize ConfigurationManager', async () => {
      const configManagerStub = sandbox
        .stub(ConfigurationManager.prototype, 'getConfiguration')
        .resolves({
          success: true,
          data: {
            apiKey: 'test-key',
            maxTimeout: 180,
            maxIterations: 3,
            logLevels: {
              showDebug: true,
              showInfo: true,
              showWarn: true,
              showError: true,
            },
            captureRuntimeInputs: false,
          },
        });

      await activate(mockContext as any);

      assert.ok(configManagerStub.called);
    });

    test('Should register webview provider for settings GUI', async () => {
      sandbox.stub(ConfigurationManager.prototype, 'getConfiguration').resolves({
        success: true,
        data: {
          apiKey: 'test-key',
          maxTimeout: 180,
          maxIterations: 3,
          logLevels: {
            showDebug: true,
            showInfo: true,
            showWarn: true,
            showError: true,
          },
          captureRuntimeInputs: false,
        },
      });

      await activate(mockContext as any);

      assert.ok(
        (vscode.window.registerWebviewViewProvider as sinon.SinonStub).calledWith(
          CommandHandler.viewType,
          sinon.match.instanceOf(CommandHandler),
        ),
      );
    });

    test('Should register start and stop commands', async () => {
      sandbox.stub(ConfigurationManager.prototype, 'getConfiguration').resolves({
        success: true,
        data: {
          apiKey: 'test-key',
          maxTimeout: 180,
          maxIterations: 3,
          logLevels: {
            showDebug: true,
            showInfo: true,
            showWarn: true,
            showError: true,
          },
          captureRuntimeInputs: false,
        },
      });

      await activate(mockContext as any);

      // Commands should be added to subscriptions
      // We can't easily verify the exact commands without more intrusive mocking,
      // but we can verify subscriptions were added
      assert.ok(mockContext.subscriptions.length > 1);
    });
  });

  suite('deactivate', () => {
    test('Should remove global extension context reference', () => {
      (global as any).extensionContext = mockContext;

      deactivate();

      assert.strictEqual((global as any).extensionContext, undefined);
    });

    test('Should handle deactivation when context was never set', () => {
      delete (global as any).extensionContext;

      // Should not throw
      assert.doesNotThrow(() => {
        deactivate();
      });
    });
  });

  suite('renderSettingsGUI (indirectly tested through activate)', () => {
    test('Should create CommandHandler and register it', async () => {
      sandbox.stub(ConfigurationManager.prototype, 'getConfiguration').resolves({
        success: true,
        data: {
          apiKey: 'test-key',
          maxTimeout: 180,
          maxIterations: 3,
          logLevels: {
            showDebug: true,
            showInfo: true,
            showWarn: true,
            showError: true,
          },
          captureRuntimeInputs: false,
        },
      });

      const registerStub = vscode.window.registerWebviewViewProvider as sinon.SinonStub;

      await activate(mockContext as any);

      assert.ok(registerStub.calledOnce);
      assert.strictEqual(registerStub.firstCall.args[0], CommandHandler.viewType);
      assert.ok(registerStub.firstCall.args[1] instanceof CommandHandler);
    });

    test('Should add webview provider to subscriptions', async () => {
      sandbox.stub(ConfigurationManager.prototype, 'getConfiguration').resolves({
        success: true,
        data: {
          apiKey: 'test-key',
          maxTimeout: 180,
          maxIterations: 3,
          logLevels: {
            showDebug: true,
            showInfo: true,
            showWarn: true,
            showError: true,
          },
          captureRuntimeInputs: false,
        },
      });

      const disposable = { dispose: sandbox.stub() };
      (vscode.window.registerWebviewViewProvider as sinon.SinonStub).returns(disposable);

      await activate(mockContext as any);

      assert.ok(mockContext.subscriptions.includes(disposable as any));
    });
  });
});
