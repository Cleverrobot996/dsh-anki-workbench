/**
 * Minimal AnkiConnect client. AnkiConnect answers HTTP 200 with either
 * `{result}` or `{error}`; transport failures and Anki-side errors both become
 * `AnkiConnectError` so the UI and tools can surface one message.
 */

export class AnkiConnectError extends Error {
  constructor(action, message, cause) {
    super(message);
    this.name = 'AnkiConnectError';
    this.action = action;
    if (cause !== undefined) this.cause = cause;
  }
}

export class AnkiConnect {
  constructor({ url = 'http://127.0.0.1:8765', apiKey = '', timeoutMs = 20000 } = {}) {
    this.url = url;
    this.apiKey = apiKey;
    this.timeoutMs = timeoutMs;
  }

  async request(action, params = {}, { signal, timeoutMs = this.timeoutMs } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onAbort = () => controller.abort();
    if (signal !== undefined) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }
    let response;
    try {
      response = await fetch(this.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action,
          version: 6,
          params,
          ...(this.apiKey === '' ? {} : { key: this.apiKey }),
        }),
        signal: controller.signal,
      });
    } catch (error) {
      const message = controller.signal.aborted
        ? `AnkiConnect 请求超时（${action}）`
        : `无法连接 AnkiConnect：${error?.message ?? error}`;
      throw new AnkiConnectError(action, message, error);
    } finally {
      clearTimeout(timer);
      if (signal !== undefined) signal.removeEventListener('abort', onAbort);
    }

    if (!response.ok) {
      throw new AnkiConnectError(action, `AnkiConnect HTTP ${response.status}（${action}）`);
    }
    let payload;
    try {
      payload = await response.json();
    } catch (error) {
      throw new AnkiConnectError(action, `AnkiConnect 返回了非 JSON 响应（${action}）`, error);
    }
    if (payload?.error) {
      throw new AnkiConnectError(action, String(payload.error), payload.error);
    }
    return payload?.result;
  }

  version(options) {
    return this.request('version', {}, options);
  }

  deckNames(options) {
    return this.request('deckNames', {}, options);
  }

  createDeck(deck, options) {
    return this.request('createDeck', { deck }, options);
  }

  modelNames(options) {
    return this.request('modelNames', {}, options);
  }

  modelFieldNames(modelName, options) {
    return this.request('modelFieldNames', { modelName }, options);
  }

  modelTemplates(modelName, options) {
    return this.request('modelTemplates', { modelName }, options);
  }

  modelStyling(modelName, options) {
    return this.request('modelStyling', { modelName }, options);
  }

  createModel({ modelName, inOrderFields, cardTemplates, css = '', isCloze = false }, options) {
    // AnkiConnect's createModel expects {Name, Front, Back}; accept the plugin's lowercase shape too.
    const templates = (cardTemplates ?? []).map((template) => ({
      Name: template?.name ?? template?.Name,
      Front: template?.front ?? template?.Front,
      Back: template?.back ?? template?.Back,
    }));
    return this.request('createModel', { modelName, inOrderFields, cardTemplates: templates, css, isCloze }, options);
  }

  updateModelTemplates({ name, templates }, options) {
    return this.request('updateModelTemplates', { model: { name, templates } }, options);
  }

  updateModelStyling({ name, css }, options) {
    return this.request('updateModelStyling', { model: { name, css } }, options);
  }

  findNotes(query, options) {
    return this.request('findNotes', { query }, options);
  }

  notesInfo(notes, options) {
    return this.request('notesInfo', { notes }, options);
  }

  cardsInfo(cards, options) {
    return this.request('cardsInfo', { cards }, options);
  }

  forgetCards(cards, options) {
    return this.request('forgetCards', { cards }, options);
  }

  canAddNotes(notes, options) {
    return this.request('canAddNotes', { notes }, options);
  }

  addNote(note, options) {
    return this.request('addNote', { note }, options);
  }

  addNotes(notes, options) {
    return this.request('addNotes', { notes }, options);
  }

  storeMediaFile(filename, base64Data, options) {
    return this.request('storeMediaFile', { filename, data: base64Data }, options);
  }

  updateNoteFields(note, options) {
    return this.request('updateNoteFields', { note }, options);
  }

  deleteNotes(notes, options) {
    return this.request('deleteNotes', { notes }, options);
  }

  addTags(notes, tags, options) {
    return this.request('addTags', { notes, tags }, options);
  }

  removeTags(notes, tags, options) {
    return this.request('removeTags', { notes, tags }, options);
  }

  suspendCards(cards, options) {
    return this.request('suspend', { cards }, options);
  }

  unsuspendCards(cards, options) {
    return this.request('unsuspend', { cards }, options);
  }

  sync(options) {
    return this.request('sync', {}, options);
  }
}

/** Split a note's `fieldsInfo`-style payload into a flat name → value map. */
export function flattenNoteFields(note) {
  const fields = {};
  for (const [name, info] of Object.entries(note?.fields ?? {})) {
    fields[name] = typeof info?.value === 'string' ? info.value : '';
  }
  return fields;
}
