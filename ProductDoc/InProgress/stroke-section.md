# Stroke Section 多层描边规范

> 项目：Web UI Browser MCP — Floating Inspector Panel
> 组件：Panel.jsx → 独立 Stroke Section（替换现有 "Stroke" 单行）
> 日期：2026-04-09
> 状态：InProgress

---

## 1. 旧版现状（实现前）

Stroke 当前属于 "Fill & Stroke" section（已被 fill-section 拆分后改名为 "Stroke"），只支持单一 `border-color` + `border-style`：

```jsx
<Section title="Stroke">
  <ColorField
    label="Border"
    value={snapshot.stroke.borderColor}
    onCommit={(v) => onCommitStyle("border-color", v)}
  />
  <SelectField label="Style" ... />
</Section>
```

---

## 2. 目标结构

将 Stroke section 改造为支持多层描边，结构对齐 Fill section 的交互模式，同时新增描边位置（Center / Inside / Outside）、每层独立粗细控制、以及边侧选择（All / Top / Bottom / Left / Right / Custom）。

### 整体布局（单层，All 模式）

```
Stroke                                       [+]
┌──────────────────────────────────────────────┐
│  □  000000          100       %   👁    −    │  ← 颜色行
│  [ Center ▾ ]   ≡ 1        ↕↕   □           │  ← 控制行（All 模式）
└──────────────────────────────────────────────┘
```

### 整体布局（Custom 模式展开）

```
Stroke                                       [+]
┌──────────────────────────────────────────────┐
│  □  000000          100       %   👁    −    │  ← 颜色行
│  [ Center ▾ ]   ≡ 1        ↕↕   ⊟           │  ← 控制行（Custom 模式，icon 变为 custom 态）
│  ⊢ 0          ⊤ 0                            │  ← 左 / 顶
│  ⊣ 0          ⊥ 1                            │  ← 右 / 底
└──────────────────────────────────────────────┘
```

空列表时 Stroke section 进入折叠态，只显示 header 行和右侧 `+` 按钮；折叠态 `min-height: 46px`。

---

## 3. Section Header

| 元素 | 位置 | 说明 |
|------|------|------|
| "Stroke" 标题 | 左侧 | 与其他 section header 样式一致 |
| `+` 按钮 | 右侧最末 | 点击添加新描边层 |

### "+" 添加按钮
- 点击在列表**末尾**追加一个新描边层
- 新层默认值：`#000000`，Alpha = `100`，visible = `true`，position = `center`，sidesMode = `all`，width = `1`
- 按钮尺寸：24×24px，与 Fill section 一致
- 按钮相对 Stroke section 右侧边缘向右偏移 6px

---

## 4. 描边层行布局

每一层由**颜色行**和**控制行**两行组成，始终成对出现。

多层时，相邻层对之间的纵向间距为 8px（与 Fill section 层间距一致）。

---

## 5. 颜色行

```
[色块]  [hex 输入框]  [alpha 输入框] [%]   [👁]  [−]
```

与 Fill section 的 `FillLayerRow` 颜色行完全一致，复用 `ColorInputCell`。

| 元素 | 说明 |
|------|------|
| 色块 | 12×12px，点击打开 ColorPickerPopup，仅影响本层 |
| Hex 输入框 | 6 位 hex，不含 `#` |
| Alpha 输入框 | 0–100 整数，不显示 `%` 后缀 |
| `%` 标签 | 静态文字 |
| 👁 可见性按钮 | 与 Fill layer 行为一致；隐藏时颜色输入 cell 半透明 |
| `−` 删除按钮 | 移除本层；右侧偏移 6px，不受隐藏态 opacity 影响 |

整行 Focus 态：与 Fill section 一致，颜色输入容器出现 `inset 0 0 0 1px #E2E2E2`。

---

## 6. 控制行

```
[ position ▾ ]   [≡ icon] [width]   [↕↕]   [sides icon]
```

| 控件 | 位置 | 说明 |
|------|------|------|
| Position 下拉 | 左侧 | Center / Inside / Outside，宽约 88px |
| 粗细图标 | 中间 | `≡`（三横线叠加，表示描边粗细），纯装饰图标，12×12px，`color: #7D7D7D` |
| Width 输入框 | 粗细图标右侧 | 整数，单位 px，`width: 48px`；当 sidesMode = `custom` 时此框变为只读（或隐藏），各方向有独立输入框 |
| `↕↕`（sliders）按钮 | 右侧次末 | 预留高级选项入口（当前不实现功能），24×24px |
| Sides 选择按钮 | 右侧最末 | 显示当前 sidesMode 对应图标，点击弹出选项菜单 |

