import * as assert from 'assert';

import * as sinon from 'sinon';

import { GeminiClient } from '../../../../AdapterLayer/gemini/geminiClient';
import { LlmService } from '../../../../BusinessLogicLayer/llm/llmService';
import { DeadlineManager } from '../../../../CoreOrchestrationLayer/DeadlineManager';

suite('LlmService Tests', () => {
  let sandbox: sinon.SinonSandbox;
  let mockClient: sinon.SinonStubbedInstance<GeminiClient>;
  let mockDeadlineManager: sinon.SinonStubbedInstance<DeadlineManager>;
  let llmService: LlmService;
  let getInstanceStub: sinon.SinonStub;

  setup(() => {
    sandbox = sinon.createSandbox();

    // Create mock GeminiClient
    mockClient = {
      call: sandbox.stub(),
    } as any;

    // Create mock DeadlineManager
    mockDeadlineManager = {
      getRemainingTime: sandbox.stub(),
      isDeadlineExceeded: sandbox.stub(),
    } as any;

    // Stub the singleton getInstance
    getInstanceStub = sandbox
      .stub(DeadlineManager, 'getInstance')
      .returns(mockDeadlineManager as any);

    // Create service with mock client
    llmService = new LlmService(mockClient as any);
  });

  teardown(() => {
    sandbox.restore();
  });

  test('should successfully make LLM call with system and user prompts', async () => {
    const systemPrompt = 'You are a helpful assistant.';
    const userPrompt = 'Fix this code.';
    const expectedResponse = 'Here is the fixed code...';

    mockDeadlineManager.isDeadlineExceeded.returns(false);
    mockDeadlineManager.getRemainingTime.returns(30000);
    mockClient.call.resolves(expectedResponse);

    const result = await llmService.requestPatch(systemPrompt, userPrompt);

    assert.strictEqual(result, expectedResponse);
    assert.ok(mockClient.call.calledOnce);
  });

  test('should combine system and user prompts with double newline', async () => {
    const systemPrompt = 'System instruction';
    const userPrompt = 'User request';
    const expectedResponse = 'Response';

    mockDeadlineManager.isDeadlineExceeded.returns(false);
    mockDeadlineManager.getRemainingTime.returns(30000);
    mockClient.call.resolves(expectedResponse);

    await llmService.requestPatch(systemPrompt, userPrompt);

    const calledPrompt = mockClient.call.firstCall.args[0];
    assert.strictEqual(calledPrompt, 'System instruction\n\nUser request');
  });

  test('should pass remaining time to client', async () => {
    const systemPrompt = 'System';
    const userPrompt = 'User';
    const remainingTime = 15000;

    mockDeadlineManager.isDeadlineExceeded.returns(false);
    mockDeadlineManager.getRemainingTime.returns(remainingTime);
    mockClient.call.resolves('Response');

    await llmService.requestPatch(systemPrompt, userPrompt);

    const calledTimeout = mockClient.call.firstCall.args[1];
    assert.strictEqual(calledTimeout, remainingTime);
  });

  test('should check deadline before making LLM call', async () => {
    const systemPrompt = 'System';
    const userPrompt = 'User';

    mockDeadlineManager.isDeadlineExceeded.returns(true);
    mockDeadlineManager.getRemainingTime.returns(0);

    await assert.rejects(
      async () => await llmService.requestPatch(systemPrompt, userPrompt),
      /Deadline exceeded before making LLM call/,
    );

    // Client should not be called if deadline is exceeded
    assert.ok(mockClient.call.notCalled);
  });

  test('should check deadline after making LLM call', async () => {
    const systemPrompt = 'System';
    const userPrompt = 'User';

    // First call: deadline not exceeded (before call)
    // Second call: deadline exceeded (after call)
    mockDeadlineManager.isDeadlineExceeded
      .onFirstCall()
      .returns(false)
      .onSecondCall()
      .returns(true);
    mockDeadlineManager.getRemainingTime.returns(30000);
    mockClient.call.resolves('Response');

    await assert.rejects(
      async () => await llmService.requestPatch(systemPrompt, userPrompt),
      /Deadline exceeded after making LLM call/,
    );

    // Client should have been called
    assert.ok(mockClient.call.calledOnce);
  });

  test('should wrap client errors with LLM Service prefix', async () => {
    const systemPrompt = 'System';
    const userPrompt = 'User';
    const clientError = new Error('Network timeout');

    mockDeadlineManager.isDeadlineExceeded.returns(false);
    mockDeadlineManager.getRemainingTime.returns(30000);
    mockClient.call.rejects(clientError);

    await assert.rejects(
      async () => await llmService.requestPatch(systemPrompt, userPrompt),
      /LLM Service failed: Network timeout/,
    );
  });

  test('should handle non-Error exceptions from client', async () => {
    const systemPrompt = 'System';
    const userPrompt = 'User';
    const errorString = 'Something went wrong';

    mockDeadlineManager.isDeadlineExceeded.returns(false);
    mockDeadlineManager.getRemainingTime.returns(30000);
    mockClient.call.rejects(errorString);

    try {
      await llmService.requestPatch(systemPrompt, userPrompt);
      assert.fail('Should have thrown an error');
    } catch (error: any) {
      // The error message will contain "LLM Service failed:"
      // but might not have the full string due to template literal issue
      assert.ok(error instanceof Error);
      assert.ok(error.message.includes('LLM Service failed'));
    }
  });

  test('should get DeadlineManager instance on each call', async () => {
    const systemPrompt = 'System';
    const userPrompt = 'User';

    mockDeadlineManager.isDeadlineExceeded.returns(false);
    mockDeadlineManager.getRemainingTime.returns(30000);
    mockClient.call.resolves('Response');

    await llmService.requestPatch(systemPrompt, userPrompt);

    assert.ok(getInstanceStub.calledOnce);
  });

  test('should handle empty system prompt', async () => {
    const systemPrompt = '';
    const userPrompt = 'User request';
    const expectedResponse = 'Response';

    mockDeadlineManager.isDeadlineExceeded.returns(false);
    mockDeadlineManager.getRemainingTime.returns(30000);
    mockClient.call.resolves(expectedResponse);

    const result = await llmService.requestPatch(systemPrompt, userPrompt);

    assert.strictEqual(result, expectedResponse);
    const calledPrompt = mockClient.call.firstCall.args[0];
    assert.strictEqual(calledPrompt, '\n\nUser request');
  });

  test('should handle empty user prompt', async () => {
    const systemPrompt = 'System instruction';
    const userPrompt = '';
    const expectedResponse = 'Response';

    mockDeadlineManager.isDeadlineExceeded.returns(false);
    mockDeadlineManager.getRemainingTime.returns(30000);
    mockClient.call.resolves(expectedResponse);

    const result = await llmService.requestPatch(systemPrompt, userPrompt);

    assert.strictEqual(result, expectedResponse);
    const calledPrompt = mockClient.call.firstCall.args[0];
    assert.strictEqual(calledPrompt, 'System instruction\n\n');
  });

  test('should handle both prompts being empty', async () => {
    const systemPrompt = '';
    const userPrompt = '';
    const expectedResponse = 'Response';

    mockDeadlineManager.isDeadlineExceeded.returns(false);
    mockDeadlineManager.getRemainingTime.returns(30000);
    mockClient.call.resolves(expectedResponse);

    const result = await llmService.requestPatch(systemPrompt, userPrompt);

    assert.strictEqual(result, expectedResponse);
    const calledPrompt = mockClient.call.firstCall.args[0];
    assert.strictEqual(calledPrompt, '\n\n');
  });

  test('should handle very long prompts', async () => {
    const systemPrompt = 'System: ' + 'x'.repeat(10000);
    const userPrompt = 'User: ' + 'y'.repeat(10000);
    const expectedResponse = 'Response';

    mockDeadlineManager.isDeadlineExceeded.returns(false);
    mockDeadlineManager.getRemainingTime.returns(30000);
    mockClient.call.resolves(expectedResponse);

    const result = await llmService.requestPatch(systemPrompt, userPrompt);

    assert.strictEqual(result, expectedResponse);
    const calledPrompt = mockClient.call.firstCall.args[0];
    assert.ok(calledPrompt.includes('System: '));
    assert.ok(calledPrompt.includes('User: '));
  });

  test('should handle prompts with special characters', async () => {
    const systemPrompt = 'System: \n\t"quotes" and \'apostrophes\'';
    const userPrompt = 'User: 世界 🌍 <html>';
    const expectedResponse = 'Response';

    mockDeadlineManager.isDeadlineExceeded.returns(false);
    mockDeadlineManager.getRemainingTime.returns(30000);
    mockClient.call.resolves(expectedResponse);

    const result = await llmService.requestPatch(systemPrompt, userPrompt);

    assert.strictEqual(result, expectedResponse);
  });

  test('should handle empty response from client', async () => {
    const systemPrompt = 'System';
    const userPrompt = 'User';

    mockDeadlineManager.isDeadlineExceeded.returns(false);
    mockDeadlineManager.getRemainingTime.returns(30000);
    mockClient.call.resolves('');

    const result = await llmService.requestPatch(systemPrompt, userPrompt);

    assert.strictEqual(result, '');
  });

  test('should handle very small remaining time', async () => {
    const systemPrompt = 'System';
    const userPrompt = 'User';
    const expectedResponse = 'Response';
    const smallTimeout = 100; // 100ms

    mockDeadlineManager.isDeadlineExceeded.returns(false);
    mockDeadlineManager.getRemainingTime.returns(smallTimeout);
    mockClient.call.resolves(expectedResponse);

    const result = await llmService.requestPatch(systemPrompt, userPrompt);

    assert.strictEqual(result, expectedResponse);
    const calledTimeout = mockClient.call.firstCall.args[1];
    assert.strictEqual(calledTimeout, smallTimeout);
  });

  test('should check deadline exactly twice on success', async () => {
    const systemPrompt = 'System';
    const userPrompt = 'User';

    mockDeadlineManager.isDeadlineExceeded.returns(false);
    mockDeadlineManager.getRemainingTime.returns(30000);
    mockClient.call.resolves('Response');

    await llmService.requestPatch(systemPrompt, userPrompt);

    // Should check: 1) before call, 2) after call
    assert.strictEqual(mockDeadlineManager.isDeadlineExceeded.callCount, 2);
  });

  test('should check deadline only once if exceeded before call', async () => {
    const systemPrompt = 'System';
    const userPrompt = 'User';

    mockDeadlineManager.isDeadlineExceeded.returns(true);
    mockDeadlineManager.getRemainingTime.returns(0);

    try {
      await llmService.requestPatch(systemPrompt, userPrompt);
      assert.fail('Should have thrown');
    } catch {
      // Expected
    }

    // Should only check once (before call)
    assert.strictEqual(mockDeadlineManager.isDeadlineExceeded.callCount, 1);
  });

  test('should get remaining time exactly once', async () => {
    const systemPrompt = 'System';
    const userPrompt = 'User';

    mockDeadlineManager.isDeadlineExceeded.returns(false);
    mockDeadlineManager.getRemainingTime.returns(30000);
    mockClient.call.resolves('Response');

    await llmService.requestPatch(systemPrompt, userPrompt);

    assert.strictEqual(mockDeadlineManager.getRemainingTime.callCount, 1);
  });

  test('should handle multiline prompts correctly', async () => {
    const systemPrompt = 'Line 1\nLine 2\nLine 3';
    const userPrompt = 'Request\nWith\nNewlines';
    const expectedResponse = 'Response';

    mockDeadlineManager.isDeadlineExceeded.returns(false);
    mockDeadlineManager.getRemainingTime.returns(30000);
    mockClient.call.resolves(expectedResponse);

    const result = await llmService.requestPatch(systemPrompt, userPrompt);

    assert.strictEqual(result, expectedResponse);
    const calledPrompt = mockClient.call.firstCall.args[0];
    assert.strictEqual(calledPrompt, 'Line 1\nLine 2\nLine 3\n\nRequest\nWith\nNewlines');
  });

  test('should preserve client response exactly as returned', async () => {
    const systemPrompt = 'System';
    const userPrompt = 'User';
    const complexResponse = '  Leading spaces\nNew line\n\tTab\n  Trailing  ';

    mockDeadlineManager.isDeadlineExceeded.returns(false);
    mockDeadlineManager.getRemainingTime.returns(30000);
    mockClient.call.resolves(complexResponse);

    const result = await llmService.requestPatch(systemPrompt, userPrompt);

    // Should preserve whitespace exactly
    assert.strictEqual(result, complexResponse);
  });
});
