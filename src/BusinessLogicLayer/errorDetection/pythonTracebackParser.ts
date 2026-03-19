import { ParsedTraceback, StackFrame } from '../../types/traceback';

/**
 * Parse a standard Python traceback from stderr into a structured object.
 * Returns null if no traceback is found.
 */
export function parsePythonTraceback(stderr: string): ParsedTraceback | null {
  if (!stderr || stderr.trim().length === 0) {
    return null;
  }

  const lines = stderr.split(/\r?\n/);

  // Find the last "Traceback (most recent call last):" in stderr
  let tracebackStart = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('Traceback (most recent call last):')) {
      tracebackStart = i;
    }
  }

  if (tracebackStart === -1) {
    return null;
  }

  const frames: StackFrame[] = [];
  let i = tracebackStart + 1;

  const frameRegex = /^\s*File "(.+?)", line (\d+), in (.+)$/;
  const exceptionLineRegex = /^([A-Za-z_][\w\.]*):\s*(.*)$/;

  // Parse stack frames
  while (i < lines.length) {
    const line = lines[i];
    const frameMatch = frameRegex.exec(line);

    if (!frameMatch) {
      // Not a "File ..." line. It might be:
      // - caret/squiggle line
      // - blank line
      // - or the final "ExceptionType: message" line
      const trimmed = line.trim();

      // If this looks like the "Type: message" line, stop frame parsing
      if (exceptionLineRegex.test(trimmed)) {
        break; // let the exception parsing loop handle this line
      }

      // Otherwise just skip this line (caret, blank, etc.) and continue
      i++;
      continue;
    }

    const file = frameMatch[1];
    const lineNumber = parseInt(frameMatch[2], 10);
    const funcNameRaw = frameMatch[3].trim();
    const funcName = funcNameRaw.length > 0 ? funcNameRaw : '<module>';

    // Next line is usually the code line
    let code = '';
    if (i + 1 < lines.length) {
      const codeLine = lines[i + 1];
      const codeMatch = /^\s*(.+)$/.exec(codeLine);
      if (codeMatch) {
        code = codeMatch[1];
        i++; // skip the code line
      }
    }

    frames.push({
      file,
      line: lineNumber,
      function: funcName,
      code,
    });

    i++;
  }

  // After frames, parse the exception line as before
  let exceptionType = 'UnknownError';
  let message = '';

  while (i < lines.length) {
    const raw = lines[i].trim();
    i++;

    if (raw.length === 0) {
      continue;
    }

    const excMatch = exceptionLineRegex.exec(raw);
    if (excMatch) {
      exceptionType = excMatch[1];
      message = excMatch[2] ?? '';
      break;
    }
  }

  if (exceptionType === 'UnknownError' && frames.length === 0) {
    return null;
  }

  return {
    exceptionType,
    message,
    frames,
  };
}
