# Fill Section 多层颜色规范

> 项目：Web UI Browser MCP — Floating Inspector Panel
> 组件：Panel.jsx → 新独立 Fill Section
> 日期：2026-04-08
> 状态：InReview（实现已基本完成，等待体验复核）

---

## 1. 旧版现状（实现前）

Fill 当前属于 "Fill & Stroke" section，只支持单一 `background-color`：

```jsx
// Panel.jsx
<Section title="Fill & Stroke">
  <ColorField
    label="Fill"
    value={snapshot.fill.backgroundColor}   // 单值字符串
    onCommit={(v) => onCommitStyle("background-color", v)}
  />
  <ColorField label="Border" ... />
  <SelectField label="Style" ... />
</Section>
```

数据来自 `useStyles.js`：
```js
fill: {
  backgroundColor: readValue(computedStyle, inlineStyle, "background-color"),
}
```

---

## 2. 目标结构

将 Fill 从 "Fill & Stroke" 中拆出，成为独立 section，支持多层颜色叠加。"Fill & Stroke" 改名为 "Stroke"，仅保留 border 相关字段。

### 整体布局

```
Fill                                   [+]
┌──────────────────────────────────────┐
│ □  D9D9D9    100       👁   −       │  ← 填充层（可多行）
└──────────────────────────────────────┘
```

空列表时 Fill section 进入折叠态，只显示 header 行和右侧 `+` 按钮；当前折叠态 `min-height: 46px`，section 内部 title 与顶部/底部间距均为 16px。

悬浮面板当前整体宽度为 260px；所有 section 使用 `padding: 16px 16px 16px`，即 title 到 section 顶部 16px、最后一个 cell 到 section 底部 16px。

---

## 3. Section Header

| 元素 | 位置 | 说明 |
|------|------|------|
| "Fill" 标题 | 左侧 | 与其他 section header 样式一致 |
| "+" 按钮 | 右侧最末 | 点击添加新填充层 |

### "+" 添加按钮
- 点击在列表**末尾**追加一个新填充层
- 新层默认值：`#FFFFFF`，Alpha = `100`，visible = `true`
- 每次添加后，新层出现在列表底部
- 按钮尺寸：24×24px
- 图标尺寸：24×24px，使用 `add.svg` 的内联 SVG
- 按钮相对 Fill section 右侧边缘向右偏移 6px

---

## 4. 填充层行（Fill Layer Row）

每一层从左到右：

```
[左侧间隙内 ≡] [色块 + hex输入框 + alpha输入框]  [eye]  [−]
```

多层时，Fill layer row 之间的纵向间距为 8px，与 Typography section 普通 field 之间的间距一致。

### 4.1 色块（Swatch）

- 尺寸：12×12px，`border-radius: 2px`，`border: 1px solid rgba(0,0,0,0.12)`
- 色块按钮位于颜色输入 cell 内部，与普通 ColorField 的色块位置一致
- 颜色输入 cell 左边缘与其他普通 cell 对齐，不被 drag handle 顶右
- 显示当前层的颜色（含透明度效果：若 alpha < 100，底部叠加棋盘格）
- 点击 → 打开 Color Picker 弹窗（参考 `color-picker-popup.md`），弹窗操作只影响本层
- **隐藏态**：颜色输入 cell 变为半透明（`opacity: 0.5`）

### 4.2 Hex 输入框

- 显示当前颜色的 6 位 hex 值，不含 `#`（与 ColorField 现有行为一致）
- 样式：复用 `.floating-inspector-color-hex-input` 现有样式
- 输入时 normalize，blur/Enter 时 commit 本层颜色

### 4.3 Alpha 输入框

- 显示 0–100 整数，不显示 `%` 后缀，保持与其他 section 的颜色选择 cell 一致
- 样式：复用 `.floating-inspector-alpha-input` 现有样式
- 输入时 normalize，blur/Enter 时 commit

### 4.4 整行 focus 态

Hex 或 Alpha 输入框获得焦点时，**整行的输入区域容器**（包含色块 + hex + divider + alpha）出现 `inset 0 0 0 1px #E2E2E2`，各子输入框本身不显示独立边框。行为与现有 ColorField 颜色 cell 一致。

### 4.5 可见性切换（👁 图标）

- 按钮尺寸：24×24px
- 图标尺寸：24×24px；可见态使用 `eye.svg` 的内联 SVG，隐藏态使用 `close eye.svg` 的内联 SVG
- **可见态**：`color: #18181b`
- **隐藏态**：眼睛按钮仍为黑色 `#18181b`、`opacity: 1`；颜色输入 cell 变为半透明（`opacity: 0.5`）
- hover：按钮背景显示灰色 `#f5f5f5`
- 与颜色选择 cell 之间的间距为 8px
- 点击切换 visible 状态
- 隐藏的层不从列表移除，但该层颜色**不计入 CSS 输出**

