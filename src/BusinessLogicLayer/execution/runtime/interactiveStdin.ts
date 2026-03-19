import * as cp from 'child_process';

import { RuntimeLogger, RuntimeStdinOptions } from './runtimeProcessTypes';

interface InteractiveStdinController {
  onOutput(chunk: string): void;
  stop(): void;
  getInputs(): string[];
}

const INPUT_SIGNAL_REGEX =
  /(?:\b(?:enter|input|provide|type|insert|value|choice|option)\b[^\n\r]{0,120}|[:?]\s*$|>\s*$)/im;
const STALL_MS = 1200;
const POLL_MS = 350;
const USER_PROMPT_COOLDOWN_MS = 1200;

export function createInteractiveStdinController(
  child: cp.ChildProcess,
  logger: RuntimeLogger,
  options?: RuntimeStdinOptions,
): InteractiveStdinController {
  const inputs = [...(options?.initialInputs ?? [])];
  let nextInputIndex = 0;
  let disposed = false;
  let promptSignalDetected = false;
  let lastSignalAt = Date.now();
  let lastUserPromptAt = 0;
  let promptInFlight = false;
  let promptHint: string | undefined;

  const tryProvideInput = async (): Promise<void> => {
    if (disposed || promptInFlight) {
      return;
    }

    if (!child.stdin || child.stdin.destroyed || !child.stdin.writable) {
      return;
    }

    if (nextInputIndex < inputs.length) {
      const value = inputs[nextInputIndex];
      nextInputIndex += 1;
      child.stdin.write(`${value}\n`);
      logger.info(`Reusing stdin value #${nextInputIndex}`);
      promptSignalDetected = false;
      lastSignalAt = Date.now();
      return;
    }

    if (!options?.requestInput) {
      return;
    }

    promptInFlight = true;
    lastUserPromptAt = Date.now();
    try {
      const inputIndex = inputs.length + 1;
      const providedValue = await options.requestInput({
        inputIndex,
        commandLabel: options.commandLabel,
        promptHint,
      });

      if (providedValue === undefined) {
        promptSignalDetected = false;
        lastSignalAt = Date.now();
        return;
      }

      inputs.push(providedValue);
      nextInputIndex = inputs.length;
      if (child.stdin && !child.stdin.destroyed && child.stdin.writable) {
        child.stdin.write(`${providedValue}\n`);
        logger.info(`Captured stdin value #${inputIndex} for reuse`);
      }
      promptSignalDetected = false;
      lastSignalAt = Date.now();
    } catch (err) {
      logger.warn(`Failed to collect stdin value: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      promptInFlight = false;
    }
  };

  const intervalId = setInterval(() => {
    if (disposed || promptInFlight) {
      return;
    }
    if (!promptSignalDetected && nextInputIndex >= inputs.length) {
      return;
    }
    if (Date.now() - lastSignalAt < STALL_MS) {
      return;
    }
    if (Date.now() - lastUserPromptAt < USER_PROMPT_COOLDOWN_MS) {
      return;
    }

    void tryProvideInput();
  }, POLL_MS);

  const onOutput = (chunk: string): void => {
    if (disposed) {
      return;
    }

    const trimmed = chunk.trimEnd();
    const lines = trimmed
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (lines.length > 0) {
      promptHint = lines[lines.length - 1].slice(0, 140);
    }

    const hasPromptSignal =
      INPUT_SIGNAL_REGEX.test(chunk) ||
      (trimmed.length > 0 && !/[\r\n]$/.test(chunk) && /[:?>]$/.test(trimmed));

    if (!hasPromptSignal) {
      return;
    }

    promptSignalDetected = true;
    lastSignalAt = Date.now();
    void tryProvideInput();
  };

  const stop = (): void => {
    disposed = true;
    clearInterval(intervalId);
  };

  const getInputs = (): string[] => [...inputs];

  return {
    onOutput,
    stop,
    getInputs,
  };
}
