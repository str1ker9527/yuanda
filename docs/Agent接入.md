# 用 MCP 连接原搭

原搭可以独立画原型。需要 AI 协作时，在 Codex 等外部客户端对话，原搭负责显示、编辑、保存和预览。两边共同修改当前窗口的一份工程，共用撤销记录。当前源码的应用版本为 `0.2.0-preview.13`，编辑契约为 `schemaRevision: 20`。历史开发包的契约可能不同，请以实际窗口返回的结果为准。

若只想改一句话，Mac 可直接从「编辑 → 用助手改写选中文字」发起单次改写，无需在工程里配置 MCP。此功能使用已安装并登录的 Codex，联网请求包含选区原文和改写要求。若要从需求生成多页原型、检查或调整交互，请按下文连接。也可先练习[业务遗漏确认](业务遗漏确认.md)。

## 第一次连接

1. **在原搭打开工程副本。** Mac 打开 `原搭.app`，Windows 打开 `原搭.exe`。从源码开发时，在仓库根目录完成 `node scripts/setup.mjs` 后运行 `npm start`。启动后先确认打开的是演示副本。在画布选中一个普通文字或按钮，保持窗口运行。
2. **配置本地客户端。** 打开顶部工具栏的「Agent 工作台」。用 Codex 时点「复制 Codex 配置 (TOML)」，将服务段合并到受信任项目的 `.codex/config.toml`。使用支持 `mcpServers` 的客户端时点「复制 MCP 配置 (JSON)」。配置只放在本机，避免粘贴到对话框。
3. **先只读核对。** 让客户端重新加载配置，点「复制首次只读提问」，把问题发到客户端对话，也可直接使用下方第一段话。工作台的「本机入口已就绪」和请求次数只反映本机服务状态。请用返回的工程、页面和选区确认连接正确。
4. **用一次小改动验证写入。** 看到的页面和选区正确后，再发第二段。在原搭核对画布，按 Mac `⌘Z` 或 Windows `Ctrl+Z` 撤销。预检通过后仍需实际提交，才能在画布看到改变。

> 请只用原搭 MCP 只读核对当前工程。告诉我工程名、当前页、选区中的元件和版本号，不要修改、保存或导出。如果无法读取，请说明在哪一步失败。

> 只将我选中的这一个普通文字或按钮改为“申请体验”。保留位置、样式和交互。先预检，通过后提交，重新读取并告诉我实际变化。不保存、不导出。

`yuanda_get_state` 会把完整项目、内嵌资源和部分本机路径返回给客户端。MCP 桥通过本机回环地址工作，外部模型仍可能接收这些信息。首次试用请使用不含敏感内容的演示工程。`connection.json` 含临时令牌，交给本机桥接程序读取，勿粘贴其内容、提交到仓库或写入配置。

## MCP 配置与启动

**开发包。** 打包脚本会在版本目录生成 `Agent-Codex配置.toml` 和 `Agent-MCP配置.json`。前者适用于使用 TOML 的 Codex 配置，后者适用于读取 `mcpServers` 的客户端。保留整个版本目录，并确保可写。移动应用、换电脑或复制便携版后，请按当前工作台提供的绝对路径更新配置，原文件仍可能指向原打包位置。

**Codex 项目配置。** 在受信任项目的 `.codex/config.toml` 中合并以下服务段。已有同名服务时更新该段，保留其他配置。不要提交含本机路径的配置。下面是 Mac 开发包的写法，`/path/to/release` 代表实际包含 `原搭.app` 的目录，需替换三处。

```toml
[mcp_servers.yuanda]
command = '/path/to/release/原搭.app/Contents/MacOS/Electron'
args = ['/path/to/release/原搭.app/Contents/Resources/app/scripts/yuanda-mcp.mjs', '--connection', '/path/to/release/data/connection.json']
enabled = true

[mcp_servers.yuanda.env]
ELECTRON_RUN_AS_NODE = '1'
```

