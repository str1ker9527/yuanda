# 原搭 Yuanda

**一款面向产品经理的开源桌面原型工具。** 在画布上搭页面、配交互，也可以让 Codex 通过 MCP 修改同一份工程。评审时，把原型导出成一个能离线操作的 HTML 文件。

[试玩指南](docs/试玩指南.md) · [Mac 与 Windows 开发环境](docs/MAC_DEVELOPMENT.md) · [连接 AI](docs/Agent接入.md) · [能力清单](docs/FEATURE_MATRIX.md) · [路线图](docs/ROADMAP.md) · [MIT](LICENSE)

![原搭 Mac 编辑器打开周末放映室，画布上选中确认座位按钮，左侧是页面和元件库，右侧可调整样式及交互](docs/images/editor.png)

Yuanda is an open-source desktop prototyping tool for macOS and Windows. Build interactions visually, edit the same project with an optional MCP client, and share a single offline HTML file. The current build is a development preview.

## 先试一次选座

只想看交互的话，下载 [周末放映室.html](exports/周末放映室.html) 后用浏览器打开。GitHub 文件页显示源码时，点右上方的下载按钮。体验这个虚构场次无需安装原搭，也不需要 AI 账号。

1. 直接点「确认座位」，看看未选座时的提示。深色座位已售，点它不会选中。
2. 选 C 排 5 号，底部会显示 C5。再点一次可取消，点其他空位可换座。
3. 确认后，入场券会显示刚才的座位。点「返回选座」，换一个座位再试。

![导出的独立网页，影厅中已选 C5，底部显示相同的座号](docs/images/preview.png)

想改这个原型，打开配套的 [周末放映室.yuanda](samples/yuanda/周末放映室.yuanda)。海报里的灯塔、落日和海岸线都是画布元件。选中「确认座位」，在右侧「交互」中查看条件分支，修改按钮文案后点「预览」即可再走一遍流程。

## 在电脑上编辑

准备 **Node.js 22.12.0 或更新版本**及 npm，下载或克隆完整源码，在仓库根目录执行以下命令。首次安装需要联网下载依赖。

```sh
node scripts/setup.mjs
npm start
```

第一次打开可以直接点「试用交互」。关闭预览即可编辑示例副本，首次保存时再选文件名。想从简单的流程开始，点「从两页跳转开始」试做活动预约。稍后可从「帮助 → 开始与示例」返回。Mac 用 `⌘O` 打开、`⌘S` 保存，Windows 用 `Ctrl+O`、`Ctrl+S`。

| 还想试什么 | 打开示例 | 可以动手改的地方 |
| --- | --- | --- |
| 表单和条件反馈 | [原搭体验](samples/yuanda/原搭体验-0.2.yuanda) | 在「交互实验室」检查空输入和正常提交两种结果 |
| 数据列表 | [层级与分页](samples/yuanda/层级与分页体验.yuanda) | 在行内输入备注，切换分页，试试筛选和标记 |
| 复用设计 | [自适应与母版](samples/yuanda/自适应与母版体验.yuanda) | 改一处母版，观察实例和不同宽度下的变化 |
| 页面组织 | [页面目录](samples/yuanda/页面目录体验.yuanda) | 把页面移入另一目录，预览原来的跳转 |

### 把手头的素材变成原型

- **从表单开始。** 在「文件」菜单里选择「从 HTML 导入表单」，试试[阅览室预约](samples/forms/阅览室预约.html)。Mac 也可以选择「从截图识别表单」，用[预约工作坊](samples/forms/预约工作坊.png)核对识别结果。每次确认都会新增一页，文字、输入框和按钮可分开修改。脚本、校验和提交逻辑需要自己补充。
- **先看流程，再看细节。** 点击顶部「低、中、高」切换保真度。同一工程可以用灰阶演示流程，再切回原有颜色。手改与交互保留，预览和离线网页跟随当前档位。

### 让 Codex 帮你修改

只改一句话时，在 Mac 普通页面单选一个纯文字或按钮，从「编辑 → 用助手改写选中文字」打开内置助手。发送前请核对原文。此操作使用本机已登录的 Codex 联网生成建议，可能消耗额度。确认后才改动选区。

手工编辑、保存和预览可以独立完成。需要 AI 时，打开原搭顶部的「Agent 工作台」，按 [MCP 接入指南](docs/Agent接入.md) 配置本地客户端。在放映室工程的副本里选中「确认座位」，然后在 Codex 中试试这条指令。

> 读取原搭的当前页和选区。只把选中的按钮改成“查看入场券”，保留样式、位置、未选座提示和跳转规则。先预检，通过后整批提交，回读结果。不要保存或导出。

回到原搭查看修改，按一次撤销即可恢复。也可以从需求描述或 PRD 开始，参阅 [Codex 原型对话示例](docs/Codex原型对话.md)和[如何审查遗漏的业务规则](docs/业务遗漏确认.md)。外部模型可能收到工程内容和本机路径，请使用适合分享的素材。不要公开连接文件、令牌或运行目录。

## 文件与兼容性

- **继续编辑**请保留 `.yuanda`，自建元件库可以保存为 `.yuandalib`。
- **交给别人体验**可导出单文件 HTML。页面内容和资源随网页一起分享，导出前请检查敏感信息。
- **Axure `.rp` 基础导出**　切到高保真后，可将多页原型中的矩形、文字、按钮、静态 PNG 和无条件单击跳页导出为 `.rp` 文件。[示例工程](samples/rp-agent-demo-20261015-v2/原搭-图片与跳转演示.yuanda)和[导出的 RP 文件](samples/rp-agent-demo-20261015-v2/原搭-图片与跳转演示.rp)已通过[文件结构检查](docs/开发接口约定.md#axure-rp-导出)。本版未在 Axure 客户端实测。当前支持单向导出，继续编辑请保留 `.yuanda` 原工程。

当前源码为 **0.2.0-preview.13** 开发预览版。可在目标平台执行 `npm run build` 生成本机开发包。Mac 使用临时签名，尚未做 Developer ID 分发签名和 Apple 公证。请保留整个可写版本目录。各平台实测范围见 [版本记录](docs/RELEASE_NOTES.md)。

## 参与开发

第一次接手，先读[开发交接指南](docs/CONTINUE_DEVELOPMENT.md)。里面有新电脑的启动步骤、人和 AI 接力修改的验收方法，以及复现已发布版本时需要核对的测试范围。

```sh
npm test
node scripts/test-source-exports.mjs
npm run test:all
```

第一条运行模型和接口测试。第二条核对示例与当前导出器。最后一条会启动多个隔离的 Electron 窗口并重新生成部分演示文件，建议使用干净的源码副本。测试、打包和署名要求见 [贡献指南](docs/CONTRIBUTING.md)。

[架构](docs/ARCHITECTURE.md) · [开发接口](docs/开发接口约定.md) · [文件说明](docs/文件说明.md) · [安全与隐私](docs/SECURITY.md) · [项目说明](docs/PROJECT_OVERVIEW.md)

应用与自有示例采用 [MIT 许可证](LICENSE)，第三方依赖保留各自许可证。原搭是独立项目，与 Axure 无隶属或授权关系。仓库不含 Axure 程序、反编译产物或商业元件库。
