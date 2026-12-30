# 契约：JSON 入口与提取页

**版本**：005 · **日期**：2026-12-27 · **规格**：[../spec.md](../spec.md)

> 本契约定义**从 JSON 中提取时间戳**这个功能的入口、页面构成与行为边界。
> 它**作废并取代** `specs/002-v2-deferred-features/contracts/batch-conversion.md`
> （措辞与文件名；**行为契约延续**）。

---

## §0 命名（FR-053 / FR-058）

| 承载面 | 旧 | **新** |
|--------|-----|-------|
| 入口按钮 tooltip / 无障碍名称 | `Batch conversion` | **`Extensions`**（2026-12-30 用户拍板：按钮代表**扩展本身**，点开是**下拉菜单**） |
| 菜单项文字 | `JSON` | **`JSON Timestamp Converter`** |
| 页面标题 | `Time Lens — Batch conversion` | **`Time Lens — JSON Timestamp Converter`** |
| README 清单项小标题 | `Batch conversion tab` | **`JSON Timestamp Converter`** |
| 页面路径 | `tabs/batch.html` | **`tabs/json.html`** |
| 共享模块 | `src/shared/batch-page.ts` | **`src/shared/json-page.ts`** |
| 导出 | `BATCH_PAGE_PATH` / `openBatchPage()` | **`JSON_PAGE_PATH` / `openJsonPage()``** |
| 引擎模块 | `src/lib/jmespath-batch.ts` | **`src/lib/json-extract.ts`** |
| 引擎单测 | `tests/unit/jmespath-batch.test.ts` | **`tests/unit/json-extract.test.ts`** |
| 样例集 | `tests/fixtures/batch-samples.json` | **`tests/fixtures/json-samples.json`** |
| 引擎导出 | `BatchOutcome` / `BatchExtraction` / `BatchError` / `BatchErrorKind` / `runBatchConversion()` | **`ExtractOutcome` / `ExtractResult` / `ExtractError` / `ExtractErrorKind` / `runJsonExtraction()`** |

> ⚠️ 全项目（界面文案 / README / CHANGELOG 本轮条目）MUST NOT 再出现
> 「Batch conversion / 批量转换」（SC-027）。**说明文字**承担完整语义。
>
> ⚠️ **引擎模块也在改名清单里**（2026-12-29 用户拍板）——
> 这是「文件名 / 符号名去 batch」与「T052 零改动」之间的取舍点：
> **逻辑逐字未动**（去掉注释与反向改名后，两份源码**逐字相同**），
> 变的只有**文件名、导出符号名、注释措辞**。
> 章程「附加约束 · 功能边界」**无需修订** —— 它约束的是
> 「MUST NOT 支持 JMESPath 之外的 JSON 查询语言」，与改名无关。
>
> ⚠️ **入口从「一个按钮」变成「一个下拉菜单」**（2026-12-30 用户拍板）——
> 按钮不再代表某一个功能，而是代表**扩展本身**（lucide `Blocks`）；
> 菜单里列的是扩展**单独打开的功能页**，当前只有一项，**后续加功能 = 加一项**
> （契约 §1.4）。

---

## §1 入口（FR-051 / FR-052）

### 1.1 位置与形态

```text
弹窗头部
┌──────────────────────────────────────────┐
│ [放大镜时钟] Time Lens       [Extensions] [⚙] │   ← 入口在品牌名右侧、齿轮旁
└──────────────────────────────────────────┘
```

| 属性 | 值 |
|------|-----|
| 位置 | 弹窗**头部**，齿轮按钮**旁** |
| 形态 | **图标按钮**（`Button variant="ghost" size="icon-sm"`）+ **下拉菜单** |
| 图标 | lucide **`Blocks`**（一组可插拔的模块 = 插件） |
| tooltip | **`Extensions`** |
| 无障碍名称 | `aria-label="Extensions"`；`aria-haspopup="menu"` |
| 行为 | 点开**下拉菜单**（MUST NOT 直接开页面） |

### 1.2 打开方式

| # | 规则 | 依据 |
|---|------|------|
| J1 | MUST 用 `chrome.tabs.create`；MUST NOT 用 `window.open` | 既有约束（延续） |
| J2 | MUST 用 `active: false` | `active: true` 会激活新标签页 → 弹窗销毁 → JS 上下文销毁 → 回调永不触发 |
| J3 | 当前标签页 MUST **不被切换**；弹窗照常销毁是**预期行为** | US6 场景 5 |
| J4 | 新标签页 MUST 开在**当前标签页的右边**（`index` = 当前活动标签页下标 + 1）；MUST NOT 落在**窗口末尾** | 2026-12-30 用户拍板 |
| J5 | 查不到当前标签页（查询失败 / 没有活动标签页）时 MUST **回退到「窗口末尾打开」**，MUST NOT 因此打不开页面 | J4 的兜底 |

> ⚠️ `chrome.tabs.query` **不需要** `tabs` 权限就能拿到 `index`
> （那个权限只管 `url` / `title` / `favIconUrl`）→ **权限画像不变**。

### 1.3 ⚠️ 可达性（本功能的教训）

> v0.4.0 重建弹窗时，入口**根本没渲染**（`openBatchPage()` 函数还活着，但无人调用）。
> → 补入口时 MUST 有**可达性测试**：点入口 MUST 真能打开提取页，
> MUST NOT 只测「按钮渲染出来了」（US6 / 边界情况）。
>
> ⚠️ 入口变成下拉菜单后，这条链是 **触发器 → 菜单 → 菜单项 → 页面**，
> 可达性测试 MUST 走**完整三段**（`tests/unit/json-entry-reachable.test.ts`）。

### 1.4 菜单结构与视觉（可扩展）

| 属性 | 值 |
|------|-----|
| 承载 | Radix **`Popover`**（MUST NOT 用 `DropdownMenu` / `Dialog` / `Select`） |
| 语义 | 面板 `role="menu"` + 项 `role="menuitem"`（项是面板的**直接子元素**） |
| 键盘 | 打开即聚焦**第一项**；`ArrowUp` / `ArrowDown` / `Home` / `End` 在菜单项间移动；`Esc` 关闭 |
| 扩展方式 | 菜单项**数据驱动**（`src/components/ExtensionsMenu.tsx` 的 `MENU_ITEMS` 数组）—— 加一项 = 加一行 |

> ⚠️ **为什么不用 Radix `DropdownMenu`**：它与 `Dialog` / `Select` 一样**强制包
> `RemoveScroll`** → 往 `body` 注入 `overflow:hidden !important` → 冻结滚动、
> 改写文档宽度（契约约束 31 / 32 记录过的真实故障）。`Popover` 默认
> `modal={false}` → **不改 `body`**，且仓库**已有**这个依赖 → **零新依赖**。

#### 视觉规格（**macOS 系统菜单**，用户 2026-12-30 拍板）

| # | macOS 系统菜单 | 本实现 | 令牌 |
|---|--------------|--------|------|
| V1 | 菜单文字 **13px**（SF Pro） | `text-[13px]`（字体栈本就是 `-apple-system`） | — |
| V2 | 行高 **22px** | `py-[2px]` + `leading-[17px]` ≈ 21px | — |
| V3 | 高亮是**内缩的圆角胶囊**（不是通栏色块） | 面板 `p-[5px]` + 项 `rounded-[4px]` → 高亮离面板边 5px | `--menu-highlight` |
| V4 | 半透明**毛玻璃**面板 | `backdrop-blur-xl` + 半透明面（浅色白 78% / 深色 `#262626` 78%） | `--menu-surface` |
| V5 | **10px 圆角** + 1px 发丝描边 | `rounded-[10px]` + `border`（浅色黑 12% / 深色白 14%） | `--menu-border` |
| V6 | **深投影**（菜单是浮层） | `0 12px 32px -8px rgba(0,0,0,.28)` + 0.5px 描边阴影 | `--menu-shadow` |
| V7 | 面板最小宽 **200px**，其余由内容撑开 | `min-w-[12.5rem]` + `w-max` | — |
| V8 | 高亮底色**中性** | 浅色黑 8% / 深色白 14% —— MUST NOT 用品牌蓝（那是 macOS **右键**菜单的样式） | `--menu-highlight` |

