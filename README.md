# Self-Healing Code – VS Code Extension

The **Self-Healing Code Plugin** is a Visual Studio Code extension that automatically detects runtime errors in a user’s code and proposes intelligent fixes using an LLM-powered repair loop.  
It aims to make debugging seamless by capturing errors, analysing stack traces, and suggesting self-repair patches — all within the editor.

---

## Client Deployment (Production)

For distribution and client operations, use these guides:

- [Deployment and Distribution](./docs/deployment.md)
- [Licensing Integration](./docs/licensing.md)
- [Troubleshooting](./docs/troubleshooting.md)
- [Extension Points](./docs/extension-points.md)

Quick install from latest GitHub release (macOS/Linux):

```bash
curl -fsSL https://raw.githubusercontent.com/AlessioBucaioni/saga/main/scripts/install-latest.sh | bash
```

---

## Getting Started

### 1. Prerequisites

Before running the extension for development, make sure you have the following installed:

| Requirement                                           | Recommended Version   | Purpose                                           |
| ----------------------------------------------------- | --------------------- | ------------------------------------------------- |
| [**VS Code**](https://code.visualstudio.com/)         | ≥ **1.104.0**         | Extension host environment                        |
| [**Node.js**](https://nodejs.org/en/)                 | **v20.x** (or ≥ 18.x) | Required for build scripts                        |
| **npm**                                               | ≥ **9.x**             | Comes with Node                                   |
| [**nvm**](https://github.com/nvm-sh/nvm) _(optional)_ | Latest                | Ensures consistent Node version across developers |

> If using `nvm`, just run `nvm use` in the project folder (it reads `.nvmrc` and switches to Node 20 automatically).

---

### 2. Install Dependencies

Clone the repository and install all dependencies:

```bash
git clone git@github.com:AlessioBucaioni/saga.git
cd saga
npm install
```

This will create the `node_modules/` folder with all build and test dependencies.

---

### 3. Run the Extension in Development Mode

Start the build watcher and debug the extension in VS Code:

1. Open the project folder in **VS Code**.
2. Press **F5** (or go to _Run → Start Debugging_).
3. A new VS Code window opens — this is the **Extension Development Host**.
4. Open the **Command Palette** (`Ctrl+Shift+P` / `Cmd+Shift+P`) and search for:
   - `Self-Healing Code: Start`
   - `Self-Healing Code: Stop`

When you run **Start**, the extension will log activity to the **Output → Self-Healing** channel.

---

## Project Structure

```
self-healing-plugin/
├── src/
│   ├── PresentationLayer/              # VS Code UI-facing components
│   │   ├── commands/                   # Start/Stop commands
│   │   │   ├── startCommand.ts
│   │   │   └── stopCommand.ts
│   │   ├── notification/               # (future) notifications & popups
│   │   └── statusBar/                  # (future) status bar indicators
│   │
│   ├── CoreOrchestrationLayer/         # Coordinates high-level workflow
│   │   ├── HealingProcessManager.ts    # Central orchestrator for the self-healing process
│   │   ├── SelfHealingCoordinator.ts   # (future) main healing pipeline controller
│   │   ├── ConfigurationManager.ts     # Settings, timeout, iterations
│   │   ├── Logger.ts                   # Logging utilities
│   │   └── DeadlineManager.ts          # Manages operation timeouts

│   │
│   ├── BusinessLogicLayer/             # Core logic of the self-healing engine
│   │   ├── execution/
│   │   │   └── pythonExecutionManager.ts
│   │   ├── errorDetection/
│   │   │   └── pythonTracebackParser.ts
│   │   ├── context/
│   │   │   ├── codeContextExtractor.ts # Reads failing file + builds context snippet
│   │   │   └── snapshotManager.ts      # Temporary snapshot for dirty documents
│   │   ├── rollback/                   # (future) rollback logic for failed patches
│   │   ├── codePatcher/                # (future) applying LLM patches to file
│   │   ├── llm/
│   │   │   └── llmService.ts           # (future) Gemini/LLM interaction
│   │   └── contextBuilder.ts           # (future) builds full prompt for LLM
│   │
│   ├── AdapterLayer/                   # External-world adapters
│   │   ├── gemini/
│   │   │   └── geminiApiAdapter.ts     # (future) Gemini API wrapper
│   │   ├── runtime/
│   │   │   └── pythonRuntimeAdapter.ts # (future) advanced runtime integration
│   │   └── filesystem/
│   │       └── fileSystemAdapter.ts    # (future) safe file read/write helpers
│   │
│   └── types/
│       ├── pythonRun.ts               # PythonRunOptions / PythonRunResult
│       ├── runtimeEvents.ts           # RuntimeErrorEvent definition
│       └── codeContext.ts             # CodeContext definition
│
├── dist/                               # Compiled JS output (ignored in Git)
├── .vscode/                            # F5 debug + build tasks
│   ├── launch.json
│   ├── tasks.json
│   └── extensions.json
├── esbuild.js                          # Bundler configuration
├── tsconfig.json                       # TypeScript config
└── package.json                        # Extension manifest + scripts
```

---

## Available npm Scripts

| Command           | Description                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------- |
| `npm run watch`   | Runs both TypeScript type-checker and esbuild in watch mode. Used automatically before debugging. |
| `npm run compile` | Builds the extension once (for testing or packaging).                                             |
| `npm run package` | Builds an optimized `.vsix` package for publishing.                                               |
| `npm run test`    | Runs integration tests with VS Code’s test runner.                                                |

---

## 👨‍💻 Developer Guide

This is a project-specific contribution guide written by the team.
It documents coding conventions, layering rules, and workflow practices
to keep the extension maintainable and consistent for current and future contributors.

👉 [See: docs/best-practices.md](./docs/best-practices.md)

## 🧹 Code Quality: ESLint & Prettier

This project includes **ESLint** (for catching bugs and bad patterns) and **Prettier** (for auto-formatting).  
Both tools are wired so developers don’t need to think about them — just write code and let the tools keep it clean.

---

## 📦 What’s Included?

### ESLint

- Enforces TypeScript safety rules
- Prevents unused imports, unused vars, and async mistakes
- Ensures clean import ordering
- Validates best practices across the whole extension

### Prettier

- Handles all formatting: spacing, quotes, semicolons, indentation, wrapping
- ESLint delegates formatting rules to Prettier (via `eslint-config-prettier`)

---

## 🚀 Running Linting & Formatting

### Lint the entire project

```bash
npm run lint
```

This scans all `.ts` files and reports issues.

### Automatically fix what can be fixed

```bash
npm run lint:fix
```

This runs ESLint in autofix mode + Prettier formatting together.  
Use this before committing if you made bigger changes.

### Format all files manually

```bash
npm run format
```

Runs Prettier across the codebase.

---

## 💡 Workflow: What Developers Need to Do

1. **Write code normally**

2. **When things look odd**, run:

   ```bash
   npm run lint
   ```

3. **Before pushing changes**, run:

   ```bash
   npm run lint:fix
   ```

4. **If ESLint complains**  
   Fix the highlighted issues or run `lint:fix` for basic autofixes.

---

## 🧪 Where the Config Lives

- `eslint.config.mjs` – ESLint rules
- `.prettierrc` – Prettier rules
- `..prettierignore` – ignored paths (`dist`, `out`, `node_modules`, etc.)

Everything is already set up; nothing extra required.

## Features

Describe specific features of your extension including screenshots of your extension in action. Image paths are relative to this README file.

For example if there is an image subfolder under your extension project workspace:

\!\[feature X\]\(images/feature-x.png\)

> Tip: Many popular extensions utilize animations. This is an excellent way to show off your extension! We recommend short, focused animations that are easy to follow.

## Requirements

If you have any requirements or dependencies, add a section describing those and how to install and configure them.

## Extension Settings

Include if your extension adds any VS Code settings through the `contributes.configuration` extension point.

For example:

This extension contributes the following settings:

- `myExtension.enable`: Enable/disable this extension.
- `myExtension.thing`: Set to `blah` to do something.

## Known Issues

Due to an esbuild bug, developers might encounter issues. It is recommended to install the "esbuild problem matchers" extension: [https://marketplace.visualstudio.com/items?itemName=connor4312.esbuild-problem-matchers](https://marketplace.visualstudio.com/items?itemName=connor4312.esbuild-problem-matchers)

Calling out known issues can help limit users opening duplicate issues against your extension.

# Test Instructions

This section explains how to write, run, and maintain tests in this project.

---

## 1. Overview

We use the following testing stack:

| Purpose        | Tool                                                  |
| -------------- | ----------------------------------------------------- |
| Test runner    | **@vscode/test-cli** (runs tests inside real VS Code) |
| Test framework | **Mocha (TDD mode: suite/test)**                      |
| Assertions     | **Chai** or built-in `assert`                         |
| Spies & mocks  | **Sinon**                                             |
| Coverage       | Built-in VS Code test coverage (no NYC needed)        |

## Steps:

Please note that github actions will fail if linting fail

1. Make sure you run first `npm install`
2. Create your test file in src/test/suit
3. Your file should have this format moduleName.test.ts
4. compile the tests: `npm run compile-tests`
5. Run the test `npm test`
6. if you want to test only a certain file you can by `npm test -- --grep "moduleName" `
7. if you want to see coverage report, you need to run `npm run test:coverage`
8. then open the report by `open coverage/index.html`, if on Windows, just open that file anyhow

## If your branch needs tests to run on GitHub Actions for push or pull_request

1. update the workflow config: in `.github/workflows/test.yml`
2. Inside it, modify:

```
on:
  push:
    branches: [ main, your-branch-name ]
  pull_request:
    branches: [ main ]

```

# Complete testable python code

According to this [paper](http://ints.io/daveagp/research/2015/error-frequency.pdf), it investigates the most common error messages that appeared in both python and Java datasets. Results are showen in this [link](https://daveagp.github.io/errors/python.html). The paper's findings are limited to runtime errors, but we focused on runtime errors only

## Top 10 runtime errors

1. `NameError`
2. `EOFError`
3. `ValueError: invalid literal for func() with base #: ''`
4. `TypeError: '' object is not iterable`
5. `TypeError: '' object is not callable`
6. `TypeError: can't multiply sequence by non-int of type ''`
7. `TypeError: unsupported operand type(s) for +: '' and ''`
8. `IndexError: string index out of range`
9. `TypeError: Can't convert '' object to str implicitly`
10. `TypeError: unsupported operand type(s) for //: '' and ''`

Those were included in the tests, but also we added some errors

1. FileNotFoundError
2. parsing error
3. Zero division error
4. FileNotFoundError
5. ImportError
6. AttributeError
7. Recursion
8. Timeout
9. unicode
10. StopIteration

## Release Notes

### 1.0.0

- Added “Self-Healing Code: Start” and “Stop” commands.
- Configured esbuild + tsc watch workflow.
- Integrated output channel logging.

### 1.0.1

Fixed issue #.

### 1.1.0

Added features X, Y, and Z.

---

## Following extension guidelines

Ensure that you've read through the extensions guidelines and follow the best practices for creating your extension.

- [Extension Guidelines](https://code.visualstudio.com/api/references/extension-guidelines)

## Working with Markdown

You can author your README using Visual Studio Code. Here are some useful editor keyboard shortcuts:

- Split the editor (`Cmd+\` on macOS or `Ctrl+\` on Windows and Linux).
- Toggle preview (`Shift+Cmd+V` on macOS or `Shift+Ctrl+V` on Windows and Linux).
- Press `Ctrl+Space` (Windows, Linux, macOS) to see a list of Markdown snippets.

## For more information

- [Visual Studio Code's Markdown Support](http://code.visualstudio.com/docs/languages/markdown)
- [Markdown Syntax Reference](https://help.github.com/articles/markdown-basics/)

**Enjoy!**
