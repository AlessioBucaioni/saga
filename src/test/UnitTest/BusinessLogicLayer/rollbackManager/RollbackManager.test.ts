import * as assert from 'assert';
import * as path from 'path';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { RollbackManager } from '../../../../BusinessLogicLayer/rollbackManager/rollbackManager';
import { realTimeNotifications } from '../../../../PresentationLayer/realTimeNotifications';
import { FileSnapshot } from '../../../../types/IRollbackManager';
import { Logger } from '../../../../utils/Logger';

suite('RollbackManager Test Suite', () => {
  let rollbackManager: RollbackManager;
  let mockContext: vscode.ExtensionContext;
  let globalStateStub: sinon.SinonStubbedInstance<vscode.Memento>;
  let mockChannel: sinon.SinonStubbedInstance<vscode.OutputChannel>;

  // Sample test data
  const testFilePath = '/test/path/file.ts';
  const testContent = 'original content';
  const modifiedContent = 'modified content';

  setup(() => {
    // Create mock output channel for Logger
    mockChannel = {
      name: 'Self-Healing',
      append: sinon.stub(),
      appendLine: sinon.stub(),
      replace: sinon.stub(),
      clear: sinon.stub(),
      show: sinon.stub(),
      hide: sinon.stub(),
      dispose: sinon.stub(),
    } as any;

    // Initialize Logger before RollbackManager
    (Logger as any).instance = undefined;
    Logger.initialize(mockChannel as unknown as vscode.OutputChannel);

    // Create a stub for globalState
    globalStateStub = {
      get: sinon.stub(),
      update: sinon.stub().resolves(),
      keys: sinon.stub().returns([]),
      setKeysForSync: sinon.stub(),
    } as any;

    // Create mock context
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
    };

    // Reset singleton instance before each test
    (RollbackManager as any).instance = undefined;

    // Initialize RollbackManager
    rollbackManager = RollbackManager.getInstance(mockContext);
  });

  teardown(() => {
    sinon.restore();
    (RollbackManager as any).instance = undefined;
    (Logger as any).instance = undefined;
  });

  suite('Singleton Pattern', () => {
    test('should return same instance on multiple calls', () => {
      const instance1 = RollbackManager.getInstance();
      const instance2 = RollbackManager.getInstance();

      assert.strictEqual(instance1, instance2, 'Should return the same instance');
    });

    test('should throw error if no context provided on first initialization', () => {
      (RollbackManager as any).instance = undefined;

      assert.throws(
        () => RollbackManager.getInstance(),
        /RollbackManager requires context for initialization/,
        'Should throw error when context is missing',
      );
    });
  });

  suite('saveOriginalContent', () => {
    test('should save original content for new file', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, testContent);

      const snapshot = rollbackManager.getSnapshot(testFilePath);

      assert.ok(snapshot, 'Snapshot should exist');
      assert.strictEqual(snapshot?.filePath, testFilePath);
      assert.strictEqual(snapshot?.originalContent, testContent);
      assert.ok(snapshot?.timestamp, 'Timestamp should be set');
    });

    test('should NOT overwrite existing snapshot', async () => {
      // Save first version
      await rollbackManager.saveOriginalContent(testFilePath, testContent);

      // Try to save different content
      await rollbackManager.saveOriginalContent(testFilePath, modifiedContent);

      const snapshot = rollbackManager.getSnapshot(testFilePath);

      // Should still have original content, not modified
      assert.strictEqual(snapshot?.originalContent, testContent);
    });

    test('should persist snapshot to globalState', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, testContent);

      assert.ok(globalStateStub.update.called, 'Should call globalState.update');
      const updateCall = globalStateStub.update.firstCall;
      assert.strictEqual(updateCall.args[0], 'rollbackSnapshots');
    });

    test('should save multiple files independently', async () => {
      const file1 = '/path/file1.ts';
      const file2 = '/path/file2.ts';
      const content1 = 'content 1';
      const content2 = 'content 2';

      await rollbackManager.saveOriginalContent(file1, content1);
      await rollbackManager.saveOriginalContent(file2, content2);

      assert.strictEqual(rollbackManager.getModifiedFilesCount(), 2);
      assert.strictEqual(rollbackManager.getSnapshot(file1)?.originalContent, content1);
      assert.strictEqual(rollbackManager.getSnapshot(file2)?.originalContent, content2);
    });
  });

  suite('getSnapshot', () => {
    test('should return undefined for non-existent file', () => {
      const snapshot = rollbackManager.getSnapshot('/nonexistent/file.ts');
      assert.strictEqual(snapshot, undefined);
    });

    test('should return correct snapshot for existing file', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, testContent);

      const snapshot = rollbackManager.getSnapshot(testFilePath);

      assert.ok(snapshot);
      assert.strictEqual(snapshot.filePath, testFilePath);
      assert.strictEqual(snapshot.originalContent, testContent);
    });
  });

  suite('hasSnapshot', () => {
    test('should return false for non-existent file', () => {
      assert.strictEqual(rollbackManager.hasSnapshot('/nonexistent/file.ts'), false);
    });

    test('should return true for file with snapshot', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, testContent);
      assert.strictEqual(rollbackManager.hasSnapshot(testFilePath), true);
    });
  });

  suite('getModifiedFiles', () => {
    test('should return empty array when no files modified', () => {
      const files = rollbackManager.getModifiedFiles();
      assert.deepStrictEqual(files, []);
    });

    test('should return list of all modified files', async () => {
      const file1 = '/path/file1.ts';
      const file2 = '/path/file2.ts';

      await rollbackManager.saveOriginalContent(file1, 'content1');
      await rollbackManager.saveOriginalContent(file2, 'content2');

      const files = rollbackManager.getModifiedFiles();

      assert.strictEqual(files.length, 2);
      assert.ok(files.includes(file1));
      assert.ok(files.includes(file2));
    });
  });

  suite('getModifiedFilesCount', () => {
    test('should return 0 when no files modified', () => {
      assert.strictEqual(rollbackManager.getModifiedFilesCount(), 0);
    });

    test('should return correct count of modified files', async () => {
      await rollbackManager.saveOriginalContent('/file1.ts', 'content1');
      await rollbackManager.saveOriginalContent('/file2.ts', 'content2');
      await rollbackManager.saveOriginalContent('/file3.ts', 'content3');

      assert.strictEqual(rollbackManager.getModifiedFilesCount(), 3);
    });
  });

  suite('rollbackFile', () => {
    let _openTextDocumentStub: sinon.SinonStub;
    let _applyEditStub: sinon.SinonStub;
    let mockDocument: Partial<vscode.TextDocument>;
    let saveStub: sinon.SinonStub;

    setup(() => {
      saveStub = sinon.stub().resolves();

      mockDocument = {
        uri: vscode.Uri.file(testFilePath),
        fileName: testFilePath,
        isUntitled: false,
        languageId: 'typescript',
        version: 1,
        isDirty: false,
        isClosed: false,
        eol: vscode.EndOfLine.LF,
        lineCount: 1,
        save: saveStub,
        getText: () => modifiedContent,
        positionAt: (offset: number) => new vscode.Position(0, offset),
        offsetAt: (_position: vscode.Position) => 0,
        getWordRangeAtPosition: () => undefined,
        validateRange: (range: vscode.Range) => range,
        validatePosition: (position: vscode.Position) => position,
        lineAt: (_line: number | vscode.Position) => ({}) as vscode.TextLine,
      };

      _openTextDocumentStub = sinon
        .stub(vscode.workspace, 'openTextDocument')
        .resolves(mockDocument as vscode.TextDocument);
      _applyEditStub = sinon.stub(vscode.workspace, 'applyEdit').resolves(true);
    });

    test('should return false for file without snapshot', async () => {
      const result = await rollbackManager.rollbackFile('/nonexistent/file.ts');
      assert.strictEqual(result, false);
    });

    test('should successfully rollback file to original content', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, testContent);

      const result = await rollbackManager.rollbackFile(testFilePath);

      assert.strictEqual(result, true);
      assert.ok(_openTextDocumentStub.called);
      assert.ok(_applyEditStub.called);
      assert.ok(saveStub.called);
    });

    test('should remove snapshot after successful rollback', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, testContent);
      assert.strictEqual(rollbackManager.hasSnapshot(testFilePath), true);

      await rollbackManager.rollbackFile(testFilePath, true);

      // Debug: include snapshot list in assertion message if it fails
      assert.strictEqual(
        rollbackManager.getModifiedFilesCount(),
        0,
        `snapshots: ${rollbackManager.getModifiedFiles().join(',')}`,
      );
    });

    test('should keep snapshot if rollback fails', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, testContent);
      _applyEditStub.resolves(false);

      const result = await rollbackManager.rollbackFile(testFilePath);

      assert.strictEqual(result, false);
      assert.strictEqual(rollbackManager.hasSnapshot(testFilePath), true);
    });

    test('should handle errors gracefully', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, testContent);
      _openTextDocumentStub.rejects(new Error('File not found'));

      const result = await rollbackManager.rollbackFile(testFilePath);

      assert.strictEqual(result, false);
    });

    test('should handle non-Error exceptions', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, testContent);

      // Force applyEdit to throw a string instead of Error
      _applyEditStub.rejects('string error');

      const result = await rollbackManager.rollbackFile(testFilePath);

      assert.strictEqual(result, false);
      assert.strictEqual(rollbackManager.hasSnapshot(testFilePath), true);
    });
  });

  suite('rollbackAllFiles', () => {
    let _openTextDocumentStub: sinon.SinonStub;
    let _applyEditStub: sinon.SinonStub;

    setup(() => {
      const saveStub = sinon.stub().resolves();

      const mockDocument: Partial<vscode.TextDocument> = {
        uri: vscode.Uri.file(testFilePath),
        fileName: testFilePath,
        isUntitled: false,
        languageId: 'typescript',
        version: 1,
        isDirty: false,
        isClosed: false,
        eol: vscode.EndOfLine.LF,
        lineCount: 1,
        save: saveStub,
        getText: () => modifiedContent,
        positionAt: (offset: number) => new vscode.Position(0, offset),
        offsetAt: (_position: vscode.Position) => 0,
        getWordRangeAtPosition: () => undefined,
        validateRange: (range: vscode.Range) => range,
        validatePosition: (position: vscode.Position) => position,
        lineAt: (_line: number | vscode.Position) => ({}) as vscode.TextLine,
      };

      _openTextDocumentStub = sinon
        .stub(vscode.workspace, 'openTextDocument')
        .resolves(mockDocument as vscode.TextDocument);
      _applyEditStub = sinon.stub(vscode.workspace, 'applyEdit').resolves(true);
    });

    test('should return zero counts when no files to rollback', async () => {
      const result = await rollbackManager.rollbackAllFiles();

      assert.strictEqual(result.success, 0);
      assert.strictEqual(result.failed, 0);
    });

    test('should successfully rollback all files', async () => {
      await rollbackManager.saveOriginalContent('/file1.ts', 'content1');
      await rollbackManager.saveOriginalContent('/file2.ts', 'content2');
      await rollbackManager.saveOriginalContent('/file3.ts', 'content3');

      const result = await rollbackManager.rollbackAllFiles(true);

      assert.strictEqual(result.success, 3);
      assert.strictEqual(result.failed, 0);
      assert.strictEqual(rollbackManager.getModifiedFilesCount(), 0);
    });

    test('should track both successful and failed rollbacks', async () => {
      await rollbackManager.saveOriginalContent('/file1.ts', 'content1');
      await rollbackManager.saveOriginalContent('/file2.ts', 'content2');

      // Make second rollback fail
      _applyEditStub.onSecondCall().resolves(false);

      const result = await rollbackManager.rollbackAllFiles();

      assert.strictEqual(result.success, 1);
      assert.strictEqual(result.failed, 1);
    });
  });

  suite('clearSnapshots', () => {
    test('should clear all snapshots without restoring files', async () => {
      await rollbackManager.saveOriginalContent('/file1.ts', 'content1');
      await rollbackManager.saveOriginalContent('/file2.ts', 'content2');

      assert.strictEqual(rollbackManager.getModifiedFilesCount(), 2);

      await rollbackManager.clearSnapshots();

      assert.strictEqual(rollbackManager.getModifiedFilesCount(), 0);
      assert.ok(globalStateStub.update.called);
    });

    test('should persist cleared state to globalState', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, testContent);

      globalStateStub.update.resetHistory();
      await rollbackManager.clearSnapshots();

      assert.ok(globalStateStub.update.called);
      const updateCall = globalStateStub.update.lastCall;
      assert.strictEqual(updateCall.args[0], 'rollbackSnapshots');
    });
  });

  suite('Persistence and Loading', () => {
    test('should load snapshots from globalState on initialization', () => {
      const savedSnapshots: [string, FileSnapshot][] = [
        [
          testFilePath,
          {
            filePath: testFilePath,
            originalContent: testContent,
            timestamp: new Date().toISOString(),
          },
        ],
      ];

      globalStateStub.get.returns(JSON.stringify(savedSnapshots));

      // Reset and create new instance
      (RollbackManager as any).instance = undefined;
      const newManager = RollbackManager.getInstance(mockContext);

      assert.strictEqual(newManager.hasSnapshot(testFilePath), true);
      assert.strictEqual(newManager.getSnapshot(testFilePath)?.originalContent, testContent);
    });

    test('should handle corrupted storage gracefully', () => {
      globalStateStub.get.returns('invalid json{{{');

      (RollbackManager as any).instance = undefined;
      const newManager = RollbackManager.getInstance(mockContext);

      assert.strictEqual(newManager.getModifiedFilesCount(), 0);
    });

    test('should handle missing storage gracefully', () => {
      globalStateStub.get.returns(undefined);

      (RollbackManager as any).instance = undefined;
      const newManager = RollbackManager.getInstance(mockContext);

      assert.strictEqual(newManager.getModifiedFilesCount(), 0);
    });
  });

  suite('Edge Cases', () => {
    test('should handle empty content', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, '');

      const snapshot = rollbackManager.getSnapshot(testFilePath);
      assert.strictEqual(snapshot?.originalContent, '');
    });

    test('should handle very large content', async () => {
      const largeContent = 'x'.repeat(1000000); // 1MB of content

      await rollbackManager.saveOriginalContent(testFilePath, largeContent);

      const snapshot = rollbackManager.getSnapshot(testFilePath);
      assert.strictEqual(snapshot?.originalContent.length, largeContent.length);
    });

    test('should handle special characters in file paths', async () => {
      const specialPath = '/path/with spaces/and-special_chars.ts';

      await rollbackManager.saveOriginalContent(specialPath, testContent);

      assert.strictEqual(rollbackManager.hasSnapshot(specialPath), true);
    });

    test('should handle concurrent saveOriginalContent calls', async () => {
      const promises = [
        rollbackManager.saveOriginalContent(testFilePath, 'first'),
        rollbackManager.saveOriginalContent(testFilePath, 'second'),
        rollbackManager.saveOriginalContent(testFilePath, 'third'),
      ];

      await Promise.all(promises);

      // Should only have one snapshot (first one wins)
      assert.strictEqual(rollbackManager.getModifiedFilesCount(), 1);
    });

    test('should handle non-Error exceptions in loadSnapshots', () => {
      // Return invalid JSON that will throw during parsing
      globalStateStub.get.returns('{"invalid": }');

      (RollbackManager as any).instance = undefined;
      const newManager = RollbackManager.getInstance(mockContext);

      assert.strictEqual(newManager.getModifiedFilesCount(), 0);
    });

    test('should handle errors in normalizePath gracefully', async () => {
      const pathNormalizeStub = sinon
        .stub(path, 'normalize')
        .throws(new Error('Path normalize error'));

      try {
        // This should use the fallback normalization
        const testPath = 'C:\\Windows\\Path\\With\\Backslashes.ts';
        await rollbackManager.saveOriginalContent(testPath, testContent);

        // Should still save the snapshot despite path.normalize throwing
        assert.strictEqual(rollbackManager.getModifiedFilesCount(), 1);

        // Verify we can retrieve the snapshot using any variation of the path
        const snapshot = rollbackManager.getSnapshot(testPath);
        assert.ok(snapshot !== undefined);
        assert.strictEqual(snapshot?.originalContent, testContent);
      } finally {
        pathNormalizeStub.restore();
      }
    });
  });

  suite('revertFilesWithConfirmation', () => {
    let showWarningMessageStub: sinon.SinonStub;
    let _openTextDocumentStub: sinon.SinonStub;
    let _applyEditStub: sinon.SinonStub;
    let mockDocument: Partial<vscode.TextDocument>;
    let saveStub: sinon.SinonStub;
    let warningStub: sinon.SinonStub;
    let infoSingleStub: sinon.SinonStub;
    let infoSuccessStub: sinon.SinonStub;
    let errorFailedStub: sinon.SinonStub;

    setup(() => {
      saveStub = sinon.stub().resolves();

      mockDocument = {
        uri: vscode.Uri.file(testFilePath),
        fileName: testFilePath,
        isUntitled: false,
        languageId: 'typescript',
        version: 1,
        isDirty: false,
        isClosed: false,
        eol: vscode.EndOfLine.LF,
        lineCount: 1,
        save: saveStub,
        getText: () => 'modified content',
        positionAt: (offset: number) => new vscode.Position(0, offset),
        offsetAt: (_position: vscode.Position) => 0,
        getWordRangeAtPosition: () => undefined,
        validateRange: (range: vscode.Range) => range,
        validatePosition: (position: vscode.Position) => position,
        lineAt: (_line: number | vscode.Position) => ({}) as vscode.TextLine,
      };

      _openTextDocumentStub = sinon
        .stub(vscode.workspace, 'openTextDocument')
        .resolves(mockDocument as any);
      _applyEditStub = sinon.stub(vscode.workspace, 'applyEdit').resolves(true);
      showWarningMessageStub = sinon.stub(vscode.window, 'showWarningMessage');

      // Stub all realTimeNotifications methods
      warningStub = sinon.stub(realTimeNotifications, 'warningNoBackupsAvailable');
      infoSingleStub = sinon.stub(realTimeNotifications, 'infoRevertSingleFileSuccess');
      infoSuccessStub = sinon.stub(realTimeNotifications, 'infoRevertSuccess');
      errorFailedStub = sinon.stub(realTimeNotifications, 'errorRevertFailed');
    });

    teardown(() => {
      _openTextDocumentStub.restore();
      _applyEditStub.restore();
      showWarningMessageStub.restore();
      warningStub.restore();
      infoSingleStub.restore();
      infoSuccessStub.restore();
      errorFailedStub.restore();
    });

    test('should show warning when no files have snapshots', async () => {
      await rollbackManager.revertFilesWithConfirmation(['/no/snapshot.ts']);

      assert.ok(warningStub.calledOnce);
      assert.ok(showWarningMessageStub.notCalled);
    });

    test('should show confirmation for single file', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, testContent);
      showWarningMessageStub.resolves(undefined); // User cancels

      await rollbackManager.revertFilesWithConfirmation([testFilePath]);

      assert.ok(showWarningMessageStub.calledOnce);
      const confirmMessage = showWarningMessageStub.firstCall.args[0];
      assert.ok(confirmMessage.includes('file.ts'));
    });

    test('should show confirmation for multiple files', async () => {
      await rollbackManager.saveOriginalContent('/file1.ts', 'content1');
      await rollbackManager.saveOriginalContent('/file2.ts', 'content2');
      showWarningMessageStub.resolves(undefined);

      await rollbackManager.revertFilesWithConfirmation(['/file1.ts', '/file2.ts']);

      assert.ok(showWarningMessageStub.calledOnce);
      const confirmMessage = showWarningMessageStub.firstCall.args[0];
      assert.ok(confirmMessage.includes('2 file(s)'));
    });

    test('should cancel when user does not confirm', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, testContent);
      showWarningMessageStub.resolves(undefined); // User cancels

      await rollbackManager.revertFilesWithConfirmation([testFilePath]);

      assert.strictEqual(rollbackManager.hasSnapshot(testFilePath), true);
      assert.ok(_applyEditStub.notCalled);
    });

    test('should revert single file when user confirms', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, testContent);
      showWarningMessageStub.resolves('Revert');

      await rollbackManager.revertFilesWithConfirmation([testFilePath], true);

      assert.ok(infoSingleStub.calledOnce);
      assert.ok(infoSingleStub.firstCall.args[0].includes('file.ts'));
      assert.strictEqual(rollbackManager.hasSnapshot(testFilePath), false);
    });

    test('should revert multiple files when user confirms', async () => {
      await rollbackManager.saveOriginalContent('/file1.ts', 'content1');
      await rollbackManager.saveOriginalContent('/file2.ts', 'content2');
      showWarningMessageStub.resolves('Revert');

      await rollbackManager.revertFilesWithConfirmation(['/file1.ts', '/file2.ts'], true);

      assert.ok(infoSuccessStub.calledOnce);
      assert.strictEqual(infoSuccessStub.firstCall.args[0], 2); // success count
      assert.strictEqual(infoSuccessStub.firstCall.args[1], 0); // failed count
    });

    test('should handle partial success (some files fail)', async () => {
      await rollbackManager.saveOriginalContent('/file1.ts', 'content1');
      await rollbackManager.saveOriginalContent('/file2.ts', 'content2');

      // Make second file fail
      _applyEditStub.onSecondCall().resolves(false);
      showWarningMessageStub.resolves('Revert');

      await rollbackManager.revertFilesWithConfirmation(['/file1.ts', '/file2.ts'], true);

      assert.ok(infoSuccessStub.calledOnce);
      assert.strictEqual(infoSuccessStub.firstCall.args[0], 1); // success count
      assert.strictEqual(infoSuccessStub.firstCall.args[1], 1); // failed count
    });

    test('should handle complete failure (all files fail)', async () => {
      await rollbackManager.saveOriginalContent('/file1.ts', 'content1');
      await rollbackManager.saveOriginalContent('/file2.ts', 'content2');

      _applyEditStub.resolves(false);
      showWarningMessageStub.resolves('Revert');

      await rollbackManager.revertFilesWithConfirmation(['/file1.ts', '/file2.ts'], true);

      assert.ok(errorFailedStub.calledOnce);
      assert.strictEqual(errorFailedStub.firstCall.args[0], 2); // failed count
    });

    test('should preserve snapshots not in revert list', async () => {
      await rollbackManager.saveOriginalContent('/file1.ts', 'content1');
      await rollbackManager.saveOriginalContent('/file2.ts', 'content2');
      await rollbackManager.saveOriginalContent('/file3.ts', 'content3');

      showWarningMessageStub.resolves('Revert');

      // Only revert file1 and file2 with deleteHistory=true
      await rollbackManager.revertFilesWithConfirmation(['/file1.ts', '/file2.ts'], true);

      // file3 should still have snapshot
      assert.strictEqual(rollbackManager.hasSnapshot('/file1.ts'), false);
      assert.strictEqual(rollbackManager.hasSnapshot('/file2.ts'), false);
      assert.strictEqual(rollbackManager.hasSnapshot('/file3.ts'), true);
    });
  });

  suite('Version History', () => {
    test('should save new version after original', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, testContent);
      await rollbackManager.saveNewVersion(testFilePath, 'version 1');

      const versionInfo = rollbackManager.getVersionInfo(testFilePath);
      assert.strictEqual(versionInfo?.total, 2); // original + 1 version
      assert.strictEqual(versionInfo?.current, 1); // at first version (index 0 + 1)
    });

    test('should save multiple versions', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, testContent);
      await rollbackManager.saveNewVersion(testFilePath, 'version 1');
      await rollbackManager.saveNewVersion(testFilePath, 'version 2');
      await rollbackManager.saveNewVersion(testFilePath, 'version 3');

      const versionInfo = rollbackManager.getVersionInfo(testFilePath);
      assert.strictEqual(versionInfo?.total, 4); // original + 3 versions
      assert.strictEqual(versionInfo?.current, 3); // at third version (index 2 + 1)
    });

    test('should not save version if no snapshot exists', async () => {
      await rollbackManager.saveNewVersion('/no/snapshot.ts', 'content');

      const versionInfo = rollbackManager.getVersionInfo('/no/snapshot.ts');
      assert.strictEqual(versionInfo, null);
    });

    test('should get null version info for non-existent file', () => {
      const versionInfo = rollbackManager.getVersionInfo('/nonexistent.ts');
      assert.strictEqual(versionInfo, null);
    });

    test('should step back one version', async () => {
      const mockDoc: Partial<vscode.TextDocument> = {
        uri: vscode.Uri.file(testFilePath),
        getText: () => 'current content',
        positionAt: (offset: number) => new vscode.Position(0, offset),
        save: sinon.stub().resolves(),
      };

      sinon.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);
      const applyEditStub = sinon.stub(vscode.workspace, 'applyEdit').resolves(true);

      await rollbackManager.saveOriginalContent(testFilePath, 'original');
      await rollbackManager.saveNewVersion(testFilePath, 'version 1');
      await rollbackManager.saveNewVersion(testFilePath, 'version 2');

      const result = await rollbackManager.stepBackOneVersion(testFilePath);

      assert.strictEqual(result, true);
      assert.ok(applyEditStub.called);

      const versionInfo = rollbackManager.getVersionInfo(testFilePath);
      assert.strictEqual(versionInfo?.current, 1); // was at index 1 (reported as 2), stepped back to index 0 (reported as 1)

      (vscode.workspace.openTextDocument as sinon.SinonStub).restore();
      applyEditStub.restore();
    });

    test('should step forward one version', async () => {
      const mockDoc: Partial<vscode.TextDocument> = {
        uri: vscode.Uri.file(testFilePath),
        getText: () => 'current content',
        positionAt: (offset: number) => new vscode.Position(0, offset),
        save: sinon.stub().resolves(),
      };

      sinon.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);
      const applyEditStub = sinon.stub(vscode.workspace, 'applyEdit').resolves(true);

      await rollbackManager.saveOriginalContent(testFilePath, 'original');
      await rollbackManager.saveNewVersion(testFilePath, 'version 1');
      await rollbackManager.saveNewVersion(testFilePath, 'version 2');

      // Step back twice, then forward once
      await rollbackManager.stepBackOneVersion(testFilePath);
      await rollbackManager.stepBackOneVersion(testFilePath);
      const result = await rollbackManager.stepForwardOneVersion(testFilePath);

      assert.strictEqual(result, true);
      const versionInfo = rollbackManager.getVersionInfo(testFilePath);
      assert.strictEqual(versionInfo?.current, 1); // was at index 1, back twice to -1, forward once to 0 (reported as 1)

      (vscode.workspace.openTextDocument as sinon.SinonStub).restore();
      applyEditStub.restore();
    });

    test('should not step back when at original version', async () => {
      const mockDoc: Partial<vscode.TextDocument> = {
        uri: vscode.Uri.file(testFilePath),
        getText: () => 'current content',
        positionAt: (offset: number) => new vscode.Position(0, offset),
        save: sinon.stub().resolves(),
      };

      sinon.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);
      sinon.stub(vscode.workspace, 'applyEdit').resolves(true);

      await rollbackManager.saveOriginalContent(testFilePath, 'original');

      const result = await rollbackManager.stepBackOneVersion(testFilePath);

      assert.strictEqual(result, false);

      (vscode.workspace.openTextDocument as sinon.SinonStub).restore();
      (vscode.workspace.applyEdit as sinon.SinonStub).restore();
    });

    test('should not step forward when at latest version', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, 'original');
      await rollbackManager.saveNewVersion(testFilePath, 'version 1');

      const result = await rollbackManager.stepForwardOneVersion(testFilePath);

      assert.strictEqual(result, false);
    });

    test('should return false for stepBack with no snapshot', async () => {
      const result = await rollbackManager.stepBackOneVersion('/no/snapshot.ts');
      assert.strictEqual(result, false);
    });

    test('should return false for stepForward with no snapshot', async () => {
      const result = await rollbackManager.stepForwardOneVersion('/no/snapshot.ts');
      assert.strictEqual(result, false);
    });

    test('canStepBack should return true when not at original', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, 'original');
      await rollbackManager.saveNewVersion(testFilePath, 'version 1');

      assert.strictEqual(rollbackManager.canStepBack(testFilePath), true);
    });

    test('canStepBack should return false when at original', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, 'original');

      assert.strictEqual(rollbackManager.canStepBack(testFilePath), false);
    });

    test('canStepBack should return false for non-existent file', () => {
      assert.strictEqual(rollbackManager.canStepBack('/nonexistent.ts'), false);
    });

    test('canStepForward should return true when not at latest', async () => {
      const mockDoc: Partial<vscode.TextDocument> = {
        uri: vscode.Uri.file(testFilePath),
        getText: () => 'current content',
        positionAt: (offset: number) => new vscode.Position(0, offset),
        save: sinon.stub().resolves(),
      };

      sinon.stub(vscode.workspace, 'openTextDocument').resolves(mockDoc as any);
      sinon.stub(vscode.workspace, 'applyEdit').resolves(true);

      await rollbackManager.saveOriginalContent(testFilePath, 'original');
      await rollbackManager.saveNewVersion(testFilePath, 'version 1');
      await rollbackManager.stepBackOneVersion(testFilePath);

      assert.strictEqual(rollbackManager.canStepForward(testFilePath), true);

      (vscode.workspace.openTextDocument as sinon.SinonStub).restore();
      (vscode.workspace.applyEdit as sinon.SinonStub).restore();
    });

    test('canStepForward should return false when at latest', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, 'original');
      await rollbackManager.saveNewVersion(testFilePath, 'version 1');

      assert.strictEqual(rollbackManager.canStepForward(testFilePath), false);
    });

    test('canStepForward should return false for non-existent file', () => {
      assert.strictEqual(rollbackManager.canStepForward('/nonexistent.ts'), false);
    });

    test('should clear all history including original', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, 'original');
      await rollbackManager.saveNewVersion(testFilePath, 'version 1');
      await rollbackManager.saveNewVersion(testFilePath, 'version 2');

      await rollbackManager.clearAllHistory();

      const versionInfo = rollbackManager.getVersionInfo(testFilePath);
      assert.strictEqual(versionInfo, null); // All snapshots cleared
      assert.strictEqual(rollbackManager.hasSnapshot(testFilePath), false);
      assert.strictEqual(rollbackManager.getModifiedFilesCount(), 0);
    });

    test('getCurrentVersionTimestamp should return null for non-existent file', () => {
      const timestamp = rollbackManager.getCurrentVersionTimestamp('/nonexistent.ts');
      assert.strictEqual(timestamp, null);
    });

    test('getCurrentVersionTimestamp should return original timestamp when at original', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, 'original');

      const timestamp = rollbackManager.getCurrentVersionTimestamp(testFilePath);
      assert.ok(timestamp !== null);
      assert.ok(typeof timestamp === 'string');
    });

    test('getCurrentVersionTimestamp should return version timestamp when at a version', async () => {
      await rollbackManager.saveOriginalContent(testFilePath, 'original');
      await rollbackManager.saveNewVersion(testFilePath, 'version 1');

      const timestamp = rollbackManager.getCurrentVersionTimestamp(testFilePath);
      assert.ok(timestamp !== null);
      assert.ok(typeof timestamp === 'string');
    });

    test('should handle errors gracefully in stepBackOneVersion', async () => {
      sinon.stub(vscode.workspace, 'openTextDocument').rejects(new Error('File error'));

      await rollbackManager.saveOriginalContent(testFilePath, 'original');
      await rollbackManager.saveNewVersion(testFilePath, 'version 1');

      const result = await rollbackManager.stepBackOneVersion(testFilePath);

      assert.strictEqual(result, false);

      (vscode.workspace.openTextDocument as sinon.SinonStub).restore();
    });

    test('should handle errors gracefully in stepForwardOneVersion', async () => {
      const mockDoc: Partial<vscode.TextDocument> = {
        uri: vscode.Uri.file(testFilePath),
        getText: () => 'current content',
        positionAt: (offset: number) => new vscode.Position(0, offset),
        save: sinon.stub().resolves(),
      };

      const openDocStub = sinon.stub(vscode.workspace, 'openTextDocument');
      openDocStub.onFirstCall().resolves(mockDoc as any);
      openDocStub.onSecondCall().rejects(new Error('File error'));
      sinon.stub(vscode.workspace, 'applyEdit').resolves(true);

      await rollbackManager.saveOriginalContent(testFilePath, 'original');
      await rollbackManager.saveNewVersion(testFilePath, 'version 1');
      await rollbackManager.stepBackOneVersion(testFilePath);

      const result = await rollbackManager.stepForwardOneVersion(testFilePath);

      assert.strictEqual(result, false);

      openDocStub.restore();
      (vscode.workspace.applyEdit as sinon.SinonStub).restore();
    });
  });
});
