import * as path from 'path';

import * as vscode from 'vscode';

import { createLlmClient } from '../../AdapterLayer/llm/llmClientFactory';
import { ConfigurationManager } from '../../CoreOrchestrationLayer';
import { realTimeNotifications } from '../../PresentationLayer/realTimeNotifications';
import {
  LlmConfiguration,
  LlmProviderConfiguration,
  getLlmProviderDisplayName,
  resolveActiveProviderConfiguration,
} from '../../types/ConfigurationManager/LlmConfiguration';
import { FileSnapshot } from '../../types/IRollbackManager';
import { LlmPatchResponse } from '../../types/LlmPatchResponseInterface';
import { RuntimeErrorEvent } from '../../types/runtimeEvents';
import { JsonUtils } from '../../utils/JsonUtils';
import { getLanguageDisplayName, isPythonLanguage } from '../../utils/languageUtils';
import { Logger, ModuleLogger } from '../../utils/Logger';
import { LlmService } from '../llm/llmService';
import { CodePatcher } from '../patcher/codePatcher';
import { RollbackManager } from '../rollbackManager/rollbackManager';

export class NewFixManager {
  private static instance: NewFixManager;
  private fixes: Record<string, FileSnapshot[]> = {};
  private service: LlmService | undefined;

  constructor(private readonly context: vscode.ExtensionContext) {
    this.loadSnapshots();
  }

  private get logger(): ModuleLogger {
    return Logger.getInstance('NewFix Manager');
  }

  private get rollbackManager(): RollbackManager {
    return RollbackManager.getInstance(this.context);
  }

  private async getActiveLlmConfiguration(
    context: vscode.ExtensionContext,
  ): Promise<LlmProviderConfiguration | undefined> {
    const configManager = new ConfigurationManager(context);
    const configResult = await configManager.getConfiguration();
    const activeLlmConfig = configResult.data
      ? this.resolveActiveConfiguration(configManager, configResult.data)
      : undefined;

    this.logger.debug(
      `Config success: ${configResult.success}, provider: ${
        activeLlmConfig ? getLlmProviderDisplayName(activeLlmConfig.provider) : 'unknown'
      }, apiKey length: ${activeLlmConfig?.apiKey.length ?? 0}`,
    );

    if (!configResult.success || !configResult.data) {
      this.logger.error(`Failed to load configuration: ${configResult.error ?? 'Unknown error'}.`);
      return undefined;
    }

    if (!activeLlmConfig || !activeLlmConfig.apiKey || activeLlmConfig.apiKey.trim().length === 0) {
      const providerName = activeLlmConfig
        ? getLlmProviderDisplayName(activeLlmConfig.provider)
        : 'selected provider';
      this.logger.warn(`No ${providerName} API key configured.`);
      realTimeNotifications.warningKeyNotConfigured(providerName);
      return undefined;
    }

    return activeLlmConfig;
  }

  // Backward-compatible helper used by existing tests.
  public async getApiKey(context: vscode.ExtensionContext): Promise<string> {
    const cfg = await this.getActiveLlmConfiguration(context);
    return cfg?.apiKey ?? '';
  }

  private resolveActiveConfiguration(
    configManager: ConfigurationManager,
    config: {
      llm?: Partial<LlmConfiguration>;
      apiKey?: string;
      maxIterations?: number;
      maxTimeout?: number;
    },
  ): LlmProviderConfiguration {
    const maybeConfigManager = configManager as unknown as {
      getActiveLlmConfiguration?: (cfg: {
        llm?: Partial<LlmConfiguration>;
        apiKey?: string;
        maxIterations?: number;
        maxTimeout?: number;
      }) => LlmProviderConfiguration;
    };

    if (typeof maybeConfigManager.getActiveLlmConfiguration === 'function') {
      return maybeConfigManager.getActiveLlmConfiguration(config);
    }

    return resolveActiveProviderConfiguration(config);
  }

