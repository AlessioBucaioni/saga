import * as cp from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import * as vscode from 'vscode';

import { RuntimeLogger, RuntimeProcessResult, RuntimeStdinOptions } from './runtimeProcessTypes';
import { spawnCommand } from './spawnProcess';

interface JavaTools {
  javaCommand: string;
  javacCommand: string;
  source: string;
}

export async function runJavaFile(
  scriptPath: string,
  cwd: string,
  timeoutMs: number | undefined,
  logger: RuntimeLogger,
  stdinOptions?: RuntimeStdinOptions,
): Promise<RuntimeProcessResult> {
  let currentStdinInputs = [...(stdinOptions?.initialInputs ?? [])];

  const tools = resolveJavaTools();
  logger.debug(
    `Java tools resolved from ${tools.source}: java="${tools.javaCommand}", javac="${tools.javacCommand}"`,
  );

  // First try Java source-file mode (Java 11+).
  const sourceMode = await spawnCommand(tools.javaCommand, [scriptPath], cwd, timeoutMs, logger, {
    ...stdinOptions,
    initialInputs: currentStdinInputs,
  });
  currentStdinInputs = sourceMode.stdinInputs ?? currentStdinInputs;
  if (sourceMode.exitCode === 0) {
    return { ...sourceMode, stdinInputs: currentStdinInputs };
  }

  // If source-file mode is not available/supported, fall back to javac + java -cp.
  if (!shouldFallbackToJavac(sourceMode.stderr)) {
    return sourceMode;
  }

  logger.info('Java source-file mode failed; falling back to javac + java -cp.');

  const compileResult = await spawnCommand(
    tools.javacCommand,
    [scriptPath],
    cwd,
    timeoutMs,
    logger,
    undefined,
  );
  if (compileResult.exitCode !== 0) {
    return {
      ...compileResult,
      stderr: [sourceMode.stderr, compileResult.stderr].filter(Boolean).join('\n'),
      stdinInputs: currentStdinInputs,
    };
  }

  const className = path.basename(scriptPath, path.extname(scriptPath));
  const { classPath, mainClass } = resolveJavaMainClass(scriptPath, className);
  const runCompiledResult = await spawnCommand(
    tools.javaCommand,
    ['-cp', classPath, mainClass],
    cwd,
    timeoutMs,
    logger,
    {
      ...stdinOptions,
      initialInputs: currentStdinInputs,
    },
  );
  currentStdinInputs = runCompiledResult.stdinInputs ?? currentStdinInputs;

  if (runCompiledResult.exitCode === 0) {
    return { ...runCompiledResult, stdinInputs: currentStdinInputs };
  }

  return {
    ...runCompiledResult,
    stderr: [sourceMode.stderr, runCompiledResult.stderr].filter(Boolean).join('\n'),
    stdinInputs: currentStdinInputs,
  };
}

function shouldFallbackToJavac(stderr: string): boolean {
  const text = stderr.toLowerCase();
  if (!text) {
    return false;
  }

  return (
    text.includes('could not find or load main class') ||
    text.includes('source file mode is not supported') ||
    text.includes('unable to locate a java runtime') ||
    text.includes('no java runtime present')
  );
}

