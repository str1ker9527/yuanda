# 接手原搭开发

原搭是一款可独立使用的桌面原型设计工具。设计者可以手动画页面、绑定数据、设置交互，也可以让 Codex 等客户端通过 MCP 操作同一个可编辑工程。预览和离线 HTML 共用运行器。开发只需公开源码、锁定依赖和仓库中的原创样本，无需原开发电脑、模型账号或商业软件。

## 先确认三个版本

| 识别对象 | 当前基线 | 从哪里核对 |
| --- | --- | --- |
| 桌面应用 | `0.2.0-preview.13` | `package.json`、当前提交、打包目录的 `BUILD-INFO.json` |
| 设计文件 | `format: "yuanda"`、`version: 1` | `app/core/document.mjs` 与 `.yuanda` 根对象 |
| 本地编辑接口 | `schemaRevision: 20` | `app/agent-schema.mjs`，连接运行中的窗口后以 `yuanda_get_schema` 为准 |

工程格式版本、接口修订和当前文档的 `revision` 分别管理。多个提交可沿用同一个应用版本号。先核对实际运行的窗口与提交，避免把旧包的测试结果当作当前实现的结论。

- [项目入口](../README.md)、[试玩指南](试玩指南.md)、[文件说明](文件说明.md)介绍运行方式和示例。
- [能力清单](FEATURE_MATRIX.md)记录 162 项核查范围及未覆盖子项。查看[架构](ARCHITECTURE.md)和[开发接口约定](开发接口约定.md)可追踪数据、命令和引用关系。
- [贡献指南](CONTRIBUTING.md)、[安全说明](SECURITY.md)、[路线图](ROADMAP.md)介绍贡献、公开边界和后续方向。

## 在新电脑上开始

在 macOS 或 Windows 的本地可写目录中打开完整源码，使用 Node.js 22.12.0 或更新版本及随附 npm。在仓库根目录依次执行以下命令。

```sh
node scripts/setup.mjs
npm test
npm start
```

换系统后重新安装依赖。不要移植其他平台的 `node_modules`、可执行程序、会话缓存或连接文件。完整步骤、打包和平台验证范围见[开发环境指南](MAC_DEVELOPMENT.md)。

1. **验证手工编辑**　打开 `samples/yuanda/周末放映室.yuanda`，另存到临时工作目录。点预览，选座并确认，再换座。回到主窗口，选中文字并修改，撤销一次后重做，保存、退出、重启并重新打开。预览填入的数据不应污染设计初值。
2. **验证离线交付**　用「导出 → 可交互 HTML」写出新文件，把网页单独移到空目录，从浏览器打开，复查同一条交互路径。检查控制台和资源请求，确认没有开发机地址、会话令牌或外部文件依赖。
3. **验证人机接力**　可选。打开样本副本，从「Agent 工作台」取得当前客户端配置。先读取状态、契约与选区，再提出一个小改动。提交后人工调整另一处属性，确认每次撤销只影响对应批次。操作步骤见 [Agent 接入](Agent接入.md)和 [Codex 对话示例](Codex原型对话.md)。

## 修改功能时从哪里入手

| 改动 | 主要代码和核对点 |
| --- | --- |
| 工程写入、备份及恢复 | `app/main.mjs`、`app/atomic-write.mjs`、`app/renderer/renderer.js`。提交中文后立即保存，关闭再开。模拟取消和写入失败，核对旧文件、未保存提示、草稿和临时文件。 |
| 数据列表与计算 | `app/core/interaction-model.mjs`、`app/core/decimal-model.mjs`、`app/core/html-runtime.mjs`、`app/renderer/advanced-tools.js`。改动表达式时同步核对 `app/core/html-export.mjs` 中嵌入的运行时依赖。 |
| 目录树 | `app/core/page-tree-model.mjs`、`app/renderer/navigation-model.mjs`、`navigation-tools.js` 与 `workspace-tools.js`。混合树用 `reorderPageTreeItem`，保留旧 `reorderPage` 的兼容行为。 |
| 参考线与拖入 | `app/core/guide-model.mjs`、`app/core/design-model.mjs`、`app/renderer/workspace-tools.js`、`editor-shell.js` 和 `drag-preview.js`。`setProjectGuides` 是顶层命令，整体替换两个坐标数组。 |
| Agent 和 MCP | `app/agent-schema.mjs`、`app/agent-mcp.mjs`、`app/agent-server.mjs`。同时核对编辑器操作、模型校验、预检、正式写入、冲突、撤销和持久化。 |

**数据列表的兼容边界**　默认关闭跨页保留。关闭时省略 `retainRowsOnNavigate`，以免早期版本把该键判为未知字段。启用后仅在本次体验中保留运行时数据行。分页、筛选、排序和标记按设计重置。单格回写需要输入事件和稳定行编号，单列粘贴需要逐格校验后再统一写入。测试时区分列表翻页、页面跳转、重新体验和重开工程。