> ⚠️ **透明度 MUST 烘进令牌**（`H S% L% / A`）—— Tailwind 的颜色是
> `hsl(var(--x))` 形式（**没有** `<alpha-value>` 占位）→ 组件里写
> `/0.78` 这样的修饰符**不生效**。
>
> ⚠️ 面板 MUST NOT 用 `bg-popover` / `shadow-md`（shadcn 的 Popover 默认样式）：
> 那是「不透明面板 + 弱投影」，与 macOS 的毛玻璃材质对不上。
>
> 视觉走查基准见 `specs/005-brand-refresh/preview/menu/`（浅色 + 深色对照图 +
> 决定清单 + 复现步骤）。


---

## §2 提取页构成（FR-055）

> ⚠️ **2026-12-30 整页重做**（用户提供改版稿）—— 本节**取代** 2026-12-29 的
> 「Input 卡 + 结果表」版式。行为契约的**变化**逐条列在 §3.3。

```text
┌─ 顶栏 ───────────────────────────────────────────────────────┐
│ [⏱] Time Lens — JSON Timestamp Converter  {}   [● 3 / 4 Timezones ▾] │
└──────────────────────────────────────────────────────────────┘
┌─ 左栏 ─────────────────────────┬─ 右栏 ─────────────────────┐
│ JSON Payload   [Beautify][Sample]│ Converted Timestamps       │
│  67 lines · 1,144 chars         │  [Rows | 2×2 Grid] [Copy CSV]│
│ ┌───────────────────────────┐    │ ┌─────────────────────────┐ │
│ │ JSON 编辑区（可拖拽）     │    │ │ #1  1798504022  [s]  [📋]│ │
│ └───────────────────────────┘    │ │ type invoice.created    │ │
│ ── 可拖拽分隔条 ──               │ │ Asia/Shanghai           │ │
│ [JMESPath | events[*].{…}][Convert]│ │ +0800  2026-12-29 …   │ │
│ ── 可拖拽分隔条 ──               │ └─────────────────────────┘ │
│ Live Extract Preview             │                              │
│  ● 5 items matched   events[*].… │                              │
│  [语法高亮的 JSON]                │                              │
└────────────────────────────────┴──────────────────────────────┘
```

