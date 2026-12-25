# 契约：弹窗布局与交互

**适用范围**：`src/popup.tsx` + `src/components/**` + `src/style.css` + `src/ui/**`

**依据**：[spec.md](../spec.md) FR-014~FR-017 / FR-029~FR-060 · [research.md](../research.md) D5~D8 · [data-model.md](../data-model.md) §3

> 本契约**扩展** v0.1.0~v0.3.0 的既有契约，不取代它们。
> **页面内浮层（`src/content/**`）的交互契约完全不受本契约影响**——只统一其时区显示格式（FR-052）。

---

## 1. 尺寸契约

### 1.1 硬约束

| 约束 | 值 | 来源 |
|------|-----|------|
| 弹窗最大尺寸 | **800 × 600 px**（源码常量 `kExtensionPopupMaxSize`） | Chromium `extension_popup_types.h` |
| 弹窗最小尺寸 | 25 × 25 px | 同上 |
| 额外夹紧 | 可用屏幕空间、浏览器缩放 | `ExtensionPopup::GetMaxBounds()` |
| 尺寸是**内容驱动**的，无设置尺寸的 API | — | `EnableSizingFromWebContents(...)` |
| 内容高 > 600px → 弹窗宽被撑到 800px | **必须规避**（上游已修 CL 8193785，Chrome 151.x 仍有残留） | Chromium issue 541684116 |
| 固定 `height` 在 macOS 上不触发滚动 | **必须规避** | Chromium issue 40738633（v0.3.0 已记录） |
| 同一窗口内任何部件被激活，或活动标签页改变 → 弹窗销毁 | — | `ExtensionPopup::OnWidgetTreeActivated()` |
| `chrome.tabs.create` 默认 `active: true` → 弹窗销毁、回调永不触发 | — | 同上 + `OnTabStripModelChanged` |

### 1.2 根元素尺寸（MUST）

```css
html,
body {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

html {
  width: 400px;        /* 固定宽度 MUST 挂在 html（见约束 1） */
}

body {
  max-height: 560px;   /* 留 40px 余量（硬上限 600，含窗口边框） */
  display: flex;
  flex-direction: column;
  overflow: hidden;    /* body MUST NOT 是滚动容器 */
}

.tl-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;    /* 唯一的滚动容器 */
}
```

| # | 约束 | 原因 |
|---|------|------|
| 1 | 固定 `width: 400px` MUST 挂在 **`html`**，MUST NOT 挂 `body` | 弹窗的初始包含块（ICB）是 `html` 的宽度；挂 `body` 而 `html` 保持 `auto` 时 ICB = 由内容反推的视口 → **循环依赖**，`position: fixed` 与 `vw` 会解析到错误基准 |
| 2 | MUST 设 `max-height`（≤ 560px），MUST NOT 设固定 `height` | 固定 `height` 踩 Chromium issue 40738633；`max-height` 同时保留「内容少时弹窗收缩」 |
| 2-a | `max-height` MUST 同时挂在 **`body`** 与**画布**（`[data-popup-canvas]`）上，且两者 MUST 用**同一个值** | `body` 的高度是 `auto`（flex 容器，主尺寸不确定）→ 画布的百分比 `flex-basis`（`flex-1` = `0%`）退化成「内容尺寸」→ 画布按内容自然高度排版（5 个时区时 ≈ 623px）→ `body` 的 `max-height` 只裁**结果**、不参与中间的布局 → 内容溢出、**文档冒出滚动条**（实测文档滚动高度 623px > 600px 上限，底部的「添加时区」入口被裁掉）。画布同时限高后，它的高度成为**确定值** → 画布内部的 flex 布局随之确定 → 多出来的行由**清单区**接管（它自己滚），文档高度回到 560px |
| 3 | `body` MUST 设 `overflow: hidden` 且 MUST **不是**滚动容器 | 滚动只发生在清单区；文档级滚动会与 Popover 浮层争抢滚动条，也会放大文档 `scrollWidth` |
| 4 | MUST NOT 使用 `vh` / `vw` / 百分比高度 | 视口单位在弹窗内形成循环测量 |
| 5 | MUST NOT 让文档的滚动高度超过 600px | 超过即触发 issue 541684116 → 弹窗宽被撑到 800px（Chrome 151.x 仍有残留） |
| 6 | MUST 设 `margin: 0` + `padding: 0` + `box-sizing: border-box` | 默认外边距会撑大弹窗；缺 border-box 则声明宽度 ≠ 实际渲染宽度 |
| 7 | `html` / `body` / 任何祖先 MUST NOT 带 `transform` / `translate` / `rotate` / `scale` / `filter` / `backdrop-filter` / `will-change: transform` / `perspective` / `contain: paint\|layout\|strict` | 它们会成为 `position: fixed` 的包含块，打破 Radix popper 的定位计算 |
| 8 | 任何后代 MUST NOT 产生不可换行的超宽内容（长串 / 超尺寸图片 / `min-width`） | 会把弹窗撑过 400px —— **时区完整格式 MUST 能单行放下** |

### 1.3 四段式布局（MUST）

```text
┌────────────────────────────────┐
│ 头  · 域名 + 站点开关 + 齿轮   │  flex-shrink: 0
├────────────────────────────────┤
│ 输入区 · 模式切换 + 输入框     │  flex-shrink: 0
│      · 刷新键在输入框**内部**   │
├────────────────────────────────┤
│ 时区卡片                       │  flex: 1 1 auto; min-height: 0
│  ├ 格式工具条 · 清单用哪种写法 │
│  ├ 清单区 · 时区行（可拖动）   │  overflow-y: auto
│  │    · 弹性滚动，唯一滚动容器   │  min-height: 0
│  └ 搜索 · 添加时区             │  展开 → 浮层盖住整个主页
└────────────────────────────────┘
```

| # | 约束 | 原因 |
|---|------|------|
| 9 | 头区 / 输入区 / 底区 MUST 设 `flex-shrink: 0` | 否则长内容会把它们压扁 |
| 10 | 清单区 MUST 设 `flex: 1 1 auto` + `min-height: 0` + `overflow-y: auto` | 吸收剩余高度并承接滚动；`min-height: 0` 是 flex 子项能收缩的前提 |
| 10-a | 清单区 MUST 设 `overflow-x: hidden`；拖拽过程中 MUST NOT 出现横向或纵向滚动条 | 拖拽时行若被放大（`scale`）就会撑出滚动条 —— 行 MUST NOT 用改变尺寸的效果（约束 23-c） |
| 11 | 清单区 MUST 是弹窗内唯一的**长列表**滚动容器；MUST NOT 出现**文档级**滚动 | 文档级滚动会与浮层争抢滚动条，并触发 issue 541684116。时区选择面板是**有界**（≤168px）的局部滚动区，不属于「长列表」，MUST NOT 引发文档级滚动 |
| 12 | 设置视图 MUST **整体替换**弹窗内容（同一 DOM 树内切换），MUST NOT 新开标签页 | FR-016；弹窗形态下「新开标签页」= 离开当前工作现场 |
| 12-i | 「日期时间格式」下拉 MUST 是**时区卡片的头部工具条**（在卡片**里面**、清单**上面**），工具条上 MUST 标出 `Format` 字样；下拉 MUST **向下**展开（`side="bottom"`） | 格式是「整张清单用哪种写法」的**全局**设置：做成清单卡片**里面**的头部工具条，它与下面这张清单就是「设置 ↔ 内容」的关系。放在卡片**外面**（另起一张卡片）看着与清单不相干，还白占一道边框与间隙；放在清单**下面**离清单太远，更看不出关系（用户反馈：「位置很尴尬」）。工具条上的 `Format` 字样让用户一眼知道它是干嘛的。向下展开像常规下拉那样「挂在选择器下面」，向上展开会盖住上面的转换输入区 |

