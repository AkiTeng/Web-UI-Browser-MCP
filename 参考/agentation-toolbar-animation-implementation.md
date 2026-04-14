# Agentation 悬浮球展开为悬浮 Bar 动画实现说明

本文基于以下正式实现分析，不是基于 demo 页面推断：

- `参考/agentation-main/package/src/components/page-toolbar-css/index.tsx`
- `参考/agentation-main/package/src/components/page-toolbar-css/styles.module.scss`

## 1. 结论

Agentation 这套“悬浮球 -> 悬浮 bar -> 悬浮球”的动画，本质上不是单一的 morph 动画，也不是 Framer Motion 驱动。

它实际是 4 个机制叠加出来的视觉效果：

1. 固定定位外层 `toolbar` 作为稳定坐标系。
2. 内层 `toolbarContainer` 在 `collapsed` 和 `expanded` 两个 class 间切换，通过 `width` 过渡产生“横向展开/收起”。
3. 折叠态内容 `toggleContent` 做快速淡出，展开态内容 `controlsContent` 做慢一点的淡入 + 模糊消失 + scale 放大。
4. 通过固定宽度外壳 + `margin-left: auto`，让内容始终贴右，视觉上看起来像“从右下角圆球向左展开成 bar”。

这点非常关键：它不是把一个圆直接补间成胶囊条，而是“容器宽度变化 + 两套内容交叉切换”。

## 2. 关键文件

### 2.1 状态与结构

文件：`参考/agentation-main/package/src/components/page-toolbar-css/index.tsx`

关键点：

- `isActive` 控制折叠态/展开态。
- 折叠点击时，直接 `setIsActive(true)`。
- 关闭按钮点击时，走 `deactivate()`，里面 `setIsActive(false)`。
- 渲染时根据 `isActive` 给 `toolbarContainer` 切 `expanded / collapsed` class。
- 同时给 `toggleContent` 和 `controlsContent` 切 `visible / hidden`。

关键位置：

- `deactivate()`：`index.tsx:1629-1640`
- 拖拽起点：`index.tsx:3287-3316`
- 折叠点击展开：`index.tsx:3585-3597`
- 折叠内容/展开内容切换：`index.tsx:3604-3624`
- 右侧退出按钮：`index.tsx:3835-3844`

### 2.2 动画样式

文件：`参考/agentation-main/package/src/components/page-toolbar-css/styles.module.scss`

关键位置：

- `toolbar`：`styles.module.scss:175-194`
- `toolbarContainer`：`styles.module.scss:203-263`
- `toggleContent`：`styles.module.scss:265-282`
- `controlsContent`：`styles.module.scss:284-307`

## 3. DOM 结构

核心结构可以简化成：

```tsx
<div className={styles.toolbar}>
  <div
    className={`${styles.toolbarContainer} ${
      isActive ? styles.expanded : styles.collapsed
    }`}
    onClick={!isActive ? () => setIsActive(true) : undefined}
  >
    <div className={`${styles.toggleContent} ${!isActive ? styles.visible : styles.hidden}`}>
      <IconListSparkle />
      <span className={styles.badge}>...</span>
    </div>

    <div className={`${styles.controlsContent} ${isActive ? styles.visible : styles.hidden}`}>
      ...多个 toolbar button...
      <button onClick={deactivate}>
        <IconXmarkLarge />
      </button>
    </div>
  </div>
</div>
```

这里最重要的是：

- 折叠内容和展开内容始终同时存在于 DOM 中。
- 打开/关闭时，不是 mount/unmount 整个 bar，而是切 class。
- 这样才能做非常平滑的交叉动画。

## 4. 为什么它看起来像“从球展开成 bar”

### 4.1 外层 `toolbar` 是固定宽度坐标系

`toolbar` 本身是固定定位，宽度直接写死为 `337px`：

```scss
.toolbar {
  position: fixed;
  bottom: 1.25rem;
  right: 1.25rem;
  width: 337px;
}
```

作用不是直接显示 337px 宽的 bar，而是提供一个稳定的布局容器。

### 4.2 内层 `toolbarContainer` 贴右对齐

```scss
.toolbarContainer {
  margin-left: auto;
  align-self: flex-end;
}
```

因为它被推到外层右边缘，所以：

- 折叠时 `width: 44px`，显示成右下角一个圆球。
- 展开时 `width: 297px` 或 `337px`，左边界向左移动，右边界保持不动。

这就是“球从右侧锚点向左展开”的来源。

如果没有这个固定宽度外壳和右对齐，宽度动画通常会从中心扩张，视觉就不对。

## 5. 打开动画怎么工作的

### 5.1 状态切换

用户点击折叠态圆球时：

```tsx
onClick={!isActive ? () => setIsActive(true) : undefined}
```

这一步只切状态，不直接操作 style。

### 5.2 容器形态切换

渲染后：

