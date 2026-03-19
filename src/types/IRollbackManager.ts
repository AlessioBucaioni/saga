/**
 * Result of a rollback operation
 */
export interface RollbackResult {
  success: number;
  failed: number;
}

/**
 * Snapshot of a file's original state
 */
export interface FileSnapshot {
  filePath: string;
  originalContent: string;
  timestamp: string;
}

/**
 * Interface for managing file rollback functionality.
 * Implementations should store original file states before modifications
 * and provide mechanisms to restore files to their original state.
 */
export interface IRollbackManager {
  /**
   * Save the original state of a file before any modifications.
   * Should only save if no snapshot exists for this file.
   *
   * @param filePath - Absolute path to the file
   * @param content - Original content of the file
   * @returns Promise that resolves when snapshot is saved
   */
  saveOriginalContent(filePath: string, content: string): Promise<void>;

  /**
   * Retrieve the snapshot for a specific file.
   *
   * @param filePath - Absolute path to the file
   * @returns The file snapshot if it exists, undefined otherwise
   */
  getSnapshot(filePath: string): FileSnapshot | undefined;

  /**
   * Rollback a specific file to its original state.
   *
   * @param filePath - Absolute path to the file to rollback
   * @returns Promise<boolean> - true if rollback succeeded, false otherwise
   */
  rollbackFile(filePath: string): Promise<boolean>;

  /**
   * Rollback all modified files to their original state.
   *
   * @returns Promise<RollbackResult> - Summary of successful and failed rollbacks
   */
  rollbackAllFiles(): Promise<RollbackResult>;

  /**
   * Check if a snapshot exists for a given file.
   *
   * @param filePath - Absolute path to the file
   * @returns true if a snapshot exists, false otherwise
   */
  hasSnapshot(filePath: string): boolean;

  /**
   * Get list of all files that have snapshots.
   *
   * @returns Array of file paths
   */
  getModifiedFiles(): string[];

  /**
   * Get the count of files with snapshots.
   *
   * @returns Number of modified files
   */
  getModifiedFilesCount(): number;

  /**
   * Clear all snapshots without restoring files.
   * Use this to "accept" changes permanently.
   *
   * @returns Promise that resolves when snapshots are cleared
   */
  clearSnapshots(): Promise<void>;
}
