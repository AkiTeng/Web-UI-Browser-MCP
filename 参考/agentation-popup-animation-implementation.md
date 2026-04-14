# Agentation 悬浮弹窗出现/消失动画实现说明

这份说明基于 `agentation-main` 当前实现整理，目标是把它的悬浮弹窗动画拆成可以直接复刻的工程方案，而不是只描述“看起来像什么”。

参考源码：

- `package/src/components/annotation-popup-css/index.tsx`
- `package/src/components/annotation-popup-css/styles.module.scss`

关键位置：

- 动画状态机：[index.tsx](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/index.tsx:93)
- 进入/退出时序：[index.tsx](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/index.tsx:108)
- 取消关闭时延后卸载：[index.tsx](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/index.tsx:149)
- 弹窗类名拼装：[index.tsx](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/index.tsx:179)
- 进入/退出/抖动关键帧：[styles.module.scss](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/styles.module.scss:22)
- 弹窗容器状态类：[styles.module.scss](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/styles.module.scss:67)
- 折叠区展开动画：[styles.module.scss](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/styles.module.scss:166)

## 1. 整体结论

这套弹窗动画不是 `framer-motion` 做的，而是一个非常明确的三层结构：

1. React 用状态控制当前处于 `initial / enter / entered / exit` 哪个阶段。
2. CSS keyframes 只负责视觉过渡，不负责决定何时挂载或卸载。
3. `setTimeout` 负责把“开始进入”“进入完成”“退出完成后通知父级卸载”串起来。

所以它的本质不是“一个自动会动的弹窗组件”，而是：

- React 决定什么时候切状态
- CSS 决定每个状态长什么样
- 定时器保证状态切换和动画时长严格对齐

## 2. 进入动画是怎么启动的

弹窗初始化时，`animState` 先是 `"initial"`：

```ts
const [animState, setAnimState] =
  useState<"initial" | "enter" | "entered" | "exit">("initial");
```

对应源码：[index.tsx:93](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/index.tsx:93)

这个初始态不会显式加任何动画 class，但 `.popup` 基础样式本身已经把透明度设成 `0`：

```scss
.popup {
  position: fixed;
  transform: translateX(-50%);
  opacity: 0;
}
```

对应源码：[styles.module.scss:67](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/styles.module.scss:67)

组件挂载后，`useEffect` 立刻做三件事：

```ts
originalSetTimeout(() => {
  setAnimState("enter");
}, 0);

const enterTimer = originalSetTimeout(() => {
  setAnimState("entered");
}, 200);

const focusTimer = originalSetTimeout(() => {
  // 聚焦 textarea
}, 50);
```

对应源码：[index.tsx:108](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/index.tsx:108)

这三个定时器分别解决三个不同问题：

- `0ms`：把状态从 `initial` 切到 `enter`，确保浏览器先提交一次初始样式，再开始 CSS animation。这样进入动画不会丢。
- `200ms`：进入动画结束后切到 `entered`，让组件回到一个稳定静止态，而不是一直挂在 animation class 上。
- `50ms`：等弹窗基本出现后再聚焦输入框，避免刚挂载时马上抢焦点造成视觉和交互不稳定。

这里特别用了 `originalSetTimeout`，不是裸 `setTimeout`。原因从注释里可以看出来：他们的环境里有一个 “freeze animations” 补丁，这里需要绕开它，确保弹窗动画时序不被全局冻结逻辑干扰。

## 3. 进入动画本身长什么样

进入关键帧：

```scss
@keyframes popupEnter {
  from {
    opacity: 0;
    transform: translateX(-50%) scale(0.95) translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateX(-50%) scale(1) translateY(0);
  }
}
```

对应源码：[styles.module.scss:22](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/styles.module.scss:22)

触发类：

```scss
&.enter {
  animation: popupEnter 0.2s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
}
```

对应源码：[styles.module.scss:90](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/styles.module.scss:90)

这个进入动画的视觉组成可以拆成三层：

- `opacity: 0 -> 1`
- `scale: 0.95 -> 1`
- `translateY: 4px -> 0`

再加上始终保留的 `translateX(-50%)`，意味着弹窗始终以“水平居中锚点”为定位基准。

