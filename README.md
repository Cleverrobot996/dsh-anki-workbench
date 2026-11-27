# ANKI 工作台（dsh-anki-workbench）

> 把已经准备好的笔记一次性写进本机 Anki；材料怎么映射到字段，由你的提示词决定。插件负责校验、批量写入和整批撤销。

一个 [DeepSeek Harness](https://github.com/deepseek-ai) 插件。无 npm 依赖，只用 Node 内置模块和宿主注入的服务。

## 它做什么

- **批量写入**：`anki_add_notes` 一次写 1–200 条；写入前校验模板、字段、牌组与重复，返回 `batchId`。
- **整批撤销**：按 `batchId` 撤销该批新建的全部笔记；写入历史永久保留，可按日期筛选。
- **题型沉淀**：按「模板 + 字段顺序」自动记录题型，保存字段映射、摘要、材料与使用次数；可多选历史批次补写摘要。
- **模型管理**：`anki_models` 通过 AnkiConnect 列出 / 读取 / 幂等创建笔记模板（字段、卡片模板、CSS、Cloze）。
- **笔记维护**：`anki_notes` 查询、修改、打标签、挂起、删除、同步。
- **语音与 OCR**：离线 TTS（系统语音 / Windows 自然语音）、图片 OCR、本地文件转存。
- **侧边栏页面**：批次 / 题型 / 设置三个页签。

## 它不做什么

- 不内置制卡提示词模式，不做草稿箱、逐卡预览、字段绑定或音频挂载流程；
- 模型不需要（也不应该）直接调 AnkiConnect —— 用下面的工具即可；
- 不内置 Anki 模板，也不改 Anki 自带模板。

## 装

前置：

- DeepSeek Harness 桌面版（在 0.2.1-rc.2 上开发验证）；
- 本机 Anki 已打开，并安装 [AnkiConnect](https://ankiweb.net/shared/info/2055492159)（默认 `http://127.0.0.1:8765`）。

从源码装：

```powershell
git clone https://github.com/Cleverrobot996/dsh-anki-workbench.git
dsh plugin --profile desktop add .\dsh-anki-workbench
```

或从 [Releases](https://github.com/Cleverrobot996/dsh-anki-workbench/releases) 下载 tgz：

```powershell
dsh plugin --profile desktop add .\dsh-anki-workbench-0.6.0.tgz
```

装完重启一次 DSH（bundle 层要重启才组装）。打开侧边栏的「ANKI工作台」，在 **设置** 里填 AnkiConnect 地址，点「重试」确认连上。

> `dsh` 指 DSH 的 CLI；桌面版通常在应用包的 `resources/runtime/cli/bin/dsh`。web profile 把 `desktop` 换成 `web`。

## 用

在对话里让模型按你的提示词制卡，并调用工具。典型流程：

1. 告诉模型：材料是什么、写进哪个模板和牌组、字段怎么填；
2. 模型调用 `anki_add_notes`，传 `modelName`、`deckName`、`notes[].fields`；
3. 从结果里拿到 `batchId`；写错了让模型调 `anki_workbench action=undo` 撤销；
4. 想复用同一套字段规则，写入时传 `template: { title: "题型标题" }`，插件会沉淀成题型；之后在对话里写「题型：<完整标题>」即可精确指定。

工具速查：

| 工具 | 作用 |
| --- | --- |
| `anki_add_notes` | 批量写入 1–200 条笔记；校验模板 / 字段 / 牌组 / 重复，返回 `batchId`。 |
| `anki_templates` | 题型的列出 / 读取 / 保存 / 总结 / 删除。 |
| `anki_models` | 笔记模板（note type）的列出 / 读取 / 幂等创建。 |
| `anki_notes` | 查询、修改、打标签、挂起、删除已有笔记。 |
| `anki_media` | 离线 TTS、图片 OCR、本地文件转存、语音列表。 |
| `anki_workbench` | 打开页面、统计、健康检查、批次详情、撤销、删除。 |

## 数据

默认 `%USERPROFILE%\.dsh\anki-workbench`（有 `DSH_PROFILE_DIR` / `DSH_PROFILE` 时跟随 profile）：

- `settings.json`：AnkiConnect、语音、OCR、批量默认值；
- `batches.json`：全部写入历史与撤销状态；
- `templates.json`：自动沉淀的题型；
- `media/`、`tmp/`：语音与 OCR 的临时文件。

从 0.3 升级时旧配置会按 v3 默认值重建，旧文件不删。

## 开发

```powershell
Get-ChildItem -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName }
node --test tests/workbench.test.mjs
node tests/client-smoke.mjs
```

## 许可

[MIT](./LICENSE)
