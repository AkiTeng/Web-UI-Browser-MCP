# Effects Section 实现同步说明

> 项目：Web UI Browser MCP
> 模块：Floating Inspector Panel
> 代码入口：`src/floating-ui/components/Panel.jsx`、`src/floating-ui/hooks/useStyles.js`
> 更新时间：2026-04-15
> 状态：文档已按当前实现同步

---

## 1. 概述

Effects 已经不是旧版单字段展示，而是一个独立的多层 section。

当前实现支持：

- `drop-shadow`
- `inner-shadow`
- `layer-blur`
- `background-blur`

当前实现同时覆盖了：

- 多层列表增删改排序
- 单层可见性开关
- 参数浮窗
- 与 Stroke 的 `box-shadow` 合并写回
- 对已有 `filter` / `backdrop-filter` 的 blur 部分增量接管
- Code tab 中 Effects CSS 输出

这份文档记录的是“当前代码真实行为”，不再保留旧方案稿里的未实现交互假设。

---

## 2. 相关代码

### UI

- `src/floating-ui/components/Panel.jsx`
  - `createEffectLayer`
  - `initSerializedEffectsLayersFromSnapshot`
  - `serializeEffectsLayers`
  - `buildEffectsDeclarations`
  - `EffectPopupNumberInput`
  - `EffectsPopupColorRow`
  - `EffectsTypeSelect`
  - `EffectsParameterPopup`
  - `EffectsLayerRow`
  - `EffectsSection`

### 样式写回

- `src/floating-ui/hooks/useStyles.js`
  - `sanitizeEffectsLayers`
  - `buildEffectsStyleState`
  - `ensureEffectFilterBaseStored`
  - `ensureEffectBackdropFilterBaseStored`
  - `recomputeCombinedBoxShadow`
  - `applyEffects`

### 样式定义

- `src/floating-ui/styles.css`
  - `.floating-inspector-effects-*`

---

## 3. 支持的效果类型与默认值

| 类型 | 默认值 |
|------|--------|
| `drop-shadow` | `hex=#000000, alpha=25, x=0, y=4, blur=4, spread=0` |
| `inner-shadow` | `hex=#000000, alpha=25, x=0, y=2, blur=4, spread=0` |
| `layer-blur` | `blur=4` |
| `background-blur` | `blur=4` |

说明：

- blur 类型只使用 `blur`
- shadow 类型使用 `hex / alpha / x / y / blur / spread`
- 所有数值都会在创建和提交时归一化为整数
- `blur` 最小值为 `0`

---

## 4. Section 结构

### Header

- 标题为 `Effects`
- 右侧有 `+` 按钮
- `+` 点击后总是在列表末尾追加一个新的 `drop-shadow` 层

### 空态

- 空列表时 section 会保留 header
- `.floating-inspector-effects-section.is-empty` 的最小高度为 `46px`
- 空态不自动补默认层

### 列表

- 列表容器为 `.floating-inspector-effects-list`
- 层与层之间纵向间距为 `8px`
- 新增层后会触发面板滚动，把最后一行滚动到可视区域

---

## 5. 单层行行为

单层行由 `EffectsLayerRow` 渲染，结构如下：

- 左侧类型图标
- 左侧悬浮出现的拖拽 handle
- 类型下拉框
- 可见性按钮
- 删除按钮

### 行状态

- `visible=false` 时，整行加 `.is-hidden`，当前实现是整行 `opacity: 0.5`
- 当前实现里删除按钮不会脱离这层透明度，它和整行一起变淡
- 当前打开参数浮窗的行会加 `.is-open`
- `.is-open` 时左侧图标背景变蓝底，图标变蓝色

### 点击行为

- 点击整行会切换该层参数浮窗
- 点击类型下拉、眼睛按钮、删除按钮不会冒泡到整行打开逻辑
- 同一时刻只允许一个 effect 参数浮窗存在

### 类型切换

- 行内下拉和浮窗顶部下拉都可切换类型
- blur 类型之间切换时会保留现有 `blur`
- shadow 类型之间切换时会保留现有 shadow 参数
- blur 和 shadow 跨类型切换时，会重置到新类型默认值
- 跨类型切换时会保留 `visible`

---

## 6. 参数浮窗

### 打开与关闭

