---

description: "Task list for TimeLens v0.2.0 功能补齐（US1–US4 四个用户故事）"

---

# Tasks: TimeLens v0.2.0 功能补齐

**Input**: Design documents from `/specs/002-v2-deferred-features/`

**Prerequisites**: plan.md ✅, spec.md ✅, research.md ✅, data-model.md ✅, contracts/ ✅（5 份）, quickstart.md ✅

**范围**：US1（P1，JSON 批量转换）、US2（P2，弹窗复制与固定）、US3（P2，取值区间校验）、US4（P3，搜索历史智能排序）。

**测试任务说明**：章程《开发工作流》第 6 步要求「单元测试覆盖核心业务逻辑且全部通过」，且本轮 5 份契约均带**测试契约章节**（`contracts/batch-conversion.md` §10、`contracts/popup-actions.md` §6、`contracts/timestamp-range.md` §6、`contracts/search-history-sorting.md` §6），因此本清单**包含**单元测试任务，并按契约要求**先写测试、确认失败、再实现**。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3, US4)
- Include exact file paths in descriptions

## Path Conventions

- **Single project**: `src/`, `tests/` at repository root
- 产物路径以仓库根为基准：`src/...`、`tests/...`、`public/...`、`scripts/...`
- 本轮新增目录 `src/batch/` 与 `src/popup/`、`src/options/` 平级（同为 React 扩展页）

---

## 阶段顺序说明

spec 中 US1 为 P1，US2 / US3 为 P2，US4 为 P3。本清单严格按 spec 优先级排列：

1. **US1（P1）→ US2（P2）→ US3（P2）→ US4（P3）**

**两个例外需要说明**：

1. **Phase 2（Foundational）承载一个跨故事共享的纯函数**。`isWithinTimestampRange` 同时被 US1（批量数值归一化）与 US3（`parseTimestamp` 接入）使用——按「被多个故事使用的实体放入最早阶段」的规则，它落在 Foundational，从而 US1 与 US3 仍**相互独立**。
2. **US2 的 `auto-dismiss.ts` 返回值变更被拆成两个任务**（T023 实现 / 同一任务内适配既有测试），因为它改变了既有模块的公开 API 形状——按章程原则九，实现该任务时 MUST 先向用户确认修改方式。

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 引入本轮唯一的新依赖、递增版本号、创建批量转换页的构建骨架，使 `pnpm build` 从第一天起可用且产物路径稳定。

- [x] T001 运行 `pnpm add --save-exact @jmespath-community/jmespath@1.6.0`，把该库写入 `package.json` 的 `dependencies`（**非** devDependencies——它会被打包进 `dist/src/batch/` 的运行时产物；项目既有约定为精确锁版本、无 `^`）
- [x] T002 [P] 把 `package.json` 与 `public/manifest.json` 的 `version` 同步递增为 `0.2.0`（两处 MUST 一致；**MUST NOT** 改动 `permissions` / `optional_host_permissions`——权限画像 MUST 与 v0.1.0 完全一致，见 FR-027）
- [x] T003 [P] 创建 `src/batch/index.html`，镜像 `src/options/index.html` 的结构（`<html lang="zh-CN">`、`<div id="root">`、`<script type="module" src="./main.tsx">`），`<title>` 为「TimeLens 批量转换」
- [x] T004 [P] 创建 `src/batch/main.tsx`（`createRoot` + `StrictMode` 挂载 `#root`，镜像 `src/options/main.tsx`）、`src/batch/App.tsx`（**占位**：仅一段中文说明文案）、`src/batch/batch.css`（**占位**：仅基础 reset）——占位使 `pnpm build` 在 US1 实现前保持可用（沿用 v0.1.0 T011 的骨架模式）
- [x] T005 在 `vite.config.ts` 的 `pages` 模式 `rollupOptions.input` 中新增 `batch: 'src/batch/index.html'` 入口（依赖 T003、T004；**MUST NOT** 改动 `sw` 与 `content` 两个模式的配置）
- [x] T006 验证工具链：`pnpm typecheck`（0 errors）→ `pnpm lint`（0 warnings）→ `pnpm test`（全绿）→ `pnpm build`；断言 `dist/src/batch/index.html` 存在、`du -sk dist/` ≤ 1024 KB（SC-007）、`grep -c 'jmespath-community' dist/content.js` 为 0、`grep -c 'jmespath-community' dist/src/background/service-worker.js` 为 0（JMESPath MUST NOT 进入内容脚本与 service worker，见 contracts/manifest-v2.md §3）

