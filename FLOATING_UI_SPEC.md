# Floating UI Inspector — 功能规格

## 当前实现快照（2026-04）

下面的原始方案保留为设计过程记录；**当前代码实现请以本节为准**。

- 当前实现使用 **Preact + Vite**，输出单文件 bundle 到 `extension/floating-ui.js`
- 依赖只有 `preact`、`@preact/preset-vite`、`vite`；没有引入 Tailwind 或 `@crxjs/vite-plugin`
- 浮层通过 `manifest.json > content_scripts` 注入到 `<all_urls>` 页面
- Inspector UI 挂载在 Shadow DOM 内，但高亮框与 hover label 仍直接渲染在宿主页面
- 顶部两个页签实际是 **Design / Code**，不是早期文案里的 **Info / Code**
- Design 面板当前包含：
  - Position
  - Layout
  - Typography（按元素类型条件显示）
  - Radius
  - Fill
  - Stroke
  - Effects
- Code 面板当前支持导出：
  - CSS
  - SwiftUI
  - UIKit
  - Android XML
- 工具栏里的 `Copy CSS` 实际复制的是 **完整 computed style JSON**，不是生成代码片段
- 面板支持拖拽 reposition；默认跟随选中元素重新定位
- `background.js` 已经深度接入 float-picker 消息、桥接同步和权限页状态更新，不再是“只做小改”
- MCP 服务端当前暴露 `extension.state`，用于读取本地桥接状态

## 背景与目标

在现有 Chrome 扩展（Manifest V3）基础上，新增一个**常驻悬浮 UI**，无需通过 MCP 服务器触发，用户直接在任意网页上激活元素选择、查看并实时调整间距布局属性。交互范式参考 Agentation 的悬浮标注模式，面板样式参考 Figma 右侧属性栏。

---

## 参考项目

**DOM Inspector Plus** — https://github.com/Sreelal727/dom-inspector-plus

架构（Preact + Tailwind + Vite + CRXJS）与本需求最接近：悬停高亮、box model 展示、导出 AI Prompt，并有配套 MCP Server。

---

## 技术框架选型

### 核心问题

本项目现有扩展是**零构建步骤的纯 ESM JavaScript**。新增悬浮 UI 后，面板涉及大量响应式状态（多个 section、多个 input 字段、实时联动），如果继续用纯 JS 手动操作 DOM，维护成本极高。需要在"保持轻量"和"引入组件模型"之间做选择。

### 方案对比

| 方案 | Bundle 大小 | 构建步骤 | 组件模型 | 推荐度 |
|---|---|---|---|---|
| 纯 Vanilla JS + Shadow DOM | ~0KB 额外 | 无 | 无 | 适合 P0，复杂后难维护 |
| **Preact + Vite** | ~10KB gzip | 需要 | 有（JSX） | ✅ 推荐 |
| Vue 3 + Vite | ~35KB gzip | 需要 | 有（SFC） | 偏重 |
| React | ~45KB gzip | 需要 | 有 | 太重，不适合 content script |

### 推荐方案：Preact + Vite + Shadow DOM

**理由：**

1. **Preact 体积 3KB**，注入每个页面几乎没有感知负担，API 与 React 兼容，Codex 生成质量高
2. **Vite** 构建极快，支持 HMR，CRXJS 插件可直接 hot reload 扩展（开发体验与 Web 应用一致）
3. **Shadow DOM** 作为面板的渲染根，彻底隔离宿主页面的 CSS，避免样式污染（这是最关键的隔离手段）
4. 悬浮球 + Bar 的 overlay 层（高亮框）依然用**原生 DOM + inline style**，不走 Preact，保持与现有 content-script.js 一致的模式
5. DOM Inspector Plus 已验证这个组合在 Chrome 扩展中可行

### 构建拆分策略

