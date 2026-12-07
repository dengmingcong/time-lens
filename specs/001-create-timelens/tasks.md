---

description: "Task list for TimeLens Chrome 扩展（P1+P2 首个可上线版本）"

---

# Tasks: TimeLens Chrome 扩展（P1+P2 首个可上线版本）

**Input**: Design documents from `/specs/001-create-timelens/`

**Prerequisites**: plan.md ✅, spec.md ✅, research.md ✅, data-model.md ✅, contracts/ ✅, quickstart.md ✅

**范围**：US1（P1）、US4（P1）、US2（P2）、US3（P2）、US5（P2）。**US6（P3，JSON 批量转换）经用户确认推迟至 v2**，不在本清单内（见 plan.md「显式非目标」）。

**测试任务说明**：章程《开发工作流》第 6 步要求「单元测试覆盖核心业务逻辑（时间戳识别、时区换算、格式渲染）且全部通过」，因此本清单**包含**单元测试任务，且按契约要求**先写测试、确认失败、再实现**。E2E 自动化框架属 v2 推迟项（plan.md 非目标），端到端验证走 quickstart.md 的人工验证流程。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- **Single project**: `src/`, `tests/` at repository root
- 产物路径以仓库根为基准：`src/...`、`tests/...`、`public/...`、`scripts/...`

---

## 阶段顺序说明（与 spec 优先级的关系）

spec 中 US1 与 US4 同为 P1。本清单把 **US4 排在 US1 之前**，理由：

1. US4 提供「按站点启用 + 动态注入内容脚本」这一能力，US1 的手工验收（quickstart §5.2）必须先有站点被启用才可执行。
2. US4 自身的验收（徽标、弹窗状态、权限授予、状态持久化）**不依赖 US1**，可独立验证——content script 在 US1 之前是占位实现，不产生可见效果。
3. 两条 P1 之间调整先后**不违反**优先级约束；P2 故事（US2 → US3 → US5）严格按 spec 顺序。

同理，US2 的「弹窗显示 N 行」验收依赖 US1 的渲染层，故 US2 的**设置页**部分可独立验证，弹窗联动部分在 US1 之后核对。

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 项目初始化——构建链路、类型、测试、清单、入口骨架一次到位，使 `pnpm build` 从第一天起可用。

- [X] T001 创建 `package.json`（包管理器 pnpm；固定版本依赖：vite 8.4.1、@vitejs/plugin-react 6.3.1、react 19.3.1、react-dom 19.3.1、@types/chrome 0.3.10、typescript 6.0.3、vitest 5.1.2、jsdom 31.0.1、eslint 10.16.0、typescript-eslint 8.74.0、prettier 3.10.2、archiver 8.0.0；`"type": "module"`；scripts：`dev` / `build` / `typecheck`（tsc --noEmit）/ `lint`（eslint .）/ `test`（vitest run --passWithNoTests，Phase 2 加测试前无测试文件）/ `package`（node scripts/package.mjs））
- [X] T002 [P] 创建 `tsconfig.json`（`strict: true`、`target: ES2022`、`module: ESNext`、`moduleResolution: "bundler"`、`noEmit: true`、`types: ["chrome", "node"]`（`node` 供 `vitest.config.ts` 的 `process.env.TZ` 使用）、`lib: ["ES2022", "DOM"]`）
- [X] T003 [P] 创建 `vite.config.ts`（按 `mode` 分三次独立 `build()`：① `--mode sw` → ESM → `dist/src/background/service-worker.js`；② `--mode content` → `format: 'iife'` → `dist/content.js` + 独立 `dist/content.css`；③ `--mode pages` → HTML 多入口 → `dist/src/popup/index.html`、`dist/src/options/index.html`；`sourcemap: false`；清单直接引用的路径 MUST 不含 hash）
- [X] T004 [P] 创建 `vitest.config.ts`（**顶层**写 `process.env.TZ = process.env.VITEST_TZ ?? 'UTC'`、`environment: 'jsdom'`、`include: ['tests/unit/**/*.test.ts']`）
- [X] T005 [P] 创建 `eslint.config.mjs`（flat config + typescript-eslint 8.74.0）与 `.prettierrc.json`
- [X] T006 [P] 创建 `public/manifest.json`（`manifest_version: 3`、`name: "TimeLens"`、`version: "0.1.0"`、icons 16/32/48/128、`action.default_popup: "src/popup/index.html"`、`options_ui.page: "src/options/index.html"`、`background: { service_worker: "src/background/service-worker.js", type: "module" }`、`permissions: ["storage","activeTab","scripting"]`、`optional_host_permissions: ["*://*/*"]`；MUST NOT 声明 `default_locale` 与 `content_security_policy`）
- [X] T007 [P] 创建 `public/icons/icon-16.png`、`public/icons/icon-32.png`、`public/icons/icon-48.png`、`public/icons/icon-128.png`
- [X] T008 [P] 创建 `src/types/css.d.ts`（`declare module '*.css';` —— TS6 `noUncheckedSideEffectImports` 需要）
- [X] T009 [P] 创建 `scripts/package.mjs`（archiver 8.0.0 的**类式** API：`new ZipArchive({ zlib: { level: 9 } })`（8.x 无 default 导出，不是 7.x 的 `archiver('zip', ...)` 工厂）；`archive.directory(distDir, false)` 使 `manifest.json` 位于 ZIP 根目录；输出 `timelens-<version>.zip` 并打印体积）
- [X] T010 [P] 创建 `.gitignore`（忽略 `node_modules/`、`dist/`、`coverage/`、`*.zip`、`*.log`、`.env*`、`.DS_Store`）
- [X] T011 [P] 创建目录骨架与占位入口：`src/background/service-worker.ts`（占位，US4 整体替换）、`src/content/index.ts`（占位，US1 整体替换）、`src/content/content.css`（占位，US1 整体替换）、`src/popup/index.html` + `src/popup/main.tsx`（占位，US4 整体替换）、`src/options/index.html` + `src/options/main.tsx`（占位，US2 整体替换）、`src/shared/`、`src/lib/`、`src/types/`、`tests/unit/`、`tests/fixtures/`；占位文件使 `pnpm build` 与 Chrome 加载链路从第一天起可用
- [X] T012 验证工具链：`pnpm install` → `pnpm typecheck`（0 errors）→ `pnpm lint`（0 warnings）→ `pnpm test` → `pnpm build`；断言 `dist/` 布局与 contracts/manifest.md §5 一致（根含 `manifest.json`、`content.js`、`content.css`、`src/background/service-worker.js`、`src/popup/index.html`、`src/options/index.html`、`assets/`）、`du -sk dist/` ≤ 1MB（SC-008）；Chrome 加载 `dist/` 后扩展卡片显示 TimeLens 且**无任何权限警告**

