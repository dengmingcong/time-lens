---
description: "Task list for 整合设置到扩展弹窗"
---

# Tasks: 整合设置到扩展弹窗

**Input**: Design documents from `/specs/003-consolidate-into-popup/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: 本功能的契约（`contracts/popup-layout.md` §7）**明确要求**新增 `tests/unit/duration-stepper.test.ts` 并重命名两个既有测试文件 → 测试任务**包含在内**。其余核心业务逻辑（时间戳识别、时区换算、格式渲染）由 v0.1.0 / v0.2.0 的既有单测覆盖，本轮**零回归要求**（`tests/unit/storage.test.ts` MUST 未被修改且全部通过）。

**Organization**: 任务按用户故事分组，每个故事可独立实现、独立测试、独立交付。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（不同文件、无未完成任务的依赖）
- **[Story]**: 所属用户故事（US1 / US2 / US3）
- 描述中包含**精确文件路径**

## Path Conventions

- **单一项目**：`src/`、`tests/`、`public/` 位于仓库根目录
- 本轮**删除** `src/options/`（整个目录）
- 弹窗相关代码位于 `src/popup/**`

---

## Phase 1: Setup (共享基础设施)

**Purpose**: 项目初始化与基础结构

- [x] T001 在 `public/manifest.json` 与 `package.json` 中把 `version` 从 `0.2.0` 改为 `0.3.0`（MINOR 递增：新增用户可见能力 + 移除一个用户可见入口）；`package.json` 的依赖列表 MUST NOT 变更
- [x] T002 [P] 创建 `src/popup/popup.css`：以 `src/options/options.css` 为基线迁移到弹窗并按 `contracts/popup-layout.md` §2 收紧尺寸 —— `body` 设 `width: 380px; max-height: 580px; overflow-y: auto; margin: 0; box-sizing: border-box`；MUST NOT 设固定 `height`（macOS Chromium issue 40738633）、MUST NOT 用 `vh`/`vw`/百分比高度；字号层级按 §2.1（区块标题 13px/600、主标识 12.5px 等宽/600、正文 12.5px、辅助说明 11.5px、极弱标记 10.5px）；间距按 §2.2（区块外边距 10px、区块内边距 10px 12px、列表行上下 6px、按钮 4px 9px、输入框 5px 8px、**区块间距 MUST 小于区块内元素间距**）；MUST 保留 `@media (prefers-color-scheme: dark)` 变量覆盖块与全部 `--tl-*` 变量（§5.3），紧凑化只改尺寸不改色板；**本任务 MUST 一次性定义齐全部组件所需的 class**（含 `tl-popup-header` / `tl-popup-body` / `tl-popup-footer` 三区布局、既有 `tl-*` 组件 class 的紧凑版、`SiteToggle` 与 `QuickPreview` 所需的 `tl-site-toggle-*` / `tl-preview-*` class、步进器的 `tl-stepper` / `tl-stepper-btn` / `tl-stepper-value`）—— 后续任务 MUST NOT 再向本文件追加 class，避免同文件并发写入
- [x] T003 [P] 创建 `src/popup/timezone-actions.ts`：从 `src/options/timezone-actions.ts` 迁移 `addTimezone` / `removeTimezone`，**MUST 保持无 React 依赖**（项目未引入 `@testing-library/react`，该链路的可单测性依赖这一点）；**业务规则 MUST 逐字保持** —— 上限 3 项（`MAX_TIMEZONES`）、同 ID 幂等（不新增、不改顺序）、删除后 `order` 重新压紧为 `0..n-1`、非法 ID 拒绝并给出中文提示

---

## Phase 2: Foundational (阻塞性前置)

**Purpose**: 所有用户故事都依赖的核心基础设施

**⚠️ CRITICAL**: 本阶段未完成前，任何用户故事都不能开始

- [x] T004 [P] 迁移 `src/options/components/TimezoneList.tsx` → `src/popup/components/TimezoneList.tsx`，import 路径改为 `../../shared/types` 与 `../../lib/timezone`；MUST 保持「IANA ID 为主标签、displayName 为辅助说明」与「删除回调」的行为不变
- [x] T005 [P] 迁移 `src/options/components/TimezonePicker.tsx` → `src/popup/components/TimezonePicker.tsx`，import 路径改为 `../../lib/timezone`；MUST 保持「输入即检索、空格分隔多词 AND 语义、结果上限 50 条、IANA ID 为主标签、已配置项标记『已添加』且不可点击」的行为不变
- [x] T006 [P] 迁移 `src/options/components/SearchHistory.tsx` → `src/popup/components/SearchHistory.tsx`，import 路径改为 `../../lib/timezone` 与 `../../shared/types`；MUST 保持「按 useCount 降序 → searchedAt 降序展示、辅助信息追加『用过 N 次』、点击条目快速加入配置列表且**不递增 useCount**、无条目时提供清空入口」的行为不变
- [x] T007 [P] 迁移 `src/options/components/FormatPicker.tsx` → `src/popup/components/FormatPicker.tsx`，import 路径改为 `../../lib/format-catalog` 与 `../../shared/types`；MUST 保持「渲染 4 个固定预设、每项显示中文标签 + 格式串 + 完整显示示例、**MUST NOT 提供自定义格式串输入**」的行为不变
- [x] T008 [P] 迁移 `src/options/components/SitePermissions.tsx` → `src/popup/components/SitePermissions.tsx`，import 路径改为 `../../shared/types`；MUST 保持「列出已启用站点及其启用时间、提供撤销入口、无站点时显示空状态」的行为不变
- [x] T009 更新 `src/popup/index.html`：删除内联 `<style>` 块（`contracts/popup-layout.md` §5.1 约束 31），改为通过 `<link>` 引用外部样式表；保留 `lang="zh-CN"`、`charset`、`viewport` 与 `<div id="root">`；保留 `@media (prefers-color-scheme: dark)` 的深色能力（现已迁至 `popup.css`）
- [x] T010 更新 `src/popup/main.tsx`：新增 `import './popup.css';`；更新文件头注释，把「不放置任何需要持续输入的内容」的旧约束改写为「**任何 MUST 持久化的状态 MUST 立即写入 `chrome.storage`** —— 弹窗失焦即销毁 JS 上下文，MUST NOT 依赖 `blur` / `beforeunload` / 定时器提交数据」（`data-model.md` §3.3 I-1）
- [x] T011 [P] 把 `src/popup/components/SiteToggle.tsx` 的内联 `style={{}}` 对象改为使用 `src/popup/popup.css` 中**已定义好的** class（T002 已一次性定义齐，本任务 MUST NOT 修改 `popup.css`）；**MUST 保持** `chrome.permissions.request()` 是点击处理器里的**第一个**语句、中间不得插入任何 `await`（Chromium issue 40278832 + 项目既有约束）
- [x] T012 [P] 把 `src/popup/components/QuickPreview.tsx` 的内联 `style={{}}` 对象改为使用 `src/popup/popup.css` 中**已定义好的** class（T002 已一次性定义齐，本任务 MUST NOT 修改 `popup.css`）；**删除**末尾的「打开设置」链接按钮及其 `chrome.runtime.openOptionsPage()` 调用（FR-011：不得存在任何指向已删除页面的链接）；MUST 保持「未配置时区时回退显示浏览器本地时区一行、且回退只发生在渲染层不写入存储」的行为不变
- [x] T013 [P] 更新 `src/shared/types.ts` 的文件头注释：把「它会被 content script / popup / options / service worker 四个上下文同时打包」改为三个上下文（content script / popup / service worker）；**类型定义本身 MUST NOT 变更**
- [x] T014 重写 `src/popup/App.tsx` 为三区 flex 布局骨架（`contracts/popup-layout.md` §1.3）：头区 `tl-popup-header`（`flex-shrink: 0`，含标题、当前站点地址、启用/停用开关）、中区 `tl-popup-body`（`flex: 1 1 auto; overflow-y: auto`，**本任务先放占位内容**）、尾区 `tl-popup-footer`（`flex-shrink: 0`，含「批量转换」按钮）；**MUST 保留** `load()` 中读取当前标签页与 `TL_GET_SITE_STATE` 查询站点状态的逻辑、`http/https` 之外的页面显示「当前页面不支持启用」且不渲染开关的逻辑
- [x] T015 重命名 `tests/unit/options-search-history.test.ts` → `tests/unit/popup-search-history.test.ts`，并把 import 从 `../../src/options/components/SearchHistory` 改为 `../../src/popup/components/SearchHistory`；**既有用例 MUST 全部保持通过**（排序、点击回调、清空入口）
- [x] T016 重命名 `tests/unit/options-timezone-actions.test.ts` → `tests/unit/timezone-actions.test.ts`，并把 import 从 `../../src/options/timezone-actions` 改为 `../../src/popup/timezone-actions`；**既有用例 MUST 全部保持通过**（上限 3、幂等、order 压紧、非法 ID 拒绝）

**Checkpoint**: 弹窗外壳就位，6 个设置组件与写入链路已迁移到 `src/popup/` 且可单测 —— 用户故事实现可以开始

---

## Phase 3: User Story 1 - 在弹窗内完成全部设置 (Priority: P1) 🎯 MVP

**Goal**: 用户点击扩展图标，在弹出的窗口内完成时区配置、时区搜索与历史、日期时间格式、自动消失时长、站点权限管理，全程不打开任何新标签页或新窗口。

**Independent Test**: 点击扩展图标 → 在弹窗内添加一个时区、切换一次显示格式、步进一次时长、撤销一个已启用站点 → 全程没有打开任何新标签页或新窗口，且四项配置均即时生效（重新打开弹窗后仍保持）。

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [x] T017 [P] [US1] 创建 `tests/unit/duration-stepper.test.ts`，覆盖 `contracts/popup-layout.md` §7 的 8 条用例：渲染出「−」/数值/「+」且两按钮均为 `type="button"`；两按钮均带 `aria-label`；当前值 3000ms 时 `−` 为 `disabled`；当前值 10000ms 时 `+` 为 `disabled`；当前值 5000ms 时两按钮均可用；点击 `+` 的写入值为 5500；点击 `−` 的写入值为 4500；数值呈现为「5 秒」/「5.5 秒」（整数秒不带小数）

### Implementation for User Story 1

- [x] T018 [US1] 创建 `src/popup/components/DurationStepper.tsx`：DOM 结构 MUST 为 `.tl-stepper` > `button.tl-stepper-btn[aria-label="减少 0.5 秒"]` + `span.tl-stepper-value` + `button.tl-stepper-btn[aria-label="增加 0.5 秒"]`（`contracts/popup-layout.md` §3.1）；步进 MUST 为 500ms、范围 MUST 为 `[3000, 10000]`、到达边界 MUST **禁用**对应按钮（**MUST NOT 隐藏**，避免布局跳动）；每次点击 MUST **立即**写入 `settings.autoDismissMs` 并回读存储以回显真实生效值（I-1 + I-3）；MUST NOT 保留任何数字输入框
- [x] T019 [P] [US1] 从 `src/popup/components/TimezonePicker.tsx` 删除挂载期目录预热的 `useEffect`（`void Promise.resolve().then(() => getTimezoneCatalog())`）—— 实测该预热耗时 65ms，占弹窗 100ms 预算的三分之二；目录 MUST 保持按需构建（`src/lib/timezone.ts` 内部的懒构建逻辑不变，首次检索 ≈66ms 仍在 100ms 内）；**本任务依赖 T005 完成**（文件须已迁入 `src/popup/`）
- [x] T020 [US1] 在 `src/popup/App.tsx` 的中区实现全部设置能力：并行读取 5 个存储键（`getTimezones` / `getDateTimeFormat` / `getAutoDismissMs` / `getSearchHistory` / `getEnabledSites`），并实现既有设置页的全部处理函数 —— `applyAdd`（添加时区）、`handleRemove`（删除时区）、`handlePick`（**搜索并选中时区：先 `addSearchHistory` 再添加 —— 这是 `useCount` 递增的唯一入口**）、`handleHistoryPick`（点击历史条目：只添加，**MUST NOT** 递增 `useCount`、**MUST NOT** 改写 `searchedAt`）、`handleClearHistory`（清空历史）、`handleFormatChange`（切换格式预设）、`handleAutoDismissChange`（步进器变更）、`handleRevoke`（撤销站点权限 → `TL_DISABLE_SITE` 消息 → 重新 `load()`）；每次写入后 MUST 回读存储并以回读值渲染（I-3）；写入失败 MUST 以**中文内联提示**呈现，MUST NOT 使用会阻塞用户的原生对话框（FR-016）
- [x] T021 [US1] 在 `src/popup/App.tsx` 的中区按 §1.3 的顺序渲染 7 个区块：当前时间预览 → 时区配置（列表 + 搜索，**已配置 3 个时 MUST NOT 渲染添加入口**）→ 搜索历史 → 日期时间格式 → 自动消失时长（步进器）→ 站点权限；区块顺序 MUST 自上而下纵向排列，MUST NOT 使用标签切换或折叠隐藏任何区块（FR-008）
- [x] T022 [P] [US1] 删除 `src/options/` 整个目录（`index.html` / `main.tsx` / `App.tsx` / `options.css` / `timezone-actions.ts` / `components/` 下的 6 个组件）—— 其内容已分别迁移到 `src/popup/`；删除前 MUST 确认 `src/popup/` 侧的迁移完整（尤其 `AutoDismissPicker.tsx` 已被 `DurationStepper.tsx` 取代而非迁移）；**本任务依赖 T020/T021 完成**
- [x] T023 [P] [US1] 在 `public/manifest.json` 中删除整个 `options_ui` 块（FR-011）；MUST 保持 `action.default_popup` 指向 `src/popup/index.html`；**`permissions` MUST 仍为 `["storage","activeTab","scripting"]`、`optional_host_permissions` MUST 仍为 `["*://*/*"]`**（FR-013），MUST NOT 声明 `sidePanel` / `tabs` / `clipboardWrite`；**本任务依赖 T020/T021 完成**（弹窗内设置能力须已就位，否则会短暂失联）
- [x] T024 [P] [US1] 在 `vite.config.ts` 的 `pages` 模式 `rollupOptions.input` 中删除 `options: 'src/options/index.html'` 一行，保留 `popup` 与 `batch` 两个入口；**本任务依赖 T020/T021 完成**
- [x] T025 [US1] 全仓库检索并清除所有指向已删除设置页的残留引用：确认 `src/` 与 `public/` 中不存在 `options_ui`、`src/options/`、`openOptionsPage` 的调用；确认 `src/shared/types.ts` 与 `src/popup/main.tsx` 的注释已同步更新（SC-008：用户报告「点开某入口发现空白 / 404」的比例为 0）

