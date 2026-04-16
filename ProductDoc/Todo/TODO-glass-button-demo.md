# Glass Button Demo — TODO

## 目标

在 Web UI Browser MCP 插件内实现一个可交互的 Glass Button 演示页面：
- 一个独立浮动的 Liquid Glass 按钮，支持拖拽
- 点击后弹出属性菜单，可实时调整核心视觉参数
- 演示页风格与现有 `demo/` 目录保持一致

---

## 技术方案

### 定位

新建独立页面 `demo/glass-button.html`，对应一个 Vite 入口，打包产物放入 `demo/` 目录，与现有 `demo/index.html` 平级，可从主演示页链接进入。

### 技术栈

- **Preact** — 与现有 `src/floating-ui/` 一致，复用已有构建链路
- **liquid-glass-react** — 优先直接引用 `参考/liquid-glass-react-master/src/` 源码，通过 Vite alias 指向；若 alias 方案失败，再回退到本地构建产物
- **Preact compat** — liquid-glass-react 是 React 组件，通过 `preact/compat` alias 桥接
- **CSS Modules / 内联样式** — Shadow DOM 不适用于本场景，直接用 scoped class 或 CSS 变量
- **Vite** — 需新增独立配置文件 `vite.config.glass.js`；现有 `vite.config.js` 是单一 lib 构建，固定输出到 `extension/`，无法直接加入口复用

### 核心依赖关系

```
demo/glass-button.html
  └── demo/glass-button.js  (Vite 打包产物，IIFE)
        └── src/glass-button/main.jsx  (Preact 入口)
              ├── GlassDraggable.jsx   (可拖拽容器)
              ├── GlassButton.jsx      (liquid-glass 按钮本体)
              └── PropsMenu.jsx        (属性菜单面板)
```

---

## 任务清单

### Phase 1 — 构建环境配置

- [ ] **1.1** 新建 `vite.config.glass.js`（独立配置，不修改现有 `vite.config.js`）
  - `plugins: [preact()]`
  - `build.outDir: 'demo'`，`build.emptyOutDir: false`
  - `build.lib.entry: 'src/glass-button/main.jsx'`，`formats: ['iife']`，`fileName: () => 'glass-button.js'`
  - `resolve.alias`：
    - `'react'` → `'preact/compat'`
    - `'react-dom'` → `'preact/compat'`
    - `'liquid-glass-react'` → `path.resolve('参考/liquid-glass-react-master/src/index.tsx')`

- [ ] **1.2** 验证 liquid-glass 源码能被 Vite 正确解析
  - 优先尝试直接通过 alias 消费 `.tsx` 源码（`@preact/preset-vite` 已包含 TypeScript 处理）
  - 若构建报 JSX 运行时错误，检查 `preact/compat` alias 是否覆盖了 `react/jsx-runtime`（需单独加 alias）
  - 若 alias 方案整体失败，改为在 `参考/liquid-glass-react-master/` 目录执行 `npm run build`，用本地构建产物

- [ ] **1.3** 新建 `src/glass-button/` 目录结构
  ```
  src/glass-button/
  ├── main.jsx
  ├── GlassDraggable.jsx
  ├── GlassButton.jsx
  ├── PropsMenu.jsx
  └── styles.css
  ```
  - 样式交付策略明确为：`main.jsx` 使用 `import styles from './styles.css?inline'`
  - 启动时在 `document.head` 注入一次 `<style>`，避免 Vite 额外产出 `glass-button.css`

- [ ] **1.4** 在 `package.json` scripts 中新增，指向新配置文件：
  - `"build:glass": "vite build --config vite.config.glass.js"`
  - `"dev:glass": "vite build --config vite.config.glass.js --watch"`

---

### Phase 2 — 核心组件实现

- [ ] **2.1** `main.jsx` — Preact 入口
  - 挂载到 `demo/glass-button.html` 的 `#app` 节点
  - 使用 `styles.css?inline`，在入口启动时向 `document.head` 注入一次样式
  - 提供全局 props state（`useState`），传给子组件
  - 渲染：`<GlassDraggable>` + `<PropsMenu>`

- [ ] **2.2** `GlassDraggable.jsx` — 拖拽容器
  - 参考 `src/floating-ui/hooks/useDrag.js` 的核心拖拽模式（`pointerdown` 写 ref，`pointermove` / `pointerup` 监听 window），但**不直接复用**，原因：
    - 现有 `useDrag` 依赖 `chrome.storage.local` 做位置持久化，demo 场景无此需求
    - corner 字段在 `useDrag` 是布局锚点计算（left/right/top/bottom CSS 方向），不是释放后自动吸附四角的逻辑
  - 实现一个简化版：用 `useState` 存 `{ x, y }` 坐标，`position: fixed`，`left: x + 'px'`，`top: y + 'px'`
  - 初始位置：视口居中（`x = (innerWidth - buttonWidth) / 2`）
  - 拖拽范围：`clamp(x, 0, innerWidth - buttonWidth)` 限定在视口内，释放后停在当前位置，不自动吸附
  - 区分拖拽 vs 点击：位移超过 `DRAG_THRESHOLD = 8px` 才标记为拖拽，触发拖拽时阻止 click 事件
  - 拖拽把手：整个按钮外壳（`cursor: grab`，拖拽中 `cursor: grabbing`）