**Checkpoint**: 工具链与骨架就绪，后续故事可并行开工

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 所有用户故事共用的纯逻辑与存储层。**无任何用户故事的工作可以开始，直到本阶段完成。**

> 归属说明：`src/lib/datetime-format.ts` + `src/lib/format-catalog.ts` 同时被 US1（按默认格式渲染）与 US5（格式选择 UI）使用，`src/lib/timezone.ts` 同时被存储校验层与 US3（检索）使用——按「被多个故事使用的实体放入最早阶段」的规则，二者放入本阶段，避免两个故事同时改同一文件。

- [X] T013 [P] 创建 `src/shared/types.ts`（`TimezoneConfig{id,displayName,order}`、`DateTimeFormatId='iso'|'us'|'eu'|'long'`、`DateTimeFormatPreset{id,label,pattern,sample}`、`PopupConfig{autoDismissMs}`、`SearchHistoryEntry{timezoneId,searchedAt}`、`EnabledSite{origin,enabledAt}`、`ParsedTimestamp{raw,unit,epochMs}`、`FormattedZoneTime{timezoneId,dateTimeText,offsetText,isPrimary}`、`TimestampUnit='seconds'|'milliseconds'`）
- [X] T014 [P] 创建 `src/shared/constants.ts`（存储键常量 `STORAGE_KEY_TIMEZONES='settings.timezones'`、`STORAGE_KEY_FORMAT='settings.dateTimeFormat'`、`STORAGE_KEY_AUTO_DISMISS='settings.autoDismissMs'`、`STORAGE_KEY_SEARCH_HISTORY='settings.searchHistory'`、`STORAGE_KEY_ENABLED_SITES='enabledSites'`；`MAX_TIMEZONES=3`、`MAX_SEARCH_HISTORY=10`、`DEFAULT_AUTO_DISMISS_MS=5000`、`MIN_AUTO_DISMISS_MS=3000`、`MAX_AUTO_DISMISS_MS=10000`、`AUTO_DISMISS_STEP_MS=500`、默认格式 `'iso'`）
- [X] T015 [P] 创建 `src/lib/format-catalog.ts`（`FORMAT_PRESETS` 固定 **4** 个预设，顺序即展示顺序、`iso` 为首项且为默认值；每项含中文 `label`、展示用 `pattern`、完整 `sample`：`iso`=`YYYY-MM-DD HH:mm:ss`/`2024-01-08 12:00:00 +0800 Asia/Shanghai`、`us`=`MM/DD/YYYY h:mm A`/`01/08/2024 12:00 PM +0800 Asia/Shanghai`、`eu`=`DD/MM/YYYY HH:mm:ss`/`08/01/2024 12:00:00 +0800 Asia/Shanghai`、`long`=`YYYY年MM月DD日 HH:mm:ss`/`2024年01月08日 12:00:00 +0800 Asia/Shanghai`；MUST NOT 允许用户输入自定义格式串）
- [X] T016 [P] 创建 `src/lib/datetime-format.ts`（`formatDateTime(epochMs, timezoneId, formatId)`、`formatUtcOffset(epochMs, timezoneId)`、`formatZoneLine(epochMs, timezoneId, formatId)`、`getFormatPreset(id)`、`isDateTimeFormatId(v)`；底层 `Intl.DateTimeFormat` MUST 固定 `'en-US'` + `numberingSystem:'latn'` + `calendar:'gregory'` + `hourCycle:'h23'`，MUST NOT 设置 `dayPeriod`、MUST NOT 使用 `hour12: true`，AM/PM MUST 手算；输出 MUST 由「数值 + 写死分隔符」拼装，不依赖 `literal` 片段；偏移量形如 `±HHMM` 且小时分钟均补零；`Intl.DateTimeFormat` 实例 MUST 按 `timezoneId` 缓存）
- [X] T017 [P] 创建 `src/lib/timezone.ts`（时区目录：`Intl.supportedValuesOf('timeZone')` 的 **418** 条 + 手动补入 `"UTC"`；内联 **10 条** legacy→canonical 映射（`Asia/Calcutta→Asia/Kolkata`、`Europe/Kiev→Europe/Kyiv`、`Asia/Saigon→Asia/Ho_Chi_Minh`、`Asia/Katmandu→Asia/Kathmandu`、`America/Buenos_Aires→America/Argentina/Buenos_Aires`、`Africa/Asmera→Africa/Asmara`、`Pacific/Ponape→Pacific/Pohnpei`、`Pacific/Enderbury→Pacific/Kanton`、`America/Godthab→America/Nuuk`、`Asia/Rangoon→Asia/Yangon`）；城市名由 `id.split('/').pop().replace(/_/g,' ')` 推导；`searchText = id + ' ' + city + ' ' + displayName + ' ' + legacyIds`；导出 `isValidTimezoneId(id)`、`searchTimezones(query)`（多词 AND 语义、上限 50 条、排序：ID 精确 → ID 前缀 → 城市/显示名）、`getUtcOffsetMinutes(epochMs, timezoneId)`）
- [X] T018 创建 `src/shared/storage.ts`（唯一写入点；公开 API 严格按 contracts/storage.md §2：`getTimezones` / `getDateTimeFormat` / `getAutoDismissMs` / `getSearchHistory` / `getEnabledSites` / `setTimezones` / `setDateTimeFormat` / `setAutoDismissMs` / `addSearchHistory` / `clearSearchHistory` / `addEnabledSite` / `removeEnabledSite` / `onStorageChanged`；读取时套用字段级校验——丢弃非法与重复 `id`、截断到前 3 项、压紧 `order`、未知格式回退 `'iso'`、`autoDismissMs` 越界夹取到 `[3000,10000]` 并对齐 500ms 步长、历史去重倒序截断到 10 条、丢弃非法 origin；读取永不抛异常，损坏数据回退默认值；写入为「整体覆盖单个键」，失败抛错由 UI 转中文提示；MUST NOT 包含任何网络请求代码；MUST NOT 存储页面内容、URL 路径或选中文本）
- [X] T019 [P] 创建 `src/shared/messages.ts`（`TL_MESSAGES` 常量表：`GET_SITE_STATE='TL_GET_SITE_STATE'`、`ENABLE_SITE='TL_ENABLE_SITE'`、`DISABLE_SITE='TL_DISABLE_SITE'`、`SITE_DISABLED='TL_SITE_DISABLED'`、`SETTINGS_UPDATED='TL_SETTINGS_UPDATED'`；`TlMessageType` 联合类型；`isTlMessage(message)` 类型守卫，未知消息一律忽略不抛错）
- [X] T020 [P] 创建 `tests/unit/datetime-format.test.ts`（覆盖 contracts/datetime-format.md §7：4 个预设 `sample` 与 §4 基准一致；边界表（午夜/正午/下午/半小时时区）；在 `TZ=Asia/Tokyo`、`TZ=America/New_York`、`TZ=UTC` 三种进程时区下输出完全相同；`formatUtcOffset` 的 7 个基准 `Asia/Shanghai +0800`/`Asia/Kolkata +0530`/`America/New_York -0500`(1月)/`-0400`(7月)/`America/St_Johns -0330`/`Pacific/Chatham +1345`/`UTC +0000`）
- [X] T021 [P] 创建 `tests/unit/timezone.test.ts`（目录含 `UTC`；10 条 legacy 映射生效；城市名推导 418/418 覆盖无重复；`searchTimezones('new york')` 命中 `America/New_York` 且耗时 < 100ms（SC-005）；`getUtcOffsetMinutes` 与 `formatUtcOffset` 基准一致）
- [X] T022 [P] 创建 `tests/unit/storage.test.ts`（默认值、字段级夹取与去重、`order` 压紧、未知格式回退 `'iso'`、`autoDismissMs` 越界夹取到 `[3000,10000]` 且按 500ms 向下对齐、历史去重与 10 条截断、非法 origin 丢弃、读取遇损坏数据不抛错）
- [X] T023 [P] 创建 `tests/fixtures/timestamps.json`（测试用时间戳样例集：10 位秒级 / 13 位毫秒 / 带小数 / 各类非法输入）
- [X] T024 验证基础层：`pnpm typecheck` 0 errors、`pnpm lint` 0 warnings、`pnpm test` 全绿；并确认分层约束——`src/lib/**` MUST NOT 出现 `chrome.*` 调用或 DOM 引用（保证可在 Vitest 中纯函数单测）

