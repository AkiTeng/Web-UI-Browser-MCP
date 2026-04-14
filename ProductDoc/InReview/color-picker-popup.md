# Color Picker 弹窗规范

> 项目：Web UI Browser MCP — Floating Inspector Panel
> 组件：`ColorField`（`Panel.jsx`）→ 新增 `ColorPickerPopup`
> 日期：2026-04-07
> 状态：InReview（存在回归，待修复）

---

## 1. 触发与定位

### 触发方式
点击 ColorField 中的色块（`.floating-inspector-color-swatch-button`）打开弹窗。

当前该按钮内有一个隐藏的 `<input type="color">`（`tabIndex={-1}`）用于调起系统原生选色器，新弹窗实现后**替换这个原生 picker**，`<input type="color">` 可移除。

### 弹窗定位
- 默认出现在 ColorField 所在行的**正下方**，左对齐
- 若下方空间不足，向上展开（与 panel 顶部保持 ≥ 12px 安全距离）
- 弹窗不随 panel 滚动，相对 viewport 固定（`position: fixed`）
- 弹窗宽度：240px（与 panel 同宽）

### 关闭方式
- 点击弹窗和 ColorField 以外的区域
- 外部点击只关闭弹窗，并消费本次 pointer/click；不能在同一次点击里直接操作其他 Inspector UI
- 按 `Escape`
- 不提供关闭按钮

---

## 2. 弹窗结构

从上到下共 3 个区域：

```
┌──────────────────────────────────┐
│  1. SL Canvas（色域面板）         │
├──────────────────────────────────┤
│  2. Hue slider + Alpha slider    │
│     （左侧有吸管图标）             │
├──────────────────────────────────┤
│  3. 数值输入行                    │
│     [HSL ▾]  [H] [S] [L]  [A] % │
└──────────────────────────────────┘
```

---

## 3. 区域一：SL Canvas（色域面板）

### 视觉
- 正方形渐变画布，宽度 = 弹窗内容宽度，高宽比 1:1
- 背景双向渐变叠加：
  - **横向**：左边缘 = 纯白 `#ffffff`，右边缘 = 当前 Hue 的全饱和色（如 H=0 时为 `#ff0000`）
  - **纵向**：顶部透明（显示横向渐变），底部 = 纯黑 `#000000`
- 圆角：`8px`

### 交互控制点（Thumb）
- 外观：圆形，直径 16px，白色描边（2px）+ 灰色阴影
- 含义：X 轴 = Saturation（0% 左 → 100% 右），Y 轴 = Lightness（100% 顶 → 0% 底）
- 拖拽行为：
  - 鼠标/触摸按下并拖动，实时更新 S、L 值
  - 拖拽范围限制在画布内，不可超出边界
  - 拖拽期间每帧 commit 新颜色值
- 初始位置：根据当前颜色的 S、L 值计算

---

## 4. 区域二：Hue slider + Alpha slider

左侧有一个**吸管图标**，竖向居中，对齐两个 slider 的中间位置。

### 吸管（EyeDropper）
- 图标：14×14，对应浏览器 `EyeDropper API`
- 点击后调起系统取色器，用户点击屏幕上任意颜色后，将结果写入当前颜色值，弹窗保持打开
- 若浏览器不支持 `EyeDropper API`，图标置灰、禁用（`opacity: 0.36`，`cursor: default`）

### Hue slider（色相滑条）
- 高度：12px，圆角胶囊形
- 背景：全色相彩虹渐变，从左到右：
  `#ff0000` → `#ffff00` → `#00ff00` → `#00ffff` → `#0000ff` → `#ff00ff` → `#ff0000`（360°一圈）
- Thumb：圆形，直径 16px（与 slider 高度一致），白色描边 + 阴影，中心有圆形色块显示当前 Hue 纯色；位置代表当前 H 值（0–359°；色相环上 0° 与 360° 等价）
- 拖拽实时更新 H 值，Canvas 背景随之变化

### Alpha slider（透明度滑条）
- 高度：12px，圆角胶囊形
- 背景两层叠加：
  - 底层：棋盘格纹（灰白相间，格子约 6px），表示透明
  - 顶层：线性渐变，从 `transparent`（左）到当前颜色的完全不透明色（右）