---

## 2. 视觉令牌契约

### 2.1 令牌来源（MUST）

样式 MUST 完全来自 **shadcn/ui 令牌体系**，MUST NOT 出现脱离令牌的手写色值/间距（FR-003）。
**Tailwind MUST 是 v3.4.x**（v4 在 Plasmo 0.90.5 上构建失败 —— research.md D6）。

```js
// tailwind.config.js
module.exports = {
  darkMode: 'media',                        // 跟随系统 / Chrome 外观，零 JS
  content: ['./src/**/*.{ts,tsx}'],         // MUST 覆盖 src/components/ui/**
  theme: {
    extend: {
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: { DEFAULT: 'hsl(var(--card))', foreground: 'hsl(var(--card-foreground))' },
        popover: { DEFAULT: 'hsl(var(--popover))', foreground: 'hsl(var(--popover-foreground))' },
        primary: { DEFAULT: 'hsl(var(--primary))', foreground: 'hsl(var(--primary-foreground))' },
        secondary: { DEFAULT: 'hsl(var(--secondary))', foreground: 'hsl(var(--secondary-foreground))' },
        muted: { DEFAULT: 'hsl(var(--muted))', foreground: 'hsl(var(--muted-foreground))' },
        accent: { DEFAULT: 'hsl(var(--accent))', foreground: 'hsl(var(--accent-foreground))' },
        destructive: { DEFAULT: 'hsl(var(--destructive))', foreground: 'hsl(var(--destructive-foreground))' },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
        xl: 'var(--radius-xl)',
        '2xl': 'var(--radius-2xl)',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
}
```

```css
/* src/style.css */
@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  :root {
    --background: 0 0% 100%;
    --foreground: 0 0% 3.9%;
    --card: 0 0% 100%;
    --card-foreground: 0 0% 3.9%;
    --popover: 0 0% 100%;
    --popover-foreground: 0 0% 3.9%;
    --primary: 0 0% 9%;            /* #171717 —— 原型实测 */
    --primary-foreground: 0 0% 98%;
    --secondary: 0 0% 96.1%;
    --secondary-foreground: 0 0% 9%;
    --muted: 0 0% 96.1%;          /* #f5f5f5 —— 原型实测 */
    --muted-foreground: 0 0% 44.1%;  /* #737373 —— 原型实测 */
    --accent: 0 0% 96.1%;
    --accent-foreground: 0 0% 9%;
    --destructive: 0 84.2% 60.2%;
    --destructive-foreground: 0 0% 98%;
    --border: 0 0% 89.8%;         /* #e5e5e5 —— 原型实测 */
    --input: 0 0% 89.8%;
    --ring: 0 0% 44.1%;
    --radius: 0.625rem;
    --radius-xl: calc(var(--radius) + 4px);   /* 14px —— 原型实测 */
    --radius-2xl: calc(var(--radius) + 8px);  /* 18px —— 原型实测 */
  }

  /* darkMode: 'media' → 深色令牌 MUST 放在媒体查询里，MUST NOT 用 .dark 类 */
  @media (prefers-color-scheme: dark) {
    :root {
      --background: 0 0% 3.9%;
      --foreground: 0 0% 98%;
      --card: 0 0% 3.9%;
      --card-foreground: 0 0% 98%;
      --popover: 0 0% 3.9%;
      --popover-foreground: 0 0% 98%;
      --primary: 0 0% 98%;
      --primary-foreground: 0 0% 9%;
      --muted: 0 0% 14.9%;
      --muted-foreground: 0 0% 63.9%;
      --accent: 0 0% 14.9%;
      --accent-foreground: 0 0% 98%;
      --destructive: 0 62.8% 30.6%;
      --destructive-foreground: 0 0% 98%;
      --border: 0 0% 25.1%;
      --input: 0 0% 25.1%;
      --ring: 0 0% 83.1%;
    }
  }

  * { @apply border-border; }
  body { @apply bg-background text-foreground; color-scheme: light dark; }
}
```

| # | 约束 | 原因 |
|---|------|------|
| 13 | MUST 采用 shadcn 的 CSS 变量命名（`--background` / `--foreground` / `--primary` / `--muted` / `--border` / `--ring` / `--radius` …） | 与 shadcn 组件源码一一对应；改名会导致组件样式失效 |
| 14 | MUST NOT 使用 `--radius-xl` / `--radius-2xl` 之外的任意圆角值 | 原型实测：`--radius-xl:14px`（卡片）、`--radius-2xl:18px`（外层容器）、`--radius-lg:10px`（输入框/行） |
| 15 | MUST NOT 从网络加载字体 | FR-006；shadcn 默认走系统字体栈即满足 |
| 16 | MUST 用 `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` 作为等宽栈 | 原型用 Roboto Mono 需单独下载字体文件 → 违反 FR-006（澄清裁决） |
| 17 | MUST 用 `darkMode: 'media'`，深色令牌 MUST 放在 `@media (prefers-color-scheme: dark)` 里，MUST NOT 用 `.dark` 类 | 弹窗里的 `prefers-color-scheme` 跟随 Chrome「外观」设置（136 起）→ 正是「跟随系统」的期望，且**零 JS**、不受扩展 CSP 的内联脚本限制 |
| 18 | MUST 设 `color-scheme: light dark` | 让 UA 渲染的滚动条 / 表单控件也跟随主题，避免深色下的白闪 |


### 2.2 字号与层级契约

| 层级 | 字号 | 字重 | 颜色 | 用途 |
|------|------|------|------|------|
| 一级 | 14px | Medium | `--foreground` | 弹窗标题、设置视图标题 |
| 二级 | 12px | Semibold | `--muted-foreground` | 设置视图**分组标签**（大写，在卡片外） |
| 三级 | 12px | Semibold | `--card-foreground` | 时区名、格式名 |
| 正文 | 12px | Regular | `--foreground` | 时间字符串、输入值 |
| 辅助 | 12px | Regular | `--muted-foreground` | 格式预览、占位符、格式串右侧 |
| 代码 | 12px | Regular | `--card-foreground` | 格式化字符串（等宽） |

| # | 约束 | 原因 |
|---|------|------|
| 19 | 时间戳、时区 ID、格式化字符串 MUST 用等宽字体 + `font-variant-numeric: tabular-nums` | FR-005；纵向对齐才可读 |
| 20 | 控件高度 MUST 统一为 **32px**（`h-8`） | 原型实测：输入框 / 切换控件 / 组合框 / 按钮全部 32px |
| 21 | 图标按钮 MUST 为 **28×28**，内含 **16px** 图标 | 原型实测 |
| 22 | 图标库 MUST 统一为 **lucide**（`lucide-react`） | 澄清裁决 D7；原型混用 hugeicons/lucide |