### 2.1 组件清单

| 区域 | 组件 | 状态 |
|------|------|------|
| JSON 输入 | shadcn **`Textarea`** | 沿用（registry 直取，零依赖） |
| 表达式输入 | 自绘 `json-path-group`（`input` + `JMESPath` 前缀） | 🆕 新增 |
| 执行 | shadcn **`Button`**（默认变体 = 主色） | 沿用 |
| 版式切换 | shadcn **`ToggleGroup`** / **`ToggleGroupItem`** | 已有，改用它 |
| 时区浮层 | shadcn **`Popover`** + `Button` | 已有，改用它 |
| 结果卡片 | 自绘卡片（**不再是 `Table`**） | 🆕 新增 |
| 单位 / 序号徽标 | shadcn **`Badge`** | 已有 |
| 行内复制 | shadcn `Button`（`ghost` / `icon-sm`）+ lucide `Copy` / `Check` | 沿用 |
| 提示条 | 自绘 `json-toast`（`role="status"`） | 🆕 新增 |

| # | 规则 | 依据 |
|---|------|------|
| J4 | MUST NOT 残留裸 `<textarea>` / 裸 `<table>` | FR-055 / SC-028 |
| J5 | 组件来源 MUST 是 shadcn 官方 registry 的 `new-york` 变体（`ui.shadcn.com/r/styles/new-york/*.json`）；MUST NOT 自行发明第二套组件 | 原则十一 |
| J6 | MUST **不装** shadcn CLI（组件零依赖；CLI 会带整棵依赖树 + 网络） | 原则四 / 八 |
| J7 | MUST NOT 出现改版稿里的「**Popup entry**」入口说明块与开关按钮 | 用户 2026-12-30 拍板 |

### 2.2 实时预览（Live Extract Preview）

| # | 规则 | 依据 |
|---|------|------|
| J8 | 表达式 / JSON 变化后 MUST **防抖**（180 ms）重算并就地显示结果 | 改版稿 |
| J9 | MUST 有五种状态：`valid` / `empty` / `incomplete` / `error` / `invalid-json`，各有一个状态点与一句说明 | 改版稿 |
| J10 | 出错 / 没写完时 MUST **保留上一次的有效结果**（预览区继续显示它），并在路径回显处写明「holding …」 | 改版稿 |
| J11 | 语法高亮 MUST 用**记号数组**渲染（`lib/json-preview.ts` 的 `tokenizeJson`）；MUST NOT 用 `dangerouslySetInnerHTML` 拼 HTML 字符串 | XSS / CSP |

### 2.3 结果卡片

