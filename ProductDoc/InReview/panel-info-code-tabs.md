# Panel Info / Code Tab 切换

## 背景

Panel 头部目前只显示选中元素的 tag name（如 `<div>`）。需要在此位置新增 Info / Code 两个 tab，让用户可以在属性编辑视图和对应的 CSS 代码视图之间快速切换。

## 目标

- 不新增面板，不改变布局尺寸
- Info tab 保持现有所有功能不变
- Code tab 让用户直接看到、并复制各 section 对应的 CSS 代码

---

## 交互设计

### Tab 位置

Panel 头部（`floating-inspector-panel-header`）：

```
当前：  [ <div>              ] [×]
改后：  [ Info  |  Code      ] [×]
```

- 两个 tab 替换原有的 tag name 区域
- 关闭按钮位置不变
- 默认激活 Info tab

### Info Tab

行为与当前 Panel 完全一致，无变化。

### Code Tab

按当前 Panel 中实际渲染的 section 分组，每组显示该 section 对应的 CSS 属性和值。

Panel 现有 section 及对应 CSS 属性映射：

| Section      | 对应 CSS 属性                                                                 |
|--------------|-------------------------------------------------------------------------------|
| Fill         | `background-color`（含多层 fill 时展开为各层）                                |
| Typography   | `font-family` `font-weight` `font-size` `line-height` `letter-spacing` `text-align` `vertical-align` |
| Stroke       | `border` 系列（`border-width` `border-style` `border-color` 等）             |
| Effects      | `box-shadow` `opacity`                                                        |
| Size         | `width` `height`                                                              |
| Box Model    | `padding` `margin`                                                            |
| Layout       | `display` 及 flex/grid 子属性                                                 |
| Position     | `position` `top` `right` `bottom` `left` `z-index`                           |
| Shape        | `border-radius`                                                               |

每个 section 的代码块格式：

```
/* Typography */
font-family: "Inter", sans-serif;
font-size: 14px;
font-weight: 400;
line-height: 1.5;
letter-spacing: 0px;
text-align: left;
```

- 只展示 Panel 当前实际渲染的 section（隐藏的 section 不出现在 Code tab）
- 属性值直接取自 snapshot，与 Info tab 显示的值保持一致
- 每个 section 右上角有独立的复制按钮，点击复制该 section 的所有属性
- Code tab 整体不可编辑（只读展示）

---

## 验收标准

- [ ] 头部 tab 替换 tag name，Info / Code 文字清晰可点击
- [ ] 切换 tab 不触发面板重新定位，不影响拖动
- [ ] Info tab 与切换前行为完全一致
- [ ] Code tab 按 section 分组，每组标题与 Info tab 的 section title 一致
- [ ] 只有当前 snapshot 中存在的 section 才出现在 Code tab
- [ ] 每个 section 的复制按钮可独立复制该块 CSS
- [ ] 重新选中元素后，Code tab 内容随 snapshot 刷新

---

## 不在本期范围

- 代码高亮 / 语法着色
- 选择复制格式（CSS / Tailwind / JSON 等）
- 全部复制按钮（可后续迭代）
