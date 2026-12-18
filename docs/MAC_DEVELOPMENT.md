# 在 Mac 和 Windows 上运行原搭

从源码启动可以修改编辑器、运行测试或制作本机开发包。已有完整开发包时，直接双击应用即可，不需要安装 Node.js。只想试用交互，可以在浏览器中打开 `exports/周末放映室.html`，按[试玩指南](试玩指南.md)选座、确认，再换座。

## 1. 准备开发目录

把完整仓库放到本机可写目录中。Mac 打开「终端」，Windows 打开 PowerShell 或命令提示符，进入能看到 `package.json`、`package-lock.json`、`app/` 和 `scripts/` 的仓库根目录。Mac 上可以键入 `cd` 和一个空格，把访达中的项目文件夹拖入终端，再按回车。

使用 **Node.js 22.12.0 或更新版本**及配套 npm。先检查运行环境。

```sh
node --version
npm --version
node -p "process.platform + ' / ' + process.arch"
```

| 主机 | 常见输出 | 本机开发包入口 |
| --- | --- | --- |
| Apple 芯片 Mac | `darwin / arm64` | `原搭.app` |
| Intel Mac | `darwin / x64` | `原搭.app`，未在 Intel Mac 实测 |
| Windows x64 | `win32 / x64` | `原搭.exe` |

换电脑时复制源码和个人工程，在新机重新安装依赖。Electron 运行时随平台和架构变化，请勿跨平台复制 `node_modules`。不需要安装 Axure 或配置模型账号。

## 2. 安装和启动

```sh
node scripts/setup.mjs
npm start
```

首次安装需要联网下载依赖和 Electron。安装脚本按锁文件执行 `npm ci`，会重建当前仓库的 `node_modules`。npm、Electron 缓存和临时目录分别在 `.local/npm-cache/`、`.local/electron-cache/` 和 `.local/tmp/`。脚本不安装全局工具，也不会替你改写 AI 客户端配置。

看到「安装完成」后，`npm start` 启动原搭桌面窗口。也可以直接执行 `node scripts/start-desktop.mjs`。如果 PowerShell 拦截了 npm 的脚本入口，可使用 `npm.cmd start`。关闭原搭后，终端会返回命令提示符。

**首次检查**　在「文件 → 打开原搭工程」选择 `samples/yuanda/周末放映室.yuanda`，先「另存为」到自己的目录。修改一段文字，按 Mac 的 `⌘S` 或 Windows 的 `Ctrl+S`，关闭并重开，检查文字仍在。点「预览」体验交互，再用「导出 → 可交互 HTML」生成独立网页。预览内的选座不会更改工程的设计初值。

## 3. 选择检查范围

先退出开发窗口。以下命令按需执行，桌面和导出回归需要可运行 Electron 的桌面环境。

| 目的 | 在仓库根目录运行 |
| --- | --- |
| 模型、文档和本地接口 | `npm test` |
| 只检查路径、缓存、npm 入口和跨平台资源布局 | `node --test tests/platform-paths.test.mjs` |
| 实际桌面、保存和文件操作 | `npm run test:desktop` |
| 主进程与标准 MCP 联调 | `npm run test:mcp-desktop` |
| HTML 导出与运行 | `npm run test:export` |
| 数据列表跨页保留、合计与编辑 | `node scripts/test-repeater-retention.mjs` 和 `node scripts/test-row-aggregate-runtime.mjs` |
| 按序运行全部检查 | `npm run test:all` |

全量检查包含重新生成部分演示文件的步骤。请先将个人工程另存到示例目录以外，完成后检查 `git status`。检查按组运行，遇到首个失败停止。完整运行报告在 `.local/release-audit/full-verification-<版本>.json`，最新别名为 `full-verification.json`。定位失败后可以单独重跑对应脚本。以下命令从数据列表跨页检查继续运行。

```sh
node scripts/test-all.mjs --from=repeater-retention
```

续跑报告的范围为 `partial-from-…`，只包含起始组及后续组。路径测试不能证明原生窗口、系统输入法或触控板可用，分组通过也不能推断整套回归已通过。

## 4. 生成可双击的开发包

在目标系统上执行 `npm run build` 或 `node scripts/build-desktop.mjs`。当前打包入口支持 macOS 和 Windows。构建先写临时目录，再生成 `dist/原搭-0.2.0-preview.13/`。如目标目录已存在，脚本会停止。先关闭旧应用，备份工程，给旧版目录改名，再重新构建。

