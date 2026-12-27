# 契约：品牌主色令牌

**版本**：005 · **日期**：2026-12-27 · **规格**：[../spec.md](../spec.md)

> 本契约定义**主色令牌**的取值、落点与豁免项。
> 它**扩展**（不取代）`specs/004-plasmo-ui-rebuild/contracts/popup-ui.md`。

---

## §1 令牌

### 1.1 基准值

```css
:root {
  /* 浅色与深色共用同一个基准值 —— FR-006 */
  --primary: 214 100% 50%;          /* = #0077FF */
  --primary-foreground: 0 0% 100%;  /* 浅色：白字压蓝底 */
}

@media (prefers-color-scheme: dark) {
  :root {
    --primary: 214 100% 50%;        /* 同值，MUST NOT 另立一套蓝 */
    --primary-foreground: 0 0% 9%;   /* 深色：改前景而非改底色 */
  }
}
```

**MUST NOT** 在任何组件里写死 `#0077FF` —— 那样深色模式无法分档，
Tooltip 也豁免不掉（FR-009）。

### 1.2 豁免项（保持中性）

| 令牌 | 值 | 为什么豁免 |
|------|-----|-----------|
| `--ring` | `0 0% 44.1%` / 深色 `0 0% 83.1%` | 焦点环要在**所有**背景上都可见；中性更稳（Q1） |
| Tooltip 气泡底色 | `bg-foreground text-background` | 阅读辅助；越蓝越吵（Q1） |
| `Badge` 默认变体 | `bg-secondary text-secondary-foreground` | 当前业务里几乎未用（Q1） |

---

## §2 落点表（实测逐处核对）

| # | 落点 | 代码位置 | 生效方式 | 裁决 |
|---|------|---------|---------|------|
| 1 | `→` 应用键高亮态 | `src/components/ConverterInput.tsx` | `bg-primary text-primary-foreground`（**已有**） | 改主色 |
| 2 | `Save` 按钮 | `src/components/FormatEditor.tsx` | `Button` default 变体 → `bg-primary`（**已有**） | 改主色 |
| 3 | 站点开关开启态 | `src/components/ui/switch.tsx` | `data-[state=checked]:bg-primary`（**已有**） | 改主色 |
| 4 | 自动消失时长滑块 | `src/components/ui/slider.tsx` | 填充条与滑块描边 `bg-primary`（**已有**） | 改主色 |
| 5 | 提取页执行按钮 | `src/tabs/json.tsx` | `Button` default 变体 → `bg-primary`（**已有**） | 改主色 |
| 6 | Tooltip 气泡底色 | `src/components/ui/tooltip.tsx` | `bg-primary` → **改回** `bg-foreground` | **豁免** |
| 7 | `Badge` 默认变体 | `src/components/ui/badge.tsx` | `bg-primary` → **改回** `bg-secondary` | **不改** |
| 8 | 焦点环 | `src/style.css` 的 `--ring` | 独立令牌，**不动** | **不改** |
| 9 | 浮层里的激活态（旧 `#2563eb`） | `src/content/content.css` | 随浮层重做 → 改用主色令牌 | **改主色** |
| 10 | 弹窗标题旁的品牌图标 | `src/popup.tsx` | 改为**矢量源本身**（20px） | 改图形 |

---

## §3 对比度

| 场景 | 底色 | 前景 | 对比度 | 结论 |
|------|------|------|--------|------|
| 浅色 · 主色按钮 | `#0077FF` | `#FFFFFF` | ≈ 4.1 : 1 | 低于 AA 正文 4.5:1，满足 UI 组件 3:1 |
| 浅色 · 主色按钮 | `#0077FF` | `#0B1220` | ≈ 4.6 : 1 | 达标（深色前景压蓝底） |
| 深色 · 纯 `#0077FF` | `#262626` | `#FFFFFF` | ≈ 4.1 : 1 | 同上 |
| 深色 · 提亮一档 `#3B9EFF` | `#262626` | `#0B1220` | ≈ 7.0 : 1 | 达标 |

> **规则**：默认「白字压蓝底」；**实测**判定不达标时，
> MUST 改用**同色相**的深色前景（`#0B1220`）或提亮值（`#3B9EFF`），
> **MUST NOT 把主色换成别的色相**（SC-010）。

---

## §4 验收

| # | 验收项 | 方法 |
|---|--------|------|
| A1 | 5 处主色落点的像素色值 == `#0077FF`（允许抗锯齿边缘偏差） | 抽查取色（SC-003） |
| A2 | 3 处豁免项仍为中性色 | 抽查取色（SC-004） |
| A3 | 浅色 / 深色两模式逐屏走查，**无残留**近黑 / 近白的主色 | 人工走查（SC-002） |
| A4 | 主色按钮上的文字在两模式下都清晰可读 | 对比度实测（SC-010） |
| A5 | 浮层里的激活态用的是**主色**，不再是旧蓝 `#2563eb` | 源码检索 + 走查（FR-009 落点 9） |