**Checkpoint**: 工具链与批量页骨架就绪，后续故事可并行开工

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 提供被 **US1 与 US3 共用**的取值区间判定原语。本轮其余故事（US2 / US4）不依赖本阶段。

> 归属说明：`isWithinTimestampRange` 同时服务 US1 的批量数值归一化与 US3 的 `parseTimestamp` 接入——按「被多个故事使用的实体放入最早阶段」的规则放入本阶段，避免两个故事同时改 `src/lib/timestamp.ts`。

- [ ] T007 [P] 在 `src/lib/timestamp.ts` 中新增 `export const MAX_TIMESTAMP_EPOCH_MS = 4102444800000`（2100-01-01T00:00:00Z，闭区间上界）与 `export function isWithinTimestampRange(epochMs: number): boolean`（`epochMs <= MAX_TIMESTAMP_EPOCH_MS` 且 `Number.isFinite(epochMs)`）。**本任务 MUST NOT 改变 `parseTimestamp` 的现有行为**——接入由 US3 的 T030 完成；MUST NOT 改动既有的位数判定、唯一数字序列、秒级小数截断规则（SC-008）
- [ ] T008 在 `tests/unit/timestamp-range.test.ts` 中为 `isWithinTimestampRange` 建立测试并确认通过：上界 `4102444800000` → `true`（闭区间）、`4102444800001` → `false`、`0` → `true`、`-1` → `false`、`NaN` / `Infinity` → `false`。MUST NOT 依赖运行环境时区（断言基于绝对毫秒值）

**Checkpoint**: 共享原语就绪，US1 与 US3 可独立开工

---

## Phase 3: User Story 1 - JSON 批量转换 (优先级: P1) 🎯 MVP

**Goal**: 用户在独立扩展页粘贴 JSON 文本、输入一条 JMESPath 表达式，即可一次性看到全部提取到的时间戳在已配置时区下的本地时间。

**Independent Test**: 打开 `src/batch/index.html`（或从工具栏弹窗 / 设置页的「批量转换」入口进入）→ 粘贴 `{"events":[{"time":1704700800},{"time":1704704400}]}` → 输入 `events[*].time` → 执行 → 验证是否显示 2 个时间戳的转换结果；再分别用 `events[0].time`（标量）、`missing[*].x`（未匹配）、`events[*].time.x`（空数组）、`events[`（语法错误）、`{"a":1,}`（非法 JSON）验证 5 种异常路径各自的**不同**中文提示。

**契约依据**: contracts/batch-conversion.md · data-model.md §3.2–§3.4 · research.md D1–D7