这点非常关键。`translateX(-50%)` 不是装饰，它是整个组件定位稳定性的核心：

- 父组件给它一个 `left`
- 弹窗根节点始终用 `translateX(-50%)` 把自己以这个点为中心对齐
- 进入、退出、抖动动画都必须把这段 transform 一起写进去

如果你在复刻时漏掉这段，动画一播放，弹窗就会横向跳位。

## 4. 为什么进入后还要切到 `entered`

进入动画结束后，他们没有停留在 `enter`，而是显式切到 `entered`：

```ts
const enterTimer = originalSetTimeout(() => {
  setAnimState("entered");
}, 200);
```

以及：

```scss
&.entered {
  opacity: 1;
  transform: translateX(-50%) scale(1) translateY(0);
}
```

对应源码：

- [index.tsx:115](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/index.tsx:115)
- [styles.module.scss:95](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/styles.module.scss:95)

这么做有三个目的：

- 给弹窗一个稳定静止状态，避免 animation class 长期挂着。
- 给后续 `shake` 动画提供一个确定的起点。
- 避免浏览器在动画结束后保留一些中间插值状态，影响后续 transform 叠加。

所以这套实现不是“挂载就播一次 CSS 动画”这么简单，而是明确分成：

- `initial`：隐藏、未开始
- `enter`：正在出现
- `entered`：已经稳定显示
- `exit`：正在消失

这是一个非常标准、非常适合工程复用的小状态机。

## 5. 消失动画怎么做

关闭时不是立刻卸载，而是先进入 `exit`：

```ts
const handleCancel = useCallback(() => {
  setAnimState("exit");
  cancelTimerRef.current = originalSetTimeout(() => {
    onCancel();
  }, 150);
}, [onCancel]);
```

对应源码：[index.tsx:149](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/index.tsx:149)

退出关键帧：

```scss
@keyframes popupExit {
  from {
    opacity: 1;
    transform: translateX(-50%) scale(1) translateY(0);
  }
  to {
    opacity: 0;
    transform: translateX(-50%) scale(0.95) translateY(4px);
  }
}
```

以及：

```scss
&.exit {
  animation: popupExit 0.15s ease-in forwards;
}
```

对应源码：

- [styles.module.scss:33](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/styles.module.scss:33)
- [styles.module.scss:100](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/styles.module.scss:100)

这说明它的关闭流程是：

1. 用户点击 `Cancel` 或按 `Escape`
2. 组件内部先切到 `exit`
3. 播放 150ms 退出动画
4. 动画播完之后，才调用 `onCancel`
5. 父组件收到 `onCancel` 后再真正卸载弹窗

这就是为什么它不会出现“点关闭瞬间直接消失”的硬切问题。

## 6. 父组件也可以强制触发退出

组件还支持一个外部的 `isExiting`：

```ts
useEffect(() => {
  if (isExiting && animState !== "exit") {
    setAnimState("exit");
  }
}, [isExiting, animState]);
```

对应源码：[index.tsx:101](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/index.tsx:101)

这说明它的退出通道有两条：

- 内部主动关闭：`handleCancel()`
- 父级外部驱动：传 `isExiting=true`

这很实用。因为真实产品里，弹窗关闭不一定都来自弹窗自己：

- 切换选区
- 点了别的目标
- 外部状态变化
- 父容器准备整体卸载

如果只支持内部关闭，父组件会很难和动画协同。这里把退出状态暴露出来，父级就能先发“开始退出”的信号，再等合适时机移除节点。

## 7. 为什么 submit 没有自己做退出动画

提交逻辑是：

```ts
const handleSubmit = useCallback(() => {
  if (!text.trim()) return;
  onSubmit(text.trim());
}, [text, onSubmit]);
```

对应源码：[index.tsx:157](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/index.tsx:157)

它没有在内部先 `setAnimState("exit")` 再提交。

这说明作者默认的设计是：

- `submit` 以后怎么关，由父组件决定
- 有的场景提交后可能立刻切换到别的 UI
- 有的场景可能先保存，再触发退出

也就是说，`cancel` 是组件内强约束路径，`submit` 是交给父组件编排的弱约束路径。

