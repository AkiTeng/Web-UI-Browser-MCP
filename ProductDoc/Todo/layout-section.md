# Layout Section 规范

> 项目：Web UI Browser MCP — Floating Inspector Panel
> 组件：Panel.jsx → Layout Section（替换现有 LayoutSection.jsx）
> 日期：2026-04-09
> 状态：Todo

---

## 1. 概述：两种状态

Layout section 根据选中元素是否开启 auto layout（即 `display` 是否为 `flex` 或 `grid`）呈现两种完全不同的 UI：

| 状态 | section 标题 | 内容 |
|------|-------------|------|
| **No auto layout** | `Layout` | 仅 W / H 尺寸输入 |
| **Auto layout ON** | `Auto layout` | 方向模式 + W/H（含 sizing 模式）+ 对齐网格 + Gap + Padding + Clip content |

两种状态通过 section 右上角的 **auto layout toggle 按钮**切换。

---

## 2. 状态一：No Auto Layout

### 2.1 布局

```
Layout                                      [□]
┌──────────────────────────────────────────────┐
│  W  [ 8.75 ]          H  [ 29   ]           │
└──────────────────────────────────────────────┘
```

### 2.2 Header

| 元素 | 说明 |
|------|------|
| `Layout` 标题 | 左侧，section 标题 |
| `□` toggle 按钮 | 右侧，24×24px，图标为"两个矩形叠加带箭头"的 auto layout 图标；默认态（非高亮），点击后**开启 auto layout**（切换到状态二） |

### 2.3 字段

| 字段 | CSS 属性 | 说明 |
|------|----------|------|
| W | `width` | 数值输入，单位 px；步进 ±1（Shift ±10） |
| H | `height` | 数值输入，单位 px；步进 ±1（Shift ±10） |

- 两个输入框等宽，水平排列，间距 8px
- 显示值来源：`computedStyle.width / height`（只读初始值），修改后写入 `element.style`
- blur / Enter 时 commit，立即应用到页面

### 2.4 开启 auto layout

点击 header 右侧 toggle 按钮：
- 将元素 `display` 切换为 `flex`，`flex-direction` 默认 `row`（Horizontal）
- section 标题变为 `Auto layout`，toggle 按钮变为蓝色高亮
- UI 展开为状态二

---

## 3. 状态二：Auto Layout ON

### 3.1 布局

```
Auto layout                                 [□] ← 蓝色高亮
┌──────────────────────────────────────────────┐
│  [↓⊟]  [→→]                                  │  ← 模式选择（Vertical / Horizontal）
├──────────────────────────────────────────────┤
│  W [ 8.75 ] [Hug ▾]   H [ 63 ] [Hug ▾]      │  ← 尺寸行
├──────────────────────────────────────────────┤
│  ┌─────────┐   ≡̄ [ 5  ]                      │  ← 对齐 + Gap
│  │ · · · │   │
│  │ ● · · │   │
│  │ · · · │   │
│  └─────────┘                                 │
├──────────────────────────────────────────────┤
│  |◫| [ 0  ]      ≡̄ [ 0  ]              [□]  │  ← Padding 行
├──────────────────────────────────────────────┤
│  [ ] Clip content                            │  ← Clip
└──────────────────────────────────────────────┘
```

### 3.2 关闭 auto layout

点击 header 右侧蓝色 toggle 按钮：
- 移除 `display: flex` / `display: grid`，恢复为 `display: block`
- 同时移除 `flex-direction`、`justify-content`、`align-items`、`gap`、`flex-wrap`
- section 标题变为 `Layout`，UI 收起为状态一

---

## 4. Auto Layout 模式选择器

2 个图标按钮排成一行，互斥选中（radio 行为）：

| 图标 | 名称 | CSS 映射 |
|------|------|----------|
| `↓⊟`（纵向排列）| Vertical | `display: flex; flex-direction: column; flex-wrap: nowrap` |
| `→→`（横向排列）| Horizontal | `display: flex; flex-direction: row; flex-wrap: nowrap` |

