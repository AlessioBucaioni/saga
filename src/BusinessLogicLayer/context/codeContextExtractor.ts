// src/core/codeContextExtractor.ts
import * as vscode from 'vscode';

import { CodeContext } from '../../types/codeContext';
import { RuntimeErrorEvent } from '../../types/runtimeEvents';
import { Logger } from '../../utils/Logger';

/**
 * Given a runtime error event, load the file where the error happened
 * and build a CodeContext object.
 *
 * In our "one function per file" model, we always return the full file.
 */
export async function extractCodeContextForError(
  event: RuntimeErrorEvent,
): Promise<CodeContext | null> {
  const logger = Logger.getInstance('Context');

  // 1) Decide which file path to use
  //    Prefer the one computed by the execution manager (event.filePath),
  //    fall back to traceback only if needed.
  let errorFilePath: string | undefined = event.filePath;

  const frames = event.parsedTraceback?.frames ?? [];
  const lastFrame = frames[frames.length - 1];

  if (!errorFilePath && lastFrame?.file) {
    errorFilePath = lastFrame.file;
  }

  if (!errorFilePath) {
    logger.error('No valid file path in RuntimeErrorEvent or traceback; cannot build context.');
    return null;
  }

  // Skip obviously bogus / internal paths
  if (errorFilePath.includes('<frozen')) {
    logger.error(
      `File path looks like an internal/frozen module ("${errorFilePath}"), skipping context.`,
    );
    return null;
  }

  // 2) Figure out the error line (1-based, from traceback)
  let errorLine = 1;
  if (typeof lastFrame?.line === 'number' && lastFrame.line > 0) {
    errorLine = lastFrame.line;
  }

  try {
    const uri = vscode.Uri.file(errorFilePath);
    const doc = await vscode.workspace.openTextDocument(uri);
    const text = doc.getText();
    const lines = text.split(/\r?\n/);
    const totalLines = lines.length;

    const startLine = 1;
    const endLine = totalLines;
    const errorLineInWindow = errorLine - startLine; // same as before

    const context: CodeContext = {
      filePath: errorFilePath,
      fileName: uri.fsPath.split(/[\\/]/).pop() ?? errorFilePath,
      languageId: doc.languageId || event.languageId,
      totalLines,
      isFullFile: true,
      errorLine,
      startLine,
      endLine,
      errorLineInWindow,
      code: text,
    };

    return context;
  } catch (err) {
    logger.error(
      `Failed to load error file '${errorFilePath}': ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
    return null;
  }
}
