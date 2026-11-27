/**
 * Offline TTS through Windows SAPI (System.Speech). Produces a WAV, converts to
 * MP3 with the user's ffmpeg when available, and caches by text+voice+rate.
 */
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { execFileAsync, runPowerShell } from './exec.js';

const VOICE_CACHE_MS = 10 * 60 * 1000;
let voiceCache = { at: 0, voices: [] };
let naturalCache = { key: '', at: 0, value: null };
let ffmpegCache = { at: 0, path: '' };

export async function listNaturalVoices({ lunaDir = '', tmpDir, force = false } = {}) {
  const key = String(lunaDir ?? '');
  if (!force && naturalCache.value !== null && naturalCache.key === key && Date.now() - naturalCache.at < VOICE_CACHE_MS) {
    return naturalCache.value;
  }
  const result = await runPowerShell('natural.ps1', { lunaDir: key }, { tmpDir, timeoutMs: 60000 });
  const value = {
    voices: Array.isArray(result.voices) ? result.voices : [],
    lunaDir: String(result.lunaDir ?? ''),
    helper: String(result.helper ?? ''),
    license: String(result.license ?? ''),
    available: result.available === true,
    error: String(result.error ?? ''),
  };
  naturalCache = { key, at: Date.now(), value };
  return value;
}

export async function listVoices({ tmpDir, force = false } = {}) {
  if (!force && voiceCache.voices.length > 0 && Date.now() - voiceCache.at < VOICE_CACHE_MS) {
    return voiceCache.voices;
  }
  const result = await runPowerShell('voices.ps1', {}, { tmpDir, timeoutMs: 60000 });
  const voices = Array.isArray(result.voices) ? result.voices : [result.voices].filter(Boolean);
  voiceCache = { at: Date.now(), voices };
  return voices;
}

/** Locate ffmpeg: explicit setting first, then the command path. */
export async function findFfmpeg(configuredPath = '') {
  const configured = String(configuredPath ?? '').trim();
  if (configured !== '') {
    try {
      await fs.access(configured);
      return configured;
    } catch {
      // Fall through to auto-detection, the explicit path is stale.
    }
  }
  if (ffmpegCache.path !== '' && Date.now() - ffmpegCache.at < VOICE_CACHE_MS) return ffmpegCache.path;
  try {
    const { stdout } = await execFileAsync('where.exe', ['ffmpeg'], { timeout: 10000 });
    const first = stdout.split(/\r?\n/).map((line) => line.trim()).find((line) => line !== '');
    if (first !== undefined) {
      ffmpegCache = { at: Date.now(), path: first };
      return first;
    }
  } catch {
    // No ffmpeg on PATH.
  }
  ffmpegCache = { at: Date.now(), path: '' };
  return '';
}

export async function probeFfmpeg(configuredPath = '') {
  const found = await findFfmpeg(configuredPath);
  return { ok: found !== '', path: found };
}

/** Cap speech length; a single Anki card never needs more. */
function normalizeSpeechText(text) {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 4000);
}

async function synthWav({ text, voice, rate, volume, tmpDir }) {
  const speech = normalizeSpeechText(text);
  if (speech === '') throw new Error('语音文本为空');
  const token = createHash('sha1').update(`${speech}\u0000${voice}\u0000${rate}\u0000${volume}`).digest('hex').slice(0, 16);
  await fs.mkdir(tmpDir, { recursive: true });
  const wavPath = path.join(tmpDir, `tts-${token}.wav`);
  await fs.rm(wavPath, { force: true }).catch(() => {});
  const result = await runPowerShell('tts.ps1', {
    text: speech,
    voice: String(voice ?? ''),
    rate: Number.isFinite(rate) ? rate : -1,
    volume: Number.isFinite(volume) ? volume : 100,
    outWav: wavPath,
  }, { tmpDir, timeoutMs: 180000 });
  return { wavPath, voice: String(result.voice ?? voice ?? ''), text: speech };
}

