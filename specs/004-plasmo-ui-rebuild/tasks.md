---

description: "Task list for Plasmo 底座与全新界面重构"
---

# Tasks: Plasmo 底座与全新界面重构

**Input**: Design documents from `/specs/004-plasmo-ui-rebuild/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: 测试任务**包含在内**。依据：章程「开发工作流 §6 质量门禁」要求「单元测试覆盖核心业务逻辑（时间戳识别、时区换算、格式渲染、格式串解析）且全部通过」；`plan.md` 的 Technical Context 进一步点名了四个必须覆盖的核心逻辑；`contracts/popup-ui.md` §6 与 `contracts/storage-sync.md` §4 把可测行为写成了编号约束。

**Organization**: 任务按用户故事分组，每个故事可独立实现、独立测试、独立交付。
**用户已确认（2026-12-20）：v0.4.0 一次交付全部 5 条故事** —— 阶段划分保留（便于独立验收与并行），但**不拆分为多次发布**。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（不同文件、无未完成任务的依赖）
- **[Story]**: 所属用户故事（US1 ~ US5）；Setup / Foundational / Polish 阶段**无**故事标签
- 描述中包含**精确文件路径**与该任务必须满足的关键约束

## Path Conventions

- **单一项目**：`src/`、`tests/`、`assets/` 位于仓库根目录
- **Plasmo 文件约定**：`src/popup.tsx`（工具栏弹窗）、`src/background.ts`（service worker）、
  `src/contents/*.ts`（内容脚本，**`.ts` 而非 `.tsx`** → 不打包 React 运行时）、
  `src/tabs/*.tsx`（独立标签页）、`src/style.css`（全局样式）
- **shadcn/ui 组件源码入仓**：`src/components/ui/`，**不是**运行时依赖
- **纯逻辑层**：`src/lib/**` —— MUST NOT 依赖 `chrome.*` 或 DOM
- **内容脚本**：`src/content/**` —— MUST NOT 引入 React / shadcn / Radix

---

## Phase 1: Setup (构建底座换装：Vite → Plasmo，CSS → Tailwind + shadcn)

**Purpose**: 把构建底座与样式体系换成本轮指定的方案。此阶段不改变任何用户可见行为。

- [X] T001 更新 `package.json`：`version` 从 `0.3.0` 改为 `0.4.0`（MINOR 递增：界面全面重构 + 「站点默认启用」的行为变更）；新增顶层 `plasmo` 字段承载清单覆写 —— `manifest.permissions` = `["storage"]`、`manifest.host_permissions` = `["http://*/*","https://*/*"]`、`manifest.description` = 英文文案；MUST NOT 保留 `optional_host_permissions`
- [X] T002 更新 `package.json` 的依赖：新增 `plasmo@0.90.5`（**精确锁定**，MUST NOT 用 `latest` / `lab` / 未发布的 `main`）、`tailwindcss@3.4.x`、`postcss`、`autoprefixer`、`tailwindcss-animate`、`cmdk@1.1.1`、`@radix-ui/react-switch`、`@radix-ui/react-slider`、`@radix-ui/react-popover`、`@radix-ui/react-toggle-group`、`@radix-ui/react-toggle`、`@radix-ui/react-tooltip`、`@radix-ui/react-separator`、`@radix-ui/react-slot`、`@radix-ui/react-label`、`clsx`、`tailwind-merge@2.x`、`class-variance-authority`、`lucide-react`；`react` / `react-dom` MUST 保持在 `dependencies`（挪到 devDependencies 会让 Plasmo 退回 vanilla 模式、`.tsx` 不被当 React 处理）；MUST NOT 新增 `shadcn` npm 包（v3 流程下不需要它的 CSS）、MUST NOT 新增 `@base-ui/react`（Base UI combobox 实测 +40 kB gzip，D18）
- [X] T003 更新 `package.json` 的脚本：`build` → `plasmo build`；`package` → `plasmo package`；新增 `dev` → `plasmo dev`；MUST 删除 `build:sw` / `build:content` / `build:pages`（Plasmo 不再有多入口构建）
- [X] T004 重写 `tsconfig.json`：`extends` 指向 `plasmo/templates/tsconfig.base`；`include` 为 `[".plasmo/index.d.ts", "./**/*.ts", "./**/*.tsx"]`；`compilerOptions.paths` **同时**给出 `"~*": ["./src/*"]` 与 `"@/*": ["./src/*"]`（shadcn 的别名 MUST 在 `shadcn init` 之前就存在）；MUST 显式覆盖基座的 `strict: false` 为 `strict: true`；MUST 保留 `verbatimModuleSyntax`（类型导入 MUST 写 `import type`）
- [X] T005 创建 `tailwind.config.js`：`darkMode: 'media'`（契约 `contracts/popup-ui.md` §2.1 约束 15 —— 弹窗里的 `prefers-color-scheme` 跟随 Chrome 外观设置，零 JS 实现「跟随系统」）；`content: ['./src/**/*.{ts,tsx}']`（MUST 覆盖 `src/components/ui/**`，否则组件类被 purge）；`theme.extend.colors` 按 §2.1 的令牌映射（`border: 'hsl(var(--border))'`、`primary: { DEFAULT: 'hsl(var(--primary))', foreground: 'hsl(var(--primary-foreground))' }` 等）；`theme.extend.borderRadius` 含 `lg: 'var(--radius)'`、`xl: 'var(--radius-xl)'`、`'2xl': 'var(--radius-2xl)'`；`plugins: [require('tailwindcss-animate')]`
- [X] T006 创建 `postcss.config.js`：`module.exports = { plugins: { tailwindcss: {}, autoprefixer: {} } }` —— 文件名 MUST 是 **`.js`**，MUST NOT 是 `.cjs`（会被误当 JSON 解析而失败）
- [X] T007 创建 `components.json`（**手写**：shadcn CLI 认不出 Plasmo，`shadcn init` 会报 *"We could not detect a supported framework"*）：`style: 'new-york'`（唯一面向 Tailwind v3 的风格）、`rsc: false`、`tsx: true`、`tailwind.config: 'tailwind.config.js'`、`tailwind.css: 'src/style.css'`、`baseColor: 'neutral'`、`cssVariables: true`；`aliases` = `{ components: '@/components', utils: '@/lib/utils', ui: '@/components/ui', lib: '@/lib', hooks: '@/hooks' }`
- [X] T008 创建 `src/lib/utils.ts`：`import { clsx, type ClassValue } from 'clsx'` + `import { twMerge } from 'tailwind-merge'` → `export function cn(...inputs: ClassValue[]) { return twMerge(clsx(inputs)) }`；MUST NOT 使用 v4 时代的 `cn` npm 包（D16 / research.md D8）
- [X] T009 创建 `src/style.css`：`@tailwind base; @tailwind components; @tailwind utilities;`；`@layer base` 内含 `:root` 浅色令牌（`--primary: 0 0% 9%`、`--muted: 0 0% 96.1%`、`--muted-foreground: 0 0% 44.1%`、`--border: 0 0% 89.8%`、`--radius: 0.625rem`、`--radius-xl: calc(var(--radius) + 4px)` = 14px、`--radius-2xl: calc(var(--radius) + 8px)` = 18px —— 全部取自 Figma 原型实测值）；深色令牌 MUST 放在 `@media (prefers-color-scheme: dark) { :root { … } }` 内，MUST NOT 用 `.dark` 类；含 `* { @apply border-border }` 与 `body { @apply bg-background text-foreground; color-scheme: light dark }`（约束 16：避免深色下的白闪）
- [X] T010 [P] 创建 `src/components/ui/` 下的 shadcn 组件源码：`button.tsx`（variant: default/outline/secondary/ghost/destructive/link；size: xs/sm/default/lg/icon/icon-sm）、`switch.tsx`、`toggle.tsx`、`toggle-group.tsx`、`slider.tsx`、`popover.tsx`、`command.tsx`（基于 cmdk）、`tooltip.tsx`（MUST 含 `TooltipProvider` 包装）、`separator.tsx`、`card.tsx`、`badge.tsx`、`alert.tsx`（variant: default/destructive）、`input.tsx`、`scroll-area.tsx`；MUST NOT 引入 `select.tsx`（Radix `Select` 强制 `RemoveScroll` 会改 `body`，契约约束 28）
- [X] T011 [P] 创建 `src/components/ui/input-group.tsx`（**手写**：legacy `new-york` 未收录）：导出 `InputGroup` / `InputGroupInput` / `InputGroupAddon` / `InputGroupButton` / `InputGroupText` / `InputGroupTextarea`；结构为普通 `div` + `Input`，MUST NOT 引入第三方依赖
- [X] T012 把 `public/icons/icon-128.png` 复制为 `assets/icon.png`（Plasmo 自动生成 `gen-assets/icon{16,32,48,64,128}.plasmo.png` 并写入清单的 `icons` 字段）；删除整个 `public/icons/` 目录
- [X] T013 删除 `public/manifest.json`（Plasmo 自己生成清单；MUST NOT 与 `package.json` 的 `manifest` 字段并存 —— 两份清单源会漂移，契约约束 17）与 `vite.config.ts`（Plasmo 取代自建多入口构建）与 `scripts/package.mjs`（由 `plasmo package` 取代）
- [X] T014 更新 `vitest.config.ts`：`environment: 'jsdom'` 保留；新增 `setupFiles: ['./tests/setup.ts']`；**保留**顶层 `process.env.TZ = process.env.VITEST_Z ?? 'UTC'`（顶层赋值对所有 pool 生效，`test.env` 只对 forks/vmForks 生效）
- [X] T015 [P] 创建 `tests/setup.ts`：补齐 jsdom 缺失的 `PointerEvent`、`ResizeObserver`、`matchMedia`、`DOMRect`（Radix 组件在 jsdom 下做交互测试的前置，research.md D8）；并在 `package.json` 的 devDependencies 新增 `@testing-library/react`、`@testing-library/user-event`、`@testing-library/jest-dom`

**Checkpoint**: 构建底座已是 Plasmo、样式已是 Tailwind v3 + shadcn 令牌、组件库就位 —— 但入口文件尚未迁移，扩展此时**不可构建**，下一步立即修复

---

## Phase 2: Foundational (共享内核：纯逻辑层、存储层、Plasmo 入口)

**Purpose**: 所有用户故事都依赖的核心基础设施

**⚠️ CRITICAL**: 本阶段未完成前，任何用户故事都不能开始

### 2A 纯逻辑层（无 React、无 chrome 依赖）

- [X] T016 把 `src/lib/timestamp.ts` 迁入并**扩展**：保留 `parseTimestamp` / `isWithinTimestampRange` / `extractCandidateText` / `MAX_TIMESTAMP_EPOCH_MS` **一字不改**（FR-053）；新增两个导出 —— ① 形态识别：给定用户粘贴的文本返回 `'seconds10' | 'millis13' | 'seconds10fraction' | null`；② 按形态格式化当前时刻：返回形如 `1765900000` / `1765900000000` / `1765900000.123` 的字符串（FR-030 / FR-031）
- [X] T017 [P] 创建 `src/lib/format-parser.ts`（记号引擎，双向）：记号集 MUST 为 `YYYY YY MM M DD D HH H mm m ss s SSS A a Z ZZ`；两个导出 —— ① 格式化 `(epochMs, timezoneId, pattern) → string`；② 解析 `(text, pattern) → epochMs | null`（无时区信息的解析结果按**浏览器本地时区**理解，FR-033）；未知记号 MUST 明确报错，MUST NOT 静默丢弃（data-model.md §6 规则 10）；MUST 继承既有 `datetime-format.ts` 的三条防御 —— `Intl` 固定 `'en-US'` + `numberingSystem:'latn'` + `calendar:'gregory'` + `hourCycle:'h23'`、**AM/PM 手算**（不设 `dayPeriod`/`hour12`，避开 ICU 弹性日段与 `U+202F` 空格差异）、非法时区 ID 回退 `UTC`（research.md D2）
- [X] T018 [P] 重写 `src/lib/datetime-format.ts`：`formatDateTime` / `formatZoneLine` 改为委托 T017 的记号引擎；**保留** `formatUtcOffset` 与 `Intl.DateTimeFormat` 实例**按 timezoneId 缓存**的策略（~48µs 构造 / ~3.8µs 热格式化，丢失即劣化）；`formatZoneLine` 改为返回 `{ dateTimeText, offsetText }`（复制文本构成不变，FR-038）
- [X] T019 删除 `src/lib/format-catalog.ts`（固定 4 预设被「用户自维护的格式列表」取代，FR-018~FR-026）；`src/lib/jmespath-batch.ts` **一字不改**（FR-055 要求批量转换的解析与提取规则 MUST NOT 变化）
- [X] T020 把 `src/lib/timezone.ts` 迁入（位置不变）：**保留** `isValidTimezoneId` / `getTimezoneDisplayName` / `getUtcOffsetMinutes` / `getTimezoneCatalogItem` / 419 条目录构建器 / 10 条 legacy 映射 / 懒构建缓存；`searchTimezones` 的**签名与返回形状保持不变**（索引扩展在 US3 阶段做，避免阻塞 US1/US2）
- [X] T021 新增 `src/lib/timezone-format.ts`：导出完整形式的渲染函数 `(epochMs, timezoneId) → string`，产出 `(UTC+08:00) Asia/Shanghai - Beijing, Shanghai` / `(GMT-05:00) America/New_York (EST/EDT)` 这类文本（FR-037）；「可读地名」取 IANA ID 末段（`Asia/Shanghai` → `Shanghai`），「时区缩写」取 CLDR 短名，取不到时回退为纯偏移量

