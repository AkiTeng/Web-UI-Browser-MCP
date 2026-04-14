# Effects Section 多层效果规范

> 项目：Web UI Browser MCP — Floating Inspector Panel
> 组件：Panel.jsx → 独立 Effects Section（替换现有 Effects 单行）
> 日期：2026-04-09
> 状态：InProgress

---

## 1. 旧版现状（实现前）

Effects 当前仅支持 `box-shadow` 和 `opacity` 的简单字段展示，不支持多层、不支持独立可见性控制。

---

## 2. 支持的效果类型

本期只做以下四种：

| 图标 | 类型 | CSS 属性 |
|------|------|----------|
| 网格点阵（大）| Background blur | `backdrop-filter: blur(Rpx)` |
| 网格点阵（小）| Layer blur | `filter: blur(Rpx)` |
| 实线方块（阴影偏下）| Drop shadow | `box-shadow: X Y Blur Spread color` |
| 实线方块（内阴影）| Inner shadow | `box-shadow: inset X Y Blur Spread color` |

---

## 3. 整体布局

空列表时 Effects section 进入折叠态，只显示 header 行和右侧操作按钮；折叠态 `min-height: 46px`。

### 效果层行（常态）

```
Effects                                      [+]
┌──────────────────────────────────────────────┐
│  [icon]  [ Drop shadow       ▾ ]   👁    −   │
│  [icon]  [ Layer blur        ▾ ]   👁    −   │
└──────────────────────────────────────────────┘
```

多层时，相邻层之间纵向间距 8px。

### 点击行后弹出参数浮窗（Drop shadow 示例）

```
                  ┌─────────────────────────────┐
                  │  [□ 000000]  [25]  %        │
                  │  X [  0  ]   Y  [  4  ]     │
                  │  Blur [  4  ]  Spread [  0  ]│
                  └─────────────────────────────┘
Effects                                      [+]
┌──────────────────────────────────────────────┐
│  [icon]  [ Drop shadow       ▾ ]   👁    −   │
└──────────────────────────────────────────────┘
```

浮窗定位在触发行的**正上方**，右边缘与 panel 右边缘对齐；若上方空间不足，改为行正下方。

---

## 4. Section Header

| 元素 | 位置 | 说明 |
|------|------|------|
| "Effects" 标题 | 左侧 | 与其他 section header 样式一致 |
| `+` 按钮 | 右侧最末 | 点击添加新效果层 |

### "+" 添加按钮
- 点击在列表**末尾**追加一个新效果层
- 新层默认类型：`drop-shadow`，默认参数见 §7
- 按钮尺寸：24×24px，与 Fill / Stroke section 一致
- 按钮相对 Effects section 右侧边缘向右偏移 6px

---

## 5. 效果层行（主行）

```
[left icon]  [ type dropdown ▾ ]         [👁]  [−]
```

| 元素 | 说明 |
|------|------|
| 左侧图标 | 14×14px，显示当前效果类型对应图标（见 §2），`color: #7D7D7D` |
| Type 下拉 | 选择效果类型（Background blur / Layer blur / Drop shadow / Inner shadow），`flex: 1`，`max-width: ~160px` |
| 👁 可见性按钮 | 24×24px；隐藏态图标变为闭眼，行整体 `opacity: 0.5` |
| `−` 删除按钮 | 24×24px；右侧偏移 6px；不受隐藏态 opacity 影响 |

**浮窗触发**：点击行中除 type 下拉、👁、`−` 之外的任意区域，打开该层的参数浮窗。同一时刻只有一个参数浮窗存在；点击另一行时，关闭当前浮窗并打开新的。

**浮窗关闭**：点击浮窗和触发行以外的区域、或按 Escape。关闭时该次点击不触发其他 Inspector UI（与 ColorPickerPopup 关闭行为一致）。

**切换类型时**：type 下拉选择新类型后，若参数浮窗正在打开，浮窗内容即时切换为新类型参数；若参数结构不同（blur ↔ shadow），重置为新类型默认值。

---

## 6. 参数浮窗

浮窗通过 portal 渲染到 shadow root 顶层，避免被 panel 的 `overflow: hidden` 裁切。

### 6.0 浮窗视觉规格

