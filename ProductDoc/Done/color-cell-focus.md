# Color Cell 选中态交互规范

> 项目：Web UI Browser MCP — Floating Inspector Panel
> 组件：`ColorInputCell`（`Panel.jsx` + `styles.css`），`ColorField` 仅负责 label 包装
> 日期：2026-04-07
> 状态：已实现（2026-04-07）

---

## 1. 问题描述

Color cell 当前有六个互相关联的视觉 bug：

### Bug A：选中时各输入框显示独立边框

当用户点击 hex 或 alpha 输入框时，`.floating-inspector-field input:focus` 规则给**每个子输入框单独加上** `box-shadow: 0 0 0 1px #3b82f6`（蓝色边框）。这与 Inspector 中其他 field（如 `TextField`、`SelectField`）的选中行为不一致——那些 field 是**整个 cell 出现一个蓝色 border**，而不是内部控件各自高亮。

具体来说：
- hex 输入框 focus → hex 输入框本身出现蓝框
- alpha 输入框 focus → alpha 输入框本身出现蓝框
- `.floating-inspector-color-input:focus-within` 虽然写了 `box-shadow: none`，但因优先级问题并不能完全覆盖子元素的独立 focus 规则

### Bug B：cell 高度与其他 field 不一致

| 元素 | 当前高度 |
|------|----------|
| `.floating-inspector-field input`（普通 TextField） | `26px` |
| `.floating-inspector-color-input`（颜色 cell 容器） | `24px` |

Color cell 整体比其他 field 矮 2px，在视觉上不对齐。

### Bug C：alpha 输入框左侧与分割线之间有多余间距

`.floating-inspector-color-input` 设置了统一的 `gap: 8px`，这个间距在 swatch → hex 之间是合理的，但在 divider → alpha 之间不应存在。分割线的语义是紧贴 alpha 区域的视觉边界，两者之间不应有空隙。

### Bug D：alpha 输入框右侧与 cell 右边缘之间有多余间距

`.floating-inspector-color-input` 有 `padding: 0 8px 0 5px`，右侧 8px padding 导致 alpha 输入框与 cell 右边缘之间出现空白，视觉上 alpha 区域没有贴边，内容没有充分利用 cell 空间。

### Bug E：hex 输入框与左侧色块之间有多余间距

`.floating-inspector-color-input` 的 `gap: 8px` 同样作用在 swatch → hex 之间，导致色块与 hex 输入框间距过大。色块作为 hex 值的直观预览，应靠近输入框左侧，但保留约 4px 小间距，避免两者贴死。

### Bug F：分割线高度未撑满 cell，颜色不对

`.floating-inspector-alpha-divider` 当前高度固定为 `14px`，比 cell 容器矮。分割线应该垂直撑满整个 cell 高度（即与 cell 等高）。另外，当前颜色是 `rgba(0, 0, 0, 0.12)`（半透明黑），应改为白色，作为 cell 背景色上的分界线。

---

## 2. 期望行为

### 2.1 选中态

当 hex 输入框 **或** alpha 输入框获得焦点时：

- **整个 `.floating-inspector-color-input` 容器**出现内描边，样式与当前颜色 cell focus 态一致：`box-shadow: inset 0 0 0 1px #E2E2E2`
- hex 输入框和 alpha 输入框**自身不显示任何 focus 边框**
- 两个输入框之间的 divider 和 swatch 不受影响，保持静止

失焦时（两个输入框都没有 focus）：

- 容器蓝色 border 消失，回到默认无边框状态
- 不得出现闪烁（hex blur → alpha focus 之间的瞬间不应触发 border 消失再出现）

### 2.2 高度对齐

- `.floating-inspector-color-input` 高度改为 `26px`，与 `.floating-inspector-field input` 一致
- 内部 swatch（12px）保持垂直居中，不需要修改其尺寸

### 2.3 cell 内部间距规则

| 区间 | 间距 |
|------|------|
| cell 左边缘 → swatch | 保持现有 `padding-left: 5px` |
| swatch → hex 输入框 | **4px**，保留小间距，避免色块与 hex 值贴死 |
| hex 输入框 → 分割线 | hex 使用百分比宽度，分割线贴靠 hex 右侧 |
| 分割线 → alpha 输入框 | **0**，两者紧贴 |
| alpha 输入框 → cell 右边缘 | **0**，alpha 使用百分比宽度，内容贴右侧边界（`padding-right: 0`） |

### 2.4 Hex 输入内容

- hex 输入框只显示并编辑 6 位十六进制字符，不显示 `#` 前缀
- 用户粘贴或输入 `#` 时，应被实时过滤，输入框内不保留 `#`
- 内部颜色提交格式保持不变：commit / compose 阶段仍使用标准 `#RRGGBB` 或 `rgba(...)`

### 2.5 分割线样式

- 分割线高度 = cell 高度（`26px`），垂直撑满整个 cell，不再是固定 `14px`
- 分割线颜色改为**白色**（`#ffffff`），在 `#f5f5f5` 的 cell 背景上作为视觉分界

### 2.6 其他交互保持不变

以下交互不在本需求范围内，实现时不得回归：

| 交互 | 当前行为（保留） |
|------|----------------|
| 点击 swatch（色块） | 打开系统 native color picker |
| hex 输入框 | 输入时 `normalizeHexDraft()` 实时格式化，blur/Enter 时 commit |
| alpha 输入框 | 输入时 `normalizeAlphaDraft()` 实时格式化，blur/Enter 时 commit |
| ArrowUp/Down | 无（Color field 不支持键盘步进，与 TextField 不同） |
| `isFocused` 状态 | 用于锁定外部 value 更新，不影响 CSS，保持现有逻辑 |
| Commit 时序 | blur 触发 commit，Enter 触发 commit 后 blur |
| 颜色合成 | `composeColorValue(hex, alpha)` 逻辑不变 |
| label 显示 | `hideLabel` prop 控制，不变 |

