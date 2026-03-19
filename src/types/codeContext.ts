export interface CodeContext {
  filePath: string;
  fileName: string;
  languageId?: string;

  totalLines: number;
  isFullFile: boolean;

  // 1-based line numbers in the original file
  errorLine: number;
  startLine: number;
  endLine: number;

  // 0-based index of the error line inside the [startLine..endLine] window
  errorLineInWindow: number;

  // The actual code snippet
  code: string;
}
