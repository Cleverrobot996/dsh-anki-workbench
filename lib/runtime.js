/**
 * Batch-first runtime shared by the agent tools and the minimal HTTP page.
 * One batch write = validate once, canAddNotes once, addNotes per chunk, and a
 * persisted history record that can undo exactly the notes it created.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { AnkiConnect, flattenNoteFields } from './anki-connect.js';
import { ensureModel } from './models.js';
import {
  chunk,
  normalizeChunkSize,
  normalizeNotes,
  validateNoteFields,
} from './batch.js';
import { newId, nowIso } from './store.js';
import { listNaturalVoices, listVoices, prepareAudio, probeFfmpeg } from './tts.js';
import { recognizeImage } from './ocr.js';

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_TTS_TEXTS = 50;

function text(value, name, max = 200) {
  const result = String(value ?? '').trim();
  if (result === '') throw new Error(`${name} 不能为空`);
  if (result.length > max) throw new Error(`${name} 太长（上限 ${max} 字符）`);
  return result;
}

// cardsInfo returns full rendered card HTML including the template's CSS.
// The batch detail UI only needs readable question/answer text.
function plainCardText(value, max = 500) {
  let result = String(value ?? '');
  result = result.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
  result = result.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ');
  result = result.replace(/<[^>]+>/g, ' ');
  result = result
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'");
  result = result.replace(/\s+/g, ' ').trim();
  return result.length > max ? `${result.slice(0, max)}…` : result;
}

export class WorkbenchRuntime {
  constructor({ store, summarizer = null }) {
    this.store = store;
    this.summarizer = summarizer;
    this.anki = new AnkiConnect(store.getSettings().anki);
    this.cache = { models: null, decks: null, fields: new Map() };
    this.openRequestedAt = 0;
    this.ready = store.init().then(() => this.applySettings());
  }

  async init() {
    await this.ready;
    return this;
  }

  applySettings() {
    this.anki = new AnkiConnect(this.store.getSettings().anki);
    this.invalidateAnkiCache();
  }

  invalidateAnkiCache() {
    this.cache.models = null;
    this.cache.decks = null;
    this.cache.fields.clear();
  }

  cached(entry, loader) {
    if (entry !== null && Date.now() - entry.at < CACHE_TTL_MS) return entry.value;
    return null;
  }

  async listModels({ fresh = false } = {}) {
    if (fresh) this.cache.models = null;
    const hit = this.cached(this.cache.models);
    if (hit !== null) return hit;
    const models = (await this.anki.modelNames()).slice().sort((a, b) => a.localeCompare(b, 'zh'));
    this.cache.models = { at: Date.now(), value: models };
    return models;
  }

  async listDecks({ fresh = false } = {}) {
    if (fresh) this.cache.decks = null;
    const hit = this.cached(this.cache.decks);
    if (hit !== null) return hit;
    const decks = (await this.anki.deckNames()).slice().sort((a, b) => a.localeCompare(b, 'zh'));
    this.cache.decks = { at: Date.now(), value: decks };
    return decks;
  }

  async modelFields(modelName, { fresh = false } = {}) {
    const name = text(modelName, 'modelName');
    if (fresh) this.cache.fields.delete(name);
    const hit = this.cached(this.cache.fields.get(name) ?? null);
    if (hit !== null) return hit;
    const fields = await this.anki.modelFieldNames(name);
    this.cache.fields.set(name, { at: Date.now(), value: fields });
    return fields;
  }

  /** Create a note type once, then keep it in sync (idempotent; see lib/models.js). */
  async ensureModel(spec) {
    const result = await ensureModel(this.anki, spec);
    this.cache.models = null;
    this.cache.fields.clear();
    return result;
  }

  async health() {
    const settings = this.store.getSettings();
    const ffmpeg = await probeFfmpeg(settings.audio.ffmpegPath);
    let anki;
    try {
      const version = await this.anki.version();
      anki = { ok: true, version };
    } catch (error) {
      anki = { ok: false, version: 0, error: error?.message ?? String(error) };
    }
    let modelCount = 0;
    let deckCount = 0;
    if (anki.ok) {
      try {
        modelCount = (await this.listModels()).length;
        deckCount = (await this.listDecks()).length;
      } catch {
        // Counts are decorative; a failing count should not hide the connection.
      }
    }
    return { ok: anki.ok, anki, ffmpeg, modelCount, deckCount, dataDir: this.store.dir };
  }

  async stats() {
    const batches = this.store.getBatches();
    const undoable = batches.filter((batch) => batch.status !== 'undone' && batch.noteIds.length > 0);
    return {
      batches: batches.length,
      undoable: undoable.length,
      added: batches.reduce((sum, batch) => sum + batch.added, 0),
      recent: batches.slice(0, 5),
    };
  }

  listBatches() {
    return this.store.getBatches();
  }

  /** Validate and write a batch of notes directly into Anki. */
  async addNotesBatch({ modelName, deckName, notes, options = {}, source = 'tool', template = null }) {
    const model = text(modelName, 'modelName');
    const deck = text(deckName, 'deckName');
    const normalized = normalizeNotes(notes);
    const settings = this.store.getSettings();
    const allowDuplicate = typeof options.allowDuplicate === 'boolean'
      ? options.allowDuplicate
      : settings.batch.allowDuplicate;
    const createDeck = typeof options.createDeck === 'boolean' ? options.createDeck : settings.batch.createDeck;
    const width = normalizeChunkSize(options.chunkSize ?? settings.batch.chunkSize, settings.batch.chunkSize);

    const models = await this.listModels();
    if (!models.includes(model)) {
      throw new Error(`模板不存在：${model}；可用模板：${models.join('、')}`);
    }
    const fieldNames = await this.modelFields(model, { fresh: true });
    const prepared = normalized.map((note) => ({
      fields: validateNoteFields(note.fields, fieldNames),
      tags: note.tags,
    }));

    const decks = await this.listDecks();
    if (!decks.includes(deck)) {
      if (!createDeck) {
        throw new Error(`牌组不存在：${deck}；可传 options.createDeck=true 自动创建，或从现有牌组中选择：${decks.join('、')}`);
      }
      await this.anki.createDeck(deck);
      this.cache.decks = null;
    }

    const ankiNote = (note) => ({
      deckName: deck,
      modelName: model,
      fields: note.fields,
      tags: note.tags,
      options: { allowDuplicate, duplicateScope: 'collection' },
    });

    let canAdd;
    if (allowDuplicate) {
      // Duplicate checking would defeat allowDuplicate; addNotes decides instead.
      canAdd = prepared.map(() => true);
    } else {
      canAdd = await this.anki.canAddNotes(prepared.map(ankiNote));
      if (!Array.isArray(canAdd) || canAdd.length !== prepared.length) {
        throw new Error('AnkiConnect canAddNotes 返回长度异常，已中止写入');
      }
    }
    const duplicates = [];
    const pending = [];
    canAdd.forEach((ok, index) => {
      if (ok === true) pending.push({ note: prepared[index], index });
      else duplicates.push(index + 1);
    });

    const batch = await this.store.saveBatch({
      id: newId('batch'),
      createdAt: nowIso(),
      modelName: model,
      deckName: deck,
      requested: normalized.length,
      added: 0,
      duplicates: duplicates.length,
      failed: 0,
      noteIds: [],
      status: 'writing',
      source: source === 'ui' ? 'ui' : 'tool',
    });

    const failures = [];
    const noteIds = [];
    const written = [];
    try {
      for (const part of chunk(pending, width)) {
        const payload = part.map((item) => ankiNote(item.note));
        const ids = await this.anki.addNotes(payload, { timeoutMs: settings.batch.timeoutMs });
        for (let offset = 0; offset < part.length; offset += 1) {
          const id = Array.isArray(ids) ? ids[offset] : null;
          if (Number.isInteger(id) && id > 0) {
            noteIds.push(id);
            written.push({ noteId: id, fields: part[offset].note.fields, tags: part[offset].note.tags });
            continue;
          }
          const diagnosed = await this.diagnoseAdd(ankiNote(part[offset].note));
          if (diagnosed.id !== null) {
            noteIds.push(diagnosed.id);
            written.push({ noteId: diagnosed.id, fields: part[offset].note.fields, tags: part[offset].note.tags });
          } else failures.push({ index: part[offset].index + 1, error: diagnosed.error });
        }
        await this.store.updateBatch(batch.id, {
          added: noteIds.length,
          failed: failures.length,
          noteIds,
          notes: written,
          status: 'writing',
        });
      }
      const status = failures.length === 0 ? 'completed' : noteIds.length === 0 ? 'failed' : 'partial';
      const saved = await this.store.updateBatch(batch.id, {
        added: noteIds.length,
        failed: failures.length,
        noteIds,
        notes: written,
        status,
      });
      this.touchRecentlyWritten(settings, model, deck);
      const savedTemplate = status === 'failed'
        ? null
        : await this.upsertTemplateFromBatch({ model, deck, fieldNames, notes: written, template });
      if (savedTemplate !== null) {
        await this.store.updateBatch(batch.id, { templateId: savedTemplate.id });
      }
      return {
        batchId: saved.id,
        requested: normalized.length,
        added: saved.added,
        duplicates,
        failed: failures,
        noteIds: saved.noteIds,
        modelName: model,
        deckName: deck,
        templateId: savedTemplate?.id ?? '',
        elapsedMs: Date.now() - Date.parse(saved.createdAt),
      };
    } catch (error) {
      await this.store.updateBatch(batch.id, {
        added: noteIds.length,
        failed: failures.length + 1,
        noteIds,
        status: noteIds.length === 0 ? 'failed' : 'partial',
        error: error?.message ?? String(error),
      }).catch(() => {});
      throw error;
    }
  }

  /** addNotes returns null for a failing note; add it once to recover the reason. */
  async diagnoseAdd(note) {
    try {
      const id = await this.anki.addNote(note);
      if (Number.isInteger(id) && id > 0) return { id, error: '' };
      return { id: null, error: 'AnkiConnect 未返回笔记 id' };
    } catch (error) {
      return { id: null, error: error?.message ?? String(error) };
    }
  }

  touchRecentlyWritten(settings, model, deck) {
    if (settings.ui.lastModel === model && settings.ui.lastDeck === deck) return;
    this.store.updateSettings({ ui: { lastModel: model, lastDeck: deck } }).catch(() => {});
  }

  listTemplates({ query = '' } = {}) {
    const keyword = String(query ?? '').trim().toLowerCase();
    const decorate = (template) => ({ ...template, batchCount: template.uses });
    const templates = this.store.getTemplates();
    if (keyword === '') return templates.map(decorate);
    return templates.filter((template) => (
      template.title.toLowerCase().includes(keyword)
      || template.modelName.toLowerCase().includes(keyword)
      || template.summary.toLowerCase().includes(keyword)
    )).map(decorate);
  }

  getTemplate({ templateId, title } = {}) {
    let template = null;
    if (templateId) template = this.store.findTemplate(String(templateId));
    if (template === null && title) {
      const wanted = String(title).trim();
      template = this.store.getTemplates().find((item) => item.title === wanted)
        ?? this.store.getTemplates().find((item) => item.title.includes(wanted));
    }
    if (template === null) throw new Error('未找到该题型；先用 anki_templates list 查看已有题型。');
    return { ...template, batchCount: template.uses };
  }

  async saveTemplate(input = {}) {
    const title = String(input.title ?? '').trim();
    if (title === '') throw new Error('题型标题不能为空');
    const existing = input.id ? this.store.findTemplate(String(input.id)) : null;
    const saved = await this.store.saveTemplate({
      ...existing,
      ...input,
      title,
      examples: Array.isArray(input.examples) ? input.examples : existing?.examples ?? [],
    });
    return saved;
  }

  async deleteTemplate({ templateId }) {
    return this.store.deleteTemplate(text(templateId, 'templateId', 100));
  }

  /** Keep one reusable 题型 per (note type + field shape), updated from the latest batch. */
  async upsertTemplateFromBatch({ model, deck, fieldNames, notes, template }) {
    const provided = template && typeof template === 'object' ? template : {};
    const signature = `${model}|${fieldNames.join(',')}`;
    const existing = this.store.findTemplateBySignature(signature);
    const samples = notes.slice(0, 3).map((note, index) => `${index + 1}. ${fieldNames
      .map((name) => `${name}：${String(note.fields[name] ?? '').replace(/<[^>]+>/g, '').slice(0, 80)}`)
      .join(' | ')}`);
    const autoSummary = [
      `字段顺序：${fieldNames.join('、')}`,
      samples.length > 0 ? `最近一次内容示例：\n${samples.join('\n')}` : '',
    ].filter(Boolean).join('\n\n');
    const title = String(provided.title ?? '').trim()
      || existing?.title
      || `${model}（${fieldNames.length} 字段）`;
    const summary = String(provided.summary ?? '').trim() || existing?.summary || autoSummary;
    const examples = notes.slice(0, 5).map((note) => ({ fields: note.fields, tags: note.tags }));
    return this.store.saveTemplate({
      id: existing?.id,
      createdAt: existing?.createdAt,
      signature,
      title,
      modelName: model,
      deckName: deck,
      fields: fieldNames,
      summary,
      material: String(provided.material ?? existing?.material ?? '').slice(0, 12000),
      examples,
      uses: (existing?.uses ?? 0) + 1,
    });
  }

  /** Re-summarize one saved template from one or more chosen batches. */
  async summarizeTemplateFromBatch({ templateId, batchId, batchIds }) {
    const template = this.getTemplate({ templateId });
    const ids = [...new Set((Array.isArray(batchIds) && batchIds.length > 0 ? batchIds : [batchId])
      .map((value) => String(value ?? '').trim())
      .filter(Boolean))];
    if (ids.length === 0) throw new Error('请至少选择一个批次。');
    const batches = ids.map((id) => {
      const batch = this.store.findBatch(id);
      if (batch === null) throw new Error(`批次不存在：${id}`);
      return batch;
    });
    if (typeof this.summarizer !== 'function') {
      throw new Error('当前环境没有配置模型摘要服务。');
    }
    const notes = [];
    for (const batch of batches) {
      const current = Array.isArray(batch.notes) && batch.notes.length > 0
        ? batch.notes
        : await this.notesForBatch(batch);
      notes.push(...current);
    }
    if (notes.length === 0) throw new Error('所选批次没有可用的笔记内容，无法总结。');
    const summary = await this.summarizer({ template, batch: batches[0], batches, notes });
    return this.store.saveTemplate({
      ...template,
      id: template.id,
      createdAt: template.createdAt,
      summary,
    });
  }

  /** Create (or reuse) a template from one or more batches, then summarize. */
  async createTemplateFromBatch({ batchId, batchIds, title = '' }) {
    const ids = [...new Set((Array.isArray(batchIds) && batchIds.length > 0 ? batchIds : [batchId])
      .map((value) => String(value ?? '').trim())
      .filter(Boolean))];
    if (ids.length === 0) throw new Error('请至少选择一个批次。');
    const batches = ids.map((id) => {
      const batch = this.store.findBatch(id);
      if (batch === null) throw new Error(`批次不存在：${id}`);
      return batch;
    });
    const models = [...new Set(batches.map((batch) => batch.modelName).filter(Boolean))];
    if (models.length > 1) {
      throw new Error(`所选批次使用了不同的 Anki 模板（${models.join('、')}），不能合并为一个题型。`);
    }
    const notes = [];
    for (const batch of batches) {
      const current = Array.isArray(batch.notes) && batch.notes.length > 0
        ? batch.notes
        : await this.notesForBatch(batch);
      notes.push(...current);
    }
    if (notes.length === 0) throw new Error('所选批次没有可用的笔记内容，无法建立题型。');
    const first = batches[0];
    let fields = Object.keys(notes[0]?.fields ?? {}).filter((name) => name !== '编号');
    if (fields.length === 0) fields = await this.modelFields(first.modelName);
    if (fields.length === 0) throw new Error('无法确定该批次的模板字段。');
    const signature = `${first.modelName}|${fields.join(',')}`;
    const existing = this.store.findTemplateBySignature(signature);
    const heading = String(title ?? '').trim()
      || existing?.title
      || `${first.modelName}（${fields.length} 字段）`;
    let template = existing ?? await this.store.saveTemplate({
      signature,
      title: heading,
      modelName: first.modelName,
      deckName: first.deckName,
      fields,
      summary: '',
      material: '',
      examples: notes.slice(0, 5).map((note) => ({ fields: note.fields, tags: note.tags })),
      uses: 0,
    });
    let summaryError = '';
    if (typeof this.summarizer === 'function') {
      try {
        const summary = await this.summarizer({ template, batch: first, batches, notes });
        template = await this.store.saveTemplate({ ...template, summary });
      } catch (error) {
        summaryError = String(error?.message ?? error);
      }
    } else {
      summaryError = '当前环境没有配置模型摘要服务。';
    }
    return { template: { ...template, batchCount: template.uses }, summaryError };
  }

  async notesForBatch(batch) {
    if (!Array.isArray(batch.noteIds) || batch.noteIds.length === 0) return [];
    const infos = [];
    for (const part of chunk(batch.noteIds, 100)) {
      const found = await this.anki.notesInfo(part);
      if (Array.isArray(found)) infos.push(...found);
    }
    return infos.filter(Boolean).map((note) => ({
      noteId: Number(note.noteId),
      fields: flattenNoteFields(note),
      tags: Array.isArray(note.tags) ? note.tags : [],
    }));
  }

  queryBatches({ from = '', to = '', limit = 0, offset = 0 } = {}) {
    let batches = this.store.getBatches();
    const fromDay = String(from ?? '').slice(0, 10);
    const toDay = String(to ?? '').slice(0, 10);
    if (fromDay !== '') batches = batches.filter((batch) => batch.createdAt.slice(0, 10) >= fromDay);
    if (toDay !== '') batches = batches.filter((batch) => batch.createdAt.slice(0, 10) <= toDay);
    const start = Math.max(0, Number(offset) || 0);
    const count = Math.max(0, Number(limit) || 0);
    return {
      batches: count > 0 ? batches.slice(start, start + count) : batches.slice(start),
      total: batches.length,
    };
  }

  /** Live note/card detail for one batch; card and note remain distinct objects. */
  async batchDetail({ batchId }) {
    const id = text(batchId, 'batchId', 100);
    const batch = this.store.findBatch(id);
    if (batch === null) throw new Error(`批次不存在：${id}`);
    if (batch.noteIds.length === 0) return { ...batch, notes: [], cards: [] };
    const noteInfos = [];
    for (const part of chunk(batch.noteIds, 100)) {
      const infos = await this.anki.notesInfo(part);
      if (Array.isArray(infos)) noteInfos.push(...infos);
    }
    const alive = noteInfos.filter((note) => Number(note?.noteId) > 0);
    const cardIds = alive.flatMap((note) => (Array.isArray(note.cards) ? note.cards : []));
    const cardInfos = [];
    for (const part of chunk(cardIds, 100)) {
      const infos = await this.anki.cardsInfo(part);
      if (Array.isArray(infos)) cardInfos.push(...infos);
    }
    const cardMap = new Map(cardInfos.map((card) => [Number(card?.cardId), card]));
    const cards = cardInfos.map((card) => ({
      cardId: Number(card?.cardId),
      noteId: Number(card?.note),
      question: plainCardText(card?.question),
      answer: plainCardText(card?.answer),
      deckName: String(card?.deckName ?? ''),
      modelName: String(card?.modelName ?? ''),
      ord: Number(card?.ord ?? 0),
    }));
    const notes = alive.map((note) => ({
      noteId: Number(note.noteId),
      modelName: String(note.modelName ?? ''),
      tags: Array.isArray(note.tags) ? note.tags : [],
      fields: flattenNoteFields(note),
      cards: (Array.isArray(note.cards) ? note.cards : [])
        .map((cardId) => cardMap.get(Number(cardId)))
        .filter(Boolean)
        .map((card) => ({
          cardId: Number(card.cardId),
          question: plainCardText(card.question),
          answer: plainCardText(card.answer),
          ord: Number(card.ord ?? 0),
        })),
    }));
    return { ...batch, notes, cards };
  }

  async deleteBatchNotes({ batchId, noteIds, confirm }) {
    if (confirm !== true) throw new Error('删除笔记需要 confirm=true');
    const id = text(batchId, 'batchId', 100);
    const batch = this.store.findBatch(id);
    if (batch === null) throw new Error(`批次不存在：${id}`);
    const requested = Array.isArray(noteIds) ? noteIds.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
    const allowed = requested.filter((noteId) => batch.noteIds.includes(noteId));
    if (allowed.length === 0) throw new Error('没有属于该批次的笔记可删除');
    await this.anki.deleteNotes(allowed);
    const remaining = batch.noteIds.filter((noteId) => !allowed.includes(noteId));
    const status = remaining.length === 0 ? 'undone' : 'partial';
    await this.store.updateBatch(id, {
      noteIds: remaining,
      notes: batch.notes.filter((note) => !allowed.includes(note.noteId)),
      deletedNoteIds: [...new Set([...batch.deletedNoteIds, ...allowed])],
      added: remaining.length,
      status,
      undoneAt: remaining.length === 0 ? nowIso() : batch.undoneAt,
    });
    return { batchId: id, deleted: allowed.length, remaining: remaining.length, status };
  }

  async deleteBatchCards({ batchId, cardIds, confirm }) {
    if (confirm !== true) throw new Error('删除卡片需要 confirm=true');
    const id = text(batchId, 'batchId', 100);
    const batch = this.store.findBatch(id);
    if (batch === null) throw new Error(`批次不存在：${id}`);
    const requested = Array.isArray(cardIds) ? cardIds.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
    if (requested.length === 0) throw new Error('cardIds 不能为空');
    const detail = await this.batchDetail({ batchId: id });
    const allowed = requested.filter((cardId) => detail.cards.some((card) => card.cardId === cardId));
    if (allowed.length === 0) throw new Error('没有属于该批次的卡片可删除');

    // AnkiConnect has no delete-card action. A card can only be removed by
    // deleting its note, so this is allowed when every card of that note is
    // selected (or the note has a single card). Partial deletion of a
    // multi-card note would silently keep the other cards.
    const selected = new Set(allowed);
    const noteIdsToDelete = [];
    for (const note of detail.notes) {
      const noteCardIds = (note.cards ?? []).map((card) => Number(card.cardId));
      const picked = noteCardIds.filter((cardId) => selected.has(cardId));
      if (picked.length === 0) continue;
      if (picked.length !== noteCardIds.length) {
        throw new Error(
          `笔记 #${note.noteId} 还有未选中的卡片；AnkiConnect 不支持只删除多卡笔记中的部分卡片。`
          + '请选中该笔记的全部卡片，或整条笔记删除。',
        );
      }
      noteIdsToDelete.push(note.noteId);
    }
    if (noteIdsToDelete.length === 0) throw new Error('没有属于该批次的卡片可删除');

    await this.anki.deleteNotes(noteIdsToDelete);
    const remainingNotes = batch.noteIds.filter((noteId) => !noteIdsToDelete.includes(noteId));
    const deletedCards = [...new Set([...batch.deletedCards, ...allowed])];
    const saved = await this.store.updateBatch(id, {
      noteIds: remainingNotes,
      notes: batch.notes.filter((note) => !noteIdsToDelete.includes(note.noteId)),
      deletedNoteIds: [...new Set([...batch.deletedNoteIds, ...noteIdsToDelete])],
      deletedCards,
      added: remainingNotes.length,
      status: remainingNotes.length === 0 ? 'undone' : batch.status,
      undoneAt: remainingNotes.length === 0 ? nowIso() : batch.undoneAt,
    });
    return { batchId: id, deleted: allowed.length, deletedCards, deletedNoteIds: noteIdsToDelete, status: saved.status };
  }

  /** Delete every note created by one batch (idempotent only while notes exist). */
  async undoBatch({ batchId }) {
    const id = text(batchId, 'batchId', 100);
    const batch = this.store.findBatch(id);
    if (batch === null) throw new Error(`批次不存在：${id}`);
    if (batch.status === 'undone') throw new Error(`批次已撤销：${id}`);
    if (batch.noteIds.length === 0) throw new Error('该批次没有可撤销的笔记');
    try {
      await this.anki.deleteNotes(batch.noteIds);
    } catch (error) {
      throw new Error(`撤销失败：${error?.message ?? String(error)}`);
    }
    const saved = await this.store.updateBatch(id, { status: 'undone', undoneAt: nowIso() });
    return { batchId: saved.id, deleted: saved.noteIds.length, status: saved.status };
  }

  async searchNotes({ query = '', limit = 20 }) {
    const capped = Math.min(100, Math.max(1, Math.trunc(Number(limit) || 20)));
    const ids = await this.anki.findNotes(String(query ?? '').trim() || '*');
    const picked = ids.slice(0, capped);
    const infos = picked.length === 0 ? [] : await this.anki.notesInfo(picked);
    return {
      count: ids.length,
      returned: infos.length,
      notes: infos.map((note) => ({
        noteId: note.noteId,
        modelName: note.modelName,
        tags: note.tags,
        fields: flattenNoteFields(note),
        cards: note.cards,
      })),
    };
  }

  /** TTS: synthesize offline, then store the audio file in Anki media. */
  async tts({ text: single, texts, voice, rate, format, engine }) {
    const settings = this.store.getSettings();
    const requested = ['auto', 'natural', 'system'].includes(engine) ? engine : settings.audio.engine;
    let mode = requested === 'auto' ? 'system' : requested;
    if (requested === 'auto') {
      try {
        const catalog = await listNaturalVoices({ lunaDir: settings.audio.lunaDir, tmpDir: this.store.tmpDir });
        if (catalog.available && catalog.voices.length > 0) mode = 'natural';
      } catch {
        mode = 'system';
      }
    }
    const wantedVoice = String(voice ?? settings.audio.voice ?? '');
    let natural = null;
    let catalog = null;
    if (mode === 'natural') {
      catalog = await listNaturalVoices({ lunaDir: settings.audio.lunaDir, tmpDir: this.store.tmpDir });
      if (!catalog.available || catalog.voices.length === 0) {
        throw new Error(catalog.error || '未找到自然语音；请先安装 Windows 自然语音，并让插件找到 LunaTranslator。');
      }
      natural = catalog.voices.find((item) => item.name === wantedVoice)
        ?? catalog.voices.find((item) => item.name.includes('Xiaoxiao'))
        ?? catalog.voices[0];
      natural = {
        ...natural,
        lunaDir: catalog.lunaDir,
        helper: catalog.helper,
        license: catalog.license,
      };
    }
    const inputs = Array.isArray(texts) ? texts : [single];
    if (inputs.length === 0) throw new Error('text 或 texts 不能为空');
    if (inputs.length > MAX_TTS_TEXTS) throw new Error(`一次最多合成 ${MAX_TTS_TEXTS} 段语音`);
    const clips = [];
    for (const value of inputs) {
      const speech = String(value ?? '').trim();
      if (speech === '') throw new Error('语音文本不能为空');
      const clip = await prepareAudio({
        text: speech,
        voice: mode === 'natural' ? natural.name : wantedVoice,
        rate: Number.isFinite(Number(rate)) ? Number(rate) : settings.audio.rate,
        volume: settings.audio.volume,
        format: format === 'wav' ? 'wav' : settings.audio.format,
        ffmpegPath: settings.audio.ffmpegPath,
        mediaDir: this.store.mediaDir,
        tmpDir: this.store.tmpDir,
        engine: mode,
        natural,
      });
      const data = await fs.readFile(path.join(this.store.mediaDir, clip.file));
      await this.anki.storeMediaFile(clip.file, data.toString('base64'));
      clips.push({
        file: clip.file,
        soundTag: `<br>[sound:${clip.file}]`,
        voice: clip.voice,
        format: clip.format,
        text: speech,
      });
    }
    return { clips, count: clips.length, engine: mode };
  }

  async storeMedia({ filePath, filename }) {
    const source = path.resolve(text(filePath, 'filePath', 2000));
    const stat = await fs.stat(source).catch(() => null);
    if (stat === null || !stat.isFile()) throw new Error(`文件不存在：${source}`);
    const name = String(filename ?? path.basename(source)).replace(/[\\/:*?"<>|]/g, '_').slice(0, 200) || path.basename(source);
    const data = await fs.readFile(source);
    await this.anki.storeMediaFile(name, data.toString('base64'));
    return { file: name, soundTag: `<br>[sound:${name}]`, bytes: data.length };
  }

  async ocr({ imagePath, language, engine }) {
    const settings = this.store.getSettings();
    return recognizeImage({
      imagePath: text(imagePath, 'imagePath', 2000),
      language: language ?? settings.ocr.language,
      engine: engine === 'external' ? 'external' : settings.ocr.engine,
      externalCommand: settings.ocr.externalCommand,
    }, { tmpDir: this.store.tmpDir });
  }

  async voices({ fresh = false } = {}) {
    const settings = this.store.getSettings();
    const voices = await listVoices({ tmpDir: this.store.tmpDir, force: fresh });
    const natural = await listNaturalVoices({
      lunaDir: settings.audio.lunaDir,
      tmpDir: this.store.tmpDir,
      force: fresh,
    });
    const ffmpeg = await probeFfmpeg(settings.audio.ffmpegPath);
    return {
      voices,
      natural: {
        available: natural.available,
        error: natural.error,
        lunaDir: natural.lunaDir,
        voices: natural.voices,
      },
      ffmpeg,
      defaultVoice: settings.audio.voice,
      engine: settings.audio.engine,
    };
  }

  requestOpen() {
    this.openRequestedAt = Date.now();
  }

  consumeOpenRequest() {
    const open = Date.now() - this.openRequestedAt < 15000;
    if (open) this.openRequestedAt = 0;
    return open;
  }
}
