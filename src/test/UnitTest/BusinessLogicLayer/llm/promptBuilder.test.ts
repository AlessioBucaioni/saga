// src/services/buildLlmPrompt.test.ts
import * as assert from 'assert';

import { buildLlmPrompt } from '../../../../BusinessLogicLayer/llm/promptBuilder';
import { CodeContext } from '../../../../types/codeContext';
import { RuntimeErrorEvent } from '../../../../types/runtimeEvents';

suite('BuildLlmPrompt Tests', () => {
  test('should return object with system and user keys', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'ValueError',
        message: 'invalid value',
        frames: [
          {
            file: '/path/to/file.py',
            line: 10,
            function: 'test_func',
          },
        ],
      },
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
      code: 'def test_func():\n    raise ValueError("invalid value")',
    };

    const result = buildLlmPrompt(event, context);

    assert.ok(result.system);
    assert.ok(result.user);
    assert.strictEqual(typeof result.system, 'string');
    assert.strictEqual(typeof result.user, 'string');
  });

  test('system prompt should contain key instructions', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: 'test',
        frames: [],
      },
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

    const result = buildLlmPrompt(event, context);

    // Check for critical instructions
    assert.ok(result.system.includes('automated debugging assistant'));
    assert.ok(result.system.includes('patchKind'));
    assert.ok(result.system.includes('patchedCode'));
    assert.ok(result.system.includes('rationale'));
    assert.ok(result.system.includes('full_function'));
    assert.ok(result.system.includes('ENTIRE corrected Python file'));
  });

  test('system prompt should include strict rules', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: 'test',
        frames: [],
      },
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

    const result = buildLlmPrompt(event, context);

    // Check for important rules
    assert.ok(result.system.includes('Do NOT include backticks'));
    assert.ok(result.system.includes('MUST return the entire file'));
    assert.ok(result.system.includes('MUST NEVER rename the function'));
    assert.ok(result.system.includes('MUST NOT change the function parameters'));
    assert.ok(result.system.includes('minimal changes'));
  });

  test('user prompt should contain structured error information as JSON', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'TypeError',
        message: 'unsupported operand',
        frames: [
          {
            file: '/path/to/file.py',
            line: 15,
            function: 'calculate',
          },
        ],
      },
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
      code: 'def calculate():\n    return "5" + 3',
    };

    const result = buildLlmPrompt(event, context);

    // Parse the JSON from user prompt
    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');

    const parsed = JSON.parse(jsonMatch[0]);
    assert.strictEqual(parsed.exceptionType, 'TypeError');
    assert.strictEqual(parsed.exceptionMessage, 'unsupported operand');
    assert.strictEqual(parsed.fileName, 'file.py');
    assert.strictEqual(parsed.filePath, '/path/to/file.py');
    assert.strictEqual(parsed.errorLine, 15);
    assert.strictEqual(parsed.code, 'def calculate():\n    return "5" + 3');
  });

  test('should include frames array in user prompt', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: 'test',
        frames: [
          {
            file: '/outer.py',
            line: 5,
            function: 'outer',
          },
          {
            file: '/inner.py',
            line: 10,
            function: 'inner',
          },
        ],
      },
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

    const result = buildLlmPrompt(event, context);

    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');
    const parsed = JSON.parse(jsonMatch[0]);

    assert.strictEqual(parsed.frames.length, 2);
    assert.strictEqual(parsed.frames[0].file, '/outer.py');
    assert.strictEqual(parsed.frames[0].line, 5);
    assert.strictEqual(parsed.frames[1].file, '/inner.py');
    assert.strictEqual(parsed.frames[1].line, 10);
  });

  test('should handle undefined parsedTraceback gracefully', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: undefined,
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

    const result = buildLlmPrompt(event, context);

    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');
    const parsed = JSON.parse(jsonMatch[0]);

    assert.strictEqual(parsed.exceptionType, undefined);
    assert.strictEqual(parsed.exceptionMessage, undefined);
    assert.deepStrictEqual(parsed.frames, []);
  });

  test('should handle empty frames array', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: 'test',
        frames: [],
      },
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

    const result = buildLlmPrompt(event, context);

    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');
    const parsed = JSON.parse(jsonMatch[0]);

    assert.deepStrictEqual(parsed.frames, []);
  });

  test('should include note about last frame and entire file', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: 'test',
        frames: [],
      },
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

    const result = buildLlmPrompt(event, context);

    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');
    const parsed = JSON.parse(jsonMatch[0]);

    assert.ok(parsed.note);
    assert.ok(parsed.note.includes('error originated in the LAST frame'));
    assert.ok(parsed.note.includes('ENTIRE Python file'));
    assert.ok(parsed.note.includes("entire file in 'patchedCode'"));
  });

  test('should handle multiline code correctly', () => {
    const code = `def hello():
    print("line 1")
    print("line 2")
    return 42`;

    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: 'test',
        frames: [],
      },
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
      code: code,
    };

    const result = buildLlmPrompt(event, context);

    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');
    const parsed = JSON.parse(jsonMatch[0]);

    assert.strictEqual(parsed.code, code);
  });

  test('should handle code with special characters', () => {
    const code = 'def test():\n    s = "Hello \\"world\\" \\n\\t"';

    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: 'test',
        frames: [],
      },
    } as any;

    const context: CodeContext = {
      filePath: '/test.py',
      fileName: 'test.py',
      totalLines: 2,
      isFullFile: true,
      errorLine: 2,
      startLine: 1,
      endLine: 2,
      errorLineInWindow: 1,
      code: code,
    };

    const result = buildLlmPrompt(event, context);

    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');
    const parsed = JSON.parse(jsonMatch[0]);

    // JSON.stringify escapes the strings properly
    assert.ok(parsed.code.includes('Hello'));
  });

  test('should preserve all context fields in user prompt', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'IndexError',
        message: 'list index out of range',
        frames: [
          {
            file: '/app/main.py',
            line: 25,
            function: 'process_data',
          },
        ],
      },
    } as any;

    const context: CodeContext = {
      filePath: '/app/main.py',
      fileName: 'main.py',
      totalLines: 50,
      isFullFile: true,
      errorLine: 25,
      startLine: 1,
      endLine: 50,
      errorLineInWindow: 24,
      code: 'def process_data():\n    items[999]',
    };

    const result = buildLlmPrompt(event, context);

    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');
    const parsed = JSON.parse(jsonMatch[0]);

    assert.strictEqual(parsed.fileName, 'main.py');
    assert.strictEqual(parsed.filePath, '/app/main.py');
    assert.strictEqual(parsed.errorLine, 25);
    assert.strictEqual(parsed.code, 'def process_data():\n    items[999]');
  });

  test('should format user prompt with proper structure', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: 'test',
        frames: [],
      },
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

    const result = buildLlmPrompt(event, context);

    // Check user prompt structure
    assert.ok(result.user.includes('structured error information'));
    assert.ok(result.user.includes('ONLY a JSON object'));
    assert.ok(result.user.includes('patchedCode'));
    assert.ok(result.user.includes('Do NOT omit any imports'));
  });

  test('system prompt should not have leading/trailing whitespace', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: 'test',
        frames: [],
      },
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

    const result = buildLlmPrompt(event, context);

    // .trim() is called on system, so no leading/trailing whitespace
    assert.strictEqual(result.system, result.system.trim());
  });

  test('user prompt should not have leading/trailing whitespace', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: 'test',
        frames: [],
      },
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

    const result = buildLlmPrompt(event, context);

    // .trim() is called on user, so no leading/trailing whitespace
    assert.strictEqual(result.user, result.user.trim());
  });

  test('should handle empty code string', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: 'test',
        frames: [],
      },
    } as any;

    const context: CodeContext = {
      filePath: '/test.py',
      fileName: 'test.py',
      totalLines: 0,
      isFullFile: true,
      errorLine: 1,
      startLine: 1,
      endLine: 1,
      errorLineInWindow: 0,
      code: '',
    };

    const result = buildLlmPrompt(event, context);

    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');
    const parsed = JSON.parse(jsonMatch[0]);

    assert.strictEqual(parsed.code, '');
  });

  test('should handle very long error messages', () => {
    const longMessage = 'x'.repeat(10000);

    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: longMessage,
        frames: [],
      },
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

    const result = buildLlmPrompt(event, context);

    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');
    const parsed = JSON.parse(jsonMatch[0]);

    assert.strictEqual(parsed.exceptionMessage, longMessage);
  });

  test('should handle complex frame structures', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'RecursionError',
        message: 'maximum recursion depth exceeded',
        frames: Array.from({ length: 100 }, (_) => ({
          file: '/recursive.py',
          line: 10,
          function: 'recursive_func',
        })),
      },
    } as any;

    const context: CodeContext = {
      filePath: '/recursive.py',
      fileName: 'recursive.py',
      totalLines: 20,
      isFullFile: true,
      errorLine: 10,
      startLine: 1,
      endLine: 20,
      errorLineInWindow: 9,
      code: 'def recursive_func():\n    recursive_func()',
    };

    const result = buildLlmPrompt(event, context);

    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');
    const parsed = JSON.parse(jsonMatch[0]);

    assert.strictEqual(parsed.frames.length, 100);
  });

  test('JSON in user prompt should be properly formatted', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: 'test',
        frames: [],
      },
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

    const result = buildLlmPrompt(event, context);

    // JSON should be formatted with 2-space indentation
    assert.ok(result.user.includes('  "exceptionType"'));
    assert.ok(result.user.includes('  "exceptionMessage"'));
    assert.ok(result.user.includes('  "frames"'));
  });

  test('should handle file paths with spaces', () => {
    const event: RuntimeErrorEvent = {
      parsedTraceback: {
        exceptionType: 'Error',
        message: 'test',
        frames: [],
      },
    } as any;

    const context: CodeContext = {
      filePath: '/path with spaces/my file.py',
      fileName: 'my file.py',
      totalLines: 10,
      isFullFile: true,
      errorLine: 5,
      startLine: 1,
      endLine: 10,
      errorLineInWindow: 4,
      code: 'code',
    };

    const result = buildLlmPrompt(event, context);

    const jsonMatch = result.user.match(/\{[\s\S]*\}/);
    assert.ok(jsonMatch, 'Should contain JSON structure');
    const parsed = JSON.parse(jsonMatch[0]);

    assert.strictEqual(parsed.filePath, '/path with spaces/my file.py');
    assert.strictEqual(parsed.fileName, 'my file.py');
  });
});
