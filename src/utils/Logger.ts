import * as vscode from 'vscode';

/**
 * Log levels for the logger
 */
export enum LogLevel {
  DEBUG = 'DEBUG',
  INFO = 'INFO',
  WARN = 'WARN',
  ERROR = 'ERROR',
}

/**
 * Log level settings from configuration
 */
export interface LogLevelSettings {
  showDebug: boolean;
  showInfo: boolean;
  showWarn: boolean;
  showError: boolean;
}

/**
 * Centralized logging utility for the self-healing plugin.
 * Provides consistent formatting, log levels, and iteration context tracking.
 *
 * Log Levels:
 * - DEBUG: Verbose logging (e.g., full LLM prompts, detailed state)
 * - INFO: Normal operation logs (default)
 * - WARN: Warning messages
 * - ERROR: Error messages
 *
 * Log levels are controlled via the settings UI in ConfigurationManager.
 */
export class Logger {
  private static instance: Logger;
  private channel: vscode.OutputChannel;
  private logLevelSettings: LogLevelSettings = {
    showDebug: true,
    showInfo: true,
    showWarn: true,
    showError: true,
  };
  private iterationContext: { current: number; max: number } | null = null;

  private constructor(channel: vscode.OutputChannel, logLevelSettings?: LogLevelSettings) {
    this.channel = channel;

    if (logLevelSettings) {
      this.logLevelSettings = logLevelSettings;
    }
  }

  /**
   * Initialize the Logger singleton
   */
  static initialize(channel: vscode.OutputChannel, logLevelSettings?: LogLevelSettings): void {
    if (!Logger.instance) {
      Logger.instance = new Logger(channel, logLevelSettings);
    }
  }

  /**
   * Get a logger instance for a specific module
   * Returns a wrapper that automatically includes the module name in all logs
   */
  static getInstance(moduleName?: string): ModuleLogger {
    if (!Logger.instance) {
      throw new Error('Logger not initialized. Call Logger.initialize() first.');
    }
    return new ModuleLogger(Logger.instance, moduleName || 'Unknown');
  }

  /**
   * Check if Logger has been initialized
   */
  static isInitialized(): boolean {
    return Logger.instance !== undefined;
  }

  /**
   * Reset the Logger singleton (for testing purposes)
   */
  static reset(): void {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Logger.instance = undefined as any;
  }

  /**
   * Update log level settings (called when user changes settings)
   */
  updateLogLevelSettings(settings: LogLevelSettings): void {
    this.logLevelSettings = settings;
  }

  /**
   * Set iteration context for automatic inclusion in logs
   */
  setIterationContext(current: number, max: number): void {
    this.iterationContext = { current, max };
  }

  /**
   * Clear iteration context
   */
  clearIterationContext(): void {
    this.iterationContext = null;
  }

  /**
   * Get iteration context string
   */
  private getIterationPrefix(): string {
    if (this.iterationContext) {
      return `[${this.iterationContext.current}/${this.iterationContext.max}] `;
    }
    return '';
  }

  /**
   * Show the output channel
   */
  show(preserveFocus: boolean = true): void {
    this.channel.show(preserveFocus);
  }

  /**
   * Internal log method
   */
  private log(levelLabel: string, shouldShow: boolean, module: string, message: string): void {
    if (!shouldShow) {
      return;
    }

    const iterationPrefix = this.getIterationPrefix();
    const formattedMessage = `[${module}]${levelLabel} ${iterationPrefix}${message}`;

    this.channel.appendLine(formattedMessage);
  }

  /**
   * Log debug message (most verbose)
   */
  debug(module: string, message: string): void {
    this.log('[DEBUG]', this.logLevelSettings.showDebug, module, message);
  }

  /**
   * Log info message (normal operation)
   */
  info(module: string, message: string): void {
    this.log('[INFO]', this.logLevelSettings.showInfo, module, message);
  }

  /**
   * Log warning message
   */
  warn(module: string, message: string): void {
    this.log('[WARN]', this.logLevelSettings.showWarn, module, message);
  }

  /**
   * Log error message
   */
  error(module: string, message: string): void {
    this.log('[ERROR]', this.logLevelSettings.showError, module, message);
  }