---

## 3. 主页契约（Home）

### 3.1 结构（MUST）

> **v0.4.0 视觉分组**：四段式结构不变，但**按功能分组**并用**卡片**承载，
> 组与组之间留出间隙，弹窗画布为**灰色**（`--muted`），卡片为 `--card`。
> 「格式工具条」「添加时区」与「时区清单」在**同一个卡片**里：
> 工具条是卡片的头部，添加入口固定在清单**下方**，清单自己滚动。
> 「添加时区」的**搜索面板**是**另一层** —— 它浮在**整个主页**上方。

```text
┌─ 头 ─────────────────────────────────────┐  画布：--muted（灰，四角圆角）
│  ◷ Time Lens                    [Cog]    │  品牌（12-f）
│ ┌──────────────────────────────────────┐ │
│ │ 🌐 example.com              [Switch] │ │  设置行（12-g）
│ │   Show the date & time above …         │ │
│ └──────────────────────────────────────┘ │
├──────────────────────────────────────────┤
│ ┌ 输入卡片 ─────────────────────────────┐ │  分组 1 · 转换
│ │ [ Unix Time        | Date & Time   ] │ │  FR-029（分段切换，各占一半）
│ │ [ 1765900000.123              ↻   ] │ │  FR-030~FR-033（刷新键在框内）
│ │ [ Shanghai ⌄ ][ 2026-12-25 16:13:20 📅 ↻ ][ → ]│ │  时区框 + 日期时间控件 + 应用键
│ └──────────────────────────────────────┘ │
├──────────────────────────────────────────┤
│ ┌ 时区卡片 ─────────────────────────────┐ │  分组 2 · 时区 + 格式
│ │ Format ISO 8601  YYYY-MM-DD HH:mm:ss ⌄│ │
│ │ ──────────────────────────────────────│ │
│ │ ⠿ (UTC-05:00) America/New_York   [×]  │ │
│ │   2026-12-12 22:06:40           [⧉]   │ │
│ │ ──────────────────────────────────────│ │
│ │ ⊕ Search a time zone to add…          │ │
│ └──────────────────────────────────────┘ │
└──────────────────────────────────────────┘
```

| # | 约束 | 原因 |
|---|------|------|
| 12-a | 弹窗画布 MUST 用 `--muted`（灰），内容分组 MUST 用 `--card` 卡片承载，组间 MUST 留间隙 | 功能分组 + 层次；浅色下「灰底 + 白卡片」，深色下 MUST **反转**（卡片比画布**更亮**） |
| 12-b | 模式切换 MUST 为**两等分**（各占一半宽度） | 触控目标更大、方向一眼可辨 |
| 12-c | 时区卡片 MUST 是「**格式工具条** → **添加时区**（搜索）→ **清单**」三段；清单区滚动，添加入口固定在清单**上方** | 二者是同一件事（维护清单），不该被拆散；添加入口排在清单**上方**，它的结果面板才能**向下**展开（落在清单这一侧） |
| 12-d | 用户第一次打开时 MUST 能看到**一个**时区（浏览器本地时区） | 空列表 = 没有输出，用户无法自证功能；默认值由存储层**首次写入**（幂等，已有条目时不动存储） |
| 12-e | 「添加时区」MUST 以**搜索框的形态**呈现（**加号** + 虚线边框 + 「Search a time zone to add…」），点击后就地变成真正的输入框 | 「添加时区时能搜」这件事 MUST **看得见**，而不是藏在一个需要点开才知道的浮层里。图标用**加号** —— 这一步的语义是「**添加**」；展开后的输入框才用**放大镜**（那里才是真的搜索） |
| 12-f | 弹窗头部 MUST 显示**产品名** `Time Lens`（带图标，中间有空格） | 弹窗独立于网页，用户第一眼 SHOULD 知道这是哪个扩展 |
| 12-g | 站点开关 MUST 是**业界的「设置行」**：域名（标题）与说明文字（副标题）在左侧**上下叠放**，开关**右对齐**（`justify-between`）；说明文字 MUST 可见（`Show the date & time above selected text`）且**可点击**、点击等同于切换开关 | 裸开关没有上下文 —— 用户看不懂它控制的是什么。早期把「域名 + 说明 + 开关」硬塞进**一行**，三样东西互相挤、开关也没贴到右边缘，看上去像三样不相干的东西。Linear / Vercel / Raycast / macOS 系统设置里的开关行都是「**标签在上、说明在下、控件靠右**」 |
| 12-g-a | 说明文字 hover 时 MUST NOT 出现**下划线**；开关上 MUST NOT 再挂**悬浮提示**（tooltip） | 突然冒出来的下划线像「这里能点链接」，和「这整块是个开关」打架；说明文字已经把话说清楚了，hover 时再冒一句提示是重复，还会挡住内容。状态语义保留在开关的 `aria-label` 上（写「**将执行的动作**」） |
| 12-g-b | 站点状态**尚未读取完成**时 MUST NOT 渲染开关，MUST 只渲染一个**与真实行同尺寸**的占位；开关 MUST 一出现就是**最终状态**（MUST NOT 有「从开到关」的滑动） | 站点启用态是**异步**读出来的（`chrome.storage`）。若首帧就按默认值（开）渲染开关，真实状态到达后开关会**动画过去** —— 在**已关闭**的站点上，用户看到的就是「从开到关」的滑动（实测反馈）。「先不渲染开关」= 开关出现即最终态；占位保持几何一致 → 状态到达时页面不跳位 |
| 12-h | 弹窗**画布**（最外层的 `--muted` 容器）MUST 带**圆角**（`rounded-2xl`）并把内容裁进圆角（`overflow-hidden`）；**画布之外的那一圈 MUST 与画布同色**（弹窗页面的 `html` / `body` 底色 = `hsl(var(--muted))`） | Chrome 会把扩展弹窗的 WebContents **裁成原生气泡的圆角**（`ExtensionPopup::AddedToWidget` → `SetNativeViewCornerRadii`），所以真正露出来的是**画布之外**的那一圈。若那一圈是 `body` 的默认白底，就会看到**四个白色的直角**（外侧是浏览器的圆角、内侧是画布自己的圆角，两段弧之间夹着的白色看着像硬角，非常别扭）。同色之后，弹窗就是**一整块带圆角的灰**。⚠️ 令牌是**裸的 HSL 三元组**（`--muted: 0 0% 96.1%`），MUST 写成 `hsl(var(--muted))` —— 直接写 `var(--muted)` 是**非法值**，声明会被丢弃 → 退回 `transparent` → 白色又回来了 |

### 3.2 时区行契约（MUST）