| # | 规则 | 依据 |
|---|------|------|
| J12 | 一张卡片 = 匹配结果里的**一个元素** | 改版稿 |
| J13 | 标量元素 → 一张卡片一个时间戳字段；**投影对象**元素（`events[*].{type: type, time: time}`）→ 卡片里 MUST 分开「上下文字段」与「时间戳字段」 | 改版稿 |
| J14 | 卡片 MUST 存**归一化后的 `epochMs`**，MUST NOT 存渲染好的字符串 → 换时区 / 换格式串只是重新渲染，MUST NOT 重新提取 | 改版稿 |
| J15 | 「哪些字段算时间戳」MUST 由**数值区间 + 键名启发式**共同判定（`lib/json-cards.ts` 的 `isLikelyTimestamp`）—— 只有数值时 MUST NOT 区分 `time` 与 `price` | 改版稿 |
| J16 | 时间戳识别 MUST 复用 `lib/timestamp.ts` 的 `parseTimestamp()`（**唯一实现**）；MUST NOT 另写一份位数判定 | 章程「时间戳识别」 |
| J17 | 版式 MUST 有两档：`Rows`（时区多时）与 `2×2 Grid`（时区少时） | 改版稿 |
| J18 | 「Copy CSV」MUST 导出「上下文列 + Field / Raw / Unit + 各时区列」，含逗号 / 引号的字段 MUST 转义 | 改版稿 |
| J19 | 卡片里**没有**时间戳的元素 MUST 给一个「非法」占位（卡片不消失） | 改版稿 |

### 2.4 表达式输入（自动补全 + 自动配对）

| # | 规则 | 依据 |
|---|------|------|
| J20 | 字段补全候选 MUST 来自**已解析的 JSON**；JSON 解析失败时 MUST NOT 给候选 | 改版稿 |
| J21 | 候选定位 MUST 优先按**基准路径**（`events[*].` → 该数组首个元素的字段），定位不到时退回「整份文档出现过的字段名」 | 改版稿 |
| J22 | 括号 / 引号 MUST **自动配对**；在闭合符上再按一次 MUST 只移动光标；Backspace 夹在一对括号中间时 MUST 一起删 | 改版稿 |
| J23 | 键盘：↑ / ↓ 选候选，Enter / Tab 采用，`Esc` 关闭；无候选打开时 Enter = 提交转换 | 改版稿 |
| J24 | 光标位置 MUST 用 React 的方式还原（`useLayoutEffect` + 待还原位置 ref）；MUST NOT 依赖 `requestAnimationFrame` / `setTimeout` 的时序 | 后台标签页 rAF 可能不触发 |

### 2.5 时区浮层

| # | 规则 | 依据 |
|---|------|------|
| J25 | 候选 MUST 是扩展里**已配置**的那份时区列表（`settings.timezones`）；本页 MUST NOT 新增第二份时区配置 | 用户 2026-12-30 拍板 |
| J26 | 勾选 MUST 只决定「**本页**显示哪几列」，仅存于会话；MUST NOT 写存储 | 用户 2026-12-30 拍板 |
| J27 | MUST 至少留一个时区（取消最后一个时弹回提示） | 改版稿 |
| J28 | 扩展里一个时区都没配时 MUST 回退到**浏览器本地时区** | 既有行为 |

### 2.6 显示格式与提示条

| # | 规则 | 依据 |
|---|------|------|
| J29 | 显示格式 MUST 用**用户自维护的格式串**（记号引擎，`formatDateTime`）；MUST NOT 引入 `ISO 8601` / `Relative` 两套新渲染 | 用户 2026-12-30 拍板 / 章程「日期时间格式」 |
| J29b | 原始值带毫秒精度时（13 位毫秒 / 带小数的秒级），渲染值 MUST 在用户格式串后**补一段毫秒**（用记号引擎自己的 `SSS`）—— 改版稿即如此；整秒的值 MUST NOT 补 | 改版稿 |
| J30 | 复制反馈 MUST 用 `role="status"` 的提示条内联呈现；MUST NOT 用 `alert()` | J18 |
| J31 | 「Beautify JSON」MUST 把 JSON 重新排版；解析失败时 MUST 给一句英文提示且 MUST NOT 清空输入 | 改版稿 |
| J32 | 「Load Sample」MUST 填入样例载荷与样例表达式 | 改版稿 |

### 2.7 行内复制（FR-056）