- Thumb：圆形，直径 16px（与 slider 高度一致），白色描边 + 阴影，中心有圆形色块显示当前颜色叠加当前 Alpha 后的颜色；位置代表当前 Alpha（0–100%）
- 拖拽实时更新 Alpha 值

### 间距
- 色板与 Hue slider 之间：12px
- Hue slider 与 Alpha slider 之间：12px
- Alpha slider 与数值输入行之间：12px

---

## 5. 区域三：数值输入行

### 颜色模式选择器
- 样式：小型下拉按钮，内含当前模式文字 + chevron 图标
- 可选模式：**HSL**、**RGB**、**HSB**、**HEX**
- 切换模式只改变输入框的显示格式，不改变当前颜色值

### 各模式的输入框

**HSL 模式（图中所示）**

| 输入框 | 值域 | 示例 |
|--------|------|------|
| H（色相） | 0–359，整数 | `0` |
| S（饱和度） | 0–100，整数 | `0` |
| L（亮度） | 0–100，整数 | `85` |
| A（不透明度） | 0–100，整数 | `100` |

末尾有固定 `%` 文字标签（仅跟在 A 后面）。

**RGB 模式**

| 输入框 | 值域 |
|--------|------|
| R | 0–255，整数 |
| G | 0–255，整数 |
| B | 0–255，整数 |
| A | 0–100，整数，末尾 `%` |

**HSB 模式**

| 输入框 | 值域 |
|--------|------|
| H | 0–359，整数 |
| S | 0–100，整数 |
| B | 0–100，整数 |
| A | 0–100，整数，末尾 `%` |

**HEX 模式**

| 输入框 | 格式 |
|--------|------|
| HEX | `#RRGGBB`，6 位大写十六进制 |
| A | 0–100，整数，末尾 `%` |

HEX 模式只有 2 个输入框（hex 文本 + alpha 数字）。

### 输入框样式

每个数值输入框（H、S、L、R、G、B、A、HEX）的外观与悬浮菜单 ColorField 中的 hex/alpha 输入框**保持一致**，复用相同的视觉语言：

- 背景：`#f5f5f5`，`border-radius: 5px`，`height: 26px`
- 字体：`font-size: 11px`，`color: #18181b`，`text-align: center`
- 无描边（`border: 0`），无 outline
- **Focus 态**：输入框自身不出现边框，整个输入框出现 `box-shadow: 0 0 0 1px #3b82f6`（与 ColorField cell 的 focus-within 蓝框一致）
- 文字选中色：`background: #518cef; color: #ffffff`
- caret 颜色：`#518cef`
- 各输入框之间间距：8px
- 模式选择器宽度固定（约 56px），各数值输入框均等分剩余宽度

### 输入框交互
- 输入时实时 normalize（超出值域截断），blur 或 Enter 时 commit
- 与 Canvas、Hue slider、Alpha slider 实时双向联动

---

## 6. 内部颜色状态

弹窗内部统一使用 **HSV/HSB + Alpha** 作为工作状态；HSL 模式在输入与画布交互时与 HSV/HSB 状态互转：

```
{ h: 0–359, s: 0–100, v: 0–100, a: 0–100 }
```

- 打开弹窗时，将 `ColorField` 的当前 `draftHex + draftAlpha` 转换为 HSV/HSB 初始化
- 任意控件改变 → 更新内部 HSV/HSB 状态 → 转换为 hex/rgba → 调用 `ColorField.commit(nextHex, nextAlpha)`（实时，无需关闭弹窗）
- 关闭弹窗时不额外触发 commit（最后一次操作已实时写入）

转换关系：
- `hex + alpha` → `toColorState(value)` 已有实现，可复用
- `hsl → hex`：新增辅助函数
- `hex → hsl`：新增辅助函数
- `hex ↔ hsv`：用于 HSB 模式、Hue/Alpha slider 与内部状态

---

## 7. 视觉规格汇总

