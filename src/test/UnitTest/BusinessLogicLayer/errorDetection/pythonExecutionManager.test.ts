import * as assert from 'assert';
import * as cp from 'child_process';
import { EventEmitter } from 'events';
import * as path from 'path';
import { PassThrough } from 'stream';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import * as codeContextExtractor from '../../../../BusinessLogicLayer/context/codeContextExtractor';
import * as snapshotManager from '../../../../BusinessLogicLayer/context/snapshotManager';
import * as pythonTracebackParser from '../../../../BusinessLogicLayer/errorDetection/pythonTracebackParser';
import {
  PythonExecutionManager,
  resolvePythonInterpreter,
} from '../../../../BusinessLogicLayer/execution/pythonExecutionManager';
import { realTimeNotifications } from '../../../../PresentationLayer/realTimeNotifications';
import { PythonRunOptions } from '../../../../types/pythonRun';
import { RuntimeErrorEvent } from '../../../../types/runtimeEvents';
import { Logger } from '../../../../utils/Logger';

type FakeChildProcess = EventEmitter & {
  stdout: PassThrough;
  stderr: PassThrough;
  kill: sinon.SinonStub;
};

function makeFakeChild(sandbox: sinon.SinonSandbox): FakeChildProcess {
  const child = new EventEmitter() as FakeChildProcess;
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.kill = sandbox.stub().callsFake(() => {
    // simulate termination if needed
    process.nextTick(() => child.emit('close', 137));
  });
  return child;
}