async function synthNaturalWav({ text, natural, rate, tmpDir }) {
  const speech = normalizeSpeechText(text);
  if (speech === '') throw new Error('语音文本为空');
  const voicePath = String(natural?.path ?? '');
  if (voicePath === '') throw new Error('未选择自然语音');
  const token = createHash('sha1').update(`natural\u0000${speech}\u0000${voicePath}\u0000${rate}`).digest('hex').slice(0, 16);
  await fs.mkdir(tmpDir, { recursive: true });
  const wavPath = path.join(tmpDir, `tts-natural-${token}.wav`);
  await fs.rm(wavPath, { force: true }).catch(() => {});
  const license = natural?.licenseVersion === '0' ? '' : String(natural?.license ?? '');
  const result = await runPowerShell('natural-tts.ps1', {
    text: speech,
    voicePath,
    lunaDir: String(natural?.lunaDir ?? ''),
    helper: String(natural?.helper ?? ''),
    license,
    rate: Number.isFinite(rate) ? rate : -1,
    outWav: wavPath,
  }, { tmpDir, timeoutMs: 180000 });
  return { wavPath, voice: String(natural?.name ?? result.voice ?? ''), text: speech };
}

async function wavToMp3(wavPath, mp3Path, ffmpegPath) {
  await fs.rm(mp3Path, { force: true }).catch(() => {});
  await execFileAsync(ffmpegPath, [
    '-hide_banner',
    '-loglevel', 'error',
    '-y',
    '-i', wavPath,
    '-codec:a', 'libmp3lame',
    '-q:a', '4',
    mp3Path,
  ], { timeout: 120000 });
  const stat = await fs.stat(mp3Path).catch(() => null);
  if (stat === null || stat.size === 0) throw new Error('ffmpeg 未生成 MP3 文件');
}

/**
 * Synthesize one card's audio into `mediaDir` and return the stored file name.
 * @returns {Promise<{file: string, mediaType: string, voice: string, format: string}>}
 */
export async function prepareAudio({
  text,
  voice = '',
  rate = -1,
  volume = 100,
  format = 'mp3',
  ffmpegPath = '',
  mediaDir,
  tmpDir,
  engine = 'system',
  natural = null,
}) {
  const synthesized = engine === 'natural'
    ? await synthNaturalWav({ text, natural, rate, tmpDir })
    : await synthWav({ text, voice, rate, volume, tmpDir });
  const { wavPath, voice: usedVoice, text: speech } = synthesized;
  await fs.mkdir(mediaDir, { recursive: true });
  const token = createHash('sha1').update(`${speech}\u0000${usedVoice}\u0000${rate}\u0000${volume}\u0000${engine}`).digest('hex').slice(0, 16);
  const wantsMp3 = format === 'mp3';
  const ffmpeg = wantsMp3 ? await findFfmpeg(ffmpegPath) : '';
  const extension = wantsMp3 && ffmpeg !== '' ? 'mp3' : 'wav';
  const fileName = `anki-wb_${token}.${extension}`;
  const destination = path.join(mediaDir, fileName);
  try {
    const existing = await fs.stat(destination).catch(() => null);
    if (existing !== null && existing.size > 0) {
      await fs.rm(wavPath, { force: true }).catch(() => {});
      return { file: fileName, mediaType: extension === 'mp3' ? 'audio/mpeg' : 'audio/wav', voice: usedVoice, format: extension };
    }
    if (extension === 'mp3') {
      await wavToMp3(wavPath, destination, ffmpeg);
      await fs.rm(wavPath, { force: true }).catch(() => {});
    } else {
      await fs.rename(wavPath, destination);
    }
  } catch (error) {
    await fs.rm(wavPath, { force: true }).catch(() => {});
    throw error;
  }
  return { file: fileName, mediaType: extension === 'mp3' ? 'audio/mpeg' : 'audio/wav', voice: usedVoice, format: extension };
}

export async function removeAudioFile(mediaDir, fileName) {
  const target = path.join(mediaDir, path.basename(String(fileName ?? '')));
  await fs.rm(target, { force: true }).catch(() => {});
}