**Checkpoint**: Foundation ready - 用户故事实现现在可以开始

---

## Phase 3: User Story 4 - 页面级别控制（优先级: P1）

**Goal**: 默认全站不启用；用户点击工具栏弹窗的「在本页启用」后，按站点授予主机权限并动态注册 content script，徽标显示 `ON`；再次点击可停用；启用状态按 origin 持久化。

**Independent Test**: 加载 `dist/` → 打开 `http://localhost:8080/timelens-test.html`（quickstart §4）→ 双击 `1704700800` **无任何反应**（默认未启用）→ 点工具栏图标 → 弹窗显示当前 origin 与「在本页启用」→ 点「在本页启用」→ Chrome 弹出「仅此站点」权限询问 → 允许 → 徽标出现绿色 `ON` → 再点图标 → 「停用」→ 徽标消失 → 刷新页面后徽标仍为 `ON`（FR-008）→ 换到 `http://localhost:3000` → 徽标**不**显示 `ON`（每站点独立）。

> 本阶段 content script 为占位实现（US1 才填充识别逻辑），因此「页面上可以使用时间戳转换功能」这一半验收在 US1 完成后联合核对（quickstart §5.1 第 4 行）。

- [X] T025 [US4] 先写 `tests/unit/site-permissions.test.ts` 并确认其失败（覆盖：origin → 注册 ID 派生 `tl-site-${host[:port]}`、origin → `matches` 模式 `${origin}/*`、`enabledSites` 记录 `{origin, enabledAt}` 形态、撤销时的对称行为）
- [X] T026 [US4] 实现 `src/background/site-permissions.ts`（`chrome.permissions.request/remove`（`origins: ['${origin}/*']`）、`chrome.scripting.registerContentScripts({id, js:['content.js'], css:['content.css'], matches:['${origin}/*'], runAt:'document_idle', persistAcrossSessions:true})`、`unregisterContentScripts`、`executeScript` 立即注入当前标签页、`insertCSS` 补投 `content.css`（`executeScript` 无 CSS 通道）、与 `enabledSites` 双向同步（授权被用户撤销时移除对应记录）、同 origin 重复启用幂等）
- [X] T027 [US4] 实现 `src/background/actions.ts`（启用/停用两个动作的编排：写存储 → 注册/注销 → 注入/通知 → 更新徽标 → 失败时回滚存储写入并返回 `{ ok: false, error: '中文提示' }`）
- [X] T028 [US4] 实现 `src/background/service-worker.ts`（消息路由 `TL_GET_SITE_STATE` / `TL_ENABLE_SITE` / `TL_DISABLE_SITE`，一律用 `return true` + `sendResponse`，MUST NOT 返回 Promise；`enabled` 仅当 origin 在 `enabledSites` **且** `chrome.permissions.contains` 为真；徽标 `ON` / `#16a34a` / 未启用清空；在 `chrome.tabs.onActivated` 与 `chrome.tabs.onUpdated` 时按当前标签页 origin 重算徽标；向已注入标签页下发 `TL_SITE_DISABLED`；service worker MUST NOT 在事件监听器之外依赖任何内存状态）
- [X] T029 [P] [US4] 整体替换占位 `src/popup/main.tsx`（`createRoot` + `StrictMode` 挂载 `#root`）
- [X] T030 [P] [US4] 创建 `src/popup/App.tsx`（通过 `chrome.tabs.query({active:true, currentWindow:true})` 取当前标签页 origin → `TL_GET_SITE_STATE` → 渲染状态区、`SiteToggle` 与 `QuickPreview`；service worker 不可达时回退为「未启用」并提示重试）
- [X] T031 [P] [US4] 创建 `src/popup/components/SiteToggle.tsx`（「在本页启用」/「停用」按钮；**启用**时 MUST 在用户手势上下文内直接调用 `chrome.permissions.request({ origins: ['${origin}/*'] })`（service worker 无法代发起）；用户拒绝 → 终止，不注册脚本、不写存储；成功后发 `TL_ENABLE_SITE`）
- [X] T032 [P] [US4] 创建 `src/popup/components/QuickPreview.tsx`（按当前 `settings.timezones` 预览各时区时间，空配置时预览浏览器本地时区；提供跳转设置页链接）
- [X] T033 [US4] 验证 US4 独立可测：按 `specs/001-create-timelens/quickstart.md` §5.1 与本阶段 Independent Test 逐条核对 `src/background/service-worker.ts`、`src/popup/App.tsx`、`src/popup/components/SiteToggle.tsx` 的行为（含徽标、权限询问、停用、按 origin 持久化、跨站点独立），并确认未启用站点**零注入**
- [X] T034 [US4] 验证注入样式链路：`pnpm build` 产物含 `dist/content.js` 与 `dist/content.css`；首次启用后当前标签页弹窗**有样式**（`src/background/site-permissions.ts` 的 `css:['content.css']` 与 `insertCSS` 双路径均生效），刷新后仍有效（动态注册路径生效）

