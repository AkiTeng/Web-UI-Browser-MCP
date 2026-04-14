# Agentation 悬浮 Bar 的 Copy -> Check -> Copy 图标动画实现说明

## 目的

这份文档记录 `参考/agentation-main` 中悬浮 toolbar 的复制按钮动画实现方式，目标是把下面这个交互拆解清楚，便于后续在本项目里复用：

1. 默认显示 `Copy` icon
2. 点击复制后切换成 `Check` icon
3. 停留约 2 秒
4. 自动切回 `Copy` icon

这套实现不是路径 morph，也不是依赖动画库，而是一个非常轻量的“双图层交叉切换”方案。

---

## 参考代码位置

核心文件有 4 个：

1. `参考/agentation-main/package/src/components/icons.tsx`
2. `参考/agentation-main/package/src/components/icon-transitions.module.scss`
3. `参考/agentation-main/package/src/components/page-toolbar-css/index.tsx`
4. `参考/agentation-main/package/src/components/page-toolbar-css/styles.module.scss`

对应职责：

- `icons.tsx`：定义 `IconCopyAnimated`
- `icon-transitions.module.scss`：定义图标显隐和缩放动画类
- `page-toolbar-css/index.tsx`：在复制动作后切换 `copied` 状态
- `page-toolbar-css/styles.module.scss`：在成功态暂时禁用按钮 hover/click

---

## 整体思路

实现方式可以概括成一句话：

> 在同一个 `svg` 里同时放一层 `copy` 图标和一层 `check` 图标，用同一个布尔状态 `copied` 去切换两层的 `opacity` 和 `transform: scale(...)`。

也就是说，视觉上看起来像“图标变形”，实际上代码里是：

- `copy` 图层淡出并缩小
- `check` 图层淡入并放大

因为两个图层共享同一个坐标系、同一个按钮中心点，所以切换会显得很自然。

---

## 图标组件结构

参考文件：

- `参考/agentation-main/package/src/components/icons.tsx`

`IconCopyAnimated` 内部是一个 `svg`，包含两个 `<g>`：

1. 第一层：`Copy` 图标
2. 第二层：绿色圆圈 + 对勾 `Check` 图标

逻辑是：

```tsx
<g className={`${s.iconState} ${copied ? s.hiddenScaled : s.visibleScaled}`}>
  ...copy paths
</g>

<g className={`${s.iconState} ${copied ? s.visibleScaled : s.hiddenScaled}`}>
  ...check paths
</g>
```

状态对应关系：

| copied | copy 层 | check 层 |
|---|---|---|
| `false` | 可见，`scale(1)` | 隐藏，`scale(0.8)` |
| `true` | 隐藏，`scale(0.8)` | 可见，`scale(1)` |

这就是整个动画的核心。

---

## 动画类的定义

参考文件：

- `参考/agentation-main/package/src/components/icon-transitions.module.scss`

关键类非常少：

```scss
.iconState {
  transition: opacity 0.2s ease, transform 0.2s ease;
  transform-origin: center;
}

.visibleScaled {
  opacity: 1 !important;
  transform: scale(1);
}

.hiddenScaled {
  opacity: 0 !important;
  transform: scale(0.8);
}
```

含义如下：

- `.iconState`
  负责声明过渡属性，告诉浏览器当 `opacity` 或 `transform` 变化时，用 `0.2s ease` 做补间

- `.visibleScaled`
  表示当前图层处于“显示态”

- `.hiddenScaled`
  表示当前图层处于“隐藏态”，并且不是直接消失，而是略微缩小到 `0.8`

这个缩放非常关键，因为如果只做透明度切换，视觉上会偏“硬”。加上轻微缩放后，状态反馈会更明确。

---

## 点击后的状态流

参考文件：

- `参考/agentation-main/package/src/components/page-toolbar-css/index.tsx`

复制按钮点击后，逻辑大致是：

```tsx
await navigator.clipboard.writeText(output);
setCopied(true);
setTimeout(() => setCopied(false), 2000);
```

实际代码里即使剪贴板失败，也仍然会继续：

1. 执行 `onCopy?.(output)`
2. `setCopied(true)`
3. `2s` 后 `setCopied(false)`

