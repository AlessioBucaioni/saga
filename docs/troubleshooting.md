# Troubleshooting Guide

## Installation and Packaging

### `@types/vscode ... greater than engines.vscode ...`

Cause:

- `@types/vscode` version is newer than `engines.vscode` in `package.json`.

Fix:

1. Align versions (recommended: keep them equal).
2. Re-run:
   - `npm run package`
   - `npm run vsix`

### Extension installs but command does not appear

Fix:

1. Confirm VSIX installed:
   - `code --list-extensions | grep self-healing`
2. Reload window:
   - `Developer: Reload Window`
3. Open Command Palette and search `Run Self Healing`.

## Runtime Execution

### `Java runtime not found`

Cause:

- `java` executable is missing in PATH.

Fix:

1. Install a JDK/JRE.
2. Verify:
   - `java -version`
3. Restart VS Code.

### `Code failed to compile/build before execution`

Cause:

- Build/compile failure happened before runtime exception stage.

Fix:

1. Fix environment/toolchain issues first (classpath, compiler, runtime, etc.).
2. Re-run self-healing only after the file can execute.

### `No execution command configured for "<language>"`

Fix:

1. Add command template in `self-healing-plugin.executionCommands`.
2. Example:
   - `"java": "java \"${file}\""`
   - `"python": "python \"${file}\""`

## LLM Provider Errors

### OpenAI `HTTP 429` quota exceeded

Cause:

- API key is valid but plan quota/billing is exhausted.

Fix:

1. Check OpenAI billing/quota.
2. Switch active model/provider.
3. Retry after quota reset.

### Gemini `API_KEY_INVALID`

Cause:

- Invalid/expired API key.

Fix:

1. Update API key in configuration panel.
2. Validate key manually via provider console.

## Licensing

### `License validation failed`

Possible causes:

- missing license key
- missing licensing endpoint URL
- paused/expired/suspended subscription
- endpoint unreachable and no valid cache

Fix:

1. Run `Configure License Key`.
2. Verify `self-healing-plugin.licensing.validationUrl`.
3. Run `Verify License`.
4. Check backend logs for status returned to client.