  /**
   * Helper to check if a specific level is enabled
   */
  private isLevelEnabled(level: LogLevel): boolean {
    switch (level) {
      case LogLevel.DEBUG:
        return this.logLevelSettings.showDebug;
      case LogLevel.INFO:
        return this.logLevelSettings.showInfo;
      case LogLevel.WARN:
        return this.logLevelSettings.showWarn;
      case LogLevel.ERROR:
        return this.logLevelSettings.showError;
      default:
        return true;
    }
  }

  /**
   * Log code snippet with line numbers
   */
  logCodeSnippet(
    module: string,
    code: string,
    options?: {
      title?: string;
      highlightLine?: number;
      startLineNumber?: number;
      level?: LogLevel;
    },
  ): void {
    const level = options?.level || LogLevel.INFO;
    if (!this.isLevelEnabled(level)) {
      return;
    }

    if (options?.title) {
      this.log(`[${level}]`, true, module, options.title);
    }

    const lines = code.split(/\r?\n/);
    const startLine = options?.startLineNumber ?? 1;

    lines.forEach((line, idx) => {
      const lineNumber = startLine + idx;
      const marker = lineNumber === options?.highlightLine ? '>>' : '  ';
      const paddedLineNum = lineNumber.toString().padStart(4, ' ');
      this.channel.appendLine(`[${module}] ${marker} ${paddedLineNum} | ${line}`);
    });
  }

  /**
   * Log execution summary
   */
  logSummary(
    module: string,
    summary: {
      title: string;
      items: Array<{ label: string; value: string | number }>;
    },
    level: LogLevel = LogLevel.INFO,
  ): void {
    if (!this.isLevelEnabled(level)) {
      return;
    }
    const delimiter = '-'.repeat(summary.title.length + 4);
    this.channel.appendLine(`[${module}] ${delimiter}`);
    this.channel.appendLine(`[${module}] ${summary.title}`);
    this.channel.appendLine(`[${module}] ${delimiter}`);

    summary.items.forEach((item) => {
      this.channel.appendLine(`[${module}]   ${item.label}: ${item.value}`);
    });

    this.channel.appendLine(`[${module}] ${delimiter}`);
  }

  /**
   * Append raw text without formatting (for streaming output)
   */
  append(text: string): void {
    this.channel.append(text);
  }
}

/**
 * Module-specific logger wrapper that automatically includes module name
 */
export class ModuleLogger {
  constructor(
    private logger: Logger,
    private moduleName: string,
  ) {}

  /**
   * Log debug message
   */
  debug(message: string): void {
    this.logger.debug(this.moduleName, message);
  }

  /**
   * Log info message
   */
  info(message: string): void {
    this.logger.info(this.moduleName, message);
  }

  /**
   * Log warning message
   */
  warn(message: string): void {
    this.logger.warn(this.moduleName, message);
  }

  /**
   * Log error message
   */
  error(message: string): void {
    this.logger.error(this.moduleName, message);
  }

  /**
   * Log code snippet with line numbers
   */
  logCodeSnippet(
    code: string,
    options?: {
      title?: string;
      highlightLine?: number;
      startLineNumber?: number;
      level?: LogLevel;
    },
  ): void {
    this.logger.logCodeSnippet(this.moduleName, code, options);
  }

  /**
   * Log execution summary
   */
  logSummary(
    summary: {
      title: string;
      items: Array<{ label: string; value: string | number }>;
    },
    level?: LogLevel,
  ): void {
    this.logger.logSummary(this.moduleName, summary, level);
  }

  /**
   * Append raw text without formatting (for streaming output)
   */
  append(text: string): void {
    this.logger.append(text);
  }

  /**
   * Show the output channel
   */
  show(preserveFocus: boolean = true): void {
    this.logger.show(preserveFocus);
  }

  /**
   * Set iteration context for automatic inclusion in logs
   */
  setIterationContext(current: number, max: number): void {
    this.logger.setIterationContext(current, max);
  }

  /**
   * Clear iteration context
   */
  clearIterationContext(): void {
    this.logger.clearIterationContext();
  }

  /**
   * Update log level settings (called when user changes settings)
   */
  updateLogLevelSettings(settings: LogLevelSettings): void {
    this.logger.updateLogLevelSettings(settings);
  }
}