```
extension/
├── src/
│   ├── floating-ui/
│   │   ├── main.jsx          # content script 入口，挂载 Shadow DOM + Preact app
│   │   ├── App.jsx           # 顶层状态管理（useReducer）
│   │   ├── components/
│   │   │   ├── Fab.jsx       # 悬浮球
│   │   │   ├── Bar.jsx       # 展开工具栏
│   │   │   ├── Panel.jsx     # 属性面板容器
│   │   │   ├── SizeSection.jsx
│   │   │   ├── BoxModelSection.jsx
│   │   │   ├── LayoutSection.jsx
│   │   │   ├── PositionSection.jsx
│   │   │   └── ShapeSection.jsx
│   │   ├── hooks/
│   │   │   ├── usePicker.js  # 悬停高亮、点击选中、Esc 逻辑
│   │   │   ├── useStyles.js  # 读取 computedStyle，写入 inline style
│   │   │   └── useDrag.js    # 悬浮球拖拽 + 角落吸附
│   │   └── styles.css        # 注入 Shadow DOM 的样式（Figma 深色主题）
│   └── ...（现有文件不变）
├── vite.config.js            # 新增，仅构建 floating-ui 入口
└── package.json              # 新增 devDependencies: preact, vite, @crxjs/vite-plugin
```

### 状态设计（useReducer）

```js
// 全局状态，单向数据流
{
  mode: 'idle' | 'bar-open' | 'picking' | 'selected',
  fabPosition: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left',
  hoveredElement: Element | null,
  selectedElement: Element | null,
  panelVisible: boolean,
  // 当前编辑中的 inline style overrides（用于 input 受控值）
  styleOverrides: Record<string, string>,
}
```

状态流转：
- `idle` → `bar-open`：点击 FAB
- `bar-open` → `picking`：自动（Bar 展开即激活选取模式）
- `picking` → `selected`：点击元素
- `selected` → `picking`：点击"清除"按钮
- 任意 → `idle`：点击 ✕ 或 Esc（无选中时）

### Overlay 渲染方式

高亮框（悬停/选中）**不放入 Shadow DOM**，而是直接操作宿主页面的 DOM：

```js
// 复用现有 content-script.js 的模式
const overlay = document.createElement('div')
overlay.setAttribute('data-webui-float-overlay', '1')
Object.assign(overlay.style, { position: 'fixed', pointerEvents: 'none', ... })
document.documentElement.appendChild(overlay)
```

原因：Shadow DOM 内的元素坐标与宿主页面 `getBoundingClientRect()` 一致，但渲染层级控制更方便放在 host document。

### 与现有代码的边界

| 现有文件 | 是否修改 |
|---|---|
| `content-script.js` | **不改**，MCP picker 逻辑独立 |
| `background.js` | **小改**：新增处理 `float-picker:selected` 消息（P2，可选） |
| `manifest.json` | **必改**：新增 `content_scripts`，host_permissions 升级 |
| `src/*.js`（MCP 服务端） | **不改** |

---

## 1. 整体交互流程

```
插件已启用
    │
    ▼
悬浮球 (FAB) 常驻页面右下角
    │ 点击
    ▼
展开为横向工具栏 (Bar)  ──── 页面自动进入「元素选取模式」
    │
    ├─ 鼠标悬停元素 → 蓝色高亮框跟随
    │
    ├─ 点击元素 → 元素被选中
    │               ├─ 高亮框锁定在该元素上
    │               └─ 属性弹窗出现在元素旁边
    │                       └─ 可直接编辑属性值 → 实时应用到页面
    │
    └─ 点击 Bar 上的关闭按钮 / 再次点击悬浮球
            │
            ▼
        收回悬浮球 ── 退出元素选取模式，清除所有高亮
```

---

## 2. 悬浮球 (FAB)

### 2.1 外观

- **尺寸**：44×44px，圆形
- **位置**：`position: fixed`，右下角，`right: 20px; bottom: 20px`，`z-index: 2147483646`
- **图标**：扩展 Logo 或一个 `✦` 形状的 SVG icon（16px）
- **背景**：深色 `#18181b`，白色图标；悬停时略微放大（scale 1.08，transition 150ms ease）
- **阴影**：`0 4px 16px rgba(0,0,0,0.24)`
- **拖拽**：支持鼠标拖拽改变位置，松手后吸附到最近的角落（四角之一），位置持久化到 `chrome.storage.local`

### 2.2 状态指示