- 参数浮窗通过 `createPortal` 渲染到 floating host 的 shadow root 顶层
- 点击行打开
- 再次点击同一行关闭
- 点击外部区域关闭
- 按 `Escape` 关闭
- 关闭时会阻断本次点击，避免误触其他 inspector UI
- Color picker 打开时不会被 effect 浮窗的外部点击逻辑误判关闭

### 动画

- 复用 `useAnimatedVisibility`
- 进入时长 `200ms`
- 退出时长 `100ms`

### 定位逻辑

当前实现和旧文档不同，不是“行上方/下方气泡”。

当前逻辑是：

- 浮窗宽度固定 `260px`
- 默认优先放在 panel 左侧，距离 panel `8px`
- 如果左侧空间不足，则放到 panel 右侧
- 纵向位置与触发行 `top` 对齐，并限制在视口内
- 浮窗是 `position: fixed`

### 拖拽

- 浮窗顶部有 `navbar`
- 按住 navbar 可拖动整个参数浮窗
- 拖动后进入手动定位模式
- 浮窗拖动不会影响层顺序

### 浮窗内容

#### Shadow 类型

- 顶部 navbar 内有类型下拉和关闭按钮
- body 内第一行是复用 `ColorInputCell` 的颜色输入
- 下面是 4 行数字字段：
  - `X`
  - `Y`
  - `Blur`
  - `Spread`

#### Blur 类型

- 顶部 navbar 同样存在
- body 内只有一个 `Blur` 输入

---

## 7. 输入规则

数字输入由 `EffectPopupNumberInput` 处理。

支持：

- 输入时只保留合法字符
- `Enter` 提交
- `Blur` 提交
- `ArrowUp` / `ArrowDown` 步进
- `Shift + ArrowUp/ArrowDown` 以 `10` 为步进

限制：

- `X`、`Y`、`Spread` 允许负数
- `Blur` 不允许负数
- 输入长度最多保留 5 个字符

颜色输入由 `ColorInputCell` 处理：

- 支持 hex 与 alpha
- swatch 可打开 `ColorPickerPopup`
- 颜色提交后直接 patch 到当前 layer

---

## 8. 拖拽排序

排序行为和 Fill / Stroke 一致，复用相同思路。

### 交互

- handle 位于行左侧，默认隐藏
- hover 行时 handle 显示
- 拖拽时显示一条黑色 drop line
- 拖拽过程中列表项本身不实时重排
- `pointerup` 后才真正提交新顺序
- `Escape` 取消排序并恢复原顺序

### 顺序规则

- 列表上方的 layer 会排在 CSS 值的前面
- `reorderEffectsLayers` 内部实际复用的是 fill 的重排逻辑

---

## 9. 数据模型

UI 内部统一使用标准化 layer 对象：

```js
{
  id: "effects-layer-xxxx",
  type: "drop-shadow" | "inner-shadow" | "layer-blur" | "background-blur",
  visible: true,
  hex: "#000000",
  alpha: 25,
  x: 0,
  y: 4,
  blur: 4,
  spread: 0
}
```

序列化写回时：

- blur 类型只保留 `type / visible / blur`
- shadow 类型保留 `type / visible / hex / alpha / x / y / blur / spread`

当前 effects layer 状态会存进自定义 CSS 变量：

```css
--webui-effects-layers: [...]
```

---

## 10. 从 snapshot 初始化

`initSerializedEffectsLayersFromSnapshot(effects)` 的初始化顺序如下：

1. 优先读取 `effects.layersData` 或 `--webui-effects-layers`
2. 若没有存储层数据，则尝试从 `box-shadow` 反解 shadow layers
3. 再从 `filter` 中提取 `blur(...)` 生成 `layer-blur`
4. 再从 `backdrop-filter` / `-webkit-backdrop-filter` 中提取 `blur(...)` 生成 `background-blur`

说明：

- 反解 `box-shadow` 时可识别 `inset`
- `filter` / `backdrop-filter` 只提取 blur 部分
- 如果解析失败，则返回空数组

---

## 11. 样式写回规则

`applyEffects(layers)` 会把 effects 拆成三部分状态：

- `boxShadow`
- `filterBlur`
- `backdropBlur`

### 11.1 Shadow

