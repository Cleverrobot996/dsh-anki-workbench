import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DATA_VERSION,
  MAX_BATCHES,
  WorkbenchStore,
  defaultSettings,
  normalizeBatch,
  normalizeSettings,
  resolveDataDir,
} from '../lib/store.js';
import {
  MAX_NOTES,
  batchStatus,
  chunk,
  normalizeChunkSize,
  normalizeNotes,
  validateNoteFields,
} from '../lib/batch.js';
import { WorkbenchRuntime } from '../lib/runtime.js';
import { registerWorkbenchTools } from '../lib/tools.js';

function tmpDir(name) {
  return fs.mkdtemp(path.join(os.tmpdir(), `anki-wb-${name}-`));
}

class FakeAnki {
  constructor({
    fields = ['问题', '答案'],
    decks = ['默认'],
    failAt = null,
    models = ['AAA问答'],
    templates = {},
    cssText = '',
  } = {}) {
    this.fields = fields;
    this.decks = decks;
    this.failAt = failAt;
    this.models = models;
    this.templates = templates;
    this.cssText = cssText;
    this.createdModel = null;
    this.updatedTemplates = null;
    this.updatedCss = null;
    this.calls = [];
    this.nextId = 1000;
    this.deleted = [];
  }

  async version() { this.calls.push('version'); return 6; }
  async modelNames() { this.calls.push('modelNames'); return this.models; }
  async modelFieldNames(name) { this.calls.push(`modelFieldNames:${name}`); return this.fields; }
  async modelTemplates(name) { this.calls.push(`modelTemplates:${name}`); return this.templates; }
  async modelStyling(name) { this.calls.push(`modelStyling:${name}`); return { css: this.cssText }; }
  async createModel(params) {
    this.calls.push(`createModel:${params.modelName}`);
    this.createdModel = params;
    this.models = [...this.models, params.modelName];
    return { id: 1, name: params.modelName };
  }
  async updateModelTemplates(params) {
    this.calls.push('updateModelTemplates');
    this.updatedTemplates = params;
    this.templates = params.model?.templates ?? params.templates;
    return null;
  }
  async updateModelStyling(params) {
    this.calls.push('updateModelStyling');
    this.updatedCss = params;
    this.cssText = params.model?.css ?? params.css;
    return null;
  }
  async deckNames() { this.calls.push('deckNames'); return this.decks; }
  async createDeck(deck) { this.calls.push(`createDeck:${deck}`); this.decks.push(deck); return 1; }
  async canAddNotes(notes) { this.calls.push(`canAddNotes:${notes.length}`); return notes.map(() => true); }
  async addNotes(notes) {
    this.calls.push(`addNotes:${notes.length}`);
    return notes.map((_, index) => {
      if (this.failAt !== null && index === this.failAt) return null;
      this.nextId += 1;
      return this.nextId;
    });
  }
  async addNote() {
    this.calls.push('addNote');
    throw new Error('字段内容不合法');
  }
  async notesInfo(ids) {
    this.calls.push(`notesInfo:${ids.length}`);
    return ids.map((id) => ({
      noteId: id,
      modelName: 'AAA问答',
      tags: ['demo'],
      fields: { 问题: { value: `Q${id}` }, 答案: { value: `A${id}` } },
      cards: [id + 10000],
    }));
  }
  async cardsInfo(ids) {
    this.calls.push(`cardsInfo:${ids.length}`);
    return ids.map((id) => ({
      cardId: id,
      note: id - 10000,
      question: `<style>.card{color:red}</style><div>Q${id}</div>`,
      answer: `<div>A${id}</div>`,
      deckName: '默认',
      modelName: 'AAA问答',
      ord: 0,
    }));
  }
  async forgetCards(ids) { this.calls.push(`forgetCards:${ids.length}`); return null; }
  async deleteNotes(ids) { this.calls.push(`deleteNotes:${ids.length}`); this.deleted.push(...ids); return null; }
  async storeMediaFile(name) { this.calls.push(`storeMediaFile:${name}`); return name; }
}