- [ ] T009 [US1] 创建 `tests/fixtures/batch-samples.json`：批量转换测试样例集——合法 JSON、非法 JSON（带 position）、标量结果、数组结果、空数组结果、`null` 结果、混合类型（数字 + 字符串 + 布尔 + 嵌套对象）、10 位秒级 / 13 位毫秒级 / 非时间戳数值、以及 100 项的大样例
- [ ] T010 [P] [US1] 创建 `tests/unit/jmespath-batch.test.ts` 并确认其失败，覆盖 contracts/batch-conversion.md §10 的**全部 13 条**用例（JSON 解析成功/失败+position、超 5MB 上限、表达式合法/语法错误、`null` → `outcome:'not-found'`、`[]` → `outcome:'empty'`、标量 → `outcome:'matched'` 且长度为 1、混合类型跳过计数、10 位判定秒级 / 13 位判定毫秒级、非整数/负数/0/`[1e10,1e12)` 被跳过、端到端管线、100 项耗时 `< 1000ms`）
- [ ] T011 [US1] 创建 `src/lib/jmespath-batch.ts` 实现 contracts/batch-conversion.md §2 的公开 API：`MAX_PASTE_LENGTH = 5 * 1024 * 1024`、`BatchOutcome`（`'matched' | 'empty' | 'not-found'`）、`BatchExtraction`、`BatchError`（`kind` 为 `'json-invalid' | 'expression-invalid' | 'expression-failed' | 'input-too-large'`）、`parseJsonInput`、`extractTimestamps`、`normalizeTimestampValues`、`runBatchConversion`。**MUST** 用 `validate(expression)` 预检语法（不抛异常）、**MUST** 用 `search(data, expr, { maxDepth: 32, maxNodes: 512, maxOutputSize: 5000, timeoutMs: 500 })` 并把库的英文错误映射为中文提示、**MUST** 复用 T007 的 `isWithinTimestampRange` 做区间判定、**MUST NOT** 依赖 `chrome.*` 或 DOM（保持 `src/lib/**` 的纯逻辑分层约束）
- [ ] T012 [P] [US1] 创建 `src/batch/components/JsonInput.tsx`：JSON 粘贴区（`<textarea>`）+ 体积上限提示 + 「粘贴内容过大（上限 5 MB），请精简后再试」的文案（MUST NOT 用 `alert()`）
- [ ] T013 [P] [US1] 创建 `src/batch/components/ExpressionInput.tsx`：JMESPath 表达式输入框 + 执行按钮
- [ ] T014 [P] [US1] 创建 `src/batch/components/ResultList.tsx`：结果表格。**MUST** 复用 `src/lib/datetime-format.ts` 的 `formatZoneLine(epochMs, timezoneId, formatId)`（MUST NOT 另建格式化器——`Intl.DateTimeFormat` 实例按 `timezoneId` 缓存的策略才能生效）；用户未配置任何时区时**回退显示浏览器本地时区一行**（回退只发生在渲染层，MUST NOT 写入存储）；时区 ID MUST 以 12px 淡灰呈现、其余 14px 常规色；超过 200 条时分页（每页 200 条）并展示总条数
- [ ] T015 [P] [US1] 创建 `src/batch/components/ErrorNotice.tsx`：中文错误提示区（按 `BatchError.kind` 映射文案，MUST 内联呈现，MUST NOT 用 `alert()`）
- [ ] T016 [US1] 整体替换 `src/batch/App.tsx` 的占位实现：会话状态（`jsonText` / `expression` / 结果 / 错误）**仅存于 React 组件内存**（MUST NOT 写入 `chrome.storage` / `localStorage` / `sessionStorage`——FR-028），并挂载 T012–T015 的四个组件；界面 MUST 提示「会话仅保留在当前标签页，关闭后清空」
- [ ] T017 [P] [US1] 整体替换 `src/batch/batch.css` 的占位样式：结果表格、粘贴区、错误提示的布局，**MUST** 支持 `@media (prefers-color-scheme: dark)` 深浅两套（沿用 `src/options/options.css` 的 CSS 变量约定）
- [ ] T018 [P] [US1] 创建 `src/shared/batch-page.ts`：导出 `BATCH_PAGE_PATH = 'src/batch/index.html'` 与 `openBatchPage()`（内部 `chrome.tabs.create({ url: chrome.runtime.getURL(BATCH_PAGE_PATH) })`）。**MUST** 用 `chrome.tabs.create`（MUST NOT 用 `window.open`）；**MUST NOT** 引入 `sidePanel` 权限
- [ ] T019 [US1] 在 `src/popup/App.tsx` 中加入「批量转换」入口按钮，调用 T018 的 `openBatchPage()`（FR-003 的两个入口之一）
- [ ] T020 [US1] 在 `src/options/App.tsx` 中加入「批量转换」入口按钮，调用 T018 的 `openBatchPage()`（FR-003 的两个入口之二）

**Checkpoint**: US1 可独立演示与验收 —— **MVP 达成**

---

## Phase 4: User Story 2 - 页面内弹窗增强：复制与固定 (优先级: P2)

**Goal**: 用户在网页上看到转换结果后，可一键复制时间文本到剪贴板；也可把弹窗固定在页面上，不被自动消失与页面刷新打断。

