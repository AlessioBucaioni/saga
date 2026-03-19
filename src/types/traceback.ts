export interface StackFrame {
  file: string;
  line: number;
  function: string;
  code: string;
}

export interface ParsedTraceback {
  exceptionType: string;
  message: string;
  frames: StackFrame[];
}
