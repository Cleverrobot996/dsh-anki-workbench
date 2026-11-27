/**
 * Durable state for the batch importer: settings and the history of write
 * batches. One JSON file per concern; mutations are serialized and written
 * atomically so a crash cannot truncate a file.
 */
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export const DATA_VERSION = 3;
export const BATCHES_VERSION = 1;
export const MAX_BATCHES = 200;

/** Resolve the plugin data directory: profile dir when known, else ~/.dsh. */
export function resolveDataDir(env = process.env) {
  const home = os.homedir();
  if (typeof env.DSH_PROFILE_DIR === 'string' && env.DSH_PROFILE_DIR.trim() !== '') {
    return path.join(env.DSH_PROFILE_DIR.trim(), 'anki-workbench');
  }
  if (typeof env.DSH_PROFILE === 'string' && env.DSH_PROFILE.trim() !== '') {
    return path.join(home, '.dsh', 'profiles', env.DSH_PROFILE.trim(), 'anki-workbench');
  }
  return path.join(home, '.dsh', 'anki-workbench');
}

export function newId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

export function nowIso() {
  return new Date().toISOString();
}

export function defaultSettings() {
  return {
    version: DATA_VERSION,
    anki: {
      url: 'http://127.0.0.1:8765',
      apiKey: '',
      timeoutMs: 20000,
    },
    audio: {
      voice: '',
      rate: -1,
      volume: 100,
      format: 'mp3',
      ffmpegPath: '',
      engine: 'auto',
      lunaDir: '',
    },
    ocr: {
      engine: 'windows',
      language: 'zh-Hans-CN',
      externalCommand: '',
    },
    batch: {
      allowDuplicate: false,
      createDeck: false,
      chunkSize: 50,
      timeoutMs: 120000,
    },
    ui: {
      lastDeck: '',
      lastModel: '',
    },
  };
}

function asString(value, fallback, max = 4000) {
  return typeof value === 'string' ? value.slice(0, max) : fallback;
}

function asBoolean(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

function asNumber(value, fallback, min, max) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function asInt(value, fallback, min, max) {
  return Math.trunc(asNumber(value, fallback, min, max));
}

/** Merge an untrusted settings patch into the known shape, dropping old keys. */
export function normalizeSettings(current, patch) {
  const source = current && typeof current === 'object' ? current : defaultSettings();
  const input = patch && typeof patch === 'object' ? patch : {};
  const anki = input.anki && typeof input.anki === 'object' ? input.anki : {};
  const audio = input.audio && typeof input.audio === 'object' ? input.audio : {};
  const ocr = input.ocr && typeof input.ocr === 'object' ? input.ocr : {};
  const batch = input.batch && typeof input.batch === 'object' ? input.batch : {};
  const ui = input.ui && typeof input.ui === 'object' ? input.ui : {};

  const ankiBase = source.anki ?? defaultSettings().anki;
  const audioBase = source.audio ?? defaultSettings().audio;
  const ocrBase = source.ocr ?? defaultSettings().ocr;
  const batchBase = source.batch ?? defaultSettings().batch;
  const uiBase = source.ui ?? defaultSettings().ui;

  return {
    version: DATA_VERSION,
    anki: {
      url: asString(anki.url, asString(ankiBase.url, 'http://127.0.0.1:8765'), 500).trim().replace(/\/+$/, '') || 'http://127.0.0.1:8765',
      apiKey: asString(anki.apiKey, asString(ankiBase.apiKey, ''), 500),
      timeoutMs: asInt(anki.timeoutMs, asInt(ankiBase.timeoutMs, 20000, 1000, 300000), 1000, 300000),
    },
    audio: {
      voice: asString(audio.voice, asString(audioBase.voice, ''), 200),
      rate: asNumber(audio.rate, asNumber(audioBase.rate, -1, -10, 10), -10, 10),
      volume: asInt(audio.volume, asInt(audioBase.volume, 100, 0, 100), 0, 100),
      format: asString(audio.format, audioBase.format === 'wav' ? 'wav' : 'mp3', 8) === 'wav' ? 'wav' : 'mp3',
      ffmpegPath: asString(audio.ffmpegPath, asString(audioBase.ffmpegPath, ''), 1000),
      engine: ['auto', 'system', 'natural'].includes(asString(audio.engine, audioBase.engine, 20))
        ? asString(audio.engine, audioBase.engine, 20)
        : 'auto',
      lunaDir: asString(audio.lunaDir, asString(audioBase.lunaDir, ''), 1000),
    },
    ocr: {
      engine: asString(ocr.engine, ocrBase.engine === 'external' ? 'external' : 'windows', 20) === 'external' ? 'external' : 'windows',
      language: asString(ocr.language, asString(ocrBase.language, 'zh-Hans-CN'), 40) || 'zh-Hans-CN',
      externalCommand: asString(ocr.externalCommand, asString(ocrBase.externalCommand, ''), 1000),
    },
    batch: {
      allowDuplicate: asBoolean(batch.allowDuplicate, asBoolean(batchBase.allowDuplicate, false)),
      createDeck: asBoolean(batch.createDeck, asBoolean(batchBase.createDeck, false)),
      chunkSize: asInt(batch.chunkSize, asInt(batchBase.chunkSize, 50, 1, 200), 1, 200),
      timeoutMs: asInt(batch.timeoutMs, asInt(batchBase.timeoutMs, 120000, 1000, 600000), 1000, 600000),
    },
    ui: {
      lastDeck: asString(ui.lastDeck, asString(uiBase.lastDeck, ''), 200),
      lastModel: asString(ui.lastModel, asString(uiBase.lastModel, ''), 200),
    },
  };
}

const BATCH_STATUSES = new Set(['writing', 'completed', 'partial', 'failed', 'undone']);
const MAX_TEMPLATES = 200;

function normalizeStoredNotes(input) {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 200).map((item) => {
    const note = item && typeof item === 'object' ? item : {};
    const fields = {};
    if (note.fields && typeof note.fields === 'object' && !Array.isArray(note.fields)) {
      for (const [name, value] of Object.entries(note.fields)) {
        fields[asString(name, '', 200)] = asString(value, '', 4000);
      }
    }
    return {
      noteId: Number.isInteger(Number(note.noteId)) && Number(note.noteId) > 0 ? Number(note.noteId) : 0,
      fields,
      tags: Array.isArray(note.tags) ? note.tags.map((tag) => asString(tag, '', 100)).filter(Boolean).slice(0, 20) : [],
    };
  });
}