| # | 规则 | 依据 |
|---|------|------|
| J33 | 每个时区单元格 MUST 有一个复制图标 | FR-056 |
| J34 | 复制内容 MUST 等于**该单元格显示的文本** | FR-056 |
| J35 | MUST 与浮层、弹窗时区行的复制行为**保持一致** | FR-056 |

---

## §3 行为边界

### 3.1 查询语言（FR-057）

| # | 规则 | 依据 |
|---|------|------|
| J10 | 查询语言 MUST 保持 **JMESPath**；MUST NOT 更换引擎或语法 | FR-057 |
| J11 | `src/lib/json-extract.ts` 的**引擎逻辑 MUST 零改动** —— 查询语法、错误分类、资源限制、归一化规则 MUST 一字不动。**例外（2026-12-30）**：新增导出 `extractRawResult()`（返回**原始**匹配值），`extractTimestamps()` 改为**委托**它 —— 于是**只有一处** `search()` 调用点、一套限额、一套错误映射 | FR-057 / SC-030 |
| J12 | 章程「附加约束 · 功能边界」**无需修订** | Q16 |

### 3.2 行为不变（SC-030）

| # | 行为 | 状态 |
|---|------|------|
| J13 | 粘贴 JSON（会话只在内存里，关掉标签页即消失） | 不变 |
| J14 | 写 JMESPath 表达式 | 不变 |
| J15 | 执行 → 提取 → 归一化 → 按时区列表转换 | 不变 |
| J18 | 错误**内联**呈现（英文；MUST NOT 用 `alert()` / `confirm()`） | 不变 |
| J19 | 错误时 MUST **不清空**已粘贴的 JSON | 不变 |
| J36 | 分栏比例 / 表达式 / JSON 内容 MUST 只存于**内存**（MUST NOT 写 `localStorage` / `sessionStorage` / `chrome.storage`） | 不变（并扩展到分栏比例） |

### 3.3 行为变化（2026-12-30 整页重做）

| # | 旧行为 | 新行为 | 为什么 |
|---|--------|--------|--------|
| V1 | 结果**分页**（200 条/页）+ 前后翻页 | **取消分页** → 结果区可滚动，卡片一次性渲染 | 卡片比表格行高得多，分页会让人反复翻页；改版稿即如此 |
| V2 | 显示格式与时区列表在**执行时定格** | **取消定格** → 卡片存 `epochMs`，改时区 / 改格式串立即重算 | 卡片化之后重算只是重新渲染，重提取既慢又没必要 |
| V3 | 只提取**数字**（`events[*].time`） | 支持 **`{}` 投影**（`events[*].{type: type, time: time}`）→ 卡片里同时给出上下文与时间戳 | 改版稿的核心能力；需要引擎暴露原始匹配值（J11 的例外） |
| V4 | 只有一个「执行」按钮 | 增加**实时预览**（防抖 180 ms）+ 字段自动补全 + 括号自动配对 + Beautify / Load Sample | 改版稿 |
| V5 | 无复制导出 | 增加 **Copy CSV** | 改版稿 |
| V6 | 无可拖拽分隔条 | 增加**左右**与**上下**两条可拖拽分隔条（双击复位；左右那条方向键可调） | 改版稿 |
| V7 | 页面标题 `Time Lens — JSON Timestamp Converter` | **改回** `Time Lens — JSON` | 用户 2026-12-30 拍板「样式要和原型一致」→ 顶栏标题按改版稿走（旁边的 `{}` 标记承担「这是 JSON 页」的语义） |
| V8 | 扩展入口在弹窗头部（`Extensions` 下拉菜单） | **不变**（改版稿里的「Popup entry」入口说明块**已去掉**） | 用户 2026-12-30 拍板 |

---

## §4 验收

| # | 验收项 | 方法 |
|---|--------|------|
| A1 | 打开弹窗**一眼看到**「扩展」入口；悬停显示名称 `Extensions` | 走查（SC-026） |
| A2 | 点入口 → **下拉菜单**展开 → 点 `JSON Timestamp Converter` → 新标签页打开，标题 `Time Lens — JSON Timestamp Converter`，当前标签页**未被切换**，新标签页开在**当前标签页的右边** | 走查（SC-026） |
| A3 | **可达性测试**存在且通过：点触发器 → 菜单 → 菜单项 → `chrome.tabs.create` 被调用，URL / `active: false` / `index` 正确 | 单测 |
| A4 | 提取页呈现为 shadcn 组件，无裸 `<textarea>` / `<table>` | 源码检索（SC-028） |
| A5 | 结果表每一行能一键复制该行内容 | 走查（SC-029） |
| A6 | 全项目检索无「Batch conversion / 批量转换」 | `rg` 检索（SC-027） |
| A7 | 现有 `jmespath-batch.test.ts` **全过**（引擎零回归） | `pnpm test`（SC-030） |

