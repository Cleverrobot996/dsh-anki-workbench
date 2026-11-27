/**
 * Pure helpers for batch note writing. Kept free of AnkiConnect and storage so
 * the validation/chunking rules are easy to test and reuse.
 */

export const MAX_NOTES = 200;
export const DEFAULT_CHUNK_SIZE = 50;
export const MAX_CHUNK_SIZE = 200;

export function parseTags(value) {
  if (Array.isArray(value)) {
    return value.map((tag) => String(tag).trim()).filter((tag) => tag !== '');
  }
  if (typeof value === 'string') {
    return value.split(/[\s,，;；]+/).map((tag) => tag.trim()).filter((tag) => tag !== '');
  }
  return [];
}

export function normalizeNotes(input, { max = MAX_NOTES } = {}) {
  if (!Array.isArray(input) || input.length === 0) throw new Error('notes 不能为空');
  if (input.length > max) throw new Error(`一次最多写入 ${max} 条笔记，当前 ${input.length} 条`);

  return input.map((raw, index) => {
    const at = `第 ${index + 1} 条`;
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error(`${at}笔记格式无效（需要 {fields, tags} 对象）`);
    }
    const source = raw.fields;
    if (source === null || typeof source !== 'object' || Array.isArray(source)) {
      throw new Error(`${at}缺少 fields 对象`);
    }
    const fields = {};
    for (const [name, value] of Object.entries(source)) {
      if (typeof name !== 'string' || name === '') continue;
      fields[name] = value === null || value === undefined ? '' : String(value);
    }
    if (Object.keys(fields).length === 0) throw new Error(`${at}fields 不能为空`);
    if (!Object.values(fields).some((value) => value.trim() !== '')) {
      throw new Error(`${at}所有字段都为空`);
    }
    return { fields, tags: parseTags(raw.tags) };
  });
}

/**
 * Reject unknown field names before any write and fill every model field so
 * AnkiConnect never receives a partial field map.
 */
export function validateNoteFields(fields, modelFields) {
  const known = Array.isArray(modelFields) ? modelFields : [];
  if (known.length === 0) throw new Error('模板没有可用字段');
  const unknown = Object.keys(fields).filter((name) => !known.includes(name));
  if (unknown.length > 0) {
    throw new Error(`未知字段：${unknown.join('、')}；该模板可用字段：${known.join('、')}`);
  }
  const complete = {};
  for (const name of known) complete[name] = String(fields[name] ?? '');
  if (!Object.values(complete).some((value) => value.trim() !== '')) {
    throw new Error('笔记所有字段都为空');
  }
  return complete;
}

export function chunk(items, size = DEFAULT_CHUNK_SIZE) {
  const list = Array.isArray(items) ? items : [];
  const width = Math.min(MAX_CHUNK_SIZE, Math.max(1, Math.trunc(Number(size) || DEFAULT_CHUNK_SIZE)));
  const chunks = [];
  for (let start = 0; start < list.length; start += width) {
    chunks.push(list.slice(start, start + width));
  }
  return chunks;
}

export function normalizeChunkSize(value, fallback = DEFAULT_CHUNK_SIZE) {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MAX_CHUNK_SIZE, Math.max(1, n));
}

export function batchStatus({ requested = 0, added = 0, failed = 0 } = {}) {
  if (added >= requested && failed === 0) return 'completed';
  if (added === 0 && failed === 0) return 'empty';
  return 'partial';
}