- 按钮尺寸：32×28px，`border-radius: 6px`，背景 `#f5f5f5`
- 选中态：背景 `#ffffff`，`box-shadow: 0 1px 3px rgba(0,0,0,0.12)`（抬起效果）
- 两个按钮整体放在一个分组容器内，容器背景 `#f0f0f0`，`border-radius: 8px`，`padding: 2px`

---

## 5. 尺寸行

```
W [ 8.75 ] [Hug ▾]   H [ 63 ] [Hug ▾]
```

### 5.1 W / H 数值输入框

- 与状态一相同，数值输入 + 步进，blur/Enter commit

### 5.2 Sizing 模式（`Hug ▾`）

每个轴各有独立的 sizing 模式，点击下拉选择：

| 选项 | 含义 | CSS 映射 |
|------|------|----------|
| **Fixed** | 固定像素值 | `width: Xpx` / `height: Xpx` |
| **Hug** | 由内容撑开 | `width: fit-content` / `height: fit-content` |
| **Fill** | 填满父容器 | `width: 100%` / `height: 100%`（若在 flex 容器内：`flex: 1 1 0%`） |

- 下拉触发区域：`Hug ▾` 文字 + chevron，宽约 60px
- 选择后立即 commit，数值输入框在 Hug / Fill 模式下变为只读（灰色）

---

## 6. 对齐网格（Alignment Grid）

3×3 点阵，代表 `align-items` × `justify-content` 的组合。

### 6.1 映射关系

以 **Horizontal（row）** 方向为例：

|  | justify-content: flex-start | center | flex-end |
|---|---|---|---|
| **align-items: flex-start** | `●` 左上 | 上中 | 右上 |
| **align-items: center** | 左中 | 居中 | 右中 |
| **align-items: flex-end** | 左下 | 下中 | 右下 |

**Vertical（column）** 方向时，`justify-content` 控制纵轴，`align-items` 控制横轴，3×3 视觉与行为互换（行 = justify，列 = align）。

**Grid** 模式时映射为 `justify-items` × `align-items`。

### 6.2 视觉规格

- 容器：`72×72px`，背景 `#f5f5f5`，`border-radius: 8px`
- 每个点：8×8px 圆形，默认色 `#d4d4d4`
- 当前选中点：实心，`color: #3b82f6`
- hover 点：`color: #a0a0a0`
- 点击任意点立即 commit `align-items` + `justify-content`

---

## 7. Gap

```
≡̄ [ 5 ] [▾]   ↕↕
```

| 元素 | 说明 |
|------|------|
| `≡̄` 图标 | 14×14px，gap 视觉图标，`color: #7D7D7D` |
| Gap 数值输入 | 整数 px ≥ 0；步进 ±1（Shift ±10）；blur/Enter commit |

- `gap: Xpx` 直接写入，立即应用

---

## 8. Padding 行

```
|◫| [ 0 ]      ≡̄ [ 0 ]      [□]
```

| 元素 | 说明 |
|------|------|
| `|◫|` 图标 + 输入框 | 水平 padding（左右相等时显示单值；`padding-left = padding-right`） |
| `≡̄` 图标 + 输入框 | 垂直 padding（上下相等时显示单值；`padding-top = padding-bottom`） |
| `[□]` 按钮 | 切换 padding 输入模式（见下） |

### 8.1 Padding 输入模式

`[□]` 按钮切换：

**模式 A：统一（水平 + 垂直各一个值）**（默认，如截图所示）
```
|◫| [ 0 ]   ≡̄ [ 0 ]   [□]
```
- `|◫|` 值写入 `padding-left` 和 `padding-right`（相同值）
- `≡̄` 值写入 `padding-top` 和 `padding-bottom`（相同值）

**模式 B：四边独立**
```
⊤ [ 0 ]   ⊣ [ 0 ]
⊥ [ 0 ]   ⊢ [ 0 ]   [□]
```
- 展开为 2×2 网格，与 Stroke section custom 模式展开区一致
- 四边分别写入 `padding-top / right / bottom / left`

- `[□]` 按钮激活态（四边独立模式）时图标高亮（`color: #3b82f6`）

---

## 9. Clip Content

```
[ ] Clip content
```