| # | 约束 | 依据 |
|---|------|------|
| 23 | 每行 MUST 为两行结构：第 1 行 = 时区名；第 2 行 = 时间字符串 + **操作区**（复制 + 删除） | FR-036。操作区 MUST 与它作用的**时间串**在同一行 —— 复制按钮复制的就是这串时间，放在旁边一眼可知；删除按钮排在**最后**（最右） |
| 23-a | 删除按钮 MUST 为**中性色**（`--muted-foreground`，**满不透明**），MUST 在**鼠标悬停**时转为**红色**（`--destructive`） | 破坏性操作要有独立视觉信号，但**平时**不该在 400px 弹窗里持续抢眼；悬停才提示「这是破坏性操作」。⚠️ 中性色 MUST NOT 再压透明度（`text-muted-foreground/70`）—— 半透明看着像**置灰的禁用按钮**，用户会以为点不动（用户反馈：「删除按钮是灰色的，像是无法操作的置灰样式」） |
| 23-b | 第 2 行的时间字符串 MUST **严格按用户选中的格式**渲染，MUST NOT 额外拼接 UTC 偏移量；需要偏移量时用户可在格式串里写 `Z`（`-0500`）/ `ZZ`（`-05:00`） | 用户选的格式就是用户要的输出 —— 偷偷加尾巴会让「所见即所得」失效 |
| 23-k | 删除按钮的图标 MUST 是**垃圾桶**（`Trash2`），MUST NOT 用**叉**（`X`）或**裸减号** | 垃圾桶 = 业界最通用的「删除 / 移除」符号（Icon Testing Guide：「Trash can: Delete or remove」；Material `delete`；GitHub / Notion / Linear 的行尾都是垃圾桶）。叉 = 「关闭 / 取消」；裸减号最常见的读法是「折叠 / 缩小」—— 表达「从列表移除」时业界用的是**带圆圈**的减号（Material `remove_circle`）。用户反馈：「用减号当删除按钮怪怪的」 |
| 23-l | 行内的**破坏性动作 MUST 排在最后**（最右），且与相邻的**无害动作**之间 MUST 留出**可见间距**（≥ 6px） | NN/g《Dangerous UX: Consequential Options Close to Benign Options》：破坏性操作与无害操作**拉开距离**、并用冗余视觉信号区分 —— 贴着排容易误点（Sonos 的做法：破坏性按钮前多留一点空格） |
| 23-d | 「复制」写入剪贴板的内容 MUST 与第 2 行**逐字一致** | FR-038 说的就是「把该行的日期时间字符串写入剪贴板」；显示与复制不一致会让用户以为粘贴后被改了 |
| 23-c | 拖拽中的行 MUST NOT 使用 `scale` 等会改变**尺寸**的效果 | 尺寸变化会让行**比容器宽**，清单区随即冒出横向与纵向滚动条（约束 10-a）。`translate` 只改位置、不改尺寸，可以放心用 |
| 23-e | 拖拽 MUST 是「**把行拿起来**」的交互：① 被拖的行**跟着指针走**（位移 = 指针位移，且 MUST 留在可视区内）；② 落点与原位**之间**的行整体挪开一个身位、**裂出口子**；③ 被拖的行**浮起来**（圆角 + 阴影 + 实底色），其余行变暗；MUST NOT 在行左侧加竖条等额外标记 | iPhone / iOS 的列表拖拽手感：手一碰就把它「拿起来」，旁边的行让开，看得见它会被放到哪。iOS 的浮起卡片**没有**左侧竖条，加了反而像选中标记 |
| 23-f | 拖拽过程中 DOM 顺序 MUST **保持不变**，位移 MUST 只用 `transform` 表达 | 改 DOM 顺序会让位移量需要减去「新槽位」偏移，逻辑脆弱；而且「让开的口子」必须靠位移实现，才有过渡动画 |
| 23-g | 放下后 MUST 用 **FLIP**（First · Last · Invert · Play）把行**平滑**送到新位置：DOM 提交后测量差值，用 `transform` 反转，再动画回 0；MUST NOT 瞬移 | 业界通用做法（dnd-kit 的 Sortable Transitions、react-beautiful-dnd 的 drop animation）。「先弹回旧位、再跳到新位」的抖动是瞬移的典型症状 |
| 23-h | 重排 MUST 采用**乐观更新**：界面**同步**换成新顺序，持久化放到后台；持久化失败 MUST 回滚（回滚同样走 FLIP，平滑复原） | dnd-kit 的 `OptimisticSortingPlugin`。不等存储往返就换顺序，否则中间那一帧还是旧顺序 → 行会先弹回原位再跳过去 |
| 23-i | 松手时 MUST **先采集**各行的视觉位置、**再关掉**行的 CSS 过渡；FLIP 的「First」 MUST 取自**用户看到的位置** | 行的 `transform` 上挂着 200ms 过渡（拖拽时做「让位」的滑动）。若先关过渡再采集，量到的是「已经跳回原位」的位置 → 差值算成 0 → 行瞬移 → 就是那一���抖动 |
| 23-j | FLIP MUST **只在顺序真的变了**时才播 | 存储写回后那次 `setState` 会再渲染一次；若此时还播 FLIP，量到的是「动画中途」的位置 → 差值巨大 → 又跳一次 |
| 24 | 时区名 MUST 使用 `UTC 偏移 + IANA 标识`（如 `(UTC+08:00) Asia/Shanghai`），单行不换行、不截断；MUST NOT 再追加「可读地名」（`- Beijing, Shanghai`） | FR-037（澄清裁决）。IANA 标识里**已经带了城市**（`Asia/Shanghai`），再写一遍是重复信息，还把一行撑长（用户反馈：「不再显示类似于 - Beijing, Shanghai 这样的城市，有点重复了」）。主页清单与页面内浮层 MUST 用**同一套**标签 |
| 25 | 删除按钮 MUST **一直渲染**（MUST NOT 靠「少一个按钮」或「留一个空位」来对齐）；**只剩 1 条**时 MUST **禁用**（`aria-disabled` + 变淡）并用 tooltip 说明「至少保留一个时区」，点击 MUST NOT 生效 | FR-039（保证至少保留 1 条）。按钮一直渲染 → 布局永远稳定；禁用 + 说明 → 用户知道**为什么**不能删，而不是猜。⚠️ MUST 用 `aria-disabled` 而不是原生 `disabled`：原生禁用按钮**不派发指针事件** → tooltip 弹不出来 |
| 26 | 第 2 行的时间字符串 MUST 用 `--muted-foreground` | 澄清裁决（原型两行同为 foreground，改为层级区分） |
| 27 | 复制按钮点击后图标 MUST 变为 `Check`，约 2 秒后恢复为 `Copy` | FR-038 |
| 28 | 删除 MUST 为**行内确认**：该行操作区原地替换为 `Delete this timezone?` + `Delete`（destructive）+ `Cancel`；MUST NOT 使用弹窗 | FR-039（需求 10a） |
| 29 | 拖拽排序 MUST 使用**左侧固定拖拽手柄**（`GripVertical`），仅手柄可发起拖拽 | 避免与文本选择冲突 |
| 30 | 拖拽实现 MUST 使用 **pointer events**（`pointerdown` / `pointermove` / `pointerup` + `setPointerCapture`），MUST NOT 使用 HTML5 `dragstart` | 澄清裁决 D8 |

### 3.3 下拉浮层契约（MUST）

