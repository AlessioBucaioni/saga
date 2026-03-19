import * as assert from 'assert';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { PythonExecutionManager } from '../../BusinessLogicLayer/execution/pythonExecutionManager';
import { buildLlmPrompt } from '../../BusinessLogicLayer/llm/promptBuilder';
import { realTimeNotifications } from '../../PresentationLayer/realTimeNotifications';
import { RuntimeErrorEvent } from '../../types/runtimeEvents';
import { Logger } from '../../utils/Logger';

suite('Integration: Error context detection and prompt building', () => {
  let sandbox: sinon.SinonSandbox;
  let context: vscode.ExtensionContext;

  const TEST_FILE_PATH = '/tmp/self_healing_error.py';
  const TEST_FILE_NAME = 'self_healing_error.py';
  const FILE_SOURCE = [
    'def main():',
    '    x = 1',
    '    y = 0',
    '    return x / y',
    '',
    "if __name__ == '__main__':",
    '    main()',
  ].join('\n');

  suiteSetup(() => {
    sinon.restore();

    Logger.initialize(vscode.window.createOutputChannel('Test')); // keep same style as other integration tests

    // Ensure notification methods exist and are no-ops for this suite
    const notificationMethods = ['warningNotAPythonFile', 'notificationExecutionStarted'];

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

  function createPythonDocument(): vscode.TextDocument {
    return {
      languageId: 'python',
      isDirty: false,
      isUntitled: false,
      uri: { fsPath: TEST_FILE_PATH } as any,
    } as unknown as vscode.TextDocument;
  }

  test('Happy path: execution failure → traceback parsed → context extracted → prompt built', async () => {
    const pythonManager = new PythonExecutionManager(context);

    // Simulate a Python process that fails with a standard traceback
    const stderrTraceback = [
      'Traceback (most recent call last):',
      `  File "${TEST_FILE_PATH}", line 4, in <module>`,
      '    return x / y',
      'ZeroDivisionError: division by zero',
    ].join('\n');

    sandbox
      .stub(pythonManager as any, 'spawnPythonProcess')
      .resolves({ exitCode: 1, stdout: '', stderr: stderrTraceback, capturedInputs: undefined });

    // Provide file contents for context extraction
    sandbox.stub(vscode.workspace, 'openTextDocument').resolves({
      getText: () => FILE_SOURCE,
      uri: { fsPath: TEST_FILE_PATH } as any,
    } as vscode.TextDocument);

    const document = createPythonDocument();

    const runtimeEventPromise = new Promise<RuntimeErrorEvent>((resolve) => {
      pythonManager.onRuntimeError((event) => resolve(event));
    });

    await pythonManager.runPythonFile({
      document,
      context,
      timeoutMs: 1000,
      captureRuntimeInputs: false,
    } as any);

    const event = await runtimeEventPromise;

    assert.ok(event.parsedTraceback, 'Traceback should be parsed');
    assert.strictEqual(event.parsedTraceback?.exceptionType, 'ZeroDivisionError');
    assert.ok(event.codeContext, 'Code context should be attached to the event');
    assert.strictEqual(event.codeContext?.filePath, TEST_FILE_PATH);

    assert.ok(event.codeContext, 'Code context must be defined');
    const prompt = buildLlmPrompt(event, event.codeContext);

    assert.ok(prompt.system.length > 0, 'System prompt should not be empty');
    assert.ok(prompt.user.length > 0, 'User prompt should not be empty');
    assert.ok(prompt.user.includes(TEST_FILE_NAME), 'Prompt should mention the file name');
    assert.ok(
      prompt.user.includes('division by zero'),
      'Prompt should include the exception message',
    );
    assert.ok(prompt.user.includes('code'), 'Prompt should embed the code context JSON');
  });

  test('Traceback parsing fails → context still extracted from file → prompt built', async () => {
    const pythonManager = new PythonExecutionManager(context);

    // Stderr that does NOT contain a standard Python traceback header
    const stderrWithoutTraceback = 'RuntimeError: something went wrong without traceback header';

    sandbox.stub(pythonManager as any, 'spawnPythonProcess').resolves({
      exitCode: 1,
      stdout: '',
      stderr: stderrWithoutTraceback,
      capturedInputs: undefined,
    });

    sandbox.stub(vscode.workspace, 'openTextDocument').resolves({
      getText: () => FILE_SOURCE,
      uri: { fsPath: TEST_FILE_PATH } as any,
    } as vscode.TextDocument);

    const document = createPythonDocument();

    const runtimeEventPromise = new Promise<RuntimeErrorEvent>((resolve) => {
      pythonManager.onRuntimeError((event) => resolve(event));
    });

    await pythonManager.runPythonFile({
      document,
      context,
      timeoutMs: 1000,
      captureRuntimeInputs: false,
    } as any);

    const event = await runtimeEventPromise;

    assert.strictEqual(event.parsedTraceback, undefined, 'Traceback should not be parsed');
    assert.ok(event.codeContext, 'Code context should still be available from the file');

    assert.ok(event.codeContext);
    const prompt = buildLlmPrompt(event, event.codeContext);

    assert.ok(prompt.user.includes(TEST_FILE_NAME), 'Prompt should still include file name');
    assert.ok(prompt.user.includes(TEST_FILE_PATH), 'Prompt should include file path');
  });

  test('File deleted during execution → context extraction fails → prompt not built', async () => {
    const pythonManager = new PythonExecutionManager(context);

    const stderrTraceback = [
      'Traceback (most recent call last):',
      `  File "${TEST_FILE_PATH}", line 4, in <module>`,
      '    return x / y',
      'ZeroDivisionError: division by zero',
    ].join('\n');

    sandbox
      .stub(pythonManager as any, 'spawnPythonProcess')
      .resolves({ exitCode: 1, stdout: '', stderr: stderrTraceback, capturedInputs: undefined });

    // Simulate that the file is gone when context extraction tries to open it
    sandbox.stub(vscode.workspace, 'openTextDocument').rejects(new Error('File not found'));

    const document = createPythonDocument();

    const runtimeEventPromise = new Promise<RuntimeErrorEvent>((resolve) => {
      pythonManager.onRuntimeError((event) => resolve(event));
    });

    await pythonManager.runPythonFile({
      document,
      context,
      timeoutMs: 1000,
      captureRuntimeInputs: false,
    } as any);

    const event = await runtimeEventPromise;

    assert.ok(event.parsedTraceback, 'Traceback should still be parsed');
    assert.strictEqual(
      event.codeContext,
      undefined,
      'Code context should be missing when file cannot be loaded',
    );

    assert.throws(
      () => buildLlmPrompt(event, event.codeContext as any),
      /cannot read/i,
      'Building a prompt without context should not be allowed',
    );
  });
});