**Windows 开发包。** 可以使用生成的 TOML。若手写配置，请在下面三处将 `<版本目录>` 替换为实际目录的绝对路径，保留单引号与环境变量。客户端启动的 stdio 桥不会替你打开编辑器或切换工程。

```toml
[mcp_servers.yuanda]
command = '<版本目录>\原搭.exe'
args = ['<版本目录>\resources\app\scripts\yuanda-mcp.mjs', '--connection', '<版本目录>\data\connection.json']
enabled = true

[mcp_servers.yuanda.env]
ELECTRON_RUN_AS_NODE = '1'
```

**源码开发。** 可直接沿用工作台返回的 Electron 命令及环境变量。若使用独立 Node.js，改用以下配置并去掉该服务的 `ELECTRON_RUN_AS_NODE`。把 `command` 替换为真实 Node 可执行文件的绝对路径，避免图形客户端找不到终端里的 Node。可在仓库根目录运行 `node -p "process.execPath"` 查询。

```toml
[mcp_servers.yuanda]
command = '/path/to/node'
args = ['/path/to/yuanda/scripts/yuanda-mcp.mjs', '--connection', '/path/to/yuanda/.local/yuanda-agent/connection.json']
enabled = true
```

### 路径速查

表中的路径相对各自根目录，填入客户端前转换成绝对路径。源码根目录包含 `package.json`，开发包根目录默认是 `dist/原搭-0.2.0-preview.13`。下表是普通运行路径，自动化测试使用独立目录。

| 启动方式 | MCP 可执行文件 | stdio 脚本 | 连接文件 |
| --- | --- | --- | --- |
| 源码，独立 Node | 系统 Node 可执行文件 | `scripts/yuanda-mcp.mjs` | `.local/yuanda-agent/connection.json` |
| Mac 开发包 | `原搭.app/Contents/MacOS/Electron` | `原搭.app/Contents/Resources/app/scripts/yuanda-mcp.mjs` | `data/connection.json` |
| Windows 开发包 | `原搭.exe` | `resources/app/scripts/yuanda-mcp.mjs` | `data/connection.json` |

两种开发包都用 `ELECTRON_RUN_AS_NODE=1` 启动桥，无需另装 Node。Mac 的 `data`、`projects` 和 `exports` 与 `原搭.app` 同级。源码运行时新工程默认写入 `samples/yuanda`，导出写入 `exports`。正常退出会删除连接文件，下次启动可能更换端口和令牌。桥每次调用重新读取文件。源码与开发包同时运行时，先核对连接文件指向的窗口。

## 12 个 MCP 工具

| MCP 工具 | 用途与输入 |
| --- | --- |
| `yuanda_get_state` | `{}`，读取完整项目、版本、选区、保存状态和能力 |
| `yuanda_get_schema` | `{}`，读取运行窗口的实际编辑契约 |
| `yuanda_get_selection` | `{}`，返回选区、项目 ID 与修订号 |
| `yuanda_list_libraries` | `{}`，列出已登记库 |
| `yuanda_get_library` | `{libraryId}`，读取一个已登记库 |
| `yuanda_validate_commands` | `{expectedRevision,commands,label?}`，只检查，不修改 |
| `yuanda_apply_commands` | `{expectedRevision,commands,label?}`，原子应用一批修改 |
| `yuanda_undo` / `yuanda_redo` | `{expectedRevision}`，撤销或重做 |
| `yuanda_select` | `{expectedRevision,pageId,nodeIds}`，同步桌面选区 |
| `yuanda_save` | `{expectedRevision,name?}`，保存工程。传名称会另存并切换当前路径 |
| `yuanda_export` | `{expectedRevision,format:"html"或"rp",name?}`，导出到 exports 新文件 |

### 保存、导出与失败恢复

