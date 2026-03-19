import { DeadlineManager } from '../../CoreOrchestrationLayer/DeadlineManager';
import { LlmClient } from '../../types/llmClient';

export class LlmService {
  constructor(private client: LlmClient) {}

  async requestPatch(system: string, user: string): Promise<string> {
    const deadlineManager = DeadlineManager.getInstance();
    const timeoutMs = deadlineManager.getRemainingTime();

    if (deadlineManager.isDeadlineExceeded()) {
      throw new Error('Deadline exceeded before making LLM call.');
    }
    try {
      const prompt = `${system}\n\n${user}`;
      const raw = await this.client.call(prompt, timeoutMs);
      if (deadlineManager.isDeadlineExceeded()) {
        throw new Error('Deadline exceeded after making LLM call.');
      }
      return raw;
    } catch (error: unknown) {
      // Provider client already handled retries and user notification
      // Re-throw the error so the caller can handle it appropriately
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`LLM Service failed: ${message}`);
    }
  }
}