**Independent Test**: 在已启用的页面上双击一个时间戳 → 弹窗出现且底部有「复制 / 固定 / 关闭」三个按钮 → 点「复制」，确认剪贴板内容为 `2024-01-08 12:00:00 +0800 Asia/Shanghai`（含偏移量与时区 ID）→ 点「固定」，确认 5 秒后**不**消失且页面 DOM 变更时**不**关闭 → 点「取消固定」，确认恢复 5 秒自动消失 → 点「关闭」，确认立即消失。

**契约依据**: contracts/popup-actions.md · data-model.md §3.1 / §4 · research.md D8–D10

> ⚠️ **本阶段含跨模块改动（章程原则九）**：T023 改变了 `src/content/auto-dismiss.ts` 的公开 API 形状（返回值从 `() => void` 改为控制器对象）。实现该任务时 MUST 先向用户说明影响范围（`src/content/auto-dismiss.ts`、`src/content/index.ts`、`tests/unit/content-popup.test.ts`）并确认修改方式。

- [ ] T021 [P] [US2] 创建 `tests/unit/content-popup-actions.test.ts` 并确认其失败，覆盖 contracts/popup-actions.md §6 的**全部 7 条**：控制器暴露 `setPinned`/`pinned`/`stop`、`setPinned(true)` 后计时器到期**不**触发 `onDismiss`、`setPinned(true)` 后锚点失效**不**触发 `onDismiss`、`setPinned(true)` 后宿主被摘除**仍**触发 `onDismiss`、`setPinned(false)` 后重新启动**完整** `autoDismissMs` 计时器、复制内容 = 第一行的 `dateTimeText + ' ' + offsetText + ' ' + timezoneId`、剪贴板写入失败返回 `false`（不抛异常）
- [ ] T022 [P] [US2] 创建 `tests/unit/content-detector.test.ts` 并确认其失败：事件的 `composedPath()` 包含弹窗宿主（`#timelens-root`）时，检测器**不**触发识别；**MUST NOT** 用 `event.target` 判断（`mode:'closed'` 的 Shadow DOM 会重定向 target）
- [ ] T023 [US2] 改造 `src/content/auto-dismiss.ts`：返回值从 `() => void` 改为控制器对象 `{ stop(): void; setPinned(pinned: boolean): void; readonly pinned: boolean }`。`setPinned(true)` MUST 清除计时器并使 rAF 循环跳过锚点相关的关闭判定（锚点移除 / 矩形塌缩 / 位移 > 2px），但 **MUST NOT** 跳过 `host.isConnected === false` 的判定；`setPinned(false)` MUST 重新启动一个**完整**的 `autoDismissMs` 计时器（不恢复剩余时间）。同一任务内适配 `tests/unit/content-popup.test.ts` 中既有的 `startAutoDismiss` 调用点（改为 `controller.stop()`）
- [ ] T024 [US2] 创建 `src/content/popup-actions.ts`：渲染 `.tl-actions` 按钮行（`data-action` 分别为 `copy` / `pin` / `close`）+ 事件委托 + 剪贴板写入。主路径 `navigator.clipboard.writeText`（MUST 在用户手势的同步调用栈内首次调用），回退路径 `document.execCommand('copy')` + 临时 `<textarea>`（MUST 立即 `remove()`、MUST NOT 残留于页面）；回退路径 MUST 开启一个 ≤ 200ms 的**检测器抑制窗口**以免 `textarea.select()` 触发的选区变更造成误识别；**MUST NOT** 声明 `clipboardWrite` 权限；按钮的 `pointerdown` MUST `stopPropagation()`（否则会被 `popup-drag.ts` 的拖拽逻辑吞掉 click）；成功反馈 MUST 在按钮内就地变更文案（「已复制」/「复制失败」），MUST NOT 新增 DOM 节点（避免触发布局跳动与 DOM 变更观察）
- [ ] T025 [US2] 修改 `src/content/detector.ts`：排除来自弹窗宿主的事件（MUST 用 `event.composedPath()` 判断；无弹窗时视为「非来自弹窗」）。此改动修复「用户点『复制』按钮时先触发一次新识别、把旧弹窗销毁、导致复制行为丢失」的缺陷
- [ ] T026 [US2] 修改 `src/content/content.css`：追加 `.tl-actions` 与 `.tl-action` 样式（按钮字号 MUST 为 12px、MUST NOT 与 `.tl-time` 的 14px 竞争视觉层级、MUST NOT 给 `.tl-actions` 加 `transform`、MUST 补齐 `@media (prefers-color-scheme: dark)` 下的边框与背景）
- [ ] T027 [US2] 修改 `src/content/index.ts`：把 T023 的控制器接入 `showPopup`（保存控制器引用以便「固定 / 取消固定」时调用 `setPinned`），挂载 T024 的按钮行，并把当前弹窗宿主的引用传给 T025 的检测器排除逻辑；「固定」状态 MUST 为**运行时内存态**（MUST NOT 写入 `chrome.storage`），随弹窗销毁而消亡