**Checkpoint**: User Story 1 功能完整 —— 弹窗内可完成全部设置，独立可测

---

## Phase 4: User Story 2 - 从弹窗直达批量转换 (Priority: P2)

**Goal**: 用户点击扩展图标，在弹窗内点「批量转换」按钮即在新标签页打开批量转换页；批量转换页本身的能力、错误提示与结果展示与 v0.2.0 完全一致。

**Independent Test**: 点击扩展图标 → 点击「批量转换」按钮 → 在新标签页的批量转换页粘贴 `{"events":[{"time":1704700800}]}` → 输入表达式 `events[*].time` → 执行 → 看到该时间戳在已配置时区下的本地时间 → 切换到浏览器其他标签页再切回 → 粘贴内容与表达式仍然保留。

### Tests for User Story 2 ⚠️

- [x] T026 [P] [US2] 创建 `tests/unit/batch-page.test.ts`：断言 `openBatchPage()` 调用 `chrome.tabs.create` 且 URL 为 `chrome.runtime.getURL('src/batch/index.html')`；断言 `BATCH_PAGE_PATH` 常量值为 `src/batch/index.html`—— 覆盖 US2 场景 1 与 FR-010

### Implementation for User Story 2

- [x] T027 [US2] 确认 `src/popup/App.tsx` 尾区的「批量转换」按钮调用 `openBatchPage()`（来自 `src/shared/batch-page.ts`，该文件**本轮零改动**）；按钮 MUST 位于尾区以保证滚动时始终可见（`contracts/popup-layout.md` §1.3 约束 11）
- [x] T028 [US2] 确认 `src/batch/**` 与 `src/shared/batch-page.ts` 本轮**零改动** —— 批量转换的解析规则、错误提示、结果展示、以及「切换标签页不丢失粘贴内容」的行为 MUST 与 v0.2.0 完全一致（FR-010 / SC-006）；若发现任何差异 MUST 回退该处的改动