| # | 约束 | 原因 |
|---|------|------|
| 31 | 时区组合框 MUST 使用 **Command**（cmdk）；v0.4.1 起 MUST 用**自绘的浮层**承载搜索面板，MUST NOT 用 Radix `Popover` / `Dialog` / `Select` | 需要**搜索**（Radix `Select` 不可搜索）+ 需要**分组**（Recent / 洲）。浮层用**自绘**的绝对定位容器：Radix `Dialog` 强制包 `RemoveScroll`（改写 `body`），`Popover` 的 portal 会跑到画布**外面**（画布是圆角的，浮层会露在圆角之外） |
| 32 | MUST NOT 使用 Radix `Select` | Radix `Select` **强制**包 `RemoveScroll`（无 `modal={false}` 逃生口），`react-remove-scroll-bar` 往 `body` 注入 `overflow:hidden !important` + `margin-right:15px !important` → 冻结列表滚动、放大文档 `scrollWidth`（触发 541684116）、拦截滚动事件。`Popover` 默认 `modal={false}`，不改 `body` |
| 33 | MUST NOT 使用原生 `<select>` | 原生 select 在 **Chrome 里其实是安全的**（2009/2010 已修 issue 40330897，弹窗子 widget 被豁免）；但为与组件体系一致、且规避 macOS 自动填充下拉会关弹窗的残留坑，统一用自绘下拉 |
| 34 | 时区选择面板 MUST 是**有界滚动区**（面板高度固定 + 列表 `overflow-y: auto`），MUST NOT 溢出弹窗边界 | 弹窗只有 400×600；浮层实测高 381px，弹出时被视口裁掉 35px |
| 34-a | 时区搜索面板 MUST 是**绝对定位的浮层**（`absolute` + `bottom-full` + `z-30`），**锚在入口的上方**、浮在主页**上面**；MUST NOT 回到文档流 —— 展开前后主页的高度 MUST **完全不变**；MUST NOT 比**触发器**更宽 | 面板若在文档流里，一展开就把卡片撑高、主页跟着变长（用户反馈：「搜索的下拉框出来后不要让主页变长，不要占用主页的页面」）。浮在主页**上方**时，面板不必挤在清单卡片里那点空间 —— 它可以更高，主页也不用为了腾地方留一大片空白。比触发器更宽 → 看着不像「挂在按钮下面的下拉」，而是「主页整个变成了搜索页」（用户反馈：「它的宽度有点太宽了」） |
| 34-c | 面板高度 MUST 按**展开那一刻**量出来的「**头部下边缘 → 入口上边缘**」的空间算（结果列表 MUST 自己滚动：`flex-1` + `overflow-y: auto`） | 弹窗的高度是**内容驱动**的（清单越长弹窗越高），写死高度要么留白、要么盖过头部。量一次 → 面板正好填满头部与入口之间那段空间，既不浪费也不越界 |
| 34-d | 「添加时区」的入口 MUST 留在时区卡片里（清单**下方**），且展开时**始终在位**（MUST NOT 被替换成占位）—— 主页 MUST NOT 「跳」一下 | 入口是卡片的一部分（iOS「添加」在列表底部的写法）；浮层浮在它**上面**，不占它的位置 → 行高天然不变，不需要占位 |
| 34-e | 浮层的定位基准 MUST 是**入口自己**（组合框根节点 `relative`），MUST NOT 锚在画布上 | 锚在画布上就是「盖住整个主页」—— 一张比主页还大的浮层看着像「弹出了弹窗」，而不是一个下拉（用户反馈：「搜索框的弹窗不能超出主页的大小」） |
| 34-f | 浮层 MUST **完全落在主页范围内**（MUST NOT 超出画布），MUST 与**触发器同宽**（`inset-x-0`），且 MUST **止于头部下方**（品牌 / 站点开关 / 齿轮 MUST 仍然看得见） | 浮层是主页的**一部分**，不是另一个窗口：它 MUST NOT 比主页还大（MUST NOT 超出画布）。宽度按业界默认 —— **下拉宽度 = 触发器宽度**（Radix 的 `--radix-popover-trigger-width`、AntD 的 `dropdownMatchSelectWidth`、MUI 的 `popperWidth: 'same'`）。浮层一旦比触发器窄、又盖到主页顶端，就会把品牌与齿轮**切掉一半**（齿轮按钮被盖掉右半边 → 看着像坏了） |
| 34-b | 时区卡片 MUST NOT 用 `overflow-hidden` 裁剪（圆角改由清单区自己的 `rounded-t-xl` + `overflow-y: auto` 负责） | 清单短的时候，浮层面板会高过卡片 —— 被卡片裁掉就只剩几条结果了 |
| 34-g | 选择面板的候选项 MUST 显示 **IANA 标识 + UTC 偏移**；MUST NOT 再重复显示**城市名**（IANA 标识里已经带了城市） | `Africa/Abidjan` 旁边再写一个 `Abidjan` 是重复信息，却要占掉 ~80px —— 窄面板下（358px）长标识（`America/Argentina/Buenos_Aires`，30 字符）就容易被截断。去掉重复项后实测最长标识**不截断** |
| 35 | 时区选择面板 MUST NOT 溢出弹窗边界被裁切；`Esc` MUST 关闭面板、MUST NOT 关闭弹窗；点击面板外 MUST 收起面板 | FR-058 / 约束 55 |
| 36 | 选择面板 MUST 分组展示：首组 `Recent`（最近 3 条**共享**的使用项 —— **包含已在清单里的**，带对勾且不可再选），其后按洲分组；**浏览态**下同一时区 MAY 在 `Recent` 组与洲分组里各出现一次，**搜索结果**里 MUST NOT 出现两次 | FR-042 / FR-068。⚠️ 早先的规则是「`Recent` 只收**不在清单里**的」→ 用户反馈「上面选了以后下面看不到」（选中的时区本来就在清单里 → 下面的 Recent 组是空的，像是两边的数据不是一份）→ 改为**共享全量**（用户拍板：允许重复） |
| 36-a | **已添加**的时区 MUST 在浏览态与搜索结果中都**显示出来**并带**对勾**，且 MUST 标记为**不可再选** | 用户需要确认「这个时区我是不是已经加过了」；重复添加是幂等的，但对勾才是明确反馈 |
| 36-b | 已添加的时区 MUST **留在它本来的洲分组里、按目录的自然顺序排列**（MUST NOT 另开「Added」分组，MUST NOT 提到洲分组最前） | 清单里已经有了，选择面板里只需标出「已添加」，不该把它搬走、也不该打乱浏览顺序；它若落在洲分组的前 12 条之外，用**搜索**找得到（同样带对勾） |
| 36-c | 选择面板的每个候选项 MUST 显示其 **UTC 偏移量**（形如 `UTC+09:00`），且 MUST 按**当前时刻**计算（夏令时切换时自动变化） | 挑时区时最关心的就是「这个时区现在差几个小时」 |
| 37 | 输入搜索词时 MUST 隐藏 `Recent` 分组并返回**扁平**结果，同一时区 MUST NOT 出现两次 | FR-043 |
| 38 | 搜索 MUST 支持多维关键词：国家（`China`）、城市（`Beijing`）、缩写（`CST`）、偏移（`+8`）均命中 `Asia/Shanghai` | FR-044 |
| 38-a | 搜索框的提示语 MUST 只承诺**会显示出来的东西**（「Search time zone or UTC offset…」），MUST NOT 再提「city / region」 | 候选行里已经**不显示**城市名了（约束 34-g），提示语却还在说「按城市搜」→ 说的与给的不是一回事。**搜索能力**本身不变：输入 `Beijing` 仍然命中 `Asia/Shanghai`（约束 38） |
| 39 | 已满 **4** 条时，添加组合框 MUST **保留在原位但禁用**（用 `aria-disabled`，MUST NOT 用原生 `disabled` —— 原生禁用按钮**不派发指针事件** → tooltip 弹不出来），并给出上限提示；MUST NOT 移除入口 | FR-046（澄清裁决 + 2026-12-21 用户反馈 + 2026-12-25 用户反馈） |
| 39-a | 已满额时，入口**上方** MUST 有**一行常驻可见**的说明（如 `4 of 4 time zones used — remove one to add another.`）；MUST NOT 把原因**只**藏在 hover 提示里 | 用户反馈：「已经添加到最多个数时区后，下面的按钮不可按时，需要在合适的地方说明最多只能添加 5 个。不然用户不知道为什么突然不能点击了，会觉得很奇怪」。只给 tooltip 的话，用户不 hover 就永远不知道原因 —— 提示不该藏在交互之后 |
| 40 | 格式下拉 MUST 使用 Popover + Command 且**支持搜索** | FR-047 |
| 40-b | 模式切换的两个按钮 MUST 用**能说清是哪种时间**的文案，且 MUST **首字母大写**（`Unix Time` / `Date & Time`） | `Timestamp` / `Datetime` 都是术语、且字形相近容易看错 |
| 40-a | 时区搜索面板 MUST 是**独立的一层**：输入框与结果列表在**浮层里**，浮层浮在主页**上方** | 搜索是**一次独立的操作**，不是清单的一部分：浮在主页上方时，用户能同时看到「已有时区」（蒙在下面）与「候选时区」，且两者互不挤占 |

