import { spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { isPythonLanguage } from '../../utils/languageUtils';
import { resolvePythonInterpreter } from '../execution/pythonExecutionManager';

export interface ValidationResult {
  ok: boolean;
  code?: string; // if code is ok, the validated code
  reason?: string; // reason for why it failed, sending to orchestrator
}

export interface ValidationContext {
  languageId?: string;
  filePath?: string;
}

export function stripCodeFences(text: string): string {
  const trimmed = text.trim();

  const fenceMatch = trimmed.match(/^```(?:[A-Za-z0-9_+\-#.]*)?\s*([\s\S]*?)```$/i);
  if (fenceMatch) {
    return fenceMatch[1].trim();
  }

  return trimmed;
}

export function checkPythonSyntax(
  code: string,
  pythonCmd = 'python',
): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    // 1. Write code to temp file
    const tmpDir = os.tmpdir();
    const tmpFile = path.join(tmpDir, `self_heal_tmp_${Date.now()}.py`);

    fs.writeFileSync(tmpFile, code, { encoding: 'utf8' });

    // 2. Spawn python -m py_compile <tmpFile>
    const child = spawn(pythonCmd, ['-m', 'py_compile', tmpFile]);

    let stderr = '';

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('close', (exitCode) => {
      try {
        fs.unlinkSync(tmpFile);
      } catch {}

      if (exitCode === 0) {
        resolve({ ok: true });
      } else {
        resolve({
          ok: false,
          error: stderr.trim() || `py_compile exited with code ${exitCode}`,
        });
      }
    });

    child.on('error', (err) => {
      try {
        fs.unlinkSync(tmpFile);
      } catch {}
      resolve({
        ok: false,
        error: `Failed to run python: ${String(err)}`,
      });
    });
  });
}

export async function validateLlmCode(
  parsedCode: string,
  context?: ValidationContext,
): Promise<ValidationResult> {
  const cleaned = stripCodeFences(parsedCode).trim(); //Cleaned code

  if (!cleaned) {
    return {
      ok: false,
      reason: 'LLM returned empty code after cleaning.',
    };
  }

  const shouldValidatePythonSyntax = isPythonLanguage(context?.languageId, context?.filePath);
  if (!shouldValidatePythonSyntax) {
    return {
      ok: true,
      code: cleaned,
    };
  }

  const pythonCmd = await resolvePythonInterpreter();
  const syntax = await checkPythonSyntax(cleaned, pythonCmd);
  if (!syntax.ok) {
    return {
      ok: false,
      reason: `Syntax check failed: ${syntax.error}`,
    };
  }

  return {
    ok: true,
    code: cleaned,
  };
}
