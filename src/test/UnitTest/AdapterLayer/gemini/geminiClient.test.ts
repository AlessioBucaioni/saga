import * as assert from 'assert';

import * as sinon from 'sinon';

import { GeminiClient } from '../../../../AdapterLayer/gemini/geminiClient';
import { DeadlineManager } from '../../../../CoreOrchestrationLayer/DeadlineManager';
import * as notifications from '../../../../PresentationLayer/realTimeNotifications';
import { Logger } from '../../../../utils/Logger';

suite('GeminiClient.call()', () => {
  let sandbox: sinon.SinonSandbox;
  let deadlineManagerStub: sinon.SinonStubbedInstance<DeadlineManager>;
  let notificationStub: sinon.SinonStub;

  setup(() => {
    sandbox = sinon.createSandbox();

    const fakeLogger = {
      info: sandbox.stub(),
      warn: sandbox.stub(),
      error: sandbox.stub(),
      debug: sandbox.stub(),
    };

    sandbox.stub(Logger, 'getInstance').returns(fakeLogger as any);

    // Create deadline manager stub
    deadlineManagerStub = {
      isDeadlineExceeded: sandbox.stub().returns(false),
      getRemainingTime: sandbox.stub().returns(10000),
      start: sandbox.stub(),
      stop: sandbox.stub(),
    } as any;

    sandbox.stub(DeadlineManager, 'getInstance').returns(deadlineManagerStub as any);

    // Stub notifications
    notificationStub = sandbox.stub();
    sandbox.stub(notifications, 'realTimeNotifications').value({
      errorGeminiClientFailed: notificationStub,
    });
  });

  teardown(() => {
    sandbox.restore();
  });

  test('returns flattened LLM string when invoke() returns valid content array', async () => {
    const fakeInvoke = sandbox.stub().resolves({
      content: ['Hello ', { text: 'World' }, null, { text: '!' }],
    });

    const client = new GeminiClient('dummy-key', true);
    (client as any).model = { invoke: fakeInvoke };

    const result = await client.call('test prompt', 2000);

    assert.strictEqual(result, 'Hello World!');
    assert.ok(fakeInvoke.calledOnce);
  });

  test('throws if LLM returns empty or whitespace-only string', async () => {
    const fakeInvoke = sandbox.stub().resolves({ content: '   ' });

    const client = new GeminiClient('dummy-key', true);
    (client as any).model = { invoke: fakeInvoke };

    await assert.rejects(client.call('test', 2000), /Malformed response/);
  });

  test('returns string when content is a single string', async () => {
    const fakeInvoke = sandbox.stub().resolves({ content: 'OK' });

    const client = new GeminiClient('dummy-key', true);
    (client as any).model = { invoke: fakeInvoke };

    const result = await client.call('test', 2000);
    assert.strictEqual(result, 'OK');
  });

  test('aborts request when timeout triggers', async () => {
    const slowInvoke = sandbox.stub().callsFake(
      () =>
        new Promise((_resolve, reject) => {
          setTimeout(() => reject(new Error('AbortError')), 50);
        }),
    );

    const client = new GeminiClient('dummy-key', true);
    (client as any).model = { invoke: slowInvoke };

    sandbox.stub(client as any, 'sleep').resolves();

    await assert.rejects(client.call('test', 5), /LLM failed after \d+ attempts?/);
  });

  test('retries on internal LLM errors then fails', async () => {
    const errorInvoke = sandbox.stub().rejects(new Error('LLM error'));

    const client = new GeminiClient('dummy-key', true);
    (client as any).model = { invoke: errorInvoke };
    sandbox.stub(client as any, 'sleep').resolves();

    await assert.rejects(client.call('test', 2000), /LLM failed after \d+ attempts?/);
    assert.strictEqual(errorInvoke.callCount, 3);
  });

  test('throws if response starts with "ERROR:"', async () => {
    const fakeInvoke = sandbox.stub().resolves({ content: 'ERROR: failure' });

    const client = new GeminiClient('dummy-key', true);
    (client as any).model = { invoke: fakeInvoke };

    await assert.rejects(client.call('prompt', 2000), /LLM returned error/);
  });

  test('throws immediately if deadline already exceeded before first attempt', async () => {
    deadlineManagerStub.isDeadlineExceeded.returns(true);

    const client = new GeminiClient('dummy-key', true);

    await assert.rejects(client.call('test', 2000), /Deadline exceeded before starting LLM call/);
  });

  test('stops retrying if deadline exceeded before second attempt', async () => {
    const fakeInvoke = sandbox
      .stub()
      .onFirstCall()
      .rejects(new Error('First attempt failed'))
      .onSecondCall()
      .resolves({ content: 'Success' });

    // isDeadlineExceeded is called:
    // 1. Before loop - false
    // 2. Before sleep after first failure - false
    // 3. At start of second iteration - true (breaks loop)
    deadlineManagerStub.isDeadlineExceeded
      .onCall(0)
      .returns(false) // Initial check
      .onCall(1)
      .returns(false) // Before sleep after first failure
      .onCall(2)
      .returns(true); // Before second attempt

    const client = new GeminiClient('dummy-key', true);
    (client as any).model = { invoke: fakeInvoke };
    sandbox.stub(client as any, 'sleep').resolves();

    await assert.rejects(client.call('test', 2000), /LLM failed after \d+ attempts?/);
    assert.strictEqual(fakeInvoke.callCount, 1); // Should not retry after deadline exceeded
  });

  test('stops sleeping if deadline exceeded before sleep', async () => {
    const fakeInvoke = sandbox.stub().rejects(new Error('Failed'));
    const sleepStub = sandbox.stub().resolves();

    // isDeadlineExceeded is called:
    // 1. Before loop - false
    // 2. Before sleep after first failure - true (skips sleep)
    // 3. At start of second iteration - true (breaks loop)
    deadlineManagerStub.isDeadlineExceeded
      .onCall(0)
      .returns(false) // Initial check
      .onCall(1)
      .returns(true) // Before sleep - deadline exceeded
      .onCall(2)
      .returns(true); // Before second attempt - still exceeded

    const client = new GeminiClient('dummy-key', true);
    (client as any).model = { invoke: fakeInvoke };
    (client as any).sleep = sleepStub;

    await assert.rejects(client.call('test', 2000), /LLM failed after \d+ attempts?/);
    assert.strictEqual(sleepStub.callCount, 0); // Should not sleep when deadline exceeded
  });

  test('successfully retries and returns result on second attempt', async () => {
    const fakeInvoke = sandbox
      .stub()
      .onFirstCall()
      .rejects(new Error('Temporary error'))
      .onSecondCall()
      .resolves({ content: 'Success!' });

    const client = new GeminiClient('dummy-key', true);
    (client as any).model = { invoke: fakeInvoke };
    sandbox.stub(client as any, 'sleep').resolves();

    const result = await client.call('test', 2000);
    assert.strictEqual(result, 'Success!');
    assert.strictEqual(fakeInvoke.callCount, 2);
  });

  test('handles AbortError specifically', async () => {
    const abortError = new Error('Request aborted');
    abortError.name = 'AbortError';
    const fakeInvoke = sandbox.stub().rejects(abortError);

    const client = new GeminiClient('dummy-key', true);
    (client as any).model = { invoke: fakeInvoke };
    sandbox.stub(client as any, 'sleep').resolves();

    await assert.rejects(client.call('test', 2000), /LLM failed after \d+ attempts?/);
  });

  test('does not show user errors when showUserErrors is false', async () => {
    const fakeInvoke = sandbox.stub().rejects(new Error('LLM error'));

    const client = new GeminiClient('dummy-key', false); // showUserErrors = false
    (client as any).model = { invoke: fakeInvoke };
    sandbox.stub(client as any, 'sleep').resolves();

    await assert.rejects(client.call('test', 2000), /LLM failed after \d+ attempts?/);
    assert.strictEqual(notificationStub.callCount, 0); // Should not notify user
  });

  test('shows user errors when showUserErrors is true', async () => {
    const fakeInvoke = sandbox.stub().rejects(new Error('LLM error'));

    const client = new GeminiClient('dummy-key', true); // showUserErrors = true
    (client as any).model = { invoke: fakeInvoke };
    sandbox.stub(client as any, 'sleep').resolves();

    await assert.rejects(client.call('test', 2000), /LLM failed after \d+ attempts?/);
    assert.ok(notificationStub.calledOnce); // Should notify user
  });

  test('handles non-Error thrown objects', async () => {
    const fakeInvoke = sandbox.stub().rejects('String error');

    const client = new GeminiClient('dummy-key', true);
    (client as any).model = { invoke: fakeInvoke };
    sandbox.stub(client as any, 'sleep').resolves();

    await assert.rejects(client.call('test', 2000), /LLM failed after \d+ attempts?/);
  });

  test('parseContent handles null content', async () => {
    const fakeInvoke = sandbox.stub().resolves({ content: null });

    const client = new GeminiClient('dummy-key', true);
    (client as any).model = { invoke: fakeInvoke };

    await assert.rejects(client.call('test', 2000), /Malformed response/);
  });

  test('parseContent handles undefined content', async () => {
    const fakeInvoke = sandbox.stub().resolves({ content: undefined });

    const client = new GeminiClient('dummy-key', true);
    (client as any).model = { invoke: fakeInvoke };

    await assert.rejects(client.call('test', 2000), /Malformed response/);
  });

  test('parseContent handles array with mixed null, string, and object types', async () => {
    const fakeInvoke = sandbox.stub().resolves({
      content: ['Start ', null, { text: 'middle' }, { text: null }, ' end'],
    });

    const client = new GeminiClient('dummy-key', true);
    (client as any).model = { invoke: fakeInvoke };

    const result = await client.call('test', 2000);
    assert.strictEqual(result, 'Start middle end');
  });

  test('parseContent handles empty array', async () => {
    const fakeInvoke = sandbox.stub().resolves({ content: [] });

    const client = new GeminiClient('dummy-key', true);
    (client as any).model = { invoke: fakeInvoke };

    await assert.rejects(client.call('test', 2000), /Malformed response/);
  });

  test('timeout is cleared in finally block on success', async () => {
    const fakeInvoke = sandbox.stub().resolves({ content: 'Success' });
    const clearTimeoutSpy = sandbox.spy(global, 'clearTimeout');

    const client = new GeminiClient('dummy-key', true);
    (client as any).model = { invoke: fakeInvoke };

    await client.call('test', 2000);
    assert.ok(clearTimeoutSpy.called); // Timeout should be cleared
  });

  test('timeout is cleared in finally block on error', async () => {
    const fakeInvoke = sandbox.stub().rejects(new Error('Failed'));
    const clearTimeoutSpy = sandbox.spy(global, 'clearTimeout');

    const client = new GeminiClient('dummy-key', true);
    (client as any).model = { invoke: fakeInvoke };
    sandbox.stub(client as any, 'sleep').resolves();

    await assert.rejects(client.call('test', 2000));
    assert.ok(clearTimeoutSpy.called); // Timeout should be cleared
  });

  test('calculates exponential backoff delay correctly', async () => {
    const fakeInvoke = sandbox.stub().rejects(new Error('Failed'));
    const sleepStub = sandbox.stub().resolves();

    const client = new GeminiClient('dummy-key', true);
    (client as any).model = { invoke: fakeInvoke };
    (client as any).sleep = sleepStub;

    await assert.rejects(client.call('test', 2000));

    // Check sleep was called with correct delays: 1000ms, 2000ms
    assert.strictEqual(sleepStub.callCount, 2);
    assert.ok(sleepStub.firstCall.calledWith(1000));
    assert.ok(sleepStub.secondCall.calledWith(2000));
  });
});