**Checkpoint**: User Story 4 可独立演示与验收

---

## Phase 4: User Story 1 - 基础时间戳转换（优先级: P1）

**Goal**: 用户在已启用的页面上双击或拖选一个 Unix 时间戳，弹出小窗显示转换后的本地时间（日期时间 + UTC 偏移量 + 时区 ID），非法输入完全静默。

**Independent Test**: 按 quickstart §5.2 的 11 项逐条核对——双击 `1704700800` / `1704700800000` / `1704700800.123` 均弹出正确结果；双击 `hello` 与 `123 456` **无弹窗、无报错**；拖选同样触发；时区 ID 为 12px 淡灰、其余 14px；弹窗可拖动；5 秒自动消失；页面动态变更时立即关闭；被高 `z-index` 元素遮挡时仍可见。

- [X] T035 [US1] 先写 `tests/unit/timestamp.test.ts` 并确认其失败（覆盖 contracts/timestamp-parsing.md §3 输入输出矩阵的**每一行**：`1704700800`/`1704700800000`/`1704700800.123`/`1704700800.1`/`1704700800.12`/`1704700800.0009`/首尾空白/`123`/`170470080`/`17047008000`/`170470080000`/`17047008000000`/`123 456`/`1704700800 1704700900`/`hello`/`1704700800ms`/`1704700800,123`/`+1704700800`/`-1704700800`/`1704700800.`/`.1704700800`/`1704700800.12.3`/空串；断言 MUST 基于 `epochMs` 绝对值与 `unit`，不依赖 `Date` 本地时区）
- [X] T036 [US1] 创建 `src/lib/timestamp.ts`（`parseTimestamp(raw)`：13 位 → 毫秒级、10 位 → 秒级、10 位 + 小数 → 秒级且小数**截断**到毫秒（`slice(0,3)` 后 `padEnd(3,'0')`），其余一律返回 `null`；判定 MUST 按字符串长度，MUST NOT 用数值大小启发式；`extractCandidateText(selection)`：MUST 用 `selection.toString()`（MUST NOT 用 `range.toString()`），MUST `trim()`，含多于一个数字序列即返回 `null`，`isCollapsed` / `rangeCount===0` 返回 `null`）
- [X] T037 [P] [US1] 创建 `src/content/detector.ts`（`document` 上**捕获阶段**的 `mouseup` 为主触发器（同时覆盖双击与拖选），`selectionchange` 为补充触发器（覆盖键盘选区）；读取选区文本 → 严格判定「单一连续数字序列」→ `parseTimestamp`；非法时 MUST 完全静默：不创建 DOM、不发消息、不输出 `console.error`；强引用选区起点的 **Text 节点**作为锚点，MUST NOT 依赖 `range.startContainer`；不移动 caret、不清空选区）
- [X] T038 [P] [US1] 创建 `src/content/popup-host.ts`（创建 `div#timelens-root` 宿主：`all: initial !important`、`position: fixed !important`、`left/top: 0 !important`、`z-index: 2147483647 !important`、`display: block !important`、`margin/padding/border: 0 !important`、`font: 14px/1.4 system-ui, sans-serif !important`；`attachShadow({ mode: 'closed' })`；挂载到 `document.documentElement`（MUST NOT 挂到 `body`）；MUST NOT 给宿主加 `transform`）
- [X] T039 [US1] 创建 `src/content/popup-render.ts`（按 `rows: FormattedZoneTime[]` 通用渲染多行，每行 = 日期时间 + 空格 + 偏移量 + 空格 + 时区 ID；日期时间与偏移量 14px 常规色，时区 ID 12px 淡灰（FR-003-2）；**空时区配置时回退显示浏览器本地时区一行**（`Intl.DateTimeFormat().resolvedOptions().timeZone`），回退只发生在渲染层、MUST NOT 写入存储；同一时刻 MUST 只有 1 个弹窗，新识别结果替换旧弹窗；定位用 Range 矩形视口坐标，下方空间不足则翻转到上方，并夹取到视口内）
- [X] T040 [US1] 整体替换占位 `src/content/content.css`（弹窗样式：白底 + 圆角 + 阴影 + 深浅色下均清晰；`.tl-time` 14px、`.tl-zone` 12px 淡灰；`user-select: none`、`touch-action: none`；MUST NOT 依赖宿主页已存在的 `<style>`）
- [X] T041 [US1] 创建 `src/content/popup-drag.ts`（Pointer Events `pointerdown`/`pointermove`/`pointerup`/`pointercancel`/`lostpointercapture`；`pointerdown` MUST `preventDefault()` 并 `setPointerCapture(e.pointerId)`；记录抓取偏移避免跳变；**4px 阈值**区分拖拽与点击；位置 MUST 走统一 `clamp()` 夹取到视口内；移动 shadow 内的 panel（`transform: translate()`），MUST NOT 移动或 transform 宿主）
- [X] T042 [US1] 创建 `src/content/auto-dismiss.ts`（`setTimeout(autoDismissMs)` 计时（`autoDismissMs` 来自 `settings.autoDismissMs`，默认 5000、范围 3000–10000），倒计时从弹窗出现起算、**拖拽不重置**；`MutationObserver(document.body, { childList: true, subtree: true })` + `documentElement` 顶层 `childList` 双观察，回调**只置 dirty 标志**、MUST NOT 逐条遍历 records，MUST NOT 开启 `attributes`/`characterData`；`requestAnimationFrame` 节流后逐帧检查：锚点 `isConnected === false`、锚点矩形塌缩（宽或高为 0）、锚点位移 > 2px（仅当用户未拖动过弹窗）、宿主 `isConnected === false` → 关闭；所有关闭路径 MUST 走同一个 `destroy()`（清计时器、断开 observer、取消 rAF、移除宿主））
- [X] T043 [US1] 整体替换占位 `src/content/index.ts`（入口：串联「检测 → 解析 → 渲染 → 计时 → 变更监听 → 拖拽」；读取 `settings.timezones` / `settings.dateTimeFormat` / `settings.autoDismissMs`（content script 直接读 `chrome.storage.local`，MUST NOT 经消息通道，保证 100ms 预算）；监听 `chrome.storage.onChanged` 刷新已打开弹窗；监听 `TL_SITE_DISABLED` → 移除弹窗并解绑监听器；MUST NOT 引入 React）
- [X] T044 [US1] 验证 US1 独立可测：按 `specs/001-create-timelens/quickstart.md` §5.2 的 11 项逐条核对 `src/content/detector.ts`、`src/content/popup-render.ts`、`src/content/content.css`、`src/content/popup-drag.ts`、`src/content/auto-dismiss.ts` 的行为（含 `hello` 与 `123 456` 的完全静默、拖选触发、字号层级、拖动、5 秒自动消失、DOM 变更立即关闭、高 `z-index` 遮挡下仍可见）
- [X] T045 [US1] 验证 SC-001 与性能约束：DevTools Performance 面板测 `src/content/index.ts` 中「`mouseup` → 弹窗可见」≤ 100ms；确认换算过程零网络请求、零消息往返；确认 `dist/content.js` 零第三方运行时依赖