### 3.4 转换输入区契约（MUST）*(2026-12-25 用户反馈轮新增)*

| # | 约束 | 依据 |
|---|------|------|
| 68 | **Date & Time 方向**的输入框 MUST 是**原生日期时间选择控件** `<input type="datetime-local" step="1">`（左侧分段可单独键入年/月/日/时/分/秒，右侧自带日历 + 时钟图标点开即选）；**Unix Time 方向** MUST 保持文本输入框 | FR-032。用户：「Date & Time 输入框改为类似于 openreplay 的 timestamp converter 这种用日期时间选择控件的」——原生控件同时满足「可分段键入」与「点控件选择」，且零新增依赖 |
| 69 | **时区选择框 MUST 位于日期时间输入框的左侧**（与输入框**同一行**），MUST NOT 另起一行；它 MUST 只在 Date & Time 方向出现 | FR-062。用户先要求「在输入框右边」，后改为「**放左边**」—— 它解释的是「输入的墙上时间属于哪个时区」，语义上是**输入的修饰**，放在左边读起来是「用这个时区读右边的时刻」 |
| 70 | 时区选择框 MUST 使用**自绘浮层 + 搜索**（MUST NOT 用原生 `<select>` 或 Radix `Select`）；候选 MUST 覆盖**全部 IANA 时区**并支持多维搜索（国家 / 城市 / 缩写 / UTC 偏移）；浮层 MUST 落在画布内、MUST NOT 溢出被裁切，选中后 MUST 收起 | FR-063 + 约束 31~34（自绘下拉是本项目的既有约定，FR-060 禁原生控件） |
| 71 | 时区选择框的浮层 MUST **向下**展开（触发器在输入卡片顶部，向上会盖住头部），且 MUST **左对齐**于触发器（触发器在输入行**左端**）、MUST NOT 溢出画布；面板 MUST 是**有界滚动区**（高度封顶 + 列表自滚） | 约束 34-f（「浮层 MUST 止于头部下方」）与「下拉宽度 = 触发器宽度」在**窄触发器**下不成立：候选行带 IANA 标识（最长 30 字符），148px 的触发器宽度会截断标识 → 面板取更宽的固定宽度（260px）并与触发器**左边缘**对齐 |
| 72 | 刷新键 MUST 仍留在输入框**内部**（右端）；Date & Time 方向的**原生日历图标 MUST 被隐藏**（`::-webkit-calendar-picker-indicator`），改由**自建**的日历图标按钮调 `showPicker()` 打开**同一个**原生选择器 —— 两个按钮各占 24px 槽位（刷新键 `right-1`、日历键 `right-7`），输入框留 `pr-14` | 约束 50-c（刷新键在框内）+ 约束 68（原生控件自带图标）。⚠️ **UA 自绘图标的位置与宽度随 Chrome 版本 / 操作系统 / 语言 / 显示缩放而变**（实测：距输入框右边缘 **23~33px**，而无头 Chrome 里只有 14~24px）—— 拿写死的偏移去躲它，迟早会在别的机器上被压上（第一版就压上了：刷新键右边缘 193px 压进了图标左边缘 192.5px）。自己画图标 → 位置完全由我们控制 |
| 73 | 所选输入时区 MUST 持久化于本地存储（`settings.inputTimezone`），读不到 / 非法时 MUST 回退**浏览器本地时区**；MUST 仅存本地；刷新键 MUST 把输入框回填为**所选输入时区**下的当前时刻 | FR-064 |
| 74 | 输入框 MUST 是**草稿**：输入变化 MUST NOT 立刻改变时区清单；MUST 由输入框**右侧**的应用键（`→`）提交。两个方向都有该键；解析失败 MUST 给英文内联提示且 MUST NOT 清空输入 | FR-066。⚠️ 弹窗在「任何部件被激活」时即销毁 → 不能靠失焦提交（约束 59），必须有**显式**的提交动作 |
| 75 | **刷新键**与**切换输入时区** MUST **立即**生效（不必再点应用）；两者都是低频、明确的动作，而打字是高频的 —— 高频动作才需要显式提交 | FR-066 |
| 76 | 输入内容与已提交内容不一致时，应用键 MUST 有**可见的待应用提示**（实心样式）；已应用时 MUST 回到幽灵样式 | FR-066。没有提示的话，用户改完输入框却忘了点 → 清单一直是旧的 |
| 77 | 时区选择框的浮层宽度 MUST 与下方「添加时区」的浮层**一致**（整行宽）；触发器宽度 MUST 让日期时间输入框的**可用文字宽度**保持不变 | FR-067。⚠️ 原生 `datetime-local` 的显示宽度**随语言而变**（最宽的英文格式 `12/25/2026, 09:55:42 PM` 约 152px，当前格式约 121px），而可用宽度只有 136px —— 加一个 24px 的按钮就会把时刻文字**裁掉**。实测：触发器 148→136px + 输入框内两个小按钮 24→20px → 可用文字宽度**仍是 136px**（与加按钮之前一致） |
| 78 | 两个时区选择框 MUST **共用**同一份 Recent 数据（`settings.recentTimezones`）：在其中一处选过的时区 MUST 出现在另一处的 Recent 分组，且 MUST **实时**反映对方的变化（订阅 `chrome.storage.onChanged`）；`Recent` 组 MUST 展示**全部**共享条目（含已在清单里的，带对勾且不可再选） | FR-068。面板是常驻挂载的，只在挂载时读一次的话，另一边改完它不会更新。⚠️ 早先「`Recent` 只收不在清单里的」那条规则会让**下面**的浮层看不到上面选过的时区（清单里本来就有它）→ 用户反馈「两个选择框的 recent 没有共用」 |
| 79 | 两个选择面板 MUST 用**同一套置灰 + 打勾**的标记外观：「添加时区」标记**已在清单里**的时区，「输入时区选择器」标记**当前选中的**那个（再选一次没有意义）；两者都 MUST 不可再选。输入时区选择器 MUST NOT 因清单内容而改变候选的可用性（FR-065） | 用户反馈：「上面的时区选择框也做成下面的一样。如果选择了，就将选择的置灰，并打勾。」⚠️ 对勾的无障碍名称 MUST 区分两种含义：`Already added` / `Currently selected` |

