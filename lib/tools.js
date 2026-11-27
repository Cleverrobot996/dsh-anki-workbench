/**
 * Agent-facing tools for batch Anki writing. The user defines the material →
 * field mapping in their own prompt; these tools only validate and execute.
 */

function textRender(label) {
  return (_args, value) => [{ type: 'text', text: `${label}\n${JSON.stringify(value, null, 2)}` }];
}

const objectOutput = {
  type: 'object',
  properties: {},
  additionalProperties: true,
};

const fieldsSchema = {
  type: 'object',
  description: '所选模板的真实字段名 → 内容。必须使用模板字段，未知字段会被拒绝。',
  additionalProperties: { type: 'string' },
};

export function registerWorkbenchTools(ctx, runtime) {
  const disposers = [];

  disposers.push(ctx.tools.register({
    name: 'anki_add_notes',
    description:
      '把一批笔记直接写入 Anki（1..200 条），自动校验模板、字段、牌组与重复，返回 batchId 可撤销。'
      + 'fields 必须使用所选模板的真实字段名；材料如何映射到字段由用户自己的提示词规定。',
    parameters: {
      type: 'object',
      properties: {
        modelName: { type: 'string', description: 'Anki 笔记模板（模型）名称，必须已存在，如 "AAA问答"。' },
        deckName: { type: 'string', description: '目标牌组名称；不存在时需 options.createDeck=true。' },
        notes: {
          type: 'array',
          description: '笔记数组，一次 1..200 条。',
          items: {
            type: 'object',
            properties: {
              fields: fieldsSchema,
              tags: { type: 'array', items: { type: 'string' } },
            },
            required: ['fields'],
            additionalProperties: false,
          },
        },
        options: {
          type: 'object',
          properties: {
            allowDuplicate: { type: 'boolean', description: '允许重复；默认沿用设置（关闭）。' },
            createDeck: { type: 'boolean', description: '牌组不存在时自动创建；默认 false。' },
            chunkSize: { type: 'number', description: '每批 addNotes 条数，默认 50，最大 200。' },
          },
          additionalProperties: false,
        },
        template: {
          type: 'object',
          description: '可选：本次写入对应的题型摘要。省略时插件会自动按模板+字段生成/更新题型。',
          properties: {
            title: { type: 'string', description: '题型标题，如「高中生物·衰老细胞」。' },
            summary: { type: 'string', description: '这类型题如何把材料映射到字段、语气与拆分规则。' },
            material: { type: 'string', description: '用户提供的材料原文或摘要，便于下次沿用。' },
          },
          additionalProperties: false,
        },
      },
      required: ['modelName', 'deckName', 'notes'],
      additionalProperties: false,
    },
    output: {
      schema: objectOutput,
      render: textRender('批量写入完成：'),
    },
    async execute(args) {
      return runtime.addNotesBatch({
        modelName: args?.modelName,
        deckName: args?.deckName,
        notes: args?.notes,
        options: args?.options ?? {},
        template: args?.template ?? null,
        source: 'tool',
      });
    },
  }));

  disposers.push(ctx.tools.register({
    name: 'anki_templates',
    description:
      '管理用户复用过的「题型」：list 查看/搜索，get 读取某个题型的字段映射、摘要、材料与示例，'
      + 'save 新建或编辑标题/摘要/材料，summarize 让插件用模型从指定批次重新提炼摘要，delete 删除。'
      + '用户说「用某某题型制卡」时先用 list/get 读取它，再按它的字段与摘要调用 anki_add_notes。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'get', 'save', 'summarize', 'delete'], description: '要执行的操作。' },
        query: { type: 'string', description: 'list：按标题/模板/摘要搜索。' },
        templateId: { type: 'string', description: 'get/save/summarize/delete：题型 id。' },
        title: { type: 'string', description: 'get 可改用标题查找；save 为新标题。' },
        batchId: { type: 'string', description: 'summarize：用哪一批笔记来提炼摘要（与 batchIds 二选一）。' },
        batchIds: { type: 'array', items: { type: 'string' }, description: 'summarize：合并多批笔记提炼摘要；同一题型的多个批次可一起传。' },
        modelName: { type: 'string', description: 'save：关联的 Anki 模板名。' },
        deckName: { type: 'string', description: 'save：默认牌组。' },
        fields: { type: 'array', items: { type: 'string' }, description: 'save：字段顺序。' },
        summary: { type: 'string', description: 'save：材料→字段的映射与制卡规则摘要。' },
        material: { type: 'string', description: 'save：材料原文或摘要。' },
        examples: {
          type: 'array',
          description: 'save：示例笔记（可选）。',
          items: {
            type: 'object',
            properties: {
              fields: { type: 'object', additionalProperties: { type: 'string' } },
              tags: { type: 'array', items: { type: 'string' } },
            },
            additionalProperties: false,
          },
        },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: objectOutput,
      render: textRender('题型：'),
    },
    async execute(args) {
      const action = String(args?.action ?? '');
      switch (action) {
        case 'list':
          return { templates: runtime.listTemplates({ query: args?.query ?? '' }) };
        case 'get':
          return runtime.getTemplate({ templateId: args?.templateId, title: args?.title });
        case 'save':
          return { template: await runtime.saveTemplate({
            id: args?.templateId,
            title: args?.title,
            modelName: args?.modelName,
            deckName: args?.deckName,
            fields: args?.fields,
            summary: args?.summary,
            material: args?.material,
            examples: args?.examples,
          }) };
        case 'summarize':
          return { template: await runtime.summarizeTemplateFromBatch({
            templateId: args?.templateId,
            batchId: args?.batchId,
            batchIds: args?.batchIds,
          }) };
        case 'delete':
          return runtime.deleteTemplate({ templateId: args?.templateId });
        default:
          throw new Error(`未知 action：${action}`);
      }
    },
  }));

  disposers.push(ctx.tools.register({
    name: 'anki_models',
    description:
      '查看或创建 Anki 笔记模板（note type）。list 列出全部模板名，get 读取模板的字段、正反面与 CSS，'
      + 'ensure 通过 AnkiConnect 幂等创建模板（字段、卡片模板、CSS、isCloze）：不存在就创建，完全一致就不动，'
      + '已存在但模板或 CSS 不同时必须 confirm=true 才会覆盖（覆盖会影响该模板所有笔记的卡面）。',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'get', 'ensure'],
          description: '要执行的操作。',
        },
        modelName: { type: 'string', description: '模板名；get/ensure 必填，list 忽略。' },
        fields: {
          type: 'array',
          items: { type: 'string' },
          description: 'ensure：字段顺序（Anki 里创建后不可通过本工具改字段结构）。',
        },
        cardTemplates: {
          type: 'array',
          description: 'ensure：卡片模板数组，每项给出名称与正面/背面 HTML。',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: '卡片模板名，如「练习」。' },
              front: { type: 'string', description: '正面模板 HTML。' },
              back: { type: 'string', description: '背面模板 HTML。' },
            },
            required: ['front', 'back'],
            additionalProperties: false,
          },
        },
        css: { type: 'string', description: 'ensure：模板 CSS。' },
        isCloze: { type: 'boolean', description: 'ensure：是否 cloze 模板；只在创建时生效。' },
        confirm: { type: 'boolean', description: 'ensure：覆盖已存在模板的正反面或 CSS 时必须显式传 true。' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: objectOutput,
      render: textRender('Anki 模板：'),
    },
    async execute(args) {
      const action = String(args?.action ?? '');
      switch (action) {
        case 'list':
          return { models: await runtime.listModels({ fresh: true }) };
        case 'get': {
          const modelName = String(args?.modelName ?? '').trim();
          if (modelName === '') throw new Error('modelName 不能为空');
          const fields = await runtime.modelFields(modelName, { fresh: true });
          const templates = await runtime.anki.modelTemplates(modelName);
          const styling = await runtime.anki.modelStyling(modelName);
          return {
            modelName,
            fields,
            templates: Object.keys(templates ?? {}),
            templateSources: templates ?? {},
            css: typeof styling?.css === 'string' ? styling.css : '',
          };
        }
        case 'ensure':
          return runtime.ensureModel({
            modelName: args?.modelName,
            fields: args?.fields,
            cardTemplates: args?.cardTemplates,
            css: args?.css,
            isCloze: args?.isCloze,
            confirm: args?.confirm,
          });
        default:
          throw new Error(`未知 action：${action}`);
      }
    },
  }));

  disposers.push(ctx.tools.register({
    name: 'anki_notes',
    description:
      '查询或修改用户 Anki 集合里已有的笔记。search 使用 Anki 搜索语法，如 deck:… tag:… added:7；'
      + 'update 支持批量 updates，也兼容旧的 noteIds + fields；delete 需要 confirm=true。',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          description: '要执行的操作。',
          enum: ['search', 'get', 'update', 'tag', 'suspend', 'delete', 'sync'],
        },
        query: { type: 'string', description: 'Anki 搜索语法；search 使用。' },
        limit: { type: 'number', description: 'search 返回数量上限，默认 20，最大 100。' },
        noteIds: { type: 'array', items: { type: 'integer' }, description: '笔记 id 列表；get/update/tag/suspend/delete 使用。' },
        updates: {
          type: 'array',
          description: 'update 的批量形式：每条只改给定字段。',
          items: {
            type: 'object',
            properties: {
              noteId: { type: 'integer' },
              fields: fieldsSchema,
            },
            required: ['noteId', 'fields'],
            additionalProperties: false,
          },
        },
        fields: { type: 'object', additionalProperties: { type: 'string' }, description: 'update 使用：{字段名: 新内容}。' },
        tags: { type: 'array', items: { type: 'string' }, description: 'tag 使用：标签列表。' },
        remove: { type: 'boolean', description: 'tag 使用：true 表示移除标签。' },
        suspend: { type: 'boolean', description: 'suspend 使用：false 表示取消挂起。' },
        confirm: { type: 'boolean', description: 'delete 必须显式传 true。' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: objectOutput,
      render: textRender('Anki 笔记：'),
    },
    async execute(args) {
      const action = String(args?.action ?? '');
      const ids = Array.isArray(args?.noteIds)
        ? args.noteIds.map(Number).filter((id) => Number.isInteger(id) && id > 0)
        : [];
      switch (action) {
        case 'search':
          return runtime.searchNotes({ query: args?.query ?? '', limit: args?.limit });
        case 'get': {
          if (ids.length === 0) throw new Error('noteIds 不能为空');
          return { notes: await runtime.anki.notesInfo(ids) };
        }
        case 'update': {
          if (Array.isArray(args?.updates) && args.updates.length > 0) {
            const results = [];
            for (const update of args.updates) {
              const noteId = Number(update?.noteId);
              const fields = update?.fields;
              if (!Number.isInteger(noteId) || noteId <= 0) {
                results.push({ noteId, ok: false, error: 'noteId 无效' });
                continue;
              }
              if (fields === null || typeof fields !== 'object' || Array.isArray(fields) || Object.keys(fields).length === 0) {
                results.push({ noteId, ok: false, error: 'fields 不能为空' });
                continue;
              }
              try {
                await runtime.anki.updateNoteFields({ id: noteId, fields });
                results.push({ noteId, ok: true });
              } catch (error) {
                results.push({ noteId, ok: false, error: error?.message ?? String(error) });
              }
            }
            return { updated: results.filter((item) => item.ok).length, failed: results.filter((item) => !item.ok).length, results };
          }
          if (ids.length === 0) throw new Error('noteIds 或 updates 不能为空');
          const fields = args?.fields ?? {};
          if (typeof fields !== 'object' || Object.keys(fields).length === 0) throw new Error('fields 不能为空');
          for (const noteId of ids) await runtime.anki.updateNoteFields({ id: noteId, fields });
          return { updated: ids.length };
        }
        case 'tag': {
          if (ids.length === 0) throw new Error('noteIds 不能为空');
          const tags = (Array.isArray(args?.tags) ? args.tags : []).map(String).filter((tag) => tag !== '');
          if (tags.length === 0) throw new Error('tags 不能为空');
          if (args?.remove === true) await runtime.anki.removeTags(ids, tags);
          else await runtime.anki.addTags(ids, tags);
          return { tagged: ids.length, tags, removed: args?.remove === true };
        }
        case 'suspend': {
          if (ids.length === 0) throw new Error('noteIds 不能为空');
          const notes = await runtime.anki.notesInfo(ids);
          const cards = notes.flatMap((note) => (Array.isArray(note?.cards) ? note.cards : []));
          if (cards.length === 0) throw new Error('这些笔记没有可挂起的卡片');
          if (args?.suspend === false) await runtime.anki.unsuspendCards(cards);
          else await runtime.anki.suspendCards(cards);
          return { suspended: args?.suspend !== false, count: cards.length };
        }
        case 'delete':
          if (ids.length === 0) throw new Error('noteIds 不能为空');
          if (args?.confirm !== true) throw new Error('删除笔记需要 confirm=true');
          await runtime.anki.deleteNotes(ids);
          return { deleted: ids.length };
        case 'sync':
          return runtime.anki.sync();
        default:
          throw new Error(`未知 action：${action}`);
      }
    },
  }));

  disposers.push(ctx.tools.register({
    name: 'anki_media',
    description:
      '把离线语音或图片转存进 Anki 媒体库。tts 合成音频并返回可直接拼进字段的 soundTag；'
      + 'ocr 识别图片文字；store 转存本地文件；voices 列出系统语音。',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          description: '要执行的操作。',
          enum: ['tts', 'ocr', 'store', 'voices', 'status'],
        },
        text: { type: 'string', description: 'tts：单段语音文本。' },
        texts: { type: 'array', items: { type: 'string' }, description: 'tts：多段文本（≤50）。' },
        voice: { type: 'string', description: 'tts：语音名；自然语音用 voices 返回的完整名称。省略时用设置中的语音。' },
        rate: { type: 'number', description: 'tts：语速 -10..10。' },
        format: { type: 'string', enum: ['mp3', 'wav'], description: 'tts：音频格式。' },
        ttsEngine: {
          type: 'string',
          enum: ['auto', 'system', 'natural'],
          description: 'tts：system=Windows 系统语音；natural=LunaTranslator 自然语音（需先安装 Windows 自然语音）。省略时用设置。',
        },
        imagePath: { type: 'string', description: 'ocr：图片的绝对路径。' },
        language: { type: 'string', description: 'ocr：语言，如 zh-Hans-CN。' },
        engine: { type: 'string', enum: ['windows', 'external'], description: 'ocr：识别引擎。' },
        filePath: { type: 'string', description: 'store：本地文件绝对路径。' },
        filename: { type: 'string', description: 'store：写入 Anki 媒体库的文件名；默认用原文件名。' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: objectOutput,
      render: textRender('Anki 媒体：'),
    },
    async execute(args) {
      const action = String(args?.action ?? '');
      switch (action) {
        case 'tts':
          return runtime.tts({
            text: args?.text,
            texts: args?.texts,
            voice: args?.voice,
            rate: args?.rate,
            format: args?.format,
            engine: args?.ttsEngine,
          });
        case 'ocr':
          return runtime.ocr({ imagePath: args?.imagePath, language: args?.language, engine: args?.engine });
        case 'store':
          return runtime.storeMedia({ filePath: args?.filePath, filename: args?.filename });
        case 'voices':
          return runtime.voices();
        case 'status':
          return runtime.health();
        default:
          throw new Error(`未知 action：${action}`);
      }
    },
  }));

  disposers.push(ctx.tools.register({
    name: 'anki_workbench',
    description:
      'ANKI工作台插件的页面与批次工具：open 打开页面，stats/health/models/decks 查看状态，'
      + 'batches 列出写入记录（可按日期筛选），batchDetail 查看该批的具体笔记与卡片，'
      + 'undo 按 batchId 撤销整批；deleteNotes/deleteCards 按笔记/卡片颗粒度删除。'
      + '注意：AnkiConnect 没有删除单卡的接口，deleteCards 只在整条笔记的卡片全被选中（或笔记仅一张卡）时生效，否则会报错并提示改选全部卡片或删笔记。',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          description: '要执行的操作。',
          enum: ['open', 'stats', 'health', 'models', 'decks', 'batches', 'batchDetail', 'undo', 'deleteNotes', 'deleteCards'],
        },
        batchId: { type: 'string', description: 'batchDetail/undo/deleteNotes/deleteCards：批次 id。' },
        noteIds: { type: 'array', items: { type: 'integer' }, description: 'deleteNotes：要删除的笔记 id。' },
        cardIds: { type: 'array', items: { type: 'integer' }, description: 'deleteCards：要删除的卡片 id。AnkiConnect 无法单独删除多卡笔记中的一张卡；需选中该笔记的全部卡片，或改用 deleteNotes。' },
        from: { type: 'string', description: 'batches：起始日期 YYYY-MM-DD（含）。' },
        to: { type: 'string', description: 'batches：结束日期 YYYY-MM-DD（含）。' },
        confirm: { type: 'boolean', description: 'undo/deleteNotes/deleteCards 必须显式传 true。' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: objectOutput,
      render: textRender('ANKI工作台：'),
    },
    async execute(args) {
      const action = String(args?.action ?? '');
      switch (action) {
        case 'open':
          runtime.requestOpen();
          return { opened: true, note: '页面已切换到 ANKI工作台' };
        case 'stats':
          return runtime.stats();
        case 'health':
          return runtime.health();
        case 'models':
          return { models: await runtime.listModels({ fresh: true }) };
        case 'decks':
          return { decks: await runtime.listDecks({ fresh: true }) };
        case 'batches':
          return runtime.queryBatches({ from: args?.from, to: args?.to });
        case 'batchDetail':
          return runtime.batchDetail({ batchId: args?.batchId });
        case 'undo':
          if (args?.confirm !== true) throw new Error('撤销批次需要 confirm=true');
          return runtime.undoBatch({ batchId: args?.batchId });
        case 'deleteNotes':
          return runtime.deleteBatchNotes({
            batchId: args?.batchId,
            noteIds: args?.noteIds,
            confirm: args?.confirm === true,
          });
        case 'deleteCards':
          return runtime.deleteBatchCards({
            batchId: args?.batchId,
            cardIds: args?.cardIds,
            confirm: args?.confirm === true,
          });
        default:
          throw new Error(`未知 action：${action}`);
      }
    },
  }));

  return () => {
    for (const dispose of disposers.splice(0)) {
      try {
        dispose();
      } catch {
        // already disposed with the plugin context
      }
    }
  };
}
