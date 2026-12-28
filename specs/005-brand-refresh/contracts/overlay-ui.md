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
| O8 | MUST **移除**普通 `import '../content/content.css'` | 见 §2.2 |
| O9 | MUST NOT 经清单的 `css` 键投放（那是页面文档，不是影子根） | FR-035 |

### 2.2 ⚠️ 为什么 MUST 移除普通 import（实测）

| 导入方式 | 清单 `content_scripts[].css` | 后果 |
|---------|---------------------------|------|
| `import '../content/x.css'` + `data-text:` | `["x.<hash>.css"]` | Tailwind **preflight 注入宿主页** → 宿主页的 `h1`/`p`/`button` 被重置 ❌ |
| **只** `data-text:` | `[]` | 产物里**没有** CSS 资产 → 宿主页零污染 ✅ |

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
    --radius: 0.625rem;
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

| # | 规则 | 依据 |
|---|------|------|
| O10 | 令牌 MUST 定义在 `:host`（影子根里 `:root` 不生效） | FR-036 |
| O11 | MUST NOT 依赖宿主页定义的同名自定义属性 | FR-036 |
| O12 | 深色 MUST 用 `@media (prefers-color-scheme: dark)`，MUST NOT 引入 `.dark` 类或任何 JS | 沿用既有约定 |

> **为什么 `:host` 压得住继承**：CSS 自定义属性**跨影子边界继承**；
> `:host` 上的**显式声明**永远压过继承值（实测 `:host{--primary:…}` 生效）。
> 宿主的 `all: initial !important` **不重置自定义属性**（`all` 只重置除
> `direction`/`unicode-bidi` 外的属性，自定义属性不受影响）→ 两者**不冲突**。

---

## §3 视觉（FR-029：与工具栏弹窗同款）

| 元素 | 规格 |
|------|------|
| 卡片 | 圆角 `--radius`、边框 `--border`、`bg-card`、阴影 |
| 时区标签 | **12px** 淡色（`--muted-foreground`）：`(UTC+08:00)` + `Asia/Shanghai` |
| 本地时间 | **14px** 常规色（`--foreground`）+ 偏移量 |
| 数字 | `font-variant-numeric: tabular-nums` |
| 字体 | 系统栈；字号层级与工具栏弹窗**一致** |
| 主色 | 激活态 / 强调元素用 `--primary`（旧蓝 `#2563eb` **作废**） |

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
| **复制** | 每行末尾的 Copy 图标 | 复制**该行自己**显示的文本 | **本轮改**（FR-030/031） |

### 4.1 按钮形态（FR-027 / FR-028）

| 按钮 | 位置 | 形态 | 无障碍名称 |
|------|------|------|-----------|
| Pin / Unpin | **浮层右上角** | **图标**（lucide `Pin` / `PinOff`） | `Pin overlay` / `Unpin overlay` |
| Close | **浮层右上角** | **图标**（lucide `X`） | `Close overlay` |
| Copy | **每个时区行内**（该行时间之后） | **图标**（lucide `Copy`） | `Copy this row` |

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

```ts
const pinned: OverlayInstance[] = [];   // 上限 5，队首 = 最早固定
let temp: OverlayInstance | null = null; // 至多 1 个
```

| # | 规则 | 依据 |
|---|------|------|
| O18 | 双击新时间戳 MUST NOT 顶掉或关闭任何**已固定**的浮层 | FR-040 |
| O19 | 未固定的浮层 MUST 保持「同一时刻至多一个」 | FR-041 |
| O20 | 已固定浮层 MUST **不超过 5 个**；超出时移除**最早固定**的那个，MUST 给**可见提示** | FR-047 |
| O21 | 每个浮层 MUST **独立**管理固定状态 / 计时器 / 拖动 / 关闭 | FR-043 |
| O22 | 站点被关停 / 扩展被禁用时 MUST 销毁**全部**浮层 | FR-044 |
| O23 | 时区列表变化时 MUST 刷新**全部**浮层；显示格式仍按「创建时定格」 | FR-045 |
| O24 | MUST NOT 为「避免重叠」自动挪位或错开 | FR-049 |

### 5.2 共享资源（FR-046 / SC-024）

现状是**每个浮层各起一份** → 5 个浮层就是 5 份。必须共享：

| 资源 | 现状 | MUST |
|------|------|------|
| `MutationObserver` | 每浮层 2 个（body + documentElement） | **1 份全局** |
| rAF 循环 | 每浮层 1 个 | **1 个全局** |
| 样式 | 每影子根一份完整副本 | **1 份**（`adoptedStyleSheets` 共享 `CSSStyleSheet`，或同一字符串引用） |

> **样式共享的实测依据**：影子根之间**不共享**样式表 →
> MUST 用 `adoptedStyleSheets` 挂同一个 `CSSStyleSheet` 对象，
> 而不是每个影子根各建一份 `<style>`。

### 5.3 检测器的事件排除（SC-025）

现状：`detector.ts` 用 `options.getPopupHost()` 返回**当前那一个**宿主来排除弹窗内的事件。
多浮层下 MUST 排除**全部**：

```ts
getPopupHosts: () => OverlayInstance[]   // 全部宿主
// 判定：event.composedPath().includes(host) 对任一宿主命中即排除
```

> MUST 用 `composedPath()` —— `mode: 'closed'` 的影子根会把 `event.target`
> 重定向到宿主元素（既有约束，延续）。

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