function resolveJavaTools(): JavaTools {
  const executableSuffix = process.platform === 'win32' ? '.exe' : '';
  const toJavaBin = (home: string): string => path.join(home, 'bin', `java${executableSuffix}`);
  const toJavacBin = (home: string): string => path.join(home, 'bin', `javac${executableSuffix}`);

  const rootConfig = vscode.workspace.getConfiguration();
  const javaConfig = vscode.workspace.getConfiguration('java');
  const candidateHomes: Array<{ home: string; source: string }> = [];

  const jdtJavaHome = javaConfig.get<string>('jdt.ls.java.home');
  if (jdtJavaHome && jdtJavaHome.trim().length > 0) {
    candidateHomes.push({ home: jdtJavaHome.trim(), source: 'java.jdt.ls.java.home' });
  }

  const javaHomeSetting = javaConfig.get<string>('home');
  if (javaHomeSetting && javaHomeSetting.trim().length > 0) {
    candidateHomes.push({ home: javaHomeSetting.trim(), source: 'java.home' });
  }

  // Oracle/NetBeans Java extensions often expose these.
  const jdkHomeSetting = rootConfig.get<string>('jdk.jdkhome');
  if (jdkHomeSetting && jdkHomeSetting.trim().length > 0) {
    candidateHomes.push({ home: jdkHomeSetting.trim(), source: 'jdk.jdkhome' });
  }
  const netbeansJdkHomeSetting = rootConfig.get<string>('netbeans.jdkhome');
  if (netbeansJdkHomeSetting && netbeansJdkHomeSetting.trim().length > 0) {
    candidateHomes.push({ home: netbeansJdkHomeSetting.trim(), source: 'netbeans.jdkhome' });
  }

  const runtimes = javaConfig.get<Array<{ path?: string; default?: boolean }>>(
    'configuration.runtimes',
    [],
  );
  if (Array.isArray(runtimes) && runtimes.length > 0) {
    const defaults = runtimes.filter((runtime) => runtime.default && runtime.path);
    const others = runtimes.filter((runtime) => !runtime.default && runtime.path);
    for (const runtime of [...defaults, ...others]) {
      if (runtime.path) {
        candidateHomes.push({
          home: runtime.path.trim(),
          source: 'java.configuration.runtimes',
        });
      }
    }
  }

  if (process.env.JAVA_HOME && process.env.JAVA_HOME.trim().length > 0) {
    candidateHomes.push({ home: process.env.JAVA_HOME.trim(), source: 'JAVA_HOME' });
  }
  if (process.env.JDK_HOME && process.env.JDK_HOME.trim().length > 0) {
    candidateHomes.push({ home: process.env.JDK_HOME.trim(), source: 'JDK_HOME' });
  }

  // macOS: this resolves installed JDKs even when `java` is not in PATH.
  if (process.platform === 'darwin') {
    try {
      const macJavaHome = cp.execFileSync('/usr/libexec/java_home', [], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      const trimmed = macJavaHome.trim();
      if (trimmed.length > 0) {
        candidateHomes.push({ home: trimmed, source: '/usr/libexec/java_home' });
      }
    } catch {
      // ignore: no system-resolvable JDK
    }
  }

  // Try common VS Code extension-managed JDK locations.
  candidateHomes.push(...discoverExtensionManagedJdks());

  const seen = new Set<string>();
  for (const candidate of candidateHomes) {
    if (!candidate.home || seen.has(candidate.home)) {
      continue;
    }
    seen.add(candidate.home);

    const javaBin = toJavaBin(candidate.home);
    if (!fs.existsSync(javaBin)) {
      continue;
    }

    const javacBin = toJavacBin(candidate.home);
    return {
      javaCommand: javaBin,
      javacCommand: fs.existsSync(javacBin) ? javacBin : 'javac',
      source: candidate.source,
    };
  }

  return {
    javaCommand: 'java',
    javacCommand: 'javac',
    source: 'PATH',
  };
}

function discoverExtensionManagedJdks(): Array<{ home: string; source: string }> {
  const homes: Array<{ home: string; source: string }> = [];
  const vscodeGlobalStorage = path.join(
    os.homedir(),
    'Library',
    'Application Support',
    'Code',
    'User',
    'globalStorage',
  );

  const rootsToCheck = [
    path.join(vscodeGlobalStorage, 'redhat.java'),
    path.join(vscodeGlobalStorage, 'oracle.oracle-java'),
    path.join(vscodeGlobalStorage, 'oracle-java'),
  ];

  for (const root of rootsToCheck) {
    if (!fs.existsSync(root)) {
      continue;
    }

    const discovered = collectJdkHomes(root, 5);
    for (const home of discovered) {
      homes.push({ home, source: `extension-storage:${path.basename(root)}` });
    }
  }

  return homes;
}

function collectJdkHomes(root: string, maxDepth: number): string[] {
  const queue: Array<{ dir: string; depth: number }> = [{ dir: root, depth: 0 }];
  const found = new Set<string>();
  const executableSuffix = process.platform === 'win32' ? '.exe' : '';

  while (queue.length > 0) {
    const item = queue.shift();
    if (!item) {
      continue;
    }

    const { dir, depth } = item;
    const javaBin = path.join(dir, 'bin', `java${executableSuffix}`);
    if (fs.existsSync(javaBin)) {
      found.add(dir);
    }

    if (depth >= maxDepth) {
      continue;
    }

    let children: string[] = [];
    try {
      children = fs.readdirSync(dir);
    } catch {
      continue;
    }

    for (const child of children) {
      const childPath = path.join(dir, child);
      try {
        if (fs.statSync(childPath).isDirectory()) {
          queue.push({ dir: childPath, depth: depth + 1 });
        }
      } catch {
        // ignore unreadable paths
      }
    }
  }

  return [...found];
}

function resolveJavaMainClass(
  scriptPath: string,
  className: string,
): { classPath: string; mainClass: string } {
  const defaultResult = {
    classPath: path.dirname(scriptPath),
    mainClass: className,
  };

  let fileContent = '';
  try {
    fileContent = fs.readFileSync(scriptPath, 'utf8');
  } catch {
    return defaultResult;
  }

  const packageMatch = fileContent.match(/^\s*package\s+([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\s*;/m);
  if (!packageMatch) {
    return defaultResult;
  }

  const packageName = packageMatch[1];
  const packageParts = packageName.split('.');

  let classPathRoot = path.dirname(scriptPath);
  let currentDir = classPathRoot;
  let matchedAllSegments = true;

  for (let i = packageParts.length - 1; i >= 0; i--) {
    if (path.basename(currentDir) !== packageParts[i]) {
      matchedAllSegments = false;
      break;
    }
    currentDir = path.dirname(currentDir);
  }

  if (matchedAllSegments) {
    classPathRoot = currentDir;
  }

  return {
    classPath: classPathRoot,
    mainClass: `${packageName}.${className}`,
  };
}
