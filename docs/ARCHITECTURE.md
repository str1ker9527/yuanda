# 原搭架构

**一个桌面窗口维护一份工程，界面与外部 Agent 共用文档引擎和撤销历史。** 外部客户端负责理解自然语言。未连接客户端时，编辑、保存、预览与导出仍能独立使用。接入步骤见[本地 Agent 接入](Agent接入.md)，字段和操作边界见[开发接口约定](开发接口约定.md)。

```mermaid
flowchart LR
  UI[桌面编辑界面] --> IPC[受限 preload 与 IPC]
  AG[外部 Agent] --> MCP[标准 MCP]
  MCP --> HTTP[鉴权本机 HTTP]
  IPC --> MAIN[Electron 主进程]
  HTTP --> MAIN
  MAIN --> ENGINE[DocumentEngine]
  ENGINE --> UI
  ENGINE --> SAVE[工程保存与恢复]
  ENGINE --> HTML[HTML 导出与原创运行器]
  ENGINE --> RP[有限 RP 导出]
```

## 代码入口

| 位置 | 职责 |
| --- | --- |
| [`app/main.mjs`](../app/main.mjs) | 窗口、文档实例、IPC、保存/恢复、预览、Agent 服务及生命周期 |
| [`app/platform-paths.mjs`](../app/platform-paths.mjs) | 定位本机 Electron、应用资源与开发包旁的可写目录 |
| [`app/atomic-write.mjs`](../app/atomic-write.mjs)、[`agent-files.mjs`](../app/agent-files.mjs) | 替换已有文件、创建备份及为 Agent 新文件分配不冲突的名称 |
| [`app/preload.cjs`](../app/preload.cjs) | 向渲染器暴露有限桌面操作；不开放通用 Node API |
| [`app/core/document.mjs`](../app/core/document.mjs) | 项目校验、命令分派、原子批次、revision 与撤销重做 |
| [`app/core/design-model.mjs`](../app/core/design-model.mjs) | 元件、页面、母版/实例关系与规范化 |
| [`app/core/page-tree-model.mjs`](../app/core/page-tree-model.mjs) | 独立页面目录、混合顺序、父级约束、递归删除与真实页面遍历 |
| [`app/core/guide-model.mjs`](../app/core/guide-model.mjs) | 本地/项目参考线校验，以及普通页面与母版实际使用的参考线集合 |
| [`app/core/hierarchy-model.mjs`](../app/core/hierarchy-model.mjs) | 组、容器归属、重排及锁定约束 |
| [`app/core/interaction-model.mjs`](../app/core/interaction-model.mjs) | 事件、分支、动作、表达式、面板与数据列表契约 |
| [`app/core/decimal-model.mjs`](../app/core/decimal-model.mjs) | 与离线 HTML 共用十进制解析、求和和求差 |
| [`app/core/view-model.mjs`](../app/core/view-model.mjs)、[`view-commands.mjs`](../app/core/view-commands.mjs) | 自适应继承、覆盖与编辑范围 |
| [`app/core/style-model.mjs`](../app/core/style-model.mjs)、[`style-renderer.mjs`](../app/core/style-renderer.mjs) | 样式校验、继承与可复用呈现 |
| [`app/core/image-model.mjs`](../app/core/image-model.mjs)、[`image-renderer.mjs`](../app/core/image-renderer.mjs) | 保留原图的编辑数据与呈现 |
| [`app/renderer/renderer.js`](../app/renderer/renderer.js) | 当前画布、选区、草稿与编辑命令队列 |
| `app/renderer/*-tools.js`、`editor-shell.js`、`docking.js` | 各编辑区、菜单、工作区设置与面板布局 |
| [`app/core/html-export.mjs`](../app/core/html-export.mjs)、[`html-runtime.mjs`](../app/core/html-runtime.mjs) | 独立 HTML 生成与浏览器交互执行 |
| [`app/core/rp-export.mjs`](../app/core/rp-export.mjs) | 先检查支持范围，再生成 RP 数据；不是 RP 导入器 |
| [`scripts/yuanda-mcp.mjs`](../scripts/yuanda-mcp.mjs)、[`yuanda-agent.mjs`](../scripts/yuanda-agent.mjs) | 外部客户端的 stdio 桥入口与一次性 CLI 请求入口 |
| [`app/agent-schema.mjs`](../app/agent-schema.mjs)、[`agent-server.mjs`](../app/agent-server.mjs)、[`agent-mcp.mjs`](../app/agent-mcp.mjs) | 契约发现、鉴权 HTTP 与标准 MCP 工具 |
| [`app/library-store.mjs`](../app/library-store.mjs)、[`core/library-model.mjs`](../app/core/library-model.mjs) | 本地库登记、校验、独立副本插入与引用重映射 |