**Checkpoint**: US2 可独立演示与验收

---

## Phase 5: User Story 3 - 时间戳取值区间校验 (优先级: P2)

**Goal**: 页面上订单号、金额、随机 ID 等同为 10 位或 13 位的数字串不再被误判为时间戳；落在有效区间内的时间戳行为完全不变。

**Independent Test**: 双击 `4102444801`（2100 年后）→ **无弹窗、无报错**；双击 `9999999999`（2286 年）→ 无弹窗；双击 `4102444800000`（恰好等于上界，闭区间）→ **弹窗正常显示**；双击 `1704700800` 与 `1704700800.123` → 照常显示。

**契约依据**: contracts/timestamp-range.md · research.md D11 · data-model.md §1

- [ ] T028 [US3] 在 `tests/fixtures/timestamps.json` 中追加区间边界样例：`4102444800000` 与 `4102444800`（恰好等于上界 → valid）、`4102444800001` / `4102444801` / `4102444800.001` / `9999999999` / `9999999999999`（→ invalid），每条附 `note` 说明
- [ ] T029 [US3] 在 `tests/unit/timestamp.test.ts` 中追加 contracts/timestamp-range.md §6 的**全部 12 条**区间用例并确认其失败；**既有的 20 余条输入输出矩阵用例 MUST 全部保持通过**（含 `0000000000001` → `epochMs: 1` 与 `0000000000` → `epochMs: 0`——位数规则已隐含更晚的下界，区间校验 MUST NOT 改变这两条的结果）
- [ ] T030 [US3] 修改 `src/lib/timestamp.ts` 的 `parseTimestamp`：三个分支（13 位毫秒 / 10 位秒 / 10 位 + 小数）MUST 基于**归一化后的 `epochMs`** 调用 T007 的 `isWithinTimestampRange`，越界返回 `null`；MUST NOT 改变位数判定规则与秒级小数的**截断**行为（`slice(0,3)` 而非四舍五入）；区间外的输入 MUST 与非法输入同等静默（不创建 DOM、不发消息、不打 `console.error`）；MUST NOT 改变 `ParsedTimestamp` 的字段结构

**Checkpoint**: US3 可独立演示与验收

---

## Phase 6: User Story 4 - 时区搜索历史智能排序 (优先级: P3)

**Goal**: 经常使用的时区因累计使用次数更高而排在搜索历史前列，配置常用时区更快。

**Independent Test**: 连续搜索并选中 `Asia/Tokyo` **5 次** → 再搜索并选中 `America/New_York` 1 次 → 打开设置页，确认 `Asia/Tokyo` 排在 `America/New_York` **前面**；确认历史仍只保留 10 条且同一时区只占 1 条。

**契约依据**: contracts/search-history-sorting.md · data-model.md §2.1–§2.3 · research.md D12

> ⚠️ **本阶段含跨模块改动（章程原则九）**：`src/shared/types.ts` 的 `SearchHistoryEntry` 新增字段、`src/shared/storage.ts` 的搜索历史语义变更。实现 T031 时 MUST 先确认修改方式。