这个区分是合理的。因为“取消”几乎总是直接关闭，而“提交”不一定。

## 8. 抖动动画为什么不会把弹窗抖偏

组件暴露了一个 `shake()` 方法给父级：

```ts
useImperativeHandle(ref, () => ({
  shake,
}), [shake]);
```

对应源码：[index.tsx:144](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/index.tsx:144)

`shake` 内部逻辑：

```ts
const shake = useCallback(() => {
  if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
  setIsShaking(true);
  shakeTimerRef.current = originalSetTimeout(() => {
    setIsShaking(false);
    focusBypassingTraps(textareaRef.current);
  }, 250);
}, []);
```

对应源码：[index.tsx:135](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/index.tsx:135)

对应样式：

```scss
&.entered.shake {
  animation: shake 0.25s ease-out;
}
```

对应源码：[styles.module.scss:105](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/styles.module.scss:105)

关键帧：

```scss
@keyframes shake {
  0%, 100% {
    transform: translateX(-50%) scale(1) translateY(0) translateX(0);
  }
  20% {
    transform: translateX(-50%) scale(1) translateY(0) translateX(-3px);
  }
  40% {
    transform: translateX(-50%) scale(1) translateY(0) translateX(3px);
  }
}
```

对应源码：[styles.module.scss:44](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/styles.module.scss:44)

它不会抖偏的原因只有一个：作者把基础定位 transform 也完整写进了 shake keyframes。

如果写成单纯的：

```scss
transform: translateX(-3px);
```

那原本用于居中的 `translateX(-50%)` 会被覆盖，弹窗就会瞬间跑位。这里的写法是正确的工程写法。

## 9. 聚焦为什么要延后，而且要绕过 focus trap

弹窗挂载后 50ms 才去聚焦 `textarea`：

```ts
const focusTimer = originalSetTimeout(() => {
  const textarea = textareaRef.current;
  if (textarea) {
    focusBypassingTraps(textarea);
    textarea.selectionStart = textarea.selectionEnd = textarea.value.length;
    textarea.scrollTop = textarea.scrollHeight;
  }
}, 50);
```

对应源码：[index.tsx:118](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/index.tsx:118)

`focusBypassingTraps()` 做的事情更细：

- 临时监听 `focusin/focusout`
- `stopImmediatePropagation()`
- 手动 `el.focus()`
- 再移除监听

这说明他们遇到过外部焦点管理器抢焦点的问题，比如 Radix 的 `FocusScope`。

这部分虽然不是视觉动画，但和动画手感直接相关。因为如果弹窗刚出现就被外部 focus trap 把焦点抢走，用户体感上会像是：

- 弹窗出现不稳定
- 光标没进去
- 键盘输入失效

所以这一步其实是“交互动效”的一部分。

## 10. 折叠区不是 keyframes，而是高度过渡技巧

弹窗头部点开后，可以展开 computed styles 区块。这里没有用 JS 去算高度，也没有用 `max-height` 猜值，而是用了更稳的 CSS Grid 技巧：

```scss
.stylesWrapper {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 0.3s cubic-bezier(0.16, 1, 0.3, 1);

  &.expanded {
    grid-template-rows: 1fr;
  }
}

.stylesInner {
  overflow: hidden;
}
```

对应源码：[styles.module.scss:166](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/styles.module.scss:166)

好处很明确：

- 不需要测量内容高度
- 内容多少都能自然展开
- 动画比较平滑
- 没有 `max-height: 999px` 这类脆弱写法

同时，箭头图标旋转是独立做的：

```scss
.chevron {
  transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);

  &.expanded {
    transform: rotate(90deg);
  }
}
```

对应源码：[styles.module.scss:149](/Users/aki/Aki/Web%20UI%20Browser%20MCP/参考/agentation-main/package/src/components/annotation-popup-css/styles.module.scss:149)

也就是说，这个弹窗里其实叠了三套不同性质的动效：

- 整体出现/消失：keyframes
- 抖动反馈：keyframes
- 局部内容展开：transition

职责分得很清楚。

## 11. 真实的状态流转图