---

## 4. 设置视图契约（Settings View）

| # | 约束 | 依据 |
|---|------|------|
| 41 | 设置视图 MUST 在**同一弹窗内**整体覆盖主页，MUST NOT 新开标签页 | FR-016 |
| 42 | 设置视图 MUST 提供**返回**入口（`ArrowLeft` 图标按钮） | FR-016 |
| 43 | 设置视图 MUST 含两个区块：`Date & time format` 与 `Auto-dismiss duration` | FR-017 / FR-002（英文） |
| 43-a | 分组标题 MUST 挪到**圆角卡片外面**（卡片上方），样式为 iPhone「设置」的**分组标签**：**12px Semibold 大写**、`--muted-foreground`、与卡片内容左对齐 | 标题待在卡片里时，它和第一项内容挤在一起，卡片显得又高又乱。iOS 的分组标签在卡片**外面**、小号灰色大写，一眼就分得清「这一组是什么」和「这一组里有什么」 |
| 44 | 格式列表项 MUST 为「名称行（名称 + 编辑 + 删除）+ 描述区」结构 | FR-018 |
| 45 | 格式化串 MUST 用**等宽字体的行内代码样式** | FR-018（需求 4.1a） |
| 45-a | 格式列表项 MUST 是**两行**：第 1 行 = **名称 + 格式串**（等宽字体的行内代码样式）+ 删除；第 2 行 = **预览示例**（这一串渲染出来长什么样）。MUST NOT 再用**第三行**摆格式串，MUST NOT 再画转弯箭头（`↳`） | 早先是**三行**（名称 / 格式串 / 预览）+ 一个跨两行的 `↳`：格式串一长就把预览挤出可视区，箭头还要单独占一列、跟行首的拖拽手柄抢同一条竖线。现在**格式串并到名称那一行**、**预览独占第 2 行** —— 两行就说完「这是什么格式」与「它长什么样」，箭头多余（用户反馈：「每一项由 3 行改为 2 行……去掉回车符号」） |
| 45-e | 格式行的操作区 MUST 只有**删除**一个按钮（编辑入口 = 名称 / 格式串本身，见约束 45-g） | 行尾只留一个破坏性动作 → 视线不会被两支小图标分走，破坏性按钮也无处可躲（它永远在**最右**） |
| 45-g | 格式项的**编辑入口 MUST 是名称 / 格式串本身**（点一下进编辑态；点格式串则**聚焦格式串那一栏**），MUST NOT 再摆单独的**铅笔图标**；名称 MUST 是**真正的按钮**（可 Tab 聚焦、Enter 触发），悬停时 MUST 有**下划线** + tooltip「Click to edit」 | 单击即可编辑的值**不需要单独的编辑图标**（Invoca inline editing 规范：TITAN-INLINE-02）；Notion / Things / Todoist 都是「点标题进编辑」。铅笔在行尾**离它编辑的名字太远**，而且每行一支 → 视觉重复（用户反馈：「设置页格式列表的编辑按钮感觉怪怪的」） |
| 45-f | 格式行处于**删除确认态**时：MUST NOT 渲染**格式串**（行内代码样式），第 2 行 MUST 仍是**预览** | 确认条比一整行还宽，格式串会把**格式名**挤成「US…」—— 名字才是「删的是哪一条」的关键信息 |
| 45-b | 格式列表的**行样式 MUST 与时区清单完全一致**：各项之间用 `divide-y` 分隔线；行容器 `flex items-start gap-1 px-2 py-2` + 悬浮时 `hover:bg-accent/40`；拖拽手柄独立放在**行首**；删除按钮中性色（`text-muted-foreground`，**满不透明**）且**悬浮转红**（`hover:bg-destructive/10 hover:text-destructive`） | 同一个弹窗里两套列表却长得不一样，看着像两个产品拼起来的。格式项的「名称 + 格式串 + 示例」是一组信息，行样式 MUST 与时区行说同一套视觉语言 |
| 45-c | 格式列表所在的卡片 MUST 与主页的**时区卡片**同款：**卡片自身不带内边距**（行自带 `px-2 py-2`），`overflow-hidden` | 卡片带 `p-3` 时，行的**悬浮底色**与**分隔线**只横跨卡片内部的窄条，和主页时区清单（横跨整张卡片）对不上；去掉卡片内边距后两张卡片才真的像同一套 |
| 45-d | 「添加格式」入口 MUST 与主页「添加时区」入口**同款**：卡片底部 `border-t` 分隔 + `p-2` + **虚线 ghost 按钮**且 `w-full`（**横跨整行**） | 一个只占文字宽度的小按钮挂在列表末尾，既不显眼也不像「入口」；横跨整行的虚线按钮与时区清单完全一致，用户一看就知道这一行是干什么的 |
| 46 | 格式列表的删除按钮 MUST **一直渲染**；**只剩 1 条**时 MUST **禁用 + tooltip 说明**，点击 MUST NOT 生效（保证至少 1 条） | FR-019（同约束 25）。删除按钮一直渲染 → 所有行的**编辑图标落在同一条竖线上**（上一轮那个「同尺寸空位」的方案会在行尾留一段看不见的空白，看着像少了个按钮） |
| 47 | 删除 MUST 为**行内确认**，MUST NOT 使用弹窗；确认条 MUST 出现在**被点的按钮原来的位置**（**同一行**），与主页的时区行**完全一致** | FR-020。同一个弹窗里两套确认方式（设置页掉到下一行、首页停在原位）看着像两个产品（用户反馈：「设置页的删除确认显示在下一行，与首页的处理方式不一样，改为显示在同一行」） |
| 48 | 编辑 MUST 为**原地编辑态**：名称输入框 + 格式串输入框 + 实时预览 + `Save` + `Cancel` | FR-021（需求 4.1c） |
| 48-a | 编辑态 MUST 是**贴边的一条带**（满宽、上下由分隔线界定），MUST NOT 是「卡片里再浮一个盒子」（圆角 + 边框的面板）；编辑带的输入框 MUST 与**格式名**左对齐（`px-7` = 28px = 行首手柄 16 + 间距 4 + 行内边距 8）；被编辑的行 MUST NOT 再带 `px-2` | 卡片去掉内边距后，行的悬浮底色与分隔线才横跨整张卡片；编辑态若仍是一个圆角面板，就成了「盒子里套盒子」，与周围的扁平行不像一套东西。编辑带自己带 `px-7`，输入框正好和格式名对齐 |
| 48-b | 编辑带 MUST 只有**两行**（第 1 行：名称输入框 + 格式串输入框；第 2 行：预览 + `Cancel` / `Save`），行数 MUST 与列表项一致 | 三行的编辑带比清单的一行高出一大截 —— 展开编辑时清单会「跳」一下（用户反馈：「编辑日期格式也类似，只用两行」） |
| 48-d | 编辑带 MUST **聚焦「点进来的那个字段」**（点名称 → 名称；点格式串 → 格式串） | 「点哪改哪」—— 进去就能接着改，不用再挪光标 |
| 48-c | 编辑带的两个输入框 MUST 用 **12px**（`text-xs`），与主页的转换输入框同一档 | 字号契约 §2.2 把「输入值」归在**正文 12px**；14px 的名称与格式串在 32px 高的框里偏大，抢了预览的戏（用户反馈：「编辑格式的输入框字体也需要减小」） |
| 48-e | 格式串输入框 MUST 带一个**帮助按钮**（图标按钮，**在输入框内部右端**，输入框留 `pr-8`）—— 与转换输入框里的刷新键同款（约束 50-c）：它作用于**这个**输入框 | FR-061；并排着放，它就成了另一个控件 |
| 48-f | 帮助浮窗 MUST 是**记号表**（记号 | 作用 | 示例）+ **常用整串**；常用整串 MUST 可**一键填入**输入框（并把焦点还回输入框） | FR-061。用户要的是「这条串渲染出来什么样」——只给记号表，用户还得自己拼；常用整串给的是**现成的答案**，点一下就能用 |
| 48-g | 帮助浮窗 MUST 是**有界滚动**的浮层（高度按可用空间封顶、内容自己滚），MUST 落在**画布之内**，MUST NOT 撑高文档 | 19 个记号 + 7 条常用整串远高于弹窗；用 Radix `Popover`（portal + 画布作裁剪祖先 → 面板永远落在画布内，且高度由 `--radix-popover-content-available-height` 封顶） |
| 49 | 实时预览 MUST 随格式串输入**即时更新**；保存前 MUST 校验名称非空且格式串可解析 | FR-022 |
| 50 | 列表底部 MUST 有 `+` 按钮，点击后在**末尾**新增一项并**直接进入编辑态** | FR-024（需求 4.1f） |
| 51 | 格式列表 MUST 支持拖动排序，且顺序 MUST 被持久化 | FR-023 |
| 52 | 格式列表 MUST NOT 固定高度；设置视图内容超出时 MUST 在设置视图内部滚动 | 原型冲突表 #17 |
| 53 | 自动消失时长 MUST 用 **Slider**，右侧 MUST 显示当前值（如 `5s`）；上限 **30 秒**，调整即时生效；**步长 MUST 为 1 秒** | FR-027 / FR-028 |

