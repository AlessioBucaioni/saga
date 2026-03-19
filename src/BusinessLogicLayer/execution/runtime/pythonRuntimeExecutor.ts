import * as cp from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

import * as vscode from 'vscode';

import { createInteractiveStdinController } from './interactiveStdin';
import { RuntimeLogger, RuntimeProcessResult, RuntimeStdinOptions } from './runtimeProcessTypes';

export interface PythonRuntimeExecutionOptions {
  pythonPath: string;
  scriptPath: string;
  cwd: string;
  timeoutMs?: number;
  captureRuntimeInputs?: boolean;
}

export function runPythonWithWrapper(
  options: PythonRuntimeExecutionOptions,
  logger: RuntimeLogger,
  stdinOptions?: RuntimeStdinOptions,
): Promise<RuntimeProcessResult> {
  return new Promise((resolve) => {
    const MARKER_START = '__SELF_HEALING_INPUTS_START__';
    const MARKER_END = '__SELF_HEALING_INPUTS_END__';

    let markerBuffer = '';
    let capturedInputs: Record<string, string> | undefined;

    const tryParseInputsFromChunk = (chunk: string): void => {
      markerBuffer += chunk;

      const startIdx = markerBuffer.indexOf(MARKER_START);
      const endIdx = markerBuffer.indexOf(MARKER_END);

      if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
        const betweenMarkers = markerBuffer.slice(startIdx, endIdx);
        const lines = betweenMarkers.split('\n');
        const jsonText = lines.slice(1).join('\n').trim();

        try {
          const parsed = JSON.parse(jsonText);
          if (parsed && typeof parsed === 'object' && 'inputs' in parsed) {
            capturedInputs = parsed.inputs as Record<string, string>;
          }
        } catch (e) {
          logger.warn(
            `Failed to parse captured inputs JSON: ${e instanceof Error ? e.message : String(e)}`,
          );
        }

        markerBuffer = markerBuffer.slice(endIdx + MARKER_END.length);
      }
    };

    const wrapperPath = resolvePythonWrapperPath(options.cwd);

    const child = cp.spawn(options.pythonPath, ['-u', wrapperPath, options.scriptPath], {
      cwd: options.cwd,
      env: {
        ...process.env,
        PYTHONUNBUFFERED: '1',
        SELF_HEALING_CAPTURE_INPUTS: options.captureRuntimeInputs === false ? '0' : '1',
      },
    });
    const stdinController = createInteractiveStdinController(child, logger, stdinOptions);

    let stdout = '';
    let stderr = '';

    let timeoutId: NodeJS.Timeout | undefined;
    if (options.timeoutMs && options.timeoutMs > 0) {
      timeoutId = setTimeout(() => {
        logger.warn(`Process timeout after ${options.timeoutMs} ms, terminating`);
        child.kill();
      }, options.timeoutMs);
    }

    child.stdout.on('data', (data: Buffer) => {
      const text = data.toString();
      stdout += text;
      logger.append(text);
      tryParseInputsFromChunk(text);
      stdinController.onOutput(text);
    });

    child.stderr.on('data', (data: Buffer) => {
      const text = data.toString();
      stderr += text;
      logger.append(text);
      tryParseInputsFromChunk(text);
      stdinController.onOutput(text);
    });

    child.on('error', (err) => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      stdinController.stop();
      const message = String(err);
      logger.error(`Failed to start Python process: ${message}`);
      resolve({
        exitCode: null,
        stdout,
        stderr: `${stderr}\n${message}`,
        capturedInputs,
        stdinInputs: stdinController.getInputs(),
      });
    });

    child.on('close', (code) => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      stdinController.stop();
      resolve({
        exitCode: code,
        stdout,
        stderr,
        capturedInputs,
        stdinInputs: stdinController.getInputs(),
      });
    });
  });
}

function resolvePythonWrapperPath(cwd: string): string {
  const extContext = (
    global as unknown as {
      extensionContext?: vscode.ExtensionContext;
    }
  ).extensionContext;

  const candidates: string[] = [];

  if (extContext) {
    candidates.push(path.join(extContext.extensionPath, 'dist', 'self_healing_wrapper.py'));
    candidates.push(
      path.join(
        extContext.extensionPath,
        'src',
        'AdapterLayer',
        'python_runner',
        'self_healing_wrapper.py',
      ),
    );
  }

  candidates.push(path.join(cwd, 'dist', 'self_healing_wrapper.py'));
  candidates.push(path.join(cwd, 'src', 'AdapterLayer', 'python_runner', 'self_healing_wrapper.py'));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return candidates[0] ?? path.join(cwd, 'dist', 'self_healing_wrapper.py');
}