async function makeRuntime(options = {}) {
  const dir = await tmpDir('runtime');
  const store = new WorkbenchStore(dir);
  const runtime = new WorkbenchRuntime({ store, summarizer: options.summarizer ?? null });
  await runtime.init();
  runtime.anki = new FakeAnki(options);
  return { runtime, store, dir };
}

test('resolveDataDir prefers DSH_PROFILE_DIR', () => {
  assert.equal(resolveDataDir({ DSH_PROFILE_DIR: 'C:\\profiles\\desk' }), path.join('C:\\profiles\\desk', 'anki-workbench'));
  assert.equal(resolveDataDir({ DSH_PROFILE: 'desk' }), path.join(os.homedir(), '.dsh', 'profiles', 'desk', 'anki-workbench'));
});

test('normalizeNotes validates shape, limits, coercion and tags', () => {
  assert.throws(() => normalizeNotes([]), /不能为空/);
  assert.throws(() => normalizeNotes(new Array(MAX_NOTES + 1).fill({ fields: { a: 'x' } })), /最多/);
  assert.throws(() => normalizeNotes([{}]), /fields/);
  assert.throws(() => normalizeNotes([{ fields: { a: '  ' } }]), /都为空/);
  const notes = normalizeNotes([{ fields: { a: 1, b: null }, tags: 'x, y；z' }]);
  assert.deepEqual(notes[0], { fields: { a: '1', b: '' }, tags: ['x', 'y', 'z'] });
  assert.deepEqual(normalizeNotes([{ fields: { a: 'x' } }])[0].fields, { a: 'x' });
});

test('validateNoteFields rejects unknown names and fills every field', () => {
  assert.deepEqual(validateNoteFields({ 问题: 'Q' }, ['问题', '答案']), { 问题: 'Q', 答案: '' });
  assert.throws(() => validateNoteFields({ 题目: 'Q' }, ['问题', '答案']), /未知字段：题目.*问题、答案/s);
  assert.throws(() => validateNoteFields({ 问题: '', 答案: ' ' }, ['问题', '答案']), /都为空/);
});

test('chunk and chunk size clamp', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.equal(normalizeChunkSize(0), 1);
  assert.equal(normalizeChunkSize(999), 200);
  assert.equal(normalizeChunkSize('bad', 50), 50);
  assert.equal(batchStatus({ requested: 3, added: 3 }), 'completed');
  assert.equal(batchStatus({ requested: 3, added: 1, failed: 2 }), 'partial');
});

test('settings merge keeps shape and clamps values', () => {
  const defaults = defaultSettings();
  assert.equal(defaults.version, DATA_VERSION);
  const merged = normalizeSettings(defaults, {
    anki: { url: 'http://127.0.0.1:8765/', timeoutMs: 5 },
    batch: { chunkSize: 999, allowDuplicate: true },
    audio: { format: 'ogg' },
  });
  assert.equal(merged.anki.url, 'http://127.0.0.1:8765');
  assert.equal(merged.anki.timeoutMs, 1000);
  assert.equal(merged.batch.chunkSize, 200);
  assert.equal(merged.batch.allowDuplicate, true);
  assert.equal(merged.audio.format, 'mp3');
  assert.equal(merged.audio.engine, 'auto');
  assert.deepEqual(Object.keys(merged).sort(), Object.keys(defaults).sort());
});

test('store persists settings and batches atomically', async () => {
  const dir = await tmpDir('store');
  const first = new WorkbenchStore(dir);
  await first.init();
  await first.updateSettings({ anki: { url: 'http://127.0.0.1:9999' } });
  await first.saveBatch({ modelName: 'AAA', deckName: '默认', requested: 2, added: 2, noteIds: [1, 2], status: 'completed' });
  const second = new WorkbenchStore(dir);
  await second.init();
  assert.equal(second.getSettings().anki.url, 'http://127.0.0.1:9999');
  assert.equal(second.getBatches().length, 1);
  assert.deepEqual(second.getBatches()[0].noteIds, [1, 2]);
});

test('store recovers from a corrupt settings file', async () => {
  const dir = await tmpDir('corrupt');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'settings.json'), '{not json', 'utf8');
  const store = new WorkbenchStore(dir);
  await store.init();
  assert.equal(store.getSettings().anki.url, 'http://127.0.0.1:8765');
  const files = await fs.readdir(dir);
  assert.ok(files.some((name) => name.startsWith('settings.json.corrupt-')));
});

