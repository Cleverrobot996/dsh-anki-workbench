/**
 * Browser half of ANKI工作台. A deliberately small page: connection state,
 * batch history with undo, and the settings the tools read.
 */
window.__ModuleLoader__.load({
  id: '@local/anki-workbench',
  factory(require) {
    const React = require('react');
    const { useCallback, useEffect, useState } = React;
    const e = React.createElement;

    const PANEL_ID = 'anki-workbench';
    const NS = 'anki-workbench';
    const API = 'api/anki-workbench';
    const bridge = { ctx: null };

    const ZH = {
      'entry.label': 'ANKI工作台',
      'entry.description': '批量写入 Anki、撤销批次与连接设置',
      'page.eyebrow': '批量卡片 · 本地写入',
      'page.title': 'ANKI工作台',
      'page.subtitle': '把生成好的笔记一次性写入 Anki；字段映射由你的提示词决定。',
      'page.footerNote': '本地 AnkiConnect · 每批可整批撤销',
      'tab.batches': '批次',
      'tab.templates': '题型',
      'tab.settings': '设置',
      'stats.batches': '累计批次',
      'stats.notes': '写入卡片',
      'stats.undoable': '可撤销',
      'health.checking': '正在检查连接…',
      'health.offline': 'AnkiConnect 未连接',
      'health.models': '模板',
      'health.decks': '牌组',
      'health.ffmpegOk': 'ffmpeg 已找到',
      'health.ffmpegMissing': '未找到 ffmpeg（语音将输出 WAV）',
      'health.retry': '重试',
      'batches.title': '写入记录',
      'batches.hint': '永久保留全部记录；可按日期筛选，点详情查看该批的笔记与卡片。',
      'batches.emptyTitle': '还没有批次',
      'batches.empty': '在对话里让模型调用 anki_add_notes，写入结果会出现在这里。',
      'batches.refresh': '刷新',
      'batches.from': '从',
      'batches.to': '到',
      'batches.clearFilter': '清除日期',
      'batches.allTime': '全部时间',
      'batches.total': '共 {n} 批',
      'batches.detail': '详情',
      'batches.time': '时间',
      'batches.model': '模板',
      'batches.deck': '牌组',
      'batches.requested': '请求',
      'batches.added': '成功',
      'batches.duplicates': '重复',
      'batches.failed': '失败',
      'batches.status': '状态',
      'batches.actions': '操作',
      'batches.undo': '撤销',
      'batches.undoBusy': '撤销中…',
      'batches.undoConfirm': '撤销这一批？会删除该批新建的全部笔记。',
      'batches.undone': '已撤销',
      'batches.undoDone': '已撤销该批次',
      'batches.noNotes': '没有可撤销的笔记',
      'detail.title': '批次详情',
      'detail.close': '关闭详情',
      'detail.hint': '删卡片仅在「笔记只有这一张卡」时可行；多卡笔记请选中全部卡片或直接删笔记。',
      'detail.noteCount': '{n} 条笔记',
      'detail.cardCount': '{n} 张卡片',
      'detail.noteLabel': '笔记',
      'detail.cardsUnderNote': '卡片 · {n}',
      'detail.question': '问题',
      'detail.answer': '答案',
      'detail.empty': '这批笔记已经不存在（可能已被手动删除或撤销）。',
      'detail.noCards': '这些笔记没有剩余卡片。',
      'detail.deleteCards': '删除卡片（{n}）',
      'detail.deleteNotes': '删除笔记（{n}）',
      'detail.deleteCardsConfirm': '删除选中的 {n} 张卡片？若其笔记还有别的卡片，AnkiConnect 无法单独删除，会提示失败。',
      'detail.deleteNotesConfirm': '删除选中的 {n} 条笔记？它们的卡片也会一并删除。',
      'detail.cardsDeleted': '已删除卡片',
      'detail.notesDeleted': '已删除笔记',
      'templates.title': '题型',
      'templates.hint': '每次写入会按「模板 + 字段」自动沉淀；也可以在对话里点名某个题型直接沿用。',
      'templates.search': '搜索题型…',
      'templates.new': '新建题型',
      'templates.editorNew': '新建题型',
      'templates.editorEdit': '编辑题型',
      'templates.editorHint': '标题用于在对话里点名；摘要会作为制卡规则提供给模型，材料用于保留原始语境。',
      'templates.basicSection': '基本信息',
      'templates.contentSection': '映射与材料',
      'templates.name': '题型标题',
      'templates.model': 'Anki 模板',
      'templates.deck': '默认牌组',
      'templates.fields': '字段（逗号分隔）',
      'templates.summary': '映射摘要（材料如何落到字段、如何拆分）',
      'templates.material': '材料原文或摘要',
      'templates.emptyTitle': '还没有题型',
      'templates.empty': '成功写入一批笔记后会自动生成题型；也可以「从批次生成」或手动新建。',
      'templates.noSummary': '还没有摘要；写入一次后会自动补全。',
      'templates.used': '用过 {n} 次',
      'templates.fromBatch': '从批次生成题型',
      'templates.fromBatchTitle': '从批次生成题型',
      'templates.fromBatchHint': '选一批或多批已写入的笔记；插件会按模板与字段建立/复用题型，再让模型总结映射规则。',
      'templates.createFromBatch': '生成题型',
      'templates.createdFromBatch': '题型已创建',
      'templates.createdNoSummary': '题型已创建，但摘要生成失败：',
      'templates.multiHint': '可多选；同一题型的多个批次会合并分析。',
      'templates.batchUsable': '成功 {added}/{requested} 条 · {status}',
      'templates.batchUnusable': '无成功笔记 · {status}（不可用于总结）',
      'templates.referenceHint': '对话中写「题型：<完整标题>」即可精确指定；也可点题型卡上的「复制引用」。',
      'templates.referenceValue': '题型：{title}',
      'templates.copyRef': '复制引用',
      'templates.copiedRef': '引用已复制，粘贴到对话即可',
      'templates.summarize': '补写摘要',
      'templates.summarizeTitle': '由模型补写摘要',
      'templates.summarizeHint': '选择一批或多批「{title}」的写入记录，模型会合并这些笔记重新提炼映射规则；生成后可继续手动编辑。',
      'templates.chooseBatch': '选择批次',
      'templates.noBatches': '还没有可用的写入批次。',
      'templates.summarizing': '生成中…',
      'templates.runSummary': '生成摘要',
      'templates.summarySaved': '题型摘要已更新',
      'templates.saved': '题型已保存',
      'templates.deleted': '题型已删除',
      'templates.deleteConfirm': '删除题型「{title}」？不会影响已经写入 Anki 的笔记。',
      'status.writing': '写入中',
      'status.completed': '已完成',
      'status.partial': '部分成功',
      'status.failed': '失败',
      'status.undone': '已撤销',
      'settings.title': '设置',
      'settings.anki': 'AnkiConnect',
      'settings.ankiUrl': '地址',
      'settings.ankiKey': 'API Key（可空）',
      'settings.ankiTimeout': '单次请求超时（毫秒）',
      'settings.audio': '离线语音',
      'settings.engine': '语音引擎',
      'settings.engineAuto': '自动（优先自然语音）',
      'settings.engineSystem': 'Windows 系统语音',
      'settings.engineNatural': '自然语音（LunaTranslator）',
      'settings.naturalVoice': '自然语音',
      'settings.voiceAuto': '（自动选择中文）',
      'settings.lunaDir': 'LunaTranslator 目录（可空，自动查找）',
      'settings.lunaDirPlaceholder': '例如 C:\\…\\LunaTranslator_x64',
      'settings.naturalFound': '已连接 LunaTranslator，可用 {count} 个自然语音',
      'settings.naturalMissing': '未找到自然语音；请先安装 Windows 自然语音，并让插件找到 LunaTranslator。',
      'settings.voice': '默认语音',
      'settings.voiceDefault': '（系统默认）',
      'settings.rate': '语速 -10..10',
      'settings.format': '格式',
      'settings.ffmpeg': 'ffmpeg 路径（可空，自动查找）',
      'settings.ocr': '离线 OCR',
      'settings.ocrEngine': '引擎',
      'settings.ocrWindows': 'Windows OCR',
      'settings.ocrExternal': '外部命令',
      'settings.ocrLanguage': '语言',
      'settings.ocrCommand': '外部命令（图片路径作为最后一个参数）',
      'settings.batch': '批量写入',
      'settings.allowDuplicate': '允许重复笔记',
      'settings.createDeck': '牌组不存在时自动创建',
      'settings.chunkSize': '每批条数（1..200）',
      'settings.timeout': '批量请求超时（毫秒）',
      'settings.save': '保存设置',
      'settings.saving': '保存中…',
      'settings.saved': '设置已保存',
      'settings.loadVoices': '刷新语音列表',
      'settings.ankiHint': '写入工具读取的连接参数；保存后立即生效。',
      'settings.audioHint': '供 anki_media 的 tts 使用，音频会转存进 Anki 媒体库。',
      'settings.ocrHint': '识别图片中的文字，不依赖联网。',
      'settings.batchHint': '直接写入的默认行为；单次最多 200 条。',
      'settings.saveHint': '设置保存在本机，不随插件更新丢失。',
      'common.loading': '加载中…',
      'common.error': '出错了',
      'common.close': '关闭',
      'common.refresh': '刷新',
      'common.none': '无',
      'common.save': '保存',
      'common.saving': '保存中…',
      'common.cancel': '取消',
      'common.edit': '编辑',
      'common.delete': '删除',
    };

    const EN = {
      'entry.label': 'ANKI Workbench',
      'entry.description': 'Batch write to Anki, undo batches, connection settings',
      'page.eyebrow': 'BATCH LEDGER · LOCAL CARD WRITE',
      'page.title': 'ANKI Workbench',
      'page.subtitle': 'Write prepared notes to Anki in one batch; your prompt owns the field mapping.',
      'page.footerNote': 'Local AnkiConnect · undo every batch',
      'tab.batches': 'Batches',
      'tab.templates': 'Patterns',
      'tab.settings': 'Settings',
      'stats.batches': 'Batches',
      'stats.notes': 'Cards written',
      'stats.undoable': 'Undoable',
      'health.checking': 'Checking connection…',
      'health.offline': 'AnkiConnect is offline',
      'health.models': 'models',
      'health.decks': 'decks',
      'health.ffmpegOk': 'ffmpeg found',
      'health.ffmpegMissing': 'ffmpeg missing (audio will be WAV)',
      'health.retry': 'Retry',
      'batches.title': 'Write history',
      'batches.hint': 'Every batch is kept forever; filter by date and open a batch to inspect its notes and cards.',
      'batches.emptyTitle': 'No batches yet',
      'batches.empty': 'Ask the model to call anki_add_notes; finished writes land here.',
      'batches.refresh': 'Refresh',
      'batches.from': 'From',
      'batches.to': 'To',
      'batches.clearFilter': 'Clear dates',
      'batches.allTime': 'All time',
      'batches.total': '{n} batches',
      'batches.detail': 'Details',
      'batches.time': 'Time',
      'batches.model': 'Model',
      'batches.deck': 'Deck',
      'batches.requested': 'Requested',
      'batches.added': 'Added',
      'batches.duplicates': 'Duplicates',
      'batches.failed': 'Failed',
      'batches.status': 'Status',
      'batches.actions': 'Actions',
      'batches.undo': 'Undo',
      'batches.undoBusy': 'Undoing…',
      'batches.undoConfirm': 'Undo this batch? Every note it created will be deleted.',
      'batches.undone': 'Undone',
      'batches.undoDone': 'Batch undone',
      'batches.noNotes': 'No notes to undo',
      'detail.title': 'Batch detail',
      'detail.close': 'Close details',
      'detail.hint': 'Deleting a card works only when its note has this single card; for multi-card notes select all cards or delete the note.',
      'detail.noteCount': '{n} notes',
      'detail.cardCount': '{n} cards',
      'detail.noteLabel': 'Note',
      'detail.cardsUnderNote': 'Cards · {n}',
      'detail.question': 'Question',
      'detail.answer': 'Answer',
      'detail.empty': 'These notes no longer exist (deleted or undone).',
      'detail.noCards': 'These notes have no remaining cards.',
      'detail.deleteCards': 'Delete cards ({n})',
      'detail.deleteNotes': 'Delete notes ({n})',
      'detail.deleteCardsConfirm': 'Delete the selected {n} cards? If a note has other cards, AnkiConnect cannot delete them individually and the request fails.',
      'detail.deleteNotesConfirm': 'Delete the selected {n} notes? Their cards are removed too.',
      'detail.cardsDeleted': 'Cards deleted',
      'detail.notesDeleted': 'Notes deleted',
      'templates.title': 'Patterns',
      'templates.hint': 'Every write distills a pattern from model + fields; name one in chat to reuse it.',
      'templates.search': 'Search patterns…',
      'templates.new': 'New pattern',
      'templates.editorNew': 'New pattern',
      'templates.editorEdit': 'Edit pattern',
      'templates.editorHint': 'The title is how you name it in chat; the summary is handed to the model as the card-making rule; material keeps the source context.',
      'templates.basicSection': 'Basics',
      'templates.contentSection': 'Mapping and material',
      'templates.name': 'Pattern title',
      'templates.model': 'Anki model',
      'templates.deck': 'Default deck',
      'templates.fields': 'Fields (comma separated)',
      'templates.summary': 'Mapping summary (material → fields, how to split)',
      'templates.material': 'Source material or digest',
      'templates.emptyTitle': 'No patterns yet',
      'templates.empty': 'A successful write creates one automatically; you can also create one from a batch or add one manually.',
      'templates.noSummary': 'No summary yet; it is filled after the next write.',
      'templates.used': 'Used {n} times',
      'templates.fromBatch': 'Create from batch',
      'templates.fromBatchTitle': 'Create template from batch',
      'templates.fromBatchHint': 'Pick one or more written batches; the plugin creates or reuses a template from their model/fields, then asks the model to summarize the mapping rules.',
      'templates.createFromBatch': 'Create template',
      'templates.createdFromBatch': 'Template created',
      'templates.createdNoSummary': 'Template created, but summary generation failed:',
      'templates.multiHint': 'Select multiple batches to merge them into one analysis.',
      'templates.batchUsable': 'Added {added}/{requested} · {status}',
      'templates.batchUnusable': 'No added notes · {status} (cannot summarize)',
      'templates.referenceHint': 'In chat, write “题型：<full title>” to reference a template exactly; or use “Copy reference” on a card.',
      'templates.referenceValue': '题型：{title}',
      'templates.copyRef': 'Copy reference',
      'templates.copiedRef': 'Reference copied; paste it into the chat',
      'templates.summarize': 'Summarize',
      'templates.summarizeTitle': 'Regenerate summary',
      'templates.summarizeHint': 'Pick one or more batches written with “{title}”. The model merges them and distills the mapping rules; you can edit the result afterwards.',
      'templates.chooseBatch': 'Batch',
      'templates.noBatches': 'No write batches yet.',
      'templates.summarizing': 'Generating…',
      'templates.runSummary': 'Generate',
      'templates.summarySaved': 'Template summary updated',
      'templates.saved': 'Pattern saved',
      'templates.deleted': 'Pattern deleted',
      'templates.deleteConfirm': 'Delete pattern “{title}”? Notes already in Anki are untouched.',
      'status.writing': 'Writing',
      'status.completed': 'Completed',
      'status.partial': 'Partial',
      'status.failed': 'Failed',
      'status.undone': 'Undone',
      'settings.title': 'Settings',
      'settings.anki': 'AnkiConnect',
      'settings.ankiUrl': 'URL',
      'settings.ankiKey': 'API key (optional)',
      'settings.ankiTimeout': 'Request timeout (ms)',
      'settings.audio': 'Offline speech',
      'settings.engine': 'Speech engine',
      'settings.engineAuto': 'Auto (prefer natural voices)',
      'settings.engineSystem': 'Windows system voices',
      'settings.engineNatural': 'Natural voices (LunaTranslator)',
      'settings.naturalVoice': 'Natural voice',
      'settings.voiceAuto': '(auto-pick Chinese)',
      'settings.lunaDir': 'LunaTranslator folder (optional, auto-detected)',
      'settings.lunaDirPlaceholder': 'e.g. C:\\…\\LunaTranslator_x64',
      'settings.naturalFound': 'Connected to LunaTranslator with {count} natural voices',
      'settings.naturalMissing': 'No natural voices found; install Windows natural voices and point the plugin at LunaTranslator.',
      'settings.voice': 'Default voice',
      'settings.voiceDefault': '(system default)',
      'settings.rate': 'Rate -10..10',
      'settings.format': 'Format',
      'settings.ffmpeg': 'ffmpeg path (optional, auto-detected)',
      'settings.ocr': 'Offline OCR',
      'settings.ocrEngine': 'Engine',
      'settings.ocrWindows': 'Windows OCR',
      'settings.ocrExternal': 'External command',
      'settings.ocrLanguage': 'Language',
      'settings.ocrCommand': 'External command (image path is the last argument)',
      'settings.batch': 'Batch write',
      'settings.allowDuplicate': 'Allow duplicate notes',
      'settings.createDeck': 'Create a missing deck',
      'settings.chunkSize': 'Notes per batch (1..200)',
      'settings.timeout': 'Batch request timeout (ms)',
      'settings.save': 'Save settings',
      'settings.saving': 'Saving…',
      'settings.saved': 'Settings saved',
      'settings.loadVoices': 'Refresh voices',
      'settings.ankiHint': 'Connection used by the write tools; applied immediately after saving.',
      'settings.audioHint': 'Used by anki_media tts; audio is copied into the Anki media library.',
      'settings.ocrHint': 'Read text from images without network access.',
      'settings.batchHint': 'Defaults for direct writes; up to 200 notes at a time.',
      'settings.saveHint': 'Settings stay on this machine and survive plugin updates.',
      'common.loading': 'Loading…',
      'common.error': 'Something went wrong',
      'common.close': 'Close',
      'common.refresh': 'Refresh',
      'common.none': 'none',
      'common.save': 'Save',
      'common.saving': 'Saving…',
      'common.cancel': 'Cancel',
      'common.edit': 'Edit',
      'common.delete': 'Delete',
    };

    let boundT = null;
    function localeIsEnglish() {
      try {
        const snapshot = boundT ? null : bridge.ctx?.locale?.getSnapshot?.();
        return String(snapshot?.active ?? navigator.language ?? '').toLowerCase().startsWith('en');
      } catch {
        return false;
      }
    }
    function t(key, vars) {
      let value = null;
      if (boundT !== null) {
        try {
          const external = boundT(key);
          if (typeof external === 'string' && external !== '' && external !== key) value = external;
        } catch {
          // fall through to local dictionaries
        }
      }
      if (value === null) {
        const dict = localeIsEnglish() ? EN : ZH;
        value = dict[key] ?? ZH[key] ?? key;
      }
      if (vars && typeof vars === 'object') {
        value = value.replace(/\{(\w+)\}/g, (match, name) => (vars[name] === undefined ? match : String(vars[name])));
      }
      return value;
    }

    function el(tag, props, ...children) {
      return e(tag, props ?? null, ...children.filter((child) => child !== false && child !== null && child !== undefined));
    }

    async function request(pathname, method = 'GET', body) {
      const init = { method, headers: { accept: 'application/json' } };
      if (body !== undefined) {
        init.headers['content-type'] = 'application/json';
        init.body = JSON.stringify(body);
      }
      const response = await fetch(`${API}/${pathname}`, init);
      let data = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      if (!response.ok) throw new Error(data?.error ?? `${response.status} ${response.statusText}`);
      return data;
    }

    function selectPanel(panelId) {
      const ctx = bridge.ctx;
      const layout = ctx?.get?.('layout') ?? ctx?.layout;
      try {
        layout?.selectPanel?.(panelId);
      } catch (error) {
        console.warn('[anki-workbench] selectPanel failed', error);
      }
    }

    function formatTime(value) {
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? String(value ?? '') : date.toLocaleString();
    }

    function statusLabel(status) {
      return t(`status.${status}`) ?? status;
    }

    function countOf(value) {
      if (Array.isArray(value)) return value.length;
      const number = Number(value);
      return Number.isFinite(number) && number > 0 ? number : 0;
    }

    function failureTitle(value) {
      if (!Array.isArray(value)) return undefined;
      const lines = value
        .map((item) => (typeof item === 'string' ? item : item?.error))
        .filter((line) => typeof line === 'string' && line !== '');
      return lines.length > 0 ? lines.join('\n') : undefined;
    }

    // ------------------------------------------------------------------ icon
    function WorkbenchIcon({ size = 20, active = false }) {
      return el('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        xmlns: 'http://www.w3.org/2000/svg',
        'aria-hidden': 'true',
        style: { display: 'block' },
      },
      el('rect', {
        x: 4, y: 3, width: 14, height: 17, rx: 2.5,
        stroke: 'currentColor', strokeWidth: 1.6, opacity: active ? 1 : 0.75,
      }),
      el('rect', {
        x: 7, y: 6, width: 14, height: 17, rx: 2.5,
        fill: 'var(--dsw-alias-bg-layer-1, #fff)', stroke: 'currentColor', strokeWidth: 1.6,
      }),
      el('path', {
        d: 'M10.2 12.2l1.5 1.5 3.2-3.4',
        stroke: 'var(--dsw-alias-state-business-primary, #3b82f6)', strokeWidth: 1.8,
        strokeLinecap: 'round', strokeLinejoin: 'round',
      }),
      el('path', { d: 'M10 16.5h8', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', opacity: 0.6 }));
    }

    function Button({ children, onClick, kind = 'default', disabled = false, title }) {
      return el('button', {
        type: 'button',
        className: `awb-btn awb-btn-${kind}`,
        onClick,
        disabled,
        title,
      }, children);
    }

    function Labeled({ label, children }) {
      return el('label', { className: 'awb-labeled' },
        el('span', { className: 'awb-label' }, label),
        children);
    }

    function Kicker({ children }) {
      return el('p', { className: 'awb-kicker' }, children);
    }

    function Stat({ index, label, value, tone = '' }) {
      return el('div', { className: `awb-stat${tone ? ` awb-stat-${tone}` : ''}` },
        el('span', { className: 'awb-stat-index' }, index),
        el('span', { className: 'awb-stat-value' }, String(value)),
        el('span', { className: 'awb-stat-label' }, label));
    }

    function FormSection({ index, title, hint, children }) {
      return el('section', { className: 'awb-form-section' },
        el('div', { className: 'awb-form-section-head' },
          el('span', { className: 'awb-index' }, index),
          el('div', null,
            el('h3', null, title),
            hint ? el('p', { className: 'awb-hint' }, hint) : null)),
        el('div', { className: 'awb-form-body' }, children));
    }

    function Toggle({ checked, onChange, label }) {
      return el('label', { className: 'awb-toggle' },
        el('input', { type: 'checkbox', checked, onChange }),
        el('span', { className: 'awb-toggle-track', 'aria-hidden': 'true' },
          el('span', { className: 'awb-toggle-thumb' })),
        el('span', { className: 'awb-toggle-label' }, label));
    }

    function CardStack() {
      return el('div', { className: 'awb-stack', 'aria-hidden': 'true' },
        el('span'), el('span'), el('span'));
    }

    function Notice({ kind = 'info', children, onClose }) {
      if (!children) return null;
      return el('div', { className: `awb-notice awb-notice-${kind}` },
        el('div', { className: 'awb-notice-text' }, children),
        onClose ? el('button', { type: 'button', className: 'awb-notice-close', onClick: onClose }, '×') : null);
    }

    function Toast({ text }) {
      return text ? el('div', { className: 'awb-toast' }, text) : null;
    }

    function HealthBadge({ health, error, onRetry }) {
      if (health === null && error === '') {
        return el('div', { className: 'awb-health awb-health-checking' },
          el('span', { className: 'awb-dot' }),
          el('span', { className: 'awb-health-text' }, t('health.checking')));
      }
      if (error !== '' || !health?.ok) {
        return el('div', { className: 'awb-health awb-health-bad' },
          el('span', { className: 'awb-dot' }),
          el('div', { className: 'awb-health-copy' },
            el('span', { className: 'awb-health-main' },
              error !== '' ? error : (health?.anki?.error ?? t('health.offline'))),
            el('button', { type: 'button', className: 'awb-link', onClick: onRetry }, t('health.retry'))));
      }
      const meta = [
        `${health.modelCount} ${t('health.models')}`,
        `${health.deckCount} ${t('health.decks')}`,
        health.ffmpeg?.ok ? t('health.ffmpegOk') : t('health.ffmpegMissing'),
      ];
      return el('div', { className: 'awb-health' },
        el('span', { className: 'awb-dot' }),
        el('div', { className: 'awb-health-copy' },
          el('span', { className: 'awb-health-main' }, `AnkiConnect v${health.anki.version}`),
          el('span', { className: 'awb-health-meta' }, meta.join(' · '))));
    }

    function WorkbenchPage() {
      const [tab, setTab] = useState('batches');
      const [health, setHealth] = useState(null);
      const [healthError, setHealthError] = useState('');
      const [batches, setBatches] = useState([]);
      const [totalBatches, setTotalBatches] = useState(0);
      const [stats, setStats] = useState({ batches: 0, added: 0, undoable: 0 });
      const [settings, setSettings] = useState(null);
      const [filters, setFilters] = useState({ from: '', to: '' });
      const [detailId, setDetailId] = useState('');
      const [refreshKey, setRefreshKey] = useState(0);
      const [loadError, setLoadError] = useState('');
      const [toast, setToast] = useState('');

      const reload = useCallback(async () => {
        try {
          const query = new URLSearchParams();
          if (filters.from !== '') query.set('from', filters.from);
          if (filters.to !== '') query.set('to', filters.to);
          const suffix = query.toString();
          const [healthResult, batchResult, settingsResult, statsResult] = await Promise.all([
            request('health'),
            request(`batches${suffix === '' ? '' : `?${suffix}`}`),
            request('settings'),
            request('stats'),
          ]);
          setHealth(healthResult);
          setHealthError('');
          setBatches(Array.isArray(batchResult?.batches) ? batchResult.batches : []);
          setTotalBatches(Number(batchResult?.total) || 0);
          setStats({
            batches: Number(statsResult?.batches) || 0,
            added: Number(statsResult?.added) || 0,
            undoable: Number(statsResult?.undoable) || 0,
          });
          setSettings(settingsResult?.settings ?? null);
          setLoadError('');
        } catch (error) {
          setLoadError(String(error?.message ?? error));
        }
      }, [filters, refreshKey]);

      useEffect(() => {
        reload();
      }, [reload]);

      useEffect(() => {
        let stopped = false;
        let working = false;
        const tick = async () => {
          if (stopped || working) return;
          working = true;
          try {
            const result = await request('ui-request');
            if (result?.open === true && !stopped) {
              selectPanel(PANEL_ID);
              setTab('batches');
              reload();
            }
          } catch {
            // the page is optional; retry on the next tick
          } finally {
            working = false;
          }
        };
        const timer = setInterval(tick, 1500);
        return () => {
          stopped = true;
          clearInterval(timer);
        };
      }, [reload]);

      useEffect(() => {
        if (toast === '') return undefined;
        const timer = setTimeout(() => setToast(''), 2400);
        return () => clearTimeout(timer);
      }, [toast]);

      const refresh = () => setRefreshKey((key) => key + 1);

      return el('div', { className: 'awb-root' },
        el('header', { className: 'awb-masthead' },
          el('div', { className: 'awb-identity' },
            el('div', { className: 'awb-brandmark', 'aria-hidden': 'true' },
              el(WorkbenchIcon, { size: 24, active: true })),
            el('div', { className: 'awb-heading' },
              el('p', { className: 'awb-eyebrow' }, t('page.eyebrow')),
              el('h1', { className: 'awb-title' }, t('page.title')),
              el('p', { className: 'awb-subtitle' }, t('page.subtitle')))),
          el(HealthBadge, { health, error: healthError, onRetry: reload })),
        loadError !== '' ? el(Notice, { kind: 'error', children: loadError }) : null,
        el('section', { className: 'awb-stats' },
          el(Stat, { index: '01', label: t('stats.batches'), value: stats.batches }),
          el(Stat, { index: '02', label: t('stats.notes'), value: stats.added, tone: 'accent' }),
          el(Stat, { index: '03', label: t('stats.undoable'), value: stats.undoable, tone: 'warm' })),
        el('nav', { className: 'awb-tabs', role: 'tablist' },
          ['batches', 'templates', 'settings'].map((key) => el('button', {
            key,
            type: 'button',
            role: 'tab',
            'aria-selected': tab === key,
            className: `awb-tab${tab === key ? ' awb-tab-active' : ''}`,
            onClick: () => setTab(key),
          }, t(`tab.${key}`)))),
        el('main', { className: 'awb-main' },
          tab === 'batches'
            ? el(BatchesTab, {
              batches,
              total: totalBatches,
              filters,
              onFilters: setFilters,
              reload,
              refresh,
              setToast,
              onDetail: setDetailId,
            })
            : tab === 'templates'
              ? el(TemplatesTab, { reload, setToast })
              : el(SettingsTab, {
                settings,
                reload,
                setToast,
                onSaved: (next) => {
                  setSettings(next);
                  reload();
                },
              })),
        detailId !== '' ? el(BatchDetailModal, {
          batchId: detailId,
          onClose: () => setDetailId(''),
          onChanged: () => {
            refresh();
            reload();
          },
          setToast,
        }) : null,
        el('footer', { className: 'awb-foot' }, t('page.footerNote')),
        el(Toast, { text: toast }));
    }

    function StatusChip({ status }) {
      return el('span', { className: `awb-chip awb-chip-${status}` }, statusLabel(status));
    }

    function plainText(value) {
      return String(value ?? '')
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function BatchesTab({
      batches,
      total = batches.length,
      filters = { from: '', to: '' },
      onFilters = () => {},
      reload,
      refresh,
      setToast,
      onDetail = () => {},
    }) {
      const [busyId, setBusyId] = useState('');
      const [error, setError] = useState('');

      const undo = async (batch) => {
        if (typeof window !== 'undefined' && typeof window.confirm === 'function'
          && !window.confirm(t('batches.undoConfirm'))) return;
        setBusyId(batch.id);
        setError('');
        try {
          await request('batches/undo', 'POST', { batchId: batch.id });
          setToast(t('batches.undoDone'));
          await reload();
        } catch (undoError) {
          setError(String(undoError?.message ?? undoError));
        } finally {
          setBusyId('');
        }
      };

      const setDate = (key, value) => {
        onFilters({ ...filters, [key]: value });
      };

      return el('section', { className: 'awb-panel' },
        el('div', { className: 'awb-panel-head' },
          el('div', null,
            el(Kicker, null, 'LEDGER / 01'),
            el('h2', null, t('batches.title')),
            el('p', { className: 'awb-hint' }, t('batches.hint'))),
          el(Button, { kind: 'ghost', onClick: reload }, `↻ ${t('batches.refresh')}`)),
        el('div', { className: 'awb-filterbar' },
          el('label', { className: 'awb-field awb-field-inline' },
            el('span', null, t('batches.from')),
            el('input', {
              type: 'date',
              value: filters.from,
              max: filters.to || undefined,
              onChange: (event) => setDate('from', event.target.value),
            })),
          el('label', { className: 'awb-field awb-field-inline' },
            el('span', null, t('batches.to')),
            el('input', {
              type: 'date',
              value: filters.to,
              min: filters.from || undefined,
              onChange: (event) => setDate('to', event.target.value),
            })),
          filters.from !== '' || filters.to !== ''
            ? el(Button, { kind: 'ghost', onClick: () => onFilters({ from: '', to: '' }) }, t('batches.clearFilter'))
            : el('span', { className: 'awb-hint' }, t('batches.allTime')),
          el('span', { className: 'awb-filter-total' }, t('batches.total', { n: total }))),
        error !== '' ? el(Notice, { kind: 'error', onClose: () => setError(''), children: error }) : null,
        batches.length === 0
          ? el('div', { className: 'awb-empty' },
            el(CardStack),
            el('p', { className: 'awb-empty-title' }, t('batches.emptyTitle')),
            el('p', { className: 'awb-empty-hint' }, t('batches.empty')))
          : el('div', { className: 'awb-table-wrap' },
            el('table', { className: 'awb-table' },
              el('thead', null,
                el('tr', null,
                  ['time', 'model', 'deck', 'requested', 'added', 'duplicates', 'failed', 'status', 'actions']
                    .map((key) => el('th', {
                      key,
                      className: ['requested', 'added', 'duplicates', 'failed'].includes(key) ? 'awb-cell-num' : null,
                    }, t(`batches.${key}`))))),
              el('tbody', null,
                batches.map((batch) => el('tr', { key: batch.id },
                  el('td', { className: 'awb-cell-time', title: batch.id, 'data-label': t('batches.time') }, formatTime(batch.createdAt)),
                  el('td', { className: 'awb-cell-model', 'data-label': t('batches.model') }, batch.modelName || t('common.none')),
                  el('td', { className: 'awb-cell-deck', 'data-label': t('batches.deck') }, batch.deckName || t('common.none')),
                  el('td', { className: 'awb-cell-num', 'data-label': t('batches.requested') }, String(batch.requested)),
                  el('td', { className: 'awb-cell-num awb-cell-strong', 'data-label': t('batches.added') }, String(batch.added)),
                  el('td', { className: 'awb-cell-num', 'data-label': t('batches.duplicates') }, String(countOf(batch.duplicates))),
                  el('td', {
                    className: `awb-cell-num${countOf(batch.failed) > 0 ? ' awb-cell-bad' : ''}`,
                    title: failureTitle(batch.failed),
                    'data-label': t('batches.failed'),
                  }, String(countOf(batch.failed))),
                  el('td', { className: 'awb-cell-status', 'data-label': t('batches.status') }, el(StatusChip, { status: batch.status })),
                  el('td', { className: 'awb-cell-action', 'data-label': t('batches.actions') },
                    el('div', { className: 'awb-row-actions' },
                      el(Button, { kind: 'ghost', onClick: () => onDetail(batch.id) }, t('batches.detail')),
                      batch.status !== 'undone' && batch.noteIds.length > 0
                        ? el(Button, {
                          kind: 'danger',
                          disabled: busyId === batch.id,
                          onClick: () => undo(batch),
                        }, busyId === batch.id ? t('batches.undoBusy') : t('batches.undo'))
                        : el('span', { className: 'awb-hint' }, batch.status === 'undone' ? t('batches.undone') : '')))))))));
    }

    function BatchDetailModal({ batchId, onClose, onChanged, setToast }) {
      const [detail, setDetail] = useState(null);
      const [error, setError] = useState('');
      const [busy, setBusy] = useState(false);
      const [selectedNotes, setSelectedNotes] = useState([]);
      const [selectedCards, setSelectedCards] = useState([]);

      const load = useCallback(async () => {
        try {
          const result = await request(`batches/detail?batchId=${encodeURIComponent(batchId)}`);
          setDetail(result);
          setError('');
        } catch (loadError) {
          setError(String(loadError?.message ?? loadError));
        }
      }, [batchId]);

      useEffect(() => {
        load();
      }, [load]);

      const notes = Array.isArray(detail?.notes) ? detail.notes : [];
      const cards = Array.isArray(detail?.cards) ? detail.cards : [];

      const toggle = (list, setList, id) => {
        setList(list.includes(id) ? list.filter((value) => value !== id) : [...list, id]);
      };

      const remove = async (kind) => {
        const isNotes = kind === 'notes';
        const ids = isNotes ? selectedNotes : selectedCards;
        if (ids.length === 0) return;
        const message = isNotes ? t('detail.deleteNotesConfirm', { n: ids.length }) : t('detail.deleteCardsConfirm', { n: ids.length });
        if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(message)) return;
        setBusy(true);
        setError('');
        try {
          await request(isNotes ? 'batches/delete-notes' : 'batches/delete-cards', 'POST', {
            batchId,
            [isNotes ? 'noteIds' : 'cardIds']: ids,
            confirm: true,
          });
          setSelectedNotes([]);
          setSelectedCards([]);
          setToast(isNotes ? t('detail.notesDeleted') : t('detail.cardsDeleted'));
          await load();
          onChanged();
        } catch (deleteError) {
          setError(String(deleteError?.message ?? deleteError));
        } finally {
          setBusy(false);
        }
      };

      return el('div', { className: 'awb-modal-backdrop', role: 'presentation', onClick: onClose },
        el('div', {
          className: 'awb-modal',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': t('detail.title'),
          onClick: (event) => event.stopPropagation(),
        },
          el('header', { className: 'awb-modal-head' },
            el('div', null,
              el(Kicker, null, 'BATCH DETAIL'),
              el('h2', null, t('detail.title')),
              detail ? el('p', { className: 'awb-hint' }, `${formatTime(detail.createdAt)} · ${detail.modelName || t('common.none')} · ${detail.deckName || t('common.none')}`) : null),
            el('button', { type: 'button', className: 'awb-modal-close', onClick: onClose, 'aria-label': t('detail.close') }, '×')),
          error !== '' ? el(Notice, { kind: 'error', onClose: () => setError(''), children: error }) : null,
          detail === null
            ? el('p', { className: 'awb-hint' }, t('common.loading'))
            : el('div', { className: 'awb-detail' },
              el('div', { className: 'awb-detail-bar' },
                el('div', { className: 'awb-detail-counts' },
                  el('span', { className: 'awb-detail-count' }, t('detail.noteCount', { n: notes.length })),
                  el('span', { className: 'awb-detail-count' }, t('detail.cardCount', { n: cards.length }))),
                el('div', { className: 'awb-row-actions' },
                  el(Button, { kind: 'danger', disabled: busy || selectedCards.length === 0, onClick: () => remove('cards') },
                    t('detail.deleteCards', { n: selectedCards.length })),
                  el(Button, { kind: 'danger', disabled: busy || selectedNotes.length === 0, onClick: () => remove('notes') },
                    t('detail.deleteNotes', { n: selectedNotes.length })))),
              el('p', { className: 'awb-detail-hint' }, t('detail.hint')),
              notes.length === 0
                ? el('p', { className: 'awb-hint' }, t('detail.empty'))
                : notes.map((note, noteIndex) => el('article', { key: note.noteId, className: 'awb-note-card' },
                  el('header', { className: 'awb-note-head' },
                    el('div', { className: 'awb-note-title' },
                      el('span', { className: 'awb-note-index' }, String(noteIndex + 1).padStart(2, '0')),
                      el('div', { className: 'awb-note-titletext' },
                        el('span', { className: 'awb-note-kicker' }, t('detail.noteLabel')),
                        el('label', { className: 'awb-check' },
                          el('input', {
                            type: 'checkbox',
                            checked: selectedNotes.includes(note.noteId),
                            onChange: () => toggle(selectedNotes, setSelectedNotes, note.noteId),
                          }),
                          el('span', { className: 'awb-note-id' }, `#${note.noteId}`)))),
                    el('span', { className: 'awb-note-model' }, note.modelName)),
                  el('dl', { className: 'awb-note-fields' },
                    Object.entries(note.fields ?? {}).map(([key, value]) => el('div', { key, className: 'awb-note-field' },
                      el('dt', null, key),
                      el('dd', null, plainText(value) || t('common.none'))))),
                  Array.isArray(note.tags) && note.tags.length > 0
                    ? el('div', { className: 'awb-note-tags' }, note.tags.map((tag) => el('span', { key: tag, className: 'awb-tag' }, tag)))
                    : null,
                  Array.isArray(note.cards) && note.cards.length > 0
                    ? el('section', { className: 'awb-note-cards' },
                      el('p', { className: 'awb-card-list-head' }, t('detail.cardsUnderNote', { n: note.cards.length })),
                      el('div', { className: 'awb-card-list' },
                        note.cards.map((card) => el('label', { key: card.cardId, className: 'awb-card-item' },
                          el('div', { className: 'awb-card-side' },
                            el('input', {
                              type: 'checkbox',
                              checked: selectedCards.includes(card.cardId),
                              onChange: () => toggle(selectedCards, setSelectedCards, card.cardId),
                            }),
                            el('span', { className: 'awb-card-id' }, `#${card.cardId}`)),
                          el('div', { className: 'awb-card-copy' },
                            el('div', { className: 'awb-card-line' },
                              el('span', { className: 'awb-card-label' }, t('detail.question')),
                              el('p', { className: 'awb-card-q' }, plainText(card.question) || t('common.none'))),
                            el('div', { className: 'awb-card-line' },
                              el('span', { className: 'awb-card-label' }, t('detail.answer')),
                              el('p', { className: 'awb-card-a' }, plainText(card.answer) || t('common.none'))))))))
                    : el('p', { className: 'awb-hint' }, t('detail.noCards')))))));
    }

    function TemplatesTab({ reload, setToast }) {
      const [templates, setTemplates] = useState([]);
      const [query, setQuery] = useState('');
      const [editing, setEditing] = useState(null);
      const [error, setError] = useState('');
      const [busy, setBusy] = useState(false);
      const [summaryFor, setSummaryFor] = useState(null);
      const [summaryOpen, setSummaryOpen] = useState(false);
      const [summaryBatchIds, setSummaryBatchIds] = useState([]);
      const [summaryBatches, setSummaryBatches] = useState([]);
      const [summaryBusy, setSummaryBusy] = useState(false);
      const [summaryError, setSummaryError] = useState('');

      const load = useCallback(async () => {
        try {
          const result = await request(`templates?q=${encodeURIComponent(query)}`);
          setTemplates(Array.isArray(result?.templates) ? result.templates : []);
          setError('');
        } catch (loadError) {
          setError(String(loadError?.message ?? loadError));
        }
      }, [query]);

      useEffect(() => {
        load();
      }, [load]);

      const open = async (template) => {
        setError('');
        if (!template || template.id === undefined) {
          setEditing({
            id: '',
            title: '',
            modelName: '',
            deckName: '',
            fields: [],
            summary: '',
            material: '',
          });
          return;
        }
        try {
          const result = await request(`templates/get?templateId=${encodeURIComponent(template.id)}`);
          setEditing({ ...result.template, fieldsText: (result.template.fields ?? []).join(', ') });
        } catch (loadError) {
          setError(String(loadError?.message ?? loadError));
        }
      };

      const save = async () => {
        if (editing === null) return;
        setBusy(true);
        setError('');
        try {
          const payload = {
            id: editing.id || undefined,
            title: editing.title,
            modelName: editing.modelName,
            deckName: editing.deckName,
            fields: String(editing.fieldsText ?? '').split(',').map((field) => field.trim()).filter(Boolean),
            summary: editing.summary,
            material: editing.material,
          };
          await request('templates/save', 'POST', payload);
          setToast(t('templates.saved'));
          setEditing(null);
          await load();
        } catch (saveError) {
          setError(String(saveError?.message ?? saveError));
        } finally {
          setBusy(false);
        }
      };

      const openSummary = async (template) => {
        setSummaryFor(template ?? null);
        setSummaryOpen(true);
        setSummaryBatchIds([]);
        setSummaryBatches([]);
        setSummaryError('');
        try {
          const result = await request('batches?limit=200');
          const list = Array.isArray(result?.batches) ? result.batches : [];
          setSummaryBatches(list);
          const usable = list.find((batch) => Number(batch.added) > 0) ?? list[0];
          if (usable) {
            setSummaryBatchIds([usable.id]);
          }
        } catch (loadError) {
          setSummaryError(String(loadError?.message ?? loadError));
        }
      };

      const toggleSummaryBatch = (id) => {
        setSummaryBatchIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
      };

      const closeSummary = () => {
        if (summaryBusy) return;
        setSummaryOpen(false);
        setSummaryFor(null);
      };

      const runSummary = async () => {
        if (!summaryOpen || summaryBatchIds.length === 0) return;
        setSummaryBusy(true);
        setSummaryError('');
        try {
          const result = summaryFor === null
            ? await request('templates/from-batch', 'POST', { batchIds: summaryBatchIds })
            : await request('templates/summarize', 'POST', { templateId: summaryFor.id, batchIds: summaryBatchIds });
          setSummaryOpen(false);
          setSummaryFor(null);
          if (result?.summaryError) {
            setToast(`${t('templates.createdNoSummary')} ${result.summaryError}`);
          } else {
            setToast(t(summaryFor === null ? 'templates.createdFromBatch' : 'templates.summarySaved'));
          }
          await load();
        } catch (runError) {
          setSummaryError(String(runError?.message ?? runError));
        } finally {
          setSummaryBusy(false);
        }
      };

      const remove = async (template) => {
        if (typeof window !== 'undefined' && typeof window.confirm === 'function'
          && !window.confirm(t('templates.deleteConfirm', { title: template.title }))) return;
        setBusy(true);
        try {
          await request('templates/delete', 'POST', { templateId: template.id });
          setToast(t('templates.deleted'));
          await load();
        } catch (deleteError) {
          setError(String(deleteError?.message ?? deleteError));
        } finally {
          setBusy(false);
        }
      };

      const copyReference = async (template) => {
        const text = t('templates.referenceValue', { title: template.title });
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
          } else {
            throw new Error('clipboard unavailable');
          }
          setToast(t('templates.copiedRef'));
        } catch {
          setToast(text);
        }
      };

      const field = (key) => ({
        value: editing?.[key] ?? '',
        onChange: (event) => setEditing({ ...editing, [key]: event.target.value }),
      });

      const content = el('section', { className: 'awb-panel' },
        el('div', { className: 'awb-panel-head' },
          el('div', null,
            el(Kicker, null, 'PATTERNS / 02'),
            el('h2', null, t('templates.title')),
            el('p', { className: 'awb-hint' }, t('templates.hint')),
            el('p', { className: 'awb-hint awb-reference-hint' }, t('templates.referenceHint'))),
          el('div', { className: 'awb-row-actions' },
            el('input', {
              className: 'awb-search',
              type: 'search',
              value: query,
              placeholder: t('templates.search'),
              onChange: (event) => setQuery(event.target.value),
            }),
            el(Button, { onClick: () => openSummary(null) }, t('templates.fromBatch')),
            el(Button, { onClick: () => open(null) }, t('templates.new')))),
        error !== '' ? el(Notice, { kind: 'error', onClose: () => setError(''), children: error }) : null,
        editing !== null
          ? el('div', { className: 'awb-template-editor' },
            el('div', { className: 'awb-editor-head' },
              el(Kicker, null, 'PATTERN'),
              el('h3', null, editing.id ? t('templates.editorEdit') : t('templates.editorNew')),
              el('p', { className: 'awb-hint' }, t('templates.editorHint'))),
            el('div', { className: 'awb-editor-section' },
              el('p', { className: 'awb-editor-section-title' }, t('templates.basicSection')),
              el('div', { className: 'awb-form-grid' },
                el('label', { className: 'awb-field' }, el('span', null, t('templates.name')), el('input', { autoFocus: true, ...field('title') })),
                el('label', { className: 'awb-field' }, el('span', null, t('templates.model')), el('input', field('modelName'))),
                el('label', { className: 'awb-field' }, el('span', null, t('templates.deck')), el('input', field('deckName'))),
                el('label', { className: 'awb-field awb-field-wide' }, el('span', null, t('templates.fields')), el('input', field('fieldsText'))))),
            el('div', { className: 'awb-editor-section' },
              el('p', { className: 'awb-editor-section-title' }, t('templates.contentSection')),
              el('label', { className: 'awb-field' }, el('span', null, t('templates.summary')),
                el('textarea', { rows: 6, ...field('summary') })),
              el('label', { className: 'awb-field awb-editor-material' }, el('span', null, t('templates.material')),
                el('textarea', { rows: 5, ...field('material') }))),
            el('div', { className: 'awb-editor-actions' },
              el(Button, { kind: 'primary', disabled: busy, onClick: save }, busy ? t('common.saving') : t('common.save')),
              el(Button, { kind: 'ghost', onClick: () => setEditing(null) }, t('common.cancel'))))
          : null,
        editing !== null
          ? null
          : templates.length === 0
            ? el('div', { className: 'awb-empty' },
              el(CardStack),
              el('p', { className: 'awb-empty-title' }, t('templates.emptyTitle')),
              el('p', { className: 'awb-empty-hint' }, t('templates.empty')))
            : el('div', { className: 'awb-template-grid' },
              templates.map((template) => el('article', { key: template.id, className: 'awb-template-card' },
              el('div', { className: 'awb-template-top' },
                el('h3', null, template.title),
                el('span', { className: 'awb-hint' }, template.modelName || t('common.none'))),
              el('p', { className: 'awb-hint' }, template.summary || t('templates.noSummary')),
              el('div', { className: 'awb-template-meta' },
                el('span', null, t('templates.used', { n: Number(template.batchCount) || 0 })),
                el('span', null, (template.fields ?? []).join(' · '))),
              el('div', { className: 'awb-row-actions' },
                el(Button, { kind: 'ghost', onClick: () => copyReference(template) }, t('templates.copyRef')),
                el(Button, { kind: 'ghost', onClick: () => openSummary(template) }, t('templates.summarize')),
                el(Button, { kind: 'ghost', onClick: () => open(template) }, t('common.edit')),
                el(Button, { kind: 'danger', disabled: busy, onClick: () => remove(template) }, t('common.delete')))))));

      const summaryModal = summaryOpen ? el('div', {
        className: 'awb-modal-backdrop',
        role: 'presentation',
        onClick: closeSummary,
      },
      el('div', {
        className: 'awb-modal awb-summary-modal',
        role: 'dialog',
        'aria-modal': 'true',
        onClick: (event) => event.stopPropagation(),
      },
      el('header', { className: 'awb-modal-head' },
        el('div', null,
          el(Kicker, null, 'SUMMARY'),
          el('h2', null, t(summaryFor === null ? 'templates.fromBatchTitle' : 'templates.summarizeTitle')),
          el('p', { className: 'awb-hint' }, summaryFor === null
            ? t('templates.fromBatchHint')
            : t('templates.summarizeHint', { title: summaryFor.title }))),
        el('button', {
          type: 'button',
          className: 'awb-modal-close',
          onClick: closeSummary,
          'aria-label': t('detail.close'),
        }, '×')),
      summaryError !== '' ? el(Notice, { kind: 'error', onClose: () => setSummaryError(''), children: summaryError }) : null,
      summaryBatches.length === 0
        ? el('p', { className: 'awb-hint' }, t('templates.noBatches'))
        : el('div', { className: 'awb-field' },
          el('span', null, t('templates.chooseBatch')),
          el('p', { className: 'awb-hint' }, t('templates.multiHint')),
          el('div', { className: 'awb-batch-picker' },
            summaryBatches.map((batch) => {
              const usable = Number(batch.added) > 0;
              const checked = summaryBatchIds.includes(batch.id);
              return el('label', { key: batch.id, className: `awb-batch-option${usable ? '' : ' awb-batch-option-disabled'}` },
                el('input', {
                  type: 'checkbox',
                  checked,
                  disabled: !usable || summaryBusy,
                  onChange: () => toggleSummaryBatch(batch.id),
                }),
                el('span', { className: 'awb-batch-copy' },
                  el('strong', null, `${formatTime(batch.createdAt)} · ${batch.modelName || '—'} · ${batch.deckName || '—'}`),
                  el('span', { className: 'awb-hint' }, usable
                    ? t('templates.batchUsable', { added: batch.added, requested: batch.requested, status: statusLabel(batch.status) })
                    : t('templates.batchUnusable', { status: statusLabel(batch.status) }))));
            }))),
      el('div', { className: 'awb-editor-actions' },
        el(Button, { kind: 'ghost', disabled: summaryBusy, onClick: closeSummary }, t('common.cancel')),
        el(Button, {
          kind: 'primary',
          disabled: summaryBusy || summaryBatchIds.length === 0,
          onClick: runSummary,
        }, summaryBusy ? t('templates.summarizing') : t(summaryFor === null ? 'templates.createFromBatch' : 'templates.runSummary'))))) : null;

      return el(React.Fragment, null, content, summaryModal);
    }

    function SettingsTab({ settings, setToast, onSaved }) {
      const [draft, setDraft] = useState(settings);
      const [catalog, setCatalog] = useState({ voices: [], natural: { available: false, voices: [], error: '' } });
      const [voiceError, setVoiceError] = useState('');
      const [saving, setSaving] = useState(false);
      const [saveError, setSaveError] = useState('');

      useEffect(() => {
        setDraft(settings);
      }, [settings]);

      const loadVoices = useCallback(async () => {
        setVoiceError('');
        try {
          const result = await request('voices');
          setCatalog({
            voices: Array.isArray(result?.voices) ? result.voices : [],
            natural: {
              available: result?.natural?.available === true,
              voices: Array.isArray(result?.natural?.voices) ? result.natural.voices : [],
              error: String(result?.natural?.error ?? ''),
            },
          });
        } catch (error) {
          setVoiceError(String(error?.message ?? error));
        }
      }, []);

      useEffect(() => {
        loadVoices();
      }, [loadVoices]);

      if (draft === null) return el('section', { className: 'awb-card' }, t('common.loading'));

      const patch = (section, key, value) => {
        setDraft((current) => ({ ...current, [section]: { ...current[section], [key]: value } }));
      };

      const save = async () => {
        setSaving(true);
        setSaveError('');
        try {
          const result = await request('settings', 'POST', draft);
          setToast(t('settings.saved'));
          if (typeof onSaved === 'function') onSaved(result?.settings ?? draft);
        } catch (error) {
          setSaveError(String(error?.message ?? error));
        } finally {
          setSaving(false);
        }
      };

      const natural = catalog.natural;
      const naturalHint = natural.available
        ? t('settings.naturalFound', { count: natural.voices.length })
        : (natural.error || t('settings.naturalMissing'));

      return el('section', { className: 'awb-panel awb-settings' },
        el('div', { className: 'awb-panel-head' },
          el('div', null,
            el(Kicker, null, 'CONFIG / 02'),
            el('h2', null, t('settings.title')))),
        saveError !== '' ? el(Notice, { kind: 'error', onClose: () => setSaveError(''), children: saveError }) : null,
        el(FormSection, { index: '01', title: t('settings.anki'), hint: t('settings.ankiHint') },
          el('div', { className: 'awb-form-grid' },
            el(Labeled, { label: t('settings.ankiUrl') },
              el('input', {
                className: 'awb-input',
                value: draft.anki.url,
                onChange: (event) => patch('anki', 'url', event.target.value),
              })),
            el(Labeled, { label: t('settings.ankiKey') },
              el('input', {
                className: 'awb-input',
                type: 'password',
                value: draft.anki.apiKey,
                onChange: (event) => patch('anki', 'apiKey', event.target.value),
              })),
            el(Labeled, { label: t('settings.ankiTimeout') },
              el('input', {
                className: 'awb-input',
                type: 'number',
                min: 1000,
                max: 300000,
                value: draft.anki.timeoutMs,
                onChange: (event) => patch('anki', 'timeoutMs', Number(event.target.value)),
              })))),
        el(FormSection, { index: '02', title: t('settings.audio'), hint: t('settings.audioHint') },
          el('div', { className: 'awb-form-grid' },
            el(Labeled, { label: t('settings.engine') },
              el('select', {
                className: 'awb-input',
                value: draft.audio.engine,
                onChange: (event) => patch('audio', 'engine', event.target.value),
              },
              el('option', { value: 'auto' }, t('settings.engineAuto')),
              el('option', { value: 'system' }, t('settings.engineSystem')),
              el('option', { value: 'natural' }, t('settings.engineNatural')))),
            draft.audio.engine !== 'system'
              ? el(Labeled, { label: t('settings.naturalVoice') },
                el('select', {
                  className: 'awb-input',
                  value: draft.audio.voice,
                  onChange: (event) => patch('audio', 'voice', event.target.value),
                },
                el('option', { value: '' }, t('settings.voiceAuto')),
                natural.voices.map((voice) => el('option', {
                  key: voice.path,
                  value: voice.name,
                }, voice.name))))
              : el(Labeled, { label: t('settings.voice') },
                el('select', {
                  className: 'awb-input',
                  value: draft.audio.voice,
                  onChange: (event) => patch('audio', 'voice', event.target.value),
                },
                el('option', { value: '' }, t('settings.voiceDefault')),
                catalog.voices.map((voice, index) => {
                  const name = typeof voice === 'string' ? voice : voice?.name;
                  const locale = typeof voice === 'string' ? '' : voice?.locale;
                  return el('option', {
                    key: name || String(index),
                    value: name || '',
                  }, `${name || ''}${locale ? ` (${locale})` : ''}`);
                }))),
            el(Labeled, { label: t('settings.rate') },
              el('input', {
                className: 'awb-input',
                type: 'number',
                min: -10,
                max: 10,
                step: 1,
                value: draft.audio.rate,
                onChange: (event) => patch('audio', 'rate', Number(event.target.value)),
              })),
            el(Labeled, { label: t('settings.format') },
              el('select', {
                className: 'awb-input',
                value: draft.audio.format,
                onChange: (event) => patch('audio', 'format', event.target.value),
              },
              el('option', { value: 'mp3' }, 'MP3'),
              el('option', { value: 'wav' }, 'WAV'))),
            el(Labeled, { label: t('settings.ffmpeg') },
              el('input', {
                className: 'awb-input',
                value: draft.audio.ffmpegPath,
                onChange: (event) => patch('audio', 'ffmpegPath', event.target.value),
              })),
            draft.audio.engine !== 'system'
              ? el(Labeled, { label: t('settings.lunaDir') },
                el('input', {
                  className: 'awb-input',
                  placeholder: t('settings.lunaDirPlaceholder'),
                  value: draft.audio.lunaDir,
                  onChange: (event) => patch('audio', 'lunaDir', event.target.value),
                }))
              : null),
          draft.audio.engine !== 'system'
            ? el('p', { className: natural.available ? 'awb-hint' : 'awb-hint awb-hint-warn' }, naturalHint)
            : null,
          el('div', { className: 'awb-actions' },
            el(Button, { kind: 'ghost', onClick: loadVoices }, `↻ ${t('settings.loadVoices')}`)),
          voiceError !== '' ? el(Notice, { kind: 'warn', children: voiceError }) : null),
        el(FormSection, { index: '03', title: t('settings.ocr'), hint: t('settings.ocrHint') },
          el('div', { className: 'awb-form-grid' },
            el(Labeled, { label: t('settings.ocrEngine') },
              el('select', {
                className: 'awb-input',
                value: draft.ocr.engine,
                onChange: (event) => patch('ocr', 'engine', event.target.value),
              },
              el('option', { value: 'windows' }, t('settings.ocrWindows')),
              el('option', { value: 'external' }, t('settings.ocrExternal')))),
            el(Labeled, { label: t('settings.ocrLanguage') },
              el('input', {
                className: 'awb-input',
                value: draft.ocr.language,
                onChange: (event) => patch('ocr', 'language', event.target.value),
              })),
            el(Labeled, { label: t('settings.ocrCommand') },
              el('input', {
                className: 'awb-input',
                value: draft.ocr.externalCommand,
                onChange: (event) => patch('ocr', 'externalCommand', event.target.value),
              })))),
        el(FormSection, { index: '04', title: t('settings.batch'), hint: t('settings.batchHint') },
          el('div', { className: 'awb-toggle-row' },
            el(Toggle, {
              checked: draft.batch.allowDuplicate,
              onChange: (event) => patch('batch', 'allowDuplicate', event.target.checked),
              label: t('settings.allowDuplicate'),
            }),
            el(Toggle, {
              checked: draft.batch.createDeck,
              onChange: (event) => patch('batch', 'createDeck', event.target.checked),
              label: t('settings.createDeck'),
            })),
          el('div', { className: 'awb-form-grid' },
            el(Labeled, { label: t('settings.chunkSize') },
              el('input', {
                className: 'awb-input',
                type: 'number',
                min: 1,
                max: 200,
                value: draft.batch.chunkSize,
                onChange: (event) => patch('batch', 'chunkSize', Number(event.target.value)),
              })),
            el(Labeled, { label: t('settings.timeout') },
              el('input', {
                className: 'awb-input',
                type: 'number',
                min: 1000,
                max: 600000,
                value: draft.batch.timeoutMs,
                onChange: (event) => patch('batch', 'timeoutMs', Number(event.target.value)),
              })))),
        el('div', { className: 'awb-savebar' },
          el('span', { className: 'awb-savebar-note' }, t('settings.saveHint')),
          el(Button, { kind: 'primary', onClick: save, disabled: saving }, saving ? t('settings.saving') : t('settings.save'))));
    }

    const CSS = `
      .awb-root {
        --awb-serif: "Iowan Old Style", "Palatino Linotype", "Noto Serif SC", "Songti SC", "SimSun", serif;
        --awb-mono: "Cascadia Code", "SFMono-Regular", Consolas, monospace;
        --awb-ink: var(--dsw-alias-label-primary, #1d1b18);
        --awb-muted: var(--dsw-alias-label-secondary, #7a746b);
        --awb-line: var(--dsw-alias-border-l1, #e7e1d6);
        --awb-line-strong: var(--dsw-alias-border-l2, #d5cec1);
        --awb-card: var(--dsw-alias-bg-layer-1, #fffdf8);
        --awb-sunk: var(--dsw-alias-bg-layer-2, #f4f0e7);
        --awb-accent: var(--dsw-alias-state-business-primary, #3056d3);
        --awb-warm: var(--dsw-alias-state-warn-primary, #b45309);
        color: var(--awb-ink);
        background:
          radial-gradient(1100px 520px at 88% -12%, color-mix(in srgb, var(--awb-accent) 9%, transparent), transparent 68%),
          radial-gradient(800px 500px at -12% 108%, color-mix(in srgb, var(--awb-warm) 7%, transparent), transparent 62%),
          var(--dsw-alias-bg-base, #fbf9f3);
        height: 100%;
        min-height: 100%;
        overflow-y: auto;
        overflow-x: hidden;
        scrollbar-gutter: stable;
        box-sizing: border-box;
        max-width: 1160px;
        margin: 0 auto;
        padding: 30px clamp(20px, 4vw, 44px) 48px;
        font-size: 13px;
        line-height: 1.55;
        -webkit-font-smoothing: antialiased;
      }
      .awb-root *, .awb-root *::before, .awb-root *::after { box-sizing: border-box; }
      .awb-root::-webkit-scrollbar { width: 10px; }
      .awb-root::-webkit-scrollbar-thumb { background: var(--awb-line-strong); border-radius: 999px; border: 3px solid transparent; background-clip: padding-box; }
      .awb-masthead { display: flex; align-items: flex-end; justify-content: space-between; gap: 22px; padding-bottom: 22px; margin-bottom: 0; border-bottom: 1px solid var(--awb-line); flex-wrap: wrap; animation: awb-rise .45s ease both; }
      .awb-identity { display: flex; align-items: flex-start; gap: 18px; min-width: 0; }
      .awb-brandmark {
        width: 54px; height: 54px; flex: 0 0 auto; display: grid; place-items: center;
        color: var(--awb-accent); border-radius: 14px;
        border: 1px solid color-mix(in srgb, var(--awb-accent) 34%, var(--awb-line));
        background: linear-gradient(145deg, color-mix(in srgb, var(--awb-accent) 13%, var(--awb-card)), var(--awb-card));
        box-shadow: 0 10px 22px -16px color-mix(in srgb, var(--awb-accent) 55%, transparent), inset 0 0 0 1px color-mix(in srgb, #fff 24%, transparent);
        transform: rotate(-3deg);
      }
      .awb-heading { min-width: 0; }
      .awb-eyebrow { margin: 0 0 5px; font-family: var(--awb-mono); font-size: 9.5px; letter-spacing: .22em; text-transform: uppercase; color: var(--awb-accent); }
      .awb-title { margin: 0 0 7px; font-family: var(--awb-serif); font-size: 31px; line-height: 1.12; font-weight: 600; letter-spacing: -.02em; }
      .awb-subtitle { margin: 0; max-width: 52ch; color: var(--awb-muted); font-size: 12.5px; }
      .awb-health {
        max-width: 330px; min-width: 220px; display: flex; align-items: flex-start; gap: 10px;
        padding: 10px 14px; border: 1px solid var(--awb-line); border-radius: 12px;
        background: color-mix(in srgb, var(--awb-card) 88%, transparent);
        box-shadow: 0 16px 34px -32px rgba(0, 0, 0, .5);
      }
      .awb-health-checking { color: var(--awb-muted); }
      .awb-health-bad { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #dc2626) 42%, var(--awb-line)); }
      .awb-health-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
      .awb-health-main { font-size: 12px; font-weight: 600; line-height: 1.4; overflow-wrap: anywhere; }
      .awb-health-meta { font-family: var(--awb-mono); font-size: 9.5px; letter-spacing: .02em; color: var(--awb-muted); line-height: 1.5; }
      .awb-health-text { font-size: 12px; padding-top: 2px; }
      .awb-dot { width: 7px; height: 7px; margin-top: 5px; border-radius: 50%; background: var(--dsw-alias-state-success-primary, #16a34a); flex: 0 0 auto; box-shadow: 0 0 0 4px color-mix(in srgb, var(--dsw-alias-state-success-primary, #16a34a) 14%, transparent); animation: awb-pulse 2.8s ease-in-out infinite; }
      .awb-health-bad .awb-dot { background: var(--dsw-alias-state-error-primary, #dc2626); box-shadow: 0 0 0 4px color-mix(in srgb, var(--dsw-alias-state-error-primary, #dc2626) 14%, transparent); }
      .awb-link { appearance: none; align-self: flex-start; border: 0; background: transparent; color: var(--awb-accent); cursor: pointer; font: inherit; font-size: 10.5px; text-decoration: underline; text-underline-offset: 2px; padding: 0; }
      .awb-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin: 22px 0 20px; animation: awb-rise .45s .06s ease both; }
      .awb-stat {
        position: relative; overflow: hidden; padding: 15px 18px 14px;
        border: 1px solid var(--awb-line); border-radius: 12px; background: var(--awb-card);
        box-shadow: 0 18px 36px -38px rgba(0, 0, 0, .55);
      }
      .awb-stat::after { content: ''; position: absolute; right: -26px; bottom: -38px; width: 104px; height: 104px; border-radius: 50%; background: color-mix(in srgb, var(--awb-accent) 5%, transparent); }
      .awb-stat-accent::after { background: color-mix(in srgb, var(--awb-accent) 9%, transparent); }
      .awb-stat-warm::after { background: color-mix(in srgb, var(--awb-warm) 9%, transparent); }
      .awb-stat-index { position: absolute; top: 14px; right: 16px; font-family: var(--awb-mono); font-size: 9px; letter-spacing: .14em; color: var(--awb-muted); opacity: .8; }
      .awb-stat-value { display: block; font-family: var(--awb-serif); font-size: 32px; line-height: 1; letter-spacing: -.03em; font-variant-numeric: lining-nums tabular-nums; margin-bottom: 7px; }
      .awb-stat-accent .awb-stat-value { color: var(--awb-accent); }
      .awb-stat-warm .awb-stat-value { color: var(--awb-warm); }
      .awb-stat-label { display: block; font-size: 10.5px; letter-spacing: .12em; color: var(--awb-muted); }
      .awb-tabs { display: inline-flex; gap: 2px; padding: 4px; margin: 0 0 18px; border: 1px solid var(--awb-line); border-radius: 999px; background: var(--awb-sunk); animation: awb-rise .45s .1s ease both; }
      .awb-tab { appearance: none; border: 0; background: transparent; color: var(--awb-muted); padding: 7px 18px; font: inherit; font-size: 12px; letter-spacing: .06em; cursor: pointer; border-radius: 999px; transition: color .18s ease, background .18s ease, box-shadow .18s ease; }
      .awb-tab:hover { color: var(--awb-ink); }
      .awb-tab-active { background: var(--awb-ink); color: var(--dsw-alias-bg-base, #fff); font-weight: 600; box-shadow: 0 5px 14px -8px rgba(0, 0, 0, .6); }
      .awb-tab-active:hover { color: var(--dsw-alias-bg-base, #fff); }
      .awb-main { min-width: 0; animation: awb-rise .45s .14s ease both; }
      .awb-panel {
        position: relative; padding: 22px; border: 1px solid var(--awb-line); border-radius: 16px;
        background: color-mix(in srgb, var(--awb-card) 96%, transparent);
        box-shadow: 0 34px 70px -64px rgba(0, 0, 0, .7), inset 0 1px 0 color-mix(in srgb, #fff 32%, transparent);
      }
      .awb-panel::before { content: ''; position: absolute; left: 22px; right: 22px; top: -1px; height: 2px; border-radius: 2px; background: linear-gradient(90deg, var(--awb-accent), color-mix(in srgb, var(--awb-accent) 30%, transparent) 38%, transparent 72%); opacity: .75; }
      .awb-panel-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 16px; flex-wrap: wrap; }
      .awb-panel h2 { margin: 0 0 3px; font-family: var(--awb-serif); font-size: 22px; line-height: 1.25; font-weight: 600; letter-spacing: -.01em; }
      .awb-kicker { margin: 0 0 6px; font-family: var(--awb-mono); font-size: 9px; letter-spacing: .18em; text-transform: uppercase; color: var(--awb-muted); }
      .awb-hint { margin: 0; color: var(--awb-muted); font-size: 11.5px; line-height: 1.55; }
      .awb-labeled { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
      .awb-label { font-size: 10.5px; letter-spacing: .08em; color: var(--awb-muted); }
      .awb-input {
        width: 100%; font: inherit; font-size: 12.5px; color: var(--awb-ink);
        background: var(--awb-card); border: 1px solid var(--awb-line-strong); border-radius: 8px;
        padding: 9px 10px; outline: none; transition: border-color .16s ease, box-shadow .16s ease;
      }
      .awb-input:hover { border-color: color-mix(in srgb, var(--awb-ink) 28%, var(--awb-line-strong)); }
      .awb-input:focus { border-color: var(--awb-accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--awb-accent) 15%, transparent); }
      .awb-form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(190px, 100%), 1fr)); gap: 14px; margin-bottom: 4px; }
      .awb-form-grid > * { min-width: 0; }
      .awb-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
      .awb-field > span { font-size: 11.5px; letter-spacing: .05em; color: var(--awb-ink); }
      .awb-field input, .awb-field select, .awb-field textarea {
        width: 100%; min-width: 0; font: inherit; font-size: 13.5px; color: var(--awb-ink);
        background: var(--awb-card); border: 1px solid var(--awb-line-strong); border-radius: 8px;
        padding: 10px 11px; outline: none; transition: border-color .16s ease, box-shadow .16s ease;
      }
      .awb-field textarea { resize: vertical; line-height: 1.65; }
      .awb-field input:focus, .awb-field select:focus, .awb-field textarea:focus {
        border-color: var(--awb-accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--awb-accent) 15%, transparent);
      }
      .awb-field-inline { flex-direction: row; align-items: center; gap: 8px; }
      .awb-field-inline > span { flex: 0 0 auto; }
      .awb-field-inline input { width: auto; padding: 6px 8px; font-size: 11.5px; }
      .awb-field-wide { grid-column: 1 / -1; }
      .awb-filterbar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 14px 0 4px; padding: 10px 12px; border: 1px dashed var(--awb-line); border-radius: 10px; background: color-mix(in srgb, var(--awb-sunk) 55%, transparent); }
      .awb-filter-total { margin-left: auto; font-family: var(--awb-mono); font-size: 10px; letter-spacing: .08em; color: var(--awb-muted); }
      .awb-row-actions { display: flex; align-items: center; justify-content: flex-end; gap: 7px; flex-wrap: wrap; }
      .awb-search { font: inherit; font-size: 11.5px; color: var(--awb-ink); background: var(--awb-card); border: 1px solid var(--awb-line-strong); border-radius: 7px; padding: 7px 9px; min-width: 150px; outline: none; }
      .awb-search:focus { border-color: var(--awb-accent); }
      .awb-modal-backdrop { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: 22px; background: color-mix(in srgb, #0c0b09 42%, transparent); backdrop-filter: blur(3px); animation: awb-fade .18s ease both; }
      .awb-modal { width: min(1180px, 100%); max-height: 90vh; overflow: auto; padding: 28px; border: 1px solid var(--awb-line-strong); border-radius: 16px; background: var(--awb-root-bg, var(--awb-card)); box-shadow: 0 40px 90px -48px rgba(0, 0, 0, .8); animation: awb-rise .22s ease both; }
      .awb-summary-modal { width: min(720px, 100%); display: flex; flex-direction: column; gap: 14px; }
      .awb-summary-modal .awb-modal-head { margin-bottom: 2px; }
      .awb-summary-modal .awb-field select { width: 100%; }
      .awb-summary-modal .awb-editor-actions { margin-top: 4px; padding-top: 14px; border-top: 1px solid var(--awb-line); }
      .awb-modal-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding-bottom: 16px; border-bottom: 1px solid var(--awb-line); }
      .awb-modal-head h2 { margin: 0 0 4px; font-family: var(--awb-serif); font-size: 26px; font-weight: 600; }
      .awb-modal-close { appearance: none; border: 1px solid var(--awb-line); background: transparent; color: var(--awb-muted); border-radius: 50%; width: 28px; height: 28px; font-size: 17px; line-height: 1; cursor: pointer; flex: 0 0 auto; }
      .awb-modal-close:hover { color: var(--awb-ink); border-color: var(--awb-line-strong); }
      .awb-detail { display: flex; flex-direction: column; gap: 18px; padding-top: 18px; }
      .awb-detail-bar { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; padding: 13px 16px; border: 1px solid var(--awb-line-strong); border-radius: 11px; background: color-mix(in srgb, var(--awb-sunk) 55%, transparent); }
      .awb-detail-counts { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; }
      .awb-detail-count { padding: 5px 11px; border: 1px solid var(--awb-line); border-radius: 5px; font-family: var(--awb-mono); font-size: 12px; letter-spacing: .03em; color: var(--awb-ink); background: var(--awb-card); }
      .awb-detail-hint { margin: -4px 0 0; font-size: 12.5px; line-height: 1.65; color: var(--awb-muted); }
      .awb-note-card { border: 1px solid var(--awb-line-strong); border-radius: 13px; padding: 18px 20px; background: var(--awb-card); display: flex; flex-direction: column; gap: 14px; box-shadow: 0 20px 44px -44px rgba(0, 0, 0, .5); }
      .awb-note-head { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding-bottom: 13px; border-bottom: 1px solid var(--awb-line); }
      .awb-note-title { display: flex; align-items: center; gap: 12px; min-width: 0; }
      .awb-note-index { flex: 0 0 auto; width: 34px; height: 34px; display: grid; place-items: center; border: 1px solid var(--awb-line-strong); border-radius: 8px; font-family: var(--awb-mono); font-size: 13px; color: var(--awb-accent); background: color-mix(in srgb, var(--awb-accent) 6%, transparent); }
      .awb-note-titletext { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
      .awb-note-kicker { font-family: var(--awb-mono); font-size: 10.5px; letter-spacing: .12em; color: var(--awb-muted); }
      .awb-check { display: inline-flex; align-items: center; gap: 8px; font-family: var(--awb-mono); font-size: 12.5px; color: var(--awb-ink); cursor: pointer; }
      .awb-check input { accent-color: var(--awb-accent); width: 16px; height: 16px; }
      .awb-note-id { font-variant-numeric: tabular-nums; letter-spacing: .01em; }
      .awb-note-model { font-size: 12px; color: var(--awb-muted); white-space: nowrap; }
      .awb-note-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr)); gap: 11px; margin: 0; }
      .awb-note-field { min-width: 0; padding: 12px 14px; border: 1px solid var(--awb-line); border-radius: 9px; background: color-mix(in srgb, var(--awb-sunk) 40%, transparent); }
      .awb-note-field dt { margin-bottom: 5px; font-family: var(--awb-mono); font-size: 11px; letter-spacing: .1em; color: var(--awb-accent); }
      .awb-note-field dd { margin: 0; font-size: 15px; line-height: 1.7; overflow-wrap: anywhere; }
      .awb-note-tags { display: flex; gap: 6px; flex-wrap: wrap; }
      .awb-tag { padding: 3px 8px; border-radius: 4px; background: color-mix(in srgb, var(--awb-accent) 9%, transparent); color: var(--awb-accent); font-family: var(--awb-mono); font-size: 10.5px; }
      .awb-note-cards { margin: 2px 0 0 16px; padding: 13px 0 0 17px; border-top: 1px dashed var(--awb-line); border-left: 2px solid color-mix(in srgb, var(--awb-accent) 45%, transparent); }
      .awb-card-list-head { margin: 0 0 9px; font-family: var(--awb-mono); font-size: 10.5px; letter-spacing: .1em; color: var(--awb-accent); }
      .awb-card-list { display: flex; flex-direction: column; gap: 8px; }
      .awb-card-item { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 14px; align-items: start; padding: 12px 13px; border: 1px dashed var(--awb-line-strong); border-radius: 9px; background: color-mix(in srgb, var(--awb-sunk) 38%, transparent); cursor: pointer; }
      .awb-card-side { display: inline-flex; align-items: center; gap: 7px; padding-top: 2px; }
      .awb-card-side input { accent-color: var(--awb-accent); width: 15px; height: 15px; }
      .awb-card-id { font-family: var(--awb-mono); font-size: 11px; color: var(--awb-muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
      .awb-card-copy { min-width: 0; display: flex; flex-direction: column; gap: 8px; }
      .awb-card-line { display: grid; grid-template-columns: 40px minmax(0, 1fr); gap: 10px; align-items: baseline; }
      .awb-card-label { font-family: var(--awb-mono); font-size: 10.5px; letter-spacing: .06em; color: var(--awb-muted); }
      .awb-card-q, .awb-card-a { margin: 0; font-size: 14px; line-height: 1.65; overflow-wrap: anywhere; }
      .awb-card-a { color: var(--awb-muted); }
      .awb-template-editor { margin: 16px 0; padding: 20px; border: 1px solid var(--awb-line-strong); border-radius: 13px; background: var(--awb-card); box-shadow: 0 24px 60px -52px rgba(0, 0, 0, .55); display: flex; flex-direction: column; gap: 16px; }
      .awb-editor-head { padding-bottom: 14px; border-bottom: 1px solid var(--awb-line); }
      .awb-editor-head h3 { margin: 2px 0 4px; font-family: var(--awb-serif); font-size: 21px; font-weight: 600; }
      .awb-editor-section { display: flex; flex-direction: column; gap: 11px; }
      .awb-editor-section-title { margin: 0; font-family: var(--awb-mono); font-size: 10px; letter-spacing: .1em; color: var(--awb-accent); }
      .awb-editor-material textarea { min-height: 110px; }
      .awb-editor-actions { display: flex; justify-content: flex-end; gap: 9px; padding-top: 14px; border-top: 1px solid var(--awb-line); }
      .awb-template-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr)); gap: 11px; margin-top: 14px; }
      .awb-template-card { display: flex; flex-direction: column; gap: 8px; padding: 13px; border: 1px solid var(--awb-line); border-radius: 11px; background: var(--awb-card); }
      .awb-template-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
      .awb-template-top h3 { margin: 0; font-family: var(--awb-serif); font-size: 15.5px; font-weight: 600; overflow-wrap: anywhere; }
      .awb-template-meta { display: flex; justify-content: space-between; gap: 8px; font-family: var(--awb-mono); font-size: 9.5px; color: var(--awb-muted); }
      .awb-template-card .awb-row-actions { justify-content: flex-start; margin-top: auto; }
      @keyframes awb-fade { from { opacity: 0; } to { opacity: 1; } }
      .awb-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
      .awb-btn { appearance: none; font: inherit; font-size: 12px; letter-spacing: .02em; cursor: pointer; border-radius: 7px; padding: 8px 13px; border: 1px solid var(--awb-line-strong); background: var(--awb-card); color: var(--awb-ink); transition: transform .15s ease, box-shadow .15s ease, border-color .15s ease, background .15s ease; }
      .awb-btn:hover:not(:disabled) { transform: translateY(-1px); border-color: color-mix(in srgb, var(--awb-ink) 32%, var(--awb-line-strong)); box-shadow: 0 8px 18px -16px rgba(0, 0, 0, .55); }
      .awb-btn:disabled { opacity: .48; cursor: not-allowed; }
      .awb-btn-ghost { background: transparent; border-color: var(--awb-line); color: var(--awb-muted); }
      .awb-btn-ghost:hover:not(:disabled) { color: var(--awb-ink); background: color-mix(in srgb, var(--awb-ink) 4%, transparent); }
      .awb-btn-primary { background: var(--awb-ink); border-color: transparent; color: var(--dsw-alias-bg-base, #fff); font-weight: 600; letter-spacing: .04em; box-shadow: 3px 3px 0 color-mix(in srgb, var(--awb-accent) 55%, transparent); }
      .awb-btn-primary:hover:not(:disabled) { transform: translate(-1px, -1px); box-shadow: 4px 4px 0 color-mix(in srgb, var(--awb-accent) 62%, transparent); }
      .awb-btn-danger { color: var(--dsw-alias-state-error-primary, #c02626); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c02626) 55%, transparent); border-style: dashed; background: transparent; }
      .awb-btn-danger:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c02626) 7%, transparent); }
      .awb-empty {
        margin-top: 6px; padding: 44px 22px 38px; text-align: center; border: 1px dashed var(--awb-line-strong); border-radius: 12px;
        background: repeating-linear-gradient(-45deg, transparent 0 11px, color-mix(in srgb, var(--awb-ink) 2%, transparent) 11px 12px);
      }
      .awb-empty-title { margin: 0 0 5px; font-family: var(--awb-serif); font-size: 16px; font-weight: 600; }
      .awb-empty-hint { margin: 0 auto; max-width: 44ch; color: var(--awb-muted); font-size: 11.5px; }
      .awb-stack { position: relative; width: 62px; height: 50px; margin: 0 auto 18px; }
      .awb-stack span { position: absolute; inset: 0; border: 1px solid var(--awb-line-strong); border-radius: 7px; background: var(--awb-card); box-shadow: 0 8px 18px -18px rgba(0, 0, 0, .6); }
      .awb-stack span:nth-child(1) { transform: translate(-11px, 5px) rotate(-7deg); opacity: .55; }
      .awb-stack span:nth-child(2) { transform: translate(1px, 1px) rotate(-1deg); opacity: .8; }
      .awb-stack span:nth-child(3) { transform: translate(11px, 7px) rotate(6deg); }
      .awb-stack span:nth-child(3)::after { content: ''; position: absolute; left: 9px; right: 9px; top: 12px; height: 1px; background: var(--awb-line); box-shadow: 0 7px 0 var(--awb-line), 0 14px 0 var(--awb-line); }
      .awb-notice { display: flex; gap: 10px; align-items: flex-start; border-radius: 9px; padding: 9px 11px; margin: 8px 0 12px; border: 1px solid transparent; font-size: 12px; }
      .awb-notice-info { background: color-mix(in srgb, var(--awb-accent) 6%, transparent); border-color: color-mix(in srgb, var(--awb-accent) 28%, transparent); }
      .awb-notice-warn { background: color-mix(in srgb, var(--awb-warm) 8%, transparent); border-color: color-mix(in srgb, var(--awb-warm) 32%, transparent); }
      .awb-notice-error { background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #dc2626) 8%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #dc2626) 32%, transparent); }
      .awb-notice-text { flex: 1; white-space: pre-wrap; word-break: break-word; }
      .awb-notice-close { border: 0; background: transparent; color: inherit; cursor: pointer; font-size: 16px; line-height: 1; padding: 0 2px; }
      .awb-table-wrap { overflow-x: auto; margin: 2px -6px 0; }
      .awb-table { width: 100%; border-collapse: collapse; font-size: 12px; }
      .awb-table th, .awb-table td { text-align: left; padding: 9px 10px; white-space: nowrap; vertical-align: middle; }
      .awb-table th { font-family: var(--awb-mono); font-size: 9px; font-weight: 500; letter-spacing: .1em; color: var(--awb-muted); border-bottom: 1px solid var(--awb-line-strong); }
      .awb-table td { border-bottom: 1px dashed var(--awb-line); }
      .awb-table tbody tr { transition: background .16s ease; }
      .awb-table tbody tr:hover { background: color-mix(in srgb, var(--awb-accent) 4%, transparent); }
      .awb-table tbody tr:last-child td { border-bottom: 0; }
      .awb-cell-time { font-family: var(--awb-mono); font-size: 10.5px; color: var(--awb-muted); }
      .awb-cell-model { font-weight: 600; }
      .awb-cell-deck { color: var(--awb-muted); }
      .awb-cell-num { text-align: right; font-variant-numeric: lining-nums tabular-nums; }
      .awb-cell-strong { font-weight: 600; }
      .awb-cell-bad { color: var(--dsw-alias-state-error-primary, #c02626); font-weight: 600; }
      .awb-cell-action { text-align: right; }
      .awb-chip { display: inline-flex; align-items: center; gap: 5px; padding: 2px 7px; border: 1px solid currentColor; border-radius: 4px; font-family: var(--awb-mono); font-size: 9.5px; line-height: 1.5; letter-spacing: .06em; color: var(--awb-muted); }
      .awb-chip::before { content: ''; width: 4px; height: 4px; border-radius: 50%; background: currentColor; flex: 0 0 auto; }
      .awb-chip-writing { color: var(--awb-accent); }
      .awb-chip-writing::before { animation: awb-pulse 1.6s ease-in-out infinite; }
      .awb-chip-completed { color: var(--dsw-alias-state-success-primary, #15803d); }
      .awb-chip-partial { color: var(--awb-warm); }
      .awb-chip-failed { color: var(--dsw-alias-state-error-primary, #b91c1c); }
      .awb-chip-undone { color: var(--awb-muted); border-style: dashed; }
      .awb-form-section { display: grid; grid-template-columns: 168px minmax(0, 1fr); gap: 26px; padding: 22px 0; border-top: 1px dashed var(--awb-line); }
      .awb-reference-hint { margin-top: 4px; font-size: 10.5px; }
      .awb-batch-picker { display: grid; gap: 4px; max-height: 230px; overflow: auto; padding: 6px; border: 1px solid var(--awb-line); border-radius: 10px; background: var(--awb-card); }
      .awb-batch-option { display: flex; align-items: flex-start; gap: 9px; padding: 8px 9px; border-radius: 7px; cursor: pointer; }
      .awb-batch-option:hover { background: color-mix(in srgb, var(--awb-accent) 7%, transparent); }
      .awb-batch-option input { width: 16px; height: 16px; flex: 0 0 auto; margin: 2px 0 0; accent-color: var(--awb-accent); }
      .awb-batch-option-disabled { cursor: not-allowed; opacity: .55; }
      .awb-batch-copy { display: grid; gap: 2px; min-width: 0; font-size: 11.5px; }
      .awb-batch-copy strong { font-weight: 600; }
      .awb-form-section:first-of-type { border-top: 0; padding-top: 2px; }
      .awb-form-section-head { display: flex; gap: 10px; align-items: flex-start; }
      .awb-index { padding-top: 3px; font-family: var(--awb-mono); font-size: 9.5px; letter-spacing: .08em; color: var(--awb-accent); }
      .awb-form-section h3 { margin: 0 0 5px; font-family: var(--awb-serif); font-size: 16.5px; font-weight: 600; line-height: 1.3; }
      .awb-form-body { min-width: 0; }
      .awb-toggle-row { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 14px; }
      .awb-toggle { display: inline-flex; align-items: center; gap: 9px; padding: 9px 12px; border: 1px solid var(--awb-line); border-radius: 8px; background: var(--awb-card); cursor: pointer; font-size: 12px; user-select: none; transition: border-color .16s ease, background .16s ease; }
      .awb-toggle:hover { border-color: var(--awb-line-strong); }
      .awb-toggle input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
      .awb-toggle-track { position: relative; width: 34px; height: 19px; flex: 0 0 auto; border-radius: 999px; border: 1px solid var(--awb-line-strong); background: var(--awb-sunk); transition: background .18s ease, border-color .18s ease; }
      .awb-toggle-thumb { position: absolute; left: 2px; top: 2px; width: 13px; height: 13px; border-radius: 50%; background: var(--awb-muted); transition: transform .18s ease, background .18s ease; }
      .awb-toggle input:checked + .awb-toggle-track { background: color-mix(in srgb, var(--awb-accent) 22%, transparent); border-color: var(--awb-accent); }
      .awb-toggle input:checked + .awb-toggle-track .awb-toggle-thumb { transform: translateX(15px); background: var(--awb-accent); }
      .awb-toggle input:focus-visible + .awb-toggle-track { box-shadow: 0 0 0 3px color-mix(in srgb, var(--awb-accent) 18%, transparent); }
      .awb-savebar { position: sticky; bottom: -1px; display: flex; align-items: center; justify-content: space-between; gap: 16px; margin: 20px -22px -22px; padding: 14px 22px; border-top: 1px solid var(--awb-line); background: color-mix(in srgb, var(--awb-card) 94%, transparent); backdrop-filter: blur(10px); border-radius: 0 0 16px 16px; }
      .awb-savebar-note { color: var(--awb-muted); font-size: 10.5px; }
      .awb-foot { margin-top: 22px; padding-top: 14px; border-top: 1px solid var(--awb-line); font-family: var(--awb-mono); font-size: 9px; letter-spacing: .16em; text-transform: uppercase; color: var(--awb-muted); }
      .awb-toast { position: fixed; right: 24px; bottom: 24px; z-index: 40; padding: 10px 15px; border-radius: 8px; border-left: 3px solid var(--awb-accent); background: var(--awb-ink); color: var(--dsw-alias-bg-base, #fff); font-size: 12px; box-shadow: 0 18px 40px -20px rgba(0, 0, 0, .6); animation: awb-toast-in .25s ease both; }
      @keyframes awb-rise { from { opacity: 0; transform: translateY(9px); } to { opacity: 1; transform: translateY(0); } }
      @keyframes awb-toast-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
      @keyframes awb-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .4; } }
      @media (max-width: 820px) {
        .awb-masthead { align-items: flex-start; }
        .awb-health { width: 100%; max-width: none; }
        .awb-form-section { grid-template-columns: 1fr; gap: 12px; }
        .awb-form-section-head { align-items: baseline; }
        .awb-savebar-note { display: none; }
        .awb-savebar { justify-content: flex-end; }
      }
      @media (max-width: 640px) {
        .awb-stats { grid-template-columns: 1fr 1fr; }
        .awb-stat:nth-child(3) { grid-column: 1 / -1; }
        .awb-title { font-size: 26px; }
        .awb-brandmark { width: 46px; height: 46px; border-radius: 12px; }
        .awb-panel { padding: 18px; }
        .awb-panel::before { left: 18px; right: 18px; }
        .awb-savebar { margin: 20px -18px -18px; padding: 13px 18px; border-radius: 0 0 14px 14px; }
        .awb-table-wrap { overflow: visible; margin: 0; }
        .awb-table, .awb-table tbody { display: block; width: 100%; }
        .awb-table thead { display: none; }
        .awb-table tr {
          display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 9px 10px;
          margin: 0 0 10px; padding: 12px 13px; border: 1px solid var(--awb-line);
          border-radius: 11px; background: var(--awb-card);
        }
        .awb-table td { display: block; padding: 0; border: 0; min-width: 0; white-space: normal; }
        .awb-table td::before {
          content: attr(data-label); display: block; margin-bottom: 2px;
          font-family: var(--awb-mono); font-size: 8.5px; letter-spacing: .08em; color: var(--awb-muted);
        }
        .awb-cell-time { grid-column: 1 / -1; }
        .awb-cell-time::before { display: none; }
        .awb-cell-model { grid-column: 1 / 3; }
        .awb-cell-deck { grid-column: 3 / 5; }
        .awb-cell-num { text-align: left; }
        .awb-cell-status { grid-column: 1 / 3; align-self: center; }
        .awb-cell-status::before { display: none; }
        .awb-cell-action { grid-column: 3 / 5; display: flex; justify-content: flex-end; align-items: center; }
        .awb-cell-action::before { display: none; }
        .awb-cell-action .awb-btn { padding: 6px 10px; }
        .awb-modal { width: 100%; max-height: 94vh; padding: 18px 16px; border-radius: 14px; }
        .awb-detail-bar { align-items: flex-start; }
        .awb-card-item { grid-template-columns: minmax(0, 1fr); gap: 8px; }
        .awb-card-side { padding-top: 0; }
        .awb-card-line { grid-template-columns: 34px minmax(0, 1fr); }
        .awb-template-grid { grid-template-columns: minmax(0, 1fr); }
      }
      @media (prefers-reduced-motion: reduce) {
        .awb-root *, .awb-root *::before, .awb-root *::after { animation: none !important; transition: none !important; }
      }
    `;

    return {
      __test: { WorkbenchPage, BatchesTab, SettingsTab, TemplatesTab, BatchDetailModal },
      inject: ['slots', 'locale'],
      apply(ctx) {
        bridge.ctx = ctx;
        const effect = typeof ctx.effect === 'function'
          ? (fn, label) => ctx.effect(fn, label)
          : (fn) => {
            fn();
          };
        effect(() => {
          const style = document.createElement('style');
          style.dataset.ankiWorkbench = 'styles';
          style.textContent = CSS;
          document.head.appendChild(style);
          return () => {
            style.remove();
          };
        }, 'anki-workbench: styles');
        effect(() => {
          let disposeZh = null;
          let disposeEn = null;
          try {
            disposeZh = ctx.locale.register(NS, { zh: ZH, en: EN });
          } catch {
            try {
              disposeZh = ctx.locale.register(NS, 'zh', ZH);
              disposeEn = ctx.locale.register(NS, 'en', EN);
            } catch {
              // local dictionaries still drive the UI
            }
          }
          try {
            const bound = ctx.locale.bind(NS);
            boundT = typeof bound === 'function' ? bound : (key) => bound?.[key] ?? key;
          } catch {
            boundT = null;
          }
          return () => {
            boundT = null;
            try {
              disposeZh?.();
              disposeEn?.();
            } catch {
              // locale owned by the host
            }
          };
        }, 'anki-workbench: locale');

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 45,
          label: () => t('entry.label'),
        }, WorkbenchIcon));

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
        }, WorkbenchPage));
      },
    };
  },
});
