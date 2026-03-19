import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { CodePatcher } from '../../../../BusinessLogicLayer/patcher/codePatcher';
import { RollbackManager } from '../../../../BusinessLogicLayer/rollbackManager/rollbackManager';
import * as llmValidator from '../../../../BusinessLogicLayer/validation/llmValidator';
import { realTimeNotifications } from '../../../../PresentationLayer/realTimeNotifications';
import { RuntimeErrorEvent } from '../../../../types/runtimeEvents';
import { Logger } from '../../../../utils/Logger';

suite('CodePatcher Test Suite', () => {
  let sandbox: sinon.SinonSandbox;
  let validateLlmCodeStub: sinon.SinonStub;
  let showInformationMessageStub: sinon.SinonStub;
  let outputChannel: vscode.OutputChannel;
  let tempFilePath: string;
  let mockContext: vscode.ExtensionContext;

  setup(() => {
    sandbox = sinon.createSandbox();
    validateLlmCodeStub = sandbox.stub(llmValidator, 'validateLlmCode');

    // Create mock output channel
    outputChannel = {
      appendLine: sandbox.stub(),
      append: sandbox.stub(),
      clear: sandbox.stub(),
      show: sandbox.stub(),
      hide: sandbox.stub(),
      dispose: sandbox.stub(),
      name: 'Test Channel',
      replace: sandbox.stub(),
    } as any;

    // Initialize Logger for testing
    Logger.initialize(outputChannel);

    // Stub vscode.window.showInformationMessage for all tests
    showInformationMessageStub = sandbox.stub(vscode.window, 'showInformationMessage').resolves();

    // Stub realTimeNotifications.notificationPatchApplied to call through to showInformationMessage
    try {
      sandbox.replace(realTimeNotifications, 'notificationPatchApplied', (filePath: string) => {
        vscode.window.showInformationMessage(`Self-Healing: Patch applied to ${filePath}.`);
      });
    } catch {
      sandbox.define(realTimeNotifications, 'notificationPatchApplied', (filePath: string) => {
        vscode.window.showInformationMessage(`Self-Healing: Patch applied to ${filePath}.`);
      });
    }

    // Create a temporary file for testing
    const tmpDir = os.tmpdir();
    tempFilePath = path.join(tmpDir, `test_code_patcher_${Date.now()}.py`);

    // Setup mock extension context
    mockContext = {
      subscriptions: [],
      workspaceState: {
        get: sandbox.stub(),
        update: sandbox.stub().resolves(),
        keys: sandbox.stub().returns([]),
      },
      globalState: {
        get: sandbox.stub(),
        update: sandbox.stub().resolves(),
        keys: sandbox.stub().returns([]),
        setKeysForSync: sandbox.stub(),
      },
      extensionPath: '/mock/path',
      storagePath: '/mock/storage',
      globalStoragePath: '/mock/global/storage',
      logPath: '/mock/log',
    } as any;

    (global as any).extensionContext = mockContext;

    // Ensure RollbackManager singleton is reset between tests to avoid state leakage
    (RollbackManager as any).instance = undefined;
  });

  teardown(() => {
    sandbox.restore();
    Logger.reset();
    delete (global as any).extensionContext;

    // Clean up temp file
    try {
      if (fs.existsSync(tempFilePath)) {
        fs.unlinkSync(tempFilePath);
      }
    } catch {
      // Ignore cleanup errors
    }
  });

  suite('handleLlmResponseValidation', () => {
    test('Should apply patch when validation succeeds with valid code', async () => {
      fs.writeFileSync(tempFilePath, 'def old():\n    pass', 'utf8');

      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error occurred',
      };

      const patcher = new CodePatcher(event);
      const applyPatchSpy = sandbox.spy(patcher, 'applyPatch');

      const validCode = 'def fixed():\n    print("Fixed!")';
      validateLlmCodeStub.resolves({
        ok: true,
        code: validCode,
      });

      const mockDoc = {
        uri: vscode.Uri.file(tempFilePath),
        lineCount: 2,
        getText: () => 'def old():\n    pass',
        lineAt: (line: number) => ({
          range: {
            start: { line, character: 0 },
            end: { line, character: 10 },
          },
        }),
        save: sandbox.stub().resolves(true),
      };
      sandbox.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);
      sandbox.stub(vscode.workspace, 'applyEdit').resolves(true);

      await patcher.handleLlmResponseValidation(
        '```python\ndef fixed():\n    print("Fixed!")\n```',
      );

      assert.strictEqual(validateLlmCodeStub.calledOnce, true);
      assert.strictEqual(applyPatchSpy.calledOnce, true);
      assert.strictEqual(applyPatchSpy.calledWith(validCode), true);
    });

    test('Should retry healing when validation fails', async () => {
      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error occurred',
      };

      const patcher = new CodePatcher(event);
      const retryHealingSpy = sandbox.spy(patcher, 'retryHealing');
      const applyPatchSpy = sandbox.spy(patcher, 'applyPatch');

      validateLlmCodeStub.resolves({
        ok: false,
        reason: 'Syntax error in code',
      });

      await patcher.handleLlmResponseValidation('def broken(\n    pass');

      assert.strictEqual(validateLlmCodeStub.calledOnce, true);
      assert.strictEqual(retryHealingSpy.calledOnce, true);
      assert.strictEqual(retryHealingSpy.calledWith('Syntax error in code'), true);
      assert.strictEqual(applyPatchSpy.called, false);
    });

    test('Should use default reason when validation fails without reason', async () => {
      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error occurred',
      };

      const patcher = new CodePatcher(event);
      const retryHealingSpy = sandbox.spy(patcher, 'retryHealing');

      validateLlmCodeStub.resolves({
        ok: false,
      });

      await patcher.handleLlmResponseValidation('bad code');

      assert.strictEqual(retryHealingSpy.calledOnce, true);
      assert.strictEqual(retryHealingSpy.calledWith('Unknown validation failure'), true);
    });

    test('Should retry healing when validation succeeds but code is empty', async () => {
      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error occurred',
      };

      const patcher = new CodePatcher(event);
      const retryHealingSpy = sandbox.spy(patcher, 'retryHealing');
      const applyPatchSpy = sandbox.spy(patcher, 'applyPatch');

      validateLlmCodeStub.resolves({
        ok: true,
        code: '',
      });

      await patcher.handleLlmResponseValidation('some code');

      assert.strictEqual(retryHealingSpy.calledOnce, true);
      assert.strictEqual(
        retryHealingSpy.calledWith('Validation reported success but no code was returned.'),
        true,
      );
      assert.strictEqual(applyPatchSpy.called, false);
    });

    test('Should retry healing when validation succeeds but code is only whitespace', async () => {
      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error occurred',
      };

      const patcher = new CodePatcher(event);
      const retryHealingSpy = sandbox.spy(patcher, 'retryHealing');

      validateLlmCodeStub.resolves({
        ok: true,
        code: '   \n  \t  ',
      });

      await patcher.handleLlmResponseValidation('some code');

      assert.strictEqual(retryHealingSpy.calledOnce, true);
      assert.strictEqual(
        retryHealingSpy.calledWith('Validation reported success but no code was returned.'),
        true,
      );
    });

    test('Should retry healing when validation succeeds but code is undefined', async () => {
      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error occurred',
      };

      const patcher = new CodePatcher(event);
      const retryHealingSpy = sandbox.spy(patcher, 'retryHealing');

      validateLlmCodeStub.resolves({
        ok: true,
        code: undefined,
      });

      await patcher.handleLlmResponseValidation('some code');

      assert.strictEqual(retryHealingSpy.calledOnce, true);
    });
  });

  suite('applyPatch', () => {
    test('Should write log when file path is missing', async () => {
      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: '', // Empty file path
        exitCode: 1,
        stdout: '',
        stderr: 'Error occurred',
      };

      const patcher = new CodePatcher(event);

      await patcher.applyPatch('def fixed():\n    pass');

      const appendLineCalls = (outputChannel.appendLine as sinon.SinonStub).getCalls();
      const messages = appendLineCalls.map((call) => call.args[0]);

      assert.ok(messages.some((msg) => msg.includes('Cannot apply patch')));
      assert.ok(messages.some((msg) => msg.includes('no file path')));
    });

    test('Should write log when file path is undefined', async () => {
      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: undefined as any,
        exitCode: 1,
        stdout: '',
        stderr: 'Error occurred',
      };

      const patcher = new CodePatcher(event);
      const saveOriginalContentSpy = sandbox.spy(patcher as any, 'saveOriginalContent');
      const applyPatchToFileSpy = sandbox.spy(patcher as any, 'applyPatchToFile');

      await patcher.applyPatch('def fixed():\n    pass');

      const appendLineCalls = (outputChannel.appendLine as sinon.SinonStub).getCalls();
      const messages = appendLineCalls.map((call) => call.args[0]);

      assert.ok(messages.some((msg) => msg.includes('Cannot apply patch')));
      assert.strictEqual(saveOriginalContentSpy.called, false);
      assert.strictEqual(applyPatchToFileSpy.called, false);
    });

    test('Should log when applying patch successfully', async () => {
      fs.writeFileSync(tempFilePath, 'def old():\n    pass', 'utf8');

      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error occurred',
      };

      const patcher = new CodePatcher(event);

      const mockDoc = {
        uri: vscode.Uri.file(tempFilePath),
        lineCount: 2,
        getText: () => 'def old():\n    pass',
        lineAt: (line: number) => ({
          range: {
            start: { line, character: 0 },
            end: { line, character: 10 },
          },
        }),
        save: sandbox.stub().resolves(),
      };

      const openTextDocumentStub = sandbox
        .stub(vscode.workspace, 'openTextDocument')
        .resolves(mockDoc as any);
      const applyEditStub = sandbox.stub(vscode.workspace, 'applyEdit').resolves(true);

      const applyPatchToFileSpy = sandbox.spy(patcher as any, 'applyPatchToFile');

      await patcher.applyPatch('def new():\n    pass');

      assert.strictEqual(
        applyPatchToFileSpy.calledOnce,
        true,
        `applyPatchToFile calls: ${applyPatchToFileSpy.callCount}`,
      );

      const appendLineCalls = (outputChannel.appendLine as sinon.SinonStub).getCalls();
      const messages = appendLineCalls.map((call) => call.args[0]);

      assert.ok(messages.some((msg) => msg.includes('Applying patch to')));
      assert.ok(messages.some((msg) => msg.includes('Patch applied successfully')));
      assert.strictEqual(openTextDocumentStub.calledThrice, true); // Once for saveOriginalContent, once for applyPatchToFile, once for saveNewVersion
      assert.strictEqual(applyEditStub.calledOnce, true);
      assert.strictEqual(showInformationMessageStub.calledOnce, true);
    });
  });

  suite('applyPatchToFile', () => {
    test('Should replace entire file content with new code', async () => {
      const originalContent = 'def old_function():\n    return "old"';
      fs.writeFileSync(tempFilePath, originalContent, 'utf8');

      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error',
      };

      const patcher = new CodePatcher(event);

      const newContent = 'def new_function():\n    return "new"';

      const mockDoc = {
        uri: vscode.Uri.file(tempFilePath),
        lineCount: 2,
        lineAt: (line: number) => ({
          range: {
            start: { line, character: 0 },
            end: { line, character: line === 1 ? 17 : 12 },
          },
        }),
        save: sandbox.stub().resolves(),
      };

      sandbox.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);
      const applyEditStub = sandbox.stub(vscode.workspace, 'applyEdit').resolves(true);

      await (patcher as any).applyPatchToFile(tempFilePath, newContent);

      assert.strictEqual(applyEditStub.calledOnce, true);

      const editCall = applyEditStub.firstCall.args[0] as vscode.WorkspaceEdit;
      assert.ok(editCall);
    });

    test('Should save document after applying edit', async () => {
      const originalContent = 'print("before")';
      fs.writeFileSync(tempFilePath, originalContent, 'utf8');

      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error',
      };

      const patcher = new CodePatcher(event);

      const newContent = 'print("after")';

      const saveStub = sandbox.stub().resolves();
      const mockDoc = {
        uri: vscode.Uri.file(tempFilePath),
        lineCount: 1,
        lineAt: (line: number) => ({
          range: {
            start: { line, character: 0 },
            end: { line, character: 15 },
          },
        }),
        save: saveStub,
      };

      sandbox.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);
      sandbox.stub(vscode.workspace, 'applyEdit').resolves(true);

      await (patcher as any).applyPatchToFile(tempFilePath, newContent);

      assert.strictEqual(saveStub.calledOnce, true);
    });

    test('Should show information message after successful patch', async () => {
      fs.writeFileSync(tempFilePath, 'old content', 'utf8');

      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error',
      };

      const patcher = new CodePatcher(event);

      const mockDoc = {
        uri: vscode.Uri.file(tempFilePath),
        lineCount: 1,
        lineAt: (line: number) => ({
          range: {
            start: { line, character: 0 },
            end: { line, character: 11 },
          },
        }),
        save: sandbox.stub().resolves(),
      };

      sandbox.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);
      sandbox.stub(vscode.workspace, 'applyEdit').resolves(true);

      await (patcher as any).applyPatchToFile(tempFilePath, 'new content');

      assert.strictEqual(showInformationMessageStub.calledOnce, true);
      const message = showInformationMessageStub.firstCall.args[0];
      assert.ok(
        message.includes('Patch applied') ||
          message.includes('fix applied') ||
          message.includes('Self-Healing'),
        `Expected message to contain patch confirmation, got: ${message}`,
      );
    });

    test('Should handle multi-line documents correctly', async () => {
      fs.writeFileSync(tempFilePath, 'line1\nline2\nline3\nline4\nline5', 'utf8');

      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error',
      };

      const patcher = new CodePatcher(event);

      const lineAtStub = sandbox.stub();
      lineAtStub.withArgs(0).returns({
        range: {
          start: { line: 0, character: 0 },
          end: { line: 0, character: 5 },
        },
      });
      lineAtStub.withArgs(4).returns({
        range: {
          start: { line: 4, character: 0 },
          end: { line: 4, character: 5 },
        },
      });

      const mockDoc = {
        uri: vscode.Uri.file(tempFilePath),
        lineCount: 5,
        lineAt: lineAtStub,
        save: sandbox.stub().resolves(),
      };

      sandbox.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);
      const applyEditStub = sandbox.stub(vscode.workspace, 'applyEdit').resolves(true);

      await (patcher as any).applyPatchToFile(tempFilePath, 'new content');

      assert.strictEqual(applyEditStub.calledOnce, true);
      // Verify range spans from line 0 to line 4 (lineCount - 1)
      assert.strictEqual(lineAtStub.calledWith(0), true);
      assert.strictEqual(lineAtStub.calledWith(4), true);
    });
  });

  suite('saveOriginalContent', () => {
    test('Should save original content when no snapshot exists', async () => {
      fs.writeFileSync(tempFilePath, 'original content', 'utf8');

      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error',
      };

      const patcher = new CodePatcher(event);

      const mockDoc = {
        uri: vscode.Uri.file(tempFilePath),
        getText: () => 'original content',
      };

      sandbox.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);

      const mockRollbackManager = {
        hasSnapshot: sandbox.stub().returns(false),
        saveOriginalContent: sandbox.stub().resolves(),
      };

      sandbox.stub(RollbackManager, 'getInstance').returns(mockRollbackManager as any);

      await (patcher as any).saveOriginalContent(tempFilePath);

      assert.strictEqual(mockRollbackManager.hasSnapshot.calledOnceWith(tempFilePath), true);
      assert.strictEqual(
        mockRollbackManager.saveOriginalContent.calledOnceWith(tempFilePath, 'original content'),
        true,
      );

      const appendLineCalls = (outputChannel.appendLine as sinon.SinonStub).getCalls();
      const messages = appendLineCalls.map((call) => call.args[0]);
      assert.ok(messages.some((msg) => msg.includes('Saved original content for rollback')));
    });

    test('Should skip saving when snapshot already exists', async () => {
      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error',
      };

      const patcher = new CodePatcher(event);

      const mockRollbackManager = {
        hasSnapshot: sandbox.stub().returns(true),
        saveOriginalContent: sandbox.stub().resolves(),
      };

      sandbox.stub(RollbackManager, 'getInstance').returns(mockRollbackManager as any);

      await (patcher as any).saveOriginalContent(tempFilePath);

      assert.strictEqual(mockRollbackManager.hasSnapshot.calledOnceWith(tempFilePath), true);
      assert.strictEqual(mockRollbackManager.saveOriginalContent.called, false);

      const appendLineCalls = (outputChannel.appendLine as sinon.SinonStub).getCalls();
      const messages = appendLineCalls.map((call) => call.args[0]);
      assert.ok(messages.some((msg) => msg.includes('Original content already saved')));
    });

    test('Should log warning when extension context is not available', async () => {
      delete (global as any).extensionContext;

      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error',
      };

      const patcher = new CodePatcher(event);

      await (patcher as any).saveOriginalContent(tempFilePath);

      const appendLineCalls = (outputChannel.appendLine as sinon.SinonStub).getCalls();
      const messages = appendLineCalls.map((call) => call.args[0]);
      assert.ok(
        messages.some((msg) => msg.includes('Could not access extension context for rollback')),
      );

      // Restore for other tests
      (global as any).extensionContext = mockContext;
    });

    test('Should log error when saving fails', async () => {
      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error',
      };

      const patcher = new CodePatcher(event);

      const mockDoc = {
        uri: vscode.Uri.file(tempFilePath),
        getText: () => 'original content',
      };

      sandbox.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);

      const saveError = new Error('Save failed');
      const mockRollbackManager = {
        hasSnapshot: sandbox.stub().returns(false),
        saveOriginalContent: sandbox.stub().rejects(saveError),
      };

      sandbox.stub(RollbackManager, 'getInstance').returns(mockRollbackManager as any);

      await (patcher as any).saveOriginalContent(tempFilePath);

      const appendLineCalls = (outputChannel.appendLine as sinon.SinonStub).getCalls();
      const messages = appendLineCalls.map((call) => call.args[0]);
      assert.ok(messages.some((msg) => msg.includes('Failed to save original content')));
      assert.ok(messages.some((msg) => msg.includes('Save failed')));
    });

    test('Should handle non-Error exceptions when saving fails', async () => {
      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error',
      };

      const patcher = new CodePatcher(event);

      const mockDoc = {
        uri: vscode.Uri.file(tempFilePath),
        getText: () => 'original content',
      };

      sandbox.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);

      // Reject with a number instead of string to test non-Error handling
      const mockRollbackManager = {
        hasSnapshot: sandbox.stub().returns(false),
        saveOriginalContent: sandbox.stub().rejects(12345),
      };

      sandbox.stub(RollbackManager, 'getInstance').returns(mockRollbackManager as any);

      await (patcher as any).saveOriginalContent(tempFilePath);

      const appendLineCalls = (outputChannel.appendLine as sinon.SinonStub).getCalls();
      const messages = appendLineCalls.map((call) => call.args[0]);
      assert.ok(messages.some((msg) => msg.includes('Failed to save original content')));
      // Verify the error was logged (String(12345) = "12345")
      assert.ok(messages.some((msg) => msg.includes('12345')));
    });

    test('Should handle error when opening document fails', async () => {
      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error',
      };

      const patcher = new CodePatcher(event);

      sandbox.stub(vscode.workspace, 'openTextDocument').rejects(new Error('Cannot open document'));

      const mockRollbackManager = {
        hasSnapshot: sandbox.stub().returns(false),
        saveOriginalContent: sandbox.stub().resolves(),
      };

      sandbox.stub(RollbackManager, 'getInstance').returns(mockRollbackManager as any);

      await (patcher as any).saveOriginalContent(tempFilePath);

      const appendLineCalls = (outputChannel.appendLine as sinon.SinonStub).getCalls();
      const messages = appendLineCalls.map((call) => call.args[0]);
      assert.ok(messages.some((msg) => msg.includes('Failed to save original content')));
    });
  });

  suite('retryHealing', () => {
    test('Should log retry message with reason', () => {
      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error',
      };

      const patcher = new CodePatcher(event);

      patcher.retryHealing('Validation failed due to syntax error');

      const appendLineCalls = (outputChannel.appendLine as sinon.SinonStub).getCalls();
      const messages = appendLineCalls.map((call) => call.args[0]);

      assert.ok(messages.some((msg) => msg.includes('Retry requested')));
      assert.ok(messages.some((msg) => msg.includes('Validation failed due to syntax error')));
    });

    test('Should log retry message for empty code', () => {
      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error',
      };

      const patcher = new CodePatcher(event);

      patcher.retryHealing('LLM returned empty code');

      const appendLineCalls = (outputChannel.appendLine as sinon.SinonStub).getCalls();
      const messages = appendLineCalls.map((call) => call.args[0]);

      assert.ok(messages.some((msg) => msg.includes('LLM returned empty code')));
    });

    test('Should log retry message with special characters', () => {
      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'Error',
      };

      const patcher = new CodePatcher(event);

      patcher.retryHealing('Error: <unexpected> & "special" chars');

      const appendLineCalls = (outputChannel.appendLine as sinon.SinonStub).getCalls();
      const messages = appendLineCalls.map((call) => call.args[0]);

      assert.ok(messages.some((msg) => msg.includes('Error: <unexpected> & "special" chars')));
    });
  });

  suite('Integration Tests', () => {
    test('Should handle complete patch workflow from validation to application', async () => {
      fs.writeFileSync(tempFilePath, 'def buggy():\n    return 1/0', 'utf8');

      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'ZeroDivisionError',
      };

      const patcher = new CodePatcher(event);

      const fixedCode = 'def fixed():\n    return 1';
      validateLlmCodeStub.resolves({
        ok: true,
        code: fixedCode,
      });

      const mockDoc = {
        uri: vscode.Uri.file(tempFilePath),
        lineCount: 2,
        getText: () => 'def buggy():\n    return 1/0',
        lineAt: (line: number) => ({
          range: {
            start: { line, character: 0 },
            end: { line, character: 15 },
          },
        }),
        save: sandbox.stub().resolves(),
      };

      sandbox.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);
      sandbox.stub(vscode.workspace, 'applyEdit').resolves(true);

      const mockRollbackManager = {
        hasSnapshot: sandbox.stub().returns(false),
        saveOriginalContent: sandbox.stub().resolves(),
      };
      sandbox.stub(RollbackManager, 'getInstance').returns(mockRollbackManager as any);

      await patcher.handleLlmResponseValidation(fixedCode);

      assert.strictEqual(validateLlmCodeStub.calledOnce, true);
      assert.strictEqual(mockRollbackManager.saveOriginalContent.calledOnce, true);
      assert.strictEqual(showInformationMessageStub.calledOnce, true);

      const appendLineCalls = (outputChannel.appendLine as sinon.SinonStub).getCalls();
      const messages = appendLineCalls.map((call) => call.args[0]);
      assert.ok(messages.some((msg) => msg.includes('Patch applied successfully')));
    });

    test('Should handle validation failure gracefully in complete workflow', async () => {
      const event: RuntimeErrorEvent = {
        timestamp: new Date().toISOString(),
        fileName: 'test.py',
        filePath: tempFilePath,
        exitCode: 1,
        stdout: '',
        stderr: 'SyntaxError',
      };

      const patcher = new CodePatcher(event);

      validateLlmCodeStub.resolves({
        ok: false,
        reason: 'Invalid Python syntax',
      });

      await patcher.handleLlmResponseValidation('invalid code');

      const appendLineCalls = (outputChannel.appendLine as sinon.SinonStub).getCalls();
      const messages = appendLineCalls.map((call) => call.args[0]);
      assert.ok(messages.some((msg) => msg.includes('Retry requested')));
      assert.ok(messages.some((msg) => msg.includes('Invalid Python syntax')));
      assert.strictEqual(showInformationMessageStub.called, false);
    });
  });
});