**Checkpoint**: User Story 1 与 US4 均已可独立演示，**MVP 达成**

---

## Phase 5: User Story 2 - 多时区配置（优先级: P2）

**Goal**: 用户在设置页配置最多 3 个时区；已配置时区在弹窗中各占一行（日期时间 + 偏移量 + 时区 ID），达到上限后隐藏「添加时区」入口，删除后入口恢复。

**Independent Test**: 打开设置页 → 添加 `Asia/Shanghai`、`America/New_York`、`Europe/London` → 列表显示 3 项 → 「添加时区」入口消失 → 删除 `Europe/London` → 入口重新出现且该项从列表移除 → 回到已启用页面双击时间戳 → 弹窗显示 2 行，每行含日期时间、偏移量与时区 ID → 删除后的时区不再出现在弹窗中。

- [X] T046 [US2] 整体替换占位 `src/options/main.tsx`（`createRoot` + `StrictMode` 挂载 `#root`）
- [X] T047 [US2] 创建 `src/options/App.tsx`（设置页骨架：读取 `settings.timezones` / `settings.dateTimeFormat` / `settings.autoDismissMs` / `settings.searchHistory` / `enabledSites`；本阶段先渲染「时区配置」区，其余区块占位留给 US3 / US5 挂载）
- [X] T048 [P] [US2] 创建 `src/options/components/TimezoneList.tsx`（展示已配置时区（IANA ID 为主标签、`displayName` 为辅助说明）；删除按钮；**列表达 3 项时 MUST NOT 渲染「添加时区」入口**（US2 场景 3）；删除后剩余项 `order` 重新压紧为 `0..n-1` 且入口重新出现（US2 场景 4））
- [X] T049 [US2] 实现时区写入链路（写入 `settings.timezones`，整体覆盖单个键；`id` 已存在时**幂等**——不新增、不改顺序；最多 3 项；`id` 非法时由存储层读取校验丢弃）并接入 `TimezoneList` 的添加/删除操作
- [X] T050 [US2] 在设置页新增「站点权限」区（列出 `enabledSites` 中的 origin 与启用时间，并提供撤销入口，复用 `src/background/site-permissions.ts` 的撤销能力；撤销后该 origin 的主机权限被移除、动态脚本注销、记录删除——保证「站点访问权限可撤销」这一最小权限配套）
- [X] T051 [US2] 验证 US2 独立可测：按本阶段 Independent Test 逐条核对（3 项上限、入口隐藏/恢复、删除后弹窗不再出现该行、每行格式 = 日期时间 + 偏移量 + 时区 ID）
- [X] T052 [US2] 验证 SC-004 与持久化：从打开 `src/options/index.html` 到选中时区并保存 ≤ 5 秒；关闭并重开设置页后 `settings.timezones` 仍在；确认 `src/content/popup-render.ts` 在配置非空时按 N 行渲染（US1 的渲染层为通用 N 行实现，无需改动）

