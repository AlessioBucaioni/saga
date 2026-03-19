import * as assert from 'assert';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { GeminiClient } from '../../../AdapterLayer/gemini/geminiClient';
import * as promptBuilder from '../../../BusinessLogicLayer/llm/promptBuilder';
import { CodePatcher } from '../../../BusinessLogicLayer/patcher/codePatcher';
import { DeadlineManager } from '../../../CoreOrchestrationLayer/DeadlineManager';
import { SelfHealingCoordinator } from '../../../CoreOrchestrationLayer/SelfHealingCoordinator';
import { CodeContext } from '../../../types/codeContext';
import { RuntimeErrorEvent } from '../../../types/runtimeEvents';
import { Logger } from '../../../utils/Logger';

suite('SelfHealingCoordinator Test Suite', () => {
  let sandbox: sinon.SinonSandbox;
  let outputChannel: vscode.OutputChannel;

  setup(() => {
    sandbox = sinon.createSandbox();

    // Reset singletons
    (DeadlineManager as any).instance = undefined;
    (Logger as any).instance = undefined;

    outputChannel = {
      appendLine: sandbox.stub(),
      append: sandbox.stub(),
      clear: sandbox.stub(),
      show: sandbox.stub(),
      hide: sandbox.stub(),
      dispose: sandbox.stub(),
      name: 'Test Channel',
      replace: sandbox.stub(),
    } as any;
    Logger.initialize(outputChannel);

    // Give plenty of time
    DeadlineManager.getInstance().start(30_000);
  });

  teardown(() => {
    sandbox.restore();
    (DeadlineManager as any).instance = undefined;
    (Logger as any).instance = undefined;
  });

  test('should return LLM response string on success', async () => {
    sandbox.stub(promptBuilder, 'buildLlmPrompt').returns({ system: 'sys', user: 'usr' });
    sandbox.stub(GeminiClient.prototype, 'call').resolves('{"patchedCode":"print(1)"}');
    sandbox.stub(CodePatcher.prototype, 'handleLlmResponseValidation').resolves();

    const coordinator = new SelfHealingCoordinator('api-key');

    const runtimeEvent: RuntimeErrorEvent = {
      filePath: 'C:/tmp/test.py',
      exitCode: 1,
      stderr: 'Traceback...',
      stdout: '',
      parsedTraceback: {
        exceptionType: 'ValueError',
        message: 'bad',
        frames: [],
      },
    } as any;

    const ctx: CodeContext = {
      filePath: runtimeEvent.filePath,
      errorLine: 1,
      errorLineContent: 'x=1',
      functionName: 'main',
      codeSnippet: 'print(0)',
    } as any;

    const result = await coordinator.handleRuntimeError(runtimeEvent, ctx, true);
    assert.strictEqual(result, '{"patchedCode":"print(1)"}');
  });

  test('should return LLM ERROR prefix when dependencies throw', async () => {
    sandbox.stub(promptBuilder, 'buildLlmPrompt').returns({ system: 'sys', user: 'usr' });
    sandbox.stub(GeminiClient.prototype, 'call').rejects(new Error('boom'));
    sandbox.stub(CodePatcher.prototype, 'handleLlmResponseValidation').resolves();

    const coordinator = new SelfHealingCoordinator('api-key');

    const runtimeEvent: RuntimeErrorEvent = {
      filePath: 'C:/tmp/test.py',
      exitCode: 1,
      stderr: 'Traceback...',
      stdout: '',
    } as any;

    const ctx: CodeContext = {
      filePath: runtimeEvent.filePath,
      codeSnippet: 'print(0)',
    } as any;

    const result = await coordinator.handleRuntimeError(runtimeEvent, ctx, true);
    assert.ok(result.startsWith('LLM ERROR:'));
    assert.ok(result.includes('boom'));
  });
});
