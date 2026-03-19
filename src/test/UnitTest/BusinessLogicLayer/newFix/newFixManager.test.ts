import * as assert from 'assert';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { LlmService } from '../../../../BusinessLogicLayer/llm/llmService';
import { NewFixManager } from '../../../../BusinessLogicLayer/newFix/newFixManager';
import { CodePatcher } from '../../../../BusinessLogicLayer/patcher/codePatcher';
import { RollbackManager } from '../../../../BusinessLogicLayer/rollbackManager/rollbackManager';
import { ConfigurationManager } from '../../../../CoreOrchestrationLayer';
import { realTimeNotifications } from '../../../../PresentationLayer/realTimeNotifications';
import { JsonUtils } from '../../../../utils/JsonUtils';
import { Logger } from '../../../../utils/Logger';

suite('NewFixManager Test Suite', () => {
  let sandbox: sinon.SinonSandbox;
  let mockContext: vscode.ExtensionContext;
  let globalStateStub: sinon.SinonStubbedInstance<vscode.Memento>;
  let mockChannel: sinon.SinonStubbedInstance<vscode.OutputChannel>;

  const testFilePath = '/tmp/test_file.py';

  setup(() => {
    sandbox = sinon.createSandbox();

    // Logger channel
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

    // Initialize Logger
    (Logger as any).instance = undefined;
    Logger.initialize(mockChannel as unknown as vscode.OutputChannel);

    // globalState
    globalStateStub = {
      get: sandbox.stub().returns(undefined),
      update: sandbox.stub().resolves(),
      keys: sandbox.stub().returns([]),
      setKeysForSync: sandbox.stub(),
    } as any;

    mockContext = {
      globalState: globalStateStub,
      subscriptions: [],
      extensionPath: '/mock/path',
      extensionUri: vscode.Uri.file('/mock/path'),
      environmentVariableCollection: {} as any,
      storagePath: '/mock/storage',
      globalStoragePath: '/mock/global-storage',
      logPath: '/mock/log',
      extensionMode: vscode.ExtensionMode.Test,
      extension: {} as any,
      secrets: {} as any,
      workspaceState: {} as any,
      storageUri: vscode.Uri.file('/mock/storage'),
      globalStorageUri: vscode.Uri.file('/mock/global-storage'),
      logUri: vscode.Uri.file('/mock/log'),
      languageModelAccessInformation: {} as any,
      asAbsolutePath: (relativePath: string) => `/mock/path/${relativePath}`,
    } as unknown as vscode.ExtensionContext;

    // Reset singleton
    (NewFixManager as any).instance = undefined;
  });

  teardown(() => {
    sandbox.restore();
    (NewFixManager as any).instance = undefined;
    (Logger as any).instance = undefined;
  });

  suite('Singleton & Initialization', () => {
    test('should throw when no context provided for first call', () => {
      (NewFixManager as any).instance = undefined;
      assert.throws(
        () => NewFixManager.getInstance(),
        /NewFix Manager requires context for initialization/,
      );
    });

    test('should return same instance on subsequent calls', () => {
      const inst1 = NewFixManager.getInstance(mockContext);
      const inst2 = NewFixManager.getInstance();
      assert.strictEqual(inst1, inst2);
    });
  });

  suite('Snapshot Persistence', () => {
    test('saveNewFix should persist a snapshot and call globalState.update', async () => {
      const manager = NewFixManager.getInstance(mockContext);

      // stub openTextDocument
      const mockDoc = { getText: () => 'print("hello")' } as any;
      sandbox.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);

      await manager.saveNewFix(testFilePath);

      const fixes = (manager as any).fixes;
      assert.ok(Array.isArray(fixes[testFilePath]));
      assert.strictEqual(fixes[testFilePath].length, 1);
      assert.ok(globalStateStub.update.called);
      const updateCall = globalStateStub.update.firstCall;
      assert.strictEqual(updateCall.args[0], 'fixSnapshots');
    });

    test('clearFixesForFile should clear specific file fixes and persist', async () => {
      const manager = NewFixManager.getInstance(mockContext);
      (manager as any).fixes[testFilePath] = [
        { filePath: testFilePath, originalContent: 'a', timestamp: new Date().toISOString() },
      ];

      const result = await manager.clearFixesForFile(testFilePath);

      assert.strictEqual(result, true);
      assert.deepStrictEqual((manager as any).fixes[testFilePath], []);
      assert.ok(globalStateStub.update.called);
    });

    test('clearAllFixes should empty fixes and persist', async () => {
      const manager = NewFixManager.getInstance(mockContext);
      (manager as any).fixes['/a'] = [
        { filePath: '/a', originalContent: 'a', timestamp: new Date().toISOString() },
      ];

      const result = await manager.clearAllFixes();

      assert.strictEqual(result, true);
      assert.deepStrictEqual((manager as any).fixes, {});
      assert.ok(globalStateStub.update.called);
    });

    test('saveNewFix should handle openTextDocument failure gracefully', async () => {
      const manager = NewFixManager.getInstance(mockContext);

      sandbox.stub(vscode.workspace, 'openTextDocument').rejects(new Error('file not found'));

      await manager.saveNewFix(testFilePath);

      const fixes = (manager as any).fixes;
      assert.ok(!Array.isArray(fixes[testFilePath]));
      assert.strictEqual((globalStateStub.update as sinon.SinonStub).called, false);
    });

    test('saveNewFix should handle persistSnapshots rejection (snapshot still saved in memory)', async () => {
      const manager = NewFixManager.getInstance(mockContext);

      const mockDoc = { getText: () => 'print("hello")' } as any;
      sandbox.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);
      (globalStateStub.update as sinon.SinonStub).rejects(new Error('persist failed'));

      // call should not throw and the in-memory snapshot should still be present
      await manager.saveNewFix(testFilePath);

      const fixes = (manager as any).fixes;
      assert.ok(Array.isArray(fixes[testFilePath]));
      assert.strictEqual(fixes[testFilePath].length, 1);
      assert.ok((globalStateStub.update as sinon.SinonStub).calledOnce);
    });

    test('clearFixesForFile should return false when persist fails', async () => {
      const manager = NewFixManager.getInstance(mockContext);
      (manager as any).fixes[testFilePath] = [
        { filePath: testFilePath, originalContent: 'a', timestamp: new Date().toISOString() },
      ];

      (globalStateStub.update as sinon.SinonStub).rejects(new Error('update failure'));

      const result = await manager.clearFixesForFile(testFilePath);

      assert.strictEqual(result, false);
      // Even though persist failed, the in-memory array was cleared before the failure
      assert.deepStrictEqual((manager as any).fixes[testFilePath], []);
    });

    test('clearAllFixes should return false when persist fails', async () => {
      const manager = NewFixManager.getInstance(mockContext);
      (manager as any).fixes['/a'] = [
        { filePath: '/a', originalContent: 'a', timestamp: new Date().toISOString() },
      ];

      (globalStateStub.update as sinon.SinonStub).rejects(new Error('update failure'));

      const result = await manager.clearAllFixes();

      assert.strictEqual(result, false);
      // After the attempted clear, in-memory fixes were reset to an empty object
      assert.deepStrictEqual((manager as any).fixes, {});
    });
  });

  suite('getApiKey', () => {
    test('should return api key when configuration present', async () => {
      const cfgStub = sandbox
        .stub(ConfigurationManager.prototype, 'getConfiguration')
        .resolves({ success: true, data: { apiKey: 'abc' } } as any);
      const manager = NewFixManager.getInstance(mockContext);

      const key = await manager.getApiKey(mockContext);

      assert.strictEqual(key, 'abc');
      assert.strictEqual(cfgStub.calledOnce, true);
    });

    test('should warn and return empty when api key missing', async () => {
      // Simulate missing configuration so the warning path is taken
      sandbox
        .stub(ConfigurationManager.prototype, 'getConfiguration')
        .resolves({ success: false } as any);
      const warnStub = sandbox.stub(realTimeNotifications, 'warningKeyNotConfigured');

      const manager = NewFixManager.getInstance(mockContext);
      const key = await manager.getApiKey(mockContext);

      assert.strictEqual(key, '');
      assert.strictEqual(warnStub.calledOnce, true);
    });
  });

  suite('requestNewFix', () => {
    test('should return false when no original snapshot exists', async () => {
      const manager = NewFixManager.getInstance(mockContext);

      // stub openTextDocument for saveNewFix
      const mockDoc = { getText: () => 'print("hello")' } as any;
      sandbox.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);

      // Stub rollbackManager to return undefined snapshot
      sandbox.stub(RollbackManager, 'getInstance').returns({ getSnapshot: () => undefined } as any);

      const result = await manager.requestNewFix(testFilePath);

      assert.strictEqual(result, false);
    });

    test('should return true on successful LLM response and handling', async () => {
      const manager = NewFixManager.getInstance(mockContext);

      // openTextDocument for saveNewFix
      const mockDoc = { getText: () => 'def original():\n    pass' } as any;
      sandbox.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);

      // rollback snapshot exists
      sandbox.stub(RollbackManager, 'getInstance').returns({
        getSnapshot: () => ({
          filePath: testFilePath,
          originalContent: 'def original():\n    pass',
          timestamp: new Date().toISOString(),
        }),
      } as any);

      // stub getApiKey to avoid calling ConfigurationManager again
      sandbox.stub(NewFixManager.prototype, 'getApiKey').resolves('key');

      // stub LLM service to return a JSON string
      const llmStub = sandbox.stub(LlmService.prototype, 'requestPatch').resolves(
        JSON.stringify({
          patchedCode: 'def original():\n    print("fixed")',
          patchKind: 'full_function',
          rationale: 'r',
        }),
      );

      // ensure JsonUtils parses into object and capture the stubs
      const stripStub = sandbox.stub(JsonUtils, 'stripMarkdownFence').callsFake((s: string) => s);
      const parseStub = sandbox.stub(JsonUtils, 'tryParseJson').callsFake((s: string) => {
        try {
          return JSON.parse(s);
        } catch {
          // Parsing failed — safely return undefined for the caller to handle
          return undefined;
        }
      });

      // stub codePatcher handler
      const handleStub = sandbox
        .stub(CodePatcher.prototype, 'handleLlmResponseValidation')
        .resolves();

      // Capture errors for easier debugging and assert stubs first
      const result = await manager.requestNewFix(testFilePath).catch(() => false);

      // Ensure LLM was called
      assert.strictEqual(llmStub.calledOnce, true, 'LLM service should have been called');

      // Ensure the response was processed
      assert.strictEqual(stripStub.calledOnce, true, 'stripMarkdownFence should have been called');
      assert.strictEqual(parseStub.calledOnce, true, 'tryParseJson should have been called');

      // Validate parsed payload
      const parsed = parseStub.firstCall.returnValue as any;
      assert.ok(parsed, 'parseStub must return an object');
      assert.strictEqual(
        typeof parsed.patchedCode,
        'string',
        'parsed.patchedCode should be a string',
      );

      // The handler should be called during the normal flow
      assert.strictEqual(handleStub.calledOnce, true, 'CodePatcher handler should be invoked');
      assert.strictEqual(result, true);
    });

    test('should call retryHealing and return false on invalid LLM JSON', async () => {
      const manager = NewFixManager.getInstance(mockContext);

      // openTextDocument for saveNewFix
      const mockDoc = { getText: () => 'def original():\n    pass' } as any;
      sandbox.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);

      // rollback snapshot exists
      sandbox.stub(RollbackManager, 'getInstance').returns({
        getSnapshot: () => ({
          filePath: testFilePath,
          originalContent: 'def original():\n    pass',
          timestamp: new Date().toISOString(),
        }),
      } as any);

      sandbox.stub(NewFixManager.prototype, 'getApiKey').resolves('key');
      sandbox.stub(LlmService.prototype, 'requestPatch').resolves('invalid json');
      sandbox.stub(JsonUtils, 'stripMarkdownFence').callsFake((s: string) => s);
      sandbox.stub(JsonUtils, 'tryParseJson').returns(undefined);

      const retryStub = sandbox.stub(CodePatcher.prototype, 'retryHealing').resolves();

      const result = await manager.requestNewFix(testFilePath);

      assert.strictEqual(result, false);
      assert.strictEqual(retryStub.calledOnce, true);
    });

    test('should return false when LLM service throws', async () => {
      const manager = NewFixManager.getInstance(mockContext);

      const mockDoc = { getText: () => 'def original():\n    pass' } as any;
      sandbox.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);

      sandbox.stub(RollbackManager, 'getInstance').returns({
        getSnapshot: () => ({
          filePath: testFilePath,
          originalContent: 'def original():\n    pass',
          timestamp: new Date().toISOString(),
        }),
      } as any);

      sandbox.stub(NewFixManager.prototype, 'getApiKey').resolves('key');
      sandbox.stub(LlmService.prototype, 'requestPatch').rejects(new Error('LLM failure'));

      const result = await manager.requestNewFix(testFilePath);

      assert.strictEqual(result, false);
    });
  });
});