| 目录或文件 | 用途 |
| --- | --- |
| `原搭.app` 或 `原搭.exe` 及运行时文件 | 从访达或文件资源管理器启动 |
| `projects/` | 可编辑演示和新工程的默认目录 |
| `exports/` | 自带演示及导出文件的默认目录 |
| `data/` | 按需生成，含恢复、预览、库、会话和本地连接信息 |
| `Agent-MCP配置.json`、`Agent-Codex配置.toml` | 依赖当前便携目录的客户端配置示例 |
| `先读我.txt`、`BUILD-INFO.json` | 使用说明、版本、架构和构建信息 |

**保留整个版本目录并确保可写。** Mac 数据写在 `原搭.app` 旁边，单独把应用拖入 `/Applications` 会改变数据位置。Windows 也需要保留 `.exe` 旁的运行时文件。工程、库和恢复记录的具体位置见[文件说明](文件说明.md)。

从源码仓库对刚构建的开发包运行以下检查。

```sh
node scripts/test-desktop.mjs --portable
node scripts/test-agent-mcp-desktop.mjs --portable
node scripts/verify-release.mjs
```

`verify-release.mjs` 对照当前源码和成品中的应用文件、随包脚本、说明及依赖。Mac 另检查本机签名完整性，Windows 比较运行程序字节。报告写到 `.local/release-audit/<版本>.json`。修改已打包的源码或文档后需要重新构建才能验证新内容。

Mac 构建通过系统 `plutil` 和 `codesign` 处理应用及 Helper，使用本机临时签名。**未做 Developer ID 分发签名和 Apple 公证。** 请勿通过关闭系统保护来运行来源不明的应用。

## 5. 可选的 MCP 接入

在当前原搭窗口的「Agent 工作台」按客户端选择「复制 Codex 配置 (TOML)」或「复制 MCP 配置 (JSON)」。配置留在本机。客户端重载配置后，用「复制首次只读提问」核对工程和选区。移动开发包或更换电脑后，重新取得配置。旧的绝对路径、`connection.json` 和令牌都不应复用或公开。

先调用 `yuanda_get_state` 和 `yuanda_get_schema` 确认项目及能力，再对样本副本做一次预检、提交、撤销。对话在客户端中进行。具体流程见 [Agent 接入](Agent接入.md)和[对话示例](Codex原型对话.md)。

## 6. 已验证范围和平台差异

当前开发版本为 `0.2.0-preview.13`。以下两份历史记录仅对应 preview.11 的不同提交，均不计入 preview.13 的重新验证。新版本的范围见[发布记录](RELEASE_NOTES.md)。

2026 年 12 月 16 日的 Mac 验收对应提交 `201bcdb`、契约修订 19。测试环境为 macOS 27.2、Apple Silicon、Node 24.24.0、Electron 44.7.2。

- Mac 已实际启动并验证本地签名开发包。验证涉及中文组合输入后立即保存、退出重开、系统剪贴板、撤销重做、另存取消、失败保护、MCP 接力和独立 HTML。原生拼音选词、访达拖入和实体触控板另有早期同功能版本的实机记录。三份工程的离线全流程使用 Chromium 核对，Safari 只抽测了部分操作。
- 该次 Mac 验收通过 460 项单元测试、成品桌面 19 项和成品 MCP 20 项。全量 `test:all` 当时在离屏样式测试中断，修复后重跑了相关专项。这个记录不代表整套入口连续通过。
- Windows preview.11 的范围见[历史验证摘要](verification-preview.11.json)。当时的 Mac 验收复查了旧工程、模型与接口，没有在 Windows 桌面重新执行。Intel Mac、跨机器分发和任意 RP 往返均未覆盖。preview.13 的菜单和工具提示已采用 ⌘ 键名，常用的 Mac 键位见[试玩指南](试玩指南.md#常用快捷键)。

## 开发入口

`app/platform-paths.mjs` 负责运行程序、应用资源和便携数据路径。`scripts/platform-runtime.mjs` 负责 npm 定位、本地缓存和测试运行时复制。`app/main.mjs` 负责窗口、当前工程和本机连接。`app/atomic-write.mjs` 负责安全替换文件。排查编辑、模板和导出问题时，继续阅读[开发交接](CONTINUE_DEVELOPMENT.md)。