- `toolbarContainer` 从 `.collapsed` 切到 `.expanded`
- `toggleContent` 从 `.visible` 切到 `.hidden`
- `controlsContent` 从 `.hidden` 切到 `.visible`

### 5.3 球体到 bar 的主动画

主动画发生在 `toolbarContainer`：

```scss
.toolbarContainer {
  transition:
    width 0.4s cubic-bezier(0.19, 1, 0.22, 1),
    transform 0.4s cubic-bezier(0.19, 1, 0.22, 1);
}

&.collapsed {
  width: 44px;
  height: 44px;
  border-radius: 22px;
  padding: 0;
}

&.expanded {
  height: 44px;
  border-radius: 1.5rem;
  padding: 0.375rem;
  width: 297px;
}
```

这里真正参与过渡的只有：

- `width`
- `transform`

视觉主体是 `width: 44px -> 297px/337px`。

注意：

- `border-radius` 和 `padding` 没有写进 transition 列表。
- 所以这套实现严格说不是完整几何补间，而是“宽度平滑 + 内容切换”的复合效果。

但因为折叠态和展开态高度都保持 `44px`，且圆角接近胶囊端部，用户感知上仍会认为是在 morph。

### 5.4 折叠态 icon 的快速淡出

```scss
.toggleContent {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: opacity 0.1s cubic-bezier(0.19, 1, 0.22, 1);
}

.toggleContent.visible {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
}

.toggleContent.hidden {
  opacity: 0;
  pointer-events: none;
}
```

特点：

- 动画很短，只有 `0.1s`
- 只处理 opacity
- 折叠态图标会很快消失，让用户尽快注意到 bar 形态

### 5.5 展开态 controls 的慢速进入

```scss
.controlsContent {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  transition:
    filter 0.8s cubic-bezier(0.19, 1, 0.22, 1),
    opacity 0.8s cubic-bezier(0.19, 1, 0.22, 1),
    transform 0.6s cubic-bezier(0.19, 1, 0.22, 1);
}

.controlsContent.visible {
  opacity: 1;
  filter: blur(0px);
  transform: scale(1);
  visibility: visible;
  pointer-events: auto;
}

.controlsContent.hidden {
  pointer-events: none;
  opacity: 0;
  filter: blur(10px);
  transform: scale(0.4);
}
```

也就是说，展开态按钮不是直接出现，而是做了：

- `opacity: 0 -> 1`
- `filter: blur(10px) -> blur(0)`
- `transform: scale(0.4) -> scale(1)`

这会让 bar 内按钮有一种“从圆球内部溶解出来”的感觉。

## 6. 关闭动画怎么工作的

关闭不是单独一套 keyframe。

本质上就是打开动画的反向过程：

1. 点击右侧关闭按钮。
2. 调用 `deactivate()`。
3. `setIsActive(false)`。
4. `toolbarContainer` 回到 `.collapsed`。
5. `controlsContent` 从 `visible -> hidden`。
6. `toggleContent` 从 `hidden -> visible`。

关闭按钮代码：

```tsx
<button
  className={styles.controlButton}
  onClick={(e) => {
    e.stopPropagation();
    hideTooltipsUntilMouseLeave();
    deactivate();
  }}
>
  <IconXmarkLarge size={24} />
</button>
```

`deactivate()`：

```tsx
const deactivate = useCallback(() => {
  if (isDesignMode) {
    setDesignOverlayExiting(true);
    setIsDesignMode(false);
    setActiveDesignComponent(null);
    ...
  }
  setIsActive(false);
}, [isDesignMode]);
```

### 6.1 关闭时的视觉分工

- `controlsContent` 先变模糊、缩小、透明。
- `toggleContent` 快速显现。
- `toolbarContainer` 宽度从 bar 收回到 44px。

因此用户看到的不是“整条 bar 一起缩没”，而是：

- bar 内容先退场
- 形态收缩
- 最后只剩一个圆球

这就是它关闭时依然显得利落的原因。

## 7. 为什么这种实现稳定

它稳定的根本原因是没有把“球”和“bar”拆成两个完全独立、互斥挂载的组件。

它用的是：

- 一个持续存在的容器
- 两套持续存在的内容
- class 切换驱动 CSS transition

好处：

1. 不依赖 JS 手算补间帧。
2. 不会因为 mount/unmount 造成闪烁。
3. 拖拽、定位、tooltip、按钮交互都落在同一个实体上。
4. 关闭回球时不会出现“bar 消失，再单独出现球”的断裂感。

## 8. 拖拽为什么不影响打开/关闭动画

它支持拖拽，但拖拽不是通过 transform 平移容器，而是改外层 `toolbar` 的 `left/top`：

- 状态：`toolbarPosition`
- 起点记录：`dragStartPos`
- 鼠标移动时：`setToolbarPosition({ x, y })`

相关代码：