- `yuanda_save` 不传 `name` 时，已打开的工程写回原路径，尚无路径的工程在默认项目目录新建。传 `name` 时即使已有路径也会另存到默认项目目录，并改用新文件作为当前工程。请核对返回的 `path`。
- `yuanda_export` 在 `exports` 生成新文件，不改变当前工程路径或未保存标记。工程修改后要保留可编辑设计，请另外保存 `.yuanda`。HTML 用于演示，RP 只支持有限内容。
- 新文件仅接受文件名，不能指定路径。建议用 1–100 个字符且不含扩展名的名称。重名时依次追加 `-2`、`-3` 等。撤销编辑不会删除新文件或恢复磁盘上的旧文件。
- `yuanda_undo`、`yuanda_redo` 操作共享历史的上一步。人工与 AI 交替操作时，先核对最后一次变动。一次有效批次对应一次撤销。

| 现象或错误 | 处理办法 |
| --- | --- |
| 没有原搭工具 | 检查服务是否启用、路径及环境变量是否与当前开发包对应。重新加载客户端配置或新建会话后查工具列表。 |
| `APP_NOT_RUNNING`、`INVALID_CONNECTION`、`UNAUTHORIZED` | 确认应用已打开，重新核对当前窗口提供的连接文件路径。不要复制旧文件或手填令牌。 |
| `CONNECTION_FAILED`、超时或无法解析回执 | 写入可能已完成。先重读项目、版本和文件结果，再决定是否重试，避免重复添加或重复导出。 |
| `CAPABILITY_UNAVAILABLE` | 运行窗口未声明所需能力。检查应用与桥接脚本的版本，按实际契约调整。 |
| 预检通过但画布未变化 | 核实客户端是否有写权限、是否等待确认、是否实际调用 `yuanda_apply_commands`。无实质变化的命令也不会新增历史。 |
| `REVISION_CONFLICT` | 重读工程、选区和最新版本，确认人工修改，重算命令再预检。禁止只改版本数字重发旧批次。 |
| `BUSY` 或画布上有未解决的输入冲突 | 先结束文件对话框或在画布处理草稿，再重读状态。保存、导出、切换选区都可能先触发未提交输入的处理。 |
| `COMMAND_ERROR`、`VALIDATION_ERROR` | 检查返回的对象 ID、列、绑定字段和数据类型。改正后整批重新预检。 |
| RP 导出被拒 | 阅读不支持项，保留完整工程，改用 HTML 演示。除非用户明确要求，不应删除原型内容来绕过限制。 |

## 连接后的操作示例

对话中的澄清、草稿和人机接力方法见源码仓库的[让 Codex 用原搭画原型](Codex原型对话.md)。以下操作只使用原搭提供的工具，客户端负责理解自然语言。

### 直接整理页面目录

**窗口：原搭主窗口。**打开 `samples/yuanda/页面目录体验.yuanda`；便携版也可从自身 `projects/页面目录体验.yuanda` 打开。保持窗口运行。

**窗口：已连接原搭 MCP 的 Agent 聊天窗口。**可以直接说明：

> 读取原搭当前项目与 schema，在“产品设计”目录中创建一个“交付准备”子目录，把“订单详情”页面移进去。保留页面内容、页面 ID 和跳转。先预检，再用读到的 expectedRevision 提交，完成后列出改动。

**窗口：原搭主窗口。**页面树应显示新目录和页面归属，当前画布不会因为目录被创建而变成空白；可按 ⌘Z 或 Ctrl+Z 撤销整批操作。保存工程会保留目录，HTML 仍只显示真实页面。

schemaRevision 12 中，`pageFolders` 保存目录，`pageTreeOrder` 保存混合顺序；命令为 `addPageFolder`、`updatePageFolder`、`reparentPageFolder`、`reorderPageTreeItem`、`removePageFolder`。真实页面改父级仍用 `reparentPage`。混排索引按移除源项后的全量数组计算，不是当前层级的序号。完整语义见源码仓库的[接口约定](开发接口约定.md)。