shadow layer 输出格式：

```css
box-shadow: Xpx Ypx Blurpx Spreadpx color;
box-shadow: inset Xpx Ypx Blurpx Spreadpx color;
```

多层时使用逗号拼接。

Effects 自己的 shadow 会先写入：

```css
--webui-effects-box-shadow
```

然后再与 Stroke 的：

```css
--webui-stroke-box-shadow
```

通过 `recomputeCombinedBoxShadow(element)` 合并到真实的 `box-shadow`。

这意味着：

- Effects 不会覆盖 Stroke 的 shadow
- Stroke 也不会覆盖 Effects 的 shadow
- 真正写到元素上的 `box-shadow` 是两者拼接后的结果

### 11.2 Layer blur

多个可见 `layer-blur` 不叠加，取最大值：

```css
filter: blur(Npx)
```

但真实写回时不会粗暴覆盖已有 filter。

流程是：

- 首次编辑时，把元素当前非 blur 的 filter 部分缓存到

```css
--webui-effects-filter-base
```

- 每次提交时，用 `combineFilterValue(base, blur)` 重新拼接

因此当前实现会保留已有的非 blur filter 函数。

### 11.3 Background blur

多个可见 `background-blur` 同样取最大值：

```css
backdrop-filter: blur(Npx);
-webkit-backdrop-filter: blur(Npx);
```

与 `filter` 相同，真实写回前会先缓存原有非 blur 部分到：

```css
--webui-effects-backdrop-filter-base
```

然后再组合回去。

### 11.4 空值与隐藏层

- `visible=false` 的层不参与最终输出
- 所有 layer 都隐藏或列表为空时：
  - 删除 `--webui-effects-layers`
  - 删除 `--webui-effects-box-shadow`
  - 清理 Effects 对 `filter` / `backdrop-filter` 的 blur 输出
- 这不会影响 Stroke 自己的 shadow 状态

---

## 12. Code Tab 输出

Code tab 的 Effects section 由 `buildEffectsDeclarations(effects)` 生成。

输出规则：

- shadow layers 输出为一条 `box-shadow`
- 多个 `layer-blur` 取最大值，输出一条 `filter`
- 多个 `background-blur` 取最大值，输出 `backdrop-filter` 和 `-webkit-backdrop-filter`

注意：

- Code tab 是基于 snapshot 生成展示文本
- 展示逻辑与真实写回逻辑保持一致的核心规则是“shadow 拼接、blur 取最大值”
- 但 Code tab 不展示内部缓存变量，例如 `--webui-effects-filter-base`

---

## 13. 当前实现与旧方案稿的差异

以下是这次核对代码后确认的几个关键差异：

- 参数浮窗不是显示在“行上方/下方”，而是优先显示在 panel 左侧，空间不足时显示在右侧
- 浮窗宽度是 `260px`，不是旧稿里的 `220px`
- 浮窗有可拖拽 navbar，旧稿没有这一层交互
- 浮窗动画时长为进入 `200ms`、退出 `100ms`，不是旧稿里的 `100ms`
- 当前隐藏态是整行统一降透明，删除按钮不会保持满不透明
- 当前没有实现“多个 blur layer 的灰色 tooltip 提示”
- 当前效果 section 只管理 effect layers，不再包含旧稿里提到的 `opacity` 字段

---

## 14. 当前可认为已完成的范围

- [x] Effects 独立 section
- [x] 支持四种 effect 类型
- [x] 支持多层
- [x] 支持新增、删除、改类型、改参数、显隐、排序
- [x] 支持参数浮窗和颜色选择
- [x] 支持从已有 snapshot 回填
- [x] 支持写回 `box-shadow` / `filter` / `backdrop-filter`
- [x] 支持与 Stroke 的 `box-shadow` 合并
- [x] 支持 Code tab 中的 Effects 输出

---

## 15. 仍可继续优化的点

- 给多 blur layer 的“取最大值”行为增加明确 UI 提示
- 如果后续想和设计稿完全一致，可再评估是否把参数浮窗改回上下贴附式定位
- 如需更强可控性，可把 popup 的手动拖拽位置做成持久化状态
- 如果未来 Effects 要支持更多 filter 类型，需要把当前 blur 专用结构扩成更通用的 filter layer 模型