test('batch history is kept beyond the old 200 limit', async () => {
  const dir = await tmpDir('history');
  const store = new WorkbenchStore(dir);
  await store.init();
  for (let index = 0; index < MAX_BATCHES + 1; index += 1) {
    await store.saveBatch({ requested: 1, added: 1, noteIds: [index + 1], status: 'completed' });
  }
  assert.equal(store.getBatches().length, MAX_BATCHES + 1);
  assert.ok(store.getBatches().some((batch) => batch.noteIds[0] === MAX_BATCHES + 1));
});

test('normalizeBatch fills defaults', () => {
  const batch = normalizeBatch({ status: 'weird', noteIds: [1, '2', 0, -1] });
  assert.equal(batch.status, 'completed');
  assert.deepEqual(batch.noteIds, [1, 2]);
  assert.equal(typeof batch.id, 'string');
});

test('runtime writes a 100-note batch with 3 addNotes calls', async () => {
  const { runtime, store } = await makeRuntime();
  const notes = Array.from({ length: 100 }, (_, index) => ({
    fields: { 问题: `Q${index}`, 答案: `A${index}` },
    tags: ['demo'],
  }));
  const result = await runtime.addNotesBatch({
    modelName: 'AAA问答',
    deckName: '默认',
    notes,
    options: { chunkSize: 40 },
  });
  assert.equal(result.requested, 100);
  assert.equal(result.added, 100);
  assert.equal(result.batchId, store.getBatches()[0].id);
  const addCalls = runtime.anki.calls.filter((call) => call.startsWith('addNotes:'));
  assert.deepEqual(addCalls, ['addNotes:40', 'addNotes:40', 'addNotes:20']);
  assert.equal(runtime.anki.calls.filter((call) => call.startsWith('canAddNotes:')).length, 1);
  assert.equal(store.getBatches()[0].status, 'completed');
  assert.equal(store.getBatches()[0].noteIds.length, 100);
});

test('runtime rejects unknown model, unknown field and missing deck before writing', async () => {
  const { runtime } = await makeRuntime();
  await assert.rejects(runtime.addNotesBatch({ modelName: 'Nope', deckName: '默认', notes: [{ fields: { a: 'x' } }] }), /模板不存在/);
  await assert.rejects(runtime.addNotesBatch({ modelName: 'AAA问答', deckName: '缺失', notes: [{ fields: { 问题: 'x' } }] }), /牌组不存在/);
  await assert.rejects(runtime.addNotesBatch({ modelName: 'AAA问答', deckName: '默认', notes: [{ fields: { 题目: 'x' } }] }), /未知字段：题目/);
  assert.equal(runtime.anki.calls.filter((call) => call.startsWith('addNotes:')).length, 0);
});

test('runtime can create a missing deck', async () => {
  const { runtime } = await makeRuntime();
  const result = await runtime.addNotesBatch({
    modelName: 'AAA问答',
    deckName: '新牌组',
    notes: [{ fields: { 问题: 'Q', 答案: 'A' } }],
    options: { createDeck: true },
  });
  assert.equal(result.added, 1);
  assert.ok(runtime.anki.calls.includes('createDeck:新牌组'));
});

test('runtime honors the createDeck and allowDuplicate settings', async () => {
  const { runtime, store } = await makeRuntime();
  await store.updateSettings({ batch: { createDeck: true, allowDuplicate: true } });
  runtime.anki.canAddNotes = async () => { throw new Error('canAddNotes should be skipped'); };
  const result = await runtime.addNotesBatch({
    modelName: 'AAA问答',
    deckName: '自动创建的牌组',
    notes: [{ fields: { 问题: 'Q', 答案: 'A' } }],
  });
  assert.equal(result.added, 1);
  assert.ok(runtime.anki.calls.includes('createDeck:自动创建的牌组'));
});

