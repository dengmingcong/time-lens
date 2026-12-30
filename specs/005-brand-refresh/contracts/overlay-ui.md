# 契约：页面内浮层（React + shadcn/ui · 多浮层共存）

**版本**：005 · **日期**：2026-12-27 · **规格**：[../spec.md](../spec.md)

> 本契约定义浮层的**渲染形态、隔离机制、交互行为与多浮层模型**。
> 它**扩展并细化**（不取代）：
> - `specs/001/contracts/popup-ui.md`（浮层的基本形态）
> - `specs/002/contracts/popup-actions.md`（复制 / 固定 / 关闭三个动作）
>
> ⚠️ 本轮**推翻了** 004 的「内容脚本零 UI 库」约定与「浮层版式不得改动」裁决。
> 历史口径的勘误位置见 [../plan.md](../plan.md#本轮推翻的已定约定--同步清单原则九)。

---

## §1 渲染形态

### 1.1 挂载点

```text
document.documentElement
└── <div id="timelens-root-<n>">        ← 宿主（每个浮层一个，id 唯一）
    │   style: all:initial !important  ← 阻断宿主页继承
    │   position:fixed / z-index:2147483647 / display:block
    └── #shadow-root (mode: 'closed')  ← 隔离边界
        ├── <style>  ← Tailwind 编译产物 + :host 令牌（字符串注入）
        └── #root     ← createRoot(shadowRoot) 的挂载点
            └── OverlayRoot (React)
```

**硬性规则**

| # | 规则 | 依据 |
|---|------|------|
| O1 | React 根 MUST **手动** `createRoot(shadowRoot)`；MUST NOT 用 Plasmo 的内容脚本自动挂载 | FR-034 |
| O2 | 影子根 MUST 是 **`closed`**；MUST NOT 改成 `open` | 既有隔离契约（延续） |
| O3 | 宿主 MUST 用 `all: initial`（逐条 `setProperty(..., 'important')`）阻断继承 | FR-038 |
| O4 | 每个浮层 MUST 拥有**唯一**的宿主 DOM 标识 | FR-042 |
| O5 | 浮层销毁时 MUST `root.unmount()` | 边界情况 |
| O6 | MUST NOT 用 `rem`；MUST NOT 让宿主页根字号影响尺寸 | FR-037 |

### 1.2 ⚠️ Plasmo 的自动挂载 MUST 避开

> **实测**：Plasmo 0.90.5 会把 **`.tsx` 内容脚本**自动包装成 Content Script UI，
> `createRoot(document.documentElement)` 把入口的 `default` export 渲进**页面 DOM**。
> 产物里会出现 `plasmo-overlay-` / `InlineCSUIContainer` 标记。

→ **入口 MUST 保持 `.ts`**（Q23），React 组件另放 `src/content/overlay/*.tsx`，
由入口 `createElement()` + `createRoot(shadowRoot)` 手动挂载。

```ts
// src/contents/timelens.ts（入口，.ts —— 不能写 JSX）
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { OverlayRoot } from '../content/overlay/OverlayRoot';

createRoot(mountPoint).render(createElement(OverlayRoot, props));
```

---

## §2 样式注入

### 2.1 注入方式

| # | 规则 | 依据 |
|---|------|------|
| O7 | 样式 MUST 以**字符串**形式注入影子根内（`data-text:` 机制） | FR-035 |
| O7b | 注入 MUST 走 **`adoptedStyleSheets`**（构造样式表），MUST NOT 用 `<style>` 元素 —— 后者会被**页面的 CSP** 挡掉 | 实测（见下） |
| O8 | MUST **移除**普通 `import '../content/content.css'` | 见 §2.2 |
| O9 | MUST NOT 经清单的 `css` 键投放（那是页面文档，不是影子根） | FR-035 |

### 2.2 ⚠️ 为什么 MUST 移除普通 import（实测）

| 导入方式 | 清单 `content_scripts[].css` | 后果 |
|---------|---------------------------|------|
| `import '../content/x.css'` + `data-text:` | `["x.<hash>.css"]` | Tailwind **preflight 注入宿主页** → 宿主页的 `h1`/`p`/`button` 被重置 ❌ |
| **只** `data-text:` | `[]` | 产物里**没有** CSS 资产 → 宿主页零污染 ✅ |

### 2.2b ⚠️ 为什么 MUST 用 `adoptedStyleSheets`（实测）

浮层活在**别人的页面**里 → **页面自己的 CSP 会管到浮层**。实测一个带
`Content-Security-Policy: default-src 'self'; style-src 'self'` 的页面
（GitHub / X / 银行等都有这种严格 CSP）：

| 注入方式 | 面板背景 | 圆角 | 阴影 |
|---------|---------|------|------|
| `<style>` 元素 | `rgba(0,0,0,0)`（**透明**） | `0px` | `none` |
| `adoptedStyleSheets` | `rgb(255,255,255)` | `10px` | 有 ✅ |

→ `<style>` 元素**被页面 CSP 挡掉了**（样式文本确实注入了 26 KB，但浏览器不应用）
→ 浮层在严格 CSP 的站点上**完全没有样式**。
而 `new CSSStyleSheet()` + `replaceSync()` 构造出来的样式表**不是资源**，
**不受页面 CSP 约束** → 同样的页面下样式照常生效（真实内容脚本 + 隔离世界实测 ✅）。

### 2.3 令牌 MUST 定义在 `:host`

```css
/* src/content/overlay/overlay-tokens.css */
@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  :host {
    --primary: 210.1 100% 52%;            /* = #0A84FF —— 与 src/style.css 同值 */
    --primary-foreground: 0 0% 100%; /* = #FFFFFF —— 与 src/style.css 同值 */
    --background: 0 0% 100%;
    --foreground: 0 0% 3.9%;
    --card: 0 0% 100%;
    --card-foreground: 0 0% 3.9%;
    --border: 0 0% 89.8%;
    --muted: 0 0% 96.1%;
    --muted-foreground: 0 0% 44.1%;
    --radius: 10px;   /* ⚠️ px，不是 0.625rem —— 见下方「为什么一律 px」 */
  }

  @media (prefers-color-scheme: dark) {
    :host {
      --background: 0 0% 3.9%;
      --foreground: 0 0% 98%;
      --card: 0 0% 15.5%;
      --card-foreground: 0 0% 98%;
      --border: 0 0% 24%;
      --muted: 0 0% 11%;
      --muted-foreground: 0 0% 65%;
      --primary: 210.1 100% 52%;       /* 与浅色同值 */
      --primary-foreground: 0 0% 100%; /* 与浅色同值 */
    }
  }
}
```

> ⚠️ 浮层的 `--primary` MUST 与 `src/style.css` **逐字同值**（批次② 依赖批次①）。
> 实测值：**`210.1 100% 52%` = `#0A84FF`**、**`0 0% 100%` = `#FFFFFF`**
> （浅深两档都相同）。详见 [brand-tokens.md](./brand-tokens.md) §1.1。

> ⚠️ **`--radius` MUST 是 px（不是 `0.625rem`）** —— 本契约早先写的是
> `0.625rem`（与 `src/style.css` 逐字同源），但那**会**随宿主页的根字号漂移：
> 宿主页一句 `html { font-size: 20px }` 就把浮层圆角变成 12.5px。
> `rem` 永远按**文档根元素**解析，而宿主的 `all: initial` **保护不了** `rem`
> （`all` 不重置自定义属性，`rem` 与自定义属性无关）→ 影子根里**没有任何办法**
> 把 `rem` 固定住 → 与 FR-037 / O6「一律 px」直接冲突。
> **取更强的那条 MUST**：`0.625rem` @ 16px == `10px` → 写 `10px`（数值等价，
> 视觉与工具栏弹窗一致）。

| # | 规则 | 依据 |
|---|------|------|
| O10 | 令牌 MUST 定义在 `:host`（影子根里 `:root` 不生效） | FR-036 |
| O11 | MUST NOT 依赖宿主页定义的同名自定义属性 | FR-036 |
| O12 | 深色 MUST 用 `@media (prefers-color-scheme: dark)`，MUST NOT 引入 `.dark` 类或任何 JS | 沿用既有约定 |
| O25 | MUST 同步 `src/style.css` 的 `* { @apply border-border }` —— 否则 Tailwind preflight 的默认边框色 `#e5e7eb` 会在深色模式下留下一条刺眼的亮线 | 实测发现 |
| O26 | 拖拽 MUST NOT 捕获**可交互元素**上的指针 —— 指针捕获一旦生效，后续的 `click` 会被**重定向到面板**，按钮永远收不到 click | 实测发现（见 D6-b） |

> **为什么 `:host` 压得住继承**：CSS 自定义属性**跨影子边界继承**；
> `:host` 上的**显式声明**永远压过继承值（实测 `:host{--primary:…}` 生效）。
> 宿主的 `all: initial !important` **不重置自定义属性**（`all` 只重置除
> `direction`/`unicode-bidi` 外的属性，自定义属性不受影响）→ 两者**不冲突**。

---

## §3 视觉（改版稿 · 2026-12-29）

> ⚠️ 本节在 2026-12-29 被**改版稿整体替换**（用户提供的
> 「TimeLens 悬浮卡片改版对比预览 (Before vs After)」）。
> 改版前后的对照见 `../preview/README.md`。
> **只有版式变了** —— 行为（触发 / 拖拽 / 固定 / 自动消失 / 复制内容）零变化（FR-032）。

| 元素 | 规格 |
|------|------|
| **卡片** | 圆角 **12px**、边框 1px **品牌淡蓝**（`--overlay-tint-border`）、`bg-card`、**双层阴影**（`--overlay-shadow`：中性柔影 + 主色近距辉光）、`overflow-hidden`（头部底色 MUST 被圆角裁住） |
| **宽度** | `min-width: 292px` + `max-width: min(420px, 100vw - 16px)` —— MUST NOT 写死（时间格式是用户可配的，长度不可控） |
| **头部** | 底色 **品牌淡蓝**（`--overlay-tint-header`）、下边框 **1px 发丝线**（`--overlay-tint-hairline`）、`padding: 7px 9px 7px 11px`、左 = **拖拽抓手** + 标题「**Time Lens**」**12px / 600**（`--foreground`）；右 = 浮层级动作。**MUST NOT 有品牌图标**（见 §3.1），**MUST NOT 有「Pinned」文字标签**（见 §3.2） |
| **时区行** | `padding: 10px 14px`、行间 **1px 发丝线**（末行无）、悬停 **品牌淡蓝底**；左列 = 标签 + 数值，右列 = **28×28 复制按钮**（固定操作轨道） |
| **时区标签** | **11px / 500** 淡色（`--muted-foreground`）：`(UTC+08:00)` + `Asia/Shanghai` |
| **本地时间** | **13.5px / 常规字重**（`--foreground`）+ 偏移量；`letter-spacing: -0.01em`。⚠️ **MUST NOT 加粗**（用户拍板）—— 层级靠**字号 + 颜色**拉开（标签 11px 淡色 vs 数值 13.5px 常规色），加粗会让整行「很重」且吃掉字重这一层差异 |
| **数字** | `font-variant-numeric: tabular-nums` |
| **复制按钮** | **28×28**、圆角 **7px**、透明底、`--muted-foreground`；hover = 品牌淡蓝底 + 主色；复制成功 = 淡绿底 + 绿勾；失败 = 淡红底 + 红字 |
| **头部动作按钮** | **24×24**、圆角 **6px**、透明底、`--muted-foreground`；hover = 品牌淡蓝底 + 主色；关闭按钮 hover = `destructive` |
| **字体** | 系统栈 |
| **主色** | 强调元素用 `--primary`（旧蓝 `#2563eb` **作废**） |

### §3.1 ⚠️ 头部 MUST **没有**品牌图标（2026-12-29 用户拍板）

改版稿原本在头部放了一枚 **18px 的简化徽章**（主色方块 + 白色时钟），
用来替换完整品牌 SVG —— 因为完整品牌 SVG 在 20px 以下放大镜环与时针会糊成一团
（research.md §16.6 已实测），视觉上像「图片加载失败的占位方块」。

**用户审阅后拍板：把这枚图标也去掉。**

理由：

- 品牌已经由**扩展栏的图标**与**标题文字**承担 → 头部再放一枚图形是重复；
- 即便换成「简化徽章」，它仍是头部**最抢眼**的元素，却不含任何信息；
- 去掉之后，头部的层级更干净：**抓手 + 标题（+ 状态标签）** ↔ 右侧动作。

→ **浮层不再内嵌任何品牌 SVG** —— 也就没有 CSP（`web_accessible_resources` /
`img-src`）与 Parcel SVGO 剥 `viewBox` 的问题（§4.1 的历史裁决）。

### §3.2 ⚠️ 头部 MUST **没有**「Pinned」文字标签（2026-12-30 用户拍板）

改版稿在标题旁放了一枚 **「Pinned」** 文字标签（底色品牌淡蓝、文字前景色）。

**用户拍板：去掉它。**

理由：

- 固定状态已经由**固定按钮自己**表达了 —— 图标**空心 → 实心** +
  **品牌淡蓝激活底** + **主色** + `aria-pressed`（§4.1）；
- 标签是「状态」的**第二份**表达 —— 同一件事说两遍；
- 标题行本来只讲「Time Lens」一个信息，加一枚状态标签会让这一行变忙；
- 那枚标签还带来一个约束：主色 `#0A84FF` 压在品牌淡蓝底上只有 **≈3.3:1**，
  达不到 WCAG AA 对 10px 小字的 **4.5:1** → 文字只能用前景色
  → 「品牌色的状态反馈由固定按钮承担」（图标 = 非文字，门槛 3:1 ✅）。
  标签去掉后，**这条颜色约束也随之消失**。

> ⚠️ 读屏用户不受影响 —— 固定按钮的 `aria-label` 本来就在
> 「Pin overlay / Unpin overlay」之间切换，`aria-pressed` 也照常翻转。

### §3.3 改版稿与实现的偏离（裁决记录）

| 项 | 改版稿 | 实现 | 依据 |
|----|--------|------|------|
| 复制按钮 | `28×28` / 圆角 `7px` | 同 | — |
| 头部动作按钮 | `24×24` / 圆角 `6px` | 同 | — |
| 圆角 | 头部按钮改版稿没写 | 6px / 7px | 图标按钮的行业形状是**圆角矩形**（shadcn / Radix Themes / Carbon），圆形是头像与状态点的形状。⚠️ 推翻了上一轮的「角落按钮 MUST 是圆形」 |
| **头部品牌图标** | 18px 简化徽章 | **去掉** | 用户审阅后拍板（§3.1） |
| **「Pinned」文字标签** | 标题旁一枚状态标签 | **去掉** | 用户 2026-12-30 拍板（§3.2）—— 状态由固定按钮自己表达 |
| **数值的字重** | 600（半粗） | **常规（400）** | 用户拍板：层级靠**字号 + 颜色**就够（标签 11px 淡色 vs 数值 13.5px 常规色），加粗会让整行「很重」 |

---

## §4 交互（FR-032：行为零变化）

| 动作 | 触发 | 行为 | 契约来源 |
|------|------|------|------|
| 触发浮层 | 双击 / 选中文本 | 识别时间戳 → 新建浮层 | 既有（不动） |
| 拖动 | 面板 `pointerdown` | pointer events + 4px 阈值；只移动面板的 `transform` | 既有（不动） |
| 固定 | 右上角 Pin 图标 | 计时器停摆；锚点相关的关闭判定跳过 | 既有（不动） |
| 取消固定 | 再点一次 | **重新计满**一个完整的自动消失时长（不恢复剩余时间） | 既有（不动） |
| 关闭 | 右上角 X 图标 | 销毁这一个浮层 | 既有（不动） |
| 自动消失 | 计时器到期 | 关闭**这一个**浮层 | 既有（不动） |
| 位置失效 | 宿主被页面摘除 / 锚点移除 / 矩形塌缩 / 位移 > 2px | 关闭**这一个**浮层 | 既有（不动） |
| **复制** | 每行**日期时间同一行**末尾的 Copy 图标 | 复制**该行自己**显示的文本 | **本轮改**（FR-030/031） |

### 4.1 按钮形态（FR-027 / FR-028）

| 按钮 | 位置 | 形态 | 无障碍名称 |
|------|------|------|-----------|
| Pin / Unpin | **浮层顶部一行**（工具条行，右对齐） | **图标 · 圆角矩形**（lucide `Pin`，24×24 / 圆角 6px；**未固定 = 空心 / 已固定 = 实心**） | `Pin overlay` / `Unpin overlay` |
| Close | **浮层顶部一行**（工具条行，右对齐） | **图标 · 圆角矩形**（lucide `X`，24×24 / 圆角 6px） | `Close overlay` |

> ⚠️ **形状从「圆形」改成「圆角矩形」**（2026-12-29 改版稿）：
> 图标按钮在 shadcn / Radix Themes / IBM Carbon 里都是**圆角矩形**
> （`rounded-md` 档）；**圆形**是头像与状态点的形状。
> → 头部的「固定 / 关闭」与行内的「复制」因此统一成同一套语言。
>
> ⚠️ 固定按钮 MUST 体现**当前状态**：**未固定时是空心**（描边，
> `fill="none"`）、**已固定时是实心**（填充，`fill="currentColor"`）——
> 像飞书云文档的置顶图标；底色换成品牌淡蓝、颜色换成主色，
> 并 MUST 带 `aria-pressed`；MUST NOT 再加「**Pinned**」文字标签
> （状态只说一遍，见 §3.2）。
>
> ⚠️ **实心时描边 MUST 收窄**（`strokeWidth` 2 → 1.5）—— 描边是**居中**画在
> 轮廓上的：填充 + 2px 描边 = 形状比轮廓**外扩 1px** → 14px 下会糊成一坨
> （已实测比对）。1.5 让实心与空心的视觉粗细大致相当。
>
> ⚠️ **MUST NOT 用带斜杠的 `PinOff`** —— 那是「**动作**」的隐喻
> （点了会取消固定），不是「**状态**」的隐喻；而「已固定 / 未固定」是状态。
> 斜杠图标还有副作用：它画的是「去掉斜杠的图钉」，在 14px 下那根斜杠会
> 盖住图钉本体，读起来是「一个歪掉的图钉」。
> （2026-12-30 用户拍板：**不固定时空心，固定时实心**。）
>
> ⚠️ **头部 MUST 带品牌标识** —— 改版稿用一枚 **18px 的简化徽章**
> （主色方块 + 白色时钟），MUST NOT 用完整的品牌 SVG（在 20px 以下会糊成
> 一团，像「图片加载失败的占位方块」）。详见 §3.1。
>
> ⚠️ **头部 MUST NOT 有分割线之外的空白带** —— 头部有底色、有抓手、
> 有标题 → 与正文的层级靠**底色差 + 发丝线**建立，
> MUST NOT 再靠留白。
>
> ⚠️ 拖拽抓手（grip）是**纯装饰**（`aria-hidden`）—— 它提示「这里能拖着走」，
> 但**实际可拖区域仍是整张卡**（`popup-drag.ts` 挂在面板上）——
> 拖拽行为 MUST NOT 因此改变（FR-032）。

> ⚠️ **头部 MUST 带标题** —— 没有标题的头部行只剩右边的图标 → 卡片顶部左侧
> 空着一块，图标与下面的正文脱节（用户实测反馈：「右上角的图标和下面部分不协调」
> /「加了横线也不够协调」）。业界的头部模型（PatternFly「Card actions can be
> placed in the card header even without a `<CardTitle>`」、Carbon `CardHeader actions`、
> SAP Fiori、ServiceNow Horizon）**都带标题**。
>
> ⚠️ 标题用**品牌名「Time Lens」**（与工具栏弹窗的头部同款，FR-029），而不是
> 原始时间戳 —— 时间戳长度不可控（选中 `2024-01-08 16:00:00` 这类长文本会把
> 卡片撑宽）。
>
> ⚠️ 标题 MUST 用 **16px / 600** —— 正文的本地时间是 **14px / 400 / `--foreground`**
> （规格硬性规定，FR-052）→ 标题若也用 14px，就只差一档字重，在 14px 上几乎
> 看不出层级（用户实测反馈：「标题和内容对比不是特别明显」）。
> → 层级靠「**尺寸 + 字重**」两层拉开：Prisma 的 shadcn 层级表（Dialog 标题
> 18px/600 vs 描述 14px/400）、Keystone（Title Medium 16px vs Body Medium 14px）、
> 飞书气泡卡片（「内容复杂、需要强化标题时用 16px Medium」）。
> → 图标 **20px** 正好合规（BlendIcons：「16px 文字配 20px 图标」）。

> ⚠️ **头部下方 MUST NOT 有分割线** —— 头部有了标题与图标之后，
> 一条线显得多余（用户实测反馈：「这条横线感觉怪怪的，应该可以去掉」）。
>
> ⚠️ **历史裁决（2026-12-28）**：品牌图标曾用 `react:` 管线（Plasmo 把 SVG
> MUST NOT 用「取 URL」那条路径 —— 浮层活在**页面**里，页面的 CSP 会管到它：
> `<img src="chrome-extension://…">` 需要 `web_accessible_resources`（清单改动）
> 且仍可能被 `img-src` 挡掉，`data:` URI 同样被挡；而**内联的 SVG 标记不是
> 资源** → 不受 CSP 约束。
> ⚠️ **2026-12-29 改版后，浮层不再内嵌任何品牌 SVG** —— 头部连改版稿的
> 18px 简化徽章也一并去掉（用户拍板，理由见 §3.1）→ 那条「`viewBox` MUST
> 显式补上」的约束随之**不再适用**（浮层内现在只有 lucide 的图标，
> 它们自带 `viewBox="0 0 24 24"`）。
| Copy | **每个时区行的右侧固定轨道**（28×28，与该行数值同一水平带） | **图标 · 圆角矩形**（lucide `Copy`，圆角 7px） | `Copy this row` |

> ⚠️ **「圆角矩形」是 2026-12-29 改版稿的统一裁决** —— 头部动作按钮与行内
> 复制按钮一律**圆角矩形**（6px / 7px）。
> ⚠️ 本条**推翻了**上一轮的「角落按钮一律圆形」裁决（当时的依据是
> Radix 官方示例的 `.PopoverClose { border-radius: 100% }` 与 Growthbook 的
> `radius="full"`）—— 那两条讲的是**弹层角落的关闭按钮**，
> 而 shadcn / Radix Themes / IBM Carbon 的**图标按钮**档位都是圆角矩形
> （`rounded-md`）。浮层的头部动作是**图标按钮**，不是弹层角落的关闭件。
>
> ⚠️ **复制按钮从「紧跟文本」改成「右侧固定轨道」**（改版稿）——
> 上一轮的理由是「紧跟被复制的文本 = 所见即所得」（Twilio Labs / PatternFly），
> 但那带来的**逐行错位**更伤：图标的位置随每行文本长度浮动 → 一列图标歪扭，
> 扫视与点击热区分散。
> → 现在的做法是**两者的折中**：复制按钮**仍在该行的数值同一水平带内**
>   （`align-items: center`，所见即所得的语义没丢），但**横向固定在右缘**
>   —— 所有行对齐成一列，点击热区可预测。

> ⚠️ **为什么动作按钮「独占顶部一行」而不是「和某个时区同行」或「绝对定位在角落」** ——
> 两种做法业界都有，本浮层选了「工具条行」：
>
> | 做法 | 业界依据 | 问题 |
> |------|----------|------|
> | **绝对定位在角落** + 第一行标签横向让位 | Radix 官方示例 `.PopoverClose { position:absolute; top:5px; right:5px }`、Growthbook `top:8/right:8`、Atom Learning「距右上角 2px」+「容器右侧留 40px」 | 按钮仍与**第一行标签同高** → 视觉上像「那一行的控件」（用户反馈：「固定和关闭按钮和时区在一行不好吧」） |
> | **和第一行标签同行**（`justify-between`） | ServiceNow `PopoverHeader`（本轮一度采用） | 同样与某个时区同行 → 同上 |
> | ✅ **独占顶部一行**（右对齐，与内容只差 2px） | ServiceNow「把它包进 `PopoverHeader` → 角落关闭按钮」 | —— |
>
> 「固定 / 关闭」作用于**整个浮层**，MUST NOT 与某个时区的数据同行。
> ⚠️ 同时 MUST NOT 在按钮**下方**留一条竖向空白带 → 卡片顶部左侧空一块，
> 两个小图标孤零零飘在角落，与正文脱节（用户第一轮反馈：「右上角的图标和
> 下面部分不协调」）→ **让位是「换一行」，不是「留空隙」**。
>
> ⚠️ **为什么复制按钮与日期时间同行** —— 「所见即所得」：复制图标与
> **它自己的**那一行在同一个水平带里，用户一眼能看出复制的是哪一行
> （用户实测反馈：「复制按钮应该和日期时间在同一行」）。
> ⚠️ 但横向 MUST **固定在右缘**（见上面的「固定轨道」裁决）——
> 「同行」说的是**纵向**关系，不是「紧贴文字」。

| # | 规则 | 依据 |
|---|------|------|
| O13 | MUST 用**图标**按钮；MUST NOT 用文字按钮 | FR-027 |
| O14 | 每个图标 MUST 带**可读的无障碍名称**；MUST NOT 只有图标没有名称 | FR-027 / SC-017 |
| O15 | 浮层级 MUST **移除**复制按钮；MUST NOT 保留 | FR-030 |
| O16 | 行内复制 MUST 复制**该行自己**的文本；MUST NOT 复制第一行 | FR-031 |
| O17 | MUST NOT 新增「关闭全部」类批量入口 | FR-050 |

---

## §5 多浮层模型

### 5.1 集合

**实现形态（2026-12-29 落地）** —— 一份列表 + 每实例的 `pinned` 标志：

```ts
// src/content/overlay-manager.ts
const instances: OverlayInstance[] = [];   // 当前页面上全部的浮层
// 每个实例带 state: { pinned, pinnedAt, notice }
```

「已固定 / 未固定」是**派生视图**，不是两份独立的数组：

| 视图 | 定义 | 上限 |
|------|------|------|
| **已固定** | `state.pinned === true`，按 `state.pinnedAt` 升序 | **5** |
| **未固定** | `state.pinned === false` | 常态 **1** |

> **为什么不用「`pinned[]` + `temp`」两个容器**（`data-model.md` §3.2 的原画法）：
> 「取消固定」时浮层 MUST 变回「未固定」，但此刻页面上**可能**还有一个临时浮层 ——
> 塞进同一个 `temp` 槽位就等于**顶掉了另一个浮层**，违反 **FR-043**
> （「一个浮层的取消固定 MUST NOT 影响其它浮层」）。
> → 一份列表 + 派生视图，两个约束就都满足了。

| # | 规则 | 依据 |
|---|------|------|
| O18 | 双击新时间戳 MUST NOT 顶掉或关闭任何**已固定**的浮层 | FR-040 |
| O19 | 未固定的浮层 MUST 保持「同一时刻至多一个」 | FR-041 |
| O20 | 已固定浮层 MUST **不超过 5 个**；超出时移除**最早固定**的那个，MUST 给**可见提示** | FR-047 |
| O21 | 每个浮层 MUST **独立**管理固定状态 / 计时器 / 拖动 / 关闭 | FR-043 |
| O22 | 站点被关停 / 扩展被禁用时 MUST 销毁**全部**浮层 | FR-044 |
| O23 | 时区列表变化时 MUST 刷新**全部**浮层；显示格式仍按「创建时定格」 | FR-045 |
| O24 | MUST NOT 为「避免重叠」自动挪位或错开 | FR-049 |

**事件 → 行为**

| 事件 | 行为 |
|------|------|
| 双击新时间戳 | 销毁**全部未固定**的浮层 → 新建一个未固定的浮层（**已固定的一个都不动**） |
| 点「固定」 | 标记为已固定（记 `pinnedAt`）；若已固定数 > 5 → 移除 `pinnedAt` 最早的，并给**可见提示** |
| 点「取消固定」 | **只改它自己**（不动其它浮层）；**重新计满**一个完整的自动消失时长（不恢复剩余时间） |
| 点「关闭」 | **只销毁它自己** |
| 站点被关停 / 扩展被禁用 | 销毁**全部**浮层（并兜底扫掉页面上残留的宿主） |
| 时区列表变化 | 刷新**全部**浮层（显示格式仍按**创建时定格**） |

**可见提示的落点** —— 渲染在**刚被固定的那个浮层**里：

```html
<div data-slot="overlay-notice" role="status">
  Pinned limit reached — the oldest pinned overlay was removed.
</div>
```

- MUST 是**英文**（界面语言）；
- MUST NOT 静默移除用户特意固定下来的浮层（FR-047）；
- 6 秒后自动收起（`OverlayRoot` 内部状态）。

### 5.2 共享资源（FR-046 / SC-024）

现状是**每个浮层各起一份** → 5 个浮层就是 5 份。必须共享：

| 资源 | 现状 | MUST | 落点 |
|------|------|------|------|
| `MutationObserver` | 每浮层 2 个（body + documentElement） | **1 份全局** | `src/content/auto-dismiss.ts`（`startAutoDismiss()` 共享控制器） |
| rAF 循环 | 每浮层 1 个 | **1 个全局** | 同上（回调只置 dirty 标志，循环里逐个浮层判定） |
| 样式 | 每影子根一份完整副本 | **1 份**（`adoptedStyleSheets` 共享 `CSSStyleSheet`） | `src/content/overlay/overlay-styles.ts`（模块级缓存） |
| 自动消失计时器 | 每浮层 1 个 | **保持每浮层 1 个** | FR-043：计时器 MUST **独立** |

> **样式共享的实测依据**：影子根之间**不共享**样式表 →
> MUST 用 `adoptedStyleSheets` 挂同一个 `CSSStyleSheet` 对象，
> 而不是每个影子根各建一份 `<style>`。
>
> **观察器 / rAF 的实测依据**：v0.4.0 的实现是「每浮层各起一份」，
> 6 个浮层 = 12 个观察器 + 6 条 rAF 循环 → 随浮层数**线性膨胀**。

### 5.3 检测器的事件排除（SC-025）

现状：`detector.ts` 用 `options.getPopupHost()` 返回**当前那一个**宿主来排除弹窗内的事件。
多浮层下 MUST 排除**全部**：

```ts
getPopupHosts: () => HTMLElement[]   // 全部宿主
// 判定：event.composedPath().includes(host) 对任一宿主命中即排除
```

> MUST 用 `composedPath()` —— `mode: 'closed'` 的影子根会把 `event.target`
> 重定向到宿主元素（既有约束，延续）。
> ⚠️ `composedPath()` MUST 只取**一次**再逐个宿主比对（逐个调用会重复构造整条路径）。

---

## §6 验收

| # | 验收项 | 方法 |
|---|--------|------|
| A1 | 浮层的圆角 / 边框 / 字号层级 / 主色与工具栏弹窗**肉眼同款** | 走查（SC-016） |
| A2 | 三个动作都是**图标**按钮，各有可读的无障碍名称 | 走查（SC-017） |
| A3 | 宿主页的全局 `* { font-family: X }` 与 `button { … }` **不影响**浮层 | 隔离页走查（SC-018） |
| A4 | 浮层出现前后，宿主页 `h1`/`p`/`button` 的计算样式**完全不变** | `getComputedStyle` 对比（SC-019） |
| A5 | 双击 → 浮层出现 **≤ 100ms** | 性能实测（SC-020） |
| A6 | 1~5 个已固定浮层时，双击新时间戳**一个都不变** | 逐个验证（SC-021） |
| A7 | 第 6 个固定时最早的那个被移除，**有可见提示** | 走查（SC-022） |
| A8 | 关站 / 改时区 → **全部**浮层一起消失 / 一起刷新 | 走查（SC-023） |
| A9 | 浮层数 1→5，观察器 / rAF / 样式**不成比例增长** | DOM + 内存抽查（SC-024） |
| A10 | 点第 2 个浮层**不会**冒出第 6 个浮层 | 走查（SC-025） |
| A11 | 清单的 `content_scripts[].css` 为**空数组**（页面零注入） | 读 manifest |