### 6.1 Position 下拉

| 选项 | CSS 映射 |
|------|----------|
| Center | `border`（默认 CSS 描边行为） |
| Inside | `box-shadow: inset` |
| Outside | `box-shadow`（正向扩散） |

- 样式：与 Layout section 的 `SelectField` 下拉一致
- 宽度：约 88px，足以容纳"Outside"文字

### 6.2 Width 输入框

- 整数，最小值 0，无上限（实际显示限制即可）
- 按 `↑/↓` 步进 ±1（Shift + ↑/↓ 步进 ±10）
- blur / Enter 时 commit
- 与 `sides` 输入框使用相同的数值输入样式（`height: 24px`，`background: #f5f5f5`，`border-radius: 5px`，`font-size: 11px`，`text-align: center`，`border: 0`）

### 6.3 Sides 选择按钮

点击弹出悬浮下拉菜单：

```
┌───────────────────────┐
│  ✓  □  All            │
│     ⊤  Top            │
│     ⊥  Bottom         │
│     ⊢  Left           │
│     ⊣  Right          │
│  ─────────────────    │
│     ↕↕  Custom        │
└───────────────────────┘
```

| 选项 | 图标 | 说明 |
|------|------|------|
| All | 实线正方形 | 四边同等宽度，使用 width 输入框的值 |
| Top | 上边实线、其余虚线的正方形 | 仅顶边 |
| Bottom | 下边实线、其余虚线的正方形 | 仅底边 |
| Left | 左边实线、其余虚线的正方形 | 仅左边 |
| Right | 右边实线、其余虚线的正方形 | 仅右边 |
| Custom | `↕↕` sliders 图标 | 分隔线下方，四边独立宽度输入 |

- 菜单样式：深色背景 `#1a1a1a`，白色文字，`border-radius: 10px`，`box-shadow: 0 4px 16px rgba(0,0,0,0.24)`；与其他 Inspector 弹出菜单一致
- 当前选中项左侧显示 `✓`
- Sides 按钮本身：24×24px，显示当前选项对应图标；激活态（非 All）或 Custom 模式时按钮背景变为 `#e8f0fe`（蓝色浅色），图标颜色 `#3b82f6`

---

## 7. Custom 模式展开区域

当 sidesMode = `custom` 时，控制行下方展开一个 2×2 的输入网格：

```
┌──────────────────┬──────────────────┐
│  ⊢  [left  ]    │  ⊤  [top   ]    │
├──────────────────┼──────────────────┤
│  ⊣  [right ]    │  ⊥  [bottom]    │
└──────────────────┴──────────────────┘
```

- 每格由一个方向图标（14×14px，`color: #7D7D7D`）+ 数值输入框（flex: 1）组成
- 输入框样式与 width 输入框完全一致
- 各方向独立 commit，不联动
- 当 sidesMode 切换回非 Custom 时，自动收起此区域；Custom 的各方向值保留（不重置）
- 展开/收起动画：`max-height` 过渡，150ms ease

---

## 8. 拖拽排序（Drag Handle）

与 Fill section 的拖拽行为完全一致：

- Handle 位于颜色行左侧剩余间隙，默认 `opacity: 0`，鼠标 hover 整层时显示
- 拖拽粒度：以"层对"（颜色行 + 控制行）为整体单元拖拽，不可单独拖动颜色行或控制行
- 拖拽过程中显示黑色插入线（`1px #18181b`），覆盖整个 section 宽度
- 释放后重排 `strokeLayers` 数组，CSS 立即重新输出
- Escape 取消拖拽，恢复原始顺序

---

## 9. CSS 输出规则

### 9.1 sidesMode = `all`

| Position | 单层 CSS | 多层堆叠方式 |
|----------|----------|-------------|
| `center` | `border: Wpx solid color` | 仅第一个可见 center 层生效；后续 center 层用注释标注（CSS 限制）|
| `inside` | `box-shadow: inset 0 0 0 Wpx color` | 多个 inset shadow 逗号分隔；靠上的层 spread 更小（更靠内）|
| `outside` | `box-shadow: 0 0 0 Wpx color` | 多个 shadow 逗号分隔；靠上的层 spread 更小（更靠外）|

多层混合（inside + outside 同时存在）：`box-shadow` 将 inset 和非 inset 值合并为一条声明，逗号分隔。