test('runtime records duplicates and diagnoses null addNotes entries', async () => {
  const { runtime, store } = await makeRuntime({ failAt: 1 });
  runtime.anki.canAddNotes = async (notes) => notes.map((_, index) => index !== 1);
  const result = await runtime.addNotesBatch({
    modelName: 'AAA问答',
    deckName: '默认',
    notes: [
      { fields: { 问题: 'Q1', 答案: 'A1' } },
      { fields: { 问题: 'Q2', 答案: 'A2' } },
      { fields: { 问题: 'Q3', 答案: 'A3' } },
    ],
  });
  assert.deepEqual(result.duplicates, [2]);
  assert.equal(result.added, 1);
  assert.equal(result.failed.length, 1);
  assert.equal(result.failed[0].index, 3);
  assert.match(result.failed[0].error, /字段内容不合法/);
  assert.equal(store.getBatches()[0].status, 'partial');
});

test('runtime undo deletes only the batch notes and marks it undone', async () => {
  const { runtime, store } = await makeRuntime();
  const result = await runtime.addNotesBatch({
    modelName: 'AAA问答',
    deckName: '默认',
    notes: [{ fields: { 问题: 'Q', 答案: 'A' } }],
  });
  const undone = await runtime.undoBatch({ batchId: result.batchId });
  assert.equal(undone.deleted, 1);
  assert.equal(store.getBatches()[0].status, 'undone');
  assert.deepEqual(runtime.anki.deleted, result.noteIds);
  await assert.rejects(runtime.undoBatch({ batchId: result.batchId }), /已撤销/);
  await assert.rejects(runtime.undoBatch({ batchId: 'missing' }), /不存在/);
});

test('runtime refuses to undo a batch with no notes', async () => {
  const { runtime, store } = await makeRuntime();
  const batch = await store.saveBatch({ requested: 0, added: 0, status: 'completed', noteIds: [] });
  await assert.rejects(runtime.undoBatch({ batchId: batch.id }), /没有可撤销/);
});

test('runtime auto-distills a reusable template and keeps history by date', async () => {
  const { runtime } = await makeRuntime();
  const notes = [{ fields: { 问题: 'Q1', 答案: 'A1' } }];
  await runtime.addNotesBatch({
    modelName: 'AAA问答',
    deckName: '默认',
    notes,
    template: { title: '生物·衰老', summary: '问题取概念，答案取单个事实。', material: '衰老细胞……' },
  });
  const templates = runtime.listTemplates();
  assert.equal(templates.length, 1);
  assert.equal(templates[0].title, '生物·衰老');
  assert.equal(templates[0].summary, '问题取概念，答案取单个事实。');
  assert.equal(templates[0].batchCount, 1);
  assert.deepEqual(templates[0].fields, ['问题', '答案']);

  await runtime.addNotesBatch({
    modelName: 'AAA问答',
    deckName: '默认',
    notes,
    template: { title: '生物·衰老' },
  });
  const reused = runtime.listTemplates();
  assert.equal(reused.length, 1);
  assert.equal(reused[0].batchCount, 2);

  const today = new Date().toISOString().slice(0, 10);
  const filtered = runtime.queryBatches({ from: today, to: today });
  assert.equal(filtered.total, 2);
  assert.equal(filtered.batches.length, 2);
  assert.equal(runtime.queryBatches({ from: '2000-01-01', to: '2000-01-02' }).total, 0);

  const detail = await runtime.batchDetail({ batchId: filtered.batches[0].id });
  assert.equal(detail.notes.length, 1);
  assert.equal(detail.cards.length, 1);
  assert.match(detail.cards[0].question, /Q/);
  assert.doesNotMatch(detail.cards[0].question, /color:red|<style|<div>/);
});

test('runtime re-summarizes a template from a chosen batch', async () => {
  const seen = [];
  const { runtime } = await makeRuntime({
    summarizer: async ({ template, batch, notes }) => {
      seen.push({ template, batch, notes });
      return '模型总结：问题字段取概念，答案只写一个事实。';
    },
  });
  const result = await runtime.addNotesBatch({
    modelName: 'AAA问答',
    deckName: '默认',
    notes: [{ fields: { 问题: 'Q1', 答案: 'A1' } }],
    template: { title: '模型题型', summary: '旧摘要' },
  });
  const template = runtime.listTemplates()[0];
  const updated = await runtime.summarizeTemplateFromBatch({
    templateId: template.id,
    batchId: result.batchId,
  });
  assert.equal(updated.summary, '模型总结：问题字段取概念，答案只写一个事实。');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].notes.length, 1);
  assert.equal(seen[0].template.title, '模型题型');
  await assert.rejects(runtime.summarizeTemplateFromBatch({ templateId: template.id, batchId: 'missing' }), /批次不存在/);
});

