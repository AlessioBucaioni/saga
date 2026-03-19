export interface RuntimeProcessResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  capturedInputs?: Record<string, string>;
  stdinInputs?: string[];
}

export interface RuntimeLogger {
  append(message: string): void;
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
  debug(message: string): void;
}

export interface RuntimeStdinRequest {
  inputIndex: number;
  commandLabel?: string;
  promptHint?: string;
}

export type RuntimeStdinRequester = (
  request: RuntimeStdinRequest,
) => Promise<string | undefined>;

export interface RuntimeStdinOptions {
  initialInputs?: string[];
  requestInput?: RuntimeStdinRequester;
  commandLabel?: string;
}
