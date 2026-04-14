# Agentation 悬浮 Bar Settings 菜单动画实现说明

这份说明只聚焦一个目标：悬浮 bar 里点击 `settings` 按钮后出现的那个悬浮菜单，它的打开、关闭、内部 blur 体感，以及菜单内部页面切换动画是怎么实现的。

参考源码：

- `package/src/components/page-toolbar-css/index.tsx`
- `package/src/components/page-toolbar-css/settings-panel/index.tsx`
- `package/src/components/page-toolbar-css/settings-panel/styles.module.scss`

关键位置：

- settings 按钮点击切换：[page-toolbar-css/index.tsx](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/index.tsx:3798)
- `showSettings / showSettingsVisible` 同步逻辑：[page-toolbar-css/index.tsx](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/index.tsx:636)
- 面板挂载方式：[page-toolbar-css/index.tsx](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/index.tsx:3986)
- 面板根节点 class 切换：[settings-panel/index.tsx](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/index.tsx:50)
- 打开/关闭过渡：[settings-panel/styles.module.scss](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/styles.module.scss:128)
- 菜单内部页面切换：[settings-panel/styles.module.scss](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/styles.module.scss:185)
- 文案切换动画 `cycleTextIn`：[settings-panel/styles.module.scss](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/styles.module.scss:1)
- 主题 icon 动画 `themeIconIn`：[settings-panel/styles.module.scss](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/styles.module.scss:53)

## 1. 核心结论

这套 settings 菜单不是“点击后临时挂一个 popover，再关闭时卸载”的传统写法，而是：

1. 菜单节点常驻在 toolbar 内部。
2. React 只切换 `isVisible`。
3. CSS 通过 `enter / exit` 两个状态类控制打开关闭。
4. 菜单内容的 blur 不是每个 item 单独做，而是整个菜单容器统一做 `filter: blur(...)`。

所以它看起来像一整个菜单在“打开时清晰展开、关闭时整体虚化收回”。

## 2. 父层状态是怎么控制的

toolbar 里有两层状态：

```tsx
const [showSettings, setShowSettings] = useState(false);
const [showSettingsVisible, setShowSettingsVisible] = useState(false);
```

对应源码：[page-toolbar-css/index.tsx:430](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/index.tsx:430)

点击 settings 按钮时：

```tsx
<button
  className={styles.controlButton}
  onClick={(e) => {
    e.stopPropagation();
    hideTooltipsUntilMouseLeave();
    if (isDesignMode) closeDesignMode();
    setShowSettings(!showSettings);
  }}
>
  <IconGear size={24} />
</button>
```

对应源码：[page-toolbar-css/index.tsx:3798](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/index.tsx:3798)

随后用 `useEffect` 把用户意图同步成视觉状态：

```tsx
useEffect(() => {
  if (showSettings) {
    setShowSettingsVisible(true);
  } else {
    setTooltipsHidden(false);
    setSettingsPage("main");
    const timer = originalSetTimeout(() => setShowSettingsVisible(false), 0);
    return () => clearTimeout(timer);
  }
}, [showSettings]);
```

对应源码：[page-toolbar-css/index.tsx:636](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/index.tsx:636)

这两个状态的职责是：

- `showSettings`：交互层，表示用户想开还是想关
- `showSettingsVisible`：视觉层，决定当前面板走 `enter` 还是 `exit`

## 3. 为什么它关闭时不会闪断

关键在这里：

```tsx
<SettingsPanel
  ...
  isVisible={showSettingsVisible}
  ...
/>
```

对应源码：[page-toolbar-css/index.tsx:3986](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/index.tsx:3986)

`SettingsPanel` 一直都在 DOM 里，不是条件渲染。

也就是说：

- 打开时：同一个节点从 `exit` 切到 `enter`
- 关闭时：同一个节点从 `enter` 切到 `exit`

因为节点不被卸载，所以关闭动画不需要“延迟卸载”这种额外机制，也不会被中途截断。

这和 annotation popup 那种“先 exit，等 150ms 再卸载”的策略是两套不同思路。

## 4. 根容器的打开动画

settings 面板根节点：

```tsx
<div
  className={`${styles.settingsPanel} ${isVisible ? styles.enter : styles.exit}`}
  ...
>
```

对应源码：[settings-panel/index.tsx:50](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/index.tsx:50)

基础样式：

```scss
.settingsPanel {
  position: absolute;
  right: 5px;
  bottom: calc(100% + 0.5rem);
  overflow: hidden;
  border-radius: 16px;
}
```

