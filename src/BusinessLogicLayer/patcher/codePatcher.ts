import * as vscode from 'vscode';

import { realTimeNotifications } from '../../PresentationLayer/realTimeNotifications';
import { CodePatcherInterface } from '../../types/codePatcherInterface';
import { RuntimeErrorEvent } from '../../types/runtimeEvents';
import { Logger, ModuleLogger } from '../../utils/Logger';
import { RollbackManager } from '../rollbackManager/rollbackManager';
import { validateLlmCode } from '../validation/llmValidator';

export class CodePatcher implements CodePatcherInterface {
  private get logger(): ModuleLogger {
    return Logger.getInstance('Patcher');
  }

  constructor(private event: RuntimeErrorEvent) {}

  async handleLlmResponseValidation(patchedCode: string): Promise<void> {
    const result = await validateLlmCode(patchedCode, {
      languageId: this.event.languageId,
      filePath: this.event.filePath,
    });
    if (!result.ok) {
      const reason = result.reason ?? 'Unknown validation failure';
      await this.retryHealing(reason);
      return;
    }
    if (result.code && result.code.trim().length > 0) {
      await this.applyPatch(result.code);
    } else {
      await this.retryHealing('Validation reported success but no code was returned.');
    }
  }

  async applyPatch(patchedCode: string): Promise<void> {
    const filePath = this.event.filePath;
    if (!filePath) {
      this.logger.error('Cannot apply patch: runtime event had no file path');
      return;
    }
    this.logger.info(`Applying patch to: ${filePath}`);

    // STEP 1: Save original content BEFORE any changes
    await this.saveOriginalContent(filePath);

    // STEP 2: Apply the patch (write new content to file)
    await this.applyPatchToFile(filePath, patchedCode);

    // STEP 3: Save the new version AFTER file is written
    // We read the file again to ensure we save what was actually written
    await this.saveNewVersion(filePath);

    this.logger.info('Patch applied successfully');
  }

  async applyPatchToFile(filePath: string, newCode: string): Promise<void> {
    const uri = vscode.Uri.file(filePath);
    const doc = await vscode.workspace.openTextDocument(uri);
    const fullRange = new vscode.Range(
      doc.lineAt(0).range.start,
      doc.lineAt(doc.lineCount - 1).range.end,
    );
    const edit = new vscode.WorkspaceEdit();
    edit.replace(uri, fullRange, newCode);
    await vscode.workspace.applyEdit(edit);
    await doc.save();
    realTimeNotifications.notificationPatchApplied(filePath);
  }

  private async saveOriginalContent(filePath: string): Promise<void> {
    try {
      const context = (global as { extensionContext?: vscode.ExtensionContext }).extensionContext;
      if (!context) {
        this.logger.warn('Could not access extension context for rollback');
        return;
      }
      const rollbackManager = RollbackManager.getInstance(context);

      // Check if we already have a snapshot
      if (rollbackManager.hasSnapshot(filePath)) {
        this.logger.debug(`Original content already saved for: ${filePath}`);
        return;
      }

      // Read the current (original) content
      const uri = vscode.Uri.file(filePath);
      const doc = await vscode.workspace.openTextDocument(uri);
      const originalContent = doc.getText();

      // Save it to rollback manager
      await rollbackManager.saveOriginalContent(filePath, originalContent);
      this.logger.info(`Saved original content for rollback`);
    } catch (err) {
      this.logger.error(
        `Failed to save original content: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private async saveNewVersion(filePath: string): Promise<void> {
    try {
      const context = (global as { extensionContext?: vscode.ExtensionContext }).extensionContext;
      if (!context) {
        this.logger.warn('Could not access extension context for version saving');
        return;
      }
      const rollbackManager = RollbackManager.getInstance(context);

      // Read the CURRENT content from the file (after patch was applied)
      const uri = vscode.Uri.file(filePath);
      const doc = await vscode.workspace.openTextDocument(uri);
      const newContent = doc.getText();

      // Save this as a new version
      await rollbackManager.saveNewVersion(filePath, newContent);
      this.logger.info(`Saved new version for: ${filePath}`);
    } catch (err) {
      this.logger.error(
        `Failed to save new version: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  retryHealing(reason: string): void {
    this.logger.warn(`Retry requested: ${reason}`);
  }
}