- 复选框 + 标签，`border-radius: 4px`，尺寸 `14×14px`
- 勾选：写入 `overflow: hidden`
- 取消：写入 `overflow: visible`（或 `removeProperty('overflow')`）
- 初始值从 `computedStyle.overflow` 读取（`hidden` → 勾选，其余 → 不勾选）

---

## 10. CSS 输出汇总

| 操作 | CSS |
|------|-----|
| 开启 auto layout（Horizontal） | `display: flex; flex-direction: row` |
| 开启 auto layout（Vertical） | `display: flex; flex-direction: column` |
| 关闭 auto layout | `display: block`；移除 `flex-direction / justify-content / align-items / gap / flex-wrap` |
| W sizing = Fixed | `width: Xpx` |
| W sizing = Hug | `width: fit-content` |
| W sizing = Fill | `width: 100%` |
| Alignment grid | `align-items: <value>; justify-content: <value>` |
| Gap | `gap: Xpx` |
| Padding（统一）| `padding-top: Ypx; padding-bottom: Ypx; padding-left: Xpx; padding-right: Xpx` |
| Padding（四边独立）| `padding-top/right/bottom/left: 各自值` |
| Clip content ON | `overflow: hidden` |
| Clip content OFF | `overflow: visible` |

---

## 11. 实现思路

### 11.1 Auto Layout 状态检测

检测当前元素是否开启 auto layout，直接读取 `computedStyle.display`：

```js
const autoLayoutEnabled = ['flex', 'inline-flex', 'grid', 'inline-grid']
  .includes(computedStyle.display);
```

读取模式：`computedStyle.flexDirection === 'column' ? 'vertical' : 'horizontal'`。

**开启 auto layout**：写入 `display: flex`，同时补写 `flex-direction: row`（默认 Horizontal）。

**关闭 auto layout**：写入 `display: block`，并依次 `removeProperty` 清除 `flex-direction / align-items / justify-content / gap / flex-wrap`。注意不要清除 `width / height / padding / overflow`，这些属性在两种状态下都有意义。

---

### 11.2 Sizing 模式检测（最复杂的部分）

`computedStyle.width` 永远返回计算后的像素值（如 `"120px"`），无法区分 Fixed / Hug / Fill。必须检查 **inline style**（`element.style.width`）：

```js
function detectSizingMode(element, axis) {
  const inlineVal = axis === 'w' ? element.style.width : element.style.height;
  if (inlineVal === 'fit-content') return 'hug';
  if (inlineVal === '100%')        return 'fill';
  // flex: 1 也视为 Fill（在 flex 子元素场景）
  if (axis === 'w' && element.style.flex === '1 1 0%') return 'fill';
  return 'fixed'; // 有具体 px 值，或无 inline style
}
```

**显示值**：始终读 `computedStyle.width/height`（实际渲染像素），与 sizing 模式无关。Hug / Fill 时数值框只读，但仍显示实际宽高，让用户知道当前渲染尺寸。

**写入**：
- Fixed → `element.style.width = Xpx`
- Hug → `element.style.width = 'fit-content'`
- Fill → `element.style.width = '100%'`（若父容器是 flex，可选改写为 `flex: 1 1 0%`；本期统一用 `100%` 保持简单）

---

### 11.3 Alignment Grid 的方向感知映射

3×3 点阵的行列含义随 `flex-direction` 变化：

```
flex-direction: row（Horizontal）
  列 (col 0/1/2) → justify-content: flex-start / center / flex-end  （水平轴）
  行 (row 0/1/2) → align-items:     flex-start / center / flex-end  （垂直轴）

flex-direction: column（Vertical）
  行 (row 0/1/2) → justify-content: flex-start / center / flex-end  （垂直轴）
  列 (col 0/1/2) → align-items:     flex-start / center / flex-end  （水平轴）
```

映射函数：