- 状态定义：`index.tsx:594-607`
- 拖拽 move/up：`index.tsx:3216-3284`
- mouseDown 启动：`index.tsx:3286-3316`
- 渲染到外层 style：`index.tsx:3568-3581`

这意味着：

- 打开/关闭动画只发生在内层 `toolbarContainer`
- 拖拽只作用于外层定位

所以两者解耦得很好。

## 9. 初次进入动画和“球<->bar”动画不是一回事

这套组件还有两个额外动画，容易混淆。

### 9.1 首次挂载入场动画

只在首次加载时触发一次：

- 模块级变量：`hasPlayedEntranceAnimation`
- 状态：`showEntranceAnimation`

对应 keyframe：

```scss
@keyframes toolbarEnter {
  from {
    opacity: 0;
    transform: scale(0.5) rotate(90deg);
  }
  to {
    opacity: 1;
    transform: scale(1) rotate(0deg);
  }
}
```

这不是点击展开动画，而是页面第一次出现 toolbar 时的入场效果。

### 9.2 临时隐藏 toolbar 的退出动画

`hideToolbarTemporarily()` 会加 `hiding` class：

```scss
@keyframes toolbarHide {
  from {
    opacity: 1;
    transform: scale(1);
  }
  to {
    opacity: 0;
    transform: scale(0.8);
  }
}
```

这也不是球/条切换，而是整个 toolbar 被隐藏时的淡出。

## 10. 如果要在你自己的项目里复刻，最该抄哪几件事

### 10.1 保留固定外层，别直接让 bar 本体自己长宽变形

正确做法：

- 外层固定定位、固定最大宽度
- 内层贴右
- 内层在 `44px` 和 `barWidth` 之间切换

这是“从右下角球体向左展开”的关键。

### 10.2 折叠内容和展开内容都常驻 DOM

正确做法：

- 折叠态 icon 单独一层
- 展开态 controls 单独一层
- 用 `visible/hidden` 切 opacity、pointer-events、blur、scale

不要：

- 打开时卸载球再挂载 bar
- 关闭时卸载 bar 再挂载球

那样会很容易出现跳变。

### 10.3 宽度动画和内容动画分开调时长

Agentation 这里的节奏是：

- 球体 icon 淡出：`0.1s`
- 容器宽度变化：`0.4s`
- bar 内容进入：`0.6s ~ 0.8s`

这三层节奏不同，所以整体很顺。

如果三者同速，动画通常会变笨。

## 11. 可直接复用的实现骨架

```tsx
const [isOpen, setIsOpen] = useState(false);

return (
  <div className="toolbar-shell">
    <div
      className={`toolbar-body ${isOpen ? "expanded" : "collapsed"}`}
      onClick={!isOpen ? () => setIsOpen(true) : undefined}
    >
      <div className={`toolbar-toggle ${!isOpen ? "visible" : "hidden"}`}>
        <SparkleIcon />
      </div>

      <div className={`toolbar-controls ${isOpen ? "visible" : "hidden"}`}>
        <button>...</button>
        <button onClick={() => setIsOpen(false)}>X</button>
      </div>
    </div>
  </div>
);
```

```scss
.toolbar-shell {
  position: fixed;
  right: 20px;
  bottom: 20px;
  width: 340px;
}

.toolbar-body {
  margin-left: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 44px;
  background: #1a1a1a;
  color: white;
  transition: width 0.4s cubic-bezier(0.19, 1, 0.22, 1);
}

.toolbar-body.collapsed {
  width: 44px;
  border-radius: 22px;
}

.toolbar-body.expanded {
  width: 300px;
  border-radius: 24px;
  padding: 6px;
}

.toolbar-toggle {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: opacity 0.1s cubic-bezier(0.19, 1, 0.22, 1);
}

.toolbar-toggle.visible {
  opacity: 1;
  pointer-events: auto;
}

.toolbar-toggle.hidden {
  opacity: 0;
  pointer-events: none;
}

.toolbar-controls {
  display: flex;
  align-items: center;
  gap: 6px;
  transition:
    opacity 0.8s cubic-bezier(0.19, 1, 0.22, 1),
    filter 0.8s cubic-bezier(0.19, 1, 0.22, 1),
    transform 0.6s cubic-bezier(0.19, 1, 0.22, 1);
}

.toolbar-controls.visible {
  opacity: 1;
  filter: blur(0);
  transform: scale(1);
  pointer-events: auto;
}

.toolbar-controls.hidden {
  opacity: 0;
  filter: blur(10px);
  transform: scale(0.4);
  pointer-events: none;
}
```

## 12. 一句话总结

Agentation 的“悬浮球展开成悬浮 bar”不是靠复杂 morph 库完成的，而是靠：

- 固定右侧锚点
- 容器宽度过渡
- 折叠/展开内容交叉淡入淡出
- 展开内容附带 blur + scale 进入

把这 4 件事组合起来，就能得到非常像“球体展开成 bar”的效果，而且实现稳定、可维护、易扩展。
