/**
 * Run one bundled PowerShell 5.1 script through a UTF-8 JSON payload/result
 * pair. Payload files avoid command-line encoding problems with Chinese text.
 */
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
export const PS_DIR = path.join(moduleDir, 'ps');

export function powershellExe() {
  const root = process.env.SystemRoot ?? process.env.windir ?? 'C:\\Windows';
  return path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

export function execFileAsync(file, args, options = {}) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024, ...options }, (error, stdout, stderr) => {
      if (error) {
        error.stdout = stdout;
        error.stderr = stderr;
        reject(error);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

/**
 * @param {string} scriptName - file under lib/ps (e.g. "tts.ps1").
 * @param {object} payload - JSON-serializable arguments for the script.
 * @param {{ tmpDir: string, timeoutMs?: number }} options
 * @returns {Promise<object>} the script's result object (`{ok, ...}`).
 */
export async function runPowerShell(scriptName, payload, { tmpDir, timeoutMs = 120000 } = {}) {
  const token = crypto.randomBytes(6).toString('hex');
  if (tmpDir) await fs.mkdir(tmpDir, { recursive: true });
  const payloadPath = path.join(tmpDir, `ps-${token}.json`);
  const resultPath = path.join(tmpDir, `ps-${token}.result.json`);
  const scriptPath = path.join(PS_DIR, scriptName);
  await fs.writeFile(payloadPath, JSON.stringify({ ...payload, resultPath }), 'utf8');
  try {
    await execFileAsync(powershellExe(), [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      scriptPath,
      '-PayloadPath',
      payloadPath,
    ], { timeout: timeoutMs });
    const text = await fs.readFile(resultPath, 'utf8');
    const result = JSON.parse(text);
    if (result?.ok !== true) {
      throw new Error(typeof result?.error === 'string' ? result.error : `${scriptName} 执行失败`);
    }
    return result;
  } catch (error) {
    let detail = '';
    try {
      const text = await fs.readFile(resultPath, 'utf8');
      const result = JSON.parse(text);
      if (typeof result?.error === 'string' && result.error !== '') detail = result.error;
    } catch {
      // Fall through to the process error.
    }
    if (detail === '' && typeof error?.stderr === 'string' && error.stderr.trim() !== '') {
      detail = error.stderr.trim().split(/\r?\n/).slice(-3).join(' ');
    }
    throw new Error(detail !== '' ? detail : `${scriptName} 执行失败：${error?.message ?? error}`);
  } finally {
    await fs.rm(payloadPath, { force: true }).catch(() => {});
    await fs.rm(resultPath, { force: true }).catch(() => {});
  }
}
