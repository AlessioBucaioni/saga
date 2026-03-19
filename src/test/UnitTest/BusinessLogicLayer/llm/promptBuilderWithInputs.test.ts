import * as assert from 'assert';

import { buildLlmPromptWithInputs } from '../../../../BusinessLogicLayer/llm/promptBuilderWithInputs';
import { CodeContext } from '../../../../types/codeContext';
import { RuntimeErrorEvent } from '../../../../types/runtimeEvents';

suite('BuildLlmPromptWithInputs Tests', () => {
  test('should return object with system and user keys', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'ValueError',
        message: 'invalid value',
        frames: [{ file: '/path/to/file.py', line: 10, function: 'test_func' }],
      },
      runtimeInputs: { x: '1' },
    } as any;

    const context: CodeContext = {
      filePath: '/path/to/file.py',
      fileName: 'file.py',
      totalLines: 20,
      isFullFile: true,
      errorLine: 10,
      startLine: 1,
      endLine: 20,
      errorLineInWindow: 9,
      code: 'def test_func(x):\n    raise ValueError("invalid value")',
    };

    const result = buildLlmPromptWithInputs(event, context);

    assert.ok(result.system);
    assert.ok(result.user);
    assert.strictEqual(typeof result.system, 'string');
    assert.strictEqual(typeof result.user, 'string');
  });

  test('system prompt should contain runtimeInputs instructions', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: { exceptionType: 'Error', message: 'test', frames: [] },
      runtimeInputs: { a: '123' },
    } as any;

    const context: CodeContext = {
      filePath: '/test.py',
      fileName: 'test.py',
      totalLines: 10,
      isFullFile: true,
      errorLine: 5,
      startLine: 1,
      endLine: 10,
      errorLineInWindow: 4,
      code: 'code',
    };

    const result = buildLlmPromptWithInputs(event, context);

    assert.ok(result.system.includes('runtimeInputs'));
    assert.ok(result.system.includes('concrete argument values'));
    assert.ok(result.system.includes('division by zero'));
    assert.ok(result.system.includes('design them to handle future calls safely'));
  });

  test('system prompt should contain key JSON schema instructions', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: { exceptionType: 'Error', message: 'test', frames: [] },
    } as any;

    const context: CodeContext = {
      filePath: '/test.py',
      fileName: 'test.py',
      totalLines: 10,
      isFullFile: true,
      errorLine: 5,
      startLine: 1,
      endLine: 10,
      errorLineInWindow: 4,
      code: 'code',
    };

    const result = buildLlmPromptWithInputs(event, context);

    assert.ok(result.system.includes('automated debugging assistant'));
    assert.ok(result.system.includes('patchKind'));
    assert.ok(result.system.includes('patchedCode'));
    assert.ok(result.system.includes('rationale'));
    assert.ok(result.system.includes('full_function'));
    assert.ok(result.system.includes('ENTIRE corrected Python file'));
  });

  test('system prompt should include strict rules', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: { exceptionType: 'Error', message: 'test', frames: [] },
    } as any;

    const context: CodeContext = {
      filePath: '/test.py',
      fileName: 'test.py',
      totalLines: 10,
      isFullFile: true,
      errorLine: 5,
      startLine: 1,
      endLine: 10,
      errorLineInWindow: 4,
      code: 'code',
    };

    const result = buildLlmPromptWithInputs(event, context);

    assert.ok(result.system.includes('Do NOT include backticks'));
    assert.ok(result.system.includes('MUST return the entire file'));
    assert.ok(result.system.includes('MUST NEVER rename the function'));
    assert.ok(result.system.includes('MUST NOT change the function parameters'));
    assert.ok(result.system.includes('minimal changes'));
  });

  test('user prompt should contain structured JSON including runtimeInputs when provided', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'TypeError',
        message: 'unsupported operand',
        frames: [{ file: '/path/to/file.py', line: 15, function: 'calculate' }],
      },
      runtimeInputs: { a: '5', b: '3' },
    } as any;

    const context: CodeContext = {
      filePath: '/path/to/file.py',
      fileName: 'file.py',
      totalLines: 30,
      isFullFile: true,
      errorLine: 15,
      startLine: 1,
      endLine: 30,
      errorLineInWindow: 14,
      code: 'def calculate(a, b):\n    return a + b',
    };

    const result = buildLlmPromptWithInputs(event, context);

    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');

    const parsed = JSON.parse((jsonMatch as RegExpMatchArray)[0]);

    assert.strictEqual(parsed.exceptionType, 'TypeError');
    assert.strictEqual(parsed.exceptionMessage, 'unsupported operand');
    assert.strictEqual(parsed.fileName, 'file.py');
    assert.strictEqual(parsed.filePath, '/path/to/file.py');
    assert.strictEqual(parsed.errorLine, 15);
    assert.strictEqual(parsed.code, 'def calculate(a, b):\n    return a + b');
    assert.deepStrictEqual(parsed.runtimeInputs, { a: '5', b: '3' });
  });

  test('should set runtimeInputs to null when event.runtimeInputs is undefined', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: 'test',
        frames: [],
      },
      // runtimeInputs intentionally missing
    } as any;

    const context: CodeContext = {
      filePath: '/test.py',
      fileName: 'test.py',
      totalLines: 10,
      isFullFile: true,
      errorLine: 5,
      startLine: 1,
      endLine: 10,
      errorLineInWindow: 4,
      code: 'code',
    };

    const result = buildLlmPromptWithInputs(event, context);

    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');
    const parsed = JSON.parse((jsonMatch as RegExpMatchArray)[0]);

    assert.strictEqual(parsed.runtimeInputs, null);
  });

  test('should keep runtimeInputs as null when explicitly provided as null', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: 'test',
        frames: [],
      },
      runtimeInputs: null,
    } as any;

    const context: CodeContext = {
      filePath: '/test.py',
      fileName: 'test.py',
      totalLines: 10,
      isFullFile: true,
      errorLine: 5,
      startLine: 1,
      endLine: 10,
      errorLineInWindow: 4,
      code: 'code',
    };

    const result = buildLlmPromptWithInputs(event, context);

    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');
    const parsed = JSON.parse((jsonMatch as RegExpMatchArray)[0]);

    assert.strictEqual(parsed.runtimeInputs, null);
  });

  test('should include frames array in user prompt', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: 'test',
        frames: [
          { file: '/outer.py', line: 5, function: 'outer' },
          { file: '/inner.py', line: 10, function: 'inner' },
        ],
      },
      runtimeInputs: { x: '99' },
    } as any;

    const context: CodeContext = {
      filePath: '/inner.py',
      fileName: 'inner.py',
      totalLines: 20,
      isFullFile: true,
      errorLine: 10,
      startLine: 1,
      endLine: 20,
      errorLineInWindow: 9,
      code: 'code',
    };

    const result = buildLlmPromptWithInputs(event, context);

    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');
    const parsed = JSON.parse((jsonMatch as RegExpMatchArray)[0]);

    assert.strictEqual(parsed.frames.length, 2);
    assert.strictEqual(parsed.frames[0].file, '/outer.py');
    assert.strictEqual(parsed.frames[0].line, 5);
    assert.strictEqual(parsed.frames[1].file, '/inner.py');
    assert.strictEqual(parsed.frames[1].line, 10);
  });

  test('should include note mentioning runtimeInputs', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: 'test',
        frames: [],
      },
      runtimeInputs: { a: '123' },
    } as any;

    const context: CodeContext = {
      filePath: '/test.py',
      fileName: 'test.py',
      totalLines: 10,
      isFullFile: true,
      errorLine: 5,
      startLine: 1,
      endLine: 10,
      errorLineInWindow: 4,
      code: 'code',
    };

    const result = buildLlmPromptWithInputs(event, context);

    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');
    const parsed = JSON.parse((jsonMatch as RegExpMatchArray)[0]);

    assert.ok(parsed.note);
    assert.ok(parsed.note.includes('runtimeInputs'));
    assert.ok(parsed.note.includes('actual argument values'));
  });

  test('system and user prompts should be trimmed (no leading/trailing whitespace)', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: { exceptionType: 'Error', message: 'test', frames: [] },
    } as any;

    const context: CodeContext = {
      filePath: '/test.py',
      fileName: 'test.py',
      totalLines: 10,
      isFullFile: true,
      errorLine: 5,
      startLine: 1,
      endLine: 10,
      errorLineInWindow: 4,
      code: 'code',
    };

    const result = buildLlmPromptWithInputs(event, context);

    assert.strictEqual(result.system, result.system.trim());
    assert.strictEqual(result.user, result.user.trim());
  });

  test('should handle multiline code correctly', () => {
    const code = `def hello():
    print("line 1")
    print("line 2")
    return 42`;

    const event: RuntimeErrorEvent = {
      parsedTraceback: { exceptionType: 'Error', message: 'test', frames: [] },
      runtimeInputs: { name: '"weird"\nvalue' },
    } as any;

    const context: CodeContext = {
      filePath: '/test.py',
      fileName: 'test.py',
      totalLines: 4,
      isFullFile: true,
      errorLine: 3,
      startLine: 1,
      endLine: 4,
      errorLineInWindow: 2,
      code,
    };

    const result = buildLlmPromptWithInputs(event, context);

    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');
    const parsed = JSON.parse((jsonMatch as RegExpMatchArray)[0]);

    assert.strictEqual(parsed.code, code);
    assert.deepStrictEqual(parsed.runtimeInputs, { name: '"weird"\nvalue' });
  });

  test('JSON in user prompt should be properly formatted', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: { exceptionType: 'Error', message: 'test', frames: [] },
      runtimeInputs: { a: '1' },
    } as any;

    const context: CodeContext = {
      filePath: '/test.py',
      fileName: 'test.py',
      totalLines: 10,
      isFullFile: true,
      errorLine: 5,
      startLine: 1,
      endLine: 10,
      errorLineInWindow: 4,
      code: 'code',
    };

    const result = buildLlmPromptWithInputs(event, context);

    // JSON should be formatted with 2-space indentation
    assert.ok(result.user.includes('  "exceptionType"'));
    assert.ok(result.user.includes('  "exceptionMessage"'));
    assert.ok(result.user.includes('  "frames"'));
    assert.ok(result.user.includes('  "runtimeInputs"'));
  });

  test('should default frames to empty array when parsedTraceback exists but frames is undefined', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: 'test',
        // frames intentionally omitted
      },
      runtimeInputs: { x: '1' },
    } as any;

    const context: CodeContext = {
      filePath: '/test.py',
      fileName: 'test.py',
      totalLines: 10,
      isFullFile: true,
      errorLine: 5,
      startLine: 1,
      endLine: 10,
      errorLineInWindow: 4,
      code: 'code',
    };

    const result = buildLlmPromptWithInputs(event, context);

    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');

    const parsed = JSON.parse((jsonMatch as RegExpMatchArray)[0]);

    assert.deepStrictEqual(parsed.frames, []);
  });
});
