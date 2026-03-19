import { CodeContext } from './codeContext';
import { ParsedTraceback } from './traceback';

export interface RuntimeErrorEvent {
  timestamp: string; // ISO string
  fileName: string; // just the name (e.g., "main.py")
  filePath: string; // absolute path we actually ran
  languageId?: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  parsedTraceback?: ParsedTraceback;
  codeContext?: CodeContext;
  runtimeInputs?: Record<string, string>;
}
