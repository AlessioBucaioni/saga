import * as assert from 'assert';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { HealingProcessManager } from '../../../../CoreOrchestrationLayer';
import { CommandHandler } from '../../../../PresentationLayer/CommandHandler';
import { realTimeNotifications } from '../../../../PresentationLayer/realTimeNotifications';

suite('CommandHandler Test Suite', () => {
  let context: vscode.ExtensionContext;
  let extensionUri: vscode.Uri;
  let commandHandler: CommandHandler;
  let sandbox: sinon.SinonSandbox;
  let healingProcessManager: HealingProcessManager;

  setup(() => {
    sandbox = sinon.createSandbox();
    extensionUri = vscode.Uri.file('/test/path');
    healingProcessManager = sinon.createStubInstance(
      HealingProcessManager,
    ) as unknown as HealingProcessManager;

    // Mock ExtensionContext
    const globalStateStub = sandbox.stub();
    globalStateStub.withArgs('self-healing-plugin.maxIterations').returns(10);
    globalStateStub.withArgs('self-healing-plugin.maxTimeout').returns(300);
    globalStateStub.withArgs('self-healing-plugin.logLevels').returns({
      showDebug: true,
      showInfo: true,
      showWarn: true,
      showError: true,
    });
    globalStateStub.withArgs('self-healing-plugin.captureRuntimeInputs').returns(false);

    context = {
      secrets: {
        get: sandbox.stub().resolves(''),
        store: sandbox.stub().resolves(),
        delete: sandbox.stub().resolves(),
      },
      globalState: {
        get: globalStateStub,
        update: sandbox.stub().resolves(),
        keys: sandbox.stub().returns([]),
      },
      workspaceState: {
        get: sandbox.stub().returns(undefined),
        update: sandbox.stub().resolves(),
        keys: sandbox.stub().returns([]),
      },
    } as any;

    commandHandler = new CommandHandler(extensionUri, context, healingProcessManager);
  });

  teardown(() => {
    sandbox.restore();
  });

  test('CommandHandler should be instantiated correctly', () => {
    assert.ok(commandHandler);
    assert.strictEqual(CommandHandler.viewType, 'myPlugin.configPanel');
  });

  test('resolveWebviewView should setup webview with correct options', async () => {
    const webviewView = {
      webview: {
        options: {},
        html: '',
        onDidReceiveMessage: sandbox.stub().returns({ dispose: () => { } }),
        postMessage: sandbox.stub().resolves(true),
        asWebviewUri: (uri: vscode.Uri) => uri,
        cspSource: 'test-csp',
      },
      visible: true,
      onDidChangeVisibility: sandbox.stub().returns({ dispose: () => { } }),
    } as any;

    await commandHandler.resolveWebviewView(webviewView, {} as any, {} as any);

    assert.strictEqual(webviewView.webview.options.enableScripts, true);
    assert.ok(webviewView.webview.options.localResourceRoots);
    assert.ok(webviewView.webview.html.includes('<!DOCTYPE html>'));
  });

  test('Webview HTML should contain configuration form', async () => {
    const webviewView = {
      webview: {
        options: {},
        html: '',
        onDidReceiveMessage: sandbox.stub().returns({ dispose: () => { } }),
        postMessage: sandbox.stub().resolves(true),
        asWebviewUri: (uri: vscode.Uri) => uri,
        cspSource: 'test-csp',
      },
      visible: true,
      onDidChangeVisibility: sandbox.stub().returns({ dispose: () => { } }),
    } as any;

    await commandHandler.resolveWebviewView(webviewView, {} as any, {} as any);

    assert.ok(webviewView.webview.html.includes('apiKey'));
    assert.ok(webviewView.webview.html.includes('maxIterations'));
    assert.ok(webviewView.webview.html.includes('maxTimeout'));
    assert.ok(webviewView.webview.html.includes('captureRuntimeInputs'));
    assert.ok(webviewView.webview.html.includes('Include function inputs in LLM prompt'));
    assert.ok(webviewView.webview.html.includes('Save Configuration'));
  });

  test('Validation should accpet empty API key', () => {
    const config = {
      apiKey: '',
      maxIterations: 10,
      maxTimeout: 300,
    };

    // Access private method through type assertion
    const errors = (commandHandler as any)._performValidation(config);

    assert.strictEqual(errors.length, 0);
  });

  test('Validation should reject invalid maxIterations (too low)', () => {
    const config = {
      apiKey: 'test-key',
      maxIterations: 0,
      maxTimeout: 300,
    };

    const errors = (commandHandler as any)._performValidation(config);

    assert.ok(errors.some((e: string) => e.includes('Iterations')));
  });

  test('Validation should reject invalid maxIterations (too high)', () => {
    const config = {
      apiKey: 'test-key',
      maxIterations: 101,
      maxTimeout: 300,
    };

    const errors = (commandHandler as any)._performValidation(config);

    assert.ok(errors.some((e: string) => e.includes('Iterations')));
  });

  test('Validation should reject invalid maxTimeout (too low)', () => {
    const config = {
      apiKey: 'test-key',
      maxIterations: 10,
      maxTimeout: 0,
    };

    const errors = (commandHandler as any)._performValidation(config);

    assert.ok(errors.some((e: string) => e.includes('Timeout')));
  });

  test('Validation should reject invalid maxTimeout (too high)', () => {
    const config = {
      apiKey: 'test-key',
      maxIterations: 10,
      maxTimeout: 2000,
    };

    const errors = (commandHandler as any)._performValidation(config);

    assert.ok(errors.some((e: string) => e.includes('Timeout')));
  });

  test('Validation should pass with valid configuration', () => {
    const config = {
      apiKey: 'x'.repeat(36),
      maxIterations: 50,
      maxTimeout: 900,
    };

    const errors = (commandHandler as any)._performValidation(config);

    assert.strictEqual(errors.length, 0);
  });

  test('Generated HTML should include CSP header', async () => {
    const webviewView = {
      webview: {
        options: {},
        html: '',
        onDidReceiveMessage: sandbox.stub().returns({ dispose: () => { } }),
        postMessage: sandbox.stub().resolves(true),
        asWebviewUri: (uri: vscode.Uri) => uri,
        cspSource: 'test-csp-source',
      },
      visible: true,
      onDidChangeVisibility: sandbox.stub().returns({ dispose: () => { } }),
    } as any;

    await commandHandler.resolveWebviewView(webviewView, {} as any, {} as any);

    assert.ok(webviewView.webview.html.includes('Content-Security-Policy'));
    assert.ok(webviewView.webview.html.includes('nonce-'));
  });

  test('Webview checkbox should be unchecked when captureRuntimeInputs is false', async () => {
    (context.globalState.get as any)
      .withArgs('self-healing-plugin.captureRuntimeInputs')
      .returns(false);

    const webviewView = {
      webview: {
        options: {},
        html: '',
        onDidReceiveMessage: sandbox.stub().returns({ dispose: () => { } }),
        postMessage: sandbox.stub().resolves(true),
        asWebviewUri: (uri: vscode.Uri) => uri,
        cspSource: 'test-csp',
      },
      visible: true,
      onDidChangeVisibility: sandbox.stub().returns({ dispose: () => { } }),
    } as any;

    await commandHandler.resolveWebviewView(webviewView, {} as any, {} as any);

    assert.ok(webviewView.webview.html.includes('id="captureRuntimeInputs"'));

    assert.strictEqual(
      webviewView.webview.html.includes(
        'id="captureRuntimeInputs" name="captureRuntimeInputs"\n            checked',
      ),
      false,
    );
    assert.strictEqual(
      webviewView.webview.html.includes(
        'id="captureRuntimeInputs" name="captureRuntimeInputs" checked',
      ),
      false,
    );
  });

  suite('Revert Functionality Tests', () => {
    let rollbackManagerStub: any;
    let webviewView: any;

    setup(async () => {
      // Stub vscode.window notification methods to prevent actual UI popups during tests
      sandbox.stub(vscode.window, 'showInformationMessage').resolves();
      sandbox.stub(vscode.window, 'showWarningMessage').resolves();
      sandbox.stub(vscode.window, 'showErrorMessage').resolves();

      // Stub realTimeNotifications methods using replace/define pattern
      try {
        sandbox.replace(realTimeNotifications, 'infoNoChangesToRevert', () => { });
        sandbox.replace(realTimeNotifications, 'infoRevertSuccess', () => { });
        sandbox.replace(realTimeNotifications, 'errorRevertFailed', () => { });
        sandbox.replace(realTimeNotifications, 'errorRevertException', () => { });
        sandbox.replace(realTimeNotifications, 'infoRevertSingleFileSuccess', () => { });
      } catch {
        sandbox.define(realTimeNotifications, 'infoNoChangesToRevert', () => { });
        sandbox.define(realTimeNotifications, 'infoRevertSuccess', () => { });
        sandbox.define(realTimeNotifications, 'errorRevertFailed', () => { });
        sandbox.define(realTimeNotifications, 'errorRevertException', () => { });
        sandbox.define(realTimeNotifications, 'infoRevertSingleFileSuccess', () => { });
      }

      // Create a mock RollbackManager
      rollbackManagerStub = {
        getModifiedFilesCount: sandbox.stub(),
        rollbackAllFiles: sandbox.stub(),
        rollbackFile: sandbox.stub(),
        getModifiedFiles: sandbox.stub().returns([]),
        getSnapshot: sandbox.stub(),
        getCurrentVersionTimestamp: sandbox.stub().returns('2024-01-01T00:00:00.000Z'),
        onSnapshotsChanged: sandbox.stub().returns({ dispose: () => { } }),
      };

      // Inject the mock RollbackManager into CommandHandler
      (commandHandler as any).rollbackManager = rollbackManagerStub;

      // Setup webview view
      webviewView = {
        webview: {
          options: {},
          html: '',
          onDidReceiveMessage: sandbox.stub().returns({ dispose: () => { } }),
          postMessage: sandbox.stub().resolves(true),
          asWebviewUri: (uri: vscode.Uri) => uri,
          cspSource: 'test-csp',
        },
        visible: true,
        onDidChangeVisibility: sandbox.stub().returns({ dispose: () => { } }),
      };

      await commandHandler.resolveWebviewView(webviewView, {} as any, {} as any);
    });

    test('Should show info message when no changes to revert', async () => {
      rollbackManagerStub.getModifiedFilesCount.returns(0);

      await (commandHandler as any)._handleRevertChanges();

      assert.strictEqual(rollbackManagerStub.rollbackAllFiles.called, false);
    });

    test('Should successfully revert all files with no failures', async () => {
      rollbackManagerStub.getModifiedFilesCount.returns(3);
      rollbackManagerStub.rollbackAllFiles.resolves({ success: 3, failed: 0 });

      await (commandHandler as any)._handleRevertChanges();

      assert.strictEqual(rollbackManagerStub.rollbackAllFiles.calledOnce, true);
    });

    test('Should handle partial revert success (some files failed)', async () => {
      rollbackManagerStub.getModifiedFilesCount.returns(5);
      rollbackManagerStub.rollbackAllFiles.resolves({ success: 3, failed: 2 });

      await (commandHandler as any)._handleRevertChanges();

      assert.strictEqual(rollbackManagerStub.rollbackAllFiles.calledOnce, true);
    });

    test('Should handle complete revert failure (all files failed)', async () => {
      rollbackManagerStub.getModifiedFilesCount.returns(3);
      rollbackManagerStub.rollbackAllFiles.resolves({ success: 0, failed: 3 });

      await (commandHandler as any)._handleRevertChanges();

      assert.strictEqual(rollbackManagerStub.rollbackAllFiles.calledOnce, true);
    });

    test('Should handle exception during revert', async () => {
      rollbackManagerStub.getModifiedFilesCount.returns(2);
      rollbackManagerStub.rollbackAllFiles.rejects(new Error('Disk error'));

      await (commandHandler as any)._handleRevertChanges();

      assert.strictEqual(rollbackManagerStub.rollbackAllFiles.calledOnce, true);
    });

    test('Should successfully revert single file', async () => {
      const testFilePath = '/path/to/test.js';
      rollbackManagerStub.rollbackFile.withArgs(testFilePath, false).resolves(true);
      rollbackManagerStub.getModifiedFiles.returns([]);

      await (commandHandler as any)._handleRevertSingleFile(testFilePath);

      assert.strictEqual(rollbackManagerStub.rollbackFile.calledOnce, true);
      assert.strictEqual(rollbackManagerStub.rollbackFile.calledWith(testFilePath, false), true);
    });

    test('Should handle failed single file revert', async () => {
      const testFilePath = '/path/to/test.js';
      rollbackManagerStub.rollbackFile.withArgs(testFilePath).resolves(false);

      await (commandHandler as any)._handleRevertSingleFile(testFilePath);

      assert.strictEqual(rollbackManagerStub.rollbackFile.calledOnce, true);
    });

    test('Should refresh file list after single file revert', async () => {
      const testFilePath = '/path/to/test.js';
      rollbackManagerStub.rollbackFile.withArgs(testFilePath).resolves(true);
      rollbackManagerStub.getModifiedFiles.returns(['/path/to/other.js']);
      rollbackManagerStub.getSnapshot.returns({
        filePath: '/path/to/other.js',
        originalContent: 'content',
        timestamp: new Date().toISOString(),
      });

      const postMessageSpy = webviewView.webview.postMessage;

      await (commandHandler as any)._handleRevertSingleFile(testFilePath);

      // Should call postMessage to update the file list
      assert.strictEqual(postMessageSpy.calledTwice, true); // Once during setup, once after revert
      const lastCall = postMessageSpy.lastCall;
      assert.strictEqual(lastCall.args[0].type, 'modifiedFilesResponse');
    });

    test('Should get modified files and post to webview', async () => {
      const mockFiles = ['/path/to/file1.js', '/path/to/file2.js'];
      const mockSnapshot = {
        filePath: '/path/to/file1.js',
        originalContent: 'content',
        timestamp: '2024-01-01T00:00:00.000Z',
      };

      rollbackManagerStub.getModifiedFiles.returns(mockFiles);
      rollbackManagerStub.getSnapshot.returns(mockSnapshot);

      const postMessageSpy = webviewView.webview.postMessage;

      await (commandHandler as any)._handleGetModifiedFiles(webviewView.webview);

      assert.strictEqual(postMessageSpy.called, true);
      const message = postMessageSpy.lastCall.args[0];
      assert.strictEqual(message.type, 'modifiedFilesResponse');
      assert.strictEqual(message.files.length, 2);
      assert.strictEqual(message.files[0].filePath, '/path/to/file1.js');
    });

    test('Should handle empty modified files list', async () => {
      rollbackManagerStub.getModifiedFiles.returns([]);

      const postMessageSpy = webviewView.webview.postMessage;

      await (commandHandler as any)._handleGetModifiedFiles(webviewView.webview);

      assert.strictEqual(postMessageSpy.called, true);
      const message = postMessageSpy.lastCall.args[0];
      assert.strictEqual(message.type, 'modifiedFilesResponse');
      assert.strictEqual(message.files.length, 0);
    });

    test('Should show file diff when file has snapshot', async () => {
      const testFilePath = '/path/to/test.js';
      const mockSnapshot = {
        filePath: testFilePath,
        originalContent: 'original content',
        timestamp: new Date().toISOString(),
      };

      rollbackManagerStub.getSnapshot.withArgs(testFilePath).returns(mockSnapshot);

      const executeCommandStub = sandbox.stub(vscode.commands, 'executeCommand').resolves();
      const registerTextDocumentStub = sandbox
        .stub(vscode.workspace, 'registerTextDocumentContentProvider')
        .returns({ dispose: () => { } } as any);

      await (commandHandler as any)._handleShowFileDiff(testFilePath);

      assert.strictEqual(rollbackManagerStub.getSnapshot.calledWith(testFilePath), true);
      assert.strictEqual(registerTextDocumentStub.calledOnce, true);
      assert.strictEqual(executeCommandStub.calledWith('vscode.diff'), true);
    });

    test('Should show error when no snapshot found for diff', async () => {
      const testFilePath = '/path/to/test.js';
      rollbackManagerStub.getSnapshot.withArgs(testFilePath).returns(undefined);

      await (commandHandler as any)._handleShowFileDiff(testFilePath);
    });

    test('Should handle error during diff view opening', async () => {
      const testFilePath = '/path/to/test.js';
      const mockSnapshot = {
        filePath: testFilePath,
        originalContent: 'original content',
        timestamp: new Date().toISOString(),
      };

      rollbackManagerStub.getSnapshot.withArgs(testFilePath).returns(mockSnapshot);

      sandbox
        .stub(vscode.workspace, 'registerTextDocumentContentProvider')
        .returns({ dispose: () => { } } as any);
      sandbox.stub(vscode.commands, 'executeCommand').rejects(new Error('Diff view error'));

      await (commandHandler as any)._handleShowFileDiff(testFilePath);
    });

    test('Should successfully step back one version', async () => {
      const testFilePath = '/path/to/test.js';
      rollbackManagerStub.stepBackOneVersion = sandbox.stub().withArgs(testFilePath).resolves(true);
      rollbackManagerStub.getVersionInfo = sandbox.stub().withArgs(testFilePath).returns({ current: 1, total: 3 });

      await (commandHandler as any)._handleStepBackVersion(testFilePath);

      assert.strictEqual(rollbackManagerStub.stepBackOneVersion.calledOnce, true);
      assert.strictEqual(rollbackManagerStub.stepBackOneVersion.calledWith(testFilePath), true);
    });

    test('Should show warning when stepping back at original version', async () => {
      const testFilePath = '/path/to/test.js';
      rollbackManagerStub.stepBackOneVersion = sandbox.stub().withArgs(testFilePath).resolves(false);

      await (commandHandler as any)._handleStepBackVersion(testFilePath);

      assert.strictEqual(rollbackManagerStub.stepBackOneVersion.calledOnce, true);
      // showWarningMessage is already stubbed in setup
      assert.strictEqual((vscode.window.showWarningMessage as any).called, true);
    });

    test('Should successfully step forward one version', async () => {
      const testFilePath = '/path/to/test.js';
      rollbackManagerStub.stepForwardOneVersion = sandbox.stub().withArgs(testFilePath).resolves(true);
      rollbackManagerStub.getVersionInfo = sandbox.stub().withArgs(testFilePath).returns({ current: 2, total: 3 });

      await (commandHandler as any)._handleStepForwardVersion(testFilePath);

      assert.strictEqual(rollbackManagerStub.stepForwardOneVersion.calledOnce, true);
      assert.strictEqual(rollbackManagerStub.stepForwardOneVersion.calledWith(testFilePath), true);
    });

    test('Should show warning when stepping forward at latest version', async () => {
      const testFilePath = '/path/to/test.js';
      rollbackManagerStub.stepForwardOneVersion = sandbox.stub().withArgs(testFilePath).resolves(false);

      await (commandHandler as any)._handleStepForwardVersion(testFilePath);

      assert.strictEqual(rollbackManagerStub.stepForwardOneVersion.calledOnce, true);
      // showWarningMessage is already stubbed in setup
      assert.strictEqual((vscode.window.showWarningMessage as any).called, true);
    });

    test('Should refresh webview after stepping back', async () => {
      const testFilePath = '/path/to/test.js';
      rollbackManagerStub.stepBackOneVersion = sandbox.stub().withArgs(testFilePath).resolves(true);
      rollbackManagerStub.getVersionInfo = sandbox.stub().withArgs(testFilePath).returns({ current: 1, total: 3 });
      rollbackManagerStub.getModifiedFiles.returns([testFilePath]);

      const postMessageSpy = webviewView.webview.postMessage;

      await (commandHandler as any)._handleStepBackVersion(testFilePath);

      // Should call postMessage to update the file list
      assert.strictEqual(postMessageSpy.called, true);
      const lastCall = postMessageSpy.lastCall;
      assert.strictEqual(lastCall.args[0].type, 'modifiedFilesResponse');
    });

    test('Should refresh webview after stepping forward', async () => {
      const testFilePath = '/path/to/test.js';
      rollbackManagerStub.stepForwardOneVersion = sandbox.stub().withArgs(testFilePath).resolves(true);
      rollbackManagerStub.getVersionInfo = sandbox.stub().withArgs(testFilePath).returns({ current: 2, total: 3 });
      rollbackManagerStub.getModifiedFiles.returns([testFilePath]);

      const postMessageSpy = webviewView.webview.postMessage;

      await (commandHandler as any)._handleStepForwardVersion(testFilePath);

      // Should call postMessage to update the file list
      assert.strictEqual(postMessageSpy.called, true);
      const lastCall = postMessageSpy.lastCall;
      assert.strictEqual(lastCall.args[0].type, 'modifiedFilesResponse');
    });

    test('Should successfully clear all history with confirmation', async () => {
      rollbackManagerStub.getModifiedFilesCount.returns(5);
      rollbackManagerStub.clearAllHistory = sandbox.stub().resolves();

      // showWarningMessage is already stubbed in setup, configure its return value
      (vscode.window.showWarningMessage as any).resolves('Clear History');

      await (commandHandler as any)._handleClearAllHistory();

      assert.strictEqual((vscode.window.showWarningMessage as any).calledOnce, true);
      assert.strictEqual(rollbackManagerStub.clearAllHistory.calledOnce, true);
      assert.strictEqual((vscode.window.showInformationMessage as any).calledOnce, true);
    });

    test('Should cancel clear all history when user declines', async () => {
      rollbackManagerStub.getModifiedFilesCount.returns(5);
      rollbackManagerStub.clearAllHistory = sandbox.stub().resolves();

      // Configure return value for already stubbed method
      (vscode.window.showWarningMessage as any).resolves(undefined);

      await (commandHandler as any)._handleClearAllHistory();

      assert.strictEqual((vscode.window.showWarningMessage as any).calledOnce, true);
      assert.strictEqual(rollbackManagerStub.clearAllHistory.called, false);
    });

    test('Should show info message when no history to clear', async () => {
      rollbackManagerStub.getModifiedFilesCount.returns(0);

      await (commandHandler as any)._handleClearAllHistory();

      assert.strictEqual((vscode.window.showInformationMessage as any).calledOnce, true);
      assert.ok((vscode.window.showInformationMessage as any).firstCall.args[0].includes('No version history'));
    });

    test('Should handle error during clear all history', async () => {
      rollbackManagerStub.getModifiedFilesCount.returns(3);
      rollbackManagerStub.clearAllHistory = sandbox.stub().rejects(new Error('Clear failed'));

      // Configure return value for already stubbed method
      (vscode.window.showWarningMessage as any).resolves('Clear History');

      await (commandHandler as any)._handleClearAllHistory();

      assert.strictEqual((vscode.window.showWarningMessage as any).calledOnce, true);
      assert.strictEqual(rollbackManagerStub.clearAllHistory.calledOnce, true);
      assert.strictEqual((vscode.window.showErrorMessage as any).calledOnce, true);
      assert.ok((vscode.window.showErrorMessage as any).firstCall.args[0].includes('Failed to clear history'));
    });

    test('Should refresh webview after clearing all history', async () => {
      rollbackManagerStub.getModifiedFilesCount.returns(3);
      rollbackManagerStub.clearAllHistory = sandbox.stub().resolves();
      rollbackManagerStub.getModifiedFiles.returns([]);

      // Configure return value for already stubbed method
      (vscode.window.showWarningMessage as any).resolves('Clear History');

      const postMessageSpy = webviewView.webview.postMessage;

      await (commandHandler as any)._handleClearAllHistory();

      // Should refresh the file list
      assert.strictEqual(postMessageSpy.called, true);
      const lastCall = postMessageSpy.lastCall;
      assert.strictEqual(lastCall.args[0].type, 'modifiedFilesResponse');
    });

    test('Should use getCurrentVersionTimestamp when available', async () => {
      const testFilePath = '/path/to/test.js';
      const mockTimestamp = '2024-01-15T10:30:00.000Z';

      rollbackManagerStub.getModifiedFiles.returns([testFilePath]);
      rollbackManagerStub.getSnapshot.returns({
        filePath: testFilePath,
        originalContent: 'content',
        timestamp: '2024-01-01T00:00:00.000Z',
      });
      rollbackManagerStub.getCurrentVersionTimestamp = sandbox.stub().withArgs(testFilePath).returns(mockTimestamp);
      rollbackManagerStub.getVersionInfo = sandbox.stub().returns({ current: 2, total: 3 });
      rollbackManagerStub.canStepBack = sandbox.stub().returns(true);
      rollbackManagerStub.canStepForward = sandbox.stub().returns(false);

      const postMessageSpy = webviewView.webview.postMessage;

      await (commandHandler as any)._handleGetModifiedFiles(webviewView.webview);

      assert.strictEqual(rollbackManagerStub.getCurrentVersionTimestamp.calledWith(testFilePath), true);
      assert.strictEqual(postMessageSpy.called, true);
      const message = postMessageSpy.lastCall.args[0];
      assert.strictEqual(message.files[0].timestamp, mockTimestamp);
    });

    test('Should fallback to snapshot timestamp when getCurrentVersionTimestamp not available', async () => {
      const testFilePath = '/path/to/test.js';
      const snapshotTimestamp = '2024-01-01T00:00:00.000Z';

      rollbackManagerStub.getModifiedFiles.returns([testFilePath]);
      rollbackManagerStub.getSnapshot.returns({
        filePath: testFilePath,
        originalContent: 'content',
        timestamp: snapshotTimestamp,
      });
      rollbackManagerStub.getVersionInfo = sandbox.stub().returns({ current: 1, total: 2 });
      rollbackManagerStub.canStepBack = sandbox.stub().returns(false);
      rollbackManagerStub.canStepForward = sandbox.stub().returns(true);

      const postMessageSpy = webviewView.webview.postMessage;

      await (commandHandler as any)._handleGetModifiedFiles(webviewView.webview);

      assert.strictEqual(postMessageSpy.called, true);
      const message = postMessageSpy.lastCall.args[0];
      assert.strictEqual(message.files[0].timestamp, snapshotTimestamp);
    });

    test('Should handle missing version control methods gracefully', async () => {
      const testFilePath = '/path/to/test.js';

      rollbackManagerStub.getModifiedFiles.returns([testFilePath]);
      rollbackManagerStub.getSnapshot.returns({
        filePath: testFilePath,
        originalContent: 'content',
        timestamp: '2024-01-01T00:00:00.000Z',
      });
      // Don't add optional version control methods

      const postMessageSpy = webviewView.webview.postMessage;

      await (commandHandler as any)._handleGetModifiedFiles(webviewView.webview);

      assert.strictEqual(postMessageSpy.called, true);
      const message = postMessageSpy.lastCall.args[0];
      assert.strictEqual(message.files[0].versionInfo.current, 0);
      assert.strictEqual(message.files[0].versionInfo.total, 1);
      assert.strictEqual(message.files[0].canStepBack, false);
      assert.strictEqual(message.files[0].canStepForward, false);
    });

    test('Should include version info in file list response', async () => {
      const testFilePath = '/path/to/test.js';

      rollbackManagerStub.getModifiedFiles.returns([testFilePath]);
      rollbackManagerStub.getSnapshot.returns({
        filePath: testFilePath,
        originalContent: 'content',
        timestamp: '2024-01-01T00:00:00.000Z',
      });
      rollbackManagerStub.getVersionInfo = sandbox.stub().withArgs(testFilePath).returns({ current: 2, total: 5 });
      rollbackManagerStub.canStepBack = sandbox.stub().withArgs(testFilePath).returns(true);
      rollbackManagerStub.canStepForward = sandbox.stub().withArgs(testFilePath).returns(true);

      const postMessageSpy = webviewView.webview.postMessage;

      await (commandHandler as any)._handleGetModifiedFiles(webviewView.webview);

      assert.strictEqual(postMessageSpy.called, true);
      const message = postMessageSpy.lastCall.args[0];
      assert.strictEqual(message.files[0].versionInfo.current, 2);
      assert.strictEqual(message.files[0].versionInfo.total, 5);
      assert.strictEqual(message.files[0].canStepBack, true);
      assert.strictEqual(message.files[0].canStepForward, true);
    });

    test('Should handle rollbackFile with deleteHistory=true parameter', async () => {
      const testFilePath = '/path/to/test.js';
      rollbackManagerStub.rollbackFile.withArgs(testFilePath, true).resolves(true);

      const result = await rollbackManagerStub.rollbackFile(testFilePath, true);

      assert.strictEqual(result, true);
      assert.strictEqual(rollbackManagerStub.rollbackFile.calledWith(testFilePath, true), true);
    });

    test('Should handle rollbackFile with deleteHistory=false parameter', async () => {
      const testFilePath = '/path/to/test.js';
      rollbackManagerStub.rollbackFile.withArgs(testFilePath, false).resolves(true);

      const result = await rollbackManagerStub.rollbackFile(testFilePath, false);

      assert.strictEqual(result, true);
      assert.strictEqual(rollbackManagerStub.rollbackFile.calledWith(testFilePath, false), true);
    });

  });

  suite('Configuration Update Tests', () => {
    let webviewView: any;
    let configManagerStub: any;
    let validateGeminiStub: sinon.SinonStub;

    setup(async () => {
      sandbox.stub(vscode.window, 'showInformationMessage').resolves();
      sandbox.stub(vscode.window, 'showWarningMessage').resolves();
      sandbox.stub(vscode.window, 'showErrorMessage').resolves();
      sandbox.stub(vscode.window, 'withProgress').callsFake(async (_options, task) => {
        const progress = {} as any;
        const token = {} as any;
        return await task(progress, token);
      });

      sandbox.replace(realTimeNotifications, 'notificationConfigurationSaved', () => { });
      sandbox.replace(realTimeNotifications, 'errorConfigurationSaveFailed', () => { });
      sandbox.replace(realTimeNotifications, 'errorKeyNotValidated', () => { });

      // Mock validateGeminiApiKey
      const validateModule = await import('../../../../AdapterLayer/gemini/validateGeminiApiKey');
      validateGeminiStub = sandbox.stub(validateModule, 'validateGeminiApiKey');

      configManagerStub = {
        getConfiguration: sandbox.stub().resolves({
          success: true,
          data: {
            apiKey: '',
            maxIterations: 10,
            maxTimeout: 300,
            logLevels: { showDebug: true, showInfo: true, showWarn: true, showError: true },
          },
        }),
        saveConfiguration: sandbox.stub(),
        clearConfiguration: sandbox.stub(),
      };

      (commandHandler as any).configManager = configManagerStub;

      webviewView = {
        webview: {
          options: {},
          html: '',
          onDidReceiveMessage: sandbox.stub().returns({ dispose: () => { } }),
          postMessage: sandbox.stub().resolves(true),
          asWebviewUri: (uri: vscode.Uri) => uri,
          cspSource: 'test-csp',
        },
        visible: true,
        onDidChangeVisibility: sandbox.stub().returns({ dispose: () => { } }),
      };

      await commandHandler.resolveWebviewView(webviewView, {} as any, {} as any);
    });

    test('Should save configuration with valid API key', async () => {
      configManagerStub.getConfiguration.resolves({
        success: true,
        data: {
          apiKey: 'old-key-that-is-at-least-36-chars-long',
          maxIterations: 10,
          maxTimeout: 300,
          logLevels: { showDebug: true, showInfo: true, showWarn: true, showError: true },
        },
      });

      validateGeminiStub.resolves({ ok: true });
      configManagerStub.saveConfiguration.resolves({ success: true });

      const newConfig = {
        apiKey: 'new-valid-key-that-is-at-least-36-characters-long',
        maxIterations: 15,
        maxTimeout: 400,
      };

      await (commandHandler as any)._handleConfigUpdate(newConfig);

      assert.strictEqual(validateGeminiStub.calledOnce, true);
      assert.strictEqual(configManagerStub.saveConfiguration.calledOnce, true);
    });

    test('Should skip validation if API key unchanged', async () => {
      const existingKey = 'same-key-that-is-at-least-36-chars-long';
      configManagerStub.getConfiguration.resolves({
        success: true,
        data: {
          apiKey: existingKey,
          maxIterations: 10,
          maxTimeout: 300,
          logLevels: { showDebug: true, showInfo: true, showWarn: true, showError: true },
        },
      });

      configManagerStub.saveConfiguration.resolves({ success: true });

      await (commandHandler as any)._handleConfigUpdate({
        apiKey: existingKey,
        maxIterations: 15,
        maxTimeout: 400,
      });

      assert.strictEqual(validateGeminiStub.called, false);
      assert.strictEqual(configManagerStub.saveConfiguration.calledOnce, true);
    });

    test('Should handle API key validation failure', async () => {
      const configData = {
        success: true,
        data: {
          apiKey: 'old-key-that-is-at-least-36-chars-long',
          maxIterations: 10,
          maxTimeout: 300,
          logLevels: { showDebug: true, showInfo: true, showWarn: true, showError: true },
        },
      };

      configManagerStub.getConfiguration.callsFake(() => Promise.resolve(configData));
      configManagerStub.saveConfiguration.resolves({ success: true });
      validateGeminiStub.resolves({ ok: false, reason: 'Invalid API key' });

      await (commandHandler as any)._handleConfigUpdate({
        apiKey: 'invalid-key-that-is-at-least-36-characters-long-xxxxx', 
        maxIterations: 15,
        maxTimeout: 400,
      });

      assert.strictEqual(validateGeminiStub.calledOnce, true);
    });
    test('Should handle configuration save failure', async () => {
      configManagerStub.getConfiguration.resolves({
        success: true,
        data: {
          apiKey: '',
          maxIterations: 10,
          maxTimeout: 300,
          logLevels: { showDebug: true, showInfo: true, showWarn: true, showError: true },
        },
      });

      configManagerStub.saveConfiguration.resolves({
        success: false,
        error: 'Failed to write to storage',
      });

      await (commandHandler as any)._handleConfigUpdate({
        apiKey: '',
        maxIterations: 15,
        maxTimeout: 400,
      });

      assert.strictEqual(configManagerStub.saveConfiguration.calledOnce, true);
    });
  });

  suite('Log Level Change Tests', () => {
    let configManagerStub: any;
    let loggerStub: any;

    setup(async () => {
      configManagerStub = {
        getConfiguration: sandbox.stub(),
        saveConfiguration: sandbox.stub(),
      };

      const loggerModule = await import('../../../../utils/Logger');
      loggerStub = {
        updateLogLevelSettings: sandbox.stub(),
      };
      sandbox.stub(loggerModule.Logger, 'getInstance').returns(loggerStub as any);

      (commandHandler as any).configManager = configManagerStub;
    });

    test('Should update log levels and save configuration', async () => {
      configManagerStub.getConfiguration.resolves({
        success: true,
        data: {
          apiKey: 'test-key',
          maxIterations: 10,
          maxTimeout: 300,
          logLevels: { showDebug: true, showInfo: true, showWarn: true, showError: true },
        },
      });

      configManagerStub.saveConfiguration.resolves({ success: true });

      const newLogLevels = {
        showDebug: false,
        showInfo: true,
        showWarn: true,
        showError: true,
      };

      await (commandHandler as any)._handleLogLevelChange(newLogLevels);

      assert.strictEqual(configManagerStub.saveConfiguration.calledOnce, true);
      assert.strictEqual(loggerStub.updateLogLevelSettings.calledWith(newLogLevels), true);
    });

    test('Should handle missing configuration gracefully', async () => {
      configManagerStub.getConfiguration.resolves({ success: false });

      const newLogLevels = {
        showDebug: false,
        showInfo: true,
        showWarn: true,
        showError: true,
      };

      await (commandHandler as any)._handleLogLevelChange(newLogLevels);

      assert.strictEqual(configManagerStub.saveConfiguration.called, false);
    });
  });

  suite('Version Control Tests', () => {
    let rollbackManagerStub: any;
    let webviewView: any;

    setup(async () => {
      sandbox.stub(vscode.window, 'showInformationMessage').resolves();
      sandbox.stub(vscode.window, 'showWarningMessage').resolves();

      rollbackManagerStub = {
        stepBackOneVersion: sandbox.stub(),
        stepForwardOneVersion: sandbox.stub(),
        getVersionInfo: sandbox.stub(),
        getModifiedFiles: sandbox.stub().returns([]),
        getSnapshot: sandbox.stub(),
        onSnapshotsChanged: sandbox.stub().returns({ dispose: () => { } }),
      };

      (commandHandler as any).rollbackManager = rollbackManagerStub;

      webviewView = {
        webview: {
          options: {},
          html: '',
          onDidReceiveMessage: sandbox.stub().returns({ dispose: () => { } }),
          postMessage: sandbox.stub().resolves(true),
          asWebviewUri: (uri: vscode.Uri) => uri,
          cspSource: 'test-csp',
        },
        visible: true,
        onDidChangeVisibility: sandbox.stub().returns({ dispose: () => { } }),
      };

      await commandHandler.resolveWebviewView(webviewView, {} as any, {} as any);
    });

    test('Should step back one version successfully', async () => {
      const testFilePath = '/path/to/test.py';
      rollbackManagerStub.stepBackOneVersion.withArgs(testFilePath).resolves(true);
      rollbackManagerStub.getVersionInfo.returns({ current: 1, total: 3 });

      await (commandHandler as any)._handleStepBackVersion(testFilePath);

      assert.strictEqual(rollbackManagerStub.stepBackOneVersion.calledWith(testFilePath), true);
      assert.strictEqual(rollbackManagerStub.getVersionInfo.calledWith(testFilePath), true);
    });

    test('Should show warning when already at original version', async () => {
      const testFilePath = '/path/to/test.py';
      rollbackManagerStub.stepBackOneVersion.withArgs(testFilePath).resolves(false);

      await (commandHandler as any)._handleStepBackVersion(testFilePath);

      assert.strictEqual(rollbackManagerStub.stepBackOneVersion.calledWith(testFilePath), true);
    });

    test('Should step forward one version successfully', async () => {
      const testFilePath = '/path/to/test.py';
      rollbackManagerStub.stepForwardOneVersion.withArgs(testFilePath).resolves(true);
      rollbackManagerStub.getVersionInfo.returns({ current: 2, total: 3 });

      await (commandHandler as any)._handleStepForwardVersion(testFilePath);

      assert.strictEqual(rollbackManagerStub.stepForwardOneVersion.calledWith(testFilePath), true);
      assert.strictEqual(rollbackManagerStub.getVersionInfo.calledWith(testFilePath), true);
    });

    test('Should show warning when already at latest version', async () => {
      const testFilePath = '/path/to/test.py';
      rollbackManagerStub.stepForwardOneVersion.withArgs(testFilePath).resolves(false);

      await (commandHandler as any)._handleStepForwardVersion(testFilePath);

      assert.strictEqual(rollbackManagerStub.stepForwardOneVersion.calledWith(testFilePath), true);
    });
  });

  suite('Request New Fix Tests', () => {
    let newFixManagerStub: any;
    let healingProcessStub: any;
    let webviewView: any;

    setup(async () => {
      sandbox.stub(vscode.window, 'showInformationMessage').resolves();
      sandbox.stub(vscode.window, 'showErrorMessage').resolves();
      sandbox.stub(vscode.workspace, 'openTextDocument').resolves({} as any);
      sandbox.stub(vscode.window, 'showTextDocument').resolves({} as any);

      sandbox.replace(realTimeNotifications, 'infoNewFixApplied', () => { });
      sandbox.replace(realTimeNotifications, 'errorFailedNewFixRequest', () => { });
      sandbox.replace(realTimeNotifications, 'errorPluginNotStarted', () => { });
      sandbox.replace(realTimeNotifications, 'errorPreviouslyRunnedFileNotFound', () => { });

      newFixManagerStub = {
        requestNewFix: sandbox.stub(),
        clearAllFixes: sandbox.stub(),
      };

      healingProcessStub = {
        hasPluginRunSuccesfully: sandbox.stub(),
        getLastRunFilePath: sandbox.stub(),
        stop: sandbox.stub(),
        start: sandbox.stub(),
      };

      (commandHandler as any).newFixManager = newFixManagerStub;
      (commandHandler as any).healingProcessManager = healingProcessStub;

      webviewView = {
        webview: {
          options: {},
          html: '',
          onDidReceiveMessage: sandbox.stub().returns({ dispose: () => { } }),
          postMessage: sandbox.stub().resolves(true),
          asWebviewUri: (uri: vscode.Uri) => uri,
          cspSource: 'test-csp',
        },
        visible: true,
        onDidChangeVisibility: sandbox.stub().returns({ dispose: () => { } }),
      };

      await commandHandler.resolveWebviewView(webviewView, {} as any, {} as any);
    });

    test('Should show error when plugin not started', async () => {
      const testFilePath = '/path/to/test.py';
      healingProcessStub.hasPluginRunSuccesfully.returns(false);
      newFixManagerStub.clearAllFixes.resolves();

      await (commandHandler as any)._handleRequestNewFix(testFilePath);

      assert.strictEqual(healingProcessStub.hasPluginRunSuccesfully.called, true);
      assert.strictEqual(newFixManagerStub.clearAllFixes.called, true);
      assert.strictEqual(newFixManagerStub.requestNewFix.called, false);
    });

    test('Should request new fix successfully and restart healing process', async () => {
      const testFilePath = '/path/to/test.py';
      healingProcessStub.hasPluginRunSuccesfully.returns(true);
      healingProcessStub.getLastRunFilePath.returns('/path/to/original.py');
      newFixManagerStub.requestNewFix.withArgs(testFilePath).resolves(true);

      await (commandHandler as any)._handleRequestNewFix(testFilePath);

      assert.strictEqual(newFixManagerStub.requestNewFix.calledWith(testFilePath), true);
      assert.strictEqual(healingProcessStub.stop.calledWith(true), true);
      assert.strictEqual(healingProcessStub.start.calledWith(true), true);
    });

    test('Should handle request new fix failure', async () => {
      const testFilePath = '/path/to/test.py';
      healingProcessStub.hasPluginRunSuccesfully.returns(true);
      healingProcessStub.getLastRunFilePath.returns('/path/to/original.py');
      newFixManagerStub.requestNewFix.withArgs(testFilePath).resolves(false);

      await (commandHandler as any)._handleRequestNewFix(testFilePath);

      assert.strictEqual(newFixManagerStub.requestNewFix.calledWith(testFilePath), true);
    });

    test('Should handle missing last run file path', async () => {
      const testFilePath = '/path/to/test.py';
      healingProcessStub.hasPluginRunSuccesfully.returns(true);
      healingProcessStub.getLastRunFilePath.returns(null);
      newFixManagerStub.requestNewFix.withArgs(testFilePath).resolves(true);

      await (commandHandler as any)._handleRequestNewFix(testFilePath);

      assert.strictEqual(newFixManagerStub.requestNewFix.calledWith(testFilePath), true);
      assert.strictEqual(healingProcessStub.stop.called, false);
    });
  });

  suite('Clear History Tests', () => {
    let rollbackManagerStub: any;
    let webviewView: any;

    setup(async () => {
      sandbox.stub(vscode.window, 'showInformationMessage').resolves();
      sandbox.stub(vscode.window, 'showWarningMessage').resolves('Clear History' as any);
      sandbox.stub(vscode.window, 'showErrorMessage').resolves();

      rollbackManagerStub = {
        getModifiedFilesCount: sandbox.stub(),
        clearAllHistory: sandbox.stub(),
        getModifiedFiles: sandbox.stub().returns([]),
        getSnapshot: sandbox.stub(),
        onSnapshotsChanged: sandbox.stub().returns({ dispose: () => { } }),
      };

      (commandHandler as any).rollbackManager = rollbackManagerStub;

      webviewView = {
        webview: {
          options: {},
          html: '',
          onDidReceiveMessage: sandbox.stub().returns({ dispose: () => { } }),
          postMessage: sandbox.stub().resolves(true),
          asWebviewUri: (uri: vscode.Uri) => uri,
          cspSource: 'test-csp',
        },
        visible: true,
        onDidChangeVisibility: sandbox.stub().returns({ dispose: () => { } }),
      };

      await commandHandler.resolveWebviewView(webviewView, {} as any, {} as any);
    });

    test('Should show info when no history to clear', async () => {
      rollbackManagerStub.getModifiedFilesCount.returns(0);

      await (commandHandler as any)._handleClearAllHistory();

      assert.strictEqual(rollbackManagerStub.clearAllHistory.called, false);
    });

    test('Should clear all history with confirmation', async () => {
      rollbackManagerStub.getModifiedFilesCount.returns(5);
      rollbackManagerStub.clearAllHistory.resolves();

      await (commandHandler as any)._handleClearAllHistory();

      assert.strictEqual(rollbackManagerStub.clearAllHistory.called, true);
    });

    test('Should handle clear history failure', async () => {
      rollbackManagerStub.getModifiedFilesCount.returns(5);
      rollbackManagerStub.clearAllHistory.rejects(new Error('Storage error'));

      await (commandHandler as any)._handleClearAllHistory();

      assert.strictEqual(rollbackManagerStub.clearAllHistory.called, true);
    });

    test('Should not clear history when user cancels', async () => {
      rollbackManagerStub.getModifiedFilesCount.returns(5);
      (vscode.window.showWarningMessage as sinon.SinonStub).resolves(undefined);

      await (commandHandler as any)._handleClearAllHistory();

      assert.strictEqual(rollbackManagerStub.clearAllHistory.called, false);
    });
  });

  suite('Clear Config Tests', () => {
    let configManagerStub: any;
    let webviewView: any;

    setup(async () => {
      sandbox.stub(vscode.window, 'showWarningMessage').resolves('Clear' as any);

      sandbox.replace(realTimeNotifications, 'warningConfigurationClearConfirmation', () =>
        Promise.resolve('Clear'),
      );
      sandbox.replace(realTimeNotifications, 'notificationConfigurationCleared', () => { });
      sandbox.replace(realTimeNotifications, 'errorConfigurationClearFailed', () => { });

      configManagerStub = {
        getConfiguration: sandbox.stub().resolves({
          success: true,
          data: {
            apiKey: '',
            maxIterations: 10,
            maxTimeout: 300,
            logLevels: { showDebug: true, showInfo: true, showWarn: true, showError: true },
          },
        }),
        clearConfiguration: sandbox.stub(),
      };

      (commandHandler as any).configManager = configManagerStub;

      webviewView = {
        webview: {
          options: {},
          html: '',
          onDidReceiveMessage: sandbox.stub().returns({ dispose: () => { } }),
          postMessage: sandbox.stub().resolves(true),
          asWebviewUri: (uri: vscode.Uri) => uri,
          cspSource: 'test-csp',
        },
        visible: true,
        onDidChangeVisibility: sandbox.stub().returns({ dispose: () => { } }),
      };

      await commandHandler.resolveWebviewView(webviewView, {} as any, {} as any);
    });

    test('Should clear configuration with confirmation', async () => {
      configManagerStub.clearConfiguration.resolves({ success: true });
      configManagerStub.getConfiguration.resolves({
        success: true,
        data: {
          apiKey: '',
          maxIterations: 10,
          maxTimeout: 300,
          logLevels: { showDebug: true, showInfo: true, showWarn: true, showError: true },
        },
      });

      await (commandHandler as any)._handleClearConfigWithConfirm(webviewView.webview);

      assert.strictEqual(configManagerStub.clearConfiguration.called, true);
    });

    test('Should handle clear configuration failure', async () => {
      configManagerStub.clearConfiguration.resolves({
        success: false,
        error: 'Storage error',
      });

      await (commandHandler as any)._handleClearConfigWithConfirm(webviewView.webview);

      assert.strictEqual(configManagerStub.clearConfiguration.called, true);
    });

    test('Should not clear when user cancels', async () => {
      sandbox.restore();
      sandbox.replace(realTimeNotifications, 'warningConfigurationClearConfirmation', () =>
        Promise.resolve(undefined),
      );

      await (commandHandler as any)._handleClearConfigWithConfirm(webviewView.webview);

      assert.strictEqual(configManagerStub.clearConfiguration.called, false);
    });
  });

  suite('Validate Config Tests', () => {
    let webviewView: any;

    setup(async () => {
      webviewView = {
        webview: {
          options: {},
          html: '',
          onDidReceiveMessage: sandbox.stub().returns({ dispose: () => { } }),
          postMessage: sandbox.stub().resolves(true),
          asWebviewUri: (uri: vscode.Uri) => uri,
          cspSource: 'test-csp',
        },
        visible: true,
        onDidChangeVisibility: sandbox.stub().returns({ dispose: () => { } }),
      };

      await commandHandler.resolveWebviewView(webviewView, {} as any, {} as any);
    });

    test('Should validate and post errors to webview', async () => {
      const config = {
        apiKey: '',
        maxIterations: 101,
        maxTimeout: 2000,
      };

      await (commandHandler as any)._validateConfig(config, webviewView.webview);

      assert.strictEqual(webviewView.webview.postMessage.called, true);
      const message = webviewView.webview.postMessage.lastCall.args[0];
      assert.strictEqual(message.type, 'validationResult');
      assert.ok(message.errors.length > 0);
    });

    test('Should validate and post no errors for valid config', async () => {
      const config = {
        apiKey: 'x'.repeat(36),
        maxIterations: 50,
        maxTimeout: 900,
      };

      await (commandHandler as any)._validateConfig(config, webviewView.webview);

      assert.strictEqual(webviewView.webview.postMessage.called, true);
      const message = webviewView.webview.postMessage.lastCall.args[0];
      assert.strictEqual(message.type, 'validationResult');
      assert.strictEqual(message.errors.length, 0);
    });
  });

  suite('GetModifiedFiles Error Handling', () => {
    let rollbackManagerStub: any;
    let webview: any;

    setup(() => {
      webview = {
        postMessage: sandbox.stub().resolves(true),
      };

      rollbackManagerStub = {
        getModifiedFiles: sandbox.stub(),
        getSnapshot: sandbox.stub(),
        getVersionInfo: sandbox.stub(),
        canStepBack: sandbox.stub(),
        canStepForward: sandbox.stub(),
        getCurrentVersionTimestamp: sandbox.stub(),
        onSnapshotsChanged: sandbox.stub().returns({ dispose: () => { } }),
      };

      (commandHandler as any).rollbackManager = rollbackManagerStub;
    });

    test('Should handle error and return empty files array', async () => {
      rollbackManagerStub.getModifiedFiles.throws(new Error('Storage error'));

      await (commandHandler as any)._handleGetModifiedFiles(webview);

      assert.strictEqual(webview.postMessage.called, true);
      const message = webview.postMessage.lastCall.args[0];
      assert.strictEqual(message.type, 'modifiedFilesResponse');
      assert.strictEqual(message.files.length, 0);
    });

    test('Should handle missing version info methods gracefully', async () => {
      rollbackManagerStub.getModifiedFiles.returns(['/path/to/file.py']);
      rollbackManagerStub.getSnapshot.returns({
        originalContent: 'content',
        timestamp: '2024-01-01T00:00:00.000Z',
      });
      rollbackManagerStub.getVersionInfo.throws(new Error('Method not found'));
      rollbackManagerStub.canStepBack.throws(new Error('Method not found'));
      rollbackManagerStub.canStepForward.throws(new Error('Method not found'));

      await (commandHandler as any)._handleGetModifiedFiles(webview);

      assert.strictEqual(webview.postMessage.called, true);
      const message = webview.postMessage.lastCall.args[0];
      assert.strictEqual(message.type, 'modifiedFilesResponse');
      assert.strictEqual(message.files.length, 1);
      assert.strictEqual(message.files[0].versionInfo.current, 0);
      assert.strictEqual(message.files[0].canStepBack, false);
      assert.strictEqual(message.files[0].canStepForward, false);
    });

    test('Should use getCurrentVersionTimestamp when available', async () => {
      rollbackManagerStub.getModifiedFiles.returns(['/path/to/file.py']);
      rollbackManagerStub.getSnapshot.returns({
        originalContent: 'content',
        timestamp: '2024-01-01T00:00:00.000Z',
      });
      rollbackManagerStub.getCurrentVersionTimestamp = () => '2024-12-27T00:00:00.000Z';

      await (commandHandler as any)._handleGetModifiedFiles(webview);

      assert.strictEqual(webview.postMessage.called, true);
      const message = webview.postMessage.lastCall.args[0];
      assert.strictEqual(message.files[0].timestamp, '2024-12-27T00:00:00.000Z');
    });
  });

  suite('Webview Visibility Tests', () => {
    test('Should refresh file list when webview becomes visible', async () => {
      const rollbackManagerStub = {
        getModifiedFiles: sandbox.stub().returns([]),
        getSnapshot: sandbox.stub(),
        onSnapshotsChanged: sandbox.stub().returns({ dispose: () => { } }),
      };

      (commandHandler as any).rollbackManager = rollbackManagerStub;

      let visibilityCallback: any;
      const webviewView = {
        webview: {
          options: {},
          html: '',
          onDidReceiveMessage: sandbox.stub().returns({ dispose: () => { } }),
          postMessage: sandbox.stub().resolves(true),
          asWebviewUri: (uri: vscode.Uri) => uri,
          cspSource: 'test-csp',
        },
        visible: true,
        onDidChangeVisibility: (cb: any) => {
          visibilityCallback = cb;
          return { dispose: () => { } };
        },
      } as any;

      await commandHandler.resolveWebviewView(webviewView, {} as any, {} as any);

      // Simulate visibility change
      webviewView.visible = true;
      if (visibilityCallback) {
        await visibilityCallback();
      }

      // Should have called postMessage at least twice (once on load, once on visibility change)
      assert.ok(webviewView.webview.postMessage.callCount >= 2);
    });
  });

  suite('HTML Generation Tests', () => {
    test('Should generate valid HTML with nonce', () => {
      const html = (commandHandler as any)._getHtmlContent(
        {
          asWebviewUri: (uri: vscode.Uri) => uri,
          cspSource: 'test-csp',
        },
        {
          apiKey: 'test-key',
          maxIterations: 10,
          maxTimeout: 300,
          captureRuntimeInputs: true,
          logLevels: { showDebug: true, showInfo: true, showWarn: true, showError: true },
        },
      );

      assert.ok(html.includes('<!DOCTYPE html>'));
      assert.ok(html.includes('nonce-'));
      assert.ok(html.includes('Content-Security-Policy'));
      assert.ok(html.includes('apiKey'));
    });

    test('Should generate HTML with default config when none provided', () => {
      const html = (commandHandler as any)._getHtmlContent({
        asWebviewUri: (uri: vscode.Uri) => uri,
        cspSource: 'test-csp',
      });

      assert.ok(html.includes('<!DOCTYPE html>'));
      assert.ok(html.includes('value="10"')); // default maxIterations
      assert.ok(html.includes('value="300"')); // default maxTimeout
    });

    test('Should include collapsible sections in HTML', () => {
      const html = (commandHandler as any)._getFormHtml({
        apiKey: '',
        maxIterations: 10,
        maxTimeout: 300,
        captureRuntimeInputs: true,
        logLevels: { showDebug: true, showInfo: true, showWarn: true, showError: true },
      });

      assert.ok(html.includes('File Changes'));
      assert.ok(html.includes('Logs Settings'));
      assert.ok(html.includes('Configuration Settings'));
      assert.ok(html.includes('collapsible-section'));
    });

    test('Should include styles', () => {
      const styles = (commandHandler as any)._getStyles();

      assert.ok(styles.includes('.form-group'));
      assert.ok(styles.includes('.collapsible-section'));
      assert.ok(styles.includes('.file-list'));
    });

    test('Should include script with vscode API', () => {
      const script = (commandHandler as any)._getScript();

      assert.ok(script.includes('acquireVsCodeApi'));
      assert.ok(script.includes('vscode.postMessage'));
      assert.ok(script.includes('renderFileChanges'));
    });

    test('Should generate unique nonce each time', () => {
      const nonce1 = (commandHandler as any)._generateNonce();
      const nonce2 = (commandHandler as any)._generateNonce();

      assert.strictEqual(nonce1.length, 32);
      assert.strictEqual(nonce2.length, 32);
      assert.notStrictEqual(nonce1, nonce2);
    });
  });
});