多层中如有 center 层，`border` 与 `box-shadow` 同时写入，互不干扰。

**堆叠 spread 计算（outside 示例，从 layers[0] 到 layers[n-1]）：**

```
layer[0]: spread = W[0]
layer[1]: spread = W[0] + W[1]
layer[2]: spread = W[0] + W[1] + W[2]
...
```

inside 同理，inset spread 累加。

### 9.2 sidesMode = `top / bottom / left / right`

- 忽略 position，直接映射到对应 `border-{side}` 属性
- `border-top: Wpx solid color`（以 top 为例）
- 同一边多层：仅最靠上的可见层生效（CSS 单属性限制）

### 9.3 sidesMode = `custom`

- 四边分别读取 `customWidths.top/right/bottom/left`
- 若四边宽度和颜色均相同：输出 `border: Wpx solid color`（shorthand 优化）
- 否则输出四条独立声明：
  ```css
  border-top: T px solid color;
  border-right: R px solid color;
  border-bottom: B px solid color;
  border-left: L px solid color;
  ```
- Position 类型对 custom 模式同样忽略（个别边 box-shadow 模拟不可靠）

### 9.4 隐藏层

- `visible: false` 的层不参与任何 CSS 输出
- 若所有层均隐藏或列表为空：移除 `border`、`border-*`、`box-shadow` 相关属性（调用 `removeProperty`，注意不要清除非 Stroke 写入的 box-shadow）

### 9.5 与 box-shadow 共存

**重要**：Effects section 也可能写入 `box-shadow`。Stroke section 写入时需与 Effects 的 shadow 值合并，不可互相覆盖。合并策略：

- 从当前 `element.style.boxShadow` 读取已有值
- 过滤掉上次 Stroke 写入的标记值（通过在值末尾追加 `/* stroke */` 注释或用一个内部 map 追踪）
- 将新的 stroke box-shadow 值拼接后写回

---

## 10. 数据模型

```js
// 单描边层
type StrokeLayer = {
  id: string;
  hex: string;          // "#000000"
  alpha: number;        // 0-100
  visible: boolean;
  position: 'center' | 'inside' | 'outside';
  sidesMode: 'all' | 'top' | 'bottom' | 'left' | 'right' | 'custom';
  width: number;        // sidesMode = all/top/bottom/left/right 时使用
  customWidths: {       // sidesMode = custom 时使用
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
}

// Section 状态
const [strokeLayers, setStrokeLayers] = useState<StrokeLayer[]>(() =>
  initStrokeLayersFromSnapshot(snapshot.stroke)
);
```

### 初始化 `initStrokeLayersFromSnapshot`

从 snapshot 中读取现有 border/box-shadow 值，尝试反解为 StrokeLayer 数组：

1. 读取 `border` shorthand → 转为一个 `position: center, sidesMode: all` 层
2. 若 `border` 为空，读取 `border-top/right/bottom/left` → 转为一个 `sidesMode: custom` 层
3. 读取 `box-shadow` → 将 inset 值转为 `inside` 层，非 inset 值转为 `outside` 层；按 spread 从小到大排序
4. 若无法解析，返回空数组

### 同步策略

与 Fill section 一致：`selectedElement` 变化时重新初始化；同一元素的后续快照变化，在无 picker 打开、无拖拽进行时同步更新，并用 pending signature 防止自身写入触发的快照回流重置状态。

---

## 11. 涉及改动

### `Panel.jsx`

- 将现有 `<Section title="Stroke">` 替换为 `<StrokeSection>` 组件
- 新增 `StrokeSection` 组件，管理 `strokeLayers` 数组状态
- 新增 `StrokeLayerRow` 组件，渲染颜色行 + 控制行（含展开 custom 区域）
- 新增 `SidesMenu` 弹出菜单组件（或复用通用 DropdownMenu）
- 复用 `ColorInputCell` 渲染颜色行（与 Fill layer / 普通 ColorField 三者共用）
- 复用 `ColorPickerPopup` 作为色块弹窗

### `useStyles.js`

- 新增 `applyStroke(layers, element)` 方法
  - 计算并合并 `border`、`border-*`、`box-shadow`（需与 Effects shadow 合并）
  - 调用 `element.style.setProperty` / `element.style.removeProperty`
- 移除原有 `onCommitStyle("border-color", ...)` / `onCommitStyle("border-style", ...)` 调用路径

### `styles.css`

新增样式类：