| 属性 | 值 |
|------|----|
| 背景 | `#ffffff` |
| 圆角 | `10px` |
| 阴影 | `0 4px 16px rgba(0,0,0,0.12), 0 0 0 1px rgba(0,0,0,0.06)` |
| 内边距 | `10px 12px` |
| 宽度 | `220px` |
| `z-index` | `2147483647` |
| 入场动画 | `opacity 0→1` + `translateY 4px→0`，100ms ease |

### 6.1 Drop shadow / Inner shadow 浮窗

```
┌─────────────────────────────────────────┐
│  [□ 色块]  [hex 输入框]  [alpha]  %     │
│  X  [  0  ]    Y  [  4  ]              │
│  Blur  [  4  ]    Spread  [  0  ]      │
└─────────────────────────────────────────┘
```

| 字段 | 类型 | 默认值（Drop shadow） | 默认值（Inner shadow） |
|------|------|----------------------|----------------------|
| 颜色 hex | ColorInputCell | `#000000` | `#000000` |
| Alpha | 0–100 整数 | `25` | `25` |
| X offset | 整数 px（可负）| `0` | `0` |
| Y offset | 整数 px（可负）| `4` | `2` |
| Blur radius | 整数 px ≥ 0 | `4` | `4` |
| Spread | 整数 px（可负）| `0` | `0` |

- 颜色行复用 `ColorInputCell`，色块点击打开 `ColorPickerPopup`，两个浮窗可同时存在（参数浮窗 + ColorPickerPopup）
- X / Y / Blur / Spread 使用标准数值输入框（`height: 24px`，`background: #f5f5f5`，`border-radius: 5px`，`font-size: 11px`，`text-align: center`，`border: 0`）
- X / Y / Spread：步进 ±1（Shift ±10），允许负值
- Blur：步进 ±1（Shift ±10），最小值 0
- 各字段 blur / Enter 时 commit，立即应用到页面
- 字段标签（X、Y、Blur、Spread）：`font-size: 10px`，`color: #737373`，行内显示在输入框左侧

### 6.2 Background blur / Layer blur 浮窗

```
┌──────────────────────────────────────┐
│  Blur  [  4  ]                       │
└──────────────────────────────────────┘
```

| 字段 | 类型 | 默认值 |
|------|------|--------|
| Blur radius | 整数 px ≥ 0 | `4` |

- 步进 ±1（Shift ±10），最小值 0
- blur / Enter 时 commit

### 6.3 浮窗定位逻辑

1. 默认：触发行**正上方**，`bottom = 触发行 top - 8px`，右边缘与 panel 右边缘对齐
2. 若上方空间不足（距视口顶部 < 浮窗高度 + 8px）：改为行**正下方**，`top = 触发行 bottom + 8px`
3. 若左侧放不下（panel 左侧剩余空间 < 220px）：右边缘对齐 panel 右边缘（默认即是）
4. 浮窗不随 panel 滚动，相对 viewport 固定（`position: fixed`）

---

## 7. 默认参数汇总

| 类型 | 参数默认值 |
|------|-----------|
| Background blur | blur = 4 |
| Layer blur | blur = 4 |
| Drop shadow | hex=#000000, alpha=25, x=0, y=4, blur=4, spread=0 |
| Inner shadow | hex=#000000, alpha=25, x=0, y=2, blur=4, spread=0 |

---

## 8. CSS 输出规则

### 8.1 Drop shadow

```css
box-shadow: Xpx Ypx Bpx Spx rgba(r,g,b,a);
```

多个 Drop shadow 层（从 layers 顶部到底部）：

```css
box-shadow: X1 Y1 B1 S1 rgba1, X2 Y2 B2 S2 rgba2;
```

### 8.2 Inner shadow

```css
box-shadow: inset Xpx Ypx Bpx Spx rgba(r,g,b,a);
```

多个 Inner shadow 层同理，逗号分隔。

### 8.3 Drop shadow + Inner shadow 混合

inset 和非 inset 值可在同一 `box-shadow` 声明中共存，按层顺序排列：

```css
box-shadow: X1 Y1 B1 S1 rgba1, inset X2 Y2 B2 S2 rgba2;
```

### 8.4 Background blur

```css
backdrop-filter: blur(Rpx);
-webkit-backdrop-filter: blur(Rpx);
```

