// src/CoreOrchestrationLayer/RollbackManager.ts
import * as path from 'path';

import * as vscode from 'vscode';

import { realTimeNotifications } from '../../PresentationLayer/realTimeNotifications';
import { IRollbackManager, FileSnapshot, RollbackResult } from '../../types/IRollbackManager';
import { Logger, ModuleLogger } from '../../utils/Logger';
import { NewFixManager } from '../newFix/newFixManager';

/**
 * Represents a single version in the history
 */
interface FileVersion {
  content: string;
  timestamp: string;
  versionNumber: number;
}

/**
 * Extended snapshot that includes version history
 */
interface FileSnapshotWithHistory extends FileSnapshot {
  versions: FileVersion[]; // Patched versions only (doesn't include original)
  currentVersionIndex: number; // -1 means at original, 0+ means at a patched version
}

/**
 * Manages file rollback functionality with multiple version support.
 * Stores the original content AND all intermediate versions after each patch.
 */
export class RollbackManager implements IRollbackManager {
  private static instance: RollbackManager;
  private snapshots: Map<string, FileSnapshotWithHistory> = new Map();
  private readonly onSnapshotsChangedListener = new vscode.EventEmitter<void>();
  public readonly onSnapshotsChanged = this.onSnapshotsChangedListener.event;
  private readonly newFixManager: NewFixManager;

  private constructor(private readonly context: vscode.ExtensionContext) {
    this.newFixManager = NewFixManager.getInstance(context);
    this.loadSnapshots();
  }

  private get logger(): ModuleLogger | null {
    try {
      if (Logger.isInitialized()) {
        return Logger.getInstance('RollbackManager');
      }
    } catch {
      // Logger not initialized yet
    }
    return null;
  }

  private log(level: 'debug' | 'info' | 'warn' | 'error', message: string): void {
    const logger = this.logger;
    if (logger) {
      logger[level](message);
    }
  }

  public static getInstance(context?: vscode.ExtensionContext): RollbackManager {
    if (!RollbackManager.instance) {
      if (!context) {
        throw new Error('RollbackManager requires context for initialization');
      }
      RollbackManager.instance = new RollbackManager(context);
    }
    return RollbackManager.instance;
  }

  /**
   * Normalize file path to ensure consistency across different path formats.
   * Uses Node.js path.normalize and converts to lowercase for case-insensitive comparison.
   */
  private normalizePath(filePath: string): string {
    try {
      // Normalize the path (resolve .., ., etc.) and convert to lowercase
      const normalized = path.normalize(filePath).toLowerCase();
      // Ensure forward slashes for consistency
      return normalized.replace(/\\/g, '/');
    } catch (err) {
      // If normalization fails, fall back to basic normalization
      this.log('warn', `Failed to normalize path ${filePath}: ${err}`);
      return filePath.replace(/\\/g, '/').toLowerCase();
    }
  }

  /**
   * Save the original state of a file BEFORE any patches.
   * Only saves if this file hasn't been saved yet.
   */
  public async saveOriginalContent(filePath: string, content: string): Promise<void> {
    const normalizedPath = this.normalizePath(filePath);

    if (this.snapshots.has(normalizedPath)) {
      this.log('debug', `Snapshot already exists for ${filePath}, skipping`);
      return;
    }

    const snapshot: FileSnapshotWithHistory = {
      filePath, // Keep original path for display
      originalContent: content,
      timestamp: new Date().toISOString(),
      versions: [], // Start with empty versions array
      currentVersionIndex: -1, // -1 means we're at the original
    };

    this.snapshots.set(normalizedPath, snapshot);
    await this.persistSnapshots();
    this.onSnapshotsChangedListener.fire();
    this.log('debug', `Saved original content for ${filePath} (normalized: ${normalizedPath})`);
  }

