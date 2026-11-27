// Lightweight browser-module smoke test: verifies client.js loads under the
// ModuleLoader contract, registers the two slots, and renders the page with a
// stubbed React. It does not exercise effects/network.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const code = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8');

const React = {
  createElement: (type, props, ...children) => {
    const merged = props ?? {};
    if (children.length > 0) merged.children = children.length === 1 ? children[0] : children;
    return { type, props: merged, children };
  },
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useMemo: (fn) => fn(),
  useCallback: (fn) => fn,
  useRef: (value) => ({ current: value }),
  Fragment: 'Fragment',
};

let definition = null;
globalThis.document = {
  head: { appendChild: () => {} },
  createElement: () => ({ dataset: {}, textContent: '', remove: () => {} }),
};
const windowStub = {
  __ModuleLoader__: {
    load(value) {
      definition = value;
    },
  },
};
new Function('window', code)(windowStub);
assert.ok(definition, 'module loader registration');
assert.equal(definition.id, '@local/anki-workbench');

const mod = definition.factory((name) => {
  if (name === 'react') return React;
  throw new Error(`unexpected require: ${name}`);
});
assert.ok(mod && typeof mod.apply === 'function');
assert.deepEqual(mod.inject, ['slots', 'locale']);

const registrations = [];
const ctx = {
  effect: (fn) => {
    fn();
    return () => {};
  },
  locale: {
    register: () => () => {},
    bind: () => (key) => (key === 'batches.title' ? '写入记录' : key),
  },
  slots: {
    inject: (slot, fn) => {
      fn();
    },
    register: (options, component) => {
      registrations.push({ slot: options.name, options, component });
      return () => {};
    },
  },
  get: () => null,
};

mod.apply(ctx);
assert.equal(registrations.length, 2);
const bySlot = Object.fromEntries(registrations.map((entry) => [entry.slot, entry]));
assert.ok(bySlot['sidebar.panellist']);
assert.equal(bySlot['sidebar.panellist'].options.id, 'anki-workbench');
assert.equal(bySlot['sidebar.panellist'].options.order, 45);
assert.ok(bySlot.main);
assert.equal(bySlot.main.options.key, 'anki-workbench');
assert.equal(bySlot['conversation.input.left'], undefined);

const icon = bySlot['sidebar.panellist'].component({ size: 20, active: true });
assert.ok(icon && icon.type === 'svg');

function flatten(node, out = []) {
  if (node === null || node === undefined || node === false) return out;
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node));
    return out;
  }
  if (Array.isArray(node)) {
    for (const child of node) flatten(child, out);
    return out;
  }
  if (typeof node === 'object') {
    if (typeof node.type === 'function') {
      flatten(node.type(node.props), out);
      return out;
    }
    for (const value of Object.values(node.props ?? {})) {
      if (typeof value === 'string' || typeof value === 'number') out.push(String(value));
    }
    out.push(String(node.type?.name ?? node.type ?? ''));
    flatten(node.children, out);
  }
  return out;
}

const page = bySlot.main.component({});
const pageText = flatten(page).join(' ');
assert.match(pageText, /ANKI工作台/);
assert.match(pageText, /写入记录/);
assert.match(pageText, /题型/);

const { BatchesTab, SettingsTab, TemplatesTab, BatchDetailModal } = mod.__test;
assert.equal(typeof TemplatesTab, 'function');
assert.equal(typeof BatchDetailModal, 'function');
const batchesText = flatten(BatchesTab({
  batches: [{
    id: 'b1',
    createdAt: '2026-10-17T10:00:00.000Z',
    modelName: 'AAA',
    deckName: '默认',
    requested: 2,
    added: 2,
    duplicates: 0,
    failed: [],
    status: 'completed',
    noteIds: [1, 2],
  }],
  onUndo: () => {},
  undoBusy: '',
  onRefresh: () => {},
})).join(' ');
assert.match(batchesText, /AAA/);
assert.match(batchesText, /默认/);
assert.match(batchesText, /撤销/);
assert.match(batchesText, /已完成/);

const settings = {
  version: 3,
  anki: { url: 'http://127.0.0.1:8765', apiKey: '', timeoutMs: 15000 },
  audio: { voice: '', rate: 0, format: 'mp3', ffmpegPath: '' },
  ocr: { engine: 'windows', language: 'en', externalCommand: '' },
  batch: { allowDuplicate: false, createDeck: true, chunkSize: 50, timeoutMs: 120000 },
  ui: { lastModel: '', lastDeck: '' },
};
const settingsText = flatten(SettingsTab({
  settings,
  voices: ['Microsoft Huihui'],
  onSaved: () => {},
  toast: () => {},
})).join(' ');
assert.match(settingsText, /AnkiConnect/);
assert.match(settingsText, /刷新语音列表/);
assert.match(settingsText, /保存设置/);

const templatesText = flatten(TemplatesTab({ reload: () => {}, setToast: () => {} })).join(' ');
assert.match(templatesText, /题型/);
assert.match(templatesText, /从批次生成题型/);
assert.match(templatesText, /还没有题型/);
console.log('client smoke ok');