**Checkpoint**: User Story 1 与 US2 均可独立工作

---

## Phase 5: User Story 3 - 一键查看当前状态并就地启停 (Priority: P2)

**Goal**: 用户点击扩展图标，弹窗首先呈现当前页面地址、TimeLens 在该站点的启用状态、以及各已配置时区的当前时间预览；用户可直接在弹窗内启用或停用当前站点。

**Independent Test**: 在一个未启用的 http/https 页面上点击扩展图标 → 看到站点地址与「在本页启用」按钮 → 点击启用 → 徽标变为 ON；再点击扩展图标 → 看到「停用」按钮 → 点击停用 → 徽标消失。全程不打开任何其他页面。

### Tests for User Story 3 ⚠️

- [x] T029 [P] [US3] 创建 `tests/unit/popup-site-toggle.test.ts`：断言已启用时渲染「停用」按钮、未启用时渲染「在本页启用」按钮；断言点击「在本页启用」时**第一个**调用是 `chrome.permissions.request`（其前**不得有任何 await**）且用户拒绝时中止后续流程、不发送 `TL_ENABLE_SITE`；断言点击「停用」发送 `TL_MESSAGES.DISABLE_SITE` —— 覆盖 US3 场景 2/3 与 Chromium issue 40278832 的手势约束

