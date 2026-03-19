import { ChatGoogleGenerativeAI } from '@langchain/google-genai';

import { DeadlineManager } from '../../CoreOrchestrationLayer/DeadlineManager';
import { realTimeNotifications } from '../../PresentationLayer/realTimeNotifications';
import { LlmClient } from '../../types/llmClient';
import { Logger, ModuleLogger } from '../../utils/Logger';

type GeminiContentPart = string | { text?: string | null } | null;

interface GeminiResponse {
  content?: GeminiContentPart | GeminiContentPart[] | null;
}

interface InvokeCapable {
  invoke: (input: string, options: { signal: AbortSignal }) => Promise<unknown>;
}

export class GeminiClient implements LlmClient {
  private model: ChatGoogleGenerativeAI;
  private get logger(): ModuleLogger {
    return Logger.getInstance('GeminiClient');
  }

  constructor(
    apiKey: string,
    private showUserErrors: boolean = true,
    modelName: string = 'gemini-2.5-flash',
  ) {
    this.model = new ChatGoogleGenerativeAI({
      apiKey,
      model: modelName,
    });
  }

  async call(prompt: string, timeoutMs: number): Promise<string> {
    let lastError: Error | undefined;
    const deadlineManager = DeadlineManager.getInstance();

    // Early exit if deadline already exceeded
    if (deadlineManager.isDeadlineExceeded()) {
      const errorMessage = 'Deadline exceeded before starting LLM call';
      this.logger.warn(errorMessage);
      throw new Error(errorMessage);
    }

    const retries = 3; //fixed number of retries. Using config leads to n^n complexity
    let attemptsMade = 0;

    for (let attempt = 1; attempt <= retries; attempt++) {
      // Check deadline before each attempt (except first, already checked)
      if (attempt > 1 && deadlineManager.isDeadlineExceeded()) {
        this.logger.warn('Deadline exceeded - stopping retries');
        break;
      }

      attemptsMade = attempt; // Track actual attempts made
      this.logger.info(`Attempt ${attempt}/${retries} (timeout: ${timeoutMs / 1000}s)`);

      const controller = new AbortController();
      const timeout = setTimeout(() => {
        this.logger.warn('Timeout triggered — aborting request');
        controller.abort();
      }, timeoutMs);

      try {
        this.logger.debug('Sending prompt to Gemini');

        const model = this.model as unknown as InvokeCapable;
        const response = await model.invoke(prompt, {
          signal: controller.signal,
        });

        const { content } = response as GeminiResponse;
        const result = this.parseGeminiContent(content);

        if (!result || result.trim().length === 0) {
          throw new Error('Malformed response: Response is empty');
        }

        if (result.startsWith('ERROR:')) {
          throw new Error(`LLM returned error: ${result}`);
        }

        this.logger.info('Response received and validated successfully');
        return result;
      } catch (error: unknown) {
        const asError = error instanceof Error ? error : new Error(String(error));
        lastError = asError;

        const isAbortError = asError.name === 'AbortError';
        const errorMessage = isAbortError ? 'Request timeout' : asError.message;

        this.logger.warn(`Attempt ${attempt} failed: ${errorMessage}`);

        // Don't sleep if deadline exceeded or no retries left
        if (attempt < retries && !deadlineManager.isDeadlineExceeded()) {
          const delayMs = attempt * 1000; // wait 1s for the 1st attempt, 2s for the second
          this.logger.info(`Waiting ${delayMs / 1000}s before retry...`);
          await this.sleep(delayMs);
        }
      } finally {
        clearTimeout(timeout);
      }
    }

    // All retries failed - notify user and throw error
    const attemptWord = attemptsMade === 1 ? 'attempt' : 'attempts';
    const errorMessage = lastError
      ? `LLM failed after ${attemptsMade} ${attemptWord}: ${lastError.message || String(lastError)}`
      : `LLM failed after ${attemptsMade} ${attemptWord} with unknown error`;

    this.logger.error(errorMessage);

    if (this.showUserErrors) {
      const notifications = realTimeNotifications as unknown as {
        errorLlmClientFailed?: (providerName: string, message: string) => void;
        errorGeminiClientFailed?: (message: string) => void;
      };

      if (typeof notifications.errorLlmClientFailed === 'function') {
        notifications.errorLlmClientFailed('Gemini', errorMessage);
      } else if (typeof notifications.errorGeminiClientFailed === 'function') {
        notifications.errorGeminiClientFailed(errorMessage);
      }
    }

    throw new Error(errorMessage);
  }

  private parseGeminiContent(
    content: GeminiContentPart | GeminiContentPart[] | null | undefined,
  ): string {
    if (typeof content === 'string') {
      return content;
    }

    if (Array.isArray(content)) {
      return content
        .map((c) => {
          if (c === null) {
            return '';
          }
          if (typeof c === 'string') {
            return c;
          }
          return c.text ?? '';
        })
        .join('');
    }

    return String(content ?? '');
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