| 类名 | 用途 |
|------|------|
| `.floating-inspector-stroke-section.is-empty` | 空列表折叠态 |
| `.floating-inspector-stroke-header` | Section header 布局 |
| `.floating-inspector-stroke-layer` | 单层容器（颜色行 + 控制行 + custom 展开区） |
| `.floating-inspector-stroke-layer.is-hidden` | 隐藏态：颜色输入 cell 半透明 |
| `.floating-inspector-stroke-controls` | 控制行 flex 容器 |
| `.floating-inspector-stroke-position` | Position 下拉 |
| `.floating-inspector-stroke-width` | 粗细图标 + width 输入框包装 |
| `.floating-inspector-stroke-sides-btn` | Sides 选择按钮；`.is-active` 为蓝色激活态 |
| `.floating-inspector-stroke-custom` | Custom 模式 2×2 展开区 |
| `.floating-inspector-stroke-custom-field` | Custom 展开区单个方向字段 |
| `.floating-inspector-stroke-drop-line` | 拖拽插入线（与 Fill 同款） |
| `.floating-inspector-stroke-handle` | 拖拽把手（默认隐藏，行 hover 时显示） |
| `.floating-inspector-sides-menu` | Sides 弹出菜单容器 |
| `.floating-inspector-sides-menu-item` | 菜单行；`.is-selected` 显示 ✓ |

---

## 12. 验收标准

### Section 结构

- [ ] Stroke 成为独立多层 section，支持添加任意层数
- [ ] 空列表时为折叠态，只保留 header 和 `+` 按钮
- [ ] `+` 添加按钮在末尾追加新层，默认黑色 / center / all / width=1
- [ ] `−` 删除按钮移除对应层；删除最后一层后列表为空，不自动补充

### 颜色行

- [ ] 色块点击打开 ColorPickerPopup，仅影响本层
- [ ] Hex / Alpha 输入正常编辑，blur/Enter commit
- [ ] 眼睛图标切换可见性；隐藏态颜色输入 cell 半透明，`−` 按钮不受影响
- [ ] 整行 focus 态：颜色输入容器内描边，子输入框无独立边框

### Position 下拉

- [ ] Center / Inside / Outside 可切换
- [ ] 切换后 CSS 输出立即更新到页面

### Width 输入框

- [ ] 整数输入，步进 ±1 / ±10（Shift）
- [ ] blur/Enter commit，立即应用到页面
- [ ] sidesMode = custom 时，主 width 输入框隐藏（或置灰），由 custom 区域接管

### Sides 选择

- [ ] 点击 Sides 按钮弹出菜单（All / Top / Bottom / Left / Right / Custom）
- [ ] 当前选中项有 ✓ 标记
- [ ] 切换 All/Top/Bottom/Left/Right 时，custom 展开区收起
- [ ] 切换至 Custom 时，展开 2×2 四边输入区域
- [ ] Sides 按钮在非 All / Custom 激活态下图标高亮（蓝色）

### Custom 展开区

- [ ] 四边宽度独立输入，各自 commit
- [ ] 切换回非 Custom 后展开区收起，自定义值保留
- [ ] 展开/收起有 150ms 动画

### CSS 输出

- [ ] center / all → `border: Wpx solid color`
- [ ] inside / all → `box-shadow: inset 0 0 0 Wpx color`
- [ ] outside / all → `box-shadow: 0 0 0 Wpx color`
- [ ] 多个 inside/outside 层：box-shadow 多值累加 spread，颜色正确分层显示
- [ ] 单边模式 → `border-{side}: Wpx solid color`
- [ ] custom 模式 → 四条 `border-*` 独立声明（或 shorthand 优化）
- [ ] 隐藏层不计入输出；所有层隐藏时清除相关属性
- [ ] Stroke 写入的 box-shadow 与 Effects section 的 box-shadow 共存，互不清除

### 拖拽排序

- [ ] Handle 默认隐藏，行 hover（颜色行或控制行均触发）时显示
- [ ] 以"层对"为单元拖拽，颜色行和控制行不分离
- [ ] 拖拽中显示插入线，不实时移动行
- [ ] 释放后重排数组，CSS 立即重新输出
- [ ] Escape 取消拖拽，恢复原始顺序

---

## 13. 不在本次范围内

- 描边虚线样式（`border-style: dashed / dotted`，可后续在 position 下拉旁增加 style 选择器）
- 描边圆角与元素圆角联动（`outline` 无法跟随 `border-radius`，outside 用 box-shadow 可自然跟随）
- 撤销 / 重做
- 多元素同时编辑