### Implementation for User Story 3

- [x] T030 [US3] 确认 `src/popup/App.tsx` 头区呈现「当前页面地址」与 `SiteToggle`，且 `QuickPreview` 的时间预览紧随其后；这三项 MUST 在用户打开弹窗后**无需额外点击**即可看到（FR-009）—— 头区 `flex-shrink: 0`，不随中区内容滚动
- [x] T031 [US3] 确认 `src/popup/App.tsx` 的 `load()` 保留既有行为：读取当前标签页；`http/https` 之外的页面显示「当前页面不支持启用（仅支持 http/https 页面）」并**不渲染启用开关**；service worker 不可达时回退为「未启用」并提示「无法连接后台服务，请重试」—— 覆盖 US3 场景 1/5

**Checkpoint**: 三个用户故事均可独立工作

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: 影响多个用户故事的收尾事项

- [x] T032 [P] 在 `CHANGELOG.md` 新增 `## [0.3.0]` 段落，记录用户可见变更：弹窗内可完成全部设置（时区 / 搜索 / 历史 / 格式 / 时长 / 权限）；移除独立设置页（扩展右键菜单不再有「选项」入口）；弹窗宽度 280px → 380px 且控件尺寸收紧；自动消失时长改为步进器；**权限画像完全一致** —— MUST 明确说明「设置能力没有减少，只是搬到了弹窗里」，避免用户误以为功能丢失（`contracts/manifest-v3.md` §1.2）
- [x] T033 运行 `pnpm typecheck` → `tsc --noEmit` 报 0 errors
- [x] T034 运行 `pnpm lint` → `eslint .` 0 warnings
- [x] T035 运行 `pnpm test` → `vitest run` 全部通过；确认 `tests/unit/storage.test.ts` **未被修改**且全部通过（存储语义零变更，FR-017）
- [x] T036 运行 `pnpm format:check` → Prettier 检查通过
- [x] T037 运行 `pnpm build` → 产出 `dist/manifest.json`、`content.js`、`content.css`、`src/{popup,batch}`；**MUST NOT** 产出 `dist/src/options/index.html`
- [x] T038 校验产物约束（`contracts/manifest-v3.md` §7）：`du -sk dist/` ≤ 1024 KB；`grep -c 'jmespath-community' dist/content.js` 为 0；`grep -c 'jmespath-community' dist/src/background/service-worker.js` 为 0；`grep -rc 'jmespath-community' dist/src/popup/` 为 0；`dist/content.js` 体积与 v0.2.0 持平（±5%）
- [x] T039 按 `quickstart.md` §1~§3 在真实 Chrome 中验证：独立设置页彻底移除（右键菜单无「选项」、弹窗内无「打开设置」链接）；全部 8 项设置能力均在弹窗内可达且生效；弹窗宽度 ≈380px（**不是 800px**）、高度 ≤600px 且内部可滚动；头部与尾部固定可见；紧凑化后的层级与可读性达标
- [x] T040 按 `quickstart.md` §4 验证性能：弹窗呈现 ≤100ms；**首次**时区检索 ≤100ms（实测 ≈66ms，含 65ms 目录构建）；浏览器缩放 125%/150% 时内容不被裁切
- [x] T041 按 `quickstart.md` §5~§7 验证不回归：批量转换全流程（含切换标签页不丢失粘贴内容）；站点启停与原生权限气泡（**必须在真实 Chrome 中验证，无头环境点不了原生气泡**）；深浅色双模式的对比度与层级

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 无依赖 —— 可立即开始
- **Foundational (Phase 2)**: 依赖 Setup —— **阻塞所有用户故事**
- **User Stories (Phase 3-5)**: 均依赖 Foundational 完成
  - 三个故事彼此独立，可并行推进
  - 推荐按 P1 → P2 顺序交付