**Checkpoint**: User Stories 1、2、4 均已可独立演示

---

## Phase 6: User Story 3 - 时区搜索与历史记录（优先级: P2）

**Goal**: 添加时区时可按名称或城市名搜索；系统记住最近 10 条搜索历史，下次可一键添加。

**Independent Test**: 设置页搜索框输入 `New York` → 结果含 `America/New_York`；输入 `Tokyo` → 含 `Asia/Tokyo`；输入 `Kolkata` → 含 `Asia/Kolkata`（canonical 名可检索）；搜索并选中 `Asia/Tokyo` 后关闭再打开设置页 → 「Tokyo」出现在搜索历史；点击历史条目 → 该时区被快速加入配置列表；连续搜索 11 个不同时区 → 历史只保留最近 10 条；同一时区重复搜索 5 次 → 历史中只占 1 条。

- [X] T053 [P] [US3] 创建 `src/options/components/TimezonePicker.tsx`（搜索输入框 + 结果列表（最多 50 条）+ 选中回调；调用 `src/lib/timezone.ts` 的 `searchTimezones`；选中后触发添加并写入搜索历史）
- [X] T054 [P] [US3] 创建 `src/options/components/SearchHistory.tsx`（按 `searchedAt` **倒序**展示最近 10 条；点击条目 → 快速加入 `settings.timezones`（已满 3 个时不添加并给出中文提示）；提供「清空历史」入口）
- [X] T055 [US3] 在 `src/options/App.tsx` 挂载 `TimezonePicker` 与 `SearchHistory`（**与 US2 的 `App.tsx` 为同一文件 → 本任务 MUST 串行执行，不标 [P]**）
- [X] T056 [US3] 接入搜索历史写入语义（`src/shared/storage.ts` 的 `addSearchHistory`：移除同 `timezoneId` 旧条目 → 新条目 `{ timezoneId, searchedAt: Date.now() }` 置于数组头部 → 长度 > 10 截断尾部 → 写回，保证 10 条上限不被同一时区占满）
- [X] T057 [US3] 验证 US3 独立可测：按本阶段 Independent Test 逐条核对 `src/options/components/TimezonePicker.tsx`、`src/options/components/SearchHistory.tsx` 的行为（名称检索、城市名检索、canonical 名检索、历史倒序出现、点击历史快速添加、超 10 条丢弃最早、同 id 去重）
- [X] T058 [US3] 验证 SC-005：在 `src/lib/timezone.ts` 的 418 条全量目录上，搜索 `new york` 的响应 < 100ms；确认检索为纯内存线性扫描，MUST NOT 引入索引结构或本地缓存（章程原则四）

**Checkpoint**: User Stories 1、2、3、4 均已可独立演示

---

## Phase 7: User Story 5 - 日期时间格式配置（优先级: P2）