| 状态 | 样式变化 |
|---|---|
| 默认（Bar 收起） | 正常显示 |
| Bar 展开中 | 球体带一个 `2px solid #3b82f6` 外圈光环 |
| 有元素被选中 | 光环变为 `#22c55e` |

---

## 3. 工具栏 Bar

### 3.1 展开动画

- 从悬浮球位置以 `transform: scaleX(0) → scaleX(1)` + `opacity 0 → 1` 展开，duration 200ms，easing `cubic-bezier(0.16, 1, 0.3, 1)`
- Bar 与悬浮球共存（球变为 Bar 最右侧的关闭按钮，或保持在角落作为关闭入口）

### 3.2 布局

```
┌──────────────────────────────────────────┬────┐
│  [✦ Inspector]  [选取] [清除] [复制CSS]   │ ✕  │
└──────────────────────────────────────────┴────┘
```

- 整体为横向胶囊形，`height: 44px`，`padding: 0 12px`，`border-radius: 22px`
- 背景 `rgba(18,18,18,0.92)`，`backdrop-filter: blur(12px)`
- 位置：固定在页面右下角，紧贴悬浮球原位置，向左展开
- 字体颜色白色，图标按钮间距 `8px`

### 3.3 Bar 内按钮

| 按钮 | 功能 |
|---|---|
| `选取` (Cursor 图标) | 重新进入选取模式（若已退出）；高亮显示表示当前处于选取模式 |
| `清除` (X 图标) | 取消当前已选中元素，关闭属性面板，退出选取模式 |
| `复制 CSS` | 将当前选中元素的完整计算样式复制到剪贴板（JSON 格式） |
| `✕` | 收起 Bar，回到悬浮球，退出所有状态 |

---

## 4. 元素选取模式

Bar 展开后自动激活，收起 Bar 时自动停止。

### 4.1 悬停高亮

- 鼠标移动时，在目标元素上叠加一个 `position: fixed` 的高亮覆盖层：
  - 边框：`2px solid rgba(59,130,246,0.8)`（蓝色）
  - 背景：`rgba(59,130,246,0.08)`
  - 圆角：跟随元素自身 `border-radius` + 2px
  - 尺寸/位置通过 `getBoundingClientRect()` 实时更新（`mousemove` 事件，`requestAnimationFrame` 节流）
- 同时在高亮框左上角显示一个小 label：`tagName · width × height`（如 `div · 320×48`），样式为深色胶囊 badge

### 4.2 点击选中

- `click` 事件 `preventDefault` + `stopPropagation`
- 边框变为 `2px solid #3b82f6`（蓝色实线），`box-shadow: 0 0 0 4px rgba(59,130,246,0.16)`
- 选中状态持续存在，不随鼠标移动消失
- 悬停高亮继续跟随鼠标（选中框与悬停框可同时存在）
- 选中后**自动弹出属性面板**（见第 5 节）

### 4.3 Esc 键

- 按 Esc：若有选中元素则取消选中并关闭属性面板；若无选中则退出选取模式（收起 Bar）

---

## 5. 属性面板 (Inspector Panel)

### 5.1 定位逻辑

- `position: fixed`，`z-index: 2147483647`
- 优先出现在元素右侧（`rect.right + 12px`），若右侧空间 < 260px 则改为左侧
- 纵向：顶部与元素顶部对齐，若超出视口底部则向上偏移
- 面板宽度：固定 **240px**
- 随元素 `rect` 变化实时跟随（页面滚动时更新，监听 `scroll` + `resize`）

### 5.2 视觉样式（仿 Figma 右侧属性栏）

- 背景：`#1e1e1e`
- 文字：`#e5e5e5`（主），`#737373`（标签/辅助）
- 分区标题：`10px` 全大写，`letter-spacing: 0.08em`，颜色 `#737373`
- 输入框：`height: 24px`，背景 `#2a2a2a`，边框 `1px solid #3a3a3a`，focus 时边框变 `#3b82f6`，`border-radius: 4px`，`font-size: 11px`，`color: #e5e5e5`
- 分区之间用 `1px solid #2a2a2a` 分割线
- 面板头部：元素 `tagName` + CSS 选择器缩略（灰色），右上角一个 `✕` 关闭按钮