  public async saveNewFix(filePath: string): Promise<void> {
    try {
      const uri = vscode.Uri.file(filePath);
      const doc = await vscode.workspace.openTextDocument(uri);
      const content = doc.getText();

      const snapshot: FileSnapshot = {
        filePath,
        originalContent: content,
        timestamp: new Date().toISOString(),
      };

      if (!Array.isArray(this.fixes[filePath])) {
        this.fixes[filePath] = [];
      }
      this.fixes[filePath].push(snapshot);
      await this.persistSnapshots();
    } catch (err) {
      this.logger.error(`Failed to load file: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
  }

  public async clearFixesForFile(filePath: string): Promise<boolean> {
    try {
      this.fixes[filePath] = [];
      await this.persistSnapshots();
      return true;
    } catch (err) {
      this.logger.error(
        `Failed to clear fixes for file: ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
  }

  public async clearAllFixes(): Promise<boolean> {
    try {
      this.fixes = {};
      await this.persistSnapshots();
      return true;
    } catch (err) {
      this.logger.error(
        `Failed to clear all fixes: ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
  }

  public async requestNewFix(filePath: string): Promise<boolean> {
    try {
      //save the current fix as a new snapshot
      await this.saveNewFix(filePath);

      const originalSnapshot = this.rollbackManager.getSnapshot(filePath);
      if (!originalSnapshot) {
        this.logger.warn(`No original snapshot found for ${filePath}. Cannot request new fix.`);
        return false;
      }

      try {
        const activeLlmConfig = await this.getActiveLlmConfiguration(this.context);
        if (!activeLlmConfig) {
          return false;
        }

        const client = createLlmClient(activeLlmConfig);
        this.service = new LlmService(client);
        // create a minimal RuntimeErrorEvent with only the required fields
        const event: RuntimeErrorEvent = {
          timestamp: new Date().toISOString(),
          fileName: path.basename(filePath),
          filePath,
          exitCode: null,
          stdout: '',
          stderr: '',
        };
        const codePatcher: CodePatcher = new CodePatcher(event);

        const { system, user } = this.buildPrompt(originalSnapshot, this.fixes);

        // Log the full prompt at DEBUG level (very verbose)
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
          return false;
        }

        this.logger.logCodeSnippet(parsed.patchedCode, {
          title: 'Proposed new function:',
        });

        await codePatcher.handleLlmResponseValidation(parsed.patchedCode);

        return true;
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        this.logger.error(`ERROR during LLM call: ${message}`);
        return false;
      }
    } catch (err) {
      this.logger.error(
        `Failed to request new fix: ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
  }

  private buildPrompt(
    originalSnapshot: FileSnapshot,
    fixes: Record<string, FileSnapshot[]>,
  ): { system: string; user: string } {
    const isPython = isPythonLanguage(undefined, originalSnapshot.filePath);
    const languageName = isPython
      ? 'Python'
      : getLanguageDisplayName(undefined, originalSnapshot.filePath);

    const functionSpecificRules = isPython
      ? [
          '- You MUST NEVER rename the function.',
          '- The function name in "patchedCode" MUST remain identical to the original.',
          '- You MUST NOT change the function parameters (signature) of the function.',
        ].join('\n        ')
      : '- Preserve existing public names and signatures unless required by the fix.';

    const system = `
        You are an automated debugging assistant inside a real-time self-healing system.
        Your task is to propose a new *minimal, safe fix* different from the ones you have already proposed.
        You receive:
        - The original source code of the ${languageName} file before any fixes
        - All the new fixes you have proposed so far for this file

        Your output must be ONLY valid JSON matching the schema:

        {
            "patchKind": "full_function",
            "patchedCode": "<the ENTIRE new ${languageName} file, ready to be replaced>",
            "rationale": "<short explanation of the changes you made and why they are different from previous fixes>"
        }

        Rules:
        - Do NOT include backticks in the JSON.
        - Do NOT change indentation style.
        - You MUST return the entire file in "patchedCode", not just a single function.
        - You MUST preserve all existing imports, helper functions, and other definitions unless they are directly part of the bug fix.
        - Only make the minimal changes required.
        ${functionSpecificRules}
        - Do NOT introduce new libraries unless absolutely required.
        - Preserve comments, naming, and whitespace where possible.
        - Never crash or return malformed JSON.
        - Do NOT add unrelated refactoring or stylistic changes.
        `.trim();

    const requestJson = {
      originalFilePath: originalSnapshot.filePath,
      originalCode: originalSnapshot.originalContent,
      previousFixes: fixes[originalSnapshot.filePath].map((change) => change.originalContent),
    };

    const user = `
        Below is the original file before the fixes and all the changes you have proposed so far.

        ${JSON.stringify(requestJson, null, 2)}

        Your task: return ONLY a JSON object containing a new version of this *entire file* in "patchedCode".
        Do NOT omit any imports or helper functions that appear in "code".
        `.trim();

    return {
      system,
      user,
    };
  }

  private async persistSnapshots(): Promise<void> {
    const serialized = JSON.stringify(Object.entries(this.fixes));
    await this.context.globalState.update('fixSnapshots', serialized);
  }

  private loadSnapshots(): void {
    const serialized = this.context.globalState.get<string>('fixSnapshots');
    if (serialized) {
      try {
        const entries = JSON.parse(serialized) as [string, FileSnapshot[]][];
        this.fixes = Object.fromEntries(entries);
      } catch (err) {
        this.logger.error(
          `Failed to load snapshots: ${err instanceof Error ? err.message : String(err)}`,
        );
        this.fixes = {};
      }
    }
  }

  public static getInstance(context?: vscode.ExtensionContext): NewFixManager {
    if (!NewFixManager.instance) {
      if (!context) {
        throw new Error('NewFix Manager requires context for initialization');
      }
      NewFixManager.instance = new NewFixManager(context);
    }
    return NewFixManager.instance;
  }

  public static setInstance(instance: NewFixManager): void {
    NewFixManager.instance = instance;
  }
}