export function normalizeTemplate(input) {
  const source = input && typeof input === 'object' ? input : {};
  const modelName = asString(source.modelName, '', 200);
  const fields = Array.isArray(source.fields)
    ? source.fields.map((field) => asString(field, '', 200)).filter(Boolean).slice(0, 100)
    : [];
  const examples = Array.isArray(source.examples)
    ? source.examples.slice(0, 8).map((example) => {
      const item = example && typeof example === 'object' ? example : {};
      const values = {};
      if (item.fields && typeof item.fields === 'object') {
        for (const [name, value] of Object.entries(item.fields)) {
          values[asString(name, '', 200)] = asString(value, '', 4000);
        }
      }
      return {
        fields: values,
        tags: Array.isArray(item.tags) ? item.tags.map((tag) => asString(tag, '', 100)).filter(Boolean).slice(0, 20) : [],
      };
    })
    : [];
  const now = nowIso();
  return {
    id: typeof source.id === 'string' && source.id !== '' ? source.id : newId('template'),
    signature: asString(source.signature, modelName ? `${modelName}|${fields.join(',')}` : '', 600),
    title: asString(source.title, modelName || '未命名题型', 200),
    modelName,
    deckName: asString(source.deckName, '', 200),
    fields,
    summary: asString(source.summary, '', 8000),
    material: asString(source.material, '', 12000),
    examples,
    uses: asInt(source.uses, 0, 0, 1000000),
    createdAt: typeof source.createdAt === 'string' ? source.createdAt : now,
    updatedAt: typeof source.updatedAt === 'string' ? source.updatedAt : now,
  };
}

export function normalizeBatch(input) {
  const source = input && typeof input === 'object' ? input : {};
  const noteIds = Array.isArray(source.noteIds)
    ? source.noteIds.map(Number).filter((id) => Number.isInteger(id) && id > 0)
    : [];
  const status = BATCH_STATUSES.has(source.status) ? source.status : 'completed';
  return {
    id: typeof source.id === 'string' && source.id !== '' ? source.id : newId('batch'),
    createdAt: typeof source.createdAt === 'string' ? source.createdAt : nowIso(),
    modelName: asString(source.modelName, '', 200),
    deckName: asString(source.deckName, '', 200),
    requested: asInt(source.requested, 0, 0, 1000000),
    added: asInt(source.added, 0, 0, 1000000),
    duplicates: asInt(source.duplicates, 0, 0, 1000000),
    failed: asInt(source.failed, 0, 0, 1000000),
    noteIds,
    notes: normalizeStoredNotes(source.notes),
    templateId: asString(source.templateId, '', 100),
    deletedCards: Array.isArray(source.deletedCards)
      ? source.deletedCards.map(Number).filter((id) => Number.isInteger(id) && id > 0).slice(0, 5000)
      : [],
    deletedNoteIds: Array.isArray(source.deletedNoteIds)
      ? source.deletedNoteIds.map(Number).filter((id) => Number.isInteger(id) && id > 0).slice(0, 1000)
      : [],
    status,
    source: asString(source.source, 'tool', 20) === 'ui' ? 'ui' : 'tool',
    error: asString(source.error, '', 2000),
    undoneAt: typeof source.undoneAt === 'string' ? source.undoneAt : '',
  };
}