## 一次修改如何生效

拖动元件时，界面先显示临时位置，松手后生成移动命令。主进程把命令交给 `DocumentEngine`。引擎在副本上逐条执行，整理母版和连接线等关系，再校验完整工程。任何一步失败都不会把这份副本替换成正式工程；成功且确有变化时才更新状态、增加 revision 并保存一条撤销记录。

## 外部编辑与并发

原搭启动本机 HTTP 服务，监听 `127.0.0.1` 的随机端口。MCP 客户端启动 stdio 桥，桥在每次请求时从指定连接文件读取当前端口和临时令牌。工具发现可以早于桌面应用启动。要确认实际连接，请读取工程名、项目 ID 和当前选区。完整工程和本机路径可能进入客户端上下文，演示时应选择虚构资料。

1. 客户端先读 `yuanda_get_state` 和 `yuanda_get_schema`。当前源码提供 12 个工具，契约修订号 20，运行中以窗口返回的能力为准。要修改“选中的对象”，还需核对 `selection` 中的页面与元件 ID。
2. 用 `yuanda_validate_commands` 在临时文档引擎中预检，再用相同的 `expectedRevision` 和命令调用 `yuanda_apply_commands`。预检不锁定工程。若中途发生人工修改，旧请求会被拒绝，客户端必须重读并保留新改动。
3. 提交后，主进程把新状态广播给编辑器。撤销和重做也会推进修订号。切换选区本身不写历史，因此相同修订号不能证明选区未变。
4. 正在输入的文字可能仍在渲染器草稿中。保存、导出和切换选区的外部请求会先尝试提交待处理输入，再核对修订号。如遇冲突，先在编辑器处理草稿，再重新读取工程。

撤销历史目前在内存中保存，最多 80 个已应用快照。文件里的工程版本、运行时 revision、Agent schemaRevision 和应用发行版本是不同概念；不可相互替代。

## 保存与恢复

`.yuanda` 是含模型及内嵌资源的 UTF-8 JSON。打开时规范化缺失的旧字段，再验证引用与类型；非法值不能因为“兼容”而被悄悄接受。保存前先处理未完成输入与待执行命令，写盘失败时保留状态和草稿。

保存已有工程时，先向同一目录的临时文件写入并同步，备份原文件为 `.bak` 后再用重命名替换。`yuanda_save` 传入 `name` 会另存并切换当前工程路径。`yuanda_export` 只生成新的导出文件。新文件采用排他创建，重名时改用数字后缀。撤销文档操作不会回滚磁盘文件。

源码运行使用仓库内的 `.local/yuanda-runtime` 和 `.local/yuanda-agent/connection.json`。开发包在 `原搭.app` 或 `原搭.exe` 所在目录读写 `data`、`projects` 和 `exports`。Mac 的运行数据放在签名包外。演示与开发请使用可写目录，移动开发包后更新客户端路径。

主进程对工程变更延迟约 300 毫秒排队写入 `recovery.json`。恢复记录包含工程快照、原路径和已保存摘要。恢复读取失败时检查运行目录下的 `recovery-error.txt`，自动写入失败时检查 `save-error.txt`。正常退出会清理本机连接文件。运行目录可能含未公开的设计和临时令牌，不能随源码分发。

## 页面目录与画布

`pages` 只保存真实页面，`pageFolders` 只保存目录；两类对象的 `parentId` 可组成混合树，`pageTreeOrder` 决定同层顺序。目录没有元件、尺寸和交互。选择目录只是编辑器树选中状态，不会替换当前画布或新增标签；文件夹折叠写入工程，普通页面的树折叠是本机工作区偏好。

