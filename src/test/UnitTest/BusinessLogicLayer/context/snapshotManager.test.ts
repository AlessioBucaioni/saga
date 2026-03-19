import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';

import * as vscode from 'vscode';

import { createDocumentSnapshot } from '../../../../BusinessLogicLayer/context/snapshotManager';

suite('CreateDocumentSnapshot Integration Tests', () => {
  let mockContext: vscode.ExtensionContext;
  let tempStoragePath: string;
  let createdFiles: string[] = [];

  setup(async () => {
    tempStoragePath = path.join(__dirname, '..', '..', 'test-snapshots-' + Date.now());

    mockContext = {
      globalStorageUri: vscode.Uri.file(tempStoragePath),
    } as vscode.ExtensionContext;
  });

  teardown(async () => {
    for (const file of createdFiles) {
      try {
        if (fs.existsSync(file)) {
          fs.unlinkSync(file);
        }
      } catch {
        // Ignore cleanup errors
      }
    }
    createdFiles = [];

    try {
      const snapshotDir = path.join(tempStoragePath, 'snapshots');
      if (fs.existsSync(snapshotDir)) {
        const files = fs.readdirSync(snapshotDir);
        for (const file of files) {
          fs.unlinkSync(path.join(snapshotDir, file));
        }
        fs.rmdirSync(snapshotDir);
      }
      if (fs.existsSync(tempStoragePath)) {
        fs.rmdirSync(tempStoragePath);
      }
    } catch {
      // Ignore cleanup errors
    }
  });

  test('should create snapshot with correct structure', async () => {
    const mockDocument = {
      fileName: '/workspace/test.py',
      getText: () => 'print("hello")',
    } as vscode.TextDocument;

    const result = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result.filePath);

    assert.ok(result.uri);
    assert.ok(result.filePath);
    assert.ok(result.fileName);
    assert.strictEqual(typeof result.filePath, 'string');
    assert.strictEqual(typeof result.fileName, 'string');
  });

  test('should actually create the snapshots directory', async () => {
    const mockDocument = {
      fileName: '/workspace/test.py',
      getText: () => 'code',
    } as vscode.TextDocument;

    const result = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result.filePath);

    const snapshotDir = path.join(tempStoragePath, 'snapshots');
    assert.ok(fs.existsSync(snapshotDir));
  });

  test('should write file content correctly', async () => {
    const mockCode = 'def hello():\n    print("world")';
    const mockDocument = {
      fileName: '/workspace/test.py',
      getText: () => mockCode,
    } as vscode.TextDocument;

    const result = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result.filePath);

    const fileContent = fs.readFileSync(result.filePath, 'utf8');
    assert.strictEqual(fileContent, mockCode);
  });

  test('should generate filename with timestamp and original basename', async () => {
    const mockDocument = {
      fileName: '/workspace/mymodule.py',
      getText: () => 'code',
    } as vscode.TextDocument;

    const result = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result.filePath);

    assert.ok(result.fileName.includes('mymodule.py'));
    // Check timestamp format (should have dashes instead of colons)
    assert.ok(/\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}/.test(result.fileName));
  });

  test('should handle untitled documents', async () => {
    const mockDocument = {
      fileName: '',
      getText: () => 'code',
    } as vscode.TextDocument;

    const result = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result.filePath);

    assert.ok(result.fileName.includes('untitled.py'));
  });

  test('should handle null fileName', async () => {
    const mockDocument = {
      fileName: null as any,
      getText: () => 'code',
    } as vscode.TextDocument;

    const result = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result.filePath);

    assert.ok(result.fileName.includes('untitled.py'));
  });

  test('should make timestamp filesystem-safe (no colons)', async () => {
    const mockDocument = {
      fileName: '/workspace/test.py',
      getText: () => 'code',
    } as vscode.TextDocument;

    const result = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result.filePath);

    // Timestamp part should not contain colons (before the original filename)
    result.fileName.split('-');
    const beforeFilename = result.fileName.substring(0, result.fileName.lastIndexOf('-'));
    assert.strictEqual(beforeFilename.includes(':'), false);
  });

  test('should preserve file extension from original document', async () => {
    const mockDocument = {
      fileName: '/workspace/script.py',
      getText: () => 'code',
    } as vscode.TextDocument;

    const result = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result.filePath);

    assert.ok(result.fileName.endsWith('.py'));
  });

  test('should handle documents with complex paths', async () => {
    const mockDocument = {
      fileName: '/very/deep/nested/path/to/my/module.py',
      getText: () => 'code',
    } as vscode.TextDocument;

    const result = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result.filePath);

    // Should only include the basename, not the full path
    assert.ok(result.fileName.includes('module.py'));
    assert.strictEqual(result.fileName.includes('nested'), false);
    assert.strictEqual(result.fileName.includes('very'), false);
  });

  test('should handle empty document content', async () => {
    const mockDocument = {
      fileName: '/workspace/empty.py',
      getText: () => '',
    } as vscode.TextDocument;

    const result = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result.filePath);

    const fileContent = fs.readFileSync(result.filePath, 'utf8');
    assert.strictEqual(fileContent, '');
  });

  test('should handle large document content', async () => {
    const largeContent = 'x'.repeat(100000); // 100KB of content
    const mockDocument = {
      fileName: '/workspace/large.py',
      getText: () => largeContent,
    } as vscode.TextDocument;

    const result = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result.filePath);

    const fileContent = fs.readFileSync(result.filePath, 'utf8');
    assert.strictEqual(fileContent.length, 100000);
  });

  test('should handle Unicode/UTF-8 content correctly', async () => {
    const unicodeContent = 'print("Hello 世界 🌍")';
    const mockDocument = {
      fileName: '/workspace/unicode.py',
      getText: () => unicodeContent,
    } as vscode.TextDocument;

    const result = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result.filePath);

    const fileContent = fs.readFileSync(result.filePath, 'utf8');
    assert.strictEqual(fileContent, unicodeContent);
  });

  test('should handle documents with special characters in filename', async () => {
    const mockDocument = {
      fileName: '/workspace/my-module_v2.py',
      getText: () => 'code',
    } as vscode.TextDocument;

    const result = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result.filePath);

    assert.ok(result.fileName.includes('my-module_v2.py'));
  });

  test('should return uri with correct scheme', async () => {
    const mockDocument = {
      fileName: '/workspace/test.py',
      getText: () => 'code',
    } as vscode.TextDocument;

    const result = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result.filePath);

    assert.strictEqual(result.uri.scheme, 'file');
  });

  test('should use different filenames for multiple snapshots', async () => {
    const mockDocument = {
      fileName: '/workspace/test.py',
      getText: () => 'code',
    } as vscode.TextDocument;

    const result1 = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result1.filePath);

    // Small delay to ensure different timestamp
    await new Promise((resolve) => setTimeout(resolve, 10));

    const result2 = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result2.filePath);

    assert.notStrictEqual(result1.fileName, result2.fileName);

    // Both files should exist
    assert.ok(fs.existsSync(result1.filePath));
    assert.ok(fs.existsSync(result2.filePath));
  });

  test('should handle Windows-style paths in document fileName', async () => {
    const mockDocument = {
      fileName: 'C:\\Users\\Dev\\project\\test.py',
      getText: () => 'code',
    } as vscode.TextDocument;

    const result = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result.filePath);

    assert.ok(result.fileName.includes('test.py'));
  });

  test('fileName and filePath should match', async () => {
    const mockDocument = {
      fileName: '/workspace/test.py',
      getText: () => 'code',
    } as vscode.TextDocument;

    const result = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result.filePath);

    // The fileName should be at the end of the filePath
    assert.ok(result.filePath.endsWith(result.fileName));
  });

  test('should create consistent snapshot structure', async () => {
    const mockDocument = {
      fileName: '/workspace/test.py',
      getText: () => 'code',
    } as vscode.TextDocument;

    const result = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result.filePath);

    // Verify all three properties are consistent with each other
    assert.strictEqual(result.uri.fsPath, result.filePath);
    assert.strictEqual(path.basename(result.filePath), result.fileName);
  });

  test('should create file in correct directory structure', async () => {
    const mockDocument = {
      fileName: '/workspace/test.py',
      getText: () => 'code',
    } as vscode.TextDocument;

    const result = await createDocumentSnapshot(mockDocument, mockContext);
    createdFiles.push(result.filePath);

    // Verify the path structure
    assert.ok(result.filePath.includes('snapshots'));
    assert.ok(result.filePath.startsWith(tempStoragePath));
  });
});