- [ ] T031 [US4] 在 `src/shared/types.ts` 的 `SearchHistoryEntry` 中新增 `useCount: number`（累计使用次数）字段并补注释。**本任务仅改类型声明**，MUST NOT 改变任何运行时行为
- [ ] T032 [US4] 在 `tests/unit/storage.test.ts` 中追加 contracts/search-history-sorting.md §6 的**全部 9 条**用例并确认其失败：存量条目（无 `useCount`）读取后 `useCount === 1` 且**条目未被丢弃**、`useCount` 非法（负数 / NaN / 字符串）夹取到 1、同 ID 重复搜索 5 次后只占 1 条且 `useCount === 5`、`useCount` 不同则高者排前、`useCount` 相同则 `searchedAt` 较新者排前、两者全同则保持原序（稳定）、超过 10 个仍只保留 10 条、同 ID 多条存量条目保留 `useCount` 较大者、`clearSearchHistory` 后为空。**既有用例 MUST 全部保持通过**
- [ ] T033 [US4] 修改 `src/shared/storage.ts`：① `normalizeSearchHistory` —— `useCount` 缺失视为 `1`、非法值夹取到 `1`、同 ID 保留 `useCount` 较大者（相同时保留 `searchedAt` 较新者）、排序改为 `useCount` 降序 → `searchedAt` 降序 → 原序（稳定）、仍截断到 10 条；② `addSearchHistory` —— 新条目继承同 ID 旧条目的 `useCount` 并 **+1**（无旧条目则从 1 起）。MUST NOT 改变存储键名、整体覆盖写入语义、移除同 ID 旧条目、新条目置于数组头部、长度 > 10 截断尾部这五条既有规则
- [ ] T034 [US4] 修改 `src/options/components/SearchHistory.tsx`：在条目辅助信息中追加使用次数（如「用过 3 次」），让排序依据对用户可见；MUST 保持条目的主标签（IANA ID）、点击行为（快速加入配置列表）、「清空历史」入口与上限提示不变
- [ ] T035 [US4] 核对 `src/options/App.tsx` 的两条计数路径：`handlePick`（搜索并选中）MUST 经 `addSearchHistory` 使 `useCount` 递增；`handleHistoryPick`（点击历史条目快速添加）MUST **不**重写历史条目——既有的「历史记录的是『搜索』行为」语义保持不变

**Checkpoint**: 全部 4 个故事均可独立演示，P1–P3 范围完成

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: 影响多个故事的收尾事项。

- [ ] T036 [P] 创建 `tests/unit/options-search-history.test.ts`：历史列表渲染与交互（按给定顺序渲染条目、点击条目触发 `onSelect(timezoneId)`、「清空历史」触发 `onClear`）
- [ ] T037 在 `CHANGELOG.md` 中记录 v0.2.0 的用户可见变更（JSON 批量转换、弹窗复制与固定、取值区间校验、搜索历史智能排序），并更新「已知限制」章节（移除「JSON 批量转换与时间戳取值区间校验推迟到 v2」条目）
- [ ] T038 执行 `specs/002-v2-deferred-features/quickstart.md` §5.1–§5.4 的全部场景（US1 16 项 + US2 12 项 + US3 6 项 + US4 6 项），逐条记录结果
- [ ] T039 执行 `specs/002-v2-deferred-features/quickstart.md` §6 的回归验证（v0.1.0 的 10 条回归场景 + 三种进程时区各跑一次 `pnpm test`，三次结果 MUST 完全一致）
- [ ] T040 验证性能与体积预算：批量转换 100 个时间戳 ≤ 1s（SC-002，测 `src/lib/jmespath-batch.ts`）、弹窗呈现 ≤ 100ms（SC-001，测 `src/content/index.ts`）、时区检索 ≤ 100ms（SC-005，测 `src/lib/timezone.ts`）、`du -sk dist/` ≤ 1024 KB（SC-007）、`dist/content.js` 体积与 v0.1.0 持平（±5%）、单页启用状态内存占用 ≤ 20MB（SC-007）
- [ ] T041 验证权限与隐私画像：`public/manifest.json` 的 `permissions` 仍是 `["storage","activeTab","scripting"]` 且 **无 `clipboardWrite`**、`optional_host_permissions` 仍是 `["*://*/*"]`、安装时零权限警告、`src/` 与产物中 `fetch`/`XMLHttpRequest`/`WebSocket`/`sendBeacon` 计数为 0、**`chrome.storage.local` 中 MUST NOT 出现用户粘贴的 JSON 文本与 JMESPath 表达式**（FR-028）
- [ ] T042 手动验证深浅色模式：`src/content/content.css` 的弹窗（含新增的 `.tl-actions` 按钮行）与 `src/batch/batch.css` 的批量转换页，在 Chrome 浅色 / 深色系统主题下均清晰可读
- [ ] T043 门禁复核（章程《开发工作流》第 6 步）：`pnpm typecheck`（`tsconfig.json`）0 errors、`pnpm lint`（`eslint.config.mjs`）0 warnings、`pnpm test`（`vitest.config.ts` + `tests/unit/`）全绿、`npx prettier --check .`（`.prettierrc.json`）通过
- [ ] T044 打包发布件：`pnpm package` 生成 `timelens-0.2.0.zip`，断言 `manifest.json` 位于 ZIP 根目录且包体 ≤ 1MB

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 无依赖，可立即开始
- **Foundational (Phase 2)**: 依赖 Setup 完成 —— 阻塞 US1 与 US3（共享 `isWithinTimestampRange`）；US2 与 US4 实际不依赖本阶段
- **User Stories (Phase 3+)**: US1 / US3 依赖 Foundational；US2 / US4 仅依赖 Setup。推荐串行推进（按 spec 优先级：US1 → US2 → US3 → US4），每步完成后按章程原则六汇报并取得确认
- **Polish (Final Phase)**: 依赖全部 4 个故事完成