对应源码：[settings-panel/styles.module.scss:68](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/styles.module.scss:68)

打开态：

```scss
&.enter {
  opacity: 1;
  transform: translateY(0) scale(1);
  filter: blur(0px);
  transition:
    opacity 0.2s ease,
    transform 0.2s ease,
    filter 0.2s ease;
}
```

对应源码：[settings-panel/styles.module.scss:128](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/styles.module.scss:128)

这说明菜单打开时同时做了三件事：

- `opacity` 恢复到 1
- `translateY` 回到 0
- `scale` 回到 1
- `blur` 从模糊恢复清晰

从视觉上看，就是菜单微微向上停住、轻微放大到位、同时内容变清晰。

## 5. 根容器的关闭动画

关闭态：

```scss
&.exit {
  opacity: 0;
  transform: translateY(8px) scale(0.95);
  filter: blur(5px);
  pointer-events: none;
  transition:
    opacity 0.1s ease,
    transform 0.1s ease,
    filter 0.1s ease;
}
```

对应源码：[settings-panel/styles.module.scss:138](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/styles.module.scss:138)

关闭时的视觉组成是：

- `opacity: 1 -> 0`
- `translateY: 0 -> 8px`
- `scale: 1 -> 0.95`
- `filter: blur(0px) -> blur(5px)`

也就是菜单在消失时会：

- 稍微向下沉
- 稍微缩小
- 同时整体虚化

这个组合比单纯淡出更有“收回去”的感觉。

## 6. 你提到的 blur animation，准确写法是什么

这里最需要说清楚。

当前实现里，并没有给菜单内部每一行单独写 `blur` keyframe。真正的 blur 动画是直接作用在整块 `.settingsPanel` 容器上：

```scss
&.enter {
  filter: blur(0px);
}

&.exit {
  filter: blur(5px);
}
```

这样做有两个效果：

1. 背景、标题、按钮、文字、输入控件会一起参与模糊。
2. 模糊和位移、缩放、透明度是同一个时间轴上的，所以关闭时看起来像整块菜单被整体“虚化收掉”。

所以更精确的工程描述应该是：

- 不是 item 级别 blur animation
- 是 panel 级别 blur transition
- 菜单内容只是共享了父容器 blur 的结果

这个写法的优点是干净。因为如果每一行单独 blur，视觉上会很碎，容易显得脏。

## 7. 为什么关闭更快，打开更慢

当前参数是：

- 打开：`0.2s`
- 关闭：`0.1s`

这个节奏很典型：

- 打开要让用户看到菜单被明确展开出来，所以稍慢一点
- 关闭应该尽快离场，避免拖泥带水，所以更快

再加上关闭时有 `blur(5px)`，就会形成很利落的“迅速虚化消退”体感。

## 8. 为什么退出态要禁用交互

退出态里有：

```scss
pointer-events: none;
```

对应源码：[settings-panel/styles.module.scss:142](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/styles.module.scss:142)

作用很直接：

- 菜单虽然还在播退出动画，但用户已经不应该再点到它
- 防止退出中的菜单挡住 toolbar 其它按钮
- 防止正在淡出的按钮还响应 hover 或 click

这类工具栏菜单只要有退出过渡，这一条基本都该加。

## 9. 菜单内部不是单页，还有一层页面滑动

这个 settings 菜单内部其实有两页：

- `main`
- `automations`

对应源码：[settings-panel/index.tsx:29](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/index.tsx:29)

主页面离开时：

```scss
.settingsPage.slideLeft {
  transform: translateX(-24px);
  opacity: 0;
  pointer-events: none;
}
```

自动化页默认状态：

```scss
.automationsPage {
  position: absolute;
  left: 24px;
  opacity: 0;
  pointer-events: none;
}
```

自动化页进入时：

```scss
.automationsPage.slideIn {
  transform: translateX(-24px);
  opacity: 1;
  pointer-events: auto;
}
```

对应源码：

- [settings-panel/styles.module.scss:196](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/styles.module.scss:196)
- [settings-panel/styles.module.scss:202](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/styles.module.scss:202)
- [settings-panel/styles.module.scss:219](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/styles.module.scss:219)

React 侧切法：

```tsx
<div className={`${styles.settingsPage} ${settingsPage === "automations" ? styles.slideLeft : ""}`}>
...
<div className={`${styles.settingsPage} ${styles.automationsPage} ${settingsPage === "automations" ? styles.slideIn : ""}`}>
```

对应源码：

