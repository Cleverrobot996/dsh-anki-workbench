/**
 * Note-type (model) provisioning through AnkiConnect.
 *
 * The plugin cannot change Anki's built-in templates, so a dedicated model has
 * to be created once and then kept in sync. `ensureModel` is idempotent: an
 * absent model is created, an identical one is left alone, and an existing one
 * with different templates/CSS is only overwritten when the caller confirms
 * (rewriting a model's card templates affects every note that uses it).
 */

const MODEL_NAME_MAX = 80;
const FIELD_NAME_MAX = 40;
const MAX_FIELDS = 30;
const TEMPLATE_NAME_MAX = 60;
const MAX_TEMPLATES = 10;
const TEMPLATE_BODY_MAX = 20000;
const CSS_MAX = 100 * 1024;
const ILLEGAL_FIELD_CHARS = /[:{}#<>"\r\n]/;

function cleanText(value, label, max) {
  const result = String(value ?? '').trim();
  if (result === '') throw new Error(`${label} 不能为空`);
  if (result.length > max) throw new Error(`${label} 太长（上限 ${max} 字符）`);
  return result;
}

export function normalizeModelFields(fields) {
  if (!Array.isArray(fields)) throw new Error('fields 必须是字段名数组');
  if (fields.length === 0) throw new Error('fields 不能为空（至少 1 个字段）');
  if (fields.length > MAX_FIELDS) throw new Error(`字段最多 ${MAX_FIELDS} 个`);
  const seen = new Set();
  return fields.map((field) => {
    const name = cleanText(field, '字段名', FIELD_NAME_MAX);
    if (ILLEGAL_FIELD_CHARS.test(name)) {
      throw new Error(`字段名不能包含 : { } # < > " 或换行：${name}`);
    }
    if (seen.has(name)) throw new Error(`字段名重复：${name}`);
    seen.add(name);
    return name;
  });
}

export function normalizeCardTemplates(cardTemplates) {
  if (!Array.isArray(cardTemplates)) throw new Error('cardTemplates 必须是数组');
  if (cardTemplates.length === 0) throw new Error('cardTemplates 不能为空（至少 1 张卡片模板）');
  if (cardTemplates.length > MAX_TEMPLATES) throw new Error(`卡片模板最多 ${MAX_TEMPLATES} 张`);
  const names = new Set();
  return cardTemplates.map((template, index) => {
    const name = cleanText(template?.name ?? `Card ${index + 1}`, '卡片模板名', TEMPLATE_NAME_MAX);
    if (names.has(name)) throw new Error(`卡片模板名重复：${name}`);
    names.add(name);
    return {
      name,
      front: cleanText(template?.front, `卡片模板「${name}」的 front`, TEMPLATE_BODY_MAX),
      back: cleanText(template?.back, `卡片模板「${name}」的 back`, TEMPLATE_BODY_MAX),
    };
  });
}

function normalizeCss(css) {
  const value = String(css ?? '');
  if (value.length > CSS_MAX) throw new Error(`css 太长（上限 ${CSS_MAX} 字符）`);
  return value;
}

function comparable(value) {
  return String(value ?? '').replace(/\r\n/g, '\n').trim();
}

function sameList(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function templatesDiffer(existing, expected) {
  const existingNames = Object.keys(existing ?? {});
  if (existingNames.length !== expected.length) return true;
  return expected.some((template) => {
    const current = existing?.[template.name];
    if (current === undefined || current === null) return true;
    return comparable(current.Front) !== comparable(template.front)
      || comparable(current.Back) !== comparable(template.back);
  });
}

/** Create a note type, or reuse/refresh an existing one. */
export async function ensureModel(anki, spec = {}) {
  const modelName = cleanText(spec.modelName, 'modelName', MODEL_NAME_MAX);
  const fields = normalizeModelFields(spec.fields);
  const cardTemplates = normalizeCardTemplates(spec.cardTemplates);
  const css = normalizeCss(spec.css);
  const isCloze = spec.isCloze === true;
  const confirm = spec.confirm === true;
  const warnings = [];
  const templateNames = cardTemplates.map((template) => template.name);
  const looksCloze = cardTemplates.some(
    (template) => /\{\{cloze:/.test(template.front) || /\{\{cloze:/.test(template.back),
  );

  const names = await anki.modelNames();
  if (!names.includes(modelName)) {
    await anki.createModel({
      modelName,
      inOrderFields: fields,
      cardTemplates,
      css,
      isCloze,
    });
    if (isCloze !== looksCloze) {
      warnings.push('isCloze 与卡片模板不一致：cloze 模板需要 {{cloze:字段}}，且 isCloze=true。');
    }
    return {
      modelName,
      created: true,
      reused: false,
      fields,
      templates: templateNames,
      updatedTemplates: false,
      updatedCss: false,
      isCloze,
      warnings,
    };
  }

  const existingFields = await anki.modelFieldNames(modelName);
  if (!sameList(existingFields, fields)) {
    throw new Error(
      `模板「${modelName}」已存在，但字段不同：现有 ${existingFields.join('、')}；`
      + `期望 ${fields.join('、')}。请换一个模板名，或在 Anki 里手动调整字段。`,
    );
  }

  const existingTemplates = await anki.modelTemplates(modelName);
  const templateChanged = templatesDiffer(existingTemplates, cardTemplates);
  let updatedTemplates = false;
  if (templateChanged) {
    if (!confirm) {
      throw new Error(
        `模板「${modelName}」已存在且正面/背面不同；确认覆盖请传 confirm=true（会影响该模板所有笔记的卡面）。`,
      );
    }
    await anki.updateModelTemplates({
      name: modelName,
      templates: Object.fromEntries(
        cardTemplates.map((template) => [template.name, { Front: template.front, Back: template.back }]),
      ),
    });
    updatedTemplates = true;
  }

  const styling = await anki.modelStyling(modelName);
  const existingCss = typeof styling?.css === 'string' ? styling.css : '';
  const cssChanged = css !== '' && comparable(existingCss) !== comparable(css);
  let updatedCss = false;
  if (cssChanged) {
    if (!confirm) {
      throw new Error(
        `模板「${modelName}」已存在且 CSS 不同；确认覆盖请传 confirm=true（会影响该模板所有笔记的样式）。`,
      );
    }
    await anki.updateModelStyling({ name: modelName, css });
    updatedCss = true;
  }

  if (isCloze !== looksCloze) {
    warnings.push(
      `isCloze=${isCloze}，但卡片模板${looksCloze ? '包含' : '不包含'} {{cloze:…}}；`
      + '对已存在的模板 isCloze 不会改动，请确认模板与笔记类型一致。',
    );
  }

  return {
    modelName,
    created: false,
    reused: true,
    fields,
    templates: templateNames,
    updatedTemplates,
    updatedCss,
    isCloze,
    warnings,
  };
}