### 2B 存储层（区域感知 + 新键）

- [X] T022 扩展 `src/shared/types.ts`：新增 `DateTimeFormatItem`（`id` / `name` / `pattern` / `order`）、`RecentTimezoneEntry`（`timezoneId` / `addedAt`）、`DisabledSite`（`origin` / `disabledAt`）；**保留** `TimezoneConfig` / `SearchHistoryEntry` / `ParsedTimestamp` / `TimestampUnit` / `FormattedZoneTime` 结构不变；**删除** `DateTimeFormatId` 与 `DateTimeFormatPreset`（预设已废）；类型定义 MUST NOT 依赖任何运行时模块
- [X] T023 扩展 `src/shared/constants.ts`：新增 `STORAGE_KEY_DATE_TIME_FORMATS = 'settings.dateTimeFormats'`、`STORAGE_KEY_RECENT_TIMEZONES = 'settings.recentTimezones'`、`STORAGE_KEY_SITE_FORMAT = 'settings.siteFormat'`、`STORAGE_KEY_DISABLED_MIRROR = 'disabledSites.mirror'`、`SYNC_KEY_PREFIX = 'disabledSite:'`；`MAX_AUTO_DISMISS_MS` 从 `10000` 改为 `30000`（FR-028，上限 30 秒）；`MAX_TIMEZONES` 先**保持 3**（澄清裁决）、后按 2026-12-21 用户反馈**放宽到 5**（章程 v1.5.0）；新增 `DEFAULT_DATE_TIME_FORMAT_ITEM`（`pattern: 'YYYY-MM-DD HH:mm:ss'`）
- [X] T024 扩展 `src/shared/storage.ts` 为**区域感知**（现 `readRaw` 硬编码 `chrome.storage.local.get`）：新增 `readArea(area, key)` / `writeArea(area, key, value)` / `removeArea(area, key)`；`onStorageChanged` MUST 同时监听 `local` 与 `sync` 两个 area（契约 `contracts/storage-sync.md` 约束 13）；读取 MUST **永不抛异常**、写入失败 MUST **抛错**（由 UI 层转英文内联提示）
- [X] T025 扩展 `src/shared/storage.ts` 的迁移逻辑：首次读取时把旧的 `settings.dateTimeFormat` 迁移为 `settings.dateTimeFormats` 的唯一一项（`name` 用英文标签）并删除旧键；旧的 `enabledSites` MUST **不做值迁移**并被删除（语义已反转为拒绝清单，初始为空）；迁移 MUST **幂等**，失败 MUST NOT 阻塞启动（data-model.md §1.3）
- [X] T026 扩展 `src/shared/messages.ts`：新增 `GET_SITE_ENABLED_STATE` / `MARK_SITE_DISABLED` / `UNMARK_SITE_DISABLED` 三个消息类型与对应 payload；**保留**既有 `TL_MESSAGES` 的全部类型与 `isTlMessage` 守卫不变
- [X] T027 [P] 重写 `src/background/actions.ts` 的站点语义：`getSiteState(origin)` 改为「该 origin 是否在拒绝清单里」的**反转**判定，MUST NOT 再查 `chrome.permissions`；`enableSite` / `disableSite` 改为「取消关闭 / 标记关闭」；`setBadgeEnabled` / `clearBadge` 语义反转（默认 `ON`，被关闭才清空）；`notifySiteDisabled` **保留**；删除 `syncEnabledSitesWithPermissions()`（已无逐站点权限可对账）

### 2C Plasmo 入口与内容脚本

- [X] T028 创建 `src/popup.tsx`（Plasmo 弹窗入口）：`import './style.css'`；按 `contracts/popup-ui.md` §1.2 的根元素尺寸 —— `html { width: 400px }`（宽度 MUST 挂在 `html`，ICB 基准）、`body { max-height: 560px; display: flex; flex-direction: column; overflow: hidden; margin: 0; padding: 0; box-sizing: border-box }`；MUST NOT 在 `html`/`body`/祖先上放 `transform` / `filter` / `backdrop-filter` / `will-change` / `contain` / `perspective`（会成为 `position: fixed` 的包含块，打破 Radix popper 定位）；本页 MUST 在打开时**立即**读取当前标签页（MUST NOT 等其它慢 Promise）
- [X] T029 创建 `src/background.ts`（Plasmo service worker 入口）：迁移 `src/background/service-worker.ts` 的消息路由；**保留**「`return true` + `sendResponse`」的响应机制（兼容 Chrome < 148）；删除 `src/background/service-worker.ts`
- [X] T030 创建 `src/contents/timelens.ts`（Plasmo 内容脚本入口，**`.ts` 而非 `.tsx`** → Plasmo MUST NOT 为其打包 React 运行时）：`export const config: PlasmoCSConfig = { matches: ['http://*/*', 'https://*/*'], run_at: 'document_idle' }`；编排逻辑从 `src/content/index.ts` 迁入；MUST 在启动前读取拒绝清单并**静默**决定是否激活；MUST NOT 依赖 `matches` 做运行时条件化（`config` 是构建期 AST 静态解析）
- [X] T031 把 `src/content/**` 的其余 7 个模块（`detector.ts` / `popup-host.ts` / `popup-render.ts` / `popup-content.ts` / `popup-drag.ts` / `popup-actions.ts` / `auto-dismiss.ts`）迁到 `src/content/**`（位置不变，逻辑逐字保留）；`src/content/index.ts` 删除（已并入 T030）
- [X] T032 把 `src/content/content.css` 的注入方式从 Vite 的 `import cssText from './content.css?inline'` 改为 Plasmo 的 `data-text:` 导入（`import cssText from "data-text:./content.css"`）；MUST 保留**闭合 shadow root**（`mode: 'closed'`）+ 宿主的 `all: initial` 隔离（`setProperty` 逐条设 `position:fixed` / `z-index:2147483647` 等 10 条 `!important`）；MUST NOT 引入 Tailwind / shadcn / Radix（内容脚本零 UI 库，契约约束 67）
- [X] T033 把 `src/batch/**` 迁为 `src/tabs/batch.tsx`（Plasmo 标签页约定）：保留 `App.tsx` 的会话状态**只在 React 内存**（MUST NOT 进 `chrome.storage` / `localStorage`）与「切换标签页不丢失粘贴内容」的行为；删除 `src/batch/index.html` / `main.tsx` / `App.tsx` / `batch.css` / `components/`（视觉重做见 Polish 阶段）
- [X] T034 更新 `src/shared/batch-page.ts`：`BATCH_PAGE_PATH` 改为 `'tabs/batch.html'`；`openBatchPage()` MUST 用 `chrome.tabs.create({ url, active: false })`（`active: true` 会激活新标签页 → 弹窗销毁 → JS 上下文销毁 → 回调永不触发，契约约束 59）

### 2D 基础测试

- [X] T035 [P] 创建 `tests/unit/format-parser.test.ts`：覆盖记号引擎的格式化（各记号）、解析（各记号）、未知记号明确报错、非法时区回退 `UTC`、AM/PM 手算结果（无 `U+202F`）、无时区信息按本地时区解析；MUST NOT 依赖进程 TZ（所有断言显式传 `timeZone`）
- [X] T036 [P] 创建 `tests/unit/timestamp-shape.test.ts`：覆盖形态识别（10 位 / 13 位 / 10 位+三位小数 / 非法）与「按形态格式化当前时刻」；MUST 保留 `tests/unit/timestamp.test.ts` 与 `timestamp-range.test.ts` **一字不改**且全部通过

**Checkpoint**: 纯逻辑层、存储层、Plasmo 入口、内容脚本全部就位且可单测 —— 用户故事实现可以开始

---

## Phase 3: User Story 1 - 把时间戳换算成各时区的当地时间 (Priority: P1) 🎯 MVP

**Goal**: 用户打开弹窗主页，在「Timestamp」方向输入时间戳，下方时区清单同时显示这个时刻在各个已配置时区的当地时间。

**Independent Test**: 点击扩展图标 → 输入框预填当前时间戳（10 位整数 + 三位小数）→ 粘贴 `1765900000`（10 位）→ 点刷新 → 输入框仍是 10 位整数形态 → 时区清单每行显示该时刻在对应时区的当地时间 → 点复制 → 剪贴板内容等于该行文本。

### Tests for User Story 1 ⚠️

> **NOTE: 先写测试并确认其失败，再实现**

- [X] T037 [P] [US1] 创建 `tests/unit/converter-input.test.ts`：覆盖「左模式预填形态 = 10 位整数 + 三位小数」「刷新后形态保持用户粘贴的形态（10 位 → 10 位、13 位 → 13 位、带小数 → 带小数）」「非法输入给出英文提示且不清空输入」
- [X] T038 [P] [US1] 创建 `tests/unit/timezone-row.test.ts`：覆盖时区行的两行结构（行 1 = 完整格式时区名 + 删除按钮、行 2 = 时间字符串 + 复制按钮）、第 1 行**没有**删除按钮、复制后图标变对勾并在约 2 秒后复原、删除为行内确认（`Delete this timezone?` + `Delete` / `Cancel`，MUST NOT 出现弹窗）

### Implementation for User Story 1

- [X] T039 [P] [US1] 创建 `src/components/TimezoneRow.tsx`：按 `contracts/popup-ui.md` §3.2（约束 19~26）实现时区行 —— 第 1 行 = 完整格式时区名（用 T021 的渲染函数，FR-037）+ 删除按钮；第 2 行 = 按用户所选格式渲染的时间字符串（`muted-foreground`）+ 复制按钮（`navigator.clipboard.writeText`，契约约束 61）；删除 MUST 为**行内确认**（原地替换该行操作区，MUST NOT 使用弹窗）；行 MUST 支持拖拽手柄 `GripVertical`（**仅手柄可发起拖拽**）；第 1 行 MUST NOT 渲染删除按钮
- [X] T040 [P] [US1] 创建 `src/components/ConverterInput.tsx`：输入框 + 刷新按钮（`RotateCw` 图标）；左模式预填当前时间戳（10 位 + 三位小数，FR-030）；用户粘贴后按 T016 的形态识别结果决定刷新时的形态（FR-031）；解析失败 MUST 显示**英文内联提示**且**不清空输入**（FR-034）；MUST NOT 依赖 `blur` / `focusout` 提交任何数据（契约约束 54）
- [X] T041 [US1] 创建 `src/components/ModeToggle.tsx`：分段切换控件（shadcn `ToggleGroup`），左 = `Timestamp`、右 = `Datetime`；当前选中的方向预填对应内容（FR-030 / FR-032）；**两个方向各自独立维护输入**，切换时 MUST NOT 把一个方向的内容带入另一个方向、也 MUST NOT 静默改写对方已输入的内容（FR-035）
- [X] T042 [US1] 创建 `src/components/TimezoneList.tsx`：弹性滚动区（`flex: 1 1 auto; min-height: 0; overflow-y: auto`），按 `contracts/popup-ui.md` §1.3 渲染 T039 的时区行；MUST 是弹窗内**唯一**的滚动容器（契约约束 9）
- [X] T043 [US1] 重写 `src/popup.tsx` 的主页部分：按 `contracts/popup-ui.md` §1.3 的四段式布局渲染 头部 / 输入区（T041 + T040）/ 清单区（T042）/ 底部；底部此阶段只放占位（组合框与格式下拉分别在 US3 / US4 阶段接入）；头部此阶段只放标题 + 站点开关占位（US5 阶段接入）
- [X] T044 [US1] 校验 `src/content/popup-content.ts` 的 `buildZoneRows` 在本轮**行为不变** —— 「格式在浮层创建时定格、时区清单是实时的」的刷新语义 MUST 保持（`shouldRefreshOnChange` 仍只认时区键）；页面内浮层的**显示格式**变更在 Polish 阶段 T080 统一处理

**Checkpoint**: 用户故事 1 可独立验收 —— 弹窗里能用时间戳换算出各时区当地时间并复制

---

## Phase 4: User Story 2 - 把一份日期时间换算成各时区的当地时间 (Priority: P1)