---

## §5 落地记录（2026-12-29 · Phase 8 / T045–T053）

### 5.1 实测结果

| 验收项 | 期望 | 实测 | 判定 |
|--------|------|------|------|
| A3 | 可达性测试存在且通过 | `tests/unit/json-entry-reachable.test.ts`（6 个用例） | ✅ |
| A3′ | **该测试确实有牙** | 临时移除入口按钮 → 6 个用例**全部变红**；还原 → 全绿 | ✅ |
| A4 | 无裸 `<textarea>` / 裸 `<table>` | 源码核对 + 单测守门（`json-page.test.ts`） | ✅ |
| A6 | 全项目无「Batch conversion / 批量转换」 | `rg` → **零命中** | ✅ |
| A6′ | 文件名无 `batch` | `find src tests -iname "*batch*"` → **零命中** | ✅ |
| A7 | 引擎零回归 | 去掉注释 + 反向改名后，新旧源码**逐字相同** | ✅ |
| — | 权限画像未变 | `permissions = ["storage"]` | ✅ |

### 5.2 落地细节与偏离

| 项 | 做法 | 说明 |
|----|------|------|
| **执行按钮** | `InputGroup` + `InputGroupAddon` + shadcn `Button`（默认变体） | 契约 §2.1 写的是「执行按钮用 `InputGroupAddon`」——本仓库**手写**的 `InputGroupAddon` 是静态内容 `<div>`（`InputGroupButton` 才是 `<button>`），故采用「Addon 里放 `Button`」的写法；**主色 `#0A84FF`** 落在 `Button` 上（FR-009 / SC-003 的主色落点之一） |
| **行内复制** | 复制文本 = 原始时间戳 + 每个时区单元格的显示文本，用**制表符**分隔 | 「所见即所得」，粘进表格软件正好一列一个时区 |
| **跳过计数** | 一个「N skipped」徽章 + 括号里带「non-numeric / non-timestamp」明细 | 契约要求「结果数 / 跳过数」两个徽章；明细折进徽章文案，不额外加第三个 |
| **Enter 提交** | 表达式输入框按 Enter 直接执行 | **新增**的便利交互（与弹窗「Enter commits」一致）；J13–J20 列出的行为**一条未改** |
| **引擎改名** | `jmespath-batch.ts` → `json-extract.ts`（含导出符号名） | **用户 2026-12-29 拍板**；逻辑逐字未动（见 §0 的说明） |

### 5.3 一处需要知道的取舍

T052 原本要求「`src/lib/jmespath-batch.ts` **零改动**」，T053 却要求
`rg "Batch conversion|批量转换" src/ tests/` **零命中** —— 两者在同一个文件上
直接冲突（文件名带 `batch`、注释里有 5 处「批量转换」）。

**用户裁决：全部改名（含引擎）** → 引擎的**逻辑**零改动（可机器证明），
只有**文件名 / 符号名 / 注释措辞**变；`spec.md` 的 FR-057 / SC-030 与
`tasks.md` 的 T047 / T052 已同步修订。

---

## §6 落地记录（2026-12-30 · Phase 8.5 / T080–T090）

### 6.1 这一轮改了什么（用户 2026-12-30 拍板）

| 项 | 之前 | 之后 |
|----|------|------|
| 头部按钮 | 一个「JSON」按钮（lucide `Braces`），点它**直接开页面** | 一个「**Extensions**」按钮（lucide `Blocks`），点开**下拉菜单** |
| 菜单 | —— | 目前一项 `JSON Timestamp Converter`；**后续加功能 = 加一项**（`MENU_ITEMS` 数组） |
| 页面标题 | `Time Lens — JSON` | `Time Lens — JSON Timestamp Converter` |
| README 清单项 | `Extract from JSON` | `JSON Timestamp Converter` |
| 新标签页位置 | **窗口末尾** | **当前标签页的右边**（`index` = 当前活动标签页下标 + 1） |

### 6.2 实测结果