```js
const ALIGN_VALUES = ['flex-start', 'center', 'flex-end'];

function gridToCSS(row, col, direction) {
  return direction === 'row'
    ? { alignItems: ALIGN_VALUES[row], justifyContent: ALIGN_VALUES[col] }
    : { alignItems: ALIGN_VALUES[col], justifyContent: ALIGN_VALUES[row] };
}

function cssToGrid(alignItems, justifyContent, direction) {
  const ai = ALIGN_VALUES.indexOf(alignItems) ?? 0;   // 未识别值降级到 0
  const jc = ALIGN_VALUES.indexOf(justifyContent) ?? 0;
  return direction === 'row'
    ? { row: ai, col: jc }
    : { row: jc, col: ai };
}
```

**模式切换时的点阵更新**：Horizontal → Vertical 切换时，`alignItems` 和 `justifyContent` 的 CSS 值不变，只是它们控制的视觉轴互换了，所以点阵高亮的格子位置会跳变——这是正确行为，无需特殊处理。

**未识别的 justifyContent 值**（如 `space-between`）：点阵不高亮任何格子，全部点显示默认色。后续若加 Gap 分布模式，需额外处理。

---

### 11.4 Padding Combined 模式的初始化

统一模式下，`|◫|` 显示水平 padding，`≡̄` 显示垂直 padding：

```js
// 初始化：从 computedStyle 读四边
const pt = parseFloat(computedStyle.paddingTop);
const pr = parseFloat(computedStyle.paddingRight);
const pb = parseFloat(computedStyle.paddingBottom);
const pl = parseFloat(computedStyle.paddingLeft);

// 判断是否对称
const isSymmetricH = pl === pr;
const isSymmetricV = pt === pb;

// Combined 模式显示值：取左/上的值（不做平均，避免奇数值出现小数）
const displayH = pl;
const displayV = pt;
```

当用户在 Combined 模式修改 `|◫|` 时，同时写 `padding-left` 和 `padding-right` 为相同值；修改 `≡̄` 时写 `padding-top` 和 `padding-bottom`。

切换到 Individual 模式后，四个输入框各自独立，不会因为"不对称"而强制重置，保留上次的各边值。

---

### 11.5 状态来源与快照同步

Layout section 的状态比 Fill / Stroke / Effects 更简单——没有"用户自建的层数组"，所有字段都是元素 CSS 属性的直接映射。因此：

- **不需要 pending signature 保护**：Layout 写入后触发的快照回流，直接用新快照更新 UI 即可（UI 值与写入值完全一致，不会造成视觉抖动）
- **例外**：Sizing 模式（Fixed/Hug/Fill）不能从 computedStyle 还原，需在本地状态中保留，不随快照刷新而重置

```js
// 快照刷新时，只更新可从 computedStyle 读取的字段
// sizingModeW / sizingModeH 保持本地状态，不覆盖
function syncFromSnapshot(snapshot) {
  setWidth(parseFloat(snapshot.layout.width));
  setHeight(parseFloat(snapshot.layout.height));
  setAlignItems(snapshot.layout.alignItems);
  setJustifyContent(snapshot.layout.justifyContent);
  setGap(parseFloat(snapshot.layout.gap) || 0);
  setPadding({ top: ..., right: ..., bottom: ..., left: ... });
  setClipContent(snapshot.layout.overflow === 'hidden');
  // sizingModeW / sizingModeH 不在这里更新
}
```

---

## 12. 数据模型（仅本地状态，不持久化）

```js
// Layout section 内部状态（Panel 组件本地）
{
  // 通用
  autoLayoutEnabled: boolean;   // display === 'flex' || display === 'grid'

  // No auto layout
  width: string;                // computedStyle.width
  height: string;               // computedStyle.height

  // Auto layout
  mode: 'horizontal' | 'vertical' | 'wrap' | 'grid';
  wSizing: 'fixed' | 'hug' | 'fill';
  hSizing: 'fixed' | 'hug' | 'fill';
  wValue: number;
  hValue: number;
  alignItems: string;           // flex-start / center / flex-end
  justifyContent: string;       // flex-start / center / flex-end

  gap: number;

  paddingMode: 'combined' | 'individual';
  paddingH: number;             // combined 模式的水平 padding
  paddingV: number;             // combined 模式的垂直 padding
  paddingTop: number;
  paddingRight: number;
  paddingBottom: number;
  paddingLeft: number;

  clipContent: boolean;
}
```

---

## 13. 涉及改动

### `Panel.jsx`