---

## 3. 当前代码结构（参考）

### JSX 结构

```jsx
// ColorField 包装 label，ColorInputCell 渲染真正可复用的颜色 cell：
<label className="floating-inspector-field">
  <span>Label</span>                          // 可选，hideLabel 时不渲染
  <div className="floating-inspector-color-row">
    <ColorInputCell value={value} onCommit={onCommit} />
  </div>
</label>

// ColorInputCell DOM：
<div className="floating-inspector-color-input">  // ← 接收 focus 内描边的容器
  <button className="floating-inspector-color-swatch-button">
    <span className="floating-inspector-color-swatch" />  // 色块预览
  </button>
  <input type="text" className="floating-inspector-color-hex-input" />   // hex
  <span className="floating-inspector-alpha-divider" />
  <input type="text" className="floating-inspector-alpha-input" />       // alpha
</div>
```

### 当前问题的 CSS 根源（`styles.css`）

```css
/* 问题 1：这条规则会命中 color cell 内的 hex/alpha input */
.floating-inspector-field input:focus {
  box-shadow: 0 0 0 1px #3b82f6;  /* ← 对 color cell 内两个 input 各自生效 */
}

/* 问题 2：这条 focus-within 优先级不够，无法覆盖上面的 :focus 规则 */
.floating-inspector-color-input:focus-within {
  box-shadow: none;  /* ← 当前意图是抑制容器的 focus ring，但问题在子级，不在容器 */
}

/* 问题 3：容器高度 24px，比普通 input 的 26px 矮 */
.floating-inspector-color-input {
  height: 24px;
}
```

---

## 4. 验收标准

### 高度与间距

- [x] Color cell 容器高度 = 26px，与 Inspector 中 TextField、SelectField 的 input/select 高度视觉一致
- [x] 分割线高度 = 26px（撑满 cell），不再是 14px
- [x] 分割线颜色 = `#ffffff`（白色）
- [x] swatch 与 hex 输入框之间保留 4px 小间距
- [x] 分割线与 alpha 输入框之间无间距（紧贴）
- [x] alpha 输入框右侧与 cell 右边缘之间无 padding（padding-right = 0）
- [x] cell 左边缘到 swatch 的左侧 padding 保持不变

### Hex 输入内容

- [x] hex 输入框不显示 `#` 前缀
- [x] 用户输入或粘贴 `#` 时，输入框不会保留该字符
- [x] 内部 commit / color picker / swatch 预览仍使用合法颜色值，不因隐藏 `#` 回归

### 输入宽度

- [x] hex 输入框使用百分比宽度，适配普通 section 与 Fill section 的不同可用宽度
- [x] alpha 输入框使用百分比宽度，适配普通 section 与 Fill section 的不同可用宽度

### 选中态 — 内描边位置

- [x] 点击 hex 输入框 → `.floating-inspector-color-input` 出现 `box-shadow: inset 0 0 0 1px #E2E2E2`
- [x] 点击 alpha 输入框 → `.floating-inspector-color-input` 出现 `box-shadow: inset 0 0 0 1px #E2E2E2`
- [x] hex 和 alpha 的 `<input>` 元素本身**不显示**任何 focus 边框或 outline

### 选中态 — 过渡

- [x] 从 hex 直接 Tab 到 alpha（或点击切换）时，内描边持续显示，不闪烁消失再出现
- [x] 点击 swatch 打开 `ColorPickerPopup` 时，color-input 容器不出现输入框 focus 内描边
- [x] 点击面板其他区域 blur 后，内描边完整消失

### 无回归

- [x] `TextField`、`SelectField` 的 focus 态不受影响（各自的蓝框行为保持原样）
- [x] Color swatch 点击后 `ColorPickerPopup` 正常弹出
- [x] Hex / alpha 的 commit、normalize 逻辑行为不变
- [x] 普通 ColorField 与 Fill section 复用同一个 `ColorInputCell`，后续修改 cell 可覆盖同类组件
- [x] `ColorField` 保留 label 包装层级，颜色 cell 本身作为可复用组件复用

---

## 5. 实现方向提示

本需求需要同时维护共享 JSX 组件和 CSS：

1. **排除 color cell 内的 input 不接受通用 `:focus` 规则**：用更具体的 CSS 选择器，让 `.floating-inspector-field input:focus` 不作用到 color cell 内的两个 input；或为 color cell 内的 input 专门覆写 `box-shadow: none`

2. **给容器加 focus 内描边**：`.floating-inspector-color-input:has(...)` 使用 `box-shadow: inset 0 0 0 1px #E2E2E2`

3. **高度从 24px 改为 26px**：同时检查内部 flex 对齐，确保 swatch 垂直居中

4. **分割线撑满 cell**：移除 `.floating-inspector-alpha-divider` 的固定 `height: 14px`，改用 `align-self: stretch`；颜色从 `rgba(0,0,0,0.12)` 改为 `#ffffff`

5. **内部间距重排**：容器当前是统一 `gap: 8px`，但目标间距是非均匀的（swatch→hex = 4px，hex→divider = 百分比宽度，divider→alpha = 0）。最简方案是将容器 `gap` 改为 `0`，给 hex 输入框左侧保留 4px 小间距，hex / alpha 输入框使用百分比宽度，并将容器 `padding-right: 8px` 改为 `0`

6. **抽取可复用组件**：普通 `ColorField` 与 Fill row 必须共用 `ColorInputCell`，避免后续同类 cell 修改时出现分叉。