- **Polish (Phase 6)**: 依赖所需的用户故事完成

### User Story Dependencies

- **User Story 1 (P1)**: Foundational 完成后即可开始 —— 不依赖其他故事
- **User Story 2 (P2)**: Foundational 完成后即可开始 —— 依赖 T027 确认尾区按钮，但**批量转换页本身零改动**，可独立测试
- **User Story 3 (P2)**: Foundational 完成后即可开始 —— 头区布局在 T014 已就位，可独立测试

### Within Each User Story

- 测试 MUST 先写并**确认失败**，再写实现
- 组件先于编排，编排先于删除
- **T022（删除 `src/options/`）MUST 在 T020/T021 之后** —— 否则设置能力会短暂失联
- **T023（删除 `options_ui`）MUST 在 T020/T021 之后** —— 同上
- 故事完成后方可进入下一优先级

### Parallel Opportunities

- Phase 1：T002、T003 可并行
- Phase 2：T004~T008（6 个组件迁移）可并行；T011、T012、T013 可并行
- Phase 3：T017、T019 可并行；T018 完成后 T020 才能引用步进器
- Phase 4/5：T026、T029 可并行
- Phase 6：T032 可与 T033~T041 并行
- 三个用户故事可由不同成员并行推进

### Critical Path

```text
T002 ──→ T009/T010 ──→ T014 ──→ T020 ──→ T022 ──→ T033~T041
  │
  └──→ T004~T008 ──→ T021
```

