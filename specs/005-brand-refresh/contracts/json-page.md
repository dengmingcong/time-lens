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

```text
Time Lens — JSON Timestamp Converter
粘贴 JSON，用一条 JMESPath 表达式指出时间戳所在的位置，
按你配置的时区列表逐个转换。
（会话只保存在这个标签页里，关掉即消失。）

┌─ Input ─────────────────────────────────────┐
│  [Textarea]                                 │  ← JSON 输入（shadcn）
│  ┌──────────────┬────────┐                  │
│  │ [InputGroup] │Extract │                  │  ← 表达式 + 执行
│  └──────────────┴────────┘                  │
│  [Alert]  ← 错误内联提示                    │
│  [Badge]  ← 计数（结果数 / 跳过数）          │
└──────────────────────────────────────────────┘
── Separator ──
┌─ Results ───────────────────────────────────┐
│  [Table]                                    │
│   ┌────────┬─────────────┬─────┐            │
│   │Timestamp│Asia/Shanghai│Copy │           │  ← 每行一个复制图标
│   ├────────┼─────────────┼─────┤            │
│   │…       │…            │[📋] │            │
│   └────────┴─────────────┴─────┘            │
│              [Previous] [Next]              │
└──────────────────────────────────────────────┘
```

### 2.1 组件清单

| 区域 | 组件 | 状态 |
|------|------|------|
| JSON 输入 | shadcn **`Textarea`** | 🆕 **新增**（registry 直取，零依赖） |
| 表达式 + 执行 | `InputGroup` + `Button` | `InputGroup` 已有；执行按钮用 `InputGroupAddon` |
| 结果表 | shadcn **`Table`** | 🆕 **新增**（registry 直取，零依赖） |
| 计数 | `Badge` | 已有 |
| 分区 | `Separator` | 已有 |
| 行内复制 | lucide `Copy` 图标按钮 | 🆕 新增 |

| # | 规则 | 依据 |
|---|------|------|
| J4 | MUST NOT 残留裸 `<textarea>` / 裸 `<table>` | FR-055 / SC-028 |
| J5 | 组件来源 MUST 是 shadcn 官方 registry 的 `new-york` 变体（`ui.shadcn.com/r/styles/new-york/*.json`）；MUST NOT 自行发明第二套组件 | 原则十一 |
| J6 | MUST **不装** shadcn CLI（两个组件零依赖；CLI 会带整棵依赖树 + 网络） | 原则四 / 八 |

### 2.2 行内复制（FR-056）

| # | 规则 | 依据 |
|---|------|------|
| J7 | 结果表每一行 MUST 有一个复制图标 | FR-056 |
| J8 | 复制内容 MUST 等于**该行显示的文本** | FR-056 |
| J9 | MUST 与浮层、弹窗时区行的复制行为**保持一致** | FR-056 |

---

## §3 行为边界（零回归）

### 3.1 查询语言（FR-057）

| # | 规则 | 依据 |
|---|------|------|
| J10 | 查询语言 MUST 保持 **JMESPath**；MUST NOT 更换引擎或语法 | FR-057 |
| J11 | `src/lib/json-extract.ts`（原 `src/lib/jmespath-batch.ts`）的**引擎逻辑 MUST 零改动** —— 改名、改符号名、改注释措辞可以，**查询语法、错误分类、资源限制、归一化规则 MUST 一字不动** | FR-057 / SC-030 |
| J12 | 章程「附加约束 · 功能边界」**无需修订** | Q16 |

### 3.2 行为不变（SC-030）

| # | 行为 | 状态 |
|---|------|------|
| J13 | 粘贴 JSON（会话只在内存里，关掉标签页即消失） | 不变 |
| J14 | 写 JMESPath 表达式 | 不变 |
| J15 | 执行 → 提取 → 归一化 → 按时区列表转换 | 不变 |
| J16 | 分页（200 条/页）+ 前后翻页 | 不变 |
| J17 | 跳过计数（非数字类型 / 非时间戳值） | 不变 |
| J18 | 错误**内联**呈现（英文；MUST NOT 用 `alert()` / `confirm()`） | 不变 |
| J19 | 错误时 MUST **不清空**已粘贴的 JSON | 不变 |
| J20 | 显示格式与时区列表在**执行时定格** | 不变 |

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


