# Typography 对齐方式：Select → 图标切换组

> 项目：Web UI Browser MCP — Floating Inspector Panel
> 组件：Typography section / `Panel.jsx` + `useStyles.js`
> 日期：2026-04-07
> 状态：已实现（2026-04-07）

---

## 1. 现状

Typography section 底部有一个 `SelectField`（`hideLabel`），用于控制 `text-align`：

```jsx
// Panel.jsx — Typography section
<SelectField
  label="Align"
  value={snapshot.typography.textAlign}
  options={options.textAlign}   // ["left", "center", "right", "justify"]
  hideLabel
  onChange={(v) => onCommitStyle("text-align", v)}
/>
```

数据来源（`useStyles.js`）：
- `readTypographyValues()` 读取 `text-align`，挂到 `snapshot.typography.textAlign`
- `options.textAlign = ["left", "center", "right", "justify"]`
- `text-align` 在 `TYPOGRAPHY_STYLE_PROPS` 中，apply 时作用于文本子节点

---

## 2. 目标效果

将 Select 替换为两组并排的图标切换按钮（Icon Toggle Group），样式参考图片：

```
[ ≡left ][ ≡center ][ ≡right ]    [ ↑top ][ ↕middle ][ ↓bottom ]
```

- **左组**：水平对齐，控制 `text-align`，3 个选项
- **右组**：垂直对齐，控制 `vertical-align`，3 个选项
- 两组之间有间距，各组内按钮紧凑排列
- 同一时刻各组内最多一个按钮处于选中态

---

## 3. 两组选项定义

### 左组 — 水平对齐（`text-align`）

| 按钮位置 | CSS 值 | 图标语义 |
|--------|--------|---------|
| 第 1 个 | `left` | 文本行左对齐 |
| 第 2 个 | `center` | 文本行居中 |
| 第 3 个 | `right` | 文本行右对齐 |

> `justify` 从选项中移除，不在图标组中出现。

### 右组 — 垂直对齐（`vertical-align`）

| 按钮位置 | CSS 值 | 图标语义 |
|--------|--------|---------|
| 第 1 个 | `top` | 内容顶部对齐，箭头向上 + 顶部横线 |
| 第 2 个 | `middle` | 内容垂直居中，双向箭头 + 中间横线 |
| 第 3 个 | `bottom` | 内容底部对齐，箭头向下 + 底部横线 |

---

## 4. 视觉规格

### 按钮尺寸与布局

- 每个按钮：正方形，与 cell 高度一致（26px × 26px）
- 图标尺寸：14px × 14px，居中
- 组内按钮之间：无间距，共用边（紧凑排列）
- 两组之间：间距 8px
- 整体宽度：撑满 field 容器宽度（两组 flex 均分）

### 选中态

- 选中按钮：白色背景 + `#E2E2E2` 1px inner border（不使用 shadow）
- 未选中按钮：透明背景，icon color alpha = 35%，hover 时显示轻微灰色背景
- 所有按钮默认保留 1px transparent border，选中时只切换 border color，避免内容盒尺寸变化导致 icon 位移
- 选中态根据当前选中元素的 computed typography 属性显示；常见默认/等价值也要映射到可见按钮，例如 `text-align: start` 根据 `direction` 映射到 left/right，`vertical-align: baseline` 映射到 middle
- 若当前值没有对应按钮语义（如 `justify`）：无按钮选中（空态）

### 整体外框

- 两组各自有一个圆角容器背景（`#f5f5f5`，与其他 field 的 input 背景一致），`border-radius: 5px`
- 不显示外部 label（与原 `hideLabel` 行为一致）

---

## 5. 涉及改动

### `useStyles.js`

1. **新增 `vertical-align` 读取**：在 `readTypographyValues()` 中加入 `verticalAlign: readValue(computedStyle, inlineStyle, "vertical-align")`
2. **新增 `vertical-align` 到 `TYPOGRAPHY_STYLE_PROPS`**：确保 apply 时作用于文本子节点
3. **移除 `options.textAlign`**：图标组的选项硬编码在组件内，不再需要从 options 传入

### `Panel.jsx`

1. **新增 `AlignToggleGroup` 组件**：接受两组配置（每组含选项列表、当前值、onCommit），渲染两组图标按钮
2. **替换 `SelectField`**：将 Typography section 中的 `SelectField` 换成 `AlignToggleGroup`，传入 `textAlign` 和 `verticalAlign` 两个维度
3. **新增图标**：为 6 个按钮各自实现 SVG icon 组件（约 14×14 viewBox）

### `styles.css`

新增图标按钮组样式：
- `.floating-inspector-align-group`：两个按钮组的 flex 容器
- `.floating-inspector-align-segment`：单个按钮组外框（灰底 + 圆角）
- `.floating-inspector-align-btn`：单个图标按钮
- `.floating-inspector-align-btn.is-active`：选中态（白底 + `#E2E2E2` 1px inner border + 5px radius）
- `.floating-inspector-align-btn:hover:not(.is-active)`：悬停态

---

## 6. 验收标准

- [x] Typography section 中原 Select 不再存在
- [x] 左组 3 按钮正确映射 `text-align: left / center / right`
- [x] 右组 3 按钮正确映射 `vertical-align: top / middle / bottom`
- [x] 选中态与当前元素的实际 CSS 值联动（初次选中元素时正确高亮当前值）
- [x] 默认/等价值能映射到可见按钮：`text-align: start` 按 `direction` 映射，`vertical-align: baseline` 映射到 middle
- [x] 点击按钮立即 commit，与 `onCommitStyle` 行为一致
- [x] 当前值不在已知选项内时，无按钮高亮（不崩溃）
- [x] 两组总宽度撑满 field 容器，不超出 panel 宽度
- [x] 其余 Typography 字段（font-family、size、weight、line-height、letter-spacing、color）不受影响