### 5.3 属性分区与字段

#### Section 1：尺寸 (Size)

```
┌─────────────────────────────────────┐
│  SIZE                               │
│  W [    320    ]  H [    48     ]   │
└─────────────────────────────────────┘
```

| 字段 | CSS 属性 | 显示值来源 |
|---|---|---|
| W | `width` | `computedStyle.width` |
| H | `height` | `computedStyle.height` |

#### Section 2：Box Model（间距）

简化数值输入版（MVP）：

```
MARGIN    [T: 0 ] [R: 0 ] [B:16 ] [L: 0 ]
PADDING   [T: 8 ] [R:12 ] [B: 8 ] [L:12 ]
BORDER    [T: 0 ] [R: 0 ] [B: 0 ] [L: 0 ]
```

P2 升级为嵌套可视化图（参考 `luoye-fe/dom-inspector` 的 box model 渲染实现）：

```
┌──── margin ──────────────────────────┐
│         [T]                          │
│  [L]  ┌── padding ──────┐  [R]      │
│       │   [T]           │           │
│       │  ┌─ content ─┐  │           │
│       │  │  W × H    │  │           │
│       │  └───────────┘  │           │
│       │   [B]           │           │
│       └─────────────────┘           │
│         [B]                          │
└──────────────────────────────────────┘
```

属性映射：

| 标签 | CSS 属性 |
|---|---|
| Margin T/R/B/L | `margin-top/right/bottom/left` |
| Padding T/R/B/L | `padding-top/right/bottom/left` |
| Border T/R/B/L | `border-top/right/bottom/left-width` |

#### Section 3：布局 (Layout)

```
┌─────────────────────────────────────┐
│  LAYOUT                             │
│  Display   [ flex          ▾ ]      │
│  Direction [ row           ▾ ]      │
│  Justify   [ flex-start    ▾ ]      │
│  Align     [ stretch       ▾ ]      │
│  Gap       [  8px ]                 │
│  Wrap      [ nowrap        ▾ ]      │
└─────────────────────────────────────┘
```

| 字段 | CSS 属性 | 控件类型 |
|---|---|---|
| Display | `display` | select: `block/inline/inline-block/flex/grid/none` |
| Direction | `flex-direction` | select（仅 display=flex 时显示） |
| Justify | `justify-content` | select（仅 flex/grid） |
| Align | `align-items` | select（仅 flex/grid） |
| Gap | `gap` | text input |
| Wrap | `flex-wrap` | select（仅 flex） |

#### Section 4：位置 (Position)

```
┌─────────────────────────────────────┐
│  POSITION                           │
│  Type      [ relative      ▾ ]      │
│  Top  [auto]  Right [auto]          │
│  Bot  [auto]  Left  [auto]          │
│  Z    [auto]                        │
└─────────────────────────────────────┘
```

| 字段 | CSS 属性 |
|---|---|
| Type | `position` |
| Top/Right/Bottom/Left | `top/right/bottom/left` |
| Z | `z-index` |

#### Section 5：圆角与溢出 (Shape)

```
┌─────────────────────────────────────┐
│  SHAPE                              │
│  Radius    [  4px ]  [链接 toggle]  │
│  Overflow  [ hidden       ▾ ]       │
└─────────────────────────────────────┘
```

| 字段 | CSS 属性 |
|---|---|
| Border Radius | `border-radius`（统一值 or 四角分开） |
| Overflow | `overflow` |

---

### 5.4 编辑行为

1. **数值输入框**：
   - 直接输入数字（单位默认 `px`），按 Enter 或失焦时应用
   - 按 `↑/↓` 方向键：步进 ±1（按住 Shift 步进 ±10）
   - 应用方式：`element.style.setProperty(prop, value)` 内联样式覆盖

2. **Select 下拉**：
   - 选择后立即应用，样式跟随 Shadow DOM 内的 `<select>` 自定义主题

3. **实时预览**：属性变化立即应用到页面，无需确认按钮

4. **值来源**：读取 `window.getComputedStyle(element)` 的计算值作为初始显示；修改后切换为读取 `element.style`（inline 优先）

