# 契约：JSON 入口与提取页

**版本**：005 · **日期**：2026-12-27 · **规格**：[../spec.md](../spec.md)

> 本契约定义**从 JSON 中提取时间戳**这个功能的入口、页面构成与行为边界。
> 它**作废并取代** `specs/002-v2-deferred-features/contracts/batch-conversion.md`
> （措辞与文件名；**行为契约延续**）。

---

## §0 命名（FR-053 / FR-058）

| 承载面 | 旧 | **新** |
|--------|-----|-------|
| 入口 tooltip / 无障碍名称 | `Batch conversion` | **`JSON`** |
| 页面标题 | `Time Lens — Batch conversion` | **`Time Lens — JSON`** |
| README 清单项小标题 | `Batch conversion tab` | **`Extract from JSON`** |
| 页面路径 | `tabs/batch.html` | **`tabs/json.html`** |
| 共享模块 | `src/shared/batch-page.ts` | **`src/shared/json-page.ts`** |
| 导出 | `BATCH_PAGE_PATH` / `openBatchPage()` | **`JSON_PAGE_PATH` / `openJsonPage()``** |

> ⚠️ 全项目（界面文案 / README / CHANGELOG 本轮条目）MUST NOT 再出现
> 「Batch conversion / 批量转换」（SC-027）。**说明文字**承担完整语义。

---

## §1 入口（FR-051 / FR-052）

### 1.1 位置与形态

```text
弹窗头部
┌──────────────────────────────────────┐
│ [放大镜时钟] Time Lens    [JSON] [⚙] │   ← JSON 按钮在品牌名右侧、齿轮旁
└──────────────────────────────────────┘
```

| 属性 | 值 |
|------|-----|
| 位置 | 弹窗**头部**，齿轮按钮**旁** |
| 形态 | **图标按钮**（`Button variant="ghost" size="icon-sm"`） |
| 图标 | lucide **`Braces`**（JSON / 花括号意象，语义 unmistakable） |
| tooltip | **`JSON`**（Q17 的可发现性硬要求） |
| 无障碍名称 | `aria-label="JSON"` |
| 行为 | `openJsonPage()` → `chrome.tabs.create({ url, active: false })` |

### 1.2 打开方式

| # | 规则 | 依据 |
|---|------|------|
| J1 | MUST 用 `chrome.tabs.create`；MUST NOT 用 `window.open` | 既有约束（延续） |
| J2 | MUST 用 `active: false` | `active: true` 会激活新标签页 → 弹窗销毁 → JS 上下文销毁 → 回调永不触发 |
| J3 | 当前标签页 MUST **不被切换**；弹窗照常销毁是**预期行为** | US6 场景 5 |

### 1.3 ⚠️ 可达性（本功能的教训）

> v0.4.0 重建弹窗时，入口**根本没渲染**（`openBatchPage()` 函数还活着，但无人调用）。
> → 补入口时 MUST 有**可达性测试**：点入口 MUST 真能打开提取页，
> MUST NOT 只测「按钮渲染出来了」（US6 / 边界情况）。

---

## §2 提取页构成（FR-055）

```text
Time Lens — JSON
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
| J11 | `src/lib/jmespath-batch.ts` MUST **零改动** | FR-057 / SC-030 |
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
| A1 | 打开弹窗**一眼看到** JSON 入口；悬停显示名称 | 走查（SC-026） |
| A2 | 点入口 → 新标签页打开，标题 `Time Lens — JSON`，当前标签页**未被切换** | 走查（SC-026） |
| A3 | **可达性测试**存在且通过：点入口 → `chrome.tabs.create` 被调用，URL 正确 | 单测 |
| A4 | 提取页呈现为 shadcn 组件，无裸 `<textarea>` / `<table>` | 源码检索（SC-028） |
| A5 | 结果表每一行能一键复制该行内容 | 走查（SC-029） |
| A6 | 全项目检索无「Batch conversion / 批量转换」 | `rg` 检索（SC-027） |
| A7 | 现有 `jmespath-batch.test.ts` **全过**（引擎零回归） | `pnpm test`（SC-030） |