**Goal**: 用户粘贴一段日期时间（从日志或聊天里抄来的），TimeLens 把它解析成一个确定的时刻，在下方时区清单显示该时刻在各个已配置时区的当地时间 —— 与用时间戳换算的结果完全一致。

**Independent Test**: 主页切到 `Datetime` 方向 → 输入框预填当前 UTC 时刻的 ISO 表示 → 粘贴 `2026-12-16 16:13:20` → 下方清单各行显示该时刻在对应时区的当地时间；再用同一时刻的时间戳走一遍左模式 → 两份清单内容一致。

### Tests for User Story 2 ⚠️

- [X] T045 [P] [US2] 创建 `tests/unit/datetime-parse.test.ts`：覆盖「先按当前所选格式解析，失败后再按 ISO 解析」「两种都能解析时当前格式优先」「带 `Z` 或 UTC 偏移的 ISO 按其自带时区理解」「不带时区信息的按**浏览器本地时区**理解」「两种都解析失败返回 null」

### Implementation for User Story 2

- [X] T046 [US2] 扩展 `src/lib/format-parser.ts`：新增 **ISO 兜底解析**导出 —— 用 `Date.parse` + **严格校验**，MUST NOT 使用 `Date.parse` 的宽松回退（data-model.md §6 规则 12）；FR-033 要求「当前格式优先、ISO 兜底」的组合逻辑 MUST 落在同一处
- [X] T047 [US2] 扩展 `src/components/ConverterInput.tsx` 支持右方向：预填当前 **UTC** 时刻的 **ISO** 表示（FR-032）；用户粘贴后按 T045 的顺序解析；点击刷新时 MUST 保持用户所采用的那种格式（ISO 保持 ISO，自定义格式保持自定义格式，FR-033）；右方向 MUST **不展示、复制或以任何形式呈现 Unix 时间戳**（FR-035）
- [X] T048 [US2] 更新 `src/components/TimezoneRow.tsx`：时间字符串 MUST 按**用户当前所选的格式**渲染（FR-050）；右方向与左方向的渲染结果 MUST 完全一致（US2 验收场景 8）
- [X] T049 [US2] 更新 `src/popup.tsx`：模式切换时按 T041 的规则重填对应方向的输入；MUST NOT 在切换时把一个方向的内容带入另一个方向

**Checkpoint**: 用户故事 2 可独立验收 —— 能用日期时间换算出各时区当地时间，且与时间戳路径结果一致

---

## Phase 5: User Story 3 - 用搜索与拖拽维护自己的时区清单 (Priority: P1)

**Goal**: 用户能搜索并添加时区（多维关键词）、拖动调整顺序、行内删除、并一键复制结果；清单始终保留 1~3 条。

**Independent Test**: 主页 → 点开时区组合框 → 输入 `Beijing` → 下拉只剩一条扁平结果 → 选中 → 清单末尾出现该时区 → 重新打开组合框，Recent 分组里有它 → 拖动该行到首位 → 刷新页面后仍在首位。

### Tests for User Story 3 ⚠️

- [X] T050 [P] [US3] 扩展 `tests/unit/timezone.test.ts`（**保留**既有全部用例，MUST NOT 修改）：新增多维关键词用例 —— `China` / `Beijing` / `CST` / `+8` **均命中 `Asia/Shanghai`**；新增洲分组用例；既有「100ms 内返回」断言 MUST 继续通过（新增维度后仍达标）

### Implementation for User Story 3

- [X] T051 [US3] 扩展 `src/lib/timezone.ts` 的目录条目：新增 `country`（国家/地区）、`shortName`（CLDR 短名）、`abbreviations`（时区缩写静态表）、`continent`（由 IANA ID 首段得出，零额外数据）四个字段；**保持** `searchTimezones` 的签名与返回形状不变
- [X] T052 [US3] 扩展 `src/lib/timezone.ts` 的 `searchText` 组成：`[id, city, displayName, ...legacyIds, country, shortName, ...abbreviations, ...offsetTexts].join(' ').toLowerCase()`；`offsetTexts` MUST 同时包含 `+0800` / `GMT+8` / `UTC+08:00` 三种写法；MUST 保持线性扫描 + 现有排序（精确 ID > ID 前缀 > 城市前缀 > 显示名前缀 > 其余）+ 50 条上限，**MUST NOT** 引入倒排索引或 trie（原则八：419 条目录、实测 66ms，已在 100ms 预算内）
- [X] T053 [US3] 创建 `src/shared/recent-storage.ts`：`settings.recentTimezones` 的读写与规范化 —— 最多 3 条、按 `addedAt` 降序、同 ID 幂等（重复添加只更新 `addedAt`）；**与清单内容解耦**（用户从清单删除某时区后，它仍可能出现在 Recent）
- [X] T054 [US3] 创建 `src/components/TimezoneCombobox.tsx`：⚠️ v0.4.0 末轮：搜索面板改为**浮在入口上方**的一层（自绘的绝对定位容器，非 Radix Popover；宽度 = 触发器宽度，高度按「头部下边缘 → 入口上边缘」算，完全落在主页内且不遮住头部）；底部组合框（触发按钮左侧带 `+` 图标）；下拉 MUST 用 **Popover + Command**（MUST NOT 用 Radix `Select` —— 它强制 `RemoveScroll` 会改 `body` 并放大文档 `scrollWidth`，契约约束 28；MUST NOT 用原生 `<select>`，契约约束 29）；**向上弹出**（`side="top"`）+ `avoidCollisions` + `collisionPadding={8}`，高度 MUST 用 `max-height: var(--radix-popover-content-available-height)` + `overflow-y: auto`（契约约束 30）；下拉分组 MUST 为首组 `Recent`（最近 3 条）+ 其后按洲分组（FR-042）；输入搜索词时 MUST **隐藏 Recent 分组**并返回**扁平**结果，同一时区 MUST NOT 出现两次（FR-043）；已满 3 条时组合框 MUST **保留在原位但禁用**并给出上限提示，MUST NOT 移除入口（FR-046）　——　⚠️ v0.4.1 起**实现偏离**：浮层改为**卡片内嵌的搜索面板**（不再用 Popover），原因与取舍见 research.md D15-b（搜索框必须可见 + 浮层在 400×600 视口被裁切 35px）
- [X] T055 [US3] 创建 `src/components/use-reorder.ts`：基于 **pointer events**（`pointerdown` / `setPointerCapture` / `pointermove` / `pointerup`）的拖拽排序 hook —— MUST NOT 使用 HTML5 `dragstart`（弹窗内会进入浏览器进程的系统级拖拽循环，pointer 离开弹窗即触发销毁，契约约束 26 / research.md D7）；MUST 提供键盘等价路径（手柄聚焦后 `↑`/`↓` 移动，契约约束 53）；手柄 MUST 设 `touch-none`，列表 MUST 设 `select-none`
- [X] T056 [US3] 扩展 `src/components/TimezoneRow.tsx` 接入 T055：仅左侧 `GripVertical` 手柄可发起拖拽；拖拽中的行降低透明度并轻微放大；松手后 MUST 把新顺序写回 `settings.timezones`（`order` 压紧为 `0..n-1`）
- [X] T057 [US3] 扩展 `src/components/TimezoneList.tsx` 接入 T054 的组合框（清单底部）；清单 MUST 保持 1~5 条（`MAX_TIMEZONES = 5`），删除到只剩 1 条时 MUST NOT 再提供删除按钮
- [X] T058 [US3] 更新 `src/popup.tsx`：底部接入 T054 + T057；MUST NOT 出现横向滚动；头部 / 输入区 / 底部 MUST `flex-shrink: 0`，清单区 MUST `flex: 1 1 auto; min-height: 0; overflow-y: auto`　——　⚠️ v0.4.0 末轮：**格式下拉移进时区卡片**（头部工具条），搜索面板改为**浮在入口上方**（组合框根节点 `relative` 作定位基准），添加入口回到清单**下方**；时区名去掉「可读地名」、输入框字改 12px、删除图标改垃圾桶、行内操作收成行尾一列、格式列表编辑图标对齐、删除确认统一到同一行、编辑入口改为点名称；取舍见 research.md D25 / D26 / D27 / D28 / D29 / D30 / D31 / D32 / D33 / D34；2026-12-21 用户反馈轮：**上限 3 → 5**、上限提示改为**常驻可见**、新增**格式记号帮助浮窗**、画布补限高（修文档级滚动）；取舍见 research.md D35 / D36 / D37 / D38

**Checkpoint**: 用户故事 3 可独立验收 —— 时区清单可搜索、可添加、可拖动排序、可行内删除、可复制

---

## Phase 6: User Story 4 - 用自维护的格式串统一全站的日期时间呈现 (Priority: P2)

**Goal**: 用户在设置里维护一份自己的日期时间格式列表（可增删改、可拖动排序、有实时预览），并在主页用它渲染所有时间。

**Independent Test**: 设置页 → 点列表底部加号 → 新行进入编辑态 → 填名称与格式串 → 实时预览显示当前时间的渲染结果 → 保存 → 主页格式下拉里出现该条且为默认 → 时区清单每行按新格式渲染。

### Tests for User Story 4 ⚠️

- [X] T059 [P] [US4] 创建 `tests/unit/format-list-storage.test.ts`：覆盖 `settings.dateTimeFormats` 的规范化 —— 丢弃缺 `name`/`pattern` 的项、丢弃 `pattern` 不可解析的项、丢弃 `name` 为空的项、丢弃重复 `id`（保留首条）、`order` 压紧、**不足 1 条时回退到内置默认项**（`YYYY-MM-DD HH:mm:ss`）
- [X] T060 [P] [US4] 创建 `tests/unit/site-format-storage.test.ts`：覆盖 `settings.siteFormat` —— 目标格式不存在时视为未设置并**删除该记录**、空对象即未设置、不同站点的选择相互独立

### Implementation for User Story 4

- [X] T061 [US4] 创建 `src/shared/format-storage.ts`：`settings.dateTimeFormats` 的 CRUD 与规范化 —— MUST 保留**至少 1 条**、MUST 保留**至少 1 条**（FR-019：列表第一项无删除按钮）、`name` 非空且 ≤ 60 字符、`pattern` 非空且 MUST 可被 T017 的记号引擎解析（否则拒绝保存并给英文提示，FR-025）；`order` 写回时压紧为 `0..n-1`；数量**不设上限**
- [X] T062 [US4] 创建 `src/shared/site-format-storage.ts`：`settings.siteFormat` 的读写 —— key 为 origin、value 为 `DateTimeFormatItem.id`；MUST NOT 进入同步范围（仅本地，data-model.md §2.4）
- [X] T063 [US4] 创建 `src/components/FormatEditor.tsx`：格式项的**原地编辑态**（⚠️ v0.4.0 末轮：编辑带**只有两行** —— 两个输入框一行、预览 + 按钮一行） —— 名称输入框 + 格式串输入框 + **实时预览**（用当前时间渲染，MUST 随输入即时更新，FR-022）+ `Save` + `Cancel`；保存前 MUST 校验名称非空且格式串可解析；`Cancel` MUST 回到修改前的内容；MUST NOT 改变该项在列表中的位置（FR-021）
- [X] T064 [US4] 创建 `src/components/FormatList.tsx`：格式列表 —— 每项两行结构（⚠️ v0.4.0 末轮：第 1 行 = **名称 + 格式串** + 编辑 + 删除，第 2 行 = **预览**；转弯箭头 `↳` 已去掉）；删除 MUST 为**行内确认**（MUST NOT 使用弹窗，FR-020）；列表**第一项 MUST NOT 渲染删除按钮**；底部 MUST 有 `+` 按钮，点击后在**末尾**新增一项并**直接进入编辑态**（FR-024）；MUST 支持拖动排序且顺序被持久化（FR-023）；列表 MUST NOT 固定高度，超出时在设置视图内部滚动（原型冲突表 #17）
- [X] T065 [US4] 创建 `src/components/FormatCombobox.tsx`：主页的「日期时间格式」下拉（⚠️ v0.4.0 末轮：改为**时区卡片的头部工具条**，标着 `Format`，下拉向下展开） —— MUST 用 Popover + Command 且**支持搜索**（FR-047）；默认 MUST 显示列表中的**第一项**；新增、编辑或删除格式后 MUST **立即反映最新列表**，MUST NOT 需要重启扩展（FR-026）；选中后 MUST 为**当前站点**记住该选择（写 `settings.siteFormat`），下次在同一站点 MUST 继续使用（FR-048）；不同站点的选择 MUST 相互独立（FR-049）；若记忆的格式已被删除 MUST 回退到第一项（FR-051）
- [X] T066 [US4] 创建 `src/components/SettingsView.tsx`：设置视图 —— MUST 在**同一弹窗内整体覆盖主页**、MUST NOT 新开标签页（FR-016）；含两个区块：`Date & time format`（T064）与 `Auto-dismiss duration`；区块标题 MUST 为**英文**且 14px Bold（FR-002 / 契约约束 38）；顶部 MUST 有返回主页的 `ArrowLeft` 按钮
- [X] T067 [US4] 创建 `src/components/AutoDismissSlider.tsx`：时长滑块 —— MUST 用 shadcn `Slider`，右侧 MUST **显示当前值**（如 `5s`），范围 `[3000, 30000]` 毫秒（**上限 30 秒**，FR-028），调整 MUST **即时生效**、MUST NOT 需要额外的保存动作（FR-027）
- [X] T068 [US4] 更新 `src/popup.tsx`：顶部加设置入口按钮（`Cog` 图标）；点击后 MUST 在同一弹窗内切换到 T066 的设置视图；底部接入 T065 的格式下拉；时区清单每行的时间字符串 MUST 按用户当前所选的格式渲染（FR-050）

