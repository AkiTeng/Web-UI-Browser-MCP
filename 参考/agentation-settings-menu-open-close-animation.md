# Agentation Settings 菜单打开关闭动画说明

这份文档只讲一件事：悬浮 bar 里点击 `settings` 按钮后，settings 菜单是怎么打开和关闭的。

参考源码：

- `package/src/components/page-toolbar-css/index.tsx`
- `package/src/components/page-toolbar-css/settings-panel/index.tsx`
- `package/src/components/page-toolbar-css/settings-panel/styles.module.scss`

关键位置：

- settings 按钮点击：[page-toolbar-css/index.tsx](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/index.tsx:3798)
- 状态同步：[page-toolbar-css/index.tsx](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/index.tsx:636)
- 面板渲染：[page-toolbar-css/index.tsx](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/index.tsx:3986)
- 面板状态类：[settings-panel/index.tsx](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/index.tsx:50)
- 打开/关闭过渡：[settings-panel/styles.module.scss](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/styles.module.scss:128)

## 1. 实现结论

这个 settings 菜单不是条件渲染的 popover，而是一个常驻在 toolbar 里的面板。打开和关闭都只是切换同一个 DOM 节点上的状态类：

- 打开：`exit -> enter`
- 关闭：`enter -> exit`

因为节点始终存在，所以关闭动画不会被卸载打断。

## 2. 触发入口

点击 gear 按钮时，toolbar 只做一件事：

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

## 3. 父层状态分两层

toolbar 里有两层状态：

```tsx
const [showSettings, setShowSettings] = useState(false);
const [showSettingsVisible, setShowSettingsVisible] = useState(false);
```

对应源码：[page-toolbar-css/index.tsx:430](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/index.tsx:430)

状态同步逻辑：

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

它们的职责是：

- `showSettings`：用户层面的开关意图
- `showSettingsVisible`：视觉层面的 enter/exit 状态

## 4. 为什么关闭时不需要延迟卸载

settings 面板一直都被渲染：

```tsx
<SettingsPanel
  ...
  isVisible={showSettingsVisible}
  ...
/>
```

对应源码：[page-toolbar-css/index.tsx:3986](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/index.tsx:3986)

这不是：

```tsx
{showSettings && <SettingsPanel />}
```

而是永远有一个 `SettingsPanel` 节点，只是 `isVisible` 不同。

所以它关闭时不需要“等动画结束再卸载”，因为根本没有卸载这一步。

## 5. 面板根节点怎么切状态

`SettingsPanel` 组件根节点：

```tsx
<div
  className={`${styles.settingsPanel} ${isVisible ? styles.enter : styles.exit}`}
  ...
>
```

对应源码：[settings-panel/index.tsx:50](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/page-toolbar-css/settings-panel/index.tsx:50)

这就是整个开关动画的核心。

## 6. 打开动画

打开态样式：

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

打开时会同时发生：

- 淡入到 `opacity: 1`
- 从轻微缩小恢复到 `scale(1)`
- 从轻微下偏移恢复到 `translateY(0)`
- 从模糊恢复到清晰 `blur(0px)`

视觉感受就是：菜单轻轻浮出并变清晰。

## 7. 关闭动画

关闭态样式：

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

关闭时会同时发生：

- 淡出到 `opacity: 0`
- 向下移动 `8px`
- 缩小到 `0.95`
- 增加模糊到 `blur(5px)`

同时立刻禁用交互：

- `pointer-events: none`

这样菜单虽然还在播退出动画，但用户已经无法点到它。

## 8. blur animation 的准确说法

这里的 blur 不是每个菜单项各自做，而是整块菜单容器统一做：

```scss
filter: blur(0px);
filter: blur(5px);
```

所以更准确的说法是：

- 这是 panel 级别的 blur transition
- 菜单文字、按钮、图标都一起被模糊
- 不是 item 级的独立 blur 动画

这也是它看起来比较干净的原因。

## 9. 动效节奏

时长分配是：

- 打开：`0.2s`
- 关闭：`0.1s`

这种节奏适合工具栏菜单：

- 打开稍微慢一点，让用户感觉到菜单展开
- 关闭更快一点，收得更利落

## 10. 最小复刻骨架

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

## 11. 一句话总结

Agentation 的 settings 菜单开关动画，本质上是“常驻面板 + `enter/exit` 状态切换 + 容器级 blur/scale/translate/opacity 组合过渡”。
