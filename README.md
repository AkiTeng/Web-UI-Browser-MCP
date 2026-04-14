# Web UI Browser MCP

一个本地运行的 Web UI 审查工具集，包含两部分能力：

- **MCP Server**：连接独立 Chrome Profile，通过 CDP 抓取组件、资源、运行时线索和交互痕迹
- **Chrome 扩展 + Floating Inspector**：在普通网页里直接做元素选取、样式查看和局部样式编辑

当前版本特点：

- 纯本地运行，不依赖云端服务
- 用独立 Chrome Profile 接管已登录页面
- 默认只读，交互操作需要显式确认
- 提供 `extension.state` 与本地桥接，同步扩展侧的页面与选区状态
- 支持页面内常驻 Floating Inspector，直接选元素、改布局、改描边/填充/效果并导出代码
- 导出截图、DOM、computed styles、匹配样式规则、资源清单、运行时脚本结构、交互追踪
- 默认输出到 `~/Downloads/Web UI Browser MCP/`，也可在 `session.start` 里自定义 `outputDir`
- 支持导出摘要、复制摘要到剪贴板、导出 zip

## 适用边界

可以拿到：

- 已经下发到浏览器的 DOM、CSS、图片、icon、字体引用
- 当前页加载的 JS bundle 和 source map 链接
- 运行时框架特征
- fetch/XHR、DOM 变化、路由变化、点击和输入事件摘要

拿不到：

- 服务器端源码
- 没有下发到浏览器的私有实现
- 被混淆代码的原始工程结构

## 安全建议

- 只用于公司自有或明确授权的网站
- 使用专用测试账号
- 使用独立 Chrome Profile，不要复用主力浏览器
- 默认只读，只有拿到明确许可后才调用交互工具
- 报告默认会脱敏请求头里的 `cookie`、`authorization`、`token`

## 环境要求

- Node.js `>=22`
- macOS 下默认通过 `pbcopy` 复制摘要到系统剪贴板
- 本地安装 Chrome 或 Chromium；若默认路径不存在，可在 `session.start` 里传 `chromePath`

## 目录

```text
.
├── package.json
├── README.md
├── AGENTS.md
├── FLOATING_UI_SPEC.md
├── vite.config.js
├── demo/
├── extension/
│   ├── manifest.json
│   ├── background.js
│   ├── content-script.js
│   ├── floating-ui.js
│   ├── permission-page.html
│   ├── permission-page.js
│   └── permission-page.css
├── scripts/
│   ├── smoke-test.mjs
│   ├── live-demo.mjs
│   └── show-extension-state.mjs
└── src/
    ├── browser-scripts.js
    ├── cdp-client.js
    ├── chrome-session.js
    ├── extension-bridge.js
    ├── floating-ui/
    │   ├── main.jsx
    │   ├── App.jsx
    │   ├── styles.css
    │   ├── dom-inspection.js
    │   ├── components/
    │   │   ├── Bar.jsx
    │   │   ├── Fab.jsx
    │   │   ├── Panel.jsx
    │   │   └── Toolbar.jsx
    │   └── hooks/
    │       ├── useDrag.js
    │       ├── usePicker.js
    │       └── useStyles.js
    ├── mcp-protocol.js
    ├── reporting.js
    ├── server.js
    └── utils.js
```

补充说明：

- `extension/floating-ui.js` 是由 `src/floating-ui/main.jsx` 通过 `npm run build:float` 构建出来的产物
- `.profiles/` 与 `.runtime/` 会在运行时按需生成，不提交为固定源码目录
- 仓库里如果出现 `reports/`，通常是历史调试产物，不是默认输出路径约定

## 启动

```bash
cd "/Users/aki/Aki/Web UI Browser MCP"
npm install
npm run build:float
npm run start
```

## Chrome 扩展权限页

项目现在额外提供了一个不依赖构建的 Chrome 扩展目录：[extension/manifest.json](/Users/aki/Aki/Web%20UI%20Browser%20MCP/extension/manifest.json)。

加载方式：

```text
Chrome -> Extensions -> Developer mode -> Load unpacked -> 选择 /Users/aki/Aki/Web UI Browser MCP/extension
```

扩展行为：

- `Capture Current Page Only` 默认关闭
- `Full Browser Controller` 默认关闭
- 两个开关互斥，打开一个会关闭另一个
- 新增常驻 `Floating Inspector`，加载扩展后会在普通网页右下角显示悬浮球
- `Start UI Selection` 会在当前活动页面启动元素高亮和点击选取
- 选中结果会回到权限页里显示最近一次 selector、tag、url 和文本摘要
- 如果本地 MCP server 正在运行，选中结果还会同步到 `.runtime/extension-bridge/latest-state.json`
- 权限页会尝试跟随当前选中页面的字体、颜色、圆角和阴影风格

Floating Inspector 面板功能：