**Checkpoint**: 用户故事 4 可独立验收 —— 能维护自己的格式列表并在主页生效

---

## Phase 7: User Story 5 - 默认全站生效，按需一键关停 (Priority: P2)

**Goal**: 扩展在所有网站上默认生效；用户能逐站点关停，关停状态跨设备保持一致，且界面上不展示任何「被关闭站点清单」。

**Independent Test**: 任意网站 → 主页顶部开关处于开启态 → 拨到关闭 → 回到该网站双击时间戳 → 无浮层 → 在另一台**已登录同一浏览器账号**的设备上打开主页 → 该站点开关仍为关闭。

### Tests for User Story 5 ⚠️

- [X] T069 [P] [US5] 创建 `tests/unit/site-storage.test.ts`：覆盖 `disabledSites.mirror` 与 `disabledSite:<origin>` 的读写 —— origin 格式校验（`^[a-z][a-z0-9+.-]*:\/\/[^/?#\s]+$`）、幂等、**重新开启即删除键**（MUST NOT 写 `false`）、本地镜像与 sync 合并时 **sync 优先**、同步写入失败 MUST NOT 抛错中断 UI
- [X] T070 [P] [US5] 创建 `tests/unit/site-state.test.ts`：覆盖站点启用判定 —— 「不在拒绝清单里 = 已启用」「在拒绝清单里 = 已关闭」；MUST NOT 依赖 `chrome.permissions`

### Implementation for User Story 5

- [X] T071 [US5] 创建 `src/shared/site-storage.ts`：`disabledSites.mirror`（local）与 `disabledSite:<origin>`（sync）的读写 —— 本地镜像 MUST **先写**且本地效果 MUST **立即生效**；sync MUST 与本地写入在**同一次用户操作内**发起；删除 MUST 同时作用于两个介质；MUST **按站点独立键**存放，MUST NOT 用单个数组项（避免冲突整体覆盖，research.md D9）
- [X] T072 [US5] 创建 `src/components/SiteSwitch.tsx`：主页头部的站点开关 —— MUST 反映**当前站点（origin）**的启用状态；**旁 MUST 显示当前站点的域名**（不含协议、端口与路径），使用户明确开关的作用对象（FR-007）；hover MUST 出现提示，且提示内容 MUST 说明**悬停后将执行的动作**（当前为开启态 → `Enable on this page`；当前为关闭态 → `Disable on this page`，FR-008）
- [X] T073 [US5] 更新 `src/popup.tsx`：头部接入 T072；`chrome://` 等**不匹配** `host_permissions` 的标签页 MUST 显示「本站点不支持站点开关」且**不渲染**开关，MUST NOT 报错（FR-057）；`tab.url` 在无权限时是 `undefined`（**不抛错**），MUST 优雅处理
- [X] T074 [US5] 更新 `src/contents/timelens.ts`：启动前读取拒绝清单 —— 未被关闭则启动探测器；被关闭则**静默不激活**（MUST NOT 显示任何 UI）；MUST NOT 依赖 `matches` 做运行时条件化
- [X] T075 [US5] 更新 `src/contents/timelens.ts`（T030 创建）：订阅 `TL_MESSAGES.SITE_DISABLED` —— 站点被关闭时 MUST 立即停止探测器与浮层（MUST 走消息通道通知已注入的内容脚本，MUST NOT 依赖重新加载页面）
- [X] T076 [US5] 更新 `src/background/actions.ts` 的站点开关逻辑：MUST NOT 再调用 `chrome.permissions.remove`（全站权限是声明式的，不存在单站点授权）；**工具栏徽标已于 v0.4.0 移除**（站点状态只由弹窗里的开关表达，升级时清一次旧徽标）
- [X] T077 [US5] 删除 `src/background/site-permissions.ts`：`requestSitePermission` / `revokeSitePermission` / `hasSitePermission` / `registerSiteContentScript` / `unregisterSiteContentScript` / `injectContentScript` / `syncEnabledSitesWithPermissions` **全部作废**（声明式内容脚本取代）；MUST NOT 再出现 `chrome.permissions.request` 调用
- [X] T078 [US5] 更新 `src/shared/messages.ts` 与 `src/background/actions.ts`：接入 T071 的存储与 T069 的判定；`TL_MESSAGES` 的既有类型 MUST NOT 破坏

**Checkpoint**: 用户故事 5 可独立验收 —— 默认全站生效、可逐站点关停、关停状态跨设备一致

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: 跨故事的收尾：批量转换页视觉统一、页面内浮层格式统一、验证与发布

- [X] T079 [P] 创建 `src/tabs/batch.tsx` 的视觉重做：按 shadcn/ui + 同一套令牌 + 英文文案重做批量转换页的 UI（FR-055 要求「按新视觉语言重做」）；MUST **保留** `src/lib/jmespath-batch.ts` 的解析与提取规则不变、**保留**会话状态只在 React 内存、**保留**「切换标签页不丢失粘贴内容」的行为；错误 MUST 继续以**英文内联提示**呈现，MUST NOT 使用 `alert()` / `confirm()`
- [X] T080 [P] 更新 `src/content/popup-render.ts` 与 `src/content/content.css`：页面内浮层的时区行 MUST 使用与主页**完全一致的完整格式**（`UTC 偏移 + IANA 标识 + 可读地名`），MUST NOT 继续使用 v0.3.0 的「日期时间 + UTC 偏移 + 时区 ID」三段式（FR-052）；浮层 MUST 保持在视口内且**不遮挡**被双击的原始文本；MUST 保留既有的拖动 / 固定 / 复制 / 自动消失行为
- [X] T081 更新 `src/content/content.css` 的字号层级：页面内浮层的日期时间与偏移 MUST 用 14px 正常样式、UTC 偏移与 IANA 标识 MUST 用较小字号（12px）与较淡颜色（章程 v1.4.0「附加约束 · 日期时间格式」）
- [X] T082 更新 `src/shared/storage.ts` 的 `formatUtcOffset` 调用链：`src/content/popup-content.ts` 的 `buildZoneRows` MUST 保持「格式在弹窗创建时定格、时区清单是实时的」的刷新语义（`shouldRefreshOnChange` 只认时区键）
- [X] T083 [P] 更新 `README.md` 与扩展描述：全部改为英文；说明「默认在所有网站生效 + 可按站点关停」与权限用途（章程 v1.4.0「附加约束 · 权限」要求在扩展设置中解释权限用途）
- [X] T084 更新 `CHANGELOG.md`：新增 v0.4.0 段落，记录用户可见变更 —— 全新英文界面、Plasmo + shadcn/ui 底座、双向转换器、时区清单、用户自维护格式列表、站点默认启用与跨设备同步
- [X] T085 运行 `quickstart.md` §1 的静态门禁：`pnpm typecheck`（0 errors）、`pnpm lint`（0 warnings）、`pnpm format:check`、`pnpm test`（全部通过）、`pnpm build`、`pnpm package`；MUST NOT 提交 `build/` 与 `*.zip` 产物
  - `pnpm typecheck` 0 errors · `pnpm lint` 0 warnings · `pnpm format:check` 通过 · `pnpm test` 417 passed（27 个文件）· `pnpm build` 成功 · `pnpm package` 成功（zip 0.39 MB）。
- [X] T086 运行 `quickstart.md` §2 的浏览器验证：加载 `build/chrome-mv3-prod/` → 确认安装权限提示为「读取和更改您在所有网站上的所有数据」（**与 2026-12-20 的用户批准一致**，不一致 MUST 停下并报告）→ 确认弹窗宽度 400px、文档滚动高度 ≤ 600px（契约约束 5）
  - Chrome 158（headless=new）+ CDP 加载 `build/chrome-mv3-prod/`：清单 `permissions=["storage"]`、`host_permissions=["http://*/*","https://*/*"]`、内容脚本 `matches` 与 `exclude_matches`（Chrome 应用商店）齐备。
  - 实测弹窗 `documentElement` 宽 **400px**、文档滚动高度 **469px**（≤ 600）。
  - 全站访问安装提示由清单推导（research.md D12-b）：`effective_hosts` 覆盖全部 URL → Chrome 显示「Read and change all your data on all websites」，与 2026-12-20 的用户批准一致。
- [X] T087 运行 `quickstart.md` §3~§8 的功能验证：双向转换器（3 种时间戳形态 + 2 种日期时间格式 + 无时区信息按本地时区）、时区清单（4 个多维关键词 + Recent + 洲分组 + 拖动 + 行内删除 + 满额禁用）、设置视图（格式列表增删改排序 + 滑块 + 站点格式记忆）、站点开关与跨设备同步（**需两台已登录同一浏览器账号的设备**）、页面内浮层完整格式、深浅色与键盘可达性
  - 浏览器实测：时间戳 ↔ 日期时间双向转换结果一致（`2026-12-16 16:13:20` → 上海 `16:13:20` / 纽约 `03:13:20`）。
  - 时区检索「Beijing」命中且搜索态为扁平结果；下拉按洲分组；行内删除出现 `Delete this timezone?` 确认。
  - 设置视图：新增格式 `MM/DD/YYYY hh:mm A` 实时预览 `12/21/2026 07:35 AM`，并**立即**出现在主页格式下拉（无需重启）。
  - 站点开关：关停后页面内浮层立即消失、拒绝清单写入本地镜像与 `disabledSite:<origin>` 同步键；重新启用后**同一页面**恢复工作（修复了两个只在真实浏览器里暴露的缺陷，research.md D13-n / D13-o）。
  - 页面内浮层为完整格式 `(UTC+08:00) Asia/Shanghai - Beijing, Shanghai`；浅色 / 深色令牌均已截图核对。
  - ⚠️ **跨设备同步**（同一浏览器账号的两台设备）无法在本环境验证，保留为人工验收项。
- [X] T088 验证 `quickstart.md` §2.1 的权限提示与 §6 的剪贴板：复制 MUST 在**未声明 `clipboardWrite`** 的前提下可用（依赖 Chrome 的历史兼容行为，契约约束 62）；若失败 MUST 停下并按章程原则九单独确认是否加权限
  - 扩展页内点击复制按钮，`navigator.clipboard.writeText` 在**未声明 `clipboardWrite`** 的前提下成功写入行文本。
- [X] T089 更新 `.specify/feature.json` 指向本特性目录（如尚未指向）；确认 `specs/004-plasmo-ui-rebuild/` 下的 `plan.md` / `research.md` / `data-model.md` / `quickstart.md` / `contracts/` 与实现一致，任何实现期的偏离 MUST 回写进 `research.md` 的决策条目
  - `.specify/feature.json` 已指向 `specs/004-plasmo-ui-rebuild`（无需改动）。
  - 实现期偏离已回写 research.md 的 **D13-a ~ D13-p**（含 tsconfig `extends`、json-sourcemap 补丁、`engines.browsers`、内容脚本唤醒、清单覆写语义、记号别名等）。

**Checkpoint**: 全部 5 条用户故事 + 跨故事收尾完成，扩展可发布

---

## Phase 9: 用户反馈轮（2026-12-25）：时区上限 5 → 4；Date & Time 改用日期时间选择控件 + 输入时区选择器

**Purpose**: 落实用户本轮的两条要求：

1. **时区上限由 5 收到 4**（章程 v1.5.0 → v1.6.0，附加约束同步修订）；
2. **Date & Time 输入框改成「日期时间选择控件」**（原生 `<input type="datetime-local">`，
   与 openreplay 的 timestamp converter 一致：左侧分段可单独键入年月日时分秒，
   右侧自带日历+时钟图标点开即选），**并在输入框右边放一个时区选择框**
   （复用现有 `TimezoneCombobox` 的搜索面板机制，候选为全部 419 个 IANA 时区、
   可搜索；选择结果记入本地存储 `settings.inputTimezone`，默认浏览器本地时区）。

**用户已确认（2026-12-25）**：① 控件形态 = 原生 `datetime-local`（可分段键入 + 控件选择）；
② 时区选择框 = 复用现有 `TimezoneCombobox`；③ 候选范围 = 全部 419 个 IANA 时区（可搜索）；
④ 选择结果 = 记住（存本地）。

