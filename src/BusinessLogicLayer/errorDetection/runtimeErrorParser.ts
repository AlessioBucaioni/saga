import * as path from 'path';

import { ParsedTraceback, StackFrame } from '../../types/traceback';

import { parsePythonTraceback } from './pythonTracebackParser';

export type ExecutionFailureKind = 'runtime_exception' | 'execution_error';

export interface ExecutionFailureAnalysis {
  kind: ExecutionFailureKind;
  reason: string;
  parsedTraceback?: ParsedTraceback;
}

const RUNTIME_ENVIRONMENT_ERROR_PATTERNS: RegExp[] = [
  /\bENOENT\b/i,
  /\bcommand not found\b/i,
  /\bis not recognized as an internal or external command\b/i,
  /\bNo such file or directory\b/i,
  /\bcannot find module\b/i,
  /\bUnable to locate a Java Runtime\b/i,
  /\bNo Java runtime present\b/i,
];

const COMPILE_OR_BUILD_ERROR_PATTERNS: RegExp[] = [
  /\berror TS\d+\b/i,
  /\bCompilation failed\b/i,
  /\bfailed to compile\b/i,
  /\bcannot find symbol\b/i,
  /\bcompiler error\b/i,
  /^\s*error(\s*\[[A-Z0-9]+\])?:/im,
];

const STACK_TRACE_PATTERN = /^\s*at\s+.+(?:\(.+:\d+(?::\d+)?\)|.+:\d+(?::\d+)?)$/m;
const EXCEPTION_SIGNATURES: RegExp[] = [
  /Traceback \(most recent call last\):/m,
  /\bException in thread\b/m,
  /\bUnhandled exception\b/i,
  /\buncaught exception\b/i,
];

function normalizeCandidateFile(raw: string): string {
  return raw.replace(/^file:\/\//, '').replace(/[),]$/, '').trim();
}

function parseExceptionSummary(lines: string[]): { exceptionType: string; message: string } {
  const nonEmpty = [...lines].reverse().find((line) => line.trim().length > 0)?.trim() ?? '';
  if (!nonEmpty) {
    return { exceptionType: 'RuntimeError', message: '' };
  }

  const typedMatch = /^([A-Za-z_][\w\.\-]*(?:Error|Exception)?):\s*(.*)$/.exec(nonEmpty);
  if (typedMatch) {
    return {
      exceptionType: typedMatch[1],
      message: typedMatch[2] ?? '',
    };
  }

  return {
    exceptionType: 'RuntimeError',
    message: nonEmpty,
  };
}

function parseGenericFrames(stderr: string): StackFrame[] {
  const lines = stderr.split(/\r?\n/);
  const frames: StackFrame[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      continue;
    }

    // Node/JS stack with function name:
    // at myFunc (/path/file.js:10:5)
    const nodeWithFunction = /^at\s+(.+?)\s+\((.+?):(\d+):(\d+)\)$/.exec(line);
    if (nodeWithFunction) {
      frames.push({
        file: normalizeCandidateFile(nodeWithFunction[2]),
        line: Number.parseInt(nodeWithFunction[3], 10),
        function: nodeWithFunction[1].trim(),
        code: '',
      });
      continue;
    }

    // Node/JS stack without function:
    // at /path/file.js:10:5
    const nodeNoFunction = /^at\s+(.+?):(\d+):(\d+)$/.exec(line);
    if (nodeNoFunction) {
      frames.push({
        file: normalizeCandidateFile(nodeNoFunction[1]),
        line: Number.parseInt(nodeNoFunction[2], 10),
        function: '<unknown>',
        code: '',
      });
      continue;
    }

    // Java stack:
    // at my.pkg.Class.method(File.java:123)
    const javaFrame = /^at\s+([^\s]+)\(([^:()]+):(\d+)\)$/.exec(line);
    if (javaFrame) {
      frames.push({
        file: normalizeCandidateFile(javaFrame[2]),
        line: Number.parseInt(javaFrame[3], 10),
        function: javaFrame[1],
        code: '',
      });
      continue;
    }

    // Generic compiler/runtime style:
    // /path/file.go:27:14: ...
    // file.ts:12:3 ...
    const genericPathLine = /((?:[A-Za-z]:\\|\/|\.\/|\.\.\/)[^:\n]+|\S+\.\w+):(\d+)(?::(\d+))?/.exec(
      line,
    );
    if (genericPathLine) {
      frames.push({
        file: normalizeCandidateFile(genericPathLine[1]),
        line: Number.parseInt(genericPathLine[2], 10),
        function: '<unknown>',
        code: '',
      });
      continue;
    }
  }

  return frames.filter((frame) => Number.isFinite(frame.line) && frame.line > 0);
}