test('runtime creates a template from a chosen batch', async () => {
  const seen = [];
  const { runtime, store } = await makeRuntime({
    summarizer: async ({ notes }) => {
      seen.push(notes.length);
      return '从批次总结：问题取概念，答案只写一个事实。';
    },
  });
  const batch = await store.saveBatch({
    modelName: 'AAA问答',
    deckName: '默认',
    requested: 1,
    added: 1,
    noteIds: [],
    notes: [{ fields: { 问题: 'Q1', 答案: 'A1' }, tags: [] }],
  });
  const result = await runtime.createTemplateFromBatch({ batchId: batch.id, title: '批次题型' });
  assert.equal(result.summaryError, '');
  assert.equal(result.template.title, '批次题型');
  assert.equal(result.template.summary, '从批次总结：问题取概念，答案只写一个事实。');
  assert.deepEqual(result.template.fields, ['问题', '答案']);
  assert.deepEqual(seen, [1]);
  assert.equal(runtime.listTemplates().length, 1);
});

test('runtime ensures a new cloze model through AnkiConnect', async () => {
  const { runtime } = await makeRuntime({ models: [] });
  const result = await runtime.ensureModel({
    modelName: '精读挖空卡',
    fields: ['题组', '文字', '解析'],
    cardTemplates: [{ name: '挖空', front: '{{题组}}{{cloze:文字}}', back: '{{题组}}{{cloze:文字}}{{解析}}' }],
    css: '.card{color:#333}',
    isCloze: true,
  });
  assert.equal(result.created, true);
  assert.equal(result.reused, false);
  assert.deepEqual(result.fields, ['题组', '文字', '解析']);
  const created = runtime.anki.createdModel;
  assert.equal(created.modelName, '精读挖空卡');
  assert.deepEqual(created.inOrderFields, ['题组', '文字', '解析']);
  assert.equal(created.isCloze, true);
  assert.equal(created.css, '.card{color:#333}');
  assert.deepEqual(created.cardTemplates[0], {
    name: '挖空',
    front: '{{题组}}{{cloze:文字}}',
    back: '{{题组}}{{cloze:文字}}{{解析}}',
  });
});

test('runtime reuses an identical model and needs confirm to overwrite', async () => {
  const spec = {
    modelName: '精读练习卡',
    fields: ['题组', '题干', '答案', '解析'],
    cardTemplates: [{ name: '练习', front: '{{题组}}{{题干}}', back: '{{FrontSide}}{{答案}}' }],
    css: '.card{}',
  };
  const same = await makeRuntime({
    models: ['精读练习卡'],
    fields: ['题组', '题干', '答案', '解析'],
    templates: { 练习: { Front: '{{题组}}{{题干}}', Back: '{{FrontSide}}{{答案}}' } },
    cssText: '.card{}',
  });
  const reused = await same.runtime.ensureModel(spec);
  assert.equal(reused.created, false);
  assert.equal(reused.reused, true);
  assert.equal(reused.updatedTemplates, false);
  assert.equal(reused.updatedCss, false);
  assert.equal(same.runtime.anki.createdModel, null);
  assert.equal(same.runtime.anki.updatedTemplates, null);

  const stale = await makeRuntime({
    models: ['精读练习卡'],
    fields: ['题组', '题干', '答案', '解析'],
    templates: { 练习: { Front: 'old', Back: 'old' } },
    cssText: '.old{}',
  });
  await assert.rejects(stale.runtime.ensureModel(spec), /confirm=true/);
  const updated = await stale.runtime.ensureModel({ ...spec, confirm: true });
  assert.equal(updated.updatedTemplates, true);
  assert.equal(updated.updatedCss, true);
  assert.ok(stale.runtime.anki.updatedTemplates);
  assert.ok(stale.runtime.anki.updatedCss);
});