### 4.6 删除按钮（−）

- 按钮尺寸：24×24px
- 图标尺寸：24×24px，使用 `Minus sign.svg` 的内联 SVG
- 默认与 hover 图标颜色均为 `#18181b`
- hover：按钮背景显示灰色 `#f5f5f5`
- 按钮相对右侧边缘向右偏移 6px，与眼睛按钮之间间距为 4px
- 删除按钮不受隐藏态 opacity 影响
- 点击移除本层，列表中该行消失
- 若列表已为空（删除最后一层），保留空列表状态（不自动添加）

### 4.7 拖拽排序（Drag Handle）

- 位置：颜色输入 cell 左侧的剩余间隙内，不占用行内 flex 宽度
- 图标：三条横杠，8×12px，`color: #7D7D7D`，视觉上向左偏移 3px
- 默认不可见（`opacity: 0`），鼠标悬停整行时显示（`opacity: 1`）；隐藏态行同样默认不可见，只在 hover 时出现
- 鼠标悬停 handle 时 `cursor: grab`，按下拖拽时 `cursor: grabbing`

**拖拽交互流程：**

1. **按下** handle → 进入拖拽态：
   - 被拖拽的行不实时移动，不使用 `transform` 跟随鼠标
   - Fill section 高度在拖拽过程中保持不变
   - 不创建单独 ghost 占位行；其余行保持当前位置，插入位置由 drop line 表示

2. **拖拽中** → 根据鼠标位置，在最近的间隙处显示黑色插入线（`1px`、`#18181b`），指示放下后的目标位置。插入线为绝对定位 overlay，不参与列表布局；宽度覆盖整个 section，左右没有空白

3. **释放** → 将拖拽行插入到插入线位置，立即重排 `fillLayers` 数组，触发 CSS 重新输出

4. **取消**（Escape 键）→ 恢复原始顺序，取消拖拽

**约束：**
- 仅支持垂直方向拖拽，水平方向不响应
- 拖拽范围限制在 Fill section 列表内，不可拖出
- 仅有 1 层时，handle 仍显示但拖拽无实际效果（不报错）

---

## 5. 层叠顺序

- 列表中**靠上的行 = CSS 中靠前的层**（视觉上叠在上方）
- 通过拖拽 handle 调整行顺序，CSS 输出随之同步更新

---

## 6. CSS 输出

### 单层（最常见场景）
```css
background-color: #D9D9D9;
/* 或含透明度时 */
background-color: rgba(217, 217, 217, 0.5);
```

### 多层
CSS `background-color` 不支持多值，多层时切换到 `background` shorthand，每层用 `linear-gradient` 表示纯色：

```css
/* 两层示例：红色 50% 透明叠加灰色 */
background:
  linear-gradient(rgba(255,0,0,0.5), rgba(255,0,0,0.5)),
  linear-gradient(#D9D9D9, #D9D9D9);
```

- 隐藏的层（`visible: false`）不参与 CSS 输出
- 若所有层均隐藏，移除 `background` / `background-color` 属性（`removeProperty`）
- 单层时优先使用 `background-color`，多层时改用 `background`

---

## 7. 数据模型

Fill section 的状态存储在组件本地（Panel 内），不依赖 snapshot 的单值字符串：

```js
// 每个填充层
type FillLayer = {
  id: string;       // 唯一标识，用于 key
  hex: string;      // "#D9D9D9"
  alpha: number;    // 0–100
  visible: boolean;
}

// section 状态
const [fillLayers, setFillLayers] = useState<FillLayer[]>(() =>
  initFillLayersFromSnapshot(snapshot.fill.backgroundColor, snapshot.fill.background)
);
```

### 初始化
`initFillLayersFromSnapshot(backgroundColor, background)` 会优先尝试把由 Fill 写出的 `background` 多层 `linear-gradient(...)` 解析回多个 layer；若无法解析，再将读到的单值 `background-color` 转为一个初始层：
- 若值存在且非 transparent → 一个 `visible: true` 的层
- 若值为 transparent 或空 → 空数组（无层）

### 同步
当前代码会在 `selectedElement` 变化时根据 `snapshot.fill.backgroundColor` / `snapshot.fill.background` 重新 init，并同时关闭当前 layer picker、清空拖拽状态。

同一选中元素上的后续背景快照变化也会同步到 `fillLayers`，但仅在没有打开 layer picker、没有拖拽排序、且新快照与当前 layer 序列确实不一致时执行。Fill 自己刚写入样式后的快照回流用 pending signature 保护，避免被旧快照重置、打断添加/删除/隐藏/拖拽等交互。

