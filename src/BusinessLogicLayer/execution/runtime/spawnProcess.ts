import * as cp from 'child_process';

import { createInteractiveStdinController } from './interactiveStdin';
import { RuntimeLogger, RuntimeProcessResult, RuntimeStdinOptions } from './runtimeProcessTypes';

export function spawnShellCommand(
  command: string,
  cwd: string,
  timeoutMs: number | undefined,
  logger: RuntimeLogger,
  stdinOptions?: RuntimeStdinOptions,
): Promise<RuntimeProcessResult> {
  return new Promise((resolve) => {
    const child = cp.spawn(command, {
      cwd,
      shell: true,
      env: { ...process.env },
    });
    const stdinController = createInteractiveStdinController(child, logger, stdinOptions);

    let stdout = '';
    let stderr = '';

    let timeoutId: NodeJS.Timeout | undefined;
    if (timeoutMs && timeoutMs > 0) {
      timeoutId = setTimeout(() => {
        logger.warn(`Process timeout after ${timeoutMs} ms, terminating`);
        child.kill();
      }, timeoutMs);
    }

    child.stdout.on('data', (data: Buffer) => {
      const text = data.toString();
      stdout += text;
      logger.append(text);
      stdinController.onOutput(text);
    });

    child.stderr.on('data', (data: Buffer) => {
      const text = data.toString();
      stderr += text;
      logger.append(text);
      stdinController.onOutput(text);
    });

    child.on('error', (err) => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      stdinController.stop();
      const message = String(err);
      logger.error(`Failed to start process: ${message}`);
      resolve({
        exitCode: null,
        stdout,
        stderr: `${stderr}\n${message}`,
        stdinInputs: stdinController.getInputs(),
      });
    });

    child.on('close', (code) => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      stdinController.stop();
      resolve({ exitCode: code, stdout, stderr, stdinInputs: stdinController.getInputs() });
    });
  });
}

export function spawnCommand(
  command: string,
  args: string[],
  cwd: string,
  timeoutMs: number | undefined,
  logger: RuntimeLogger,
  stdinOptions?: RuntimeStdinOptions,
): Promise<RuntimeProcessResult> {
  return new Promise((resolve) => {
    const child = cp.spawn(command, args, {
      cwd,
      env: { ...process.env },
    });
    const stdinController = createInteractiveStdinController(child, logger, stdinOptions);

    let stdout = '';
    let stderr = '';

    let timeoutId: NodeJS.Timeout | undefined;
    if (timeoutMs && timeoutMs > 0) {
      timeoutId = setTimeout(() => {
        logger.warn(`Process timeout after ${timeoutMs} ms, terminating`);
        child.kill();
      }, timeoutMs);
    }

    child.stdout.on('data', (data: Buffer) => {
      const text = data.toString();
      stdout += text;
      logger.append(text);
      stdinController.onOutput(text);
    });

    child.stderr.on('data', (data: Buffer) => {
      const text = data.toString();
      stderr += text;
      logger.append(text);
      stdinController.onOutput(text);
    });

    child.on('error', (err) => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      stdinController.stop();
      const message = String(err);
      logger.error(`Failed to start process "${command}": ${message}`);
      resolve({
        exitCode: null,
        stdout,
        stderr: `${stderr}\n${message}`,
        stdinInputs: stdinController.getInputs(),
      });
    });

    child.on('close', (code) => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      stdinController.stop();
      resolve({ exitCode: code, stdout, stderr, stdinInputs: stdinController.getInputs() });
    });
  });
}