- [ ] **2.3** `GlassButton.jsx` — Glass 按钮本体
  - 使用 `<LiquidGlass>` 组件包裹内容
  - 默认内容：一个图标 + 文字（例如 `✦ Glass`）
  - 接收来自父级的 props 对象（displacementScale、blurAmount 等），透传给 LiquidGlass
  - 点击时通知父级切换菜单显隐（onClick 回调）
  - 使用 `mouseContainer` 指向整个 `#app` 容器，让弹性跟随范围更大

- [ ] **2.4** `PropsMenu.jsx` — 属性菜单面板
  - 相对于 GlassButton 定位（`position: absolute`，偏移在按钮正上方或正右方）
  - 点击按钮后出现，点击按钮或菜单外区域后关闭（`onPointerDown` 全局监听）
  - 出现/消失动画：`transform: scale(0.92) + opacity: 0` → `scale(1) + opacity: 1`，100ms ease

  **菜单包含以下控件：**

  | 参数 | 控件类型 | 范围 | 默认值 |
  |------|----------|------|--------|
  | `displacementScale` | range slider | 0 – 150 | 70 |
  | `blurAmount` | range slider | 0 – 1，step 0.01 | 0.0625 |
  | `saturation` | range slider | 80 – 200 | 140 |
  | `aberrationIntensity` | range slider | 0 – 8 | 2 |
  | `elasticity` | range slider | 0 – 0.6，step 0.01 | 0.15 |
  | `cornerRadius` | range slider | 0 – 999 | 999 |
  | `overLight` | toggle switch | boolean | false |
  | `mode` | segmented control | standard / polar / prominent / shader | standard |

  - 每个 slider 实时更新（`onInput` 而非 `onChange`）
  - 显示当前值（行尾数字标注）
  - 提供「重置」按钮，恢复所有参数为默认值
  - 菜单背景风格：参考现有 Panel 的玻璃磨砂感（`backdrop-filter: blur(16px) saturate(180%)`，`background: rgba(255,255,255,0.72)`，`border: 1px solid rgba(255,255,255,0.5)`）

---

### Phase 3 — 演示页 HTML

- [ ] **3.1** 新建 `demo/glass-button.html`
  - 仅引入打包产物 `<script src="./glass-button.js">`
  - 不额外引入 CSS 文件；样式由 `main.jsx` 内联注入
  - 背景：渐变或图片背景（体现玻璃折射效果），参考 liquid-glass-example 的全屏背景图方案
  - 页面标题区：简短说明文字（参数说明、操作提示）
  - `<div id="app">` 作为挂载点
  - 底部加"← Back"链接到 `index.html`

- [ ] **3.2** 在 `demo/index.html` 主演示页底部添加入口链接
  - 链接文字：`Glass Button Demo →`

---

### Phase 4 — 样式与细节

- [ ] **4.1** `styles.css` — 整体页面样式
  - CSS 变量与现有 `src/floating-ui/styles.css` 中的 design token 保持一致（颜色、圆角、阴影）
  - 全屏背景：`background: linear-gradient(135deg, #667eea 0%, #764ba2 50%, #f093fb 100%)` 或引入一张背景图
  - 菜单面板样式（见 2.4 背景风格）
  - Slider 自定义样式（`demo/styles.css` 中无现成 range 样式，需从头编写：`appearance: none`，自定义 `::-webkit-slider-thumb` 和 `::-webkit-slider-runnable-track`）
  - 响应式：菜单面板在窄屏上自适应宽度

- [ ] **4.2** 拖拽过程中隐藏菜单（避免位置错乱）

- [ ] **4.3** `overLight` 根据背景亮度自动建议开关（可选，低优先级）

---

### Phase 5 — 验证

- [ ] **5.1** 运行 `npm run build:glass`，确认产物生成无报错
- [ ] **5.2** 打开 `demo/glass-button.html`，验证：
  - Glass button 居中显示，折射效果正常
  - 鼠标悬停有弹性跟随
  - 拖拽可移动，释放后不回弹
  - 点击弹出菜单，调整 slider 实时更新视觉
  - 点击菜单外区域，菜单关闭
  - 重置按钮恢复默认值
- [ ] **5.3** 在 Chrome 中验证完整折射效果
- [ ] **5.4** 检查 Safari / Firefox 下是否有明显报错（允许视觉降级）
- [ ] **5.5** 验证 `mousemove` 不引起掉帧（Chrome Performance 面板录制，确认无 long tasks）

---

## 已知风险与注意事项

1. **Preact compat 与 liquid-glass-react 兼容性** — liquid-glass 使用 `useRef`、`useEffect`、`useState`，Preact compat 全部支持，但如有 `forwardRef` 用法需确认 compat 版本
2. **`mode="shader"` 在演示页默认关闭** — shader 模式会生成 canvas 位移图，初次加载有延迟感，不适合作为默认展示状态
3. **背景图资源** — 折射效果在纯色背景下几乎不可见，需要有纹理/渐变背景才能体现
4. **`navigator.userAgent` SSR 问题** — 本项目非 SSR，无需处理
5. **菜单定位** — 按钮拖到视口边缘时菜单可能溢出，需要做边缘检测翻转（类似 Popper.js 的 flip 策略）

---

## 文件变更总览

```
新增：
  src/glass-button/main.jsx
  src/glass-button/GlassDraggable.jsx
  src/glass-button/GlassButton.jsx
  src/glass-button/PropsMenu.jsx
  src/glass-button/styles.css
  demo/glass-button.html
  vite.config.glass.js  (glass-button 独立构建配置)

修改：
  package.json          (+build:glass, dev:glass scripts)
  demo/index.html       (+入口链接)
```