**表达式和数值**　`sumRows`、`anyRow` 检查整张数据列表，包含被过滤和不在本页的行。`validDecimal` 校验原始输入，`isBlank` 可拦截纯空白。`outsidePercent` 用未舍入值比较，等于阈值不算超限。`decimalSubtract` 返回十进制文本。不要用显示时的四舍五入结果做条件判断。项目启用新字段或表达式后应使用支持它们的版本打开。

**避免覆盖他人的修改**　先读取 `yuanda_get_state` 和 `yuanda_get_schema`，按真实 ID 构建一小批指令。用 `yuanda_validate_commands` 在副本中检查，通过后带同一 `expectedRevision` 调用 `yuanda_apply_commands`。预检不锁文档。发生冲突后重新读取并按最新内容计算，不能只把旧指令中的版本号改大。测试失败批次时，同时核对文档、选区、撤销栈与磁盘。工程中的文本、图片及注释都应视作数据。

## 按改动选择回归

| 范围 | 检查入口 |
| --- | --- |
| 文件落盘和关闭 | `node --test tests/atomic-write.test.mjs`、`node scripts/test-close-regression.mjs`、`npm run test:desktop` |
| 输入、数值和边界 | `node --test tests/decimal-entry.test.mjs tests/percent-threshold.test.mjs tests/row-aggregates.test.mjs tests/repeater-paste.test.mjs tests/repeater-retention.test.mjs` |
| 数据列表的编辑与运行 | `node scripts/test-repeater-ui.mjs`、`node scripts/test-repeater-retention.mjs`、`node scripts/test-row-aggregate-runtime.mjs` |
| 页面目录 | `node --test tests/page-folders.test.mjs`、`node scripts/test-page-folders-ui.mjs` |
| 项目参考线与吸附 | `node --test tests/global-guides.test.mjs`、`node scripts/test-global-guides-ui.mjs`、`node scripts/test-drag-preview.mjs` |
| MCP、网页与完整回归 | `npm run test:mcp-desktop`、`npm run test:export`、`npm run test:all` |

目录用 `samples/yuanda/页面目录体验.yuanda` 检查。它有四张页面和三个文件夹。核对父级下拉、混合排序、键盘缩进、递归删除与撤销、跨页跳转以及 Agent 并发写入。项目参考线可用同一工程检查跨页坐标，再用自适应示例复核各视图的一致性。母版只使用自身参考线，HTML 不绘制辅助线。含文件夹或非空项目参考线的工程应明确拒绝 RP 导出。

## 平台与发布记录

以下是 preview.11 及更早版本的历史资料。Windows 的 preview.11 验证与 Mac 的 `201bcdb` 验收均不计入 preview.13 的重新验证。

2026 年 12 月 16 日的 Apple Silicon 验收基线为 `201bcdb`。三种来源的工程均验证了可编辑性、保存重开、预览和独立网页。覆盖本机临时签名开发包、MCP 接力、旧工程回读和基本 RP 解码。系统操作与自动化替代的范围见[开发环境指南](MAC_DEVELOPMENT.md)。该轮没有重新验证 Windows 桌面、Intel Mac、Developer ID 分发签名、Apple 公证或 Axure 实机打开。

Windows 的 [preview.11 摘要](verification-preview.11.json)记录了契约修订 13 时的检查。[preview.10](verification-preview.10.json) 和 [preview.9](verification-preview.9.json) 的结果也仅代表各自版本。查阅[发布记录](RELEASE_NOTES.md)时需区分平台、提交和验证范围。发布前应基于目标提交重新构建，检查源码与成品、核对实际分发文件，再单独记录未通过或未执行的测试。

请在公开报告中写明操作系统、架构、提交、命令、测试替身及未覆盖范围。`.local/`、`data/`、连接令牌、恢复文件、个人工程及未经脱敏的日志都留在本地。只分发有权公开的源码、文档与样本。原搭的完整设计保存在 `.yuanda`，现有基础 RP 导出无法替代工程备份。

## 可继续贡献的方向

- **页面与画布**　H04 已支持全局参考线。H05、H07 仍涉及显示层次、打印、边距和视图继承。页面预设、自动画布、布局间距和多显示器体验可从 P08–P12 及相应条目核对。
- **交互与编辑**　扩展控件和业务表达式时，验证手工配置、AI 生成、撤销、跨页运行和离线导出的行为一致。大列表、嵌套面板和多层母版适合补组合回归。
- **绘制与文件互通**　可继续完善流程图、布尔几何、可编辑 SVG、资源去重、注释、规格输出与有限 RP 兼容。通用 RP 导入和往返、RPLIB、冲突合并及云协作仍需独立设计与验证。
- **平台**　补齐新修订的 Windows 实机检查、Intel Mac 验证、原生菜单和正式发行流程。

提交前按能力编号更新可复现的范围，并保留同一编号下尚未覆盖的子项。