5. **单位处理**：显示时带单位（`16px`），编辑时剥离单位仅显示数字，保存时还原单位；`auto` 值直接显示，输入时替换整个值

---

## 6. 技术实现细节

### 6.1 manifest.json 变更

```json
{
  "content_scripts": [
    {
      "matches": ["<all_urls>"],
      "js": ["floating-ui.js"],
      "run_at": "document_idle",
      "all_frames": false
    }
  ],
  "host_permissions": [
    "http://127.0.0.1:48231/*",
    "http://localhost:48231/*",
    "<all_urls>"
  ]
}
```

将原 `optional_host_permissions` 中的 `<all_urls>` 移入正式 `host_permissions`，安装时请求。

### 6.2 Shadow DOM 挂载方式

```js
// floating-ui/main.jsx
const host = document.createElement('div')
host.setAttribute('data-webui-float-host', '1')
document.documentElement.appendChild(host)

const shadow = host.attachShadow({ mode: 'closed' })

// 注入样式
const style = document.createElement('style')
style.textContent = STYLES_CSS  // 由 Vite 构建时内联
shadow.appendChild(style)

// 挂载 Preact App
render(<App />, shadow)
```

`mode: 'closed'` 防止宿主页面 JS 访问 shadowRoot。

### 6.3 Overlay 在宿主 DOM 中管理

高亮覆盖层（悬停框 / 选中框）不进 Shadow DOM，由 `usePicker.js` 直接操作宿主 `document`：

```js
// 复用现有 content-script.js 的模式，保持一致性
// 用 data-webui-float-overlay 标记，避免被选取模式选中
```

### 6.4 Vite 构建配置

```js
// vite.config.js（仅构建 floating-ui，不影响现有 MCP 服务端代码）
import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'

export default defineConfig({
  plugins: [preact()],
  build: {
    outDir: 'extension',
    lib: {
      entry: 'src/floating-ui/main.jsx',
      formats: ['iife'],
      name: 'FloatingUI',
      fileName: () => 'floating-ui.js',
    },
    cssCodeSplit: false,  // CSS 内联进 JS
    rollupOptions: {
      external: [],       // 不排除任何依赖，全部打包进单文件
    },
  },
})
```

输出单文件 `extension/floating-ui.js`（Preact runtime + 组件代码 + CSS，预计 ~30KB gzip 后 ~12KB）。

### 6.5 开发工作流

```bash
# 首次安装
npm install -D preact vite @preact/preset-vite

# 开发（文件变化后自动重新构建 floating-ui.js）
npm run dev:float   # "vite build --watch"

# 在 chrome://extensions 开启 Extension 的"开发者模式"后，
# 每次构建完成刷新目标页面即可看到效果
# （CRXJS 插件可实现热更新，可选集成）
```

### 6.6 与现有 background.js 交互（P2）

```js
// content script 中，选中元素后可选上报
chrome.runtime.sendMessage({
  type: 'float-picker:selected',
  selection: { selector, tagName, rect, computedStyles }
})

// background.js 新增处理：
// case 'float-picker:selected': patchStoredState({ latestSelection: ... })
```

---

## 7. 实现优先级

| 优先级 | 功能 |
|---|---|
| P0 | 构建链路：Vite + Preact 输出单文件 `floating-ui.js` |
| P0 | 悬浮球常驻、点击展开 Bar、收起回球 |
| P0 | 选取模式：悬停高亮 + 点击锁定（复用 content-script 模式） |
| P0 | 属性面板：显示尺寸 + Margin + Padding（只读） |
| P1 | 属性面板：数值输入实时修改页面样式 |
| P1 | 属性面板：Layout（flex）section |
| P1 | 悬浮球拖拽 + 角落吸附 |
| P2 | Box Model 嵌套可视化图（参考 dom-inspector） |
| P2 | 复制 CSS 按钮 |
| P2 | 将选中数据同步到 background.js / MCP |

---

## 8. 不在本次范围内

- 修改现有 `content-script.js`、`server.js`、`chrome-session.js` 等 MCP 侧逻辑
- 撤销/重做历史（需额外状态栈设计）
- 多元素同时选中
- 响应式断点切换
- 将修改后的样式持久化到下次访问