| 元素 | 尺寸/样式 |
|------|-----------|
| 弹窗容器宽度 | 240px |
| 弹窗内边距 | 12px |
| Canvas 高度 | 与宽度相等（216px = 240 - 24px padding） |
| Canvas 圆角 | 8px |
| Hue / Alpha slider 高度 | 16px |
| Slider thumb 直径 | 16px，与 slider 高度一致，白色 1px stroke，中心 8px 圆形色块，`box-shadow: 0 1px 4px rgba(0,0,0,0.3)` |
| 吸管图标尺寸 | 16px × 16px |
| 弹窗圆角 | 12px |
| 弹窗阴影 | `0 4px 16px rgba(0,0,0,0.12), 0 0 0 1px rgba(0,0,0,0.06)` |
| 弹窗背景 | `#ffffff` |

---

## 8. 涉及改动

### `Panel.jsx`
- 新增 `ColorPickerPopup` 组件（包含 Canvas、sliders、inputs）
- `ColorField` 新增 `pickerOpen` 状态，点击 swatch 切换
- 移除 `<input type="color" className="floating-inspector-color-native-hidden">`
- 弹窗通过 portal 渲染到 shadow root 顶层，避免被 panel 的 `overflow: hidden` 裁切

### `Panel.jsx` — 工具函数
- 新增 `hexToHsl(hex): { h, s, l }`
- 新增 `hslToHex(h, s, l): hex`
- 复用已有：`toColorState`、`composeColorValue`、`hexToRgb`、`finalizeHexValue`

### `styles.css`
新增样式类：
- `.floating-inspector-color-picker`：弹窗容器
- `.floating-inspector-picker-canvas`：SL 画布
- `.floating-inspector-picker-thumb`：画布控制点
- `.floating-inspector-picker-sliders`：两个 slider 的容器（含吸管）
- `.floating-inspector-picker-slider`：单个 slider track
- `.floating-inspector-picker-slider-thumb`：slider 圆形控制点
- `.floating-inspector-picker-checkerboard`：alpha slider 棋盘底纹
- `.floating-inspector-picker-inputs`：底部输入行容器
- `.floating-inspector-picker-mode`：模式选择器按钮

---

## 9. 验收标准

### 触发与关闭
- [ ] 点击色块打开弹窗，再次点击关闭
- [ ] 点击弹窗外部关闭，并且该次点击不触发其他 UI
- [ ] Escape 关闭弹窗
- [ ] 同一时刻只有一个弹窗存在（打开新的自动关闭旧的）

### Canvas
- [ ] 背景渐变随 Hue 变化实时更新
- [ ] Thumb 拖拽范围不超出画布边界
- [ ] Thumb 初始位置与当前颜色的 S、L 值对应

### Sliders
- [ ] Hue slider 拖拽更新 H，Canvas 背景跟随变化
- [ ] Alpha slider 背景右侧颜色跟随当前色更新
- [ ] 两个 slider thumb 初始位置与当前颜色值对应

### 数值输入
- [ ] 四种模式（HSL / RGB / HSB / HEX）可切换，切换不改变颜色
- [ ] 各模式输入框值域校验正确
- [ ] 输入框与 Canvas、sliders 双向实时联动

### 实时 commit
- [ ] 拖拽 Canvas 期间，ColorField 的色块实时更新
- [ ] 拖拽任意 slider 期间，ColorField 实时更新
- [ ] 修改输入框 blur/Enter 后，ColorField 实时更新

### 吸管
- [ ] 支持 EyeDropper API 的浏览器中可点击取色
- [ ] EyeDropper 成功取色后弹窗保持打开
- [ ] 不支持时图标置灰禁用，不报错

---

## 10. 当前回归问题（2026-04-08）

以下为人工验收反馈，当前实现尚未满足本规格，供后续修复 agent 排查：

1. 点击 Hue bar 选择颜色时，按下瞬间 slider thumb 会出现在光标按下位置，但松手后会自动跳到其他 Hue 位置。
2. 点击 Hue bar 后移动光标，slider thumb 会继续跟随光标移动，表现像进入拖拽状态，但用户只是点击后移动；Alpha bar 也有同类问题。
3. 修改 Alpha bar 的 alpha 值后，Hue bar 的 hue 位置/颜色也会发生变化。Alpha 调整不应改变 Hue。
4. 修改 Hue bar 后，HSL 模式中的 S 和 L 会变成四位数值，明显超出 0–100 的正常范围。
5. 色板上的颜色拖拽点不可见或消失。
6. 底部 HSL/RGB/HSB/HEX 数值输入框不能正确输入和修改数值，表现为输入被回写、值域异常或无法稳定提交。