目录不能传给 `yuanda_select` 当作画布，也不能作为交互跳页目标。删除目录会递归删除全部后代；Agent 应先报告影响范围，不能把“删除文件夹”理解成只清除外层。当前含目录的 RP 导出会明确拒绝，包括空目录；不要擅自删掉目录换取导出成功。

### 直接调整整个项目的参考线

**窗口：原搭主窗口。**打开工程并保持运行。项目线在普通页面上显示为虚线；母版使用自己的参考线。

**窗口：已连接原搭 MCP 的 Agent 聊天窗口。**可以直接说明：

> 读取当前项目和 schema，在整个项目添加一条 X=200 的垂直参考线，保留其他项目线和所有本页线。先预检，再携带读到的 expectedRevision 提交。不要修改元件位置，也不要为了 RP 导出删除参考线。

schemaRevision 13 增加 `globalGuides:{horizontal:number[],vertical:number[]}` 和顶层命令 `setProjectGuides {guides}`。该命令**整体替换两个方向的数组**：先读现有值、合并并去重，再提交完整的 `horizontal` 和 `vertical`，不能把“新增一条”误写成清空其他线。每个方向最多 500 个不重复的有限数值，范围为 -100000 至 100000 像素。

项目参考线作用于所有真实页面及其自适应视图；不包在 `viewCommands` 或 `componentCommands` 中。本页线仍由 `setPageGuides {pageId,guides}` 修改，母版局部线通过 `componentCommands` 包装本地命令。两个范围中相同坐标的线彼此独立。普通版本冲突、预检、撤销、重做和保存规则都适用。

HTML 不绘制编辑参考线；非空 `globalGuides` 当前会明确拒绝 RP 导出。连接返回 schemaRevision 12 或更旧的窗口时，不要发送新增命令，也不要假称已支持。

## 可选的本地 CLI

源码脚本 `scripts/yuanda-agent.mjs` 是单次请求工具，`scripts/yuanda-mcp.mjs` 是由客户端启动的 stdio 服务。两者默认使用仓库的 `.local/yuanda-agent/connection.json`，可用 `--connection` 明确指定路径。CLI 的 `state` 会输出完整工程及路径。只想检查配置时，先在源码目录运行 `node scripts/yuanda-agent.mjs schema`。请勿把含敏感内容的输出粘贴到公开问题中。

### 用 PowerShell 读一次，再改一次

先打开新版原搭，在 PowerShell 中进入仓库根目录。下面示例连接这个仓库内的新版便携版；源码启动时，将连接文件改为 `.local/yuanda-agent/connection.json`。

**窗口：Windows PowerShell。第一段只读取。**

```powershell
$yuandaCli = Join-Path (Get-Location) 'scripts/yuanda-agent.mjs'
$yuandaConnection = Join-Path (Get-Location) 'dist/原搭-0.2.0-preview.13/data/connection.json'
node $yuandaCli state --connection $yuandaConnection
node $yuandaCli schema --connection $yuandaConnection
```

应输出当前项目、版本号和接口说明。下面重新读取版本，向 `pages` 数组中的第一张页面添加一段文字。页面 ID 自动从项目获得，页面树的首屏顺序可能与数组不同。

```powershell
$yuandaCurrentText = node $yuandaCli state --connection $yuandaConnection
if ($LASTEXITCODE -ne 0) { throw '读取项目失败，请确认原搭已打开及连接路径正确' }
$yuandaCurrent = $yuandaCurrentText | ConvertFrom-Json
$yuandaBatch = @{
  expectedRevision = $yuandaCurrent.revision
  label = 'Agent 添加欢迎语'
  commands = @(@{
    type = 'addNode'
    pageId = $yuandaCurrent.project.pages[0].id
    node = @{
      id = 'agent-' + [guid]::NewGuid().ToString('N')
      type = 'text'
      name = 'Agent 欢迎语'
      text = '这是 Agent 直接写入的元件'
      x = 80; y = 100; width = 520; height = 56
      style = @{ fontSize = 28; color = '#191919' }
    }
  })
}
$yuandaLocal = Join-Path (Get-Location) '.local'
New-Item -ItemType Directory -Force -Path $yuandaLocal | Out-Null
$yuandaBatchPath = Join-Path $yuandaLocal 'agent-demo-commands.json'
$yuandaJson = $yuandaBatch | ConvertTo-Json -Depth 20
[System.IO.File]::WriteAllText($yuandaBatchPath, $yuandaJson, [System.Text.UTF8Encoding]::new($false))
node $yuandaCli apply $yuandaBatchPath --connection $yuandaConnection
```