- 替换现有 `LayoutSection.jsx` 为新 `LayoutSection` 组件
- 新增 `AutoLayoutControls` 子组件（模式选择 + 尺寸行 + 对齐 + Gap + Padding + Clip）
- 新增 `AlignmentGrid` 子组件（3×3 点阵）
- 复用 `SizingModeDropdown`（W/H 的 Fixed/Hug/Fill 选择）

### `useStyles.js`

- 新增 `applyLayout(state, element)` 方法，统一处理所有 Layout CSS 写入
- 初始化时从 snapshot 反解 `autoLayoutEnabled`、`mode`、`wSizing/hSizing`、对齐、gap、padding、clip

### `styles.css`

新增样式类：

| 类名 | 用途 |
|------|------|
| `.floating-inspector-layout-toggle` | Header 右侧 toggle 按钮；`.is-active` 为蓝色 |
| `.floating-inspector-layout-wh` | W/H 输入行容器 |
| `.floating-inspector-layout-sizing` | 每个 W/H 的输入框 + sizing 下拉组合 |
| `.floating-inspector-mode-group` | 2 个模式按钮的分组容器 |
| `.floating-inspector-mode-btn` | 单个模式按钮；`.is-selected` 为选中态 |
| `.floating-inspector-align-grid` | 3×3 对齐点阵容器 |
| `.floating-inspector-align-dot` | 单个对齐点；`.is-active` 为蓝色选中 |
| `.floating-inspector-gap-row` | Gap 行 flex 容器 |
| `.floating-inspector-padding-row` | Padding 行 flex 容器 |
| `.floating-inspector-padding-grid` | 四边独立模式 2×2 网格 |
| `.floating-inspector-clip-row` | Clip content 行（checkbox + label）|

---

## 14. 验收标准

### 状态切换

- [ ] 选中 `display: block/inline/inline-block` 的元素 → 显示 "Layout" 状态，仅 W/H
- [ ] 选中 `display: flex/grid` 的元素 → 显示 "Auto layout" 状态，toggle 按钮蓝色
- [ ] 点击 toggle 开启 auto layout → `display: flex`，UI 切换到 Auto layout 状态
- [ ] 点击蓝色 toggle 关闭 auto layout → `display: block`，UI 收起回 Layout 状态

### No Auto Layout

- [ ] W / H 输入框正确显示 computedStyle 值
- [ ] 修改 W / H 立即写入 inline style

### 模式选择

- [ ] 2 个按钮互斥选中，选中态视觉正确
- [ ] Horizontal → `display: flex; flex-direction: row`
- [ ] Vertical → `display: flex; flex-direction: column`

### 尺寸行

- [ ] W / H 数值输入正常编辑
- [ ] Fixed / Hug / Fill 下拉可切换
- [ ] Hug / Fill 时数值框变只读

### 对齐网格

- [ ] 3×3 点阵正确渲染，当前对齐值对应的点高亮
- [ ] 点击任意点立即写入 `align-items` + `justify-content`
- [ ] Horizontal / Vertical 方向切换时，点阵映射关系正确

### Gap

- [ ] Gap 数值输入正常编辑，blur/Enter commit，立即写入 `gap: Xpx`

### Padding

- [ ] 统一模式：`|◫|` 修改同时写 left/right；`≡̄` 修改同时写 top/bottom
- [ ] `[□]` 按钮切换到四边独立模式，展开 2×2 输入网格
- [ ] 切换回统一模式时收起网格
- [ ] 各输入框 blur/Enter commit，立即应用

### Clip content

- [ ] 勾选写入 `overflow: hidden`，取消写入 `overflow: visible`
- [ ] 初始值从 computedStyle 正确读取

---

## 15. 不在本次范围内

- Wrap 模式（`flex-wrap: wrap`）
- Grid 模式（`display: grid` 及相关属性）
- 锁定宽高比例
- Gap 分布模式（Space between / around / evenly）
- Row gap / Column gap 独立控制
- `flex-grow / flex-shrink / flex-basis`（子元素 flex 属性）
- `writing-mode`（竖排文本）
- 响应式断点切换
- 撤销 / 重做