**Goal**: 用户从 4 个预设格式中选择一种（默认 `YYYY-MM-DD HH:mm:ss`），弹窗按所选格式显示；所有格式末尾都带 UTC 偏移量与时区 ID；并可配置弹窗自动消失时长（3–10 秒）。

**Independent Test**: 设置页显示 4 个预设，每项含格式串与完整显示示例；未配置过的用户直接使用默认 `YYYY-MM-DD HH:mm:ss`；选择「美式格式」→ 弹窗显示 `01/08/2024 12:00 PM +0800 Asia/Shanghai`；选择「欧式格式」→ `08/01/2024 12:00:00 +0800 Asia/Shanghai`；修改格式后**新开**的弹窗用新格式，**已打开**的弹窗保持旧格式。

- [X] T059 [P] [US5] 创建 `src/options/components/FormatPicker.tsx`（渲染 `FORMAT_PRESETS` 的 4 个预设，每项显示 `pattern` 与完整 `sample`（如 `YYYY-MM-DD HH:mm:ss +0800 Asia/Shanghai`）；选中写入 `settings.dateTimeFormat`；MUST NOT 提供自定义格式串输入框）
- [X] T060 [P] [US5] 创建 `src/options/components/AutoDismissPicker.tsx`（自动消失时长选择，范围 3–10 秒、步长 500ms、默认 5 秒；越界值夹取到 `[3000,10000]`；写入 `settings.autoDismissMs`）
- [X] T061 [US5] 在 `src/options/App.tsx` 挂载 `FormatPicker` 与 `AutoDismissPicker`（**与 US3 的 `App.tsx` 为同一文件 → 本任务 MUST 串行执行，不标 [P]**）
- [X] T062 [US5] 接入格式与时长的生效链路（`src/content/index.ts` 读取 `settings.dateTimeFormat`（默认 `'iso'`）与 `settings.autoDismissMs`；`chrome.storage.onChanged` **仅在时区列表变化时**刷新已打开的弹窗；显示格式与自动消失时长在**弹窗创建时定格**，已打开的弹窗不受其变更影响（US5 场景 4「已有弹窗不受影响」），新弹窗一律使用最新值）
- [ ] T063 [US5] 验证 US5 独立可测：按本阶段 Independent Test 逐条核对 `src/options/components/FormatPicker.tsx`、`src/lib/format-catalog.ts` 与 `src/content/popup-render.ts` 的行为（4 个预设与示例、默认 `iso`、美式与欧式的实际输出串、已打开弹窗保持旧格式）
- [ ] T064 [US5] 验证 FR-014：把 `src/options/components/AutoDismissPicker.tsx` 的自动消失改为 3 秒 → 弹窗 3 秒消失；改为 10 秒 → 10 秒消失；输入 0 或 99999 → 被 `src/shared/storage.ts` 夹取到 3–10 秒范围内

**Checkpoint**: 全部 5 个故事均可独立演示，P1+P2 范围完成

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: 影响多个故事的收尾事项。

- [ ] T065 [P] 创建 `CHANGELOG.md` 并记录 v0.1.0 的用户可见变更（按语义化版本规则；后续每次用户可见变更 MUST 续记）
- [ ] T066 执行 `specs/001-create-timelens/quickstart.md` 的全部验证流程（§5.1–§5.6 的 6 组场景 + §6 单元测试 + §7 性能与体积 + §8 权限与隐私自查），逐条记录结果
- [ ] T067 验证性能与体积预算：弹窗呈现 ≤ 100ms（SC-001，`src/content/index.ts`）、时区检索 ≤ 100ms（SC-005，`src/lib/timezone.ts`）、`dist/` ≤ 1MB（SC-008）、单页启用状态内存占用 ≤ 20MB（SC-007）
- [ ] T068 验证权限与隐私画像：安装时**零权限警告**（`public/manifest.json`）；站点主机权限仅在用户主动启用时按站点授予且可撤销（`src/background/site-permissions.ts`）；DevTools Network 面板确认扩展**无任何出站请求**；确认 `src/shared/storage.ts` 写入的 `chrome.storage.local` 中不含页面内容、URL 路径或选中文本
- [ ] T069 手动验证深浅色模式渲染正确（Chrome 浅色与深色系统主题下，`src/content/content.css` 的弹窗与 `src/popup/index.html`、`src/options/index.html` 两个扩展页均清晰可读）
- [ ] T070 门禁复核（章程《开发工作流》第 6 步）：`pnpm typecheck`（`tsconfig.json`）0 errors、`pnpm lint`（`eslint.config.mjs`）0 warnings、`pnpm test`（`vitest.config.ts` + `tests/unit/`）全绿、`npx prettier --check .`（`.prettierrc.json`）通过
- [ ] T071 打包发布件：`pnpm package`（`scripts/package.mjs`）生成 `timelens-0.1.0.zip`，断言 `manifest.json` 位于 ZIP 根目录且包体 ≤ 1MB；确认 `public/manifest.json` 的 `version` 已按语义化版本递增
- [ ] T072 文档同步：核对 `specs/001-create-timelens/plan.md` 的「Project Structure」与实际产物路径一致，如有偏差则更新该文档（不改章程、不改 spec）

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 无依赖，可立即开始
- **Foundational (Phase 2)**: 依赖 Setup 完成 —— **阻塞所有用户故事**
- **User Stories (Phase 3+)**: 均依赖 Foundational 完成；之后按 US4 → US1 → US2 → US3 → US5 串行推进（每步完成后按章程原则六汇报并取得确认）
- **Polish (Final Phase)**: 依赖全部 5 个故事完成

