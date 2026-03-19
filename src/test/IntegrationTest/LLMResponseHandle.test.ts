import * as assert from 'assert';

import * as sinon from 'sinon';

import { LlmService } from '../../BusinessLogicLayer/llm/llmService';
import { CodePatcher } from '../../BusinessLogicLayer/patcher/codePatcher';
import { SelfHealingCoordinator } from '../../CoreOrchestrationLayer/SelfHealingCoordinator';
import { CodeContext } from '../../types/codeContext';
import { RuntimeErrorEvent } from '../../types/runtimeEvents';
import { Logger } from '../../utils/Logger';

suite('LLM Response Handling E2E Integration Tests', () => {
  let sandbox: sinon.SinonSandbox;
  let coordinator: SelfHealingCoordinator;
  let requestPatchStub: sinon.SinonStub;
  let applyPatchStub: sinon.SinonStub;
  let retryHealingStub: sinon.SinonStub;

  const mockEvent: RuntimeErrorEvent = {
    timestamp: new Date().toISOString(),
    fileName: 'test.py',
    filePath: '/path/to/test.py',
    exitCode: 1,
    stdout: '',
    stderr: 'Error occurred',
    parsedTraceback: {
      exceptionType: 'NameError',
      message: "name 'x' is not defined",
      frames: [],
    },
  };

  const mockContext: CodeContext = {
    fileName: 'test.py',
    filePath: '/path/to/test.py',
    errorLine: 10,
    code: 'def test():\n    print(x)',
    totalLines: 2,
    isFullFile: false,
    startLine: 1,
    endLine: 2,
    errorLineInWindow: 10,
  };

  setup(() => {
    sandbox = sinon.createSandbox();

    // Initialize Logger
    const mockChannel = {
      name: 'Self-Healing',
      append: sandbox.stub(),
      appendLine: sandbox.stub(),
      replace: sandbox.stub(),
      clear: sandbox.stub(),
      show: sandbox.stub(),
      hide: sandbox.stub(),
      dispose: sandbox.stub(),
    } as any;
    Logger.initialize(mockChannel);

    coordinator = new SelfHealingCoordinator('test-api-key');

    // Stub LlmService
    requestPatchStub = sandbox.stub(LlmService.prototype, 'requestPatch');

    // Stub CodePatcher file operations
    applyPatchStub = sandbox.stub(CodePatcher.prototype, 'applyPatch').resolves();
    retryHealingStub = sandbox.stub(CodePatcher.prototype, 'retryHealing');
  });

  teardown(() => {
    sandbox.restore();
    Logger.reset();
  });

  suite('Happy Path', () => {
    test('Should successfully process valid LLM response with JSON and code fences', async () => {
      const llmResponse = `\`\`\`json
{
  "patchKind": "full_function",
  "patchedCode": "def test():\\n    x = 5\\n    print(x)",
  "rationale": "Defined missing variable x"
}
\`\`\``;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(requestPatchStub.calledOnce);
      assert.ok(applyPatchStub.calledOnce);
      assert.ok(!retryHealingStub.called);
    });

    test('Should use promptBuilderWithInputs when captureEnabled=true and runtimeInputs are present', async () => {
      const baseTraceback = mockEvent.parsedTraceback ?? {
        exceptionType: 'NameError',
        message: "name 'x' is not defined",
        frames: [],
      };

      const eventWithInputs: RuntimeErrorEvent = {
        ...mockEvent,
        runtimeInputs: { denom: '0' },
        parsedTraceback: {
          ...baseTraceback,
          frames: [{ file: mockEvent.filePath, line: 10, function: 'divide' }],
        },
      } as any;

      const llmResponse = `{
        "patchKind": "full_function",
        "patchedCode": "def divide(x, denom):\\n    return x / denom if denom != 0 else 0",
        "rationale": "Guarded against division by zero"
      }`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(eventWithInputs, mockContext, true);

      assert.ok(requestPatchStub.calledOnce);

      const [, userPrompt] = requestPatchStub.firstCall.args as [string, string];
      assert.ok(userPrompt.includes('"runtimeInputs"'));
      assert.ok(userPrompt.includes('"denom"'));
      assert.ok(userPrompt.includes('"0"'));

      assert.ok(applyPatchStub.calledOnce);
      assert.ok(!retryHealingStub.called);
    });

    test('Should NOT use promptBuilderWithInputs when captureEnabled=false even if runtimeInputs are present', async () => {
      const baseTraceback = mockEvent.parsedTraceback ?? {
        exceptionType: 'NameError',
        message: "name 'x' is not defined",
        frames: [],
      };

      const eventWithInputs: RuntimeErrorEvent = {
        ...mockEvent,
        runtimeInputs: { denom: '0' },
        parsedTraceback: {
          ...baseTraceback,
          frames: [{ file: mockEvent.filePath, line: 10, function: 'divide' }],
        },
      } as any;

      const llmResponse = `{
        "patchKind": "full_function",
        "patchedCode": "def divide(x, denom):\\n    return x / denom if denom != 0 else 0",
        "rationale": "Guarded against division by zero"
      }`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(eventWithInputs, mockContext, false);

      assert.ok(requestPatchStub.calledOnce);

      const [, userPrompt] = requestPatchStub.firstCall.args as [string, string];

      assert.ok(!userPrompt.includes('"runtimeInputs"'));
      assert.ok(!userPrompt.includes('"denom"'));

      assert.ok(applyPatchStub.calledOnce);
      assert.ok(!retryHealingStub.called);
    });

    test('Should handle valid JSON without markdown fences', async () => {
      const llmResponse = `{
  "patchKind": "full_function",
  "patchedCode": "def test():\\n    x = 5\\n    print(x)",
  "rationale": "Fixed the issue"
}`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(applyPatchStub.calledOnce);
      assert.ok(!retryHealingStub.called);
    });

    test('Should strip python code fences from patchedCode field', async () => {
      const llmResponse = `{
  "patchedCode": "\`\`\`python\\ndef test():\\n    x = 5\\n    print(x)\\n\`\`\`"
}`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(applyPatchStub.calledOnce);
    });
  });

  suite('LLM Returns Explanation Instead of Fix', () => {
    test('Should retry when LLM returns text explanation without JSON', async () => {
      const llmResponse =
        'The error occurs because variable x is not defined. You need to initialize x before using it.';

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(retryHealingStub.calledOnce);
      assert.ok(
        retryHealingStub.calledWith('LLM did not return a valid patchedCode field in JSON.'),
      );
      assert.ok(!applyPatchStub.called);
    });

    test('Should retry when JSON is valid but missing patchedCode field', async () => {
      const llmResponse = `{
  "analysis": "The variable x is undefined",
  "suggestion": "Initialize x before use"
}`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(retryHealingStub.calledOnce);
      assert.ok(!applyPatchStub.called);
    });

    test('Should retry when patchedCode is empty string', async () => {
      const llmResponse = `{
  "patchedCode": ""
}`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(retryHealingStub.calledOnce);
      assert.ok(!applyPatchStub.called);
    });
  });

  suite('Incorrect JSON Structure', () => {
    test('Should retry when JSON has syntax errors', async () => {
      const llmResponse = `{
  "patchedCode": "def test():\n    print(x)",
  "rationale": "Fixed" // trailing comma
}`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(retryHealingStub.calledOnce);
      assert.ok(!applyPatchStub.called);
    });

    test('Should retry when JSON is malformed with unclosed braces', async () => {
      const llmResponse = `{
  "patchedCode": "def test():\n    print(5)"`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(retryHealingStub.calledOnce);
      assert.ok(!applyPatchStub.called);
    });

    test('Should retry when patchedCode is not a string', async () => {
      const llmResponse = `{
  "patchedCode": 12345
}`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(retryHealingStub.calledOnce);
      assert.ok(!applyPatchStub.called);
    });

    test('Should retry when patchedCode is an array', async () => {
      const llmResponse = `{
  "patchedCode": ["def test():", "    print(5)"]
}`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(retryHealingStub.calledOnce);
      assert.ok(!applyPatchStub.called);
    });
  });

  suite('Wrong Syntax in patchedCode', () => {
    test('Should retry when patchedCode has Python syntax errors', async () => {
      const llmResponse = `{
  "patchedCode": "def test(\\n    print('missing parenthesis')"
}`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(retryHealingStub.calledOnce);
      assert.ok(!applyPatchStub.called);
    });

    test('Should retry when patchedCode has indentation errors', async () => {
      const llmResponse = `{
  "patchedCode": "def test():\\nprint('wrong indent')"
}`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(retryHealingStub.calledOnce);
      assert.ok(!applyPatchStub.called);
    });

    test('Should retry when patchedCode has unmatched brackets', async () => {
      const llmResponse = `{
  "patchedCode": "def test():\\n    my_list = [1, 2, 3\\n    print(my_list)"
}`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(retryHealingStub.calledOnce);
      assert.ok(!applyPatchStub.called);
    });
  });

  suite('Truncated Response', () => {
    test('Should retry when JSON is truncated mid-structure', async () => {
      const llmResponse = `{
  "patchKind": "full_function",
  "patchedCode": "def test():\\n    x = 5\\n    pri`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(retryHealingStub.calledOnce);
    });

    test('Should retry when response ends abruptly in patchedCode', async () => {
      const llmResponse = `{
  "patchedCode": "def test():\\n    x = 5\\n    print(x`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(retryHealingStub.calledOnce);
    });

    test('Should succeed when markdown fence is not closed but JSON is valid', async () => {
      const llmResponse = `\`\`\`json
{
  "patchedCode": "def test():\\n    print(5)"
}`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      // Should succeed despite unclosed fence
      assert.ok(applyPatchStub.calledOnce);
    });

    test('Should retry when truncated response results in invalid Python', async () => {
      const llmResponse = `{
  "patchedCode": "def test():\\n    x = "
}`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(retryHealingStub.calledOnce);
      assert.ok(!applyPatchStub.called);
    });
  });

  suite('Empty Response', () => {
    test('Should retry when LLM returns completely empty string', async () => {
      requestPatchStub.resolves('');

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(retryHealingStub.calledOnce);
      assert.ok(!applyPatchStub.called);
    });

    test('Should retry when LLM returns only whitespace', async () => {
      requestPatchStub.resolves('   \n\n\t  ');

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(retryHealingStub.calledOnce);
    });

    test('Should retry when LLM returns empty JSON object', async () => {
      requestPatchStub.resolves('{}');

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(retryHealingStub.calledOnce);
      assert.ok(!applyPatchStub.called);
    });

    test('Should retry when patchedCode field is null', async () => {
      const llmResponse = `{
  "patchedCode": null
}`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(retryHealingStub.calledOnce);
      assert.ok(!applyPatchStub.called);
    });
  });

  suite('Edge Cases', () => {
    test('Should retry when response contains multiple JSON objects', async () => {
      const llmResponse = `{
  "patchedCode": "def test():\\n    print(5)"
}
{
  "extra": "ignored"
}`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      // JSON.parse will fail because of extra content after first object
      assert.ok(retryHealingStub.calledOnce);
      assert.ok(!applyPatchStub.called);
    });

    test('Should handle escaped newlines in patchedCode', async () => {
      const llmResponse = `{
  "patchedCode": "def test():\\n    x = 5\\n    print(x)"
}`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(applyPatchStub.calledOnce);
    });

    test('Should handle Unicode characters in patchedCode', async () => {
      const llmResponse = `{
  "patchedCode": "def test():\\n    print('Hello 世界 🌍')"
}`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(applyPatchStub.calledOnce);
    });

    test('Should handle nested JSON structures in patchedCode', async () => {
      const llmResponse = `{
  "patchedCode": "def test():\\n    data = {'key': 'value'}\\n    print(data)"
}`;

      requestPatchStub.resolves(llmResponse);

      await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(applyPatchStub.calledOnce);
    });
  });

  suite('Error Handling', () => {
    test('Should handle LLM service throwing error', async () => {
      requestPatchStub.rejects(new Error('Network timeout'));

      const result = await coordinator.handleRuntimeError(mockEvent, mockContext, false);

      assert.ok(result.includes('LLM ERROR: Network timeout'));
      assert.ok(!applyPatchStub.called);
      assert.ok(!retryHealingStub.called);
    });
  });
});