- [settings-panel/index.tsx:61](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/index.tsx:61)
- [settings-panel/index.tsx:257](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/index.tsx:257)

所以 settings 菜单真正是三层动画叠在一起：

1. 面板整体打开/关闭
2. 面板整体 blur/clear
3. 面板内部页面 slide 切换

## 10. 菜单内部两个细节动画

### A. Output Detail 的文案切换

关键帧：

```scss
@keyframes cycleTextIn {
  0% {
    opacity: 0;
    transform: translateY(-6px);
  }
  100% {
    opacity: 1;
    transform: translateY(0);
  }
}
```

应用位置：

```scss
.cycleButtonText {
  display: inline-block;
  animation: cycleTextIn 0.2s ease-out;
}
```

React 触发方式：

```tsx
<span
  key={settings.outputDetail}
  className={styles.cycleButtonText}
>
  ...
</span>
```

对应源码：

- [settings-panel/styles.module.scss:1](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/styles.module.scss:1)
- [settings-panel/styles.module.scss:359](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/styles.module.scss:359)
- [settings-panel/index.tsx:111](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/index.tsx:111)

这里是典型的“用 `key` 强制重挂载，再让小动画重播”的写法。

### B. 主题切换按钮的 icon 动画

关键帧：

```scss
@keyframes themeIconIn {
  0% {
    opacity: 0;
    transform: scale(0.8) rotate(-30deg);
  }
  100% {
    opacity: 1;
    transform: scale(1) rotate(0deg);
  }
}
```

应用位置：

```scss
.themeIcon {
  animation: themeIconIn 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
}
```

React 触发方式：

```tsx
<span
  key={isDarkMode ? "sun" : "moon"}
  className={styles.themeIcon}
>
  {isDarkMode ? <IconSun size={20} /> : <IconMoon size={20} />}
</span>
```

对应源码：

- [settings-panel/styles.module.scss:53](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/styles.module.scss:53)
- [settings-panel/styles.module.scss:290](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/styles.module.scss:290)
- [settings-panel/index.tsx:78](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/index.tsx:78)

## 11. 定位和方向

默认位置是在 toolbar 上方：

```tsx
style={
  toolbarNearBottom
    ? { bottom: "auto", top: "calc(100% + 0.5rem)" }
    : undefined
}
```

对应源码：[settings-panel/index.tsx:52](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/index.tsx:52)

意思是：

- 平时显示在 toolbar 上方
- 如果 toolbar 靠近底部边缘，菜单就翻到下方

但它的 enter/exit 动画仍然统一使用 `translateY`，所以整体观感保持一致，不需要为上下位置写两套动效。

## 12. 复刻时应该照搬的结构

如果你要在自己的项目里复刻这套 settings 菜单，建议保留下面这几个原则：

1. 面板节点常驻，不要用条件卸载打断退出动画。
2. 面板级别统一做 `opacity + translateY + scale + blur`。
3. 退出态立刻 `pointer-events: none`。
4. 局部控件动画单独做，不要把所有细节都塞进根容器。
5. 多页内容切换单独做一层 `slide`，不要和菜单开关动画耦合。

最小骨架：

```tsx
const [open, setOpen] = useState(false);
const [visible, setVisible] = useState(false);

useEffect(() => {
  if (open) {
    setVisible(true);
  } else {
    const t = setTimeout(() => setVisible(false), 0);
    return () => clearTimeout(t);
  }
}, [open]);

return (
  <div className={clsx(styles.panel, visible ? styles.enter : styles.exit)}>
    ...
  </div>
);
```

```scss
.panel.enter {
  opacity: 1;
  transform: translateY(0) scale(1);
  filter: blur(0);
  transition:
    opacity 0.2s ease,
    transform 0.2s ease,
    filter 0.2s ease;
}

.panel.exit {
  opacity: 0;
  transform: translateY(8px) scale(0.95);
  filter: blur(5px);
  pointer-events: none;
  transition:
    opacity 0.1s ease,
    transform 0.1s ease,
    filter 0.1s ease;
}
```

## 13. 一句话总结

`agentation-main` 里悬浮 bar 的 settings 菜单，本质上是一块常驻面板，通过同一个 DOM 节点上的 `enter / exit` 切换，完成：

- 菜单整体的开关
- 菜单整体内容的 blur/clear
- 菜单内部页面的 slide 切换
- 个别文案和图标的小动画补充

如果只提炼一条最重要的实现原则，就是：

“把 blur 放在面板容器层，把细节动画放在局部控件层，而不是把所有动画都拆到每个菜单项上。”
