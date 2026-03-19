import * as assert from 'assert';

import * as sinon from 'sinon';

import * as pythonExecutionManager from '../../../../BusinessLogicLayer/execution/pythonExecutionManager';
import {
  validateLlmCode,
  ValidationResult,
  stripCodeFences,
  checkPythonSyntax,
} from '../../../../BusinessLogicLayer/validation/llmValidator';

export const pythonVersion = process.platform === 'win32' ? 'python' : 'python3';

suite('LLM Validator Test Suite', () => {
  suite('validateLlmCode', () => {
    let sandbox: sinon.SinonSandbox;

    setup(() => {
      sandbox = sinon.createSandbox();
      sandbox.stub(pythonExecutionManager, 'resolvePythonInterpreter').resolves(pythonVersion);
    });

    teardown(() => {
      sandbox.restore();
    });

    test('Should validate code without fences', async () => {
      const validCode = `def hello():
    print("Hello, World!")

hello()`;

      const result: ValidationResult = await validateLlmCode(validCode);

      assert.strictEqual(result.ok, true);
      assert.ok(result.code);
      assert.strictEqual(result.code.includes('def hello()'), true);
      assert.strictEqual(result.reason, undefined);
    });

    test('Should strip fences and validate in one step', async () => {
      const codeWithFences = `\`\`\`python
def add(a, b):
    return a + b

result = add(5, 3)
print(result)
\`\`\``;

      const result: ValidationResult = await validateLlmCode(codeWithFences);

      assert.strictEqual(result.ok, true);
      assert.ok(result.code);
      assert.strictEqual(result.code.includes('```'), false);
      assert.strictEqual(result.code.includes('def add'), true);
    });

    test('Should reject empty code after cleaning', async () => {
      const emptyCode = `\`\`\`python
\`\`\``;

      const result: ValidationResult = await validateLlmCode(emptyCode);

      assert.strictEqual(result.ok, false);
      assert.strictEqual(result.code, undefined);
      assert.ok(result.reason);
      assert.strictEqual(result.reason, 'LLM returned empty code after cleaning.');
    });

    test('Should reject completely empty string', async () => {
      const emptyCode = '';

      const result: ValidationResult = await validateLlmCode(emptyCode);

      assert.strictEqual(result.ok, false);
      assert.strictEqual(result.code, undefined);
      assert.ok(result.reason);
      assert.strictEqual(result.reason, 'LLM returned empty code after cleaning.');
    });

    test('Should strip fences then reject syntax errors', async () => {
      const invalidCode = `\`\`\`python
def broken_function(
    print("Missing closing parenthesis")
\`\`\``;

      const result: ValidationResult = await validateLlmCode(invalidCode);

      assert.strictEqual(result.ok, false);
      assert.strictEqual(result.code, undefined);
      assert.ok(result.reason);
      assert.ok(result.reason?.includes('Syntax check failed'));
    });

    test('Should handle complex multi-step validation', async () => {
      const complexCode = `\`\`\`python
class Calculator:
    def __init__(self):
        self.result = 0
    
    def add(self, x):
        self.result += x
        return self.result
    
    def get_result(self):
        return self.result

calc = Calculator()
calc.add(10)
calc.add(20)
print(calc.get_result())
\`\`\``;

      const result: ValidationResult = await validateLlmCode(complexCode);

      assert.strictEqual(result.ok, true);
      assert.ok(result.code);
      assert.strictEqual(result.code.includes('class Calculator'), true);
      assert.strictEqual(result.code.includes('```'), false);
    });
  });

  suite('stripCodeFences', () => {
    test('Should strip code fences with python language specifier', () => {
      const input = `\`\`\`python
def hello():
    print("Hello")
\`\`\``;
      const result = stripCodeFences(input);
      assert.strictEqual(
        result,
        `def hello():
    print("Hello")`,
      );
      assert.strictEqual(result.includes('```'), false);
    });

    test('Should strip code fences without language specifier', () => {
      const input = `\`\`\`
def test():
    pass
\`\`\``;
      const result = stripCodeFences(input);
      assert.strictEqual(
        result,
        `def test():
    pass`,
      );
    });

    test('Should handle case-insensitive python identifier', () => {
      const input = `\`\`\`PYTHON
x = 1
\`\`\``;
      const result = stripCodeFences(input);
      assert.strictEqual(result, 'x = 1');
    });

    test('Should return code as-is when no fences present', () => {
      const input = `def no_fence():
    return True`;
      const result = stripCodeFences(input);
      assert.strictEqual(result, input);
    });

    test('Should handle empty code fences', () => {
      const input = '```python\n```';
      const result = stripCodeFences(input);
      assert.strictEqual(result, '');
    });

    test('Should trim whitespace around code', () => {
      const input = `

\`\`\`python
def func():
    pass
\`\`\`

`;
      const result = stripCodeFences(input);
      assert.strictEqual(
        result,
        `def func():
    pass`,
      );
    });

    test('Should handle code with extra spaces after fence markers', () => {
      const input = `\`\`\`python    
def test():
    pass
\`\`\`   `;
      const result = stripCodeFences(input);
      assert.strictEqual(result.includes('def test()'), true);
    });
  });

  suite('checkPythonSyntax', () => {
    test('Should validate syntactically correct Python code', async () => {
      const validCode = `def add(a, b):
    return a + b

result = add(1, 2)`;
      const result = await checkPythonSyntax(validCode, pythonVersion);
      assert.strictEqual(result.ok, true);
      assert.strictEqual(result.error, undefined);
    });

    test('Should reject code with syntax errors', async () => {
      const invalidCode = `def broken(
    print("missing parenthesis")`;
      const result = await checkPythonSyntax(invalidCode, pythonVersion);
      assert.strictEqual(result.ok, false);
      assert.ok(result.error);
    });

    test('Should reject code with indentation errors', async () => {
      const invalidCode = `def bad():
print("wrong indent")`;
      const result = await checkPythonSyntax(invalidCode, pythonVersion);
      assert.strictEqual(result.ok, false);
      assert.ok(result.error);
      assert.ok(
        result.error?.toLowerCase().includes('indent') ||
          result.error?.toLowerCase().includes('syntax'),
      );
    });

    test('Should accept code with imports', async () => {
      const codeWithImports = `import json
import sys

data = json.dumps({'key': 'value'})`;
      const result = await checkPythonSyntax(codeWithImports, pythonVersion);
      assert.strictEqual(result.ok, true);
    });

    test('Should accept code with classes', async () => {
      const classCode = `class MyClass:
    def __init__(self, value):
        self.value = value
    
    def get_value(self):
        return self.value`;
      const result = await checkPythonSyntax(classCode, pythonVersion);
      assert.strictEqual(result.ok, true);
    });

    test('Should reject code with mismatched brackets', async () => {
      const invalidCode = `my_list = [1, 2, 3
print(my_list)`;
      const result = await checkPythonSyntax(invalidCode, pythonVersion);
      assert.strictEqual(result.ok, false);
      assert.ok(result.error);
    });

    test('Should reject code with mismatched quotes', async () => {
      const invalidCode = `text = "unclosed string`;
      const result = await checkPythonSyntax(invalidCode, pythonVersion);
      assert.strictEqual(result.ok, false);
      assert.ok(result.error);
    });

    test('Should accept code with try-except blocks', async () => {
      const errorHandlingCode = `try:
    result = 10 / 2
except ZeroDivisionError:
    result = None`;
      const result = await checkPythonSyntax(errorHandlingCode, pythonVersion);
      assert.strictEqual(result.ok, true);
    });

    test('Should accept empty Python file', async () => {
      const emptyCode = '';
      const result = await checkPythonSyntax(emptyCode, pythonVersion);
      assert.strictEqual(result.ok, true);
    });

    test('Should accept code with only comments', async () => {
      const commentCode = `# This is a comment
# Another comment`;
      const result = await checkPythonSyntax(commentCode, pythonVersion);
      assert.strictEqual(result.ok, true);
    });

    test('Should accept code with docstrings', async () => {
      const docstringCode = `def documented():
    """
    This is a docstring.
    
    Returns:
        None
    """
    pass`;
      const result = await checkPythonSyntax(docstringCode, pythonVersion);
      assert.strictEqual(result.ok, true);
    });

    test('Should reject invalid keyword usage', async () => {
      const invalidCode = `def return():
    pass`;
      const result = await checkPythonSyntax(invalidCode, pythonVersion);
      assert.strictEqual(result.ok, false);
      assert.ok(result.error);
    });

    test('Should accept multiline strings', async () => {
      const multilineCode = `text = """
This is a
multiline string
"""
print(text)`;
      const result = await checkPythonSyntax(multilineCode, pythonVersion);
      assert.strictEqual(result.ok, true);
    });

    test('Should accept f-strings', async () => {
      const fstringCode = `name = "World"
message = f"Hello, {name}!"`;
      const result = await checkPythonSyntax(fstringCode, pythonVersion);
      assert.strictEqual(result.ok, true);
    });

    test('Should accept list comprehensions', async () => {
      const comprehensionCode = `squares = [x**2 for x in range(10)]
evens = [x for x in range(20) if x % 2 == 0]`;
      const result = await checkPythonSyntax(comprehensionCode, pythonVersion);
      assert.strictEqual(result.ok, true);
    });

    test('Should accept lambda functions', async () => {
      const lambdaCode = `add = lambda x, y: x + y
result = add(5, 3)`;
      const result = await checkPythonSyntax(lambdaCode, pythonVersion);
      assert.strictEqual(result.ok, true);
    });

    test('Should reject invalid lambda syntax', async () => {
      const invalidCode = `bad_lambda = lambda x y: x + y`;
      const result = await checkPythonSyntax(invalidCode, pythonVersion);
      assert.strictEqual(result.ok, false);
      assert.ok(result.error);
    });

    test('Should handle Python process spawn failure', async () => {
      const validCode = 'print("Hello")';
      const invalidPythonCmd = 'nonexistent-python-command-that-does-not-exist';

      const result = await checkPythonSyntax(validCode, invalidPythonCmd);

      assert.strictEqual(result.ok, false);
      assert.ok(result.error);
      assert.ok(result.error?.includes('Failed to run python'));
    });
  });
});
