/**
 * Offline image OCR. Default engine: Windows.Media.Ocr through PowerShell 5.1
 * (zh-Hans-CN / en-US / ja installed). Optional external command receives the
 * image path as its last argument and prints the text on stdout.
 */
import { createHash, randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { execFileAsync, runPowerShell } from './exec.js';

const MIME_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/gif': 'gif',
};

export function decodeImageDataUrl(dataUrl) {
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i.exec(String(dataUrl ?? '').trim());
  if (match === null) throw new Error('图片数据格式无效（需要 data:image/...;base64,...）');
  const mime = match[1].toLowerCase();
  const extension = MIME_EXT[mime];
  if (extension === undefined) throw new Error(`不支持的图片格式：${mime}`);
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (buffer.length === 0) throw new Error('图片数据为空');
  if (buffer.length > 15 * 1024 * 1024) throw new Error('图片超过 15MB，请先压缩或裁剪');
  return { buffer, mime, extension };
}

async function recognizeExternal(command, imagePath) {
  const trimmed = String(command ?? '').trim();
  if (trimmed === '') throw new Error('未配置外部 OCR 命令');
  const { stdout } = await execFileAsync(trimmed, [imagePath], { timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
  return { text: String(stdout ?? '').trim(), lines: [], engine: 'external', language: '' };
}

/**
 * @param {{dataUrl?: string, imagePath?: string, language?: string, engine?: string, externalCommand?: string}} input
 * @param {{tmpDir: string}} context
 * @returns {Promise<{text: string, lines: string[], language: string, engine: string}>}
 */
export async function recognizeImage(input, { tmpDir }) {
  let imagePath = String(input.imagePath ?? '').trim();
  let tempPath = '';
  if (imagePath === '') {
    const { buffer, extension } = decodeImageDataUrl(input.dataUrl);
    const token = createHash('sha1').update(buffer).digest('hex').slice(0, 12) + randomBytes(3).toString('hex');
    tempPath = path.join(tmpDir, `ocr-${token}.${extension}`);
    await fs.writeFile(tempPath, buffer);
    imagePath = tempPath;
  }
  try {
    if (input.engine === 'external') {
      const result = await recognizeExternal(input.externalCommand, imagePath);
      return { ...result, text: result.text };
    }
    const result = await runPowerShell('ocr.ps1', {
      imagePath,
      language: String(input.language ?? 'zh-Hans-CN'),
    }, { tmpDir, timeoutMs: 120000 });
    const lines = Array.isArray(result.lines) ? result.lines.map(String) : [];
    return {
      text: typeof result.text === 'string' ? result.text : lines.join('\n'),
      lines,
      language: String(result.language ?? input.language ?? ''),
      engine: 'windows',
    };
  } finally {
    if (tempPath !== '') await fs.rm(tempPath, { force: true }).catch(() => {});
  }
}
