import { createLlmClient } from '../AdapterLayer/llm/llmClientFactory';
import { LlmService } from '../BusinessLogicLayer/llm/llmService';
import { buildLlmPrompt } from '../BusinessLogicLayer/llm/promptBuilder';
import { buildLlmPromptWithInputs } from '../BusinessLogicLayer/llm/promptBuilderWithInputs';
import { CodePatcher } from '../BusinessLogicLayer/patcher/codePatcher';
import { CodeContext } from '../types/codeContext';
import {
  LlmProviderConfiguration,
  createDefaultProviderConfiguration,
  getLlmProviderDisplayName,
} from '../types/ConfigurationManager/LlmConfiguration';
import { LlmClient } from '../types/llmClient';
import { LlmPatchResponse } from '../types/LlmPatchResponseInterface';
import { RuntimeErrorEvent } from '../types/runtimeEvents';
import { JsonUtils } from '../utils/JsonUtils';
import { Logger, ModuleLogger } from '../utils/Logger';

import { DeadlineManager } from './DeadlineManager';

export class SelfHealingCoordinator {
  private client: LlmClient | undefined;
  private service: LlmService | undefined;
  private readonly providerConfig: LlmProviderConfiguration;

  private get logger(): ModuleLogger {
    return Logger.getInstance('Coordinator');
  }

  constructor(configOrApiKey: LlmProviderConfiguration | string) {
    if (typeof configOrApiKey === 'string') {
      this.providerConfig = {
        ...createDefaultProviderConfiguration('gemini'),
        apiKey: configOrApiKey,
      };
    } else {
      this.providerConfig = configOrApiKey;
    }
  }

  public getService(): LlmService | undefined {
    return this.service;
  }

  async handleRuntimeError(
    event: RuntimeErrorEvent,
    context: CodeContext,
    captureEnabled: boolean,
  ): Promise<string> {
    this.logger.info('Handling runtime error');
    const deadlineManager = DeadlineManager.getInstance();
    const providerName = getLlmProviderDisplayName(this.providerConfig.provider);
    this.logger.debug(
      `Timeout: ${(deadlineManager.getRemainingTime() / 1000).toFixed(1)}s, provider: ${providerName}, model: ${this.providerConfig.model}, API key length: ${this.providerConfig.apiKey.length}`,
    );
    try {
      this.client = createLlmClient(this.providerConfig);
      this.service = new LlmService(this.client);
      const codePatcher: CodePatcher = new CodePatcher(event);

      const hasInputs = event.runtimeInputs && Object.keys(event.runtimeInputs).length > 0;
      const useInputsPrompt = captureEnabled && hasInputs;

      const { system, user } = useInputsPrompt
        ? buildLlmPromptWithInputs(event, context, this.providerConfig.provider)
        : buildLlmPrompt(event, context, this.providerConfig.provider);

      // Log the full prompt at DEBUG level (very verbose)
      this.logger.debug(
        `Prompt mode: ${hasRuntimeInputs(event.runtimeInputs) ? 'with-inputs' : 'legacy'}`,
      );
      this.logger.debug('---- LLM PROMPT START ----');
      this.logger.debug(system);
      this.logger.debug('');
      this.logger.debug(user);
      this.logger.debug('---- LLM PROMPT END ----');

      this.logger.info('Calling LLM');
      const result = await this.service.requestPatch(system, user);
      this.logger.info('LLM response received');

      const cleaned = JsonUtils.stripMarkdownFence(result);
      const parsed = JsonUtils.tryParseJson<LlmPatchResponse>(cleaned);

      if (!parsed || typeof parsed.patchedCode !== 'string') {
        this.logger.error('Could not parse LLM JSON response or missing patchedCode');
        await codePatcher.retryHealing('LLM did not return a valid patchedCode field in JSON.');
        return result;
      }

      this.logger.logCodeSnippet(parsed.patchedCode, {
        title: 'Proposed patched function:',
      });

      await codePatcher.handleLlmResponseValidation(parsed.patchedCode);

      return result;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`ERROR during LLM call: ${message}`);
      return `LLM ERROR: ${message}`;
    }
  }
}

////////////////////////////////////////////////
//              Helper functions              //
////////////////////////////////////////////////

function hasRuntimeInputs(
  inputs: Record<string, string> | undefined,
): inputs is Record<string, string> {
  return !!inputs && Object.keys(inputs).length > 0;
}