**⚠️ 影响面**：Date & Time 方向的**输入**语义由「按用户格式串解析的文本」改为
「**所选时区下的墙上时间**」——FR-032 / FR-033 MUST 随之改写；格式串列表**仍然**
决定时区清单的**输出**渲染（FR-036 不变）。Unix Time 方向完全不受影响。

### 9A 规格与契约同步

- [X] T090 更新 `specs/004-plasmo-ui-rebuild/spec.md`：① 时区数量上限 5 → 4（对比表 L27、澄清记录 L117、章程偏离表 L174）；② FR-032 改为「预填**所选输入时区**下的当前时刻」；③ FR-033 改为「输入框里的墙上时间 MUST 按**所选输入时区**理解」；④ 新增 FR-062 ~ FR-065（输入时区选择器：位置 / 候选 / 持久化 / 默认值）；⑤ 需求索引表 L47~48 更新
- [X] T091 更新 `contracts/popup-ui.md`：§3.1 结构图（输入卡片）+ 约束 39 / 39-a（5 → 4）+ 新增约束 63 ~ 67（日期时间控件、输入时区选择器）
- [X] T092 更新 `specs/004-plasmo-ui-rebuild/data-model.md`：时区清单 1–5 → 1–4；新增存储键 `settings.inputTimezone` 与其规范化规则
- [X] T093 更新 `specs/004-plasmo-ui-rebuild/research.md`：新增 **D39**（上限 5 → 4）与 **D40**（日期时间选择控件 + 输入时区选择器的取舍）
- [X] T094 更新 `.specify/memory/constitution.md`：「附加约束 · 时区配置」的「最多 5 个」→ 「最多 **4** 个」；版本 v1.5.0 → **v1.6.0**；最后修订日期更新；**提交前 MUST 移除**顶部的同步影响报告

### 9B 实现

- [X] T095 [P] 更新 `src/shared/constants.ts`：`MAX_TIMEZONES` 由 `5` 改为 `4`（唯一真源）；新增 `STORAGE_KEY_INPUT_TIMEZONE = 'settings.inputTimezone'`
- [X] T096 [P] 更新 `src/lib/format-parser.ts`：新增 `wallTimeToEpochMsInZone(parts, timezoneId)`（**显式时区**的墙上时间 → epochMs）；新增 `parseDateTimeLocalInput(text, timezoneId)`（解析 `YYYY-MM-DDTHH:mm(:ss)`）与 `formatDateTimeLocalValue(epochMs, timezoneId)`（生成同一形态）；⚠️ DST 纠偏 MUST 与**浏览器一致** —— 实测原「两遍纠偏」在**重复的小时**上取到较晚的那个，与 Chrome/V8 不符 → 改为「±24h 探测 + 墙钟匹配 + 取较早者」（2468 个样本零差异，research.md D41）
- [X] T097 [P] 创建 `src/shared/input-timezone-storage.ts`：`getInputTimezone()`（读不到 / 非法 → 浏览器本地时区）与 `setInputTimezone(timezoneId)`（写入前校验 IANA 合法性，写入失败抛错）
- [X] T098 抽出 `src/components/TimezonePanel.tsx`：把 `TimezoneCombobox` 的搜索面板（Recent + 洲分组 + 多维搜索 + UTC 偏移 + 已添加对勾）拆成**可复用**组件；`TimezoneCombobox` 改为复用它且**行为不变**；同文件新增 `TimezoneSelect`（紧凑触发器 + **向下**展开的面板）
- [X] T099 更新 `src/components/ConverterInput.tsx`：Date & Time 方向 MUST 渲染原生 `<input type="datetime-local" step="1">`（分段可键入 + 自带选择器），其**右侧**接入 `TimezoneSelect`；刷新键仍留在输入框内部（但 MUST NOT 压住原生选择器图标）；Unix Time 方向 MUST **一字不改**
- [X] T100 更新 `src/popup.tsx`：启动时读取输入时区并预填；Date & Time 输入变更 → 按**所选输入时区**解析成 epochMs（空值 → 不报错、不改动当前时刻）；刷新 → 回填所选时区的当前时刻；切换输入时区 → **同一墙上时间**按新时区重新解释 + 持久化
- [X] T101 测试：新增 `tests/unit/datetime-local-input.test.ts`（纯逻辑）与 `tests/unit/timezone-select.test.ts`（组件）；更新 `tests/unit/storage.test.ts`、`tests/unit/timezone-actions.test.ts`（上限 4）、`tests/unit/converter-input-component.test.ts`
- [X] T102 验证：`pnpm typecheck`（0 errors）、`pnpm lint`（0 warnings）、`pnpm test`（全部通过）、`pnpm build`（成功）
  - `pnpm typecheck` 0 errors · `pnpm lint` 0 warnings · `pnpm format:check` 通过 · `pnpm test` **540 passed（38 个文件）** · `pnpm build` 成功。
  - 浏览器实测（Chrome 158 headless + CDP 装载 `build/chrome-mv3-prod/`）：日期时间输入框 x=21 宽 204、刷新键距输入框右缘 **32px**（**不压**原生选择器图标）、时区选择框 x=231..379；时区浮层 119..379 × 177..346 **完整落在画布内**（高度按可用空间限高）。
  - 功能实测：墙上时间 `2026-12-16 16:13:20` 在 Asia/Shanghai 下显示 `2026-12-16 16:13:20`；切到 America/New_York 后**墙上时间不变**、Shanghai 变成 `2026-12-17 05:13:20`（+13h）；刷新回填所选时区的当前时刻；选中的时区写入 `settings.inputTimezone`。
- [X] T103 缺陷修复（用户反馈「刷新按钮和控件按钮重叠了」）：**隐藏 UA 自绘的原生日历图标**（`::-webkit-calendar-picker-indicator`，位置随平台变，写死偏移迟早会压上 —— 无头 Chrome 量到 14~24px、真机是 23~33px），改由**自建**的日历图标按钮调 `showPicker()` 打开同一个原生选择器；两个按钮各占 24px 槽位（刷新键 `right-1`、日历键 `right-7`），输入框留 `pr-14`；同步契约约束 72 与 research.md D42
  - 复现 → 定位 → 修复 → 验证均按章程原则十走完（用户已确认复现结果与修复方案）。
  - 有头 Chrome 159 实测：原生日历图标**已消失**；自建日历键 173~197、刷新键 197~221，**零重叠**；点日历键 `showPicker()` 未抛错。
  - `pnpm typecheck` 0 errors · `pnpm lint` 0 warnings · `pnpm format:check` 通过 · `pnpm test` **542 passed（38 个文件）** · `pnpm build` 成功。

- [X] T104 用户调整（2026-12-25）：**交换时区选择框与输入框的位置** —— 时区选择框挪到输入框**左边**；浮层相应改为**左对齐**于触发器（触发器在输入行左端）；同步 spec.md FR-062、契约约束 69 / 71 与 §3.1 结构图、research.md D40、CHANGELOG
  - 实测（有头 Chrome 159）：时区框 x=21..169、输入框 x=175..379、浮层 21..281 × 177..346 **完整落在画布内**，无元素越出 400px。
  - `pnpm typecheck` 0 errors · `pnpm lint` 0 warnings · `pnpm format:check` 通过 · `pnpm test` **542 passed（38 个文件）** · `pnpm build` 成功。

- [X] T105 用户反馈轮（2026-12-25）：**输入框改成草稿 + 应用键（→）** —— 打字 MUST NOT 立刻改清单；点「→」才提交；刷新键与换输入时区立即生效；两个方向都有该键；有未应用改动时按钮点亮
  - 实现：`ConverterInput`（新增 `onApply` / `pending` 与 `→` 按钮）、`popup.tsx`（草稿 / 已提交快照 / `handleApply`）、契约约束 74~76、spec.md FR-066。
  - 实测（有头 Chrome 159）：Unix Time 打字 → 清单**不变**、「→」点亮；点「→」→ 清单变成 `2024-01-08 12:00:00`、按钮熄灭；点刷新 → 立即回到当前时刻。Date & Time 同理（`2024-01-08T04:00:00` → 上海 `2024-01-08 12:00:00`）。
  - 单测：`tests/unit/popup-apply-flow.test.ts`（打字不改清单 / 点应用才改 / 刷新立即生效）、`converter-input-component.test.ts`（应用键在输入框**后面**、调 `onApply`、点亮样式）。
- [X] T106 用户反馈轮（2026-12-25）：**时区选择框的浮层改成整行宽**（与下方「添加时区」的浮层左右对齐）+ 触发器 148→136px + 输入框内两个小按钮 24→20px（保住日期时间文字的可用宽度 136px）
  - 实测（有头 Chrome 159）：输入时区浮层 21~379、添加时区浮层 21~379 —— **完全对齐**；触发器 21~157（136px）、输入框 161~351（190px）、应用键 355~379（24px）、日历键 307~327 / 刷新键 327~347（各 20px，首尾相接不重叠）；画布内无元素越界。
  - 宽度取舍见 research.md D43（原生日期时间控件的显示宽度随语言而变，英文格式约 145px）。
- [X] T107 用户反馈轮（2026-12-25）：**两个时区选择框共用 Recent** —— 输入时区选择器里的选择也记进 `settings.recentTimezones`；面板订阅 `chrome.storage.onChanged`，一边改另一边实时更新
  - 实现：`TimezonePanel`（订阅存储变更）、`popup.tsx`（`handleTimezoneChange` 记 Recent）、data-model.md §2.3、契约约束 78、spec.md FR-068。
  - 实测（有头 Chrome 159）：在输入时区选择器里选 Asia/Tokyo → 「添加时区」的浮层里出现 Recent 组且含 Asia/Tokyo ✓。
  - 单测：`tests/unit/timezone-recent-sharing.test.ts`（两个方向各一条 + 同一份数据）。
- [X] T108 顺带修掉的竞态：启动时读到的存储可能比用户操作更晚回来 → 无脑回填会把用户刚选的时区 / 刚输入的时刻**静默改写** → 加「用户动过输入区」的闸门（`inputTouchedRef`），动过就不回填
  - 验证时才发现的坑：`Extensions.loadUnpacked` 把扩展装进**用户的默认 profile** → 上一轮的存储会影响下一轮 → 验证脚本改为先 `chrome.storage.local.clear()` 再重载页面。
- [X] T109 验证：`pnpm typecheck`（0 errors）、`pnpm lint`（0 warnings）、`pnpm format:check`（通过）、`pnpm test`（**554 passed / 40 个文件**）、`pnpm build`（成功）
  - 浏览器实测（Chrome 159，浅色 + 深色）：布局、浮层整行宽、待应用按钮点亮、Recent 跨选择框实时同步，均已核对。

- [X] T110 缺陷修复（用户反馈「两个时区选择框的 recent 值没有共用了，我在上面加了以后，下面看不到」）：下面那个浮层曾把**已在清单里**的 Recent 条目藏掉（旧规则：Recent 只收不在清单里的）→ 改为展示**全部**共享条目（清单里已有的带对勾、不可再选），洲分组照旧 → 同一时区在浏览态可能出现两次（**用户拍板：允许重复**）；`Recent` 组改用带前缀的 cmdk `value`，避免同值条目**一起高亮**
  - 按章程原则十走完五步：复现（3 个场景的实测数据）→ 用户确认复现 → 定位到 `recentItems` 的过滤 → 用户确认原因 → 用户选定方案（允许重复）→ 实施 → 验证。
  - 实测（有头 Chrome 159）：上面选 `Asia/Shanghai` → 下面浮层的 Recent 组出现它（带 ✓、不可再选）；上面选 `Europe/Berlin`（清单里没有、且落在洲分组前 12 条里）→ Recent 与洲分组各一条，**悬停只有一条高亮**。
  - 单测：`tests/unit/timezone-recent-sharing.test.ts` 新增「清单里已有的时区 MUST 也出现在 Recent 组、带对勾且不可再选」。
  - 同步契约约束 36 / 78、spec.md FR-068、data-model.md §2.3、research.md D44。

- [X] T111 用户反馈轮（2026-12-25）：**上面的时区选择框也用同一套「置灰 + 打勾」** —— 上面浮层里把**当前选中的输入时区**置灰 + 打勾（与下面「已在清单里」的标记同一套外观）；清单里的其它时区照常可选（输入时区与清单仍相互独立）；对勾的无障碍名称区分 `Already added` / `Currently selected`
  - 实现：`TimezonePanel` 新增 `currentId` 属性；`TimezoneSelect` 传当前值。
  - 实测（有头 Chrome 159）：当前项 `Asia/Shanghai` → 置灰（文字色 rgb(112,112,112)）+ 对勾 + 不可选；其它候选 `Asia/Tokyo` → 正常可选；换成 Asia/Tokyo 后标记跟着走，旧的 Asia/Shanghai 恢复可选。
  - 单测：`tests/unit/timezone-select.test.ts` 新增 2 条（当前项 MUST 置灰 + 打勾 / 其它候选 MUST 照常可选）；原「选中 → 回调 + 面板收起」用例改选另一个时区（选当前项现在本就是无意义动作）。
  - 同步契约约束 79、spec.md FR-062、research.md D45。