- 悬浮球点击展开工具栏，工具栏可拖拽到页面四个角
- 工具栏包含：元素选取（Pick）、清除选择（Delete）、复制样式（Copy CSS）、关闭按钮
- 工具栏里的 `Copy CSS` 会把当前选中元素的 **完整 computed style JSON** 写入剪贴板
- 选中元素后弹出属性面板，面板头部可拖拽，面板有两个 Tab：
  - **Design Tab**：展示并可实时编辑以下属性组
    - **Position**：X / Y，相对定位时会写入 `left` / `top`
    - **Layout**：支持类似 Auto Layout 的 `display:flex` 切换、方向、对齐、gap、wrap、W/H sizing
    - **Typography**：字体、字重、字号、行高、字距、对齐、文字颜色；仅在适合文本元素时显示
    - **Radius**：圆角
    - **Fill**：背景色、渐变（支持多 layer）
    - **Stroke**：描边，支持 all / 单边 / custom 四边独立设置
    - **Effects**：drop-shadow、inner-shadow、layer-blur、background-blur（支持多 layer）
  - **Code Tab**：将当前样式按 section 生成代码，支持四种格式
    - CSS
    - SwiftUI
    - UIKit
    - Android XML
- Escape 键：有选中时清除选择，无选中时关闭面板
- 选中元素被移除时自动清除选择状态

Floating Inspector 构建：

```bash
cd "/Users/aki/Aki/Web UI Browser MCP"
npm install
npm run build:float
```

开发时可用：

```bash
npm run dev:float
```

权限模型：

- 当前页模式只依赖用户触发下的当前活动页访问
- 完全控制模式会额外请求 `tabs` 和 `<all_urls>` 的可选权限
- 关闭完全控制模式后，会主动移除这些可选权限

本地桥接：

- 运行 `npm run start` 时，会同时在 `127.0.0.1:48231` 启动本地桥接
- 本地桥接提供 `GET /health`、`GET /state`、`POST /state`
- 扩展弹窗里会显示 `Local bridge` 是否已连接
- 最近一次同步的页面/选取状态可用 `npm run show-extension-state` 查看
- MCP 里也可以直接调用 `extension.state` 读取 `.runtime/extension-bridge/latest-state.json`

## MCP 配置示例

把下面命令配置到你的 MCP 客户端：

```json
{
  "command": "node",
  "args": ["/Users/aki/Aki/Web UI Browser MCP/src/server.js"]
}
```

## 可用工具

- `extension.state`
- `session.start`
- `session.status`
- `session.stop`
- `picker.enable`
- `component.select`
- `component.inspect`
- `component.assets`
- `runtime.detect`
- `trace.start`
- `trace.stop`
- `action.run`
- `export.summary`
- `export.zip`

关键参数说明：

- `session.start`
  - 必填：`url`、`allowedDomains`
  - 可选：`chromePath`、`profileName`、`readOnly`、`outputDir`
- `picker.enable`
  - 可选：`timeoutMs`
- `component.select`
  - 必填：`selector`
- `component.assets`
  - 可选：`maxAssets`
- `runtime.detect`
  - 可选：`maxScripts`、`downloadSources`
- `action.run`
  - 必填：`kind`
  - 可选：`selector`、`useSelected`、`text`、`key`、`confirmation`
  - `readOnly` 会话下必须传 `confirmation: "ALLOW_INTERACTION"`
- `export.summary`
  - 可选：`copy`
  - 默认 `copy: true`

## 推荐工作流

1. `session.start`
2. 手动登录站点
3. `picker.enable`，在 Chrome 里点选目标组件
4. 或者用 `component.select` 直接按 selector 选中目标组件
5. `component.inspect`
6. `component.assets`
7. `runtime.detect`
8. `trace.start`
9. 在拿到许可后调用 `action.run` 触发一次操作
10. `trace.stop`
11. `export.summary`
12. `export.zip`

## 结果输出

每次会话会在 `run-时间戳/` 下生成结果；默认根目录为 `~/Downloads/Web UI Browser MCP/`，也可以通过 `session.start.outputDir` 改掉：

```text
~/Downloads/Web UI Browser MCP/run-20260320-114500/
  component/
    component.png
    dom.html
    snapshot.json
    box-model.json
    matched-styles.json
  assets/
    manifest.json
    images/
    icons/
    styles/
  runtime/
    framework.json
    scripts.json
    downloads.json
    bundles/
    sourcemaps/
  trace/
    bridge-events.json
    console.json
    frame-navigations.json
    network.json
    actions.json
  summary.md
```

调用 `export.zip` 后，会在同级目录生成 `run-时间戳.zip`。

## 交互工具的安全闸门

`action.run` 默认需要：

- 会话本身在白名单域名里
- 参数中显式传入 `confirmation: "ALLOW_INTERACTION"`

这不是权限系统，只是防误触。真正的安全隔离仍然依赖专用账号和独立 Profile。
