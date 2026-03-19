import * as assert from 'assert';

import { parsePythonTraceback } from '../../../../BusinessLogicLayer/errorDetection/pythonTracebackParser';

suite('PythonTracebackParser Test Suite', () => {
  test('[Runtime Error] parses ImportError with single frame', () => {
    const stderr = [
      'Traceback (most recent call last):',
      '  File "/workspace/self-healing-test/main.py", line 1, in <module>',
      '    import not_a_real_module',
      'ImportError: No module named not_a_real_module',
      '',
    ].join('\n');

    const parsed = parsePythonTraceback(stderr);
    assert.ok(parsed, 'Expected a parsed traceback');
    assert.strictEqual(parsed?.exceptionType, 'ImportError');
    assert.ok(parsed?.message.includes('No module named'));
    assert.strictEqual(parsed?.frames.length, 1);
    assert.ok(parsed?.frames[0].file.endsWith('main.py'));
    assert.strictEqual(parsed?.frames[0].line, 1);
  });

  test('[Runtime Error] parses IndexError with multiple frames', () => {
    const stderr = [
      'Traceback (most recent call last):',
      '  File "/workspace/self-healing-test/main.py", line 10, in <module>',
      '    foo()',
      '  File "/workspace/self-healing-test/foo.py", line 2, in foo',
      '    x = [][2]',
      'IndexError: list index out of range',
      '',
    ].join('\n');

    const parsed = parsePythonTraceback(stderr);
    assert.ok(parsed, 'Expected a parsed traceback');
    assert.strictEqual(parsed?.exceptionType, 'IndexError');
    assert.ok(parsed?.message.includes('list index out of range'));
    assert.strictEqual(parsed?.frames.length, 2);
    assert.ok(parsed?.frames[1].file.endsWith('foo.py'));
    assert.strictEqual(parsed?.frames[1].line, 2);
  });

  test('[Runtime Error] parses AssertionError with message', () => {
    const stderr = [
      'Traceback (most recent call last):',
      '  File "/workspace/self-healing-test/test_assert.py", line 3, in <module>',
      '    assert 2 + 2 == 5, "Math is broken"',
      'AssertionError: Math is broken',
      '',
    ].join('\n');

    const parsed = parsePythonTraceback(stderr);
    assert.ok(parsed, 'Expected a parsed traceback');
    assert.strictEqual(parsed?.exceptionType, 'AssertionError');
    assert.ok(parsed?.message.includes('Math is broken'));
    assert.strictEqual(parsed?.frames.length, 1);
    assert.ok(parsed?.frames[0].file.endsWith('test_assert.py'));
    assert.strictEqual(parsed?.frames[0].line, 3);
  });

  test('[Runtime Error] parses nested exception (exception during handling)', () => {
    const stderr = [
      'Traceback (most recent call last):',
      '  File "foo.py", line 2, in <module>',
      '    1/0',
      'ZeroDivisionError: division by zero',
      '',
      'During handling of the above exception, another exception occurred:',
      '',
      'Traceback (most recent call last):',
      '  File "foo.py", line 4, in <module>',
      '    raise RuntimeError("failed")',
      'RuntimeError: failed',
      '',
    ].join('\n');

    // Should parse the last traceback (the outermost exception)
    const parsed = parsePythonTraceback(stderr);
    assert.ok(parsed, 'Expected a parsed traceback');
    assert.strictEqual(parsed?.exceptionType, 'RuntimeError');
    assert.ok(parsed?.message.includes('failed'));
    assert.strictEqual(parsed?.frames.length, 1);
    assert.ok(parsed?.frames[0].file.endsWith('foo.py'));
    assert.strictEqual(parsed?.frames[0].line, 4);
  });

  test('[Syntax Error] invalid character in identifier', () => {
    const stderr = [
      '  File "script.py", line 1',
      '    def f():',
      '        return π',
      '               ^',
      'SyntaxError: invalid character in identifier',
    ].join('\n');
    const parsed = parsePythonTraceback(stderr);
    assert.strictEqual(parsed, null);
  });

  test('[Syntax Error] unexpected character after line continuation', () => {
    const stderr = [
      '  File "script.py", line 2',
      '    x = 1 \\ 2',
      '           ^',
      'SyntaxError: unexpected character after line continuation character',
    ].join('\n');
    const parsed = parsePythonTraceback(stderr);
    assert.strictEqual(parsed, null);
  });

  test('[Syntax Error] unterminated string literal', () => {
    const stderr = [
      '  File "script.py", line 1',
      '    print("Hello)',
      '          ^',
      'SyntaxError: unterminated string literal (detected at line 1)',
    ].join('\n');
    const parsed = parsePythonTraceback(stderr);
    assert.strictEqual(parsed, null);
  });

  test('[Runtime Error] parses ZeroDivisionError traceback with multiple frames', () => {
    const stderr = [
      'Traceback (most recent call last):',
      '  File "/workspace/self-healing-test/main.py", line 7, in run_zero_division',
      '    explode()',
      '  File "/workspace/self-healing-test/explode.py", line 3, in explode',
      '    x = 1 / 0  # ZeroDivisionError',
      'ZeroDivisionError: division by zero',
      '',
    ].join('\n');

    const parsed = parsePythonTraceback(stderr);
    assert.ok(parsed, 'Expected a parsed traceback');
    assert.strictEqual(parsed?.exceptionType, 'ZeroDivisionError');
    assert.ok(parsed?.message.includes('division by zero'));
    assert.strictEqual(parsed?.frames.length, 2);
    assert.ok(parsed?.frames[0].file.endsWith('main.py'));
    assert.ok(parsed?.frames[1].file.endsWith('explode.py'));
    assert.strictEqual(parsed?.frames[1].line, 3);
  });

  test('[Runtime Error] parses JSONDecodeError with single frame', () => {
    const stderr = [
      'Traceback (most recent call last):',
      '  File "/workspace/self-healing-test/parse_json.py", line 5, in parse_config',
      '    data = json.loads(raw)',
      "json.decoder.JSONDecodeError: Expecting '\}' at: line 1 column 33 (char 32)",
      '',
    ].join('\n');

    const parsed = parsePythonTraceback(stderr);
    assert.ok(parsed, 'Expected a parsed traceback');
    assert.strictEqual(parsed?.exceptionType, 'json.decoder.JSONDecodeError');
    assert.ok(parsed?.message.includes('Expecting'));
    assert.strictEqual(parsed?.frames.length, 1);
    assert.ok(parsed?.frames[0].file.endsWith('parse_json.py'));
    assert.strictEqual(parsed?.frames[0].line, 5);
  });

  test('[Syntax Error] returns null when no traceback header present (e.g., SyntaxError)', () => {
    const stderr = [
      '  File "/tmp/tmp123/untitled.py", line 1',
      '    def f(:',
      '           ^',
      'SyntaxError: invalid syntax',
    ].join('\n');

    const parsed = parsePythonTraceback(stderr);
    assert.strictEqual(parsed, null);
  });

  // === SYNTAX ERRORS ===
  test('[Syntax Error] returns null for missing parentheses SyntaxError', () => {
    const stderr = [
      '  File "script.py", line 1',
      "    print 'Hello'", // Python 3 missing parentheses
      '          ^',
      'SyntaxError: Missing parentheses in call to \"print\". Did you mean print(...)?',
    ].join('\n');
    const parsed = parsePythonTraceback(stderr);
    assert.strictEqual(parsed, null);
  });

  test('[Syntax Error] returns null for unexpected EOF while parsing SyntaxError', () => {
    const stderr = [
      '  File "script.py", line 2',
      '    if True:',
      '            ^',
      'SyntaxError: unexpected EOF while parsing',
    ].join('\n');
    const parsed = parsePythonTraceback(stderr);
    assert.strictEqual(parsed, null);
  });

  test('[Syntax Error] returns null for indentation error', () => {
    const stderr = [
      '  File "script.py", line 3',
      '    print("Hello")',
      '    ^',
      'IndentationError: unexpected indent',
    ].join('\n');
    const parsed = parsePythonTraceback(stderr);
    assert.strictEqual(parsed, null);
  });
});
