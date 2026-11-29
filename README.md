下面的内容是AI写的，其实你看简介就足够了

# ANKI 工作台

把已经准备好的笔记一次写进本机 Anki。材料怎么落到字段，由你的提示词决定；插件只负责校验、写入，以及写错之后整批撤回。它省掉的是最后一步：内容已经在对话里整理好了，别再一条条复制进字段里。

这是一个 DSH（DeepSeek Harness）插件，没有 npm 依赖。

## 先说四件重要的

1. **字段映射由你说。** 插件不内置「选择题怎么拆」「作文怎么分栏」这类规则。你在对话里讲清楚，模型把 `fields` 填成目标模板的真实字段名。
2. **写错能整批撤。** 每次写入返回一个 `batchId`；撤销按批走，不一张张删。历史永久保留，能按日期翻。
3. **得先有 Anki + AnkiConnect。** 插件不直接碰 Anki 的数据库文件，读写都走 `http://127.0.0.1:8765`。
4. **数据只在本机。** 默认 `%USERPROFILE%\.dsh\anki-workbench`，不上传任何地方。

## 一次写入大概是这样

1. 你先准备好材料，告诉模型：写进哪个模板、哪个牌组，每个字段放什么。
2. 模型调 `anki_add_notes`，一次 1–200 条。插件先校验模板、字段、牌组和重复，再分批写。
3. 结果里会有 `batchId`、新增数、重复数和失败明细。侧边栏「批次」页能看到这一批的笔记和卡片。
4. 写错了，让模型调 `anki_workbench action=undo` 传 `batchId`，整批删掉；也可以按笔记或卡片删。

比如在对话里说：

> 把这 30 道高数题写进「高数」模板，牌组「考研数学」。题干放 Question，答案放 Answer，解题步骤放 Solution。

模型会按模板的真实字段名填。字段名不对会在写入前报错，并列出可用字段——不会硬写。

## 除了写入，还有这些

- **题型沉淀**：每次写入按「模板 + 字段顺序」自动记一个题型，保存字段映射、摘要、材料和使用次数。下次在对话里写「题型：<完整标题>」就能精确沿用；也能多选历史批次补写摘要。
- **模板管理**：`anki_models` 列出 / 读取 / 幂等创建笔记模板（字段、卡片模板、CSS、Cloze）。已存在的模板要覆盖时得 `confirm=true`，避免误伤同模板的所有卡片。
- **笔记维护**：`anki_notes` 查询、修改、打标签、挂起、删除、同步。
- **离线语音 / OCR**：`anki_media` 用系统语音或 Windows 自然语音生成音频，图片走 Windows OCR；都不联网。
- **侧边栏页面**：批次 / 题型 / 设置三个页签。批次能按日期筛、看详情、撤销；设置里改 AnkiConnect、语音、OCR 和批量默认值。

## 边界

- 不内置制卡提示词模式，不做草稿箱、逐卡预览、字段绑定或音频挂载流程。
- 不内置 Anki 模板，也不改 Anki 自带模板；要新模板就用 `anki_models action=ensure` 建。
- 模型不需要（也不该）直接调 AnkiConnect，所有读写都走插件工具。

> 为什么不内置制卡模式：每个人的模板和题型都不一样，规则写死在插件里只会碍事。你把要求说清楚，模型按模板字段填，插件只做校验和写入。

## 装

前置：

- Windows 10/11（语音和 OCR 走 Windows 自带能力；其它平台没验证）；
- DeepSeek Harness 桌面版（在 0.2.1-rc.2 上验证）；
- 本机 Anki 已打开，并装了 [AnkiConnect](https://ankiweb.net/shared/info/2055492159)。

从源码：

```powershell
git clone https://github.com/Cleverrobot996/dsh-anki-workbench.git
dsh plugin --profile desktop add .\dsh-anki-workbench
```

或者从 [Releases](https://github.com/Cleverrobot996/dsh-anki-workbench/releases) 下 tgz：

```powershell
dsh plugin --profile desktop add .\dsh-anki-workbench-0.6.0.tgz
```

装完**重启一次 DSH**（bundle 层要重启才组装）。`dsh` 指 DSH 的 CLI，桌面版通常在应用包的 `resources/runtime/cli/bin/dsh`；web profile 把 `desktop` 换成 `web`。

## 第一次用

1. 打开 Anki，确认 AnkiConnect 在工作（默认 `http://127.0.0.1:8765`）。
2. 打开侧边栏「ANKI工作台」→ 设置，填 AnkiConnect 地址；有密钥就填。点「重试」，看到模型和牌组数量就算通了。
3. 回对话，按上面的例子让模型写一批。写入成功后，「批次」页里能看到记录。
4. 点进详情可以看每条的笔记和卡片；写错了点「撤销」，这一批新建的笔记会整批删掉。
5. 想固定一套字段规则，写入时给 `template: { title: "高数-选择题" }`，插件会沉淀成题型；以后写「题型：高数-选择题」就能沿用。

## 工具

| 工具 | 作用 |
| --- | --- |
| `anki_add_notes` | 批量写入 1–200 条笔记；校验模板 / 字段 / 牌组 / 重复，返回 `batchId`。 |
| `anki_templates` | 题型的 `list` / `get` / `save` / `summarize` / `delete`。 |
| `anki_models` | 笔记模板的 `list` / `get` / `ensure`。 |
| `anki_notes` | 查询、修改、打标签、挂起、删除、同步。 |
| `anki_media` | 离线 TTS、OCR、本地文件转存、语音列表。 |
| `anki_workbench` | 打开页面、统计、健康检查、批次详情、撤销、删除。 |

## 数据

默认 `%USERPROFILE%\.dsh\anki-workbench`（设了 `DSH_PROFILE_DIR` / `DSH_PROFILE` 时跟着 profile）：

```text
settings.json     AnkiConnect、语音、OCR、批量默认值
batches.json      全部写入历史和撤销状态
templates.json    自动沉淀的题型
media/            语音与 OCR 的临时文件
tmp/
```

## 开发

无 npm 依赖，Node 内置模块就能跑。

```powershell
Get-ChildItem -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName }
node --test tests/workbench.test.mjs
node tests/client-smoke.mjs
```

25 个用例，覆盖批量校验与分块、撤销、题型沉淀、卡片删除和工具参数契约。

## 许可

[MIT](./LICENSE)