**窗口：原搭主窗口。**切到刚才添加文字的页面，应看到新文字。撤销或重做也可在刚才的 PowerShell 中执行：

```powershell
node $yuandaCli undo --current --connection $yuandaConnection
node $yuandaCli redo --current --connection $yuandaConnection
```

`--current` 用于在撤销或重做前获取当前版本。若中间出现别人的修改，请先确认当前历史记录对应的内容。正常编辑采用“读取 → 计算修改 → 使用读到的版本提交”，不要用 `apply --current` 掩盖基于旧内容计算的修改。CLI 支持 `state`、`schema`、`libraries`、`library <库ID>`、`apply <jsonfile>`、`undo`、`redo`；也可通过环境变量 `YUANDA_CONNECTION` 指定连接文件。

## HTTP 接口和事务

服务仅监听 `127.0.0.1` 的随机端口。请求携带 `Authorization: Bearer <token>`，Host 必须对应实际监听地址与端口；带网页 `Origin` 的请求被拒绝。不提供任意代码执行、系统命令或自由文件读写接口。

| 请求 | 内容 |
| --- | --- |
| `GET /v1/state` | 完整项目、revision、选区和应用状态 |
| `GET /v1/schema` | 当前支持的元件、字段、命令、事件、动作和表达式 |
| `GET /v1/libraries` | 已登记本地库、文件夹和条目摘要，无磁盘路径 |
| `GET /v1/libraries/:id` | 单个已登记库的 `{library,revision}`，供获取条目完整数据 |
| `POST /v1/commands` | `{commands,expectedRevision,label?}` |
| `POST /v1/undo` | `{expectedRevision}` |
| `POST /v1/redo` | `{expectedRevision}` |
| `POST /v1/validate` | `{commands,expectedRevision,label?}`，副本预检，不写文档 |
| `POST /v1/selection` | `{expectedRevision,pageId,nodeIds}`，同步桌面选区 |
| `POST /v1/save` | `{expectedRevision,name?}`，保存当前工程 |
| `POST /v1/export` | `{expectedRevision,format:"html"或"rp",name?}`，导出新文件 |

POST 使用 `Content-Type: application/json`，请求体最多 36 MiB，`expectedRevision` 为必填整数。一批命令全部成功或全部回滚；真正改变文档才增加 revision。旧版本提交返回 HTTP 409 / `REVISION_CONFLICT`。收到冲突应重读项目、重新计算，再提交；不能只把旧请求的版本数字改新。

**预检支持 MCP、HTTP 与桌面。**`yuanda_validate_commands`、`POST /v1/validate`、「Agent 工作台 → 检查指令」和桌面桥 `window.yuanda.validateCommands({commands,expectedRevision})` 都在文档副本上执行整批校验，不修改项目和历史。预检不锁住项目；正式提交仍校验版本。旧 CLI 没有预检、保存和导出子命令，这几项请使用 MCP 或 HTTP。

## Agent 需要遵守的编辑规则