test('runtime refuses to change the fields of an existing model', async () => {
  const { runtime } = await makeRuntime({ models: ['精读练习卡'], fields: ['正面', '背面'] });
  await assert.rejects(
    runtime.ensureModel({
      modelName: '精读练习卡',
      fields: ['题组', '题干', '答案', '解析'],
      cardTemplates: [{ name: '练习', front: '{{题组}}', back: '{{答案}}' }],
      css: '',
    }),
    /字段不同/,
  );
});

test('normalizeModelFields rejects bad names', async () => {
  const { runtime } = await makeRuntime({ models: [] });
  await assert.rejects(
    runtime.ensureModel({
      modelName: 'X',
      fields: ['a:b'],
      cardTemplates: [{ name: 'Card 1', front: '{{a}}', back: '{{a}}' }],
      css: '',
    }),
    /字段名不能包含/,
  );
  await assert.rejects(
    runtime.ensureModel({ modelName: '', fields: ['a'], cardTemplates: [{ front: 'f', back: 'b' }], css: '' }),
    /modelName 不能为空/,
  );
});

test('runtime deletes cards by deleting their note, then deletes remaining notes', async () => {
  const { runtime, store } = await makeRuntime();
  const result = await runtime.addNotesBatch({
    modelName: 'AAA问答',
    deckName: '默认',
    notes: [
      { fields: { 问题: 'Q1', 答案: 'A1' } },
      { fields: { 问题: 'Q2', 答案: 'A2' } },
    ],
  });
  const batchId = result.batchId;
  const detail = await runtime.batchDetail({ batchId });
  const cardId = detail.cards[0].cardId;
  await assert.rejects(runtime.deleteBatchCards({ batchId, cardIds: [cardId] }), /confirm=true/);
  await runtime.deleteBatchCards({ batchId, cardIds: [cardId], confirm: true });
  const afterCard = store.findBatch(batchId);
  assert.equal(afterCard.noteIds.length, 1);
  assert.equal(afterCard.deletedCards.length, 1);

  const noteId = afterCard.noteIds[0];
  await runtime.deleteBatchNotes({ batchId, noteIds: [noteId], confirm: true });
  const after = store.findBatch(batchId);
  assert.equal(after.noteIds.length, 0);
  assert.equal(after.status, 'undone');
  assert.ok(after.deletedNoteIds.includes(noteId));
});

test('tool registration exposes the batch contract', async () => {
  const tools = new Map();
  const ctx = { tools: { register: (definition) => { tools.set(definition.name, definition); return () => {}; } } };
  const { runtime } = await makeRuntime();
  registerWorkbenchTools(ctx, runtime);
  assert.deepEqual([...tools.keys()].sort(), [
    'anki_add_notes',
    'anki_media',
    'anki_models',
    'anki_notes',
    'anki_templates',
    'anki_workbench',
  ]);
  const add = tools.get('anki_add_notes');
  assert.deepEqual(add.parameters.required, ['modelName', 'deckName', 'notes']);
  assert.equal(add.parameters.properties.notes.items.required[0], 'fields');
  assert.equal(add.parameters.properties.template.type, 'object');
  assert.equal(add.parameters.additionalProperties, false);
  assert.deepEqual(tools.get('anki_media').parameters.properties.action.enum, ['tts', 'ocr', 'store', 'voices', 'status']);
  const workbench = tools.get('anki_workbench');
  assert.equal(workbench.parameters.properties.confirm.type, 'boolean');
  assert.ok(workbench.parameters.properties.action.enum.includes('deleteCards'));
  await assert.rejects(workbench.execute({ action: 'undo', batchId: 'x' }), /confirm=true/);
  const models = tools.get('anki_models');
  assert.deepEqual(models.parameters.properties.action.enum, ['list', 'get', 'ensure']);
  assert.equal(models.parameters.properties.cardTemplates.items.required[0], 'front');
  assert.equal(models.parameters.additionalProperties, false);
  const templates = tools.get('anki_templates');
  assert.deepEqual(templates.parameters.properties.action.enum, ['list', 'get', 'save', 'summarize', 'delete']);
  assert.equal(templates.parameters.properties.batchId.type, 'string');
});