  /**
   * Save a new version after a patch has been applied.
   * This adds to the version history.
   */
  public async saveNewVersion(filePath: string, content: string): Promise<void> {
    const normalizedPath = this.normalizePath(filePath);
    const snapshot = this.snapshots.get(normalizedPath);

    if (!snapshot) {
      this.log('warn', `Cannot save new version: no snapshot exists for ${filePath}`);
      return;
    }

    const newVersion: FileVersion = {
      content,
      timestamp: new Date().toISOString(),
      versionNumber: snapshot.versions.length + 1, // Start from 1
    };

    snapshot.versions.push(newVersion);
    snapshot.currentVersionIndex = snapshot.versions.length - 1;

    this.snapshots.set(normalizedPath, snapshot);
    await this.persistSnapshots();
    this.onSnapshotsChangedListener.fire();

    this.log('info', `Saved version ${newVersion.versionNumber} for ${filePath}`);
  }

  /**
   * Step back one version in history.
   * Returns true if successful, false if already at original version.
   */
  public async stepBackOneVersion(filePath: string): Promise<boolean> {
    const normalizedPath = this.normalizePath(filePath);
    const snapshot = this.snapshots.get(normalizedPath);

    if (!snapshot) {
      this.log('warn', `No snapshot found for ${filePath}`);
      return false;
    }

    if (snapshot.currentVersionIndex === -1) {
      this.log('info', `Already at original version for ${filePath}`);
      return false;
    }

    const previousVersionIndex = snapshot.currentVersionIndex - 1;
    let contentToRestore: string;

    if (previousVersionIndex === -1) {
      // Going back to original
      contentToRestore = snapshot.originalContent;
    } else {
      // Going back to a previous patch
      contentToRestore = snapshot.versions[previousVersionIndex].content;
    }

    try {
      const uri = vscode.Uri.file(snapshot.filePath); // Use original path
      const document = await vscode.workspace.openTextDocument(uri);
      const edit = new vscode.WorkspaceEdit();

      const fullRange = new vscode.Range(
        document.positionAt(0),
        document.positionAt(document.getText().length),
      );

      edit.replace(uri, fullRange, contentToRestore);
      const success = await vscode.workspace.applyEdit(edit);

      if (success) {
        await document.save();
        snapshot.currentVersionIndex = previousVersionIndex;
        await this.persistSnapshots();
        this.onSnapshotsChangedListener.fire();

        this.log('info', `Stepped back to version ${previousVersionIndex + 1} for ${filePath}`);
      }

      return success;
    } catch (err) {
      this.log(
        'error',
        `Failed to step back version: ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
  }

  /**
   * Step forward one version in history.
   * Returns true if successful, false if already at latest version.
   */
  public async stepForwardOneVersion(filePath: string): Promise<boolean> {
    const normalizedPath = this.normalizePath(filePath);
    const snapshot = this.snapshots.get(normalizedPath);

    if (!snapshot) {
      this.log('warn', `No snapshot found for ${filePath}`);
      return false;
    }

    if (snapshot.currentVersionIndex === snapshot.versions.length - 1) {
      this.log('info', `Already at latest version for ${filePath}`);
      return false;
    }

    const nextVersionIndex = snapshot.currentVersionIndex + 1;
    const nextVersion = snapshot.versions[nextVersionIndex];

    try {
      const uri = vscode.Uri.file(snapshot.filePath); // Use original path
      const document = await vscode.workspace.openTextDocument(uri);
      const edit = new vscode.WorkspaceEdit();

      const fullRange = new vscode.Range(
        document.positionAt(0),
        document.positionAt(document.getText().length),
      );

      edit.replace(uri, fullRange, nextVersion.content);
      const success = await vscode.workspace.applyEdit(edit);

      if (success) {
        await document.save();
        snapshot.currentVersionIndex = nextVersionIndex;
        await this.persistSnapshots();
        this.onSnapshotsChangedListener.fire();

        this.log('info', `Stepped forward to version ${nextVersionIndex + 1} for ${filePath}`);
      }

      return success;
    } catch (err) {
      this.log(
        'error',
        `Failed to step forward version: ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
  }

  /**
   * Get version info for a file.
   */
  public getVersionInfo(filePath: string): { current: number; total: number } | null {
    const normalizedPath = this.normalizePath(filePath);
    const snapshot = this.snapshots.get(normalizedPath);

    if (!snapshot) {
      return null;
    }

    return {
      current: snapshot.currentVersionIndex + 1, // Convert -1 to 0, 0 to 1, etc.
      total: snapshot.versions.length + 1, // +1 to include original
    };
  }

  /**
   * Check if can step back (not at original version).
   */
  public canStepBack(filePath: string): boolean {
    const normalizedPath = this.normalizePath(filePath);
    const snapshot = this.snapshots.get(normalizedPath);
    return snapshot ? snapshot.currentVersionIndex > -1 : false;
  }

  /**
   * Check if can step forward (not at latest version).
   */
  public canStepForward(filePath: string): boolean {
    const normalizedPath = this.normalizePath(filePath);
    const snapshot = this.snapshots.get(normalizedPath);
    return snapshot ? snapshot.currentVersionIndex < snapshot.versions.length - 1 : false;
  }

  /**
   * Get the original snapshot for a file.
   */
  public getSnapshot(filePath: string): FileSnapshot | undefined {
    const normalizedPath = this.normalizePath(filePath);
    return this.snapshots.get(normalizedPath);
  }

  /**
   * Rollback a specific file to its original content.
   * @param deleteHistory If true, removes the snapshot entirely. If false, keeps history and resets to version 0.
   */
  public async rollbackFile(filePath: string, _deleteHistory: boolean = true): Promise<boolean> {
    const normalizedPath = this.normalizePath(filePath);
    const snapshot = this.snapshots.get(normalizedPath);

    if (!snapshot) {
      this.log('warn', `No snapshot found for ${filePath}`);
      return false;
    }

    try {
      const uri = vscode.Uri.file(snapshot.filePath); // Use original path
      const document = await vscode.workspace.openTextDocument(uri);
      const edit = new vscode.WorkspaceEdit();

      const fullRange = new vscode.Range(
        document.positionAt(0),
        document.positionAt(document.getText().length),
      );

      edit.replace(uri, fullRange, snapshot.originalContent);
      const success = await vscode.workspace.applyEdit(edit);

      if (success) {
        await document.save();

        if (_deleteHistory) {
          // Completely remove the snapshot
          this.snapshots.delete(normalizedPath);
          await this.newFixManager.clearFixesForFile(filePath);
          this.log('info', `Rolled back ${filePath} and deleted history`);
        } else {
          // Keep the snapshot but reset to original version
          snapshot.currentVersionIndex = -1;
          this.log('info', `Rolled back ${filePath} to original content (history preserved)`);
        }

        await this.persistSnapshots();
        this.onSnapshotsChangedListener.fire();
      }

      return success;
    } catch (err) {
      this.log(
        'error',
        `Failed to rollback file: ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
  }

  /**
   * Rollback all modified files to their original state.
   * @param deleteHistory If true, removes all snapshots. If false, keeps history and resets to version 0.
   */
  public async rollbackAllFiles(deleteHistory: boolean = false): Promise<RollbackResult> {
    const filePaths = Array.from(this.snapshots.values()).map((s) => s.filePath);
    let success = 0;
    let failed = 0;

    for (const filePath of filePaths) {
      const rolledBack = await this.rollbackFile(filePath, deleteHistory);
      if (rolledBack) {
        success++;
      } else {
        failed++;
      }
    }

    await this.newFixManager.clearAllFixes();

    return { success, failed };
  }

  /**
   * Revert specific files with user confirmation dialog.
   * Shows confirmation dialog and reverts the specified files that have snapshots.
   * @param deleteHistory If true, removes snapshots entirely. If false, keeps history.
   */
  public async revertFilesWithConfirmation(
    filePaths: string[],
    deleteHistory: boolean = false,
  ): Promise<void> {
    const normalizedPaths = filePaths.map((fp) => this.normalizePath(fp));
    const filesWithSnapshots = normalizedPaths.filter((fp) => this.snapshots.has(fp));

    if (filesWithSnapshots.length === 0) {
      realTimeNotifications.warningNoBackupsAvailable();
      return;
    }

    const fileCount = filesWithSnapshots.length;

    let confirmMessage: string;
    if (fileCount === 1) {
      const snapshot = this.snapshots.get(filesWithSnapshots[0]);
      const fileName = snapshot?.filePath.split(/[\\/]/).pop() ?? filesWithSnapshots[0];
      confirmMessage = `Are you sure you want to revert changes to ${fileName}?`;
    } else {
      confirmMessage = `Are you sure you want to revert changes to ${fileCount} file(s)?`;
    }

    const confirmation = await vscode.window.showWarningMessage(
      confirmMessage,
      { modal: true },
      'Revert',
    );

    if (confirmation === 'Revert') {
      const allSnapshots = new Map(this.snapshots);

      // If deleteHistory is true, we'll actually remove these snapshots
      // If false, we'll just revert the content but keep the history
      if (!deleteHistory) {
        // Just revert the files to original, keeping history
        let success = 0;
        let failed = 0;

        for (const normalizedPath of filesWithSnapshots) {
          const snapshot = this.snapshots.get(normalizedPath);
          if (snapshot) {
            const result = await this.rollbackFile(snapshot.filePath, false);
            if (result) {
              success++;
            } else {
              failed++;
            }
          }
        }

        if (success > 0 && failed === 0) {
          if (success === 1) {
            const snapshot = this.snapshots.get(filesWithSnapshots[0]);
            const fileName = snapshot?.filePath.split(/[\\/]/).pop() ?? filesWithSnapshots[0];
            realTimeNotifications.infoRevertSingleFileSuccess(fileName);
          } else {
            realTimeNotifications.infoRevertSuccess(success, 0);
          }
          this.log('info', `Successfully reverted ${success} file(s) (history preserved)`);
        } else if (success > 0 && failed > 0) {
          realTimeNotifications.infoRevertSuccess(success, failed);
          this.log('warn', `Reverted ${success} file(s), ${failed} failed`);
        } else {
          realTimeNotifications.errorRevertFailed(failed);
          this.log('error', `Failed to revert ${failed} file(s)`);
        }
      } else {
        // Delete history version - remove from map and revert
        const snapshotsToKeep = new Map<string, FileSnapshotWithHistory>();

        for (const [spath, snapshot] of allSnapshots) {
          if (!filesWithSnapshots.includes(spath)) {
            snapshotsToKeep.set(spath, snapshot);
          }
        }

        this.snapshots = new Map(
          Array.from(allSnapshots).filter(([spath]) => filesWithSnapshots.includes(spath)),
        );

        const result = await this.rollbackAllFiles(true);

        this.snapshots = snapshotsToKeep;
        await this.persistSnapshots();
        this.onSnapshotsChangedListener.fire();

        if (result.success > 0 && result.failed === 0) {
          if (result.success === 1) {
            const snapshot = allSnapshots.get(filesWithSnapshots[0]);
            const fileName = snapshot?.filePath.split(/[\\/]/).pop() ?? filesWithSnapshots[0];
            realTimeNotifications.infoRevertSingleFileSuccess(fileName);
          } else {
            realTimeNotifications.infoRevertSuccess(result.success, 0);
          }
          this.log('info', `Successfully reverted ${result.success} file(s) and deleted history`);
        } else if (result.success > 0 && result.failed > 0) {
          realTimeNotifications.infoRevertSuccess(result.success, result.failed);
          this.log('warn', `Reverted ${result.success} file(s), ${result.failed} failed`);
        } else {
          realTimeNotifications.errorRevertFailed(result.failed);
          this.log('error', `Failed to revert ${result.failed} file(s)`);
        }
      }
    } else {
      this.log('info', `User cancelled revert for ${fileCount} file(s)`);
    }
  }

  /**
   * Check if a file has a snapshot to rollback.
   */
  public hasSnapshot(filePath: string): boolean {
    const normalizedPath = this.normalizePath(filePath);
    return this.snapshots.has(normalizedPath);
  }

  /**
   * Get all files that have been modified (have snapshots).
   * Returns original file paths for display (deduplicated).
   */
  public getModifiedFiles(): string[] {
    return Array.from(this.snapshots.values()).map((s) => s.filePath);
  }

  /**
   * Get count of modified files.
   */
  public getModifiedFilesCount(): number {
    return this.snapshots.size;
  }

  /**
   * Clear all snapshots without restoring files.
   * Use this when you want to "commit" the changes.
   */
  public async clearSnapshots(): Promise<void> {
    this.snapshots.clear();
    await this.persistSnapshots();
    this.onSnapshotsChangedListener.fire();
  }

  /**
   * Clear all version history permanently (cannot be undone).
   * This keeps files in their current state but removes all rollback capability.
   */
  public async clearAllHistory(): Promise<void> {
    const count = this.snapshots.size;
    this.snapshots.clear();
    await this.persistSnapshots();
    this.onSnapshotsChangedListener.fire();
    this.log('info', `Cleared version history for ${count} file(s)`);
  }

  /**
   * Persist snapshots to extension storage.
   */
  private async persistSnapshots(): Promise<void> {
    const serialized = JSON.stringify(Array.from(this.snapshots.entries()));
    await this.context.globalState.update('rollbackSnapshots', serialized);
  }

  /**
   * Load snapshots from extension storage and deduplicate if needed.
   */
  private loadSnapshots(): void {
    const serialized = this.context.globalState.get<string>('rollbackSnapshots');
    if (serialized) {
      try {
        const entries = JSON.parse(serialized) as [string, FileSnapshotWithHistory][];

        // Create a new map with normalized keys to prevent duplicates
        const deduplicatedMap = new Map<string, FileSnapshotWithHistory>();

        for (const [key, snapshot] of entries) {
          const normalizedKey = this.normalizePath(key);

          // If we already have this normalized key, keep the one with more versions
          if (deduplicatedMap.has(normalizedKey)) {
            const existing = deduplicatedMap.get(normalizedKey);
            if (existing === undefined) {
              continue;
            }
            if (snapshot.versions.length > existing.versions.length) {
              deduplicatedMap.set(normalizedKey, snapshot);
              this.log(
                'debug',
                `Replaced duplicate for ${normalizedKey} with version having more history`,
              );
            }
          } else {
            deduplicatedMap.set(normalizedKey, snapshot);
          }
        }

        this.snapshots = deduplicatedMap;

        // If we deduplicated anything, persist the cleaned data
        if (entries.length !== this.snapshots.size) {
          this.log(
            'info',
            `Deduplicated ${entries.length - this.snapshots.size} duplicate snapshot(s)`,
          );
          void this.persistSnapshots();
        }
      } catch (err) {
        this.log(
          'error',
          `Failed to load snapshots: ${err instanceof Error ? err.message : String(err)}`,
        );
        this.snapshots = new Map();
      }
    }
  }

  /**
   * Get the timestamp of the currently active version for a file.
   * Returns the original timestamp if at version 0, or the patched version's timestamp if at a later version.
   */
  public getCurrentVersionTimestamp(filePath: string): string | null {
    const normalizedPath = this.normalizePath(filePath);
    const snapshot = this.snapshots.get(normalizedPath);

    if (!snapshot) {
      return null;
    }

    // If at original version (currentVersionIndex = -1), return original timestamp
    if (snapshot.currentVersionIndex === -1) {
      return snapshot.timestamp;
    }

    // If at a patched version, return that version's timestamp
    const currentVersion = snapshot.versions[snapshot.currentVersionIndex];
    if (currentVersion) {
      return currentVersion.timestamp;
    }

    // Fallback to original timestamp
    return snapshot.timestamp;
  }
}