---

## Parallel Example: User Story 1

```bash
# 启动 US1 的测试与独立实现任务 together
Task: "创建 tests/unit/duration-stepper.test.ts"          # T017
Task: "从 TimezonePicker.tsx 删除目录预热 useEffect"        # T019

# 启动 US1 的组件迁移 together（Phase 2 已就绪）
Task: "创建 src/popup/components/DurationStepper.tsx"      # T018
```

---

## Parallel Example: User Story 2 与 3

```bash
# 两个故事可由不同成员同时推进
Task: "创建 tests/unit/batch-page.test.ts"                 # T026 [US2]
Task: "创建 tests/unit/popup-site-toggle.test.ts"          # T029 [US3]
```

---

## Implementation Strategy

### MVP First (仅 User Story 1)

1. 完成 Phase 1: Setup
2. 完成 Phase 2: Foundational（**关键 —— 阻塞所有故事**）
3. 完成 Phase 3: User Story 1
4. **停下并验证**：独立测试 US1 —— 弹窗内完成全部设置，不打开任何新页面
5. 可部署 / 演示

> **注意**：US1 完成后扩展即可上线（设置能力全部可用）。US2/US3 是**不回归约束** —— 它们在 v0.2.0 已存在，本轮只验证其在新布局下不退化。

### Incremental Delivery

