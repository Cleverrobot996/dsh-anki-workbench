/**
 * Host-side model helper: distill one batch's notes into a reusable template
 * summary. The browser button and the anki_templates tool both call this.
 */

function plain(value, max = 400) {
  const result = String(value ?? '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return result.length > max ? `${result.slice(0, max)}…` : result;
}

function buildPrompt({ template, batch, batches, notes }) {
  const sources = Array.isArray(batches) && batches.length > 0 ? batches : [batch];
  const fields = Array.isArray(template.fields) && template.fields.length > 0
    ? template.fields
    : Object.keys(notes[0]?.fields ?? {});
  const samples = notes.slice(0, 12).map((note, index) => {
    const content = fields
      .filter((field) => field !== '编号')
      .map((field) => `${field}：${plain(note.fields?.[field] ?? '', 220) || '（空）'}`)
      .join(' | ');
    return `样例 ${index + 1}：${content}`;
  });
  const batchLine = sources.length === 1
    ? `来源批次：${sources[0].createdAt || ''}，${sources[0].added ?? 0} 条笔记`
    : `来源批次：共 ${sources.length} 批，合计成功 ${sources.reduce((sum, item) => sum + (Number(item.added) || 0), 0)} 条笔记`;
  return [
    `题型标题：${template.title || '未命名'}`,
    `Anki 模板：${template.modelName || '未指定'}`,
    `字段顺序：${fields.join('、') || '未记录'}`,
    template.material ? `用户材料/规则（节选）：${plain(template.material, 1600)}` : '',
    batchLine,
    '',
    '笔记样例：',
    ...samples,
  ].filter((line) => line !== '').join('\n');
}

export function createTemplateSummarizer({ llm, getSelection }) {
  return async function summarizeTemplate({ template, batch, notes }) {
    if (!llm || typeof llm.stream !== 'function') {
      throw new Error('当前环境没有可用的模型服务，无法补写题型摘要。');
    }
    const selection = getSelection?.() ?? {};
    const provider = String(selection.provider ?? '').trim();
    const model = String(selection.model ?? '').trim();
    if (provider === '' || model === '') {
      throw new Error('没有可用的默认模型，无法补写题型摘要。');
    }
    const prompt = buildPrompt({ template, batch, notes });
    const system = [
      '你是 Anki 制卡规则分析器。',
      '根据题型字段和一批已生成笔记，总结这套卡片的制卡规则。',
      '只输出摘要正文，不要标题、不要 Markdown、不要解释过程。',
      '摘要要说明：材料如何落到各字段、如何拆分、答案粒度、语气和命名习惯。',
      '用 3 到 6 句短句，总长不超过 260 字；不要复述单条卡片的具体内容。',
    ].join('\n');
    let output = '';
    let failure = '';
    for await (const chunk of llm.stream({
      provider,
      model,
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
      system,
      maxTokens: 500,
      temperature: 0.2,
    })) {
      if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') output += chunk.text;
      if (chunk?.type === 'finish') {
        if (chunk.reason?.kind === 'error') failure = chunk.reason.failure?.message || '模型调用失败';
        if (chunk.reason?.kind === 'aborted') failure = '模型调用已取消';
      }
    }
    const summary = output.trim().replace(/^["'“”]+|["'“”]+$/g, '').slice(0, 4000);
    if (failure !== '') throw new Error(`补写摘要失败：${failure}`);
    if (summary === '') throw new Error('模型没有返回摘要内容，请重试或换一个批次。');
    return summary;
  };
}