如果把整个弹窗的生命周期写成状态图，基本就是：

```text
mount
  -> initial
  -> enter      (0ms)
  -> entered    (200ms)

cancel / esc / parent isExiting
  -> exit
  -> parent unmount (150ms later)

invalid outside interaction
  -> entered + shake
  -> entered
```

这张图比单看 CSS 更接近实际实现。

## 12. 复刻时最容易踩的坑

### 坑 1：只写 CSS，不做 `entered` 稳态

结果通常是：

- 进入后状态不稳定
- 抖动动画和进入动画互相覆盖
- 后续 transform 类很难叠加

### 坑 2：退出时立刻卸载

结果是：

- 看不到退出动画
- 关闭手感很硬

正确做法是：

- 先切 `exit`
- 再延迟卸载

### 坑 3：动画里漏掉定位 transform

这个项目的定位核心是 `translateX(-50%)`。任何覆盖 `transform` 的动画都必须把它一并带上，不然就会横向跳位。

### 坑 4：展开内容用 `height: auto`

CSS 无法直接平滑过渡 `height: auto`。这里用 `grid-template-rows` 是对的，复刻时建议照搬思路。

### 坑 5：动画刚开始就强制抢焦点

如果你的页面里还有 modal、popover、focus scope，最好像这里一样延后一点，并对焦点管理做兼容。

## 13. 可直接复刻的最小实现骨架

### React

```tsx
const [animState, setAnimState] =
  useState<"initial" | "enter" | "entered" | "exit">("initial");

useEffect(() => {
  const t1 = setTimeout(() => setAnimState("enter"), 0);
  const t2 = setTimeout(() => setAnimState("entered"), 200);
  return () => {
    clearTimeout(t1);
    clearTimeout(t2);
  };
}, []);

function close() {
  setAnimState("exit");
  setTimeout(() => {
    onClose();
  }, 150);
}

const className = clsx(
  styles.popup,
  animState === "enter" && styles.enter,
  animState === "entered" && styles.entered,
  animState === "exit" && styles.exit
);
```

### CSS

```scss
.popup {
  position: fixed;
  transform: translateX(-50%);
  opacity: 0;
}

.popup.enter {
  animation: popupEnter 0.2s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
}

.popup.entered {
  opacity: 1;
  transform: translateX(-50%) scale(1) translateY(0);
}

.popup.exit {
  animation: popupExit 0.15s ease-in forwards;
}

@keyframes popupEnter {
  from {
    opacity: 0;
    transform: translateX(-50%) scale(0.95) translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateX(-50%) scale(1) translateY(0);
  }
}

@keyframes popupExit {
  from {
    opacity: 1;
    transform: translateX(-50%) scale(1) translateY(0);
  }
  to {
    opacity: 0;
    transform: translateX(-50%) scale(0.95) translateY(4px);
  }
}
```

## 14. 如果你要在自己的项目里复刻，建议保留哪些参数

建议先直接沿用这几个参数，再按视觉需要微调：

- enter 时长：`200ms`
- enter easing：`cubic-bezier(0.34, 1.56, 0.64, 1)`
- exit 时长：`150ms`
- exit easing：`ease-in`
- enter/exit 位移：`translateY(4px)`
- enter/exit 缩放：`0.95 -> 1`
- shake 时长：`250ms`
- accordion 时长：`300ms`
- accordion easing：`cubic-bezier(0.16, 1, 0.3, 1)`

这几个参数组合出来的体感是：

- 出现时有一点弹性，但不过分
- 关闭更快，更干脆
- 局部折叠比整体出现略慢一点，阅读感更自然

## 15. 一句话总结

`agentation-main` 的悬浮弹窗动画，本质上是一个“有稳定状态机的 CSS 动画弹窗”：

- 用 `initial / enter / entered / exit` 管生命周期
- 用 `setTimeout` 对齐动画时长和卸载时机
- 用完整的 transform 链保证定位不跳
- 用 `grid-template-rows` 处理局部展开

如果你要把这套方案移植到自己的悬浮弹窗里，最该照搬的不是视觉数值本身，而是这套“状态机 + 延迟卸载 + 稳态 class”的组织方式。
