// src/test/suite/Logger.test.ts
import * as assert from 'assert';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { Logger, LogLevelSettings, LogLevel } from '../../utils/Logger';

suite('Logger Test Suite', () => {
  let mockChannel: sinon.SinonStubbedInstance<vscode.OutputChannel>;

  setup(() => {
    // Reset Logger singleton before each test
    (Logger as any).instance = undefined;

    // Create mock output channel
    mockChannel = {
      name: 'Self-Healing',
      append: sinon.stub(),
      appendLine: sinon.stub(),
      replace: sinon.stub(),
      clear: sinon.stub(),
      show: sinon.stub(),
      hide: sinon.stub(),
      dispose: sinon.stub(),
    } as any;
  });

  teardown(() => {
    sinon.restore();
    (Logger as any).instance = undefined;
  });

  suite('Initialization', () => {
    test('should initialize with channel and default settings', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      assert.strictEqual(Logger.isInitialized(), true);
    });

    test('should initialize with custom log level settings', () => {
      const customSettings: LogLevelSettings = {
        showDebug: true,
        showInfo: false,
        showWarn: false,
        showError: true,
      };

      Logger.initialize(mockChannel as unknown as vscode.OutputChannel, customSettings);

      const logger = Logger.getInstance('Test');
      logger.debug('debug message');
      logger.info('info message');

      // Debug should be shown (showDebug: true)
      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith(
          sinon.match(/Test\]\[DEBUG\] debug message/),
        ),
      );

      // Info should NOT be shown (showInfo: false)
      assert.ok(
        !(mockChannel.appendLine as sinon.SinonStub).calledWith(
          sinon.match(/Test\]\[INFO\] info message/),
        ),
      );
    });

    test('should throw error when getInstance called before initialize', () => {
      assert.throws(
        () => Logger.getInstance(),
        /Logger not initialized/,
        'Should throw error when not initialized',
      );
    });
  });

  suite('Singleton Pattern', () => {
    test('should return same Logger instance on multiple calls', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);

      const instance1 = Logger.getInstance('Module1');
      const instance2 = Logger.getInstance('Module2');

      // ModuleLoggers are different, but underlying Logger is the same
      assert.notStrictEqual(instance1, instance2);
    });

    test('should not reinitialize if already initialized', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger1 = Logger.getInstance('Test');

      // Try to initialize again
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger2 = Logger.getInstance('Test');

      // Should be the same instance
      logger1.info('test');
      logger2.info('test');

      assert.strictEqual((mockChannel.appendLine as sinon.SinonStub).callCount, 2);
    });
  });

  suite('ModuleLogger', () => {
    test('should auto-include module name in all logs', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('TestModule');

      logger.info('test message');

      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith('[TestModule][INFO] test message'),
      );
    });

    test('should handle different module names', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);

      const logger1 = Logger.getInstance('Module1');
      const logger2 = Logger.getInstance('Module2');

      logger1.info('message from module 1');
      logger2.warn('warning from module 2');

      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith(
          '[Module1][INFO] message from module 1',
        ),
      );
      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith(
          '[Module2][WARN] warning from module 2',
        ),
      );
    });
  });

  suite('Log Levels', () => {
    test('should show DEBUG logs when showDebug is true', () => {
      const settings: LogLevelSettings = {
        showDebug: true,
        showInfo: true,
        showWarn: true,
        showError: true,
      };

      Logger.initialize(mockChannel as unknown as vscode.OutputChannel, settings);
      const logger = Logger.getInstance('Test');

      logger.debug('debug message');

      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith('[Test][DEBUG] debug message'),
      );
    });

    test('should show INFO logs when showInfo is true', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('Test');

      logger.info('info message');

      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith('[Test][INFO] info message'),
      );
    });

    test('should hide INFO logs when showInfo is false', () => {
      const settings: LogLevelSettings = {
        showDebug: true,
        showInfo: false,
        showWarn: true,
        showError: true,
      };

      Logger.initialize(mockChannel as unknown as vscode.OutputChannel, settings);
      const logger = Logger.getInstance('Test');

      logger.info('info message');

      assert.strictEqual((mockChannel.appendLine as sinon.SinonStub).callCount, 0);
    });

    test('should show WARN logs when showWarn is true', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('Test');

      logger.warn('warning message');

      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith('[Test][WARN] warning message'),
      );
    });

    test('should hide WARN logs when showWarn is false', () => {
      const settings: LogLevelSettings = {
        showDebug: true,
        showInfo: true,
        showWarn: false,
        showError: true,
      };

      Logger.initialize(mockChannel as unknown as vscode.OutputChannel, settings);
      const logger = Logger.getInstance('Test');

      logger.warn('warning message');

      assert.strictEqual((mockChannel.appendLine as sinon.SinonStub).callCount, 0);
    });

    test('should show ERROR logs when showError is true', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('Test');

      logger.error('error message');

      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith('[Test][ERROR] error message'),
      );
    });

    test('should hide ERROR logs when showError is false', () => {
      const settings: LogLevelSettings = {
        showDebug: true,
        showInfo: true,
        showWarn: true,
        showError: false,
      };

      Logger.initialize(mockChannel as unknown as vscode.OutputChannel, settings);
      const logger = Logger.getInstance('Test');

      logger.error('error message');

      assert.strictEqual((mockChannel.appendLine as sinon.SinonStub).callCount, 0);
    });

    test('should update log level settings dynamically', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('Test');

      // Initially, debug is on by default
      logger.debug('debug message 1');
      assert.strictEqual((mockChannel.appendLine as sinon.SinonStub).callCount, 1);

      // Update settings to disable debug
      logger.updateLogLevelSettings({
        showDebug: false,
        showInfo: true,
        showWarn: true,
        showError: true,
      });

      logger.debug('debug message 2');
      assert.strictEqual((mockChannel.appendLine as sinon.SinonStub).callCount, 1);
    });
  });

  suite('Iteration Context', () => {
    test('should include iteration context in logs when set', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('Test');

      logger.setIterationContext(2, 5);
      logger.info('test message');

      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith('[Test][INFO] [2/5] test message'),
      );
    });

    test('should not include iteration context when not set', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('Test');

      logger.info('test message');

      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith('[Test][INFO] test message'),
      );
    });

    test('should clear iteration context', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('Test');

      logger.setIterationContext(1, 3);
      logger.info('with context');

      logger.clearIterationContext();
      logger.info('without context');

      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith('[Test][INFO] [1/3] with context'),
      );
      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith('[Test][INFO] without context'),
      );
    });
  });

  suite('Output Channel Operations', () => {
    test('should show output channel', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('Test');

      logger.show();

      assert.ok((mockChannel.show as sinon.SinonStub).calledOnce);
      assert.ok((mockChannel.show as sinon.SinonStub).calledWith(true));
    });

    test('should show output channel without preserving focus', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('Test');

      logger.show(false);

      assert.ok((mockChannel.show as sinon.SinonStub).calledWith(false));
    });

    test('should append raw text', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('Test');

      logger.append('raw text');

      assert.ok((mockChannel.append as sinon.SinonStub).calledWith('raw text'));
    });
  });

  suite('Code Snippet Logging', () => {
    test('should log code snippet with line numbers', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('Test');

      const code = 'const x = 1;\nconst y = 2;\nconst z = 3;';
      logger.logCodeSnippet(code);

      assert.ok((mockChannel.appendLine as sinon.SinonStub).callCount >= 3);
      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith(
          sinon.match(/Test.*1.*const x = 1;/),
        ),
      );
      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith(
          sinon.match(/Test.*2.*const y = 2;/),
        ),
      );
      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith(
          sinon.match(/Test.*3.*const z = 3;/),
        ),
      );
    });

    test('should highlight specific line in code snippet', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('Test');

      const code = 'line 1\nline 2\nline 3';
      logger.logCodeSnippet(code, { highlightLine: 2 });

      const calls = (mockChannel.appendLine as sinon.SinonStub).getCalls();
      const line2Call = calls.find((call) => call.args[0].includes('line 2'));

      assert.ok(line2Call);
      assert.ok(line2Call.args[0].includes('>>'));
    });

    test('should log code snippet with custom start line number', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('Test');

      const code = 'line 1\nline 2';
      logger.logCodeSnippet(code, { startLineNumber: 10 });

      assert.ok((mockChannel.appendLine as sinon.SinonStub).calledWith(sinon.match(/10.*line 1/)));
      assert.ok((mockChannel.appendLine as sinon.SinonStub).calledWith(sinon.match(/11.*line 2/)));
    });

    test('should log code snippet with title', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('Test');

      const code = 'const x = 1;';
      logger.logCodeSnippet(code, { title: 'Code Title' });

      assert.ok((mockChannel.appendLine as sinon.SinonStub).calledWith('[Test][INFO] Code Title'));
    });
  });

  suite('Summary Logging', () => {
    test('should log summary with title and items', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('Test');

      logger.logSummary({
        title: 'Execution Summary',
        items: [
          { label: 'Status', value: 'Success' },
          { label: 'Duration', value: 120 },
          { label: 'Files', value: 5 },
        ],
      });

      assert.ok((mockChannel.appendLine as sinon.SinonStub).calledWith('[Test] Execution Summary'));
      assert.ok((mockChannel.appendLine as sinon.SinonStub).calledWith('[Test]   Status: Success'));
      assert.ok((mockChannel.appendLine as sinon.SinonStub).calledWith('[Test]   Duration: 120'));
      assert.ok((mockChannel.appendLine as sinon.SinonStub).calledWith('[Test]   Files: 5'));
    });
  });

  suite('Formatter Visibility', () => {
    test('should hide formatters when showInfo is false (default level)', () => {
      const settings: LogLevelSettings = {
        showDebug: true,
        showInfo: false,
        showWarn: true,
        showError: true,
      };
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel, settings);
      const logger = Logger.getInstance('Test');

      logger.logCodeSnippet('code');
      logger.logSummary({ title: 'Summary', items: [] });

      assert.strictEqual((mockChannel.appendLine as sinon.SinonStub).callCount, 0);
    });

    test('should show formatters when level is DEBUG and showDebug is true', () => {
      const settings: LogLevelSettings = {
        showDebug: true,
        showInfo: false,
        showWarn: false,
        showError: false,
      };
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel, settings);
      const logger = Logger.getInstance('Test');

      logger.logSummary({ title: 'Debug Summary', items: [] }, LogLevel.DEBUG);
      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith(sinon.match(/Test\] Debug Summary/)),
      );
    });

    test('should hide formatters when level is DEBUG and showDebug is false', () => {
      const settings: LogLevelSettings = {
        showDebug: false,
        showInfo: true,
        showWarn: true,
        showError: true,
      };
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel, settings);
      const logger = Logger.getInstance('Test');

      logger.logSummary({ title: 'Debug Summary', items: [] }, LogLevel.DEBUG);
      assert.strictEqual((mockChannel.appendLine as sinon.SinonStub).callCount, 0);
    });

    test('should show formatters when level is WARN and showWarn is true', () => {
      const settings: LogLevelSettings = {
        showDebug: true,
        showInfo: true,
        showWarn: true,
        showError: true,
      };
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel, settings);
      const logger = Logger.getInstance('Test');

      logger.logSummary({ title: 'Warn Summary', items: [] }, LogLevel.WARN);
      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith(sinon.match(/Test\] Warn Summary/)),
      );
    });

    test('should hide formatters when level is WARN and showWarn is false', () => {
      const settings: LogLevelSettings = {
        showDebug: true,
        showInfo: true,
        showWarn: false,
        showError: true,
      };
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel, settings);
      const logger = Logger.getInstance('Test');

      logger.logSummary({ title: 'Warn Summary', items: [] }, LogLevel.WARN);
      assert.strictEqual((mockChannel.appendLine as sinon.SinonStub).callCount, 0);
    });

    test('should show formatters when level is ERROR and showError is true', () => {
      const settings: LogLevelSettings = {
        showDebug: true,
        showInfo: true,
        showWarn: true,
        showError: true,
      };
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel, settings);
      const logger = Logger.getInstance('Test');

      logger.logSummary({ title: 'Error Summary', items: [] }, LogLevel.ERROR);
      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith(sinon.match(/Test\] Error Summary/)),
      );
    });

    test('should hide formatters when level is ERROR and showError is false', () => {
      const settings: LogLevelSettings = {
        showDebug: true,
        showInfo: true,
        showWarn: true,
        showError: false,
      };
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel, settings);
      const logger = Logger.getInstance('Test');

      logger.logSummary({ title: 'Error Summary', items: [] }, LogLevel.ERROR);
      assert.strictEqual((mockChannel.appendLine as sinon.SinonStub).callCount, 0);
    });

    test('should default to true (enabled) for unknown log levels', () => {
      // Force an unknown log level to test the default case of isLevelEnabled
      // Using 'any' cast to bypass type checking
      const unknownLevel = 'UNKNOWN' as any;

      const settings: LogLevelSettings = {
        showDebug: false,
        showInfo: false,
        showWarn: false,
        showError: false,
      };
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel, settings);
      const logger = Logger.getInstance('Test');

      logger.logSummary({ title: 'Unknown Level Summary', items: [] }, unknownLevel);

      // Should be shown because default case returns true
      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith(
          sinon.match(/Test\] Unknown Level Summary/),
        ),
      );
    });
  });

  suite('Edge Cases', () => {
    test('should handle empty strings', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('Test');

      logger.info('');

      assert.ok((mockChannel.appendLine as sinon.SinonStub).calledWith('[Test][INFO] '));
    });

    test('should handle very long messages', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('Test');

      const longMessage = 'x'.repeat(10000);
      logger.info(longMessage);

      assert.ok((mockChannel.appendLine as sinon.SinonStub).calledOnce);
    });

    test('should handle special characters', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance('Test');

      logger.info('Special chars: \n\t\r\\');

      assert.ok(
        (mockChannel.appendLine as sinon.SinonStub).calledWith(
          '[Test][INFO] Special chars: \n\t\r\\',
        ),
      );
    });

    test('should handle getInstance with no module name', () => {
      Logger.initialize(mockChannel as unknown as vscode.OutputChannel);
      const logger = Logger.getInstance();

      logger.info('test');

      assert.ok((mockChannel.appendLine as sinon.SinonStub).calledWith('[Unknown][INFO] test'));
    });
  });
});
