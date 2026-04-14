# 如何写一个“保护所有可控属性”的 Glass UI 控件

> 参考文章：[`Liquid Glass in the Browser: Refraction with CSS and SVG`](https://kube.io/blog/liquid-glass-css-svg/)  
> 文章发布日期：2025-09-04  
> 本文不是逐字翻译，而是基于原文思路整理成适合工程落地的设计文档，重点是：如何把 Glass UI 做成一个可复用、可控、可降级、可维护的组件。

## 1. 目标定义

这里的“保护里面所有可控属性”，不应理解为“把所有内部参数都开放出来”，而应理解为：

- 对业务层开放真正有语义的控制项
- 对容易破坏视觉一致性和性能的底层参数进行封装
- 对非法值、危险组合、兼容性问题做内部兜底
- 对不同浏览器能力做自动降级

一个合格的 Glass UI 控件，应该做到：

- 外层 API 简洁稳定
- 内部光学计算可替换
- 视觉效果不会因为业务层乱传参数而崩掉
- 不支持真实折射时仍能退化为普通玻璃态

---

## 2. 文章的核心技术结论

这篇文章最重要的点，不是普通 `backdrop-filter: blur()`，而是把“玻璃感”拆成了两个部分：

1. **折射**
2. **边缘高光**

作者用的技术路线是：

1. 定义一个玻璃边缘的表面函数
2. 根据表面曲率算出法线和位移
3. 把位移向量场编码成 SVG displacement map
4. 用 `<feDisplacementMap>` 让背景产生折射
5. 再叠加 specular highlight 作为玻璃高光

从工程角度看，这条链路可以概括为：

```txt
表面函数 -> 法线/位移 -> 位移图 -> SVG Filter -> Backdrop Filter -> 高光层
```

---

## 3. 原文里最值得保留的约束

文章为了让计算可用，做了几个很重要的近似假设：

- 环境介质默认是空气
- 玻璃折射率偏向 `1.5`
- 只考虑一次折射
- 背景与玻璃平面平行
- 不做透视模拟
- 主要从圆形/圆角拉伸形状出发

这意味着你在做 Glass UI 组件时，不应该试图做一个“完整光学引擎”，而应该做一个**UI 近似模型**。  
这个界线很重要，否则复杂度会立刻失控。

---

## 4. 为什么要“分层暴露属性”

如果你直接把所有滤镜参数、采样参数、向量参数都暴露出去，组件会出现几个问题：

- 业务层很难理解参数真实含义
- 参数组合容易互相冲突
- 调参会破坏视觉一致性
- 尺寸变化会频繁触发位移图重建
- 兼容性 fallback 逻辑会失控

所以正确做法是：

- **只暴露语义化参数**
- **把实现性参数锁在内部**

这是“保护所有可控属性”的核心。

---

## 5. 推荐的属性分层

## 5.1 业务层公开属性

这一层给页面开发者使用：

```ts
type GlassSurface = "convex-squircle" | "convex-circle" | "lip";

type GlassUIProps = {
  width?: number | string;
  height?: number | string;
  radius?: number;

  surface?: GlassSurface;
  refraction?: number;
  blur?: number;

  tint?: string;
  tintOpacity?: number;

  highlightOpacity?: number;
  highlightAngle?: number;

  disabled?: boolean;
  interactive?: boolean;

  fallback?: "auto" | "blur" | "solid" | "none";
  children?: React.ReactNode;
};
```

这些属性都有清晰语义，不会把业务层直接暴露到底层图像管线。

## 5.2 设计系统维护者可调属性

这一层只建议在组件库内部或设计系统主题层开放：

- `bezelWidth`
- `thickness`
- `saturation`
- `shadowOpacity`
- `borderOpacity`
- `profileBias`

这些参数会影响光学边缘和整体风格，但不适合让普通业务页面直接传。

## 5.3 必须内部封装的属性

以下参数建议完全不对外暴露：

- `sampleCount`
- `derivativeDelta`
- displacement map 的原始 RGBA 数据
- `xChannelSelector`
- `yChannelSelector`
- filter primitive 组合顺序
- displacement map 缓存 key 规则
- 位移图重建策略

它们属于实现细节，不属于组件能力。

---

## 6. 组件的正确结构

不要把 Glass UI 写成一个只加类名的单层 `div`。  
推荐拆成下面四层：

```txt
GlassRoot
├─ GlassBackdropLayer
├─ GlassTintLayer
├─ GlassHighlightLayer
└─ GlassContent
```

### 6.1 `GlassRoot`

负责：

- 尺寸
- 圆角
- 裁切
- 状态 class
- CSS 变量注入

### 6.2 `GlassBackdropLayer`

负责：

- 应用真实折射滤镜
- 或在不支持环境下退化为普通 blur

### 6.3 `GlassTintLayer`

负责：

- 给玻璃本体一个半透明染色
- 控制玻璃偏白、偏冷、偏暖等视觉风格

### 6.4 `GlassHighlightLayer`

负责：

- 顶部高光
- 内描边
- 边缘亮线
- 可选 bloom

### 6.5 `GlassContent`

负责：

- 放业务内容
- 保证文字与图标不被滤镜污染
- 管理内边距和交互

---

## 7. 文章对应的实现逻辑

## 7.1 表面函数

文章通过高度函数来描述玻璃边缘形状。  
你可以把它抽象成：

```ts
type SurfaceFn = (x: number) => number;
```

其中：

- `x=0` 表示边缘外侧
- `x=1` 表示进入内部平坦区域

推荐保留三种 profile：

- `convex-circle`
- `convex-squircle`
- `lip`

对于 UI 组件来说：

- `convex-squircle` 最稳，适合按钮、输入框、面板
- `lip` 更适合 slider、switch 一类边缘更明显的控件

## 7.2 法线与导数

原文思路是通过导数近似来计算表面法线：

```ts
const derivative = (f(x + d) - f(x - d)) / (2 * d);
const normal = { x: -derivative, y: 1 };
```

这一步决定了每个点的折射方向。

## 7.3 位移对称性

文章提到一个很重要的优化点：

- 距边界相同的点，位移幅度相同
- 所以可以沿一个半径先算出 displacement profile
- 再把它映射到整个圆角区域

这对组件实现非常关键，因为它决定了你不必每次都从头做全区域模拟。

## 7.4 向量场编码成位移图

原文用 `<feDisplacementMap>`，并约定：

- `R` 表示 X 位移
- `G` 表示 Y 位移
- `128` 是中性值

映射方式可写成：

```ts
const r = 128 + x * 127;
const g = 128 + y * 127;
const b = 128;
const a = 255;
```

这里的 `x` 和 `y` 是归一化后的位移向量分量。

## 7.5 用 `scale` 还原真实位移

文章中另一个非常适合做组件封装的点是：

- 先把位移归一化
- 再把最大位移量作为 `<feDisplacementMap scale>` 使用

这带来一个工程好处：

- 改变“折射强度”时，可以直接调 `scale`
- 不必每次都重建整张 displacement map

也就是说，`refraction` 应该被设计成一个**轻量属性**。

---

## 8. 参数应该分成“轻量更新”和“重型更新”

这是做成可维护控件的关键。

## 8.1 轻量更新属性

这些变化时，尽量不要重建位移图：

- `refraction`
- `blur`
- `tint`
- `tintOpacity`
- `highlightOpacity`
- `highlightAngle`

处理方式：

- 改 CSS 变量
- 改 `<feDisplacementMap scale>`
- 改独立高光层样式

## 8.2 重型更新属性

这些变化时，才重建 displacement map：

- `width`
- `height`
- `radius`
- `surface`
- `bezelWidth`
- `thickness`

处理方式：

- 重新生成位移图
- 更新 filter ID 或缓存内容

---

## 9. 组件内部必须做的保护机制

## 9.1 参数钳制

所有公开参数都应该做 `clamp`：

```ts
function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}
```

例如：

- `refraction: 0 ~ 1.5`
- `blur: 0 ~ 24`
- `highlightOpacity: 0 ~ 1`
- `radius: 0 ~ min(width, height) / 2`

## 9.2 几何合法性修正

例如：

- `bezelWidth` 不能大于短边的一半
- `thickness` 不能大于可视范围
- `radius` 不能超过组件实际可用尺寸

不要把非法值直接抛给浏览器。

## 9.3 重建节流

如果控件尺寸跟随容器变化，必须避免高频重建：

- 使用 `ResizeObserver`
- 使用 `requestAnimationFrame`
- 或短时间 `debounce`

否则在 resize、动画、拖拽中会非常卡。

## 9.4 缓存

建议用以下维度做缓存 key：

```txt
width + height + radius + surface + bezelWidth + thickness + devicePixelRatio
```

如果 key 不变，直接复用已有 displacement map。

## 9.5 兼容性降级

原文明确指出：

- 基于 SVG filter 的 `backdrop-filter` 方案主要适用于 Chromium
- Safari / Firefox 不能把它当成稳定生产能力来依赖

所以组件必须内置：

### `refractive` 模式

- Chromium 能力可用时启用真实折射

### `blur` 模式

- 不支持时自动退化为：
  - `backdrop-filter: blur(...)`
  - 半透明 tint
  - 边缘描边
  - 顶部高光

### `solid` 模式

- 极弱环境下退化为普通半透明面板

---

## 10. 推荐的 CSS 层设计

```css
.glass-root {
  position: relative;
  overflow: hidden;
  border-radius: var(--glass-radius);
  isolation: isolate;
}

.glass-backdrop {
  position: absolute;
  inset: 0;
  border-radius: inherit;
}

.glass-tint {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: var(--glass-tint);
  opacity: var(--glass-tint-opacity);
  pointer-events: none;
}

.glass-highlight {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  background:
    linear-gradient(
      135deg,
      rgba(255, 255, 255, 0.54) 0%,
      rgba(255, 255, 255, 0.16) 18%,
      rgba(255, 255, 255, 0) 42%
    );
  mix-blend-mode: screen;
  opacity: var(--glass-highlight-opacity);
}

.glass-content {
  position: relative;
  z-index: 1;
}
```

这里最重要的原则是：

- 背景折射和内容层分离
- 高光层不能挡点击
- 内容不能被一起滤镜化

---

## 11. `Specular Highlight` 的实现要点

你截图里的这一段，核心不是“又加一层白色渐变”，而是：

- 高光只出现在边缘附近
- 高光强弱跟边缘法线方向有关
- 高光方向由一个固定光源角度控制

原文对这部分的判断是：Apple 看起来更像在做一个 **rim light**，也就是沿玻璃边缘出现的高光，而不是完整物理高光模型。

所以从组件实现角度，推荐把它理解为：

```txt
边缘遮罩 x 法线方向匹配度 x 高光强度
```

## 11.1 它在视觉上到底做了什么

如果只有折射，没有高光，控件会像“扭曲过的透明塑料”。  
真正让它更像玻璃的，是边缘那一圈会随着光照方向变化的亮线。

你图里的效果有几个特征：

- 亮线主要沿外轮廓分布
- 某些边更亮，某些边更暗
- 亮度随着 `specular angle` 旋转
- 中间区域几乎不亮

这说明高光层至少需要两个输入：

1. **边缘权重**
2. **方向权重**

## 11.2 最推荐的组件属性

建议把这部分对外暴露成下面这些高层属性：

```ts
type GlassHighlightProps = {
  highlightOpacity?: number;   // 总强度
  highlightAngle?: number;     // 光源方向
  highlightWidth?: number;     // 高光带宽度
  highlightSoftness?: number;  // 羽化程度
  highlightColor?: string;     // 一般默认白色
};
```

建议默认值：

```ts
const highlightDefaults = {
  highlightOpacity: 0.28,
  highlightAngle: 60,
  highlightWidth: 0.12,
  highlightSoftness: 0.75,
  highlightColor: "rgba(255,255,255,0.95)",
};
```

不要把这些实现参数直接暴露：

- 法线采样步长
- 每像素角度计算细节
- mask 贴图分辨率
- blend mode 组合顺序

## 11.3 数学上怎么理解

设光照方向为单位向量 `L`，边缘某一点的法线为单位向量 `N`。  
则该点的高光匹配度可以近似为：

```ts
intensity = max(0, dot(N, L))
```

这代表：

- 法线越朝向光源，高光越强
- 背向光源时高光趋近于 0

如果想让高光更“尖”，可以增加一个指数：

```ts
intensity = Math.pow(Math.max(0, dot(N, L)), shininess)
```

其中：

- `shininess` 越大，高光越窄越锐利
- `shininess` 越小，高光越柔和

对于 UI 玻璃，不建议做成非常尖锐的镜面高光。  
多数情况下 `2 ~ 6` 的指数就够了。

## 11.4 光源方向如何从角度转成向量

```ts
function angleToVector(angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: Math.cos(rad),
    y: Math.sin(rad),
  };
}
```

例如 `highlightAngle = 60` 时：

- 光线更偏向右上到左下的视觉分布
- 胶囊左下和右上附近会出现更明显的亮边变化

## 11.5 边缘遮罩怎么做

只有方向权重还不够，因为这样整个表面都会发亮。  
你还需要一个“只在边缘生效”的遮罩。

最简单的方式是构造一个内缩边框带：

```txt
outer shape - inner shape = edge ring
```

实现方式可以有三种：

### CSS 近似版

- 用双层渐变
- 用伪元素 + `mask-composite`
- 或用 `border-image` 风格的边缘带

### SVG 版

- 用同形状 path
- 外轮廓减内轮廓形成 ring mask

### Canvas/ImageData 版

- 直接生成一张高光贴图

如果你是要做工程控件，建议：

- 低成本版本用 CSS
- 高保真版本用 SVG 或 Canvas

## 11.6 一个足够实用的 CSS 近似方案

下面这段比当前文档里的简化版更接近“有方向的 rim light”：

```css
.glass-highlight {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  overflow: hidden;
}

.glass-highlight::before {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: max(1px, calc(var(--glass-highlight-width, 0.12) * 100%));
  background:
    linear-gradient(
      var(--glass-highlight-angle, 60deg),
      rgba(255, 255, 255, 0) 0%,
      rgba(255, 255, 255, 0.95) 18%,
      rgba(255, 255, 255, 0.10) 34%,
      rgba(255, 255, 255, 0) 52%,
      rgba(255, 255, 255, 0.55) 82%,
      rgba(255, 255, 255, 0) 100%
    );
  opacity: var(--glass-highlight-opacity, 0.28);
  mix-blend-mode: screen;
  -webkit-mask:
    linear-gradient(#000 0 0) content-box,
    linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask:
    linear-gradient(#000 0 0) content-box,
    linear-gradient(#000 0 0);
  mask-composite: exclude;
  filter: blur(calc(var(--glass-highlight-softness, 0.75) * 8px));
}
```

这段的意义是：

- `padding` 决定高光 ring 的厚度
- `linear-gradient(angle)` 决定亮边方向
- `mask-composite` 只保留边缘区域
- `blur()` 让它更像玻璃高光，而不是生硬描边

这仍然是近似方案，但已经能明显接近你截图里的“沿边缘转动的亮线”。

## 11.7 更接近原文思路的 SVG/Canvas 方案

如果你要更精确，建议像位移图一样也生成一张 highlight map。  
流程如下：

1. 遍历组件边缘 ring 区域的像素
2. 计算该像素对应的边缘法线 `N`
3. 计算光照方向 `L`
4. 得到 `dot(N, L)`
5. 用 `pow()` 调整锐度
6. 将结果写入 alpha 或亮度通道
7. 最后叠加轻微 blur

伪代码：

```ts
function computeHighlightAlpha(nx: number, ny: number, lx: number, ly: number) {
  const dot = Math.max(0, nx * lx + ny * ly);
  return Math.pow(dot, 3.5);
}
```

生成贴图时再乘以边缘权重：

```ts
alpha = edgeMask * computeHighlightAlpha(nx, ny, lx, ly) * highlightOpacity;
```

最后叠加为：

```txt
highlight = highlightColor * alpha
```

这种方案的好处是：

- 高光分布更自然
- 能跟几何形状真正匹配
- 旋转 `highlightAngle` 时结果更可信

## 11.8 React 里应该怎么接

建议扩展组件 props：

```tsx
type GlassUIProps = {
  radius?: number;
  surface?: GlassSurface;
  refraction?: number;
  blur?: number;
  tint?: string;
  tintOpacity?: number;

  highlightOpacity?: number;
  highlightAngle?: number;
  highlightWidth?: number;
  highlightSoftness?: number;
  highlightColor?: string;

  fallback?: "auto" | "blur" | "solid" | "none";
  children?: React.ReactNode;
};
```

然后在组件里做安全收敛：

```tsx
const safe = {
  highlightOpacity: clamp(highlightOpacity ?? 0.28, 0, 1),
  highlightAngle: highlightAngle ?? 60,
  highlightWidth: clamp(highlightWidth ?? 0.12, 0.02, 0.3),
  highlightSoftness: clamp(highlightSoftness ?? 0.75, 0, 1.5),
  highlightColor: highlightColor ?? "rgba(255,255,255,0.95)",
};
```

再把这些值注入 CSS 变量：

```tsx
style={
  {
    "--glass-highlight-opacity": safe.highlightOpacity,
    "--glass-highlight-angle": `${safe.highlightAngle}deg`,
    "--glass-highlight-width": safe.highlightWidth,
    "--glass-highlight-softness": safe.highlightSoftness,
    "--glass-highlight-color": safe.highlightColor,
  } as React.CSSProperties
}
```

## 11.9 这部分也要区分轻量更新和重型更新

高光相关属性大多数都应视为轻量更新：

- `highlightOpacity`
- `highlightAngle`
- `highlightWidth`
- `highlightSoftness`
- `highlightColor`

如果你用的是 CSS 或 SVG gradient 近似方案，这些改动通常不需要重建 displacement map。  
如果你用的是逐像素生成 highlight map，那么只有：

- 形状变化
- 圆角变化
- ring 几何变化

才需要重建高光贴图。

## 11.10 实际工程建议

如果你的目标是做一个稳定、可复用的基础控件，建议按这两档实现：

### 基础版

- 用 CSS ring mask + directional gradient
- 成本低
- 易调参
- 适合大多数按钮、卡片、胶囊

### 高保真版

- 用 SVG/Canvas 生成 highlight map
- 跟位移图共享几何信息
- 更接近原文里的边缘法线驱动效果
- 适合设计系统核心组件

结论上，**你图里的这部分效果，当前 md 原本只写了一个简化近似版；现在这一节补充的，才是完整可实现的 Specular Highlight 设计说明。**

---

## 12. 推荐的 React 组件骨架

```tsx
type GlassSurface = "convex-squircle" | "convex-circle" | "lip";

type GlassUIProps = {
  radius?: number;
  surface?: GlassSurface;
  refraction?: number;
  blur?: number;
  tint?: string;
  tintOpacity?: number;
  highlightOpacity?: number;
  highlightAngle?: number;
  highlightWidth?: number;
  highlightSoftness?: number;
  highlightColor?: string;
  fallback?: "auto" | "blur" | "solid" | "none";
  children?: React.ReactNode;
};

export function GlassUI({
  radius = 20,
  surface = "convex-squircle",
  refraction = 0.85,
  blur = 8,
  tint = "rgba(255,255,255,0.16)",
  tintOpacity = 1,
  highlightOpacity = 0.28,
  highlightAngle = 60,
  highlightWidth = 0.12,
  highlightSoftness = 0.75,
  highlightColor = "rgba(255,255,255,0.95)",
  fallback = "auto",
  children,
}: GlassUIProps) {
  const safe = {
    radius: Math.max(0, radius),
    refraction: clamp(refraction, 0, 1.5),
    blur: clamp(blur, 0, 24),
    tintOpacity: clamp(tintOpacity, 0, 1),
    highlightOpacity: clamp(highlightOpacity, 0, 1),
    highlightAngle,
    highlightWidth: clamp(highlightWidth, 0.02, 0.3),
    highlightSoftness: clamp(highlightSoftness, 0, 1.5),
    highlightColor,
  };

  const mode = useGlassCapability(fallback);
  const filterId = useGlassFilter({ surface, radius: safe.radius });

  const backdropStyle =
    mode === "refractive"
      ? { backdropFilter: `url(#${filterId}) blur(${safe.blur}px)` }
      : mode === "blur"
      ? { backdropFilter: `blur(${safe.blur}px)` }
      : undefined;

  return (
    <div
      className="glass-root"
      style={
        {
          "--glass-radius": `${safe.radius}px`,
          "--glass-tint": tint,
          "--glass-tint-opacity": safe.tintOpacity,
          "--glass-highlight-opacity": safe.highlightOpacity,
          "--glass-highlight-angle": `${safe.highlightAngle}deg`,
          "--glass-highlight-width": safe.highlightWidth,
          "--glass-highlight-softness": safe.highlightSoftness,
          "--glass-highlight-color": safe.highlightColor,
        } as React.CSSProperties
      }
    >
      <div className="glass-backdrop" style={backdropStyle} />
      <div className="glass-tint" />
      <div className="glass-highlight" />
      <div className="glass-content">{children}</div>
    </div>
  );
}
```

上面这段代码重点不在功能完整，而在体现正确的职责划分：

- `useGlassCapability()` 决定走真实折射还是 fallback
- `useGlassFilter()` 负责位移图与 filter 构建
- 组件本身只消费一个受保护的高层 API

---

## 13. `useGlassFilter()` 应该负责什么

这个 hook 建议承担以下职责：

- 根据几何参数生成 displacement map
- 维护稳定的 `filterId`
- 缓存位移图
- 只在“重型参数”变化时重建
- 返回一个可以被 `backdrop-filter: url(#id)` 使用的 filter 标识

不要让页面组件自己管理这些细节。

建议输入：

```ts
type GlassFilterInput = {
  width: number;
  height: number;
  radius: number;
  surface: GlassSurface;
  bezelWidth: number;
  thickness: number;
};
```

建议输出：

```ts
type GlassFilterResult = {
  filterId: string;
  maxDisplacement: number;
  mode: "refractive" | "blur" | "solid";
};
```

---

## 14. 设计系统层面的最佳实践

如果这个控件是要进设计系统，而不是只写一次 demo，建议加下面这些策略。

## 14.1 提供预设，不只提供自由参数

比起让业务层自由调所有值，更推荐暴露预设：

```ts
type GlassPreset = "subtle" | "default" | "strong" | "panel" | "lens";
```

然后内部映射到一组安全参数。

例如：

- `subtle`：低折射、低高光、轻 blur
- `panel`：更大半径、更柔和 tint
- `lens`：更强折射、更窄 bezel

## 14.2 状态风格要系统化

建议默认支持：

- `default`
- `hover`
- `active`
- `disabled`
- `focused`

每个状态只允许影响：

- 高光强度
- 阴影
- tint 透明度
- 折射强度小范围波动

不要在状态切换时频繁改几何参数，否则会触发 map 重建。

## 14.3 内容对比度保护

Glass UI 最容易出问题的是文字可读性。  
建议增加：

- 最低前景对比度策略
- 在复杂背景上增加内容背板或内阴影
- 图标和文字颜色不要完全跟着背景走

---

## 15. 不要做成什么样

下面这些写法都不推荐：

### 14.1 不要把滤镜 primitive 公开给业务层

例如：

- `xChannelSelector`
- `feBlendMode`
- `kernelSize`

这会导致组件 API 没有边界。

### 14.2 不要把内容层和背景层混在一起滤镜

否则：

- 文本会糊
- 图标会被扭曲
- 可读性会明显下降

### 14.3 不要把尺寸变化做成逐帧重建

位移图重建是重操作，不能当普通动画属性来用。

### 14.4 不要假设所有浏览器都支持真实折射

如果没有 fallback，这个控件就不适合作为基础 UI 组件。

---

## 16. 最终推荐的工程方案

如果你的目标是做一个长期可维护的 Glass UI 基础控件，我建议采用下面这套策略：

1. 公开语义属性，不公开滤镜细节
2. 把参数分为轻量更新和重型更新
3. 用 `convex-squircle` 作为默认 profile
4. 用 `scale` 驱动折射强度，避免频繁重建 map
5. 把高光做成独立层，而不是混进 displacement 算法
6. 把 fallback 做成组件默认能力，而不是页面额外补丁
7. 提供 preset，减少业务层自由调参空间

---

## 17. 一句话结论

一个真正可复用的 Glass UI 控件，不是“把很多滤镜参数暴露出来”，而是把原文的这条技术链：

```txt
表面函数 -> 位移场 -> SVG 位移图 -> 真实折射 -> 高光叠加
```

封装成一个：

- **高层语义可控**
- **底层参数受保护**
- **支持缓存与重建隔离**
- **具备浏览器降级能力**

的组件系统。

---

## 参考链接

- 原文：<https://kube.io/blog/liquid-glass-css-svg/>
- MDN `feDisplacementMap`：<https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/feDisplacementMap>
- MDN `backdrop-filter`：<https://developer.mozilla.org/en-US/docs/Web/CSS/backdrop-filter>