1. Setup + Foundational → 外壳就位
2. 加入 US1 → 独立测试 → 部署/演示（**MVP**）
3. 加入 US2 → 独立测试 → 部署/演示
4. 加入 US3 → 独立测试 → 部署/演示
5. 每个故事独立增值且不破坏既有故事

### Parallel Team Strategy

1. 团队共同完成 Setup + Foundational
2. Foundational 完成后：
   - 成员 A: User Story 1
   - 成员 B: User Story 2
   - 成员 C: User Story 3
3. 三个故事独立完成与集成

---

## Notes

- [P] = 不同文件、无未完成任务依赖
- [Story] 标签映射到具体用户故事，用于可追溯性
- 每个用户故事都应可独立完成与测试
- **提交粒度**：按任务或逻辑分组提交（章程原则十二：提交前 MUST 先经用户审阅）
- 每个检查点停下，验证故事独立可用
- 避免：模糊任务、同文件冲突、破坏独立性的跨故事依赖
- **本轮零回归红线**：`src/content/**`、`src/background/**`、`src/lib/**`、`src/shared/storage.ts`、`src/shared/constants.ts`、`src/batch/**`、`tests/unit/storage.test.ts` —— 全部 MUST 保持不变

---

## 实施与验证记录（2026-12-09）

### 提交映射

| 任务 | 提交 | 任务 | 提交 |
|------|------|------|------|
| T001 | `b29dfba` | T022 | `fb5fc3f` |
| T002 | `7b1fc57` | T023 | `9bab969` |
| T003 | `f179520` | T024 | `41ade81` |
| T004 | `5e4eb8e` | T025 | `e63b92a` |
| T005 | `a325e52` | T026 | `f75410a` |
| T006 | `c975ada` | T027 | 验证，无文件改动 |
| T007 | `4d4ec73` | T028 | 验证，无文件改动 |
| T008 | `1431d70` | T029 | `795beb9` |
| T009 | `59f9ac8` | T030 | 验证，无文件改动 |
| T010 | `7871374` | T031 | 验证，无文件改动 |
| T011 | `68cba23` | T032 | `cbd4176` |
| T012 | `e922549` | T033~T036 | 门禁通过（`9e7180d` 含格式化修正） |
| T013 | `665fecd` | T037~T038 | 产物校验通过 |
| T014 | `8be8c25` | T039~T041 | Chrome 158 实测（见下） |
| T015 | `d64b32a` | — | `fed2ecc` **缺陷修复**（见下） |
| T016 | `e76ed02` | — | `305cc7e` 紧凑化收尾 |
| T017 | `620f3c4` | — | 任务进度同步（本提交） |
| T018 | `aaffc1b` | — | — |
| T019 | `524f77e` | — | — |
| T020 | `9d9ff05` | — | — |
| T021 | `1861e74` | — | — |

### 实测发现的缺陷与修复

**`fed2ecc` —— 文档滚动高度超过 600px（会触发 Chromium issue 541684116）**

CSS 规范规定：根元素 `html` 的 `overflow` 为 `visible` 时，浏览器会把 `body` 的
`overflow` **提升到视口**，`body` 自身不再是滚动容器 —— 弹窗内容的溢出高度因此
计入**文档滚动高度**。

| 方案 | 文档滚动高度 | 判定 |
|------|------------|------|
| 仅 `body{max-height+overflow-y:auto}`（修复前） | **1042px / 1197px** | ❌ > 600px → 弹窗宽被撑到 800px |
| `html{overflow:hidden}` + `body{...}`（修复后） | **580px** | ✅ |

修复后实测 `document.documentElement.scrollHeight = 580` ≤ 600px。

### Chrome 158 实测结果（T039 / T040 / T041）

用 CDP 驱动真实 Chrome 158（`Extensions.loadUnpacked` 加载 `dist/`）：