- [X] T112 用户反馈轮（2026-12-26）：**时间戳输入框里的「位数计数器 + 说明」** —— 常驻显示当前输入的位数；位数 = **小数点前的数字个数**（用户拍板）；绿 = 10 或 13；黄 = 9 / 11 / 12 / 13；红 = ≤8、≥14 或混入非数字字符；空 = 灰
  - 实现：`converter-actions.ts` 新增纯函数 `describeTimestampDigits()`（无 React 依赖，可直接单测）与说明文案表 `TIMESTAMP_DIGIT_NOTES`；`ConverterInput.tsx` 在 Unix Time 方向的输入框**内部**渲染一条**固定的状态列**（`left-[126px]`）：数字（带颜色）+ 说明文字。
  - ⚠️ 位置**固定**（用户反馈：「统计数字和说明文字的位置应该是固定的，不要随着输入数字的改变而左右移动」）。早先那版用「透明镜像量出文字宽度」让计数器跟着文字跑 → 被否掉。状态列用**不透明背景**，且输入框的文字被 `pr-[calc(100%_-_113px)]` 限制在离左边 112px 以内 → 文字 MUST NOT 滑到状态列底下（否则那截会被背景挡住，像凭空消失）。
  - ⚠️ 状态列 MUST `inset-y-px`（缩进 1px）—— 否则它的不透明背景会**盖住输入框的上下边框**（那截边框会变成白的，输入框看着像断了一截；用户反馈：「原先输入框的边框有一部分变成白色的了」）。背景与输入框同一个色（`bg-background`）→ 看不见接缝，像是**嵌在**输入框里。
  - ⚠️ 「绿」MUST 与 `parseTimestamp` 认得的形态**一致** —— 说绿却解析失败比没有计数器更让人困惑（`13 位 + 小数` 引擎不认 → 归黄，不归绿）。
  - ⚠️ 说明 MUST 按**形态**分别给（用户反馈：「如果是 13 位加小数的话，这个提示就没法匹配上，因为按照提示，13 位加小数也是正确的」）。形态与说明一一对应：`10/13 位整数`、`10 位 + 小数` → `digits — 10 or 13 is correct`；`13 位 + 小数` → `digits — no fraction after 13`（引擎不认：小数毫秒部分只属于**秒级**）；`9/11/12 位` → `digits — use 10 or 13 digits`；含非数字字符 → `digits — numbers only`；`10 位 + 小数没写完` → `digits — finish the fraction`。**说明永远不与数字矛盾**（不会出现「数字写着 13、说明却说『用 10 或 13 位』」）。
  - 实测（有头 Chrome 159，浅色 + 深色）：`1765900000` → 10 绿（rgb(5,150,105)）；`1765900000.123` → 10 绿；`1765900000000` → 13 绿；`1765900000000.123` → 13 黄（rgb(217,119,6)）+「no fraction after 13」；`176590000` → 9 黄 +「use 10 or 13 digits」；`1765900` → 7 红（rgb(239,68,68)）；空 → 灰。**数字左边缘恒为离输入框左边 130px**（换任何输入都不动）；说明文字均未被截断；状态列上下各缩进 1px（边框完整）。
  - 单测：`tests/unit/timestamp-digit-counter.test.ts`（新增，11 条）—— 计数规则、四档配色、提示语、与解析器的一致性、位置固定、画在输入框内部。
  - 同步契约约束 80 / 81、spec.md FR-069。
- [X] T113 用户反馈轮（2026-12-26）：**格式串里英文记号与中文汉字之间的间距** —— 汉字是全角、两侧**零边距**（实测：10px 字号下汉字两侧只有 ≈0.07em ≈ 0.7px 的自然留白，而等宽英文之间有整整 0.6em）→ 显示处把汉字**单独渲染**并给两侧留出余量
  - 实现：新增 `src/lib/mixed-script.ts`（纯逻辑：`splitByScript()` / `isCjkCharacter()`）与 `src/components/MixedScriptText.tsx`（`padding-inline: 0.26em` + `letter-spacing: 0.06em`）。接入处：格式列表的**格式串**与**预览**、格式编辑器的**预览**、帮助浮窗的**常用整串**、主页格式工具条的**格式串**、时区行的**时间字符串**。
  - ⚠️ 格式串**输入框**里改不了（`<input>` 无法给单个字符加样式）→ 用户已接受该限制。
  - 幅度是**量出来**的：做了 5 个变体并排对比（原始 / pad .28 / pad .16+.92em / pad .28+.92em / pad .16+ls .12），最终取 `0.26em`（10px 下每侧 2.6px）。
  - 实测（有头 Chrome 159，5 倍放大）：`YYYY年MM月DD日 HH:mm:ss` → `YYYY 年 MM 月 DD 日  HH:mm:ss`，中英之间的空隙明显拉开。
  - 单测：`tests/unit/mixed-script.test.ts`（新增，10 条）—— 汉字判定、切分规则、渲染结构、文字原样保留。
  - 同步契约约束 82、spec.md FR-070。
- [X] T114 用户反馈轮（2026-12-26）：**应用键图标 `→` → `Check`（✓）**（用户拍板）+ **输入框里按回车 = 点应用键**
  - 实现：`ConverterInput.tsx` 两个方向的应用键都换成 `Check`（lucide 的对勾；`ArrowRight` 已不再使用）；新增 `handleInputKeyDown` —— `Enter` → `onApply()`，两个方向的输入框都接上。
  - ⚠️ **输入法组字中**（`event.nativeEvent.isComposing`）的 Enter MUST NOT 触发 —— 那时的回车是「确认候选词」，不是「应用」（中文用户用拼音输内容时尤其重要）。
  - ⚠️ 解析失败时**照样**触发（与点按钮行为完全一致）：给英文内联提示、不清空输入。
  - 单测：`tests/unit/converter-input-component.test.ts` 新增 4 条（图标是 ✓ 不是箭头 / Enter 等同点按钮 / 别的键不触发 / 组字中不触发）；`tests/unit/popup-apply-flow.test.ts` 新增 1 条（回车 → 清单立刻更新）。
  - 同步契约约束 74（图标）/ 83（回车）、spec.md FR-066。
- [X] T115 用户反馈轮（2026-12-26）：**Auto-dismiss 时长上限 30 秒 → 10 秒** —— 用户反馈：「Auto-dismiss duration 最大值改为 10 秒」（30 秒太长，浮层停在页面上碍事）。默认值 5 秒、下限 3 秒、步长 1 秒**不变**。
  - 实现：`MAX_AUTO_DISMISS_MS` 30000 → **10000**（`shared/constants.ts`）；`storage.ts` 的夹取区间与注释同步；`types.ts` 的值域注释同步；`AutoDismissSlider.tsx` 的范围注释同步。
  - ⚠️ 章程「附加约束 · 弹窗行为」写的是「可配置 3–30 秒」→ 同步修订为 **3–10 秒**，版本 1.6.0 → **1.7.0**（修订流程：同步影响报告在提交前移除）。
  - 单测：`tests/unit/storage.test.ts`（夹取区间）、`tests/unit/duration-stepper.test.ts`（上限显示 10s、值域）同步更新。
  - 同步契约约束 53、spec.md FR-028、data-model.md §2.1 / §2.2、章程 v1.7.0。

- [X] T118 用户反馈轮（2026-12-26）：**时区下拉列出全部时区** + **帮助浮窗加「完整记号页」链接**
  - **① 时区下拉不再截断**：删掉 `MAX_ITEMS_PER_CONTINENT = 12` → 浏览态列出**全部 419 个**时区。
    - **性能实测（有头 Chrome 159，A/B 对比同一台机器）**：

      | | 基线（每洲 12 条，105 条） | 现在（全部 419 条） |
      |---|---|---|
      | 点开浮层 → 画完 | 41.5ms | **52.5ms**（另一轮 64.4ms） |
      | 首键耗时 | 5.2ms | 17.5ms（cmdk 给 419 条打分） |
      | 后续每键 | 0.3~1ms | 0.1~0.4ms |
      | DOM 节点 | — | 1826 |

      → 结论：**影响很小**。多出来的一次性渲染 ≈ 11~23ms；检索仍是 419 条线性扫描（结果上限 50 条），每键 < 0.5ms。章程「时区检索 MUST 在 100ms 内返回结果」依然满足（实测远低于）。
    - ⚠️ 实际代价是**滚动**而非性能：浮层是 280px 的有界滚动区 → 419 条要滚 13804px（早先 105 条是 3465px）。**检索依然是最快的路径**（每键 < 0.5ms）。
  - **② 完整记号页**：新增 `src/tabs/tokens.tsx`（Plasmo 标签页约定 → `tabs/tokens.html`）—— 列出全部 19 个记号（记号 / 作用 / 示例）、脚注、7 条常用整串（带实时预览，**点一下复制**到剪贴板）。帮助浮窗的「TOKENS」标题右侧加了 `View all tokens` 链接（`<a target="_blank">`，**不需要任何权限**、不需要 `chrome.tabs`）。
    - ⚠️ 记号数据**只有一份**（`lib/format-tokens.ts`）→ 浮窗与页面共用，MUST NOT 各抄一份。
  - 单测：`tests/unit/timezone-combobox.test.ts`（浏览态 MUST 列出全部时区）、`tests/unit/timezone-select.test.ts`（当前项在浏览态直接可见）、`tests/unit/format-token-help.test.ts`（链接的 href 与 target）、`tests/unit/format-tokens-page.test.ts`（新增，4 条）。
  - 同步契约约束 36-c / 84、spec.md FR-061 + 关键实体、data-model.md §3。

- [X] T117 用户反馈轮（2026-12-26）：**说明加回「digits -」前缀** + **刷新一律回填默认形态**
  - **① 说明加回前缀**：徽标里的数字是「几位」→ 说明 MUST 以 `digits - ` 开头：`digits - 10 or 13 is correct` / `digits - no fraction after 13` / `digits - use 10 or 13 digits` / `digits - numbers only` / `digits - finish the fraction`。实测（有头 Chrome 159）：最宽的一条 129px，状态列可用 142px → **均未被截断**。
  - **② 刷新一律默认形态**：用户反馈「不管输入框里面的时间戳是几位、有没有小数，点击刷新后都变成默认的 10 位数字加小数的样式」→ `buildRefreshText()` 的时间戳分支**永远**用 `DEFAULT_TIMESTAMP_SHAPE`（10 位 + 三位小数），`shape` 选项随之移除。
    - ⚠️ 随之**移除形态识别**（`detectTimestampShape`）与 `resolveTimestampShape()` —— 它们唯一的用途就是「刷新保持形态」，现在没有去处了（章程原则四：不留没有去处的机制）。
    - ⚠️ 这**推翻了 FR-031 的旧规则**（「刷新保持用户粘贴时的形态」）→ FR-031 / 用户故事表 / 契约约束 75 同步改写。
  - 单测：`tests/unit/converter-input.test.ts`（「刷新后一律回到默认形态」4 条）、`tests/unit/popup-apply-flow.test.ts`（「点刷新 MUST 把时间戳变回默认形态」）、`tests/unit/timestamp-shape.test.ts`（去掉形态识别，改为「形态 → 文本 → 解析回同一时刻」）、`tests/unit/timestamp-digit-counter.test.ts`（说明文案）。
  - 同步契约约束 75 / 80-b、spec.md FR-030 / FR-031。