### User Story Dependencies

- **User Story 1 (P1)**: 依赖 Foundational 的 `isWithinTimestampRange`（T007）；**不依赖**其他故事。US1 单独上线即产生完整价值
- **User Story 2 (P2)**: **不依赖**其他故事。改动集中在 `src/content/**`，与 US1 的 `src/batch/**`、US3 的 `src/lib/timestamp.ts`、US4 的 `src/shared/**` 文件不重叠
- **User Story 3 (P2)**: 依赖 Foundational（它自己接入 T007 的函数）；**不依赖**其他故事。改动集中在 `src/lib/timestamp.ts` 单文件
- **User Story 4 (P3)**: **不依赖**其他故事。改动集中在 `src/shared/types.ts`、`src/shared/storage.ts`、`src/options/components/SearchHistory.tsx`

### Within Each User Story

- 测试任务 MUST 先写并确认失败，再写实现
- 纯逻辑（`src/lib/**`）先于 UI 与内容脚本
- 存储层与类型先于读取它们的组件
- 故事完成后再进入下一优先级

### Parallel Opportunities

- Setup 的 T002–T004（文件互不重叠）在 T001 之后可并行；T005 依赖 T003/T004
- Foundational 的 T007 可与 T008 并行起草，但 T008 依赖 T007 的导出
- US1 的 T009–T010、T012–T015、T017–T018 可并行；T011 依赖 T010，T016 依赖 T012–T015
- US2 的 T021–T022 可并行；T023–T026 相互独立；T027 依赖 T023–T025
- US3 的 T028 可与 T029 并行起草；T030 依赖 T029
- US4 的 T031 先行（类型声明）；T032 依赖 T031；T033 依赖 T032；T034/T035 依赖 T033
- Polish 的 T036 可与其它收尾并行

### 串行点（不可并行）

| 文件 | 涉及任务 | 原因 |
|------|----------|------|
| `src/lib/timestamp.ts` | T007（共享函数）→ T030（US3 接入） | 同一文件先后编辑；先加共享原语，再由 US3 接入 |
| `src/options/App.tsx` | T020（US1 入口）→ T035（US4 计数路径核对） | 两个故事先后编辑同一文件（US1 在前，按优先级） |
| `src/content/index.ts` | T027 | US2 内部串联点：需在 T023–T025 完成后统一接线 |
| `src/batch/App.tsx` | T004（占位）→ T016（整体替换） | 占位先保证构建可用，US1 填充真实逻辑（沿用 v0.1.0 T011→T029 模式） |
| `src/batch/batch.css` | T004（占位）→ T017（整体替换） | 同上 |
| `src/content/auto-dismiss.ts` | T023 | API 形状变更，MUST 在动手前按原则九取得确认 |

---

## Parallel Example: User Story 1