| 验收项 | 期望 | 实测 | 判定 |
|--------|------|------|------|
| A1 | 入口可发现 | tooltip `Extensions` + `aria-label="Extensions"` + lucide `Blocks` | ✅ |
| A2 | 菜单 → 页面 | 点触发器出菜单（`role="menu"`）→ 点 `JSON Timestamp Converter` 开页 | ✅ |
| A3 | 可达性测试有牙 | `tests/unit/json-entry-reachable.test.ts`（9 个用例，走**触发器 → 菜单 → 菜单项**完整三段） | ✅ |
| J4 | 新标签页在当前标签页右边 | `chrome.tabs.query({active:true,currentWindow:true})` → `index = 当前下标 + 1` | ✅ |
| J5 | 查不到时回退 | 查询失败 / 无活动标签页 → 不传 `index` → 落在窗口末尾，**MUST NOT 打不开** | ✅ |
| — | 权限画像未变 | `chrome.tabs.query` **不需要** `tabs` 权限即可拿 `index` → `permissions` 仍只有 `["storage"]` | ✅ |
| — | 依赖未增加 | 复用已有的 `@radix-ui/react-popover`；MUST NOT 用 `DropdownMenu`（它强制包 `RemoveScroll`，违反约束 31 / 32） | ✅ |
| — | 回归门禁 | `pnpm typecheck` 0 errors · `pnpm lint` 0 warnings · `pnpm test` **49 文件 / 696 用例全过** · `pnpm build` 成功 | ✅ |

### 6.3 一处需要知道的取舍

`openJsonPage()` 从**同步**变成**异步**（要先 `await chrome.tabs.query`
才知道新标签页该插在哪）→ 调用方 MUST 用 `void openJsonPage()`，
测试 MUST `await openJsonPage()`（否则断言会早于 `chrome.tabs.create` 发生）。

---

## §7 落地记录（2026-12-30 · Phase 10 / T100–T108）

### 7.1 这一轮改了什么（用户提供改版稿）

| 项 | 之前 | 之后 |
|----|------|------|
| 版式 | 上「Input 卡」+ 下「结果表」的单列流 | **左右分栏**（左：JSON + 表达式 + 实时预览；右：结果卡片） |
| 结果 | `<Table>` + 分页（200/页） | **卡片列表**（滚动，不分页）+ `Rows` / `2×2 Grid` 两档版式 |
| 提取能力 | 只取数字（`events[*].time`） | 支持 **`{}` 投影**（`events[*].{type: type, time: time}`）→ 卡片分「上下文」与「时间戳」 |
| 反馈 | 点「Extract」才出结果 | **实时预览**（防抖 180 ms）+「待转换」提示 |
| 输入辅助 | —— | 字段**自动补全** + 括号 / 引号**自动配对** |
| 工具 | —— | **Beautify JSON** / **Load Sample** / **Copy CSV** |
| 版面调节 | —— | 左右、上下**两条可拖拽分隔条**（双击复位） |
| 时区 | 直接用扩展配置的列表 | 顶栏**时区浮层**：在扩展已配置的列表里勾选「本页显示哪几列」 |
| 提示 | —— | `role="status"` 的**提示条** |

### 7.2 两项用户拍板（与改版稿不同的地方）

| 项 | 改版稿 | 本实现 | 理由 |
|----|--------|--------|------|
| 时区来源 | 页内自带写死的 4 个（UTC / 东京 / 洛杉矶 / 伦敦） | **扩展里已配置的那份列表**，勾选只影响本页 | 避免第二份时区配置；与扩展其它部分口径一致 |
| 显示格式 | `Standard` / `ISO 8601` / `Relative` 三档 | **只用用户自己的格式串**（记号引擎） | 章程「日期时间格式」MUST NOT 引入第二套记号语义 |
| 入口说明 | 顶栏一个「Popup entry」开关 + 一段入口说明 | **去掉** | 用户 2026-12-30 拍板 |
| 页面标题 | `Time Lens — JSON` | `Time Lens — JSON`（沿用改版稿） | 用户 2026-12-30 拍板「样式要和原型一致」 |

### 7.3 实测结果

