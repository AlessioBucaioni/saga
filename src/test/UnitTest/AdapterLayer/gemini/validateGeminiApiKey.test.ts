import * as assert from 'assert';

import * as sinon from 'sinon';

import { GeminiClient } from '../../../../AdapterLayer/gemini/geminiClient';
import { validateGeminiApiKey } from '../../../../AdapterLayer/gemini/validateGeminiApiKey';
import { Logger } from '../../../../utils/Logger';

suite('validateGeminiApiKey()', () => {
  let sandbox: sinon.SinonSandbox;

  setup(() => {
    sandbox = sinon.createSandbox();

    const fakeLogger = {
      info: sandbox.stub(),
      warn: sandbox.stub(),
      error: sandbox.stub(),
      debug: sandbox.stub(),
    };

    sandbox.stub(Logger, 'getInstance').returns(fakeLogger as any);
  });

  teardown(() => {
    sandbox.restore();
  });

  test('rejects API keys that are too short', async () => {
    const result = await validateGeminiApiKey('short', 1000);
    assert.strictEqual(result.ok, false);
    assert.match(result.reason ?? '', /too short/i);
  });

  test('returns ok:true when GeminiClient.call succeeds', async () => {
    sandbox.stub(GeminiClient.prototype, 'call').resolves('pong');

    const result = await validateGeminiApiKey(
      'valid-api-key-1234567890-xxxxxxxxxxxxxxxx'.padEnd(36, 'x'),
      1000,
    );

    assert.strictEqual(result.ok, true);
  });

  test('detects invalid API key errors from Gemini', async () => {
    sandbox
      .stub(GeminiClient.prototype, 'call')
      .rejects(new Error('unauthenticated: invalid api key'));

    const result = await validateGeminiApiKey('this-should-be-valid-length-xxxxxxxxxxxxxx', 1000);

    assert.strictEqual(result.ok, false);
    assert.match(result.reason ?? '', /rejected/i);
  });

  test('returns network/timeout message for other errors', async () => {
    sandbox.stub(GeminiClient.prototype, 'call').rejects(new Error('network unreachable'));

    const result = await validateGeminiApiKey('this-should-be-valid-length-xxxxxxxxxxxxxx', 1000);

    assert.strictEqual(result.ok, false);
    assert.match(result.reason ?? '', /network\/timeout/i);
  });
});