- [X] T116 用户反馈轮（2026-12-26）：**位数计数器改成徽标 + 短说明**、**应用键图标改 `ArrowDownToLine`（↓ 到横线）**、**按 Enter 后输入框失焦**
  - **① 布局**：用户反馈「统计数字和提示的位置看起来还是有点奇怪」。先按业界规范查了一轮（Material Design 3 / Visa 设计系统 / NN/g / List Apart 的内联校验实验）→ 结论是「框内不该塞长句」，但用户指出**说明必须留在框里**（框下加一行会在「Unix Time ↔ Date & Time」切换时造成**高度跳动**）→ 改按「保持框内、让位置更和谐」来解：做了 4 个候选的并排对比（现状 / 右对齐 / chip / 值右对齐），用户拍板**方案 A：计数做成徽标 + 说明缩短**。
  - 实现：计数改成**徽标**（`bg-muted`、圆角、**宽度固定 24px** → 说明的起点也随之固定，「9」→「10」时说明不会跳 6px）；说明文案全部缩短（去掉 `digits — ` 前缀）：`10 or 13 is correct` / `no fraction after 13` / `use 10 or 13 digits` / `numbers only` / `finish the fraction`。
  - **② 图标**：用户反馈「转换图标现在是对勾，到 lucide 找一个更合适的」。扫了整个图标库并按**真实尺寸**（24px 按钮里的 16px 图标）渲染 16 个候选对比 → 用户拍板 **`ArrowDownToLine`（↓ 到横线）**：这个动作是「把值放到下面的清单去」，向下的箭头与布局一致；`✓` 的问题是它表示「确认 / 勾选」，且与清单里「已添加」的绿勾长得像。
  - **③ 失焦**：用户反馈「按 Enter 后，输入框的状态要由对焦状态改为失焦状态」→ `handleInputKeyDown` 里在 `onApply()` 之后 `event.currentTarget.blur()`。
  - 实测（有头 Chrome 159，浅色 + 深色）：按 Enter 后焦点落到 `BODY`、弹窗**不关闭**、清单更新为 `2024-01-08 12:00:00`；徽标与短说明在两种主题下都清晰、说明均未被截断。
  - 单测：`tests/unit/converter-input-component.test.ts`（图标断言改为 `ArrowDownToLine` 的路径 + 新增「按 Enter 后失焦」）、`tests/unit/timestamp-digit-counter.test.ts`（说明文案同步）。
  - 同步契约约束 74 / 80 / 80-b / 81 / 83、spec.md FR-066 / FR-069。

- [X] T119 用户反馈轮（2026-12-26）：**格式选择全局化** + **编辑带布局** + **「View all tokens」更明显** + **记号页全宽可滚** + **常用整串同时替换名字与格式串**
  - **① 格式选择改为全局（不再按站点记）**：用户反馈「时区列表顶部选择了格式化样式后，不管切换到哪个网站，都使用相同的选择，不用为每一个网站记录选择」。
    - 删掉 `settings.siteFormat`（origin → formatId 的映射）与 `shared/site-format-storage.ts`；改为**单一全局**键 `settings.selectedFormatId`（`shared/selected-format-storage.ts`）。
    - 弹窗（`popup.tsx`）与页面内浮层（`contents/timelens.ts`）都读这一份 → 换网站仍是同一个格式。
    - 迁移：`settings.siteFormat` 一次性**删除**（无时间戳 → 无法判断「最近用过哪个」，不做猜测性迁移）→ 全局选择回落到列表首项。
    - 同步契约 §2.1 / §4.2、spec.md FR-048 / FR-049 / FR-051、data-model.md §2.4。
  - **② 编辑带布局**：用户反馈「名字输入框占用的宽度减小，增加格式字符串输入框的宽度」→ 名称框固定 **84px**（`shrink-0`），格式串框吃掉剩余宽度（`flex-1`）。
  - **③ 「View all tokens」更明显**：从 11px 灰色文字链接改成**带边框的胶囊按钮**（12px + `ExternalLink` 图标 + `border` + `bg-background`）。
  - **④ 记号页全宽 + 可滚**：根因是 `style.css` 里的**弹窗专属**规则被标签页继承：`html { width: 400px }`（页面只有 400px 宽 → 只占左边一部分）+ `body { max-height: 560px; overflow: hidden }`（超出部分被裁掉且**滚不动**）→ 把这两条**移进 `popup.css`**（只有弹窗引入），标签页恢复整页宽 + 原生滚动。
  - **⑤ 常用整串同时替换名字与格式串**：浮窗里点一条常用整串 → **名字 + 格式串一起换**（`FormatTokenHelp.onPick(pattern, label)` → `FormatEditor` 同时 `setName` / `setPattern`）。
  - 单测：`tests/unit/selected-format-storage.test.ts`（**新增**，替换 `site-format-storage.test.ts`；9 条：读写 / 未设置 / 失效回退 / 迁移删除旧键 / 幂等 / 只存本地）、`tests/unit/content-popup-global-format.test.ts`（**新增** —— 页面内浮层用**全局选中的**格式）、`tests/unit/format-token-help.test.ts`（常用整串同时换名字与格式串；链接要醒目）、`tests/unit/format-list-component.test.ts`（名称框窄 / 格式串框宽）、`tests/unit/format-tokens-page.test.ts`（整页底色 + 弹窗专属样式不许漏到标签页）。
    - ⚠️ 顺手抽出 `tests/helpers/content-script.ts`（内容脚本的 DOM + `chrome.*` 测试环境）—— 内容脚本入口是 **IIFE**，探测器会一直挂在 `document` 上 → **一个测试文件里只能 import 一次**（否则两个探测器都响应 → 页面里两个浮层，断言拿到的是第一个）。
  - 实测（有头 Chrome 159）：旧键 `settings.siteFormat` 迁移后消失、存储里只剩 `settings.selectedFormatId`；工具条显示所选格式；名称框 **84px** / 格式串框 **226px**；「View all tokens」**120×26px**、12px、1px 边框、font-weight 500、带图标；记号页视口 1440 → 文档宽 1425、文档高 1242 > 视口 900、**滚得动**、`body` 的 `overflow` 回到 `visible`；弹窗仍是 **400px** 宽、`body` 限高 560px（搬 CSS 无回归）；批量转换页**顺带**修好（同样继承了那两条规则）。
  - 同步契约约束 85 / 86 / 87 / 88 / 89、spec.md FR-048 / FR-049 / FR-051 / FR-072 ~ FR-076、data-model.md §1.2 / §1.3 / §2.4 / §3.1、research.md D46。

- [X] T120 用户反馈轮（2026-12-27）：**自动消失时长滑块分成 10 格；最小值 MUST NOT 停在最左端** —— 用户反馈：「Auto-dismiss duration 最小值是 3 的时候，不能像现在这样显示在最左端，因为这样让人感觉设置值是 0。最小值是 3，不能减小，但是要显示已拖动过一段距离。」→「将滑块分成 10 格（视觉上能看出来分割点），默认占 3 格且不能减小，默认的 3 格应该用不同的视觉效果告诉用户不能继续往左滑了」
  - 实现：`AutoDismissSlider.tsx` 的 Radix `min` 用**视觉起点 0**（每格 1 秒、共 10 格）→ 3 秒正好停在**第 3 格的右边界**（30%）；`onValueChange` 把值**夹回** `[3000, 10000]`（前 3 格**选不到**）。
    - **视觉**：轨道内画两层（`ui/slider.tsx` 新增 `trackChildren` 出口）：① 9 条**分割线**（10 格）；② **前 3 格的斜纹**（=「到头了」）。两种颜色都取**中性灰** → 浅色（黑填充）与深色（白填充）两种主题下都看得见。
    - ⚠️ **无障碍的最小值 MUST 仍是 3 秒**（Radix 会把 `min` 报成 `aria-valuemin` → 会告诉读屏用户「最小能选 2 秒」）→ `ui/slider.tsx` 新增 `thumbProps` 出口，在拇指上覆盖 `aria-valuemin`。
    - 步长仍是 1 秒 → 每格**均匀**（12.5%）。
  - 实测（有头 Chrome 159）：轨道宽 298px；3 秒 → 圆点中心离轨道左边 **93px**、已填充 **30%**；4 秒 → 40%；连按 5 次左键仍停在 3 秒（存储仍是 3000）。
  - 单测：`tests/unit/duration-stepper.test.ts` 新增 4 条（轨道起点 0 / 3 秒占 10 格里的 3 格 / `aria-valuemin` 仍是 3 秒 / 往左拖夹回 3 秒 / 往右拖照常加一格）。
  - 同步契约约束 53-a、spec.md FR-028、data-model.md §2.7、quickstart.md、research.md D47。

- [X] T122 用户反馈轮（2026-12-27）：**记号语言补全到 30 个** + **「View all tokens」页改成全量参考**（浮窗改成速查）
  - 用户反馈：「view all tokens 页展示的内容和下拉框的内容一致，那就没有必要做 view all tokens 了，view all tokens 应该展示语言支持的**所有的** token，现在还不全。」
  - **① 引擎补全**（`lib/format-parser.ts`）：新增 `MMMM` `MMM`（月份名）、`Do`（序数日）、`DDDD` `DDD`（年内日）、`dddd` `ddd` `d`（星期）、`Q`（季度）、`X` `x`（Unix 时间）→ **30 个**。
    - ⚠️ **长记号优先**：`Do` MUST 在 `D` 之前（否则被切成 `D` + 字面量 `o` → 未知记号报错）；`MMMM`/`MMM`/`MM`/`M`、`DDDD`/`DDD`/`DD`/`D`、`dddd`/`ddd`/`d` 同理。
    - ⚠️ **星期与季度是「推出来的」**：由日期算出，**不由输入决定**（`dddd` 只参与匹配，文本里那个词必须真的是个星期名）。
    - ⚠️ **Unix 记号直接就是那个时刻**（`X` 秒 / `x` 毫秒），别的字段一律不看。
    - 引擎导出 `SUPPORTED_FORMAT_TOKENS` → 说明书 MUST 与它**一一对应**。
  - **② 说明书补全**（`lib/format-tokens.ts`）：`FORMAT_TOKEN_DOCS` 30 条 + `FORMAT_TOKEN_GROUPS` 13 组；新增 `FORMAT_QUICK_TOKEN_IDS`（浮窗用的**速查子集**，19 条）。
  - **③ 两处分工**：参考页（`tabs/tokens.tsx`）按**组**渲染全部 30 个；帮助浮窗（`FormatTokenHelp.tsx`）只列速查子集 → 不再重复。
  - 实测（有头 Chrome 159）：参考页 **13 组 / 30 个记号**、文档高 2601px、可滚动；浮窗里 **19 个**（`MMMM`/`dddd` 不在其中）。
  - 单测：`tests/unit/format-tokens-engine.test.ts`（**新增**，14 条：每个记号都能渲染 / 新记号的渲染 / 名字与序数的解析 / 星期只参与匹配）、`tests/unit/format-tokens-page.test.ts`（按组展示 + 每记号恰好归一组）、`tests/unit/format-token-help.test.ts`（说明书 = 引擎、浮窗 = 速查子集）。
  - 同步契约约束 84、spec.md FR-061、data-model.md §2.2 记号集、README.md、research.md D48。

**Checkpoint**: 时区上限 4；Date & Time 方向 = 日期时间选择控件 + 输入时区选择框（可搜索、已持久化）；输入框为草稿 + 应用键；两个时区选择框共用 Recent；格式选择**全局生效**（不按站点记）

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 无依赖 —— 可立即开始
- **Foundational (Phase 2)**: 依赖 Setup 完成 —— **阻塞全部用户故事**
- **User Stories (Phase 3~7)**: 全部依赖 Foundational 完成
  - 用户已确认 **v0.4.0 一次交付全部 5 条** → 阶段划分保留（便于独立验收与并行），但**不拆分为多次发布**
  - 技术上 US1/US2/US3 之间可并行；US4 依赖 T017（记号引擎，Foundational）与 T061/T062；US5 依赖 T071 与 T024（区域感知存储）
- **Polish (Phase 8)**: 依赖全部用户故事完成

### User Story Dependencies

- **US1 (P1)**: Foundational 完成后即可开始 —— 不依赖其他故事
- **US2 (P1)**: 依赖 US1 的 T041（T041 的模式切换同时服务两个方向）—— 实现上可与 US1 同批完成
- **US3 (P1)**: Foundational 完成后即可开始 —— 不依赖 US1/US2（清单只负责渲染）
- **US4 (P2)**: 依赖 Foundational 的 T017（记号引擎）与 T061/T062；**不依赖** US3
- **US5 (P2)**: 依赖 Foundational 的 T024（区域感知存储）与 T071；**不依赖** US1~US4

### Within Each User Story

- 测试 MUST 先写并确认**失败**，再实现
- 纯逻辑层 → 存储层 → 组件层 → 入口装配
- 故事完成后 MUST 独立验收（`quickstart.md` 对应章节）再进入下一条

### Parallel Opportunities

- Phase 1 的 T010 / T011 / T015 可并行
- Phase 2 的 T017 / T018 / T019 / T020 / T021 / T027 可并行；T035 / T036 可并行
- Phase 3 的 T037 / T038 可并行；T039 / T040 可并行
- Phase 6 的 T059 / T060 可并行；T061 / T062 可并行
- Phase 7 的 T069 / T070 可并行
- Phase 8 的 T079 / T080 / T083 可并行
- **不同用户故事可由不同人并行推进**（前提是 Foundational 已完成）

---

## Parallel Example: User Story 1

```bash
# 测试先行（并行）：
Task: "创建 tests/unit/converter-input.test.ts"
Task: "创建 tests/unit/timezone-row.test.ts"

# 组件并行（不同文件）：
Task: "创建 src/components/TimezoneRow.tsx"
Task: "创建 src/components/ConverterInput.tsx"
Task: "创建 src/components/ModeToggle.tsx"

# 随后串行装配：
Task: "创建 src/components/TimezoneList.tsx"（依赖上面的行组件）
Task: "重写 src/popup.tsx 的主页部分"（依赖全部组件）
```