export class WorkbenchStore {
  constructor(dir = resolveDataDir()) {
    this.dir = dir;
    this.mediaDir = path.join(dir, 'media');
    this.tmpDir = path.join(dir, 'tmp');
    this.settingsPath = path.join(dir, 'settings.json');
    this.batchesPath = path.join(dir, 'batches.json');
    this.templatesPath = path.join(dir, 'templates.json');
    this.settings = defaultSettings();
    this.batches = [];
    this.templates = [];
    this.writeQueue = Promise.resolve();
  }

  async init() {
    await fs.mkdir(this.dir, { recursive: true });
    await fs.mkdir(this.mediaDir, { recursive: true });
    await fs.mkdir(this.tmpDir, { recursive: true });
    const rawSettings = await this.readJson(this.settingsPath, null);
    this.settings = normalizeSettings(rawSettings, rawSettings ?? {});
    const rawBatches = await this.readJson(this.batchesPath, null);
    const list = Array.isArray(rawBatches?.batches) ? rawBatches.batches : [];
    this.batches = list.map(normalizeBatch);
    const rawTemplates = await this.readJson(this.templatesPath, null);
    const templateList = Array.isArray(rawTemplates?.templates) ? rawTemplates.templates : [];
    this.templates = templateList.map(normalizeTemplate).slice(0, MAX_TEMPLATES);
    await this.writeJson(this.settingsPath, this.settings);
    if (rawBatches === null) await this.writeJson(this.batchesPath, { version: BATCHES_VERSION, batches: this.batches });
    if (rawTemplates === null) await this.writeJson(this.templatesPath, { version: 1, templates: this.templates });
    return this;
  }

  async readJson(file, fallback) {
    let text;
    try {
      text = await fs.readFile(file, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT') return fallback;
      throw error;
    }
    try {
      return JSON.parse(text);
    } catch {
      const backup = `${file}.corrupt-${Date.now()}`;
      await fs.rename(file, backup).catch(() => {});
      return fallback;
    }
  }

  async writeJson(file, value) {
    const task = async () => {
      const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
      await fs.writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
      await fs.rename(tmp, file);
    };
    const run = this.writeQueue.then(task, task);
    this.writeQueue = run.catch(() => {});
    return run;
  }

  getSettings() {
    return this.settings;
  }

  async updateSettings(patch) {
    this.settings = normalizeSettings(this.settings, patch);
    await this.writeJson(this.settingsPath, this.settings);
    return this.settings;
  }

  getBatches() {
    return this.batches;
  }

  findBatch(id) {
    return this.batches.find((batch) => batch.id === id) ?? null;
  }

  async saveBatch(input) {
    const batch = normalizeBatch(input);
    this.batches = [batch, ...this.batches.filter((item) => item.id !== batch.id)];
    await this.writeJson(this.batchesPath, { version: BATCHES_VERSION, batches: this.batches });
    return batch;
  }

  async updateBatch(id, patch) {
    const index = this.batches.findIndex((batch) => batch.id === id);
    if (index === -1) throw new Error(`批次不存在：${id}`);
    const merged = normalizeBatch({ ...this.batches[index], ...patch, id });
    this.batches[index] = merged;
    await this.writeJson(this.batchesPath, { version: BATCHES_VERSION, batches: this.batches });
    return merged;
  }

  /** Drop the oldest already-undone batches first; never prefer dropping undoable ones. */
  pruneBatches() {
    while (this.batches.length > MAX_BATCHES) {
      const undone = this.batches.map((batch) => batch.status).lastIndexOf('undone');
      if (undone !== -1) this.batches.splice(undone, 1);
      else this.batches.pop();
    }
  }

  getTemplates() {
    return this.templates;
  }

  findTemplate(id) {
    return this.templates.find((template) => template.id === id) ?? null;
  }

  findTemplateBySignature(signature) {
    return this.templates.find((template) => template.signature === signature) ?? null;
  }

  async saveTemplate(input) {
    const template = normalizeTemplate({ ...input, updatedAt: nowIso() });
    this.templates = [template, ...this.templates.filter((item) => item.id !== template.id)].slice(0, MAX_TEMPLATES);
    await this.writeJson(this.templatesPath, { version: 1, templates: this.templates });
    return template;
  }

  async deleteTemplate(id) {
    const before = this.templates.length;
    this.templates = this.templates.filter((template) => template.id !== id);
    if (this.templates.length === before) throw new Error(`题型不存在：${id}`);
    await this.writeJson(this.templatesPath, { version: 1, templates: this.templates });
    return { id };
  }
}