| 指标 | 实测 | 契约要求 | 判定 |
|------|------|---------|------|
| `body` 计算宽度 | 380px | ≈380px（不是 800px） | ✅ |
| `body` 计算 `max-height` | 580px | ≤580px | ✅ |
| `body` 计算 `overflow-y` | auto | 内部滚动 | ✅ |
| **文档滚动高度** | **580px** | ≤600px | ✅ |
| 头区 / 尾区 `position` | sticky / sticky | 固定可见 | ✅ |
| 头尾 `flex-shrink` | 0 / 0 | 不被压扁 | ✅ |
| 中区 `flex` / `overflow-y` | `1 1 auto` / auto | 吸收剩余空间并滚动 | ✅ |
| 中区区块数与顺序 | 7 个，顺序与 §1.3 一致 | 7 个 | ✅ |
| 滚动到底部后头尾位置 | 头 top=0、尾 bottom=580 | 固定可见 | ✅ |
| 区块标题字号 / 字重 | 13px / 600 | ≤13px | ✅ |
| 主标识（IANA ID） | 12.5px 等宽 600 | ≥12px 且重于辅助说明 | ✅ |
| 辅助说明 / 极弱标记 | 11.5px / 10.5px | — | ✅ |
| 区块外边距 / 内边距 | 10px / 10px 12px | §2.2 | ✅ |
| 按钮 / 输入框内边距 | 4px 9px / 5px 8px | §2.2 | ✅ |
| 步进器按钮尺寸 | 24 × 24px | ≈24×24 | ✅ |
| 步进器数值 | 「5 秒」 | 整数秒不带小数 | ✅ |
| 数字输入框 | 不存在 | MUST NOT 保留 | ✅ |
| 「打开设置」链接 | 不存在 | MUST NOT 存在 | ✅ |
| 呈现耗时（6 区块齐渲染） | 中位数 **18.5ms** | ≤100ms | ✅ |
| 首次时区检索（含 419 条目录构建） | **25.6ms** | ≤100ms | ✅ |
| 缩放 125% / 150% | 无横向溢出、无裁切 | 不被裁切 | ✅ |
| 深色模式 | 变量覆盖块生效（#111827 / #1f2937 / #374151） | 双模式可读 | ✅ |
| 扩展 service worker | 正常启动 | — | ✅ |
| console 错误 | 0 | — | ✅ |
| `dist/content.js` 体积 | 14821 字节，与 v0.2.0 **逐字节相同** | ±5% | ✅ |
| `dist/` 总体积 | 360 KB（v0.2.0 为 376 KB） | ≤1024 KB | ✅ |
| JMESPath 分布 | 仅在 batch 产物（popup/content/sw 均为 0） | 仅 batch | ✅ |
| `dist/src/options/index.html` | 不存在 | MUST NOT 产出 | ✅ |
| 批量转换全流程 | 2 个时间戳正确换算 | 与 v0.2.0 一致 | ✅ |
| 切换标签页后粘贴内容与表达式 | 完整保留 | MUST 保留 | ✅ |

### 仍需人工确认的唯一一项 —— ✅ 已完成

- **原生权限气泡**（T041）：`chrome.permissions.request()` 弹出的 Chrome 原生授权
  气泡需要真实点击，无头环境无法代劳。已用变异测试证明「点击的同步调用栈内即发起
  权限请求、其前无任何 await」（在 request 前插入 await 后用例确实失败）。
- **2026-12-09 人工验证结果：全部通过。**
  - 原生授权气泡正常出现 → 点「允许」后气泡关闭、按钮变「停用」、
    提示变「已在此站点启用，徽标显示 ON」、扩展图标出现**绿色 ON 徽标**
  - 再点「停用」→ 徽标消失，按钮回到「在本页启用」
  - 弹窗宽度约 380px（**不是 800px**）
  - 扩展右键菜单**无「选项」**（独立设置页已移除）
  - 日期时间格式 radio 即时高亮；步进器 `+` → 5.5 秒，到 10 秒后 `+` 变灰
  - 搜索 `Tokyo` → 出结果 → 点选后时区列表新增一项
  - 「站点权限」区块列出刚启用的 `https://example.com`，可「撤销」
  - 关闭弹窗再打开，上述配置**全部保留**（已写入 `chrome.storage`）