---

## 8. 涉及改动

### `Panel.jsx`
- 将 `<Section title="Fill & Stroke">` 拆分为两个 section：
  - `<Section title="Fill">` → 新多层 Fill section
  - `<Section title="Stroke">` → 保留 border color + border style
- 新增 `FillSection` 组件，管理 `fillLayers` 数组状态
- 新增 `FillLayerRow` 组件，渲染单层行
- 复用 `ColorInputCell` 渲染颜色选择 cell，普通 ColorField 与 Fill layer 使用同一个 cell 组件
- 复用 `ColorPickerPopup`（来自 `color-picker-popup.md`）作为色块点击弹窗

### `useStyles.js`
- `TYPOGRAPHY_STYLE_PROPS` 不变（fill 不属于 typography）
- 当前由 `applyFill(layers)` 专用方法写入 Fill 样式，防止 `background` 和 `background-color` 互相干扰
- 单层时清除 `background` 并写入 `background-color`；多层时清除 `background-color` 并写入 `background`；所有层隐藏时两者都清除

### `styles.css`
新增样式类：
- `.floating-inspector-fill-section.is-empty`：空列表折叠态（当前 `min-height: 46px`）
- `.floating-inspector-fill-header`：section header 布局（title + +按钮）
- `.floating-inspector-fill-layer`：单层行容器
- `.floating-inspector-fill-layer.is-hidden`：隐藏态，仅颜色输入 cell 半透明
- `.floating-inspector-fill-drop-line`：黑色绝对定位插入线，不占布局高度
- `.floating-inspector-fill-handle`：三条横杠拖拽图标按钮（默认 opacity 0，行 hover 时显示）
- `.floating-inspector-fill-add`：+ 按钮
- `.floating-inspector-fill-remove`：− 按钮
- `.floating-inspector-fill-eye`：眼睛图标按钮
- `.floating-inspector-color-input`：共享颜色选择 cell，Fill row 通过 `.floating-inspector-fill-layer > .floating-inspector-color-input` 适配行内 flex 宽度
- `.floating-inspector-color-hex-input` / `.floating-inspector-alpha-input`：使用百分比宽度，适配普通 section 与 Fill section 的不同可用宽度

---

## 9. 验收标准

### Section 结构
- [x] Fill 成为独立 section，不再与 Stroke 合并
- [x] Fill 空列表时为折叠态，只保留 header 和 `+` 按钮；当前 `min-height: 46px`
- [x] `+` 左侧不显示预留图标按钮
- [x] Stroke section 保留 border color / border style，行为不变

### 添加 / 删除
- [x] 点击 "+" 在末尾追加白色 100% 可见层
- [x] 点击 "−" 移除对应层
- [x] 删除最后一层后列表为空，不自动补充

### 可见性
- [x] 点击眼睛图标切换 visible 状态
- [x] 眼睛图标使用 outline 风格
- [x] 隐藏层颜色输入 cell 半透明，眼睛图标变为隐藏态颜色
- [x] 减号按钮不受隐藏态 opacity 影响
- [x] 隐藏层不计入 CSS 输出

### CSS 输出
- [x] 单层输出 `background-color`
- [x] 多层输出 `background` shorthand，顺序与列表一致
- [x] 所有层隐藏时移除 background 相关属性

### 交互
- [x] 点击色块打开 ColorPickerPopup，仅影响当前层
- [x] 色块显示在颜色输入 cell 内部，和普通 ColorField 行为一致
- [x] Fill 与普通 ColorField 复用同一个 `ColorInputCell`
- [x] 颜色输入 cell 左侧与普通 cell 对齐，不被拖拽 handle 顶右
- [x] Hex / Alpha 输入框使用百分比宽度，适配 Fill row 的横向空间
- [x] Hex / Alpha 输入框 focus 态：整行容器内描边，子输入框无独立边框
- [x] 初始化时正确读取元素当前 background-color 为第一层

### 拖拽排序
- [x] Drag handle 默认隐藏，行 hover 时显示
- [x] Drag handle 显示在颜色输入 cell 左侧剩余间隙中，不占用行内宽度
- [x] 按下 handle 后行不实时移动，Fill section 高度不变化
- [x] 拖拽中只显示黑色插入线指示目标位置
- [x] 插入线为 overlay，不占布局高度，宽度覆盖整个 section
- [x] 释放后数组重排，CSS 立即重新输出
- [x] Escape 取消拖拽，恢复原始顺序
- [x] 仅有 1 层时拖拽不报错
