# Running Tests

This document explains how to run the automated tests for the Self-Healing Code plugin.

## Test Suite Overview

The plugin includes **65 automated tests** covering:

- **LLM response parsing** (46 tests) - Extracting and validating Python code from LLM responses
- **Code patch application** (19 tests) - Applying fixes to files

### Test Files

| File                               | Tests | Type        | Coverage                                |
| ---------------------------------- | ----- | ----------- | --------------------------------------- |
| `llmValidator.test.ts`             | 15    | Unit        | Code fence stripping, syntax validation |
| `llmValidator.integration.test.ts` | 31    | Integration | Realistic LLM response patterns         |
| `codePatcher.test.ts`              | 10    | Unit        | Code patching operations                |
| `codePatcher.integration.test.ts`  | 9     | Integration | Complete parse → validate → patch flow  |

## Running Tests

### Run All Tests

```bash
npm test
```

This command will:

1. Compile TypeScript test files (`npm run compile-tests`)
2. Compile the extension (`npm run compile`)
3. Run linting (`npm run lint`)
4. Execute all tests in VS Code test environment

### Run Tests with Coverage

```bash
npm run test:coverage
```

Generates a coverage report in the `coverage/` directory. Open `coverage/index.html` to view detailed coverage information.

### Compile Tests Only

```bash
npm run compile-tests
```

Compiles TypeScript test files to the `out/` directory without running them.

### Watch Mode

```bash
npm run watch-tests
```

Automatically recompiles tests when files change (useful during development).

## Test Output

### Successful Tests

```
✔ 1. Should parse valid Python code without fences (680ms)
✔ 2. Should strip Python code fences with language specifier
```

Tests showing milliseconds (e.g., `680ms`) took longer than 75ms. This helps identify slower tests that:

- Create temporary files
- Call Python interpreter for syntax validation
- Perform file I/O operations

### Failed Tests

```
1 failing
1) Test Suite Name
   Test Name:
   AssertionError: Expected true to be false
```

Failed tests show the assertion error and stack trace for debugging.

## What Gets Tested

### LLM Response Parsing

✅ Markdown code fences (with/without `python` language)  
✅ Plain Python code (no fences)  
✅ Syntax validation via `py_compile`  
✅ Empty/whitespace handling  
✅ Complex Python features (async, decorators, generators)  
✅ Unicode content  
✅ Edge cases (nested structures, comprehensions)

**Note**: JSON object parsing with `patchedCode` field is not yet implemented.

### Code Patch Application

✅ Successful code patching to files  
✅ Workspace API integration  
✅ Error handling (validation failures, file errors)  
✅ Retry healing on validation failure  
✅ Logging and user notifications

## Test Framework

- **Framework**: Mocha (TDD style)
- **Mocking**: Sinon for VS Code API stubs
- **Assertions**: Node.js `assert` module
- **Test Runner**: `@vscode/test-cli` for VS Code extension testing

## Troubleshooting

### Tests Fail with "Python not found"

**Solution**: Ensure Python 3.x is installed and available in PATH.

### Tests Fail with "Cannot load extension"

**Solution**: Run `npm run compile` to build the extension before testing.

### Linting Errors Prevent Tests

**Solution**: Fix linting errors or run `npm run lint:fix` to auto-fix.

### Test Explorer Shows "No tests found"

**Solution**: Compile tests first with `npm run compile-tests`.

## Continuous Integration

Tests run automatically on CI/CD pipelines. Ensure all tests pass before merging:

```bash
npm test
```

Exit code 0 = all tests passed  
Exit code 1 = test failures or errors

## Related Documentation

- [Test Summary](../TEST_SUMMARY.md) - Detailed test coverage
- [Testing Quick Reference](../TESTING_QUICK_REFERENCE.md) - Quick command reference
- [Testing Parse and Apply](./testing-parse-and-apply.md) - Technical test documentation
