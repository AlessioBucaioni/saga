import * as path from 'path';

import * as vscode from 'vscode';

import { getDefaultFileExtensionForLanguage } from '../../utils/languageUtils';

export interface SnapshotResult {
  uri: vscode.Uri;
  filePath: string; // native fs path
  fileName: string; // basename
}

/**
 * Creates a temporary snapshot of a document under the extension's global storage folder.
 * This lets us run the *current* content without forcing a save.
 */
export async function createDocumentSnapshot(
  document: vscode.TextDocument,
  context: vscode.ExtensionContext,
): Promise<SnapshotResult> {
  // Build a regular file-system path under globalStorageUri
  const storageRootFsPath = path.join(context.globalStorageUri.fsPath, 'snapshots');
  const storageRoot = vscode.Uri.file(storageRootFsPath);

  await vscode.workspace.fs.createDirectory(storageRoot);

  const fallbackName = `untitled${getDefaultFileExtensionForLanguage(document.languageId)}`;
  const baseName = path.basename(document.fileName || fallbackName);
  const safeBase = baseName.length > 0 ? baseName : fallbackName;

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-'); // make it file-system safe

  const snapshotFileName = `${timestamp}-${safeBase}`;

  const snapshotFsPath = path.join(storageRootFsPath, snapshotFileName);
  const snapshotUri = vscode.Uri.file(snapshotFsPath);

  const content = Buffer.from(document.getText(), 'utf8');
  await vscode.workspace.fs.writeFile(snapshotUri, content);

  return {
    uri: snapshotUri,
    filePath: snapshotUri.fsPath,
    fileName: snapshotFileName,
  };
}