| 验收项 | 期望 | 实测 | 判定 |
|--------|------|------|------|
| 版式 | 左右分栏占满视口高度 | `html/body` 锁高 + `#__plasmo` 显式高度；三条滚动容器各自滚 | ✅ |
| 实时预览 | 边输入边算，出错保留上一次结果 | 五种状态齐备；出错时预览区保留旧结果并回显「holding …」 | ✅ |
| 字段补全 | 光标在 `events[*].` 时给出该数组元素的字段 | 给出 4 条（`id` / `type` / `time` / `price`），`time` 标为 `timestamp` | ✅ |
| 自动配对 | `{` `[` `(` `"` `'` 自动补闭合符 | 已实现（越位覆盖、成对删除） | ✅ |
| 卡片化 | 投影对象 → 上下文 + 时间戳 | `events[*].{type: type, time: time}` → 上下文 `type`、时间戳 `time` | ✅ |
| 单位识别 | 秒 / 毫秒 / 带小数秒 | `s` / `ms` / `s.ms` 三种标签 | ✅ |
| 时区浮层 | 在扩展配置的时区里勾选 | 「4 / 4 Timezones」→ 勾选后即时重算（卡片存 `epochMs`） | ✅ |
| CSV 导出 | 含上下文列与各时区列 | 表头 `#,type,Field,Raw,Unit,UTC,Asia/Shanghai,…` | ✅ |
| 复制 | 复制的内容 = 显示的文本 | 每个时区单元格一个复制图标 + 提示条 | ✅ |
| 无 Popup entry | 页面上没有入口说明块 | 源码检索无 `Popup entry` / `entryBanner` | ✅ |
| **视觉对齐改版稿** | 页面的样式**逐字取自改版稿** | `src/tabs/json.css` = 改版稿 `<style>` 块**原样搬过来**（类名、尺寸、圆角、描边、配色、字重全照抄）；页面组件**沿用改版稿的类名**（`app-shell` / `topbar` / `pane-card` / `ts-card` / `tz-row` / `syn-*` …）→ 样式表**一行都不用改写** |
| **毫秒显示** | 原始值带毫秒时显示毫秒 | `1798518422350` → `2026-12-29 04:27:02.350`；整秒值不补 | ✅ |
| 权限画像 | 不变 | `permissions = ["storage"]`，`host_permissions` 不变 | ✅ |
| 依赖 | 不增加 | 复用已有的 `ToggleGroup` / `Popover` / `Badge` / `Button` | ✅ |
| 回归门禁 | 全过 | `tsc --noEmit` 0 errors · `eslint .` 0 warnings · `vitest run` **51 文件 / 738 用例全过** · `plasmo build` 成功 | ✅ |

### 7.4 三处需要知道的取舍

**① 样式表是「搬过来」的，不是「照着写」的**

用户 2026-12-30 反馈「样式要和原型一致，我看到的和原型不一样」→
本页的样式**直接用改版稿的 CSS**：改版稿的 `<style>` 块搬进
`src/tabs/json.css`，页面组件**沿用改版稿的类名**。

只做了四处**机械**改动（规则本身一条未改）：

| 改动 | 为什么 |
|------|--------|
| 变量加前缀（`--border` → `--jl-border` 等 47 个） | 改版稿的变量名与项目令牌**同名** → 直接同名会**自引用**（`--border: hsl(var(--border))`）→ 整条声明失效，**所有描边消失** |
| 变量映射到项目令牌 + 补**深色档** | 改版稿是纯浅色的；项目要求跟随系统主题 |
| 删掉「Popup entry」入口说明块 | 用户拍板 |
| 补 `#__plasmo` 的高度 | Plasmo 的挂载点是 `body` 的直接子元素 |

**② 引擎文件新增了一个导出**

`src/lib/json-extract.ts` 新增 `extractRawResult()`（返回 JMESPath 的**原始**
匹配值），`extractTimestamps()` 改为**委托**它。

- **为什么**：卡片化需要 `{}` 投影出来的**对象**（含上下文字段），
  而 `extractTimestamps()` 只保留数字 → 投影对象会被整条丢掉。
- **代价**：J11「引擎逻辑零改动」多了一个**例外**（§3.1 已写明）。
- **保证**：查询语法、错误分类、资源限制、归一化规则**一字未动**，
  且**只有一处** `search()` 调用点 —— `tests/unit/json-extract.test.ts`
  （零回归门禁）**全过**。

**③ 预览脚本 MUST 与真实页面同序加载 CSS**

Tailwind 的 preflight 与本页样式都是**未分层**的 → 同优先级时**后加载的赢**。
本地预览页若把两个 CSS 反过来加载，描边会被 preflight 的 `*{border-width:0}`
整条抹掉 —— 走查时会看到「样式全丢了」的假象。
（真实产物 `tabs/json.html` 的顺序是对的：先 Tailwind、后本页。）

---


