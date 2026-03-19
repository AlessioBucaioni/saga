import { DeadlineManager } from '../../CoreOrchestrationLayer/DeadlineManager';
import { realTimeNotifications } from '../../PresentationLayer/realTimeNotifications';
import { LlmClient } from '../../types/llmClient';
import { Logger, ModuleLogger } from '../../utils/Logger';

interface HttpJsonOptions {
  url: string;
  headers: Record<string, string>;
  body: unknown;
  signal: AbortSignal;
}

export abstract class BaseHttpLlmClient implements LlmClient {
  protected abstract performRequest(prompt: string, signal: AbortSignal): Promise<string>;

  protected get logger(): ModuleLogger {
    return Logger.getInstance(this.loggerModuleName);
  }

  protected constructor(
    private readonly providerDisplayName: string,
    private readonly loggerModuleName: string,
    private readonly showUserErrors: boolean = true,
  ) {}

  public async call(prompt: string, timeoutMs: number): Promise<string> {
    let lastError: Error | undefined;
    const deadlineManager = DeadlineManager.getInstance();

    if (deadlineManager.isDeadlineExceeded()) {
      const errorMessage = `Deadline exceeded before starting ${this.providerDisplayName} request`;
      this.logger.warn(errorMessage);
      throw new Error(errorMessage);
    }

    const retries = 3;
    let attemptsMade = 0;

    for (let attempt = 1; attempt <= retries; attempt++) {
      if (attempt > 1 && deadlineManager.isDeadlineExceeded()) {
        this.logger.warn('Deadline exceeded - stopping retries');
        break;
      }

      attemptsMade = attempt;
      this.logger.info(`Attempt ${attempt}/${retries} (${this.providerDisplayName})`);

      const controller = new AbortController();
      const safeTimeout = timeoutMs > 0 ? timeoutMs : 1;
      const timeout = setTimeout(() => {
        this.logger.warn('Timeout triggered - aborting request');
        controller.abort();
      }, safeTimeout);

      try {
        const result = await this.performRequest(prompt, controller.signal);
        if (!result || result.trim().length === 0) {
          throw new Error('Malformed response: Response is empty');
        }
        if (result.startsWith('ERROR:')) {
          throw new Error(`LLM returned error: ${result}`);
        }
        return result;
      } catch (error: unknown) {
        const asError = error instanceof Error ? error : new Error(String(error));
        lastError = asError;
        const isAbortError = asError.name === 'AbortError';
        const errorMessage = isAbortError ? 'Request timeout' : asError.message;
        this.logger.warn(`Attempt ${attempt} failed: ${errorMessage}`);

        if (attempt < retries && !deadlineManager.isDeadlineExceeded()) {
          const delayMs = attempt * 1000;
          await this.sleep(delayMs);
        }
      } finally {
        clearTimeout(timeout);
      }
    }

    const attemptWord = attemptsMade === 1 ? 'attempt' : 'attempts';
    const errorMessage = lastError
      ? `${this.providerDisplayName} failed after ${attemptsMade} ${attemptWord}: ${
          lastError.message || String(lastError)
        }`
      : `${this.providerDisplayName} failed after ${attemptsMade} ${attemptWord} with unknown error`;

    this.logger.error(errorMessage);
    if (this.showUserErrors) {
      realTimeNotifications.errorLlmClientFailed(this.providerDisplayName, errorMessage);
    }
    throw new Error(errorMessage);
  }

  protected async postJson(options: HttpJsonOptions): Promise<unknown> {
    const response = await fetch(options.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
      body: JSON.stringify(options.body),
      signal: options.signal,
    });

    const raw = await response.text();
    const parsed = this.tryParseJson(raw);

    if (!response.ok) {
      const details = this.extractErrorDetails(parsed) || raw || response.statusText;
      throw new Error(`HTTP ${response.status}: ${details}`);
    }

    return parsed;
  }

  protected extractTextFromOpenAiLikeResponse(payload: unknown): string {
    const data = payload as {
      choices?: Array<{
        message?: {
          content?: unknown;
        };
      }>;
      error?: {
        message?: string;
      };
    };

    if (data?.error?.message) {
      throw new Error(data.error.message);
    }

    const content = data?.choices?.[0]?.message?.content;
    return this.flattenContent(content);
  }

  protected flattenContent(content: unknown): string {
    if (typeof content === 'string') {
      return content;
    }

    if (Array.isArray(content)) {
      return content
        .map((part) => {
          if (typeof part === 'string') {
            return part;
          }

          if (part && typeof part === 'object') {
            const maybeText = (part as { text?: unknown }).text;
            if (typeof maybeText === 'string') {
              return maybeText;
            }
          }
          return '';
        })
        .join('');
    }

    return '';
  }

  private tryParseJson(raw: string): unknown {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }

  private extractErrorDetails(parsed: unknown): string | undefined {
    if (typeof parsed === 'string') {
      return parsed;
    }

    if (!parsed || typeof parsed !== 'object') {
      return undefined;
    }

    const asObject = parsed as {
      error?: unknown;
      message?: unknown;
    };

    if (typeof asObject.message === 'string') {
      return asObject.message;
    }

    if (asObject.error && typeof asObject.error === 'object') {
      const errorMessage = (asObject.error as { message?: unknown }).message;
      if (typeof errorMessage === 'string') {
        return errorMessage;
      }
    }

    return JSON.stringify(parsed);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