HTML 使用混合树深度优先遍历得到真实页面列表，第一张真实页面作为首页。折叠只影响编辑器显示，不隐藏导出页面。目录不能作为交互跳页或 Agent 画布选择目标。删除目录递归清理后代与失效引用，删除页面则提升其直接子项；两者均经过同一事务和最后一页保护。当前 RP 写入器拒绝含目录的工程，不把目录转换为空白页。

## 参考线与吸附

项目根对象的 `globalGuides` 保存跨页坐标，页面和母版的 `guides` 保存各自坐标。`canvasGuideSets` 为真实页面返回本页和项目两组，为母版只返回本地一组，避免把编辑器的当前选择当成持久化归属。自适应视图沿用同一页面坐标，不对项目线建立独立覆盖；项目级修改不包进视图命令。

界面通过普通文档命令提交参考线，从 schemaRevision 13 起，Agent 可以发现同一契约。临时拖动带上开始时的项目、编辑目标和 revision；外部修改或目标切换会取消旧手势。显示、锁定、吸附与当前操作范围是工作区偏好，坐标是工程数据。

元件拖入预览使用可见整体边界和现有吸附计算；基础元件、母版、本地库条目的预览和最终命令共享落点。画布移动/未旋转自由缩放也使用本页与项目线。HTML 运行器不绘制编辑辅助线，RP 支持检查明确拒绝非空项目线；不能为了格式兼容静默清空它们。

## 编辑器与运行器

编辑器负责修改结构，HTML 运行器负责访客交互。预览与导出使用同一个 HTML 生成入口，以减少两条路径的差异。运行器解析结构化条件和动作，管理变量、等待队列、面板状态、数据行及视图切换；跳页或删除数据行会使相关过期等待失效。

输入框绑定 `value` 后，要通过 `input` 事件和 `updateRows` 将编辑写回对应行。跨页返回时，只有启用 `retainRowsOnNavigate` 的列表保留增删改后的行与行 ID。重新体验或刷新会重置。预览中的保存、确认等业务行为由原型自己定义，不会写入 `.yuanda`。

数据列表按稳定行 ID 维护输入。一次多行粘贴先检查所有目标，再写入并逐行触发事件。`sumRows`、`anyRow` 读取全表，覆盖筛选和分页隐藏的行。需要精确比较阈值时使用 `outsidePercent`，求差使用 `decimalSubtract`，避免先四舍五入或用浮点除法处理零基准。

文字、样式、图片等可复用呈现逻辑放在共享模块，但编辑器选择框、参考线、拖动预览和面板布局不会导出。页面在编辑器里看起来正确，只能证明编辑态；仍需在真实 HTML 中检查输入、事件、布局和状态保持。

## 扩展一个能力时会影响哪里

新持久化字段通常要同时考虑：默认值/旧文件迁移、字段校验、命令、引用清理、复制/库插入、母版与视图、渲染器、HTML、Agent schema 和测试。只新增界面按钮不算模型支持，只增加 schema 也不算整条桌面链路已验收。

测试分为模型/接口、真实输入的隔离 Electron 界面、实际 HTML 运行、打包桌面/MCP，以及源码与成品字节核对。每一层证明不同事项；发行记录应保留失败与后续修复，不合并成无法对应源码的笼统“全部通过”。

## 可选的辅助输入

启动页、文件导入和单次文字改写共用编辑器的文档、历史和版本检查。首次使用页只做入口，放映室副本生成新的工程 ID。恢复文件异常时先尝试备份，无法保全时本次停写该恢复文件。原路径保存前还会比对磁盘内容。

截图路径由主进程原生选择，校验静态 PNG 后把字节送至固定的 macOS Vision 脚本。渲染进程基于像素轮廓和识别文字显示候选。HTML 从独立模板和白名单提取字段，不挂载原网页。确认后在事务中创建独立页面和普通元件。

文字助手从单选对象提取原文和用户要求，在空临时目录调用 Codex。返回值只允许文本。目标 ID、修改命令和版本都保留在应用端，建议需要再次校验和用户确认。外部 MCP 工作流仍按其已有权限读取和编辑工程。