**多层限制**：CSS `backdrop-filter` 无法在视觉上堆叠多个独立 blur 层。当存在多个可见 Background blur 层时，取所有可见层 blur 值的**最大值**作为最终输出（而非累加），并在 UI 上对非第一层显示灰色 tooltip 提示"CSS 不支持多个背景模糊层"。

### 8.5 Layer blur

```css
filter: blur(Rpx);
```

**多层限制**：同 Background blur，取最大值。注意：若页面元素已有非 blur 的 `filter`（如 `brightness`、`contrast`），写入时需保留原有 filter 值，仅替换 `blur()` 部分。

### 8.6 与 Stroke section 的 box-shadow 共存

Effects（Drop / Inner shadow）和 Stroke（outside / inside 描边）都写入 `box-shadow`，需要合并，**互不清除**。合并策略与 Stroke spec §9.5 一致：

- 每次写入前读取 `element.style.boxShadow` 当前值
- 通过内部状态 map 追踪哪些值是 Effects 写入的（drop/inner shadow）、哪些是 Stroke 写入的
- 重新计算各自的值后合并为一条 `box-shadow` 声明写回

### 8.7 隐藏层

- `visible: false` 的层不计入任何 CSS 输出
- 若所有层均隐藏或列表为空：移除对应属性（`box-shadow`、`backdrop-filter`、`filter`），但仅移除 Effects 自己管理的部分，不清除 Stroke 的 box-shadow

---

## 9. 层叠顺序

- 列表靠上的层 = CSS 中靠前的值（视觉上优先）
- 拖拽排序（Drag Handle）行为与 Fill / Stroke section 完全一致：
  - Handle 位于左侧图标区域外的间隙，hover 时显示，默认隐藏
  - 以整层（主行 + 参数区）为单元拖拽
  - 拖拽中显示黑色插入线，不实时移动行
  - 释放后重排数组，CSS 立即重新输出
  - Escape 取消，恢复原始顺序

---

## 10. 数据模型

```js
// 单效果层
type EffectLayer = {
  id: string;
  type: 'background-blur' | 'layer-blur' | 'drop-shadow' | 'inner-shadow';
  visible: boolean;
  popupOpen: boolean;     // 参数浮窗是否打开，不影响 CSS 输出
  // blur 类型参数
  blur: number;           // 用于 background-blur / layer-blur
  // shadow 类型参数
  hex: string;            // "#000000"
  alpha: number;          // 0-100
  x: number;
  y: number;
  shadowBlur: number;
  spread: number;
}

// Section 状态
const [effectLayers, setEffectLayers] = useState<EffectLayer[]>(() =>
  initEffectLayersFromSnapshot(snapshot.effects)
);
```

### 初始化 `initEffectLayersFromSnapshot`

从 snapshot 读取现有属性，尝试反解为 EffectLayer 数组：

1. 读取 `box-shadow`：非 inset 值 → Drop shadow 层；inset 值 → Inner shadow 层（注意过滤 Stroke 写入的值：通过 spread 是否超出合理范围或内部 map 区分）
2. 读取 `backdrop-filter: blur()` → Background blur 层
3. 读取 `filter: blur()` → Layer blur 层（注意保留其他 filter 函数，只提取 blur 部分）
4. 若无法解析，返回空数组

### 同步策略

与 Fill / Stroke section 一致：`selectedElement` 变化时重新初始化；同一元素后续快照变化在无 picker 打开、无拖拽进行时同步，用 pending signature 防止自身写入触发的快照回流重置展开态和参数。

---

## 11. 涉及改动

### `Panel.jsx`

- 将现有 `<Section title="Effects">` 替换为 `<EffectsSection>` 组件
- 新增 `EffectsSection` 组件，管理 `effectLayers` 数组状态
- 新增 `EffectLayerRow` 组件，渲染主行 + 可展开参数区
- 复用 `ColorInputCell` / `ColorPickerPopup`（仅 shadow 类型使用）

### `useStyles.js`

- 新增 `applyEffects(layers, element)` 方法
  - 计算 `box-shadow`（需与 Stroke 合并，见 §8.6）
  - 计算 `backdrop-filter` / `-webkit-backdrop-filter`
  - 计算 `filter`（需保留非 blur 的 filter 函数）
- 移除原有 `onCommitStyle("box-shadow", ...)` / `onCommitStyle("opacity", ...)` 路径

### `styles.css`

新增样式类：