export function parseRuntimeError(
  stderr: string,
  fallbackFilePath?: string,
): ParsedTraceback | null {
  const pythonParsed = parsePythonTraceback(stderr);
  if (pythonParsed) {
    return pythonParsed;
  }

  if (!stderr || stderr.trim().length === 0) {
    return null;
  }

  const lines = stderr.split(/\r?\n/);
  const summary = parseExceptionSummary(lines);
  const frames = parseGenericFrames(stderr);

  if (frames.length === 0 && fallbackFilePath) {
    const baseName = path.basename(fallbackFilePath);
    const escapedBaseName = baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const lineRegex = new RegExp(`${escapedBaseName}:(\\d+)(?::\\d+)?`);
    const lineMatch = lineRegex.exec(stderr);

    if (lineMatch) {
      frames.push({
        file: fallbackFilePath,
        line: Number.parseInt(lineMatch[1], 10),
        function: '<unknown>',
        code: '',
      });
    }
  }

  if (frames.length === 0 && summary.message.length === 0) {
    return null;
  }

  return {
    exceptionType: summary.exceptionType || 'RuntimeError',
    message: summary.message,
    frames,
  };
}

export function analyzeExecutionFailure(
  stderr: string,
  exitCode: number | null,
  fallbackFilePath?: string,
): ExecutionFailureAnalysis {
  const trimmed = stderr.trim();
  const parsed = parseRuntimeError(stderr, fallbackFilePath);

  if (exitCode === null) {
    return {
      kind: 'execution_error',
      reason: summarizeFailureReason(
        'Failed to start the runtime process. Check whether the required runtime/toolchain is installed.',
        trimmed,
      ),
    };
  }

  if (matchesAny(RUNTIME_ENVIRONMENT_ERROR_PATTERNS, trimmed)) {
    if (/\bUnable to locate a Java Runtime\b/i.test(trimmed) || /\bNo Java runtime present\b/i.test(trimmed)) {
      return {
        kind: 'execution_error',
        reason:
          'Java runtime not found. Install a JDK/JRE and ensure `java` is available in PATH.',
      };
    }

    return {
      kind: 'execution_error',
      reason: summarizeFailureReason(
        'Runtime environment/tooling is missing or not available.',
        trimmed,
      ),
    };
  }

  const hasExceptionSignature = matchesAny(EXCEPTION_SIGNATURES, trimmed);
  const hasErrorTypeLine =
    /^\s*(?:[A-Za-z_][\w$.]*(?:Error|Exception)|Error):\s+/m.test(trimmed) ||
    Boolean(parsed && /(Error|Exception)$/.test(parsed.exceptionType));
  const hasStackTrace = STACK_TRACE_PATTERN.test(trimmed) || Boolean(parsed && parsed.frames.length > 0);

  if (hasExceptionSignature || (hasErrorTypeLine && hasStackTrace)) {
    return {
      kind: 'runtime_exception',
      reason: 'Runtime exception detected.',
      parsedTraceback: parsed ?? undefined,
    };
  }

  if (matchesAny(COMPILE_OR_BUILD_ERROR_PATTERNS, trimmed)) {
    return {
      kind: 'execution_error',
      reason: summarizeFailureReason(
        'Code failed to compile/build before execution. Self-healing is skipped.',
        trimmed,
      ),
    };
  }

  return {
    kind: 'execution_error',
    reason: summarizeFailureReason(
      `Program exited with code ${exitCode} without a detectable runtime exception.`,
      trimmed,
    ),
  };
}

function matchesAny(patterns: RegExp[], text: string): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

function summarizeFailureReason(prefix: string, stderr: string): string {
  const firstLine = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);

  if (!firstLine) {
    return prefix;
  }

  const compact = firstLine.length > 220 ? `${firstLine.slice(0, 217)}...` : firstLine;
  return `${prefix} ${compact}`;
}
