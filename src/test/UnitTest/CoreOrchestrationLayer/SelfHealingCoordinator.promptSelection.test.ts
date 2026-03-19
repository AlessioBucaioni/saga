import * as assert from 'assert';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { LlmService } from '../../../BusinessLogicLayer/llm/llmService';
import * as promptBuilder from '../../../BusinessLogicLayer/llm/promptBuilder';
import * as promptBuilderWithInputs from '../../../BusinessLogicLayer/llm/promptBuilderWithInputs';
import { CodePatcher } from '../../../BusinessLogicLayer/patcher/codePatcher';
import { SelfHealingCoordinator } from '../../../CoreOrchestrationLayer/SelfHealingCoordinator';
import { Logger } from '../../../utils/Logger';

suite('SelfHealingCoordinator Prompt Selection', () => {
  let sandbox: sinon.SinonSandbox;
  let outputChannel: vscode.OutputChannel;

  setup(() => {
    sandbox = sinon.createSandbox();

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

    // Prevent real LLM calls
    sandbox
      .stub(LlmService.prototype, 'requestPatch')
      .resolves(JSON.stringify({ patchedCode: 'print("ok")' }));

    // Prevent patcher from doing file operations
    sandbox.stub(CodePatcher.prototype, 'handleLlmResponseValidation').resolves();
    sandbox.stub(CodePatcher.prototype, 'retryHealing').resolves();
  });

  teardown(() => {
    sandbox.restore();
    Logger.reset();
  });

  test('Uses inputs prompt when captureEnabled=true and inputs exist', async () => {
    const buildOld = sandbox.stub(promptBuilder, 'buildLlmPrompt').returns({
      system: 'OLD_SYSTEM',
      user: 'OLD_USER',
    });

    const buildNew = sandbox.stub(promptBuilderWithInputs, 'buildLlmPromptWithInputs').returns({
      system: 'NEW_SYSTEM',
      user: 'NEW_USER',
    });

    const coordinator = new SelfHealingCoordinator('fake-api-key');

    const event: any = {
      runtimeInputs: { a: '1' },
    };

    const ctx: any = {
      fileName: 'x.py',
      filePath: '/tmp/x.py',
      errorLine: 1,
      code: 'print("boom")',
    };

    await coordinator.handleRuntimeError(event, ctx, true);

    assert.strictEqual(buildNew.calledOnce, true);
    assert.strictEqual(buildOld.called, false);
  });

  test('Falls back to old prompt when captureEnabled=false even if inputs exist', async () => {
    const buildOld = sandbox.stub(promptBuilder, 'buildLlmPrompt').returns({
      system: 'OLD_SYSTEM',
      user: 'OLD_USER',
    });

    const buildNew = sandbox.stub(promptBuilderWithInputs, 'buildLlmPromptWithInputs').returns({
      system: 'NEW_SYSTEM',
      user: 'NEW_USER',
    });

    const coordinator = new SelfHealingCoordinator('fake-api-key');

    const event: any = {
      runtimeInputs: { a: '1' },
    };

    const ctx: any = {
      fileName: 'x.py',
      filePath: '/tmp/x.py',
      errorLine: 1,
      code: 'print("boom")',
    };

    await coordinator.handleRuntimeError(event, ctx, false);

    assert.strictEqual(buildOld.calledOnce, true);
    assert.strictEqual(buildNew.called, false);
  });

  test('Falls back to old prompt when inputs are missing (even if captureEnabled=true)', async () => {
    const buildOld = sandbox.stub(promptBuilder, 'buildLlmPrompt').returns({
      system: 'OLD_SYSTEM',
      user: 'OLD_USER',
    });

    const buildNew = sandbox.stub(promptBuilderWithInputs, 'buildLlmPromptWithInputs').returns({
      system: 'NEW_SYSTEM',
      user: 'NEW_USER',
    });

    const coordinator = new SelfHealingCoordinator('fake-api-key');

    const event: any = {
      runtimeInputs: undefined,
    };

    const ctx: any = {
      fileName: 'x.py',
      filePath: '/tmp/x.py',
      errorLine: 1,
      code: 'print("boom")',
    };

    await coordinator.handleRuntimeError(event, ctx, true);

    assert.strictEqual(buildOld.calledOnce, true);
    assert.strictEqual(buildNew.called, false);
  });
});