```bash
# 一次并行发起（不同文件、无相互依赖）：
Task: "创建 tests/fixtures/batch-samples.json"
Task: "创建 tests/unit/jmespath-batch.test.ts（先写并确认失败）"
Task: "创建 src/batch/components/JsonInput.tsx"
Task: "创建 src/batch/components/ExpressionInput.tsx"
Task: "创建 src/batch/components/ResultList.tsx"
Task: "创建 src/batch/components/ErrorNotice.tsx"
Task: "创建 src/shared/batch-page.ts"

# 随后串行：
Task: "创建 src/lib/jmespath-batch.ts（依赖测试失败确认）"
Task: "整体替换 src/batch/App.tsx（依赖四个组件）"
Task: "在 src/popup/App.tsx 加入口"
Task: "在 src/options/App.tsx 加入口"
```

---

## Parallel Example: User Story 2

```bash
# 一次并行发起（不同文件、无相互依赖）：
Task: "创建 tests/unit/content-popup-actions.test.ts（先写并确认失败）"
Task: "创建 tests/unit/content-detector.test.ts（先写并确认失败）"

# 随后并行（实现层，互不重叠）：
Task: "改造 src/content/auto-dismiss.ts 为控制器对象"
Task: "创建 src/content/popup-actions.ts"
Task: "修改 src/content/detector.ts 排除弹窗宿主事件"
Task: "修改 src/content/content.css 追加 .tl-actions 样式"

# 最后串行：
Task: "修改 src/content/index.ts 串联"
```

---

## Implementation Strategy

### MVP First（US1）

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**：按 quickstart.md §5.1 逐条核对 US1 的 16 项场景 → **MVP 可上线**
5. 补充验证：US1 MUST NOT 让 JMESPath 进入 `content.js`（T006 已断言）

> 本项目的 MVP 取 **US1（P1）** 单独成立——JSON 批量转换是 v0.1.0 规格中已定义但被推迟的唯一成片功能，独立可交付完整价值，且不影响页面内弹窗的既有链路。

### Incremental Delivery

1. Setup + Foundational → 共享原语就绪
2. + US1 → **MVP**：批量转换可用
3. + US2 → 复制与固定可用（跨时区协作与排障效率）
4. + US3 → 识别准确率提升（误判率降至 5% 以下，SC-006）
5. + US4 → 常用时区一键命中
6. Polish → 预算、权限画像、发布件齐备

### Parallel Team Strategy

With multiple developers:

1. 团队共同完成 Setup + Foundational
2. Foundational 完成后：
   - 开发 A：US1（`src/lib/jmespath-batch.ts` + `src/batch/**` + popup/options 入口）
   - 开发 B：US2（`src/content/**` 全部改动）+ US3（`src/lib/timestamp.ts`）
   - 开发 C：US4（`src/shared/**` + `src/options/components/SearchHistory.tsx`）
3. 各故事独立集成与验证

> **注意**：US2 与 US3 虽可由不同人并行，但两者都改动 `src/lib/timestamp.ts` 吗？**不是**——US2 只改 `src/content/**`，US3 只改 `src/lib/timestamp.ts`，文件不重叠，可安全并行。

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Each user story should be independently completable and testable
- Verify tests fail before implementing
- **每个任务完成后 MUST 按章程原则十二处理**：有文件改动 → 弹窗提醒用户审阅 → 审阅通过后另起一次弹窗询问是否提交 Git（未获明确批准前 MUST NOT 执行 `git add` / `git commit`）
- **每个任务完成后 MUST 按章程原则六汇报**：做了什么、验证了什么、任何影响下一任务的观察结果，并等待用户确认后再开始下一个任务
- **T023 与 T031 触及既有模块的公开 API / 存储结构**，实现前 MUST 按原则九以交互式选项向用户确认修改方式
- Stop at any checkpoint to validate story independently
- Avoid: vague tasks, same file conflicts, cross-story dependencies that break independence
- **本轮 MUST NOT 引入 `clipboardWrite` 权限**（FR-027）；复制走 `navigator.clipboard` + `execCommand` 双路径（research.md D8/D9）
- **本轮 MUST NOT 持久化用户粘贴的 JSON 文本**（FR-028）；批量会话仅存于组件内存