suite('PythonExecutionManager Test Suite', () => {
  let sandbox: sinon.SinonSandbox;

  let ctx: vscode.ExtensionContext;
  let outputChannel: vscode.OutputChannel;

  setup(() => {
    sandbox = sinon.createSandbox();

    // Logger output channel mock
    outputChannel = {
      append: sandbox.stub(),
      appendLine: sandbox.stub(),
      clear: sandbox.stub(),
      show: sandbox.stub(),
      hide: sandbox.stub(),
      dispose: sandbox.stub(),
      name: 'Test Channel',
      replace: sandbox.stub(),
    } as any;

    Logger.initialize(outputChannel);

    // Minimal ExtensionContext mock
    ctx = {
      subscriptions: [],
      extensionPath: '/mock/extension/path',
      extensionUri: vscode.Uri.file('/mock/extension/path'),
      globalState: {
        get: sandbox.stub(),
        update: sandbox.stub(),
        keys: sandbox.stub().returns([]),
      } as any,
      workspaceState: {
        get: sandbox.stub(),
        update: sandbox.stub(),
        keys: sandbox.stub().returns([]),
      } as any,
      secrets: {
        get: sandbox.stub().resolves(''),
        store: sandbox.stub().resolves(),
        delete: sandbox.stub().resolves(),
      } as any,
    } as any;

    // Used by pythonExecutionManager to resolve wrapper path
    (global as any).extensionContext = ctx;

    // Prevent UI notifications during tests
    sandbox.stub(realTimeNotifications, 'warningNotAPythonFile').callsFake(() => undefined);
    sandbox.stub(realTimeNotifications, 'notificationExecutionStarted').callsFake(() => undefined);

    // Code context extractor can cause async delays; keep it deterministic
    sandbox.stub(codeContextExtractor, 'extractCodeContextForError').resolves({
      filePath: '/test/path/test.py',
      fileName: 'test.py',
      totalLines: 1,
      isFullFile: true,
      errorLine: 1,
      startLine: 1,
      endLine: 1,
      errorLineInWindow: 1,
      code: 'print("x")\n',
    } as any);
  });

  teardown(() => {
    sandbox.restore();
    Logger.reset();
    delete (global as any).extensionContext;
  });

  suite('resolvePythonInterpreter', () => {
    test('returns configured interpreter path when set', async () => {
      sandbox.stub(vscode.workspace, 'getConfiguration').returns({
        get: sandbox.stub().returns('/usr/bin/python3.9'),
      } as any);

      const result = await resolvePythonInterpreter();
      assert.strictEqual(result, '/usr/bin/python3.9');
    });

    test('returns "python" on Windows when no config', async () => {
      sandbox.stub(vscode.workspace, 'getConfiguration').returns({
        get: sandbox.stub().returns(''),
      } as any);

      const originalPlatform = process.platform;
      Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });

      const result = await resolvePythonInterpreter();
      assert.strictEqual(result, 'python');

      Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true });
    });

    test('returns "python3" on Unix when no config', async () => {
      sandbox.stub(vscode.workspace, 'getConfiguration').returns({
        get: sandbox.stub().returns(''),
      } as any);

      const originalPlatform = process.platform;
      Object.defineProperty(process, 'platform', { value: 'linux', configurable: true });

      const result = await resolvePythonInterpreter();
      assert.strictEqual(result, 'python3');

      Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true });
    });
  });

  suite('PythonExecutionManager', () => {
    let mgr: PythonExecutionManager;
    let spawnStub: sinon.SinonStub;
    let child: FakeChildProcess;

    let pythonDoc: vscode.TextDocument;

    setup(() => {
      mgr = new PythonExecutionManager(ctx);

      pythonDoc = {
        uri: vscode.Uri.file('/test/path/test.py'),
        languageId: 'python',
        isUntitled: false,
        isDirty: false,
      } as any;

      child = makeFakeChild(sandbox);

      spawnStub = sandbox.stub(cp, 'spawn').returns(child as any);

      sandbox.stub(vscode.workspace, 'getConfiguration').returns({
        get: sandbox.stub().returns('python3'),
      } as any);
    });

    test('rejects non-Python files', async () => {
      const nonPythonDoc = { ...pythonDoc, languageId: 'javascript' } as any;

      const options: PythonRunOptions = {
        document: nonPythonDoc,
        context: ctx,
      };

      await assert.rejects(async () => mgr.runPythonFile(options), /Active document is not Python/);
    });

    test('runs a clean file successfully and collects stdout', async () => {
      const options: PythonRunOptions = { document: pythonDoc, context: ctx };

      const runPromise = mgr.runPythonFile(options);

      setImmediate(() => {
        child.stdout.write('Hello World\n');
        child.emit('close', 0);
      });

      const result = await runPromise;

      assert.strictEqual(result.exitCode, 0);
      assert.strictEqual(result.stdout, 'Hello World\n');
      assert.strictEqual(result.stderr, '');
      assert.strictEqual(result.ranFileName, 'test.py');
      assert.strictEqual(result.ranFilePath, pythonDoc.uri.fsPath);
    });

    test('creates snapshot for dirty files and runs wrapper + snapshot path', async () => {
      const dirtyDoc = { ...pythonDoc, isDirty: true } as any;

      const snapshotStub = sandbox.stub(snapshotManager, 'createDocumentSnapshot').resolves({
        filePath: '/tmp/snapshot_test.py',
        fileName: 'snapshot_test.py',
        uri: vscode.Uri.file('/tmp/snapshot_test.py'),
      } as any);

      const runPromise = mgr.runPythonFile({ document: dirtyDoc, context: ctx });

      setImmediate(() => child.emit('close', 0));
      await runPromise;

      assert.strictEqual(snapshotStub.calledOnce, true);

      assert.strictEqual(spawnStub.calledOnce, true);
      const spawnArgs = spawnStub.firstCall.args[1] as string[];

      assert.strictEqual(spawnArgs[0], '-u');
      assert.ok(spawnArgs.some((a) => a.includes('self_healing_wrapper.py')));
      assert.ok(spawnArgs[spawnArgs.length - 1].endsWith('/tmp/snapshot_test.py'));
    });

    test('creates snapshot for untitled files', async () => {
      const untitledDoc = { ...pythonDoc, isUntitled: true } as any;

      const snapshotStub = sandbox.stub(snapshotManager, 'createDocumentSnapshot').resolves({
        filePath: '/tmp/untitled.py',
        fileName: 'untitled.py',
        uri: vscode.Uri.file('/tmp/untitled.py'),
      } as any);

      const runPromise = mgr.runPythonFile({ document: untitledDoc, context: ctx });

      setImmediate(() => child.emit('close', 0));
      await runPromise;

      assert.strictEqual(snapshotStub.calledOnce, true);
    });

    test('handles runtime errors and emits event', async () => {
      sandbox.stub(pythonTracebackParser, 'parsePythonTraceback').returns({
        exceptionType: 'ValueError',
        message: 'invalid value',
        frames: [
          {
            file: pythonDoc.uri.fsPath,
            line: 10,
            function: 'main',
            code: 'raise ValueError("invalid value")',
          },
        ],
      } as any);

      const eventPromise = new Promise<RuntimeErrorEvent>((resolve) => {
        mgr.onRuntimeError((ev) => resolve(ev));
      });

      const runPromise = mgr.runPythonFile({ document: pythonDoc, context: ctx });

      setImmediate(() => {
        child.stderr.write('Traceback...\nValueError: invalid value\n');
        child.emit('close', 1);
      });

      await runPromise;
      const ev = await eventPromise;

      assert.strictEqual(ev.exitCode, 1);
      assert.strictEqual(ev.fileName, 'test.py');
      assert.ok(ev.parsedTraceback);
      assert.ok(ev.codeContext);
    });

    test('handles spawn error and returns exitCode=null', async () => {
      const runPromise = mgr.runPythonFile({ document: pythonDoc, context: ctx });

      setImmediate(() => {
        child.emit('error', new Error('ENOENT: python3 not found'));
      });

      const result = await runPromise;
      assert.strictEqual(result.exitCode, null);
      assert.ok(result.stderr.includes('ENOENT'));
    });

    test('sets PYTHONUNBUFFERED=1 and uses correct cwd', async () => {
      const runPromise = mgr.runPythonFile({ document: pythonDoc, context: ctx });

      setImmediate(() => child.emit('close', 0));
      await runPromise;

      const spawnOptions = spawnStub.firstCall.args[2] as cp.SpawnOptions;
      assert.strictEqual((spawnOptions.env as any).PYTHONUNBUFFERED, '1');
      assert.strictEqual(spawnOptions.cwd, path.dirname(pythonDoc.uri.fsPath));
    });

    test('sets SELF_HEALING_CAPTURE_INPUTS=0 when captureRuntimeInputs=false', async () => {
      const runPromise = mgr.runPythonFile({
        document: pythonDoc,
        context: ctx,
        timeoutMs: 1000,
        captureRuntimeInputs: false,
      } as any);

      setImmediate(() => child.emit('close', 0));
      await runPromise;

      const spawnOptions = spawnStub.firstCall.args[2] as cp.SpawnOptions;
      const env = (spawnOptions.env ?? {}) as Record<string, string>;
      assert.strictEqual(env.SELF_HEALING_CAPTURE_INPUTS, '0');
    });

    test('defaults SELF_HEALING_CAPTURE_INPUTS=1 when captureRuntimeInputs is true/undefined', async () => {
      const runPromise = mgr.runPythonFile({
        document: pythonDoc,
        context: ctx,
        timeoutMs: 1000,
      } as any);

      setImmediate(() => child.emit('close', 0));
      await runPromise;

      const spawnOptions = spawnStub.firstCall.args[2] as cp.SpawnOptions;
      const env = (spawnOptions.env ?? {}) as Record<string, string>;
      assert.strictEqual(env.SELF_HEALING_CAPTURE_INPUTS, '1');
    });

    test('parses capturedInputs from markers in stdout (even if split across chunks)', async () => {
      const runPromise = mgr.runPythonFile({
        document: pythonDoc,
        context: ctx,
        timeoutMs: 1000,
        captureRuntimeInputs: true,
      } as any);

      setImmediate(() => {
        child.stdout.write('__SELF_HEALING_INPUTS_');
        child.stdout.write('START__\n');
        child.stdout.write('{"inputs":{"x":"1","y":"2"}}\n');
        child.stdout.write('__SELF_HEALING_INPUTS_END__\n');
        child.emit('close', 0);
      });

      const res = await runPromise;
      assert.deepStrictEqual(res.capturedInputs, { x: '1', y: '2' });
    });

    test('emits runtime error event with runtimeInputs when run fails', async () => {
      sandbox.stub(pythonTracebackParser, 'parsePythonTraceback').returns({
        exceptionType: 'RuntimeError',
        message: 'boom',
        frames: [
          {
            file: pythonDoc.uri.fsPath,
            line: 1,
            function: '<module>',
            code: 'print("boom")',
          },
        ],
      } as any);

      const eventPromise = new Promise<any>((resolve) => {
        mgr.onRuntimeError((ev) => resolve(ev));
      });

      const runPromise = mgr.runPythonFile({
        document: pythonDoc,
        context: ctx,
        timeoutMs: 1000,
        captureRuntimeInputs: true,
      } as any);

      setImmediate(() => {
        child.stdout.write('__SELF_HEALING_INPUTS_START__\n');
        child.stdout.write('{"inputs":{"a":"123"}}\n');
        child.stdout.write('__SELF_HEALING_INPUTS_END__\n');
        child.emit('close', 1);
      });

      await runPromise;
      const ev = await eventPromise;

      assert.ok(ev, 'Expected runtime error event');
      assert.deepStrictEqual(ev.runtimeInputs, { a: '123' });
    });
  });
});
