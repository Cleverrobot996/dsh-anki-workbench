/**
 * Host half of the ANKI batch importer: HTTP routes for the minimal page,
 * direct-write tools, and a short system-prompt section.
 */
import { WorkbenchRuntime } from './lib/runtime.js';
import { createAnkiWorkbenchRoutes } from './lib/routes.js';
import { registerWorkbenchTools } from './lib/tools.js';
import { WorkbenchStore } from './lib/store.js';
import { createTemplateSummarizer } from './lib/summarize.js';

const SYSTEM_PROMPT = `ANKI工作台插件提供直接写入 Anki 的工具。用户在提示词里规定「材料 → 模板字段」的映射；你只需把每条笔记的 fields 填成所选模板的真实字段名。
- 批量写入用 anki_add_notes（modelName、deckName、notes[].fields；一次 1..200 条），返回 batchId。
- fields 必须是模板真实字段名；不要填写「编号」字段，除非用户明确要求。
- 用户点名某个「题型」时，先用 anki_templates action=list/get 读取该题型的字段、摘要、材料与示例，再按它制卡；写入时把本次的 title/summary/material 作为 template 传给 anki_add_notes，插件会自动沉淀题型。用户给了明确的制卡规则时，template.summary 要由你亲自总结（不要省略），不要只依赖插件自动生成的字段顺序摘要。
- 精确指定题型的语法是「题型：<完整标题>」（用户可从题型卡「复制引用」得到）。看到这种写法时按标题精确匹配 get，不要靠语义猜；匹配不到就明确说没有该题型。
- 已有题型需要从笔记重新提炼摘要时，用 anki_templates action=summarize 并传 templateId，以及 batchIds（多批合并）或 batchId；插件会调用模型生成摘要。用户也可以直接在题型页点「补写摘要」并多选批次。
- 写错可用 anki_workbench action=undo、传 batchId 并加 confirm:true 撤销该批新建笔记。
- 批次历史永久保留，可按日期筛选；batchDetail 查看具体笔记与卡片；deleteNotes / deleteCards 分别按笔记和卡片颗粒度删除（都要 confirm:true）。
- 查询/修改已有笔记用 anki_notes；离线语音/OCR 用 anki_media。语音可用 ttsEngine=natural 走 Windows 自然语音（LunaTranslator），否则用系统语音。
- 目标模板还不存在时，用 anki_models action=ensure 通过 AnkiConnect 创建（传字段、正反面模板、CSS、isCloze）；已存在且模板/CSS 不同必须 confirm=true 才会覆盖。
- 不要直接调用 AnkiConnect。`;

function wrapRoutes(runtime) {
  return createAnkiWorkbenchRoutes(runtime).map((route) => ({
    ...route,
    handler: async (req, res) => {
      await runtime.init();
      return route.handler(req, res);
    },
  }));
}

export const inject = ['webServer', 'tools', 'systemPrompt', 'llm', 'agentDefaultModel'];

export function apply(ctx, config = {}) {
  const store = new WorkbenchStore();
  const summarizer = createTemplateSummarizer({
    llm: ctx.get('llm'),
    getSelection: () => ctx.get('agentDefaultModel')?.currentSelection?.(),
  });
  const runtime = new WorkbenchRuntime({ store, summarizer, config });
  const ready = runtime.init();
  ready.catch((error) => {
    console.error('[anki-workbench] init failed:', error);
  });

  ctx.effect(() => {
    const disposers = wrapRoutes(runtime).map((route) => ctx.webServer.register(route));
    return () => {
      for (const dispose of disposers) {
        try {
          dispose();
        } catch {
          // route already gone with the server
        }
      }
    };
  }, 'anki-workbench: http routes');

  ctx.effect(() => registerWorkbenchTools(ctx, runtime), 'anki-workbench: agent tools');

  ctx.effect(() => ctx.systemPrompt.section({
    name: 'anki-workbench',
    order: 40,
    interpolate: false,
    text: SYSTEM_PROMPT,
  }), 'anki-workbench: prompt section');

  return undefined;
}