这意味着：

- “显示成功勾”的条件不是“系统剪贴板一定成功”
- 而是“复制动作已触发，输出已生成”

这是一种偏产品层的选择，目的是减少因为浏览器权限限制导致的反馈不稳定。

---

## 动画时间线

完整时间线如下：

### 1. 默认状态

- `copied = false`
- copy 层：`opacity: 1`, `scale(1)`
- check 层：`opacity: 0`, `scale(0.8)`

### 2. 用户点击 Copy 按钮

- 触发复制逻辑
- `setCopied(true)`

### 3. 进入成功态

由于 class 变化，CSS transition 自动生效：

- copy 层从 `visibleScaled` 过渡到 `hiddenScaled`
- check 层从 `hiddenScaled` 过渡到 `visibleScaled`

视觉上看到的是：

- copy 图标淡出并轻微缩小
- check 图标淡入并轻微放大

过渡时长：

- `0.2s ease`

### 4. 成功态停留

- `copied = true`
- 按钮展示 check 图标约 `2000ms`

### 5. 自动回退

- `setCopied(false)`
- 两层 class 再次反向切换

于是动画反向执行一次：

- check 淡出并缩小
- copy 淡入并回到原始比例

---

## 按钮本体的成功态约束

参考文件：

- `参考/agentation-main/package/src/components/page-toolbar-css/styles.module.scss`

按钮本体除了图标切换，还额外加了一层“成功态保护”：

```scss
&[data-no-hover="true"],
&.statusShowing {
  cursor: default;
  pointer-events: none;
  background: transparent !important;
}
```

而按钮渲染时会在 `copied` 为 `true` 时加上这个类：

```tsx
className={`${styles.controlButton} ${copied ? styles.statusShowing : ""}`}
```

这会带来几个效果：

1. 成功态 2 秒内按钮不能重复点击
2. 不出现 hover 高亮扰动
3. 用户更容易把这 2 秒理解为“状态反馈展示期”

所以这里不只是图标动画，还包含一个短暂的交互锁定。

---

## 为什么这个方案适合复用

这套方案有几个明显优点：

### 1. 实现轻

只需要：

- 一个布尔状态
- 两层 `<g>`
- 3 个 CSS 类

不需要：

- Framer Motion
- SVG path morph
- 关键帧动画编排

### 2. 稳定

动画只依赖：

- `opacity`
- `transform`

这两项都是浏览器最稳定、最容易获得平滑效果的属性。

### 3. 易扩展

同一模式还能继续复用到：

- send -> sent
- play -> pause
- eye-open -> eye-closed

Agentation 自己在 `send` icon 上也是类似思路，只是多了一个 `failed` 分支。

### 4. 抗宿主页面污染

它把动画类写在 CSS Module 里，而不是注入全局 `.copy-icon` / `.check-icon` 类。

这样做的目的，是避免宿主页面自己的全局样式污染 toolbar 内的 SVG 元素。

---

## 如果要在当前项目里复刻

推荐直接沿用同样的实现结构：

1. 新建一个 `CopyAnimatedIcon` 组件
2. 在一个 `svg` 里放两层 `<g>`
3. 使用 `copied` 布尔值切换：
   - `copy: visibleScaled <-> hiddenScaled`
   - `check: hiddenScaled <-> visibleScaled`
4. 点击后：
   - 执行复制
   - `setCopied(true)`
   - `setTimeout(() => setCopied(false), 2000)`
5. 成功态期间可选地禁用按钮 hover 和 pointer events

最小复刻版本实际上只需要下面三部分：

- 图标组件
- 过渡样式
- 一个 `copied` 状态

---

## 结论

Agentation 的这个动画本质上是一个：

> 基于双图层 SVG 的 `opacity + scale` 交叉切换动画

不是复杂动画，但设计得很完整，包含：

- 明确的状态切换
- 轻量的视觉反馈
- 短暂的成功态停留
- 按钮交互锁定
- 对宿主页面样式污染的防御

如果后面要在 `Web UI Browser MCP` 的 Floating Bar 里复用，这套方案基本可以 1:1 套过去。