### User Story Dependencies

- **User Story 4 (P1)**: Foundational 完成后即可开始；**不依赖**其他故事。注册目标 `content.js` 在此阶段为占位产物（US1 填充）
- **User Story 1 (P1)**: 代码层仅依赖 Foundational；**手工验收依赖 US4**（需先有站点被启用）。建议顺序：US4 → US1
- **User Story 2 (P2)**: 设置页部分**不依赖**其他故事；「弹窗显示 N 行」的联动验收依赖 US1
- **User Story 3 (P2)**: 依赖 US2（时区选择器要挂进设置页的时区配置区）
- **User Story 5 (P2)**: 依赖 US2（格式与时长选择器要挂进设置页）；与 US3 共用 `src/options/App.tsx`，两者**串行**

### Within Each User Story

- 测试任务 MUST 先写并确认失败，再写实现
- 纯逻辑（`src/lib/**`）先于 UI 与内容脚本
- 存储层与消息协议先于任何读取它们的模块
- 故事完成后再进入下一优先级

### Parallel Opportunities

- Setup 的 T002–T011（文件互不重叠）在 T001 之后可并行
- Foundational 的 T013–T017、T019–T023 可并行；T018 依赖 T013–T017
- US4 的 T029–T032 可并行（不同文件）；T026–T028 为一条链
- US1 的 T037–T042 可并行（不同文件）；T036 依赖 T035
- US2 的 T046、T048 可并行；T049 依赖 T048
- US3 的 T053、T054 可并行；T055 依赖 T047
- US5 的 T059、T060 可并行；T061 依赖 T055
- Polish 的 T065 可与其它收尾并行

### 串行点（不可并行）

| 文件 | 涉及任务 | 原因 |
|------|----------|------|
| `src/options/App.tsx` | T047 → T055 → T061 | US2 建骨架、US3 挂载搜索、US5 挂载格式，同一文件依次编辑 |
| `src/content/index.ts` | T011（占位）→ T043（替换） | 占位先保证构建可用，US1 填充真实逻辑 |
| `src/popup/main.tsx` | T011（占位）→ T029（替换） | 同上 |
| `src/options/main.tsx` | T011（占位）→ T046（替换） | 同上 |
| `src/content/content.css` | T011（占位）→ T040（替换） | 同上 |

---

## Parallel Example: User Story 1

```bash
# 一次并行发起（不同文件、无相互依赖）：
Task: "创建 src/content/detector.ts（mouseup 捕获 + selectionchange 补充触发）"
Task: "创建 src/content/popup-host.ts（Shadow DOM 宿主与样式隔离）"
Task: "创建 src/content/popup-render.ts（通用 N 行渲染 + 本地时区回退）"
Task: "创建 src/content/popup-drag.ts（Pointer Events 拖拽）"
Task: "创建 src/content/auto-dismiss.ts（计时 + DOM 变更检测）"

# 随后串行：
Task: "整体替换 src/content/index.ts（入口串联）"
```

---

## Parallel Example: User Story 2

```bash
# 可并行：
Task: "整体替换 src/options/main.tsx（createRoot + StrictMode）"
Task: "创建 src/options/components/TimezoneList.tsx（≤3 项、满额隐藏入口）"

# 随后串行：
Task: "创建 src/options/App.tsx（设置页骨架）"
Task: "实现时区写入链路（setTimezones 整体覆盖、幂等、order 压紧）"
```

---

## Implementation Strategy

### MVP First（US4 + US1）

1. 完成 Phase 1: Setup
2. 完成 Phase 2: Foundational（阻塞所有故事）
3. 完成 Phase 3: User Story 4（启用机制）
4. 完成 Phase 4: User Story 1（转换弹窗）
5. **STOP and VALIDATE**：按 quickstart §5.1 + §5.2 独立验证两条 P1 故事 → **MVP 可上线**（可分发、可用、符合 FR-007/FR-008/FR-001/FR-002/FR-003/FR-011/FR-012/FR-013）

> 本项目的 MVP 是 **US4 + US1 两条 P1 故事**：仅实现 US1 时扩展无法被注入到页面，用户看不到任何价值，故 MVP 取两条 P1 的合集。

### Incremental Delivery

1. Setup + Foundational → 基础设施就绪
2. + US4 → 扩展可按站点启用，徽标与权限模型可用
3. + US1 → **MVP**：选中时间戳即见转换结果
4. + US2 → 多时区配置可用（跨时区协作价值）
5. + US3 → 时区检索与历史可用（配置效率）
6. + US5 → 格式与弹窗时长可配（地区偏好）
7. Polish → 预算、权限画像、发布件齐备

### Parallel Team Strategy

With multiple developers:

1. 团队共同完成 Setup + Foundational
2. Foundation 完成后：
   - 开发 A：US4 → US1（两者有验收依赖，建议同一人或顺序交接）
   - 开发 B：US2 → US3 → US5（设置页一侧；因共用 `src/options/App.tsx`，建议同一人）
3. 各故事独立集成与验证

> US6（P3，JSON 批量转换）不在本轮范围，属 v2。

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Each user story should be independently completable and testable
- Verify tests fail before implementing
- **每个任务完成后 MUST 按章程原则十二处理**：有文件改动 → 弹窗提醒用户审阅 → 审阅通过后另起一次弹窗询问是否提交 Git（未获明确批准前 MUST NOT 执行 `git add` / `git commit`）
- Stop at any checkpoint to validate story independently
- Avoid: vague tasks, same file conflicts, cross-story dependencies that break independence