- 明确编辑范围。只调整手机布局时，先读视图 ID 再用 `viewCommands` 指定 `viewId` 和 `scope:"current"`。`scope:"all"` 应用于全部视图。文字和交互由各布局共享。
- 需要保留图片内容时可用 `setImageOptions`、`cropImage` 或 `fitImage`。图片数据在各视图之间共享，元件尺寸可按视图调整。复合样式对象整体替换，例如 `padding` 要提交完整四边。
- 先读 `state` 和 `schema`。schemaRevision 是编辑接口契约版本，项目文件版本仍为 1，二者不同。
- `addNode` 可只给必要字段；`updateNode.patch.style` 局部合并，`interactions` 整体替换。普通文字编辑会清除旧富文本，除非提供同步的新富文本结构。
- 复杂复制使用 `duplicateNodes`；需要保留复制时内容则用 `pasteFragment`。它们会映射内部节点、组、状态、数据行和交互引用，不要手工复制 ID。
- `pasteFragment` 接收同项目快照 `{projectId,sourceId,nodes,groups,views,nodeIds,viewState?,appearance?}`。快照保存整个源画布、选中 ID、视图定义与外观；原件修改或删除不改变快照。优先使用编辑器捕获的完整快照；结构见开发接口约定。当前不合并不同项目的剪贴板资源。
- 移动动态面板或中继器用 `moveContainer`，移动完整组用 `moveGroup`。单独改节点 `x/y` 不会自动移动所有后代。
- 动态面板状态用 `duplicatePanelState` 复制、`reorderPanelState` 排序；布局用 `setPanelOptions`。预览的拖动/滚动事件提供 `event.deltaX/deltaY/scrollX/scrollY`；手动设计宽高会关闭内容自适应。
- 复用已登记库：CLI `libraries` 列摘要、`library <库ID>` 取完整库；再把 `library.items` 中的条目放进 `insertLibraryItem {pageId,item,x?,y?,conflictPolicy:"copy"}`。原有资源不覆盖，新导入的同名变量/样式/母版加序号；项目写入仍带整数 `expectedRevision`。库内容摘要 revision 是字符串，与项目版本号不同。
- 改变归属或同级顺序用 `reparentItems`，新建嵌套组用 `groupItems`，整体缩放普通组用 `resizeGroup`。父组和父容器的锁定也会阻止内部编辑；关联实例不能被拆散或静默解除关联。
- 列表初始分页用 `setRepeaterPagination`，初始标记用 `setRepeaterMarks`。CSV/Tab 批量导入用 `importRepeaterData`，明确每个已有目标列的来源和追加/替换模式。错误数字会拒绝整批写入；替换会清空标记并回到第 1 页，仍可一次撤销。
- 母版画布用 `componentCommands {componentId,commands}`。子命令的 `pageId` 省略或等于该母版 ID；可包一层 `viewCommands` 固定编辑视图与范围，不能再次嵌套 componentCommands 或 viewCommands；禁止跨画布操作和项目级结构修改。
- 母版实例文字/图片用 `setComponentOverride`，`sourceId` 来自实例组的 `sourceIds`，与 `nodeIds` 一一对应。清除用 `clearComponentOverride`。整实例移动用 `moveNodes`，放置用 `setNodesPlaced`，选固定/自动视图用 `setComponentInstanceView`；需要当前视图范围时用 `viewCommands`。其他实例内部内容修改应改母版主定义或先解除关联。
- 条件和动态值使用可序列化表达式树，不能发送 JavaScript、脚本 URL 或代码字符串要求执行。变量、节点、状态和数据列引用必须有效。
- 输入框的 `inputType` 支持 text/password/number/email/date/tel/url/search。`readOnly` 与 `maxLength` 适用于 input/textarea；number/date 的 maxLength 必须为 null。只读阻止访客键盘输入，但交互仍能设置值。
- 图片使用内嵌 PNG/JPEG/WebP/GIF，单张最多 4 MiB。创建或更新仍须经过完整模型校验，不能直接写未知字段。

### 选择绑定和动作

`schema.bindingFields` 列出可写的绑定键，仅有 `text`、`value`、`checked`、`visible` 和 `paste`。修改 `patch.bindings` 时保留其他键。禁用、选中或错误状态用 `setDisabled`、`setSelected`、`setError` 动作。读取属性的范围见 `schema.expressions.nodeProperties`。