---

## Implementation Strategy

### MVP First (User Story 1)

1. 完成 Phase 1: Setup
2. 完成 Phase 2: Foundational（CRITICAL —— 阻塞所有故事）
3. 完成 Phase 3: User Story 1
4. **STOP and VALIDATE**: 独立验收用户故事 1

> ⚠️ **本次例外**：用户于 2026-12-20 确认 **v0.4.0 一次交付全部 5 条**，不按 MVP 停在此处。
> 上面的 MVP 切点仅作为**技术上的第一个可运行增量**保留 —— 它同时是实现期的天然调试里程碑。

### Incremental Delivery（按用户确认：一次发布）

1. Phase 1 + Phase 2 → 底座与内核就位（此时扩展**不可构建**，必须立即进入 Phase 3）
2. Phase 3 (US1) → 独立验收 → 继续
3. Phase 4 (US2) → 独立验收 → 继续
4. Phase 5 (US3) → 独立验收 → 继续
5. Phase 6 (US4) → 独立验收 → 继续
6. Phase 7 (US5) → 独立验收 → 继续
7. Phase 8 (Polish) → 跑 `quickstart.md` 全量验证 → **一次性发布 v0.4.0**

### Parallel Team Strategy

With multiple developers:

1. 团队一起完成 Phase 1 + Phase 2
2. Foundational 完成后：
   - 开发 A：US1 + US2（共享模式切换组件）
   - 开发 B：US3（时区清单 + 检索索引）
   - 开发 C：US4（格式列表 + 记号引擎接线）
   - 开发 D：US5（站点开关 + 同步）
3. 各故事独立完成与集成，Phase 8 统一收尾

---

## Notes

- **[P]** = 不同文件、无未完成任务的依赖
- **[Story]** 标签映射到 spec.md 的用户故事，用于可追溯性
- 每个用户故事 MUST 能独立完成与独立测试
- 实现前 MUST 确认测试失败
- 每个任务或逻辑分组完成后提交
- 任何 checkpoint 都可停下验收
- 避免：模糊任务、同文件并发冲突、破坏故事独立性的跨故事依赖
- **章程 v1.5.0「附加约束」是本清单的硬约束** —— 实现期 MUST NOT 引入与章程冲突的行为
  （v1.5.0 的唯一变化：时区上限 3 → 5，见 research.md D35）

- [X] T123 用户反馈轮（2026-12-27）：**滑块的分隔线与圆点对齐** + **固定区更灰** + **预览去掉「Preview」** + **浮窗脚注简化** + **记号页收窄**
  - 用户反馈（4 条）：
    1. 「编辑日期时间格式串时，去掉"preview"这个单词。因为加上它的话，有可能会让预览的这个时间字符串超长，去掉它可以显示更多的预览」
    2. 「点击问号弹出的下拉框中的说明要简化，『Use h or hh with A or a for a 12-hour clock. The weekday tokens (d, ddd, dddd) and the quarter (Q) are derived from the date — they show it, they never define it.』这些都要去掉」
    3. 「滑块左侧 3 秒的固定格样式和右侧可滑动的滑块样式区分还是不够明显，可以让它的灰度更大一些，并且分隔线的视觉效果看起来也有问题：当滑块滑动的时候，有些分隔线显示在滑块的左侧，有些在中间，有些在右侧。参考一下业界或者使用的插件库是怎么实现的」
    4. 「view all tokens 页面里 example 列和其他两列隔得太远了，可以让页面窄一些」
  - **① 滑块（根因 → 修复）**：复现并量化 —— 圆点与分隔线的偏差从 **+3.2px 漂到 −8px**
    （3 秒时圆点在线的右边、10 秒时在左边）。原因是 Radix 1.3.6 默认
    `thumbAlignment="edge-proportional"`（圆点中心内缩半个拇指）而填充条与分隔线按
    **整个轨道**的百分比算 → 三者对不上。
    - 修复：`Slider` 加 **`thumbAlignment="center"`** → **圆点中心 = 填充条末端 = 分隔线**
      用同一套百分比（业界做法：Base UI 的 `Mark`、Pure CSS 的分段滑块刻度）。
    - 分隔线改成 **9 个独立元素**（10% ~ 90%），颜色用**不透明**中灰 `hsl(0 0% 50%)`。
    - 固定区（前 3 格）用**不透明浅灰斜纹** `hsl(0 0% 78%)`。
    - 实测：3 秒 / 5 秒 / 10 秒的偏差**都是 0**；深色主题同样成立。
  - **② 预览**：去掉「Preview」字样 → 只显示预览值；标签改用 `sr-only`（不占位），
    另加 `title` 便于悬停看全。
  - **③ 脚注**：`FORMAT_TOKEN_FOOTNOTE` 只留「记号之外的一切原样照抄」一句
    （那两句说明在**完整参考页**的分组说明里仍然保留）。
  - **④ 记号页**：内容容器 `max-w-4xl` → **`max-w-md`**（448px）；`Token` 列 62px、
    `Example` 列 78px → `Example` 与说明列紧挨着。
  - 单测：`tests/unit/duration-stepper.test.ts`（9 条分隔线的位置 / 不透明 / 固定区
    30% 与斜纹）、`tests/unit/format-list-component.test.ts`（可见的「Preview」字样
    MUST NOT 存在）、`tests/unit/format-token-help.test.ts`（脚注 MUST 简化）、
    `tests/unit/format-tokens-page.test.ts`（页面 MUST 收窄）。
  - 同步契约约束 53-a / 53-b / 84-a / 84-b、spec.md、research.md D49 / D50。

- [X] T124 用户反馈轮（2026-12-27）：**滑块去掉分隔线**，只保留左侧固定条
  - 用户反馈：「现在滑块里这种样式看起来还是有点奇怪。算了，你只保持现在这种左侧固定条的样式，去掉分割线」
  - 实现：`AutoDismissSlider.tsx` 删掉 9 条分隔线元素与 `DIVIDER_COLOR` → 轨道是一条
    干净的进度条，只有左边那截**不透明浅灰斜纹**（前 3 格 = 「到头了」）。
  - ⚠️ `thumbAlignment="center"` **保留** —— 圆点 MUST 压在填充条末端（早先偏出
    3.2~8px）；这与分隔线在不在无关。
  - 单测：`tests/unit/duration-stepper.test.ts` 改成断言轨道上**没有**任何 `span.w-px`
    （分隔线），固定区仍 MUST 是 30% + 浅灰斜纹。
  - 同步契约约束 53-a、spec.md、research.md D49、CHANGELOG。

- [X] T125 用户反馈轮（2026-12-27）：**应用键图标改成「回车箭头」**（`CornerDownLeft`）+ **滑块去掉分隔线**
  - 用户反馈：「现在输入框右侧的向下箭头看起来像下载，还是改成回车的箭头吧」
  - 实现：`ConverterInput.tsx` 两个方向的应用键图标 `ArrowDownToLine` → **`CornerDownLeft`**
    （lucide 的 ⏎ = 键盘上那个回车键）。⚠️ `ArrowDownToLine`（↓ + 一条底线）会被看成
    **下载**图标。
  - 单测：`tests/unit/converter-input-component.test.ts` 的图标断言改成 `CornerDownLeft`
    的两条路径，并断言 `ArrowDownToLine` / `Check` / `ArrowRight` 的路径**都不再出现**。
  - 同步契约约束 74、spec.md、research.md D51、CHANGELOG。

- [X] T126 用户反馈轮（2026-12-27）：**应用键图标改成 `ArrowRight`（→）** + **固定区改成填充条上的纹理** + **纹理不许压住圆点**
  - 用户反馈（3 条）：
    1. 「回车箭头换成向右的箭头」
    2. 「现在你这个 slider 左侧固定的区域和右侧滑动后黑色的区域差别太大，不够协调统一」
    3. 「滑块好像是透明的，可以看到下面的反斜杠，看起来很奇怪」
  - **① 图标**：`CornerDownLeft`（⏎）→ **`ArrowRight`（→）**。图标史：`→` → `✓` →
    `↓ 到横线` → `⏎` → **`→`**。
  - **② 固定区**：纹理线由「不透明浅灰 `hsl(0 0% 78%)`」改成**轨道自己的底色**
    `hsl(var(--secondary))` → 固定区 = **同一条填充条上带纹理的一段**（浅色主题 =
    近黑条 + 细白线；深色主题 = 近白条 + 细暗线）→ 与填充条**同一族**。
  - **③ 圆点「透明」的根因**：**不是**圆点透明（`bg-background` 实测
    `rgb(255,255,255)`），而是纹理设了 `z-10` → 越过文档顺序**压在圆点上面** →
    斜纹穿过圆点。修复：纹理**不设 `z-index`**（回到文档顺序：轨道在前、圆点在后）。
  - 单测：`tests/unit/converter-input-component.test.ts`（图标断言改成 `ArrowRight`
    的两条路径）、`tests/unit/duration-stepper.test.ts`（纹理色 MUST 是
    `hsl(var(--secondary))`；纹理 MUST NOT 设 `z-index`）。
  - 同步契约约束 53-a / 74、spec.md、research.md D51 / D52、CHANGELOG。

- [X] T127 用户反馈轮（2026-12-27）：**滑块轨道粗细改成 shadcn 默认**（`h-2` → `h-1.5` = 6px）
  - 用户反馈：「让这个滑棒变细一点，和 shadcn 默认粗细度一致」
  - 查证：拉 shadcn/ui 当前注册表（`new-york-v4`）→ 轨道是 `data-[orientation=horizontal]:h-1.5`
    （6px）、拇指 `size-4`（16px）。我们早先用 `h-2`（8px）→ **比默认粗一档**。
  - 实现：`ui/slider.tsx` 的轨道 `h-2` → `h-1.5`；固定区纹理随之调细（1px 线 / 4px 间距）。
  - 单测：`tests/unit/duration-stepper.test.ts` 断言轨道 MUST 带 `h-1.5`、MUST NOT 带 `h-2`。
  - 同步契约约束 53-c、research.md D53、CHANGELOG。
  - **后续（同轮追加）**：「滑棒再变细一点，并且颜色不要那么黑」→ 轨道 6px → **5px**
    （`h-[5px]`）；填充条 `bg-primary`（近黑）→ **`bg-foreground/70`**（跟着主题走）。
    `ui/slider.tsx` 新增 `rangeClassName` 出口，让填充条颜色由使用方决定。

- [X] T128 用户反馈轮（2026-12-27）：**滑块回到 shadcn 默认样式** + **下限 1 秒** + **取消固定区**
  - 用户反馈：「算了，你还是把滑棒换成 shadcn 默认样式吧，去掉左侧固定时固定那一小段的
    反斜杠，让滑块整个都可以滑动，不需要再固定那一块，只是说滑块滑到最左侧的时候，值是 1
    而不是 3，也就是说，可以设置自动消失的时间，最小可以设置为 1」
  - **根因**：前几轮（D47/D49/D50/D52/D53）一直在给滑块**加东西**，全都源自同一个
    假设 —— 「下限是 3 秒，而 3 秒不能显示在最左端」→ 造「视觉起点 0 秒」→ 造固定区
    → 造纹理/分隔线 → 再去调对齐/粗细/颜色。**换掉假设**（下限 3 秒 → 1 秒），
    那一串补丁全都不需要了。
  - **① 值域**：`MIN_AUTO_DISMISS_MS` 3000 → **1000**；`AUTO_DISMISS_VISUAL_MIN_MS`
    （视觉起点）**删除**；「夹回下限」的机制随之作废（Radix 的 `min` 就是真实下限）。
  - **② 取消固定区**：`AutoDismissSlider` 不再画斜纹/分隔线 → **整条轨道都能拖**。
  - **③ 回归 shadcn 默认**：`ui/slider.tsx` 撤掉三个出口（`thumbProps` /
    `trackChildren` / `rangeClassName`），轨道 `h-1.5` + `bg-muted`、填充条
    `bg-primary`、拇指 `size-4`；同时删掉 `thumbAlignment="center"`（回到 Radix 默认
    → 圆点两端都在轨道内）。
  - **④ 章程同步**：`constitution.md`「附加约束 · 弹窗行为」的「可配置 3–10 秒」→
    「**1–10 秒**」，版本 **v1.7.0 → v1.8.0**（MINOR）。
  - 单测：`tests/unit/duration-stepper.test.ts` 重写（下限 1 秒 / 无固定区 /
    shadcn 默认类名）、`tests/unit/storage.test.ts`（规范化区间 `[1000, 10000]`）。
  - 同步契约约束 53-a / 53-c、spec.md、data-model.md、quickstart.md、research.md D54、
    CHANGELOG。