| 类名 | 用途 |
|------|------|
| `.floating-inspector-effects-section.is-empty` | 空列表折叠态 |
| `.floating-inspector-effects-header` | Section header 布局 |
| `.floating-inspector-effect-layer` | 单层行容器 |
| `.floating-inspector-effect-layer.is-hidden` | 隐藏态：行整体 `opacity: 0.5`，`−` 按钮除外 |
| `.floating-inspector-effect-row` | 效果层主行 flex 容器 |
| `.floating-inspector-effect-popup` | 参数浮窗容器（portal 挂载到 shadow root 顶层） |
| `.floating-inspector-effect-popup-row` | 浮窗内单行（颜色行 / x-y 行 / blur-spread 行） |
| `.floating-inspector-effect-popup-field` | 浮窗内单个字段（标签 + 输入框） |
| `.floating-inspector-effects-drop-line` | 拖拽插入线 |
| `.floating-inspector-effects-handle` | 拖拽把手（默认隐藏，hover 显示） |

---

## 12. 验收标准

### Section 结构

- [ ] Effects 成为独立多层 section，支持添加任意层数
- [ ] 空列表时折叠态，只保留 header 和操作按钮
- [ ] `+` 添加按钮追加默认 Drop shadow 层
- [ ] `−` 删除对应层；删除最后一层后列表为空，不自动补充

### 主行

- [ ] 左侧图标随类型变化（Background blur / Layer blur / Drop shadow / Inner shadow 各自图标）
- [ ] Type 下拉可切换四种类型；切换后参数区重置为新类型默认值
- [ ] 眼睛图标切换可见性；隐藏态行整体半透明，`−` 按钮不受影响
- [ ] 点击行（除 type 下拉、👁、`−` 之外）打开参数浮窗；再次点击同一行关闭浮窗
- [ ] 同一时刻只有一个参数浮窗存在；点击另一行时旧浮窗关闭、新浮窗打开
- [ ] 点击浮窗和触发行以外区域关闭浮窗，Escape 同样关闭
- [ ] 浮窗关闭时该次点击不触发其他 Inspector UI
- [ ] 浮窗入场动画：opacity + translateY，100ms
- [ ] 浮窗定位：默认行正上方，空间不足时改为正下方，右边缘对齐 panel 右边缘

### 参数浮窗 — Drop shadow / Inner shadow

- [ ] 颜色行正常编辑，色块打开 ColorPickerPopup 仅影响本层
- [ ] X / Y / Blur / Spread 输入框可编辑，步进 ±1 / ±10（Shift）
- [ ] X / Y / Spread 允许负值
- [ ] Blur 最小值 0
- [ ] 任意字段 blur/Enter 后立即应用到页面

### 参数浮窗 — Background blur / Layer blur

- [ ] Blur 输入框可编辑，步进 ±1 / ±10（Shift），最小值 0
- [ ] blur/Enter 后立即应用到页面
- [ ] 多个可见 Background blur / Layer blur 层时，取最大 blur 值输出，并在非第一层显示提示

### CSS 输出

- [ ] Drop shadow → `box-shadow: X Y Blur Spread color`（无 inset）
- [ ] Inner shadow → `box-shadow: inset X Y Blur Spread color`
- [ ] 多层 shadow 正确合并为一条 `box-shadow` 声明，逗号分隔
- [ ] Background blur → `backdrop-filter: blur(Rpx)`（含 -webkit- 前缀）
- [ ] Layer blur → `filter: blur(Rpx)`（保留其他 filter 函数）
- [ ] Effects 的 box-shadow 与 Stroke 的 box-shadow 共存，互不清除
- [ ] 隐藏层不计入输出；所有层隐藏时移除对应属性，不影响 Stroke 的 box-shadow

### 拖拽排序

- [ ] Handle 默认隐藏，hover 整层（包括展开参数区）时显示
- [ ] 以整层（主行 + 参数区）为单元拖拽
- [ ] 拖拽中显示插入线，不实时移动行
- [ ] 释放后重排数组，CSS 立即重新输出
- [ ] Escape 取消，恢复原始顺序

---

## 13. 不在本次范围内

- `opacity` 属性（可后续独立作为简单字段放在 Effects section 底部）
- 其他 filter 类型（brightness、contrast、saturate 等）
- 多个 Background blur / Layer blur 层的独立叠加（CSS 限制）
- 撤销 / 重做
- 多元素同时编辑
