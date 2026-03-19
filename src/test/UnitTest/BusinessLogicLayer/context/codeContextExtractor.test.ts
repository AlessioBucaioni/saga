import * as assert from 'assert';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { extractCodeContextForError } from '../../../../BusinessLogicLayer/context/codeContextExtractor';
import { RuntimeErrorEvent } from '../../../../types/runtimeEvents';
import { Logger } from '../../../../utils/Logger';

suite('CodeContextExtractor Tests', () => {
  let sandbox: sinon.SinonSandbox;
  let openTextDocumentStub: sinon.SinonStub;
  let loggerStub: sinon.SinonStubbedInstance<Logger>;

  setup(() => {
    sandbox = sinon.createSandbox();
    openTextDocumentStub = sandbox.stub(vscode.workspace, 'openTextDocument');

    // Stub Logger
    loggerStub = {
      error: sandbox.stub(),
      info: sandbox.stub(),
      warn: sandbox.stub(),
      debug: sandbox.stub(),
    } as any;
    sandbox.stub(Logger, 'getInstance').returns(loggerStub as any);
  });

  teardown(() => {
    sandbox.restore();
  });

  test('should return null when parsedTraceback is undefined', async () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: undefined,
    } as any;

    const result = await extractCodeContextForError(event);
    assert.strictEqual(result, null);
  });

  test('should return null when parsedTraceback has no frames', async () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        frames: [],
      },
    } as any;

    const result = await extractCodeContextForError(event);
    assert.strictEqual(result, null);
  });

  test('should extract context from a simple file', async () => {
    const mockCode = 'def hello():\n    print("world")\n    return 42';
    // u really don't need to craete an acutal file, just mock the vscode API
    const mockFilePath = '/path/to/file.py';

    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        frames: [
          {
            file: mockFilePath,
            line: 2,
            function: 'hello',
          },
        ],
      },
    } as any;

    const mockDoc = {
      getText: () => mockCode,
      uri: vscode.Uri.file(mockFilePath),
    };

    openTextDocumentStub.resolves(mockDoc as any);

    const result = await extractCodeContextForError(event);

    assert.ok(result !== null, 'Expected result to not be null');
    assert.strictEqual(result.filePath, mockFilePath);
    assert.strictEqual(result.fileName, 'file.py');
    assert.strictEqual(result.totalLines, 3);
    assert.strictEqual(result.isFullFile, true);
    assert.strictEqual(result.errorLine, 2);
    assert.strictEqual(result.startLine, 1);
    assert.strictEqual(result.endLine, 3);
    assert.strictEqual(result.errorLineInWindow, 1);
    assert.strictEqual(result.code, mockCode);
  });

  test('should use the last frame from multiple frames', async () => {
    const mockCode = 'def inner():\n    raise ValueError()';
    const firstFilePath = '/path/to/outer.py';
    const lastFilePath = '/path/to/inner.py';

    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        frames: [
          {
            file: firstFilePath,
            line: 5,
            function: 'outer',
          },
          {
            file: lastFilePath,
            line: 2,
            function: 'inner',
          },
        ],
      },
    } as any;

    const mockDoc = {
      getText: () => mockCode,
      uri: vscode.Uri.file(lastFilePath),
    };

    openTextDocumentStub.resolves(mockDoc as any);

    const result = await extractCodeContextForError(event);

    assert.ok(result !== null, 'Expected result to not be null');
    assert.strictEqual(result.filePath, lastFilePath);
    assert.strictEqual(result.fileName, 'inner.py');
    assert.strictEqual(result.errorLine, 2);

    // Verify it called openTextDocument with the last frame's file
    assert.ok(openTextDocumentStub.calledOnce);
    assert.ok(
      openTextDocumentStub.calledWithMatch(
        sinon.match((u: vscode.Uri) => u.fsPath === vscode.Uri.file(lastFilePath).fsPath),
      ),
    );
  });

  test('should handle files with Windows line endings (CRLF)', async () => {
    const mockCode = 'line1\r\nline2\r\nline3';
    const mockFilePath = '/path/to/file.py';

    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        frames: [
          {
            file: mockFilePath,
            line: 2,
            function: 'test',
          },
        ],
      },
    } as any;

    const mockDoc = {
      getText: () => mockCode,
      uri: vscode.Uri.file(mockFilePath),
    };

    openTextDocumentStub.resolves(mockDoc as any);

    const result = await extractCodeContextForError(event);

    assert.ok(result !== null, 'Expected result to not be null');
    assert.strictEqual(result.totalLines, 3);
    assert.strictEqual(result.errorLineInWindow, 1);
  });

  test('should handle single-line files', async () => {
    const mockCode = 'print("hello")';
    const mockFilePath = '/path/to/oneliner.py';

    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        frames: [
          {
            file: mockFilePath,
            line: 1,
            function: '<module>',
          },
        ],
      },
    } as any;

    const mockDoc = {
      getText: () => mockCode,
      uri: vscode.Uri.file(mockFilePath),
    };

    openTextDocumentStub.resolves(mockDoc as any);

    const result = await extractCodeContextForError(event);

    assert.ok(result !== null, 'Expected result to not be null');
    assert.strictEqual(result.totalLines, 1);
    assert.strictEqual(result.errorLine, 1);
    assert.strictEqual(result.startLine, 1);
    assert.strictEqual(result.endLine, 1);
    assert.strictEqual(result.errorLineInWindow, 0);
  });

  test('should handle empty files', async () => {
    const mockCode = '';
    const mockFilePath = '/path/to/empty.py';

    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        frames: [
          {
            file: mockFilePath,
            line: 1,
            function: '<module>',
          },
        ],
      },
    } as any;

    const mockDoc = {
      getText: () => mockCode,
      uri: vscode.Uri.file(mockFilePath),
    };

    openTextDocumentStub.resolves(mockDoc as any);

    const result = await extractCodeContextForError(event);

    assert.ok(result !== null, 'Expected result to not be null');
    assert.strictEqual(result.totalLines, 1);
    assert.strictEqual(result.code, '');
  });

  test('should return null and log error when file cannot be opened', async () => {
    const mockFilePath = '/path/to/nonexistent.py';

    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        frames: [
          {
            file: mockFilePath,
            line: 1,
            function: 'test',
          },
        ],
      },
    } as any;

    const error = new Error('File not found');
    openTextDocumentStub.rejects(error);

    const result = await extractCodeContextForError(event);

    assert.strictEqual(result, null);
    assert.ok(loggerStub.error.called);
  });

  test('should handle non-Error exceptions when file cannot be opened', async () => {
    const mockFilePath = '/path/to/file.py';

    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        frames: [
          {
            file: mockFilePath,
            line: 1,
            function: 'test',
          },
        ],
      },
    } as any;

    openTextDocumentStub.rejects('String error');

    const result = await extractCodeContextForError(event);

    assert.strictEqual(result, null);
    assert.ok(loggerStub.error.called);
  });

  test('should extract correct fileName from path', async () => {
    const mockCode = 'def test(): pass';
    const mockFilePath = '/deep/nested/path/to/my_module.py';

    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        frames: [
          {
            file: mockFilePath,
            line: 1,
            function: 'test',
          },
        ],
      },
    } as any;

    const mockDoc = {
      getText: () => mockCode,
      uri: vscode.Uri.file(mockFilePath),
    };

    openTextDocumentStub.resolves(mockDoc as any);

    const result = await extractCodeContextForError(event);

    assert.ok(result !== null, 'Expected result to not be null');
    assert.strictEqual(result.fileName, 'my_module.py');
  });

  test('should handle file paths with no directory separator', async () => {
    const mockCode = 'code';
    const mockFilePath = 'file.py';

    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        frames: [
          {
            file: mockFilePath,
            line: 1,
            function: 'test',
          },
        ],
      },
    } as any;

    const mockDoc = {
      getText: () => mockCode,
      uri: {
        ...vscode.Uri.file(mockFilePath),
        path: 'file.py',
      },
    };

    openTextDocumentStub.resolves(mockDoc as any);

    const result = await extractCodeContextForError(event);

    assert.ok(result !== null, 'Expected result to not be null');
    assert.strictEqual(result.fileName, 'file.py');
  });

  test('should calculate errorLineInWindow correctly for error at first line', async () => {
    const mockCode = 'line1\nline2\nline3';
    const mockFilePath = '/path/to/file.py';

    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        frames: [
          {
            file: mockFilePath,
            line: 1,
            function: 'test',
          },
        ],
      },
    } as any;

    const mockDoc = {
      getText: () => mockCode,
      uri: vscode.Uri.file(mockFilePath),
    };

    openTextDocumentStub.resolves(mockDoc as any);

    const result = await extractCodeContextForError(event);

    assert.ok(result !== null, 'Expected result to not be null');
    assert.strictEqual(result.errorLineInWindow, 0);
  });

  test('should calculate errorLineInWindow correctly for error at last line', async () => {
    const mockCode = 'line1\nline2\nline3';
    const mockFilePath = '/path/to/file.py';

    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        frames: [
          {
            file: mockFilePath,
            line: 3,
            function: 'test',
          },
        ],
      },
    } as any;

    const mockDoc = {
      getText: () => mockCode,
      uri: vscode.Uri.file(mockFilePath),
    };

    openTextDocumentStub.resolves(mockDoc as any);

    const result = await extractCodeContextForError(event);

    assert.ok(result !== null, 'Expected result to not be null');
    assert.strictEqual(result.errorLineInWindow, 2);
  });

  test('should handle large files', async () => {
    const lines = Array(10000).fill('def function(): pass');
    const mockCode = lines.join('\n');
    const mockFilePath = '/path/to/large.py';

    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        frames: [
          {
            file: mockFilePath,
            line: 5000,
            function: 'function',
          },
        ],
      },
    } as any;

    const mockDoc = {
      getText: () => mockCode,
      uri: vscode.Uri.file(mockFilePath),
    };

    openTextDocumentStub.resolves(mockDoc as any);

    const result = await extractCodeContextForError(event);

    assert.ok(result !== null, 'Expected result to not be null');
    assert.strictEqual(result.totalLines, 10000);
    assert.strictEqual(result.errorLine, 5000);
    assert.strictEqual(result.errorLineInWindow, 4999);
  });
});
