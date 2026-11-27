# 给 AI 助手看的（本仓库 = 一个 DSH 插件）

`dsh-anki-workbench`（中文名「ANKI工作台」）把准备好的笔记批量写进本机 Anki，并记录可撤销的批次；字段映射由用户自己的提示词决定。

## 帮用户装 / 排查

1. 确认 DSH 能正常启动，Anki 已打开并安装了 AnkiConnect（默认 `http://127.0.0.1:8765`）。
2. 安装（本地目录或 tgz）：

   ```bash
   dsh plugin --profile desktop add <本仓库路径或 tgz>
   ```

   本地目录会被 pnpm 链接，别移动或删除源目录；web profile 把 `desktop` 换成 `web`。
3. **必须重启一次 DSH**（bundle 层要重启才组装）。
4. 打开侧边栏「ANKI工作台」→ 设置，检查 AnkiConnect 地址和密钥；页面顶部有连接状态。
5. 排查：`GET http://127.0.0.1:<端口>/api/anki-workbench/health`；数据目录 `%USERPROFILE%\.dsh\anki-workbench`。

## 约定

- 工具参数 schema 只用 DSH 支持的 JSON Schema 子集（`type` / `properties` / `required` / `enum` / `items` 等），数值范围在 `execute` 里钳。
- 数据只写数据目录，不写插件包目录。
- 任何写盘或网络调用都要 try/catch：插件出错只该影响这一次操作，不能杀宿主。
- 页面接口只接受本机同源请求。
- 模型侧通过插件工具操作 Anki，**不要**直接调 AnkiConnect。