在列表行中编辑字段，请用 `input` 事件和 `updateRows` 按行 ID 回写。可用 `sumRows` 求整列合计，用 `anyRow` 检查全表。两者都覆盖被筛选或分页隐藏的行。需要从其他页面返回后继续编辑时，勾选「跨页保留数据行」或提交 `setRepeaterRetention {pageId,nodeId,enabled:true}`。该设置仅保留本轮演示的行数据，刷新或重新体验将重置。

### 让访客批量粘贴单列

在数据列表行模板中选中单行输入框，展开“数据绑定”，把输入值绑定到当前行的一列。勾选“允许单列批量粘贴”后，在“每格须满足”中为候选文本设置条件。普通逐字输入仍需通过“输入时”交互按本行编号回写。

MCP 可以读取 `schema.structures.repeaterPaste`。用 `updateNode` 设置输入框的 `patch.bindings` 时保留已有的其他绑定。下例中 `draft` 是已存在的文字列。

```json
{
  "value": { "op": "item", "column": "draft" },
  "paste": { "op": "validDecimal", "args": [{ "op": "event", "name": "value" }, 4, 0] }
}
```

- 每格用 `event.value` 读取待粘贴的单元格原文，用 `event.rowId` 读取目标行编号。当前数据行表达式读取粘贴前的值。设置 `paste: true` 表示只做结构和输入长度检查。移除这个键可恢复普通粘贴。
- 含换行或制表符的粘贴按本页显示顺序从当前行向下填充。接受一个结尾换行，不允许多列、空行、不可编辑目标或跨页。任一条件未返回布尔值 true 就拒绝整批，不触发写入通知。
- 全部通过后先更新所有目标行，再为每个目标触发一次已配置的 `input` 交互。可在此处设置草稿标记。原有交互仍然生效，按行回写请将 `row.id` 与 `event.rowId` 比较。只粘贴一段不含换行和制表符的文本时沿用普通输入行为。

详细结构和命令签名见源码包中的 `docs/开发接口约定.md`。实际可用范围以当前运行应用返回的 schema 和校验结果为准；连接旧版窗口不会自动获得新版能力。

## 界面内的工作台

可以粘贴命令数组，或 `{"commands":[...]}`，点击「检查指令」后再「应用修改」。工作台记住检查时的 revision；检查后项目有变化会要求重新检查。令牌不需要粘进这个文本框。应用后的整批修改可以一次撤销。

基础 `.rp` 样本曾做过人工打开、编辑和重开验证。当前只支持有限导出，没有通用 RP 导入或完整往返。

## 开发与打包检查

- 桥接入口：`scripts/yuanda-mcp.mjs`；协议和固定 HTTP 路由：`app/agent-mcp.mjs`；HTTP 服务：`app/agent-server.mjs`。
- 根目录 `package.json` / `package-lock.json` 固定官方 `@modelcontextprotocol/server` / `core` 2.3.1 和 `zod` 4.4.3，源码使用 `node scripts/setup.mjs` 安装。构建脚本将三项依赖及其许可复制到开发包的应用资源目录，Mac 位于 `Contents/Resources/app/node_modules`，Windows 位于 `resources/app/node_modules`。
- `node --test tests/agent-mcp.test.mjs` 验证真实 stdio 握手、工具发现、HTTP 读写、原子回滚、撤销重做、错误令牌拒绝、连接文件校验，以及预检、选区、工程保存和 HTML 输出。测试目录只在 `.local/agent-mcp-tests`，结束后清理。
- 沙箱可能拒绝本机 TCP；`EACCES 127.0.0.1` 是运行环境限制，须在允许本机回环连接的环境测试，不能据此声称应用接口已损坏。测试通过也不等于某个客户端会话已发现工具，须单独确认客户端连接状态。
