# Bug Report: Color Picker 逻辑与视觉表现不匹配

> 日期：2026-04-07
> 状态：InReview（存在回归，待修复）
> 相关文件：`src/floating-ui/components/Panel.jsx`, `src/floating-ui/styles.css`

## 1. 问题描述
修复前，自定义颜色选择器（ColorPickerPopup）在交互和视觉表现上与预期（参考规范截图）存在偏差，主要集中在颜色模型转换、画布坐标映射以及视觉样式细节上。

## 2. 核心问题汇总

### A. 画布渐变与模式不匹配 (Canvas Mismatch)
*   **修复前现象**：在切换 HSL、HSB 模式时，画布背景的渐变没有完全还原不同模型下的视觉特征。
*   **修复前技术原因**：
    *   **HSB (HSV) 画布**：应当是 X 轴 Saturation (0-100%)，Y 轴 Brightness (100% 顶 - 0% 底)。背景色是 Hue。
    *   **HSL 画布**：应当是 X 轴 Saturation，Y 轴 Lightness。关键差异在于 HSL 的纯色（Full Saturation & 50% Lightness）位于纵向居中位置，而顶部应为纯白，底部为纯黑。
    *   修复前代码尝试通过 CSS `linear-gradient` 模拟，但在不同模式间的坐标转换函数（`hexToHsv` / `hexToHsl`）在处理边界值（如纯黑、纯白）时存在精度丢失，导致 Thumb 位置在切换模式时发生非预期跳变。

### B. 坐标映射与数值联动 (Coordinate Sync)
*   **修复前现象**：选色点（Thumb）的位置与下方输入框显示的数值有时不一致。
*   **修复前技术原因**：
    *   内部状态目前统一使用 HSV 存储，当处于 HSL 模式时，需要进行 `HSV <-> HSL` 的实时转换。
    *   手写的转换函数对灰度值（Saturation = 0）的处理不够鲁棒，导致在画布左侧边缘滑动时，数值可能出现抖动或无法回位。

### C. 选中/焦点样式偏差 (Selection Style)
*   **现象**：要求使用 `1px inner border #E2E2E2`，但目前的实现（`inset box-shadow`）在某些浏览器缩放或容器层级下，视觉上与截图中的精细度有差距。
*   **要求**：确保所有 Input（Hex, A, H, S, L, R, G, B）以及模式切换按钮在 Focus/Active 状态下，均呈现一致的内边框效果，无外发光阴影。

## 3. 当前回归问题（2026-04-08）

以下问题为最新人工验收反馈，需优先排查 `ColorPickerPopup` 的 slider 事件处理、HSV/HSL 状态同步、输入框 draft/commit 逻辑：

1. **Hue bar 点击后位置跳变**：点击 Hue bar 选择颜色时，按下瞬间圆形 thumb 会出现在光标按下位置，但松手后会自动跳到其他 Hue 位置。
2. **非预期拖拽跟随**：点击 Hue bar 后移动光标，thumb 会继续跟随光标移动，表现像进入拖拽状态，但用户只是点击后移动；Alpha bar 也有同类问题。
3. **Alpha 影响 Hue**：修改 Alpha bar 的 alpha 值后，Hue bar 的 hue 位置/颜色也会发生变化。Alpha 调整不应改变 Hue。
4. **HSL 数值异常放大**：修改 Hue bar 后，HSL 模式中的 S 和 L 会变成四位数值，明显超出 0–100 的正常范围。
5. **Canvas thumb 丢失**：色板上的颜色拖拽点不可见或消失。
6. **底部输入框不可正确编辑**：底部 HSL/RGB/HSB/HEX 数值输入框不能正确输入和修改数值，表现为输入被回写、值域异常或无法稳定提交。

## 4. 修复记录
1.  **已处理：HSL 画布渲染**：HSL 模式用 Canvas 逐行绘制，保证顶部白、中部纯色、底部黑的亮度分布。
2.  **已处理：HSB 画布渲染**：HSB 模式继续使用底层 Hue 色 + 横向白色渐变 + 纵向黑色渐变三层结构。
3.  **已处理：色相右端跳变**：Hue slider 使用 0–359 范围，避免拖到最右端时 360° 被取模为 0° 后 thumb 跳回左侧。
4.  **已处理：弹窗互斥与外部点击**：打开任一 Color Picker 会关闭其他 picker；点击弹窗以外区域只关闭弹窗并消费该次点击，不会直接触发其他 Inspector UI。
5.  **已处理：EyeDropper 行为**：EyeDropper 成功取色后只提交颜色，弹窗保持打开。
6.  **已处理：UI 精修**：模式项统一为 `HSL` / `RGB` / `HSB` / `HEX`，HSB 输入顺序为 `H`, `S`, `B`。

## 5. 参考截图
请参考 `ProductDoc/InReview/color-picker-popup.md` 中的规范以及用户提供的 4 张模式对比图。