---

## 5. 焦点与键盘契约

| # | 约束 | 原因 |
|---|------|------|
| 54 | 所有可交互元素 MUST 可通过键盘到达，且具备可见焦点态（shadcn `focus-visible` ring） | FR-004 |
| 55 | `Esc` MUST 关闭当前浮层（Popover / Command），MUST NOT 关闭弹窗 | Radix 的 `DismissableLayer` 会先消费 Escape（Chromium 刻意从 `DialogClientView` 摘掉 Escape 加速键即为此）；无浮层时 Escape 关闭弹窗是浏览器行为，不干预 |
| 50-a | 需要聚焦的输入框 MUST 在 `useEffect` 中**主动调用 `focus()`**，MUST NOT 依赖 `autofocus` | 弹窗的 WebContents 在 `ShowBubble()` 之后才获得焦点，而 autofocus 在文档解析期应用 → 不可靠 |
| 50-b | **转换器输入框 MUST NOT 自动聚焦** —— 弹窗打开时、**切换模式（方向）时**都不聚焦，一律由用户自己点击 | 弹窗一打开（或一切换方向）就把整段时间戳选中，用户想「看一眼 / 复制一下」时反而碍事 |
| 50-c | 刷新按钮 MUST 在**输入框内部**（右端，与输入框共用同一个边框），输入框 MUST 留出 `pr-9` 让文字 MUST NOT 跑到按钮底下 | 刷新做的事是「把输入框里的内容换成当前时刻」—— 它作用于**这个输入框**。并排时它是个独立的方块、与输入框之间还夹着一道缝，看着像另一个控件，而不是「输入框的刷新键」（用户反馈：「让刷新按钮放在输入按钮内部，不要分开」） |
| 56 | 组合框与格式下拉的搜索框 MUST 支持 `⌘K` / `Ctrl+K` 聚焦 | 效率 |
| 57 | 行内删除确认态 MUST 可用键盘完成（Tab 到 `Delete` / `Cancel`，Enter 触发） | FR-004 |
| 58 | 拖拽排序 MUST 提供键盘等价路径（手柄聚焦后 `↑`/`↓` 移动） | FR-004 |
| 59 | MUST NOT 依赖 `blur` / `focusout` 事件提交任何数据 | 弹窗失焦即销毁 → 必然丢值（v0.3.0 D2 教训） |

---

## 6. 错误与空态契约

| # | 约束 | 依据 |
|---|------|------|
| 60 | 输入内容无法解析时 MUST 显示**英文内联提示**（`Alert` 样式），MUST NOT 清空用户输入，MUST NOT 使用原生弹窗 | FR-034 |
| 61 | 复制成功 MUST 有可见反馈（图标变 `Check` + success 色），MUST NOT 静默 | FR-038 |
| 62 | 时区清单为空（首次使用）时 MUST 显示引导文案，MUST NOT 留空白 | 视觉基调。v0.4.1 起**不自动聚焦**添加按钮（与约束 50-b 一致） |
| 63 | 所有失败 MUST 以内联提示呈现，MUST NOT 使用 `alert()` / `confirm()` / 任何原生对话框 | FR-016（v0.3.0 延续） |
| 64 | 打开批量转换页 MUST 用 `chrome.tabs.create({ url, active: false })`，或改由 service worker 发起 | 默认 `active: true` 会激活新标签页 → 弹窗销毁 → JS 上下文销毁 → 回调永不触发 |
| 65 | 弹窗 MUST 在打开时**立即**读取当前标签页，MUST NOT 等其它慢 Promise 之后再读 | `tabs.query` 是异步的；弹窗若在回调前销毁，回调永不触发 |
| 66 | 复制 MUST 用 `navigator.clipboard.writeText()`（`chrome-extension://` 是注册的安全 scheme）；MUST NOT 依赖 `document.execCommand` | `execCommand` 已废弃且不保证可用；Clipboard API 要求文档聚焦，而复制按钮是用户手势 → 满足条件 |
| 67 | 本轮 MUST NOT 新增 `clipboardWrite` 权限 | Chrome 因历史兼容允许无权限写入（Chrome 团队在 w3c/clipboard-apis#51 的原话）；新增权限会多一条安装警告，与「权限最小化」相悖。**实现阶段 MUST 实测验证**；若失败则按章程原则九单独确认 |
