import * as assert from 'assert';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { RollbackManager } from '../../BusinessLogicLayer/rollbackManager/rollbackManager';
import { realTimeNotifications } from '../../PresentationLayer/realTimeNotifications';
import { Logger } from '../../utils/Logger';

suite('Integration: Revert Workflow', () => {
  let sandbox: sinon.SinonSandbox;
  let context: vscode.ExtensionContext;

  const TEST_FILE = '/test/file.py';
  const ORIGINAL_CONTENT = 'print("original")';
  const PATCHED_CONTENT = 'print("patched")';

  suiteSetup(() => {
    sinon.restore();
    Logger.initialize(vscode.window.createOutputChannel('Test'));

    // Stub all notifications used by RollbackManager
    sinon.replace(realTimeNotifications, 'warningNoBackupsAvailable', () => {});
    sinon.replace(realTimeNotifications, 'infoRevertSingleFileSuccess', () => {});
    sinon.replace(realTimeNotifications, 'infoRevertSuccess', () => {});
    sinon.replace(realTimeNotifications, 'errorRevertFailed', () => {});
  });

  setup(() => {
    sandbox = sinon.createSandbox();

    context = {
      subscriptions: [],
      globalState: {
        get: sandbox.stub().returns(undefined),
        update: sandbox.stub().resolves(),
      },
    } as unknown as vscode.ExtensionContext;
  });

  teardown(() => {
    sandbox.restore();
  });

  test('Revert Workflow (Happy path)', async () => {
    const rollbackManager = RollbackManager.getInstance(context);

    const fakeDocument = {
      getText: () => PATCHED_CONTENT,
      positionAt: (i: number) => ({ line: 0, character: i }),
      save: sandbox.stub().resolves(true),
    } as unknown as vscode.TextDocument;

    sandbox.stub(vscode.workspace, 'openTextDocument').resolves(fakeDocument);
    sandbox.stub(vscode.workspace, 'applyEdit').resolves(true);

    sandbox
      .stub(vscode.window, 'showWarningMessage')
      .resolves('Revert' as unknown as vscode.MessageItem);

    await rollbackManager.saveOriginalContent(TEST_FILE, ORIGINAL_CONTENT);
    assert.strictEqual(rollbackManager.hasSnapshot(TEST_FILE), true);

    await rollbackManager.saveNewVersion(TEST_FILE, PATCHED_CONTENT);

    const infoBefore = rollbackManager.getVersionInfo(TEST_FILE);
    assert.strictEqual(infoBefore?.current, 1);
    assert.strictEqual(infoBefore?.total, 2);

    await rollbackManager.revertFilesWithConfirmation([TEST_FILE], false);

    const infoAfter = rollbackManager.getVersionInfo(TEST_FILE);
    assert.strictEqual(infoAfter?.current, 0);
  });

  test('File modified externally after patch → Revert restores original content', async () => {
    const rollbackManager = RollbackManager.getInstance(context);

    const filePath = '/test/external-change.py';

    const originalContent = 'print("original")';
    const patchedContent = 'print("patched")';
    const externalContent = 'print("external change")';

    let currentText = originalContent;

    const document = {
      getText: sandbox.stub().callsFake(() => currentText),
      positionAt: sandbox.stub().returns({}),
      save: sandbox.stub().resolves(true),
    };

    sandbox.stub(vscode.workspace, 'openTextDocument').resolves(document as any);
    sandbox.stub(vscode.workspace, 'applyEdit').resolves(true);

    await rollbackManager.saveOriginalContent(filePath, originalContent);

    currentText = patchedContent;
    await rollbackManager.saveNewVersion(filePath, patchedContent);

    currentText = externalContent;

    sandbox.stub(vscode.window, 'showWarningMessage').resolves('Revert' as any);

    await rollbackManager.revertFilesWithConfirmation([filePath]);

    const snapshot = rollbackManager.getSnapshot(filePath);
    assert.ok(snapshot, 'Snapshot should still exist');

    assert.strictEqual(
      snapshot?.originalContent,
      originalContent,
      'Original snapshot must be preserved even after external modification',
    );

    const versionInfo = rollbackManager.getVersionInfo(filePath);
    assert.ok(versionInfo, 'Version info should exist');

    assert.strictEqual(versionInfo?.current, 1, 'After revert, file should be at original version');
  });
  test('Multiple patches → Revert restores original content', async () => {
    const rollbackManager = RollbackManager.getInstance(context);

    const filePath = '/test/multi-patch.py';

    const originalContent = 'print("original")';
    const patch1 = 'print("patch 1")';
    const patch2 = 'print("patch 2")';

    let currentText = originalContent;

    const document = {
      getText: sandbox.stub().callsFake(() => currentText),
      positionAt: sandbox.stub().returns({}),
      save: sandbox.stub().resolves(true),
    };

    sandbox.stub(vscode.workspace, 'openTextDocument').resolves(document as any);
    sandbox.stub(vscode.workspace, 'applyEdit').resolves(true);

    await rollbackManager.saveOriginalContent(filePath, originalContent);

    currentText = patch1;
    await rollbackManager.saveNewVersion(filePath, patch1);

    currentText = patch2;
    await rollbackManager.saveNewVersion(filePath, patch2);

    const beforeRevert = rollbackManager.getVersionInfo(filePath);
    assert.ok(beforeRevert);
    assert.strictEqual(beforeRevert?.total, 3, 'There should be original + 2 patched versions');
    assert.strictEqual(beforeRevert?.current, 2, 'Current version should be latest patch');

    sandbox.stub(vscode.window, 'showWarningMessage').resolves('Revert' as any);

    await rollbackManager.revertFilesWithConfirmation([filePath]);

    const snapshot = rollbackManager.getSnapshot(filePath);
    assert.ok(snapshot, 'Snapshot should still exist');

    assert.strictEqual(
      snapshot?.originalContent,
      originalContent,
      'Original content must be preserved after multiple patches',
    );

    const afterRevert = rollbackManager.getVersionInfo(filePath);
    assert.ok(afterRevert);

    assert.strictEqual(
      afterRevert?.current,
      beforeRevert?.current,
      'Revert should preserve version history',
    );
  });

  test('Rollback file missing → Revert aborts', async () => {
    const rollbackManager = RollbackManager.getInstance(context);

    const missingFilePath = '/test/missing.py';

    const warningStub = sandbox.stub(realTimeNotifications, 'warningNoBackupsAvailable');

    // User confirms revert
    sandbox.stub(vscode.window, 'showWarningMessage').resolves('Revert' as any);

    await rollbackManager.revertFilesWithConfirmation([missingFilePath]);

    // Notification shown
    assert.strictEqual(
      warningStub.calledOnce,
      true,
      'User should be warned when no rollback snapshot exists',
    );
    assert.strictEqual(
      rollbackManager.hasSnapshot(missingFilePath),
      false,
      'No snapshot should exist for missing file',
    );
  });
});
