import { Uri } from 'vscode';

export class FilePath {
  private static _activeFile: Uri;

  static getActiveFile(): Uri {
    return this._activeFile;
  }

  static setActiveFile(path: Uri): void {
    this._activeFile = path;
  }
}
