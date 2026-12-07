# Implementation Plan: TimeLens Chrome 扩展（P1+P2 首个可上线版本）

**Branch**: `001-create-timelens` | **Date**: 2026-12-07 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-create-timelens/spec.md`

## Summary

TimeLens 是一款纯前端 Chrome 扩展（Manifest V3 + TypeScript）。用户在某个站点手动启用后，双击或选中网页中的 Unix 时间戳即弹出一个可拖动的小窗，按用户配置的最多 3 个时区、用户选择的日期时间格式预设，依次显示「日期时间 + UTC 偏移量 + IANA 时区 ID」的转换结果。

本计划覆盖 spec 中的 **US1（P1）基础时间戳转换**、**US4（P1）页面级别控制**、**US2（P2）多时区配置**、**US3（P2）时区搜索与历史记录**、**US5（P2）日期时间格式配置**。**US6（P3）JSON 批量转换**经用户确认推迟至 v2（见「显式非目标」）。

技术方案：

- **构建**：Vite + pnpm + TypeScript（用户已确认）。
- **界面**：扩展页（工具栏弹窗、设置页）用 React + TypeScript；页面内的时间戳弹窗用**原生 Shadow DOM**（零运行时依赖，保证 100ms 呈现与 20MB 内存预算）。Chrome、GitHub、Manifest、JMESPath 等专有名词保留英文，界面文案为中文。
- **时间**：时间戳识别、时区偏移计算、日期时间格式渲染全部基于浏览器内置 `Intl` API，**不打包时区库**（保住 ≤1MB 包体预算与 100ms 时区检索）。
- **存储**：所有配置存于 `chrome.storage.local`，不上传任何远程服务。
- **启用状态**：默认全站关闭；用户点击工具栏弹窗中的「在本页启用」后，**按站点**授予可选主机权限并动态注册 content script，实现「按域名持久化 + 最小权限」，不使用 `<all_urls>`。

## Technical Context

**Language/Version**: TypeScript **6.0.3**（`strict: true`，target ES2022，module ESNext），运行于 Chromium 内置 V8
> 选 6.0.3 而非 5.9（落后两个大版本）或 7.0.2（Go 原生版，**typescript-eslint 8.74.0 不兼容**，peer 区间 `>=4.8.4 <6.1.0`，强行安装会在运行时直接抛错）。微软官方明确 TS 7.0 与 TS 6.0 的类型检查行为一致，故 6.0.3 未来升级到 7.0 时类型行为不变。

**Primary Dependencies**:

| 用途 | 选型 | 说明 |
|------|------|------|
| 构建 | Vite **8.4.1** + `@vitejs/plugin-react` **6.3.1** | 三次独立 `build()`：service worker（ESM）/ content script（IIFE）/ 扩展页（HTML 多入口） |
| UI | React **19.3.1** + `react-dom` | 仅用于扩展页（工具栏弹窗、设置页）；内容脚本不引入 React |
| 扩展 API 类型 | `@types/chrome` **0.3.10** | 全局 `declare namespace chrome`，无需 import |
| 测试 | Vitest **5.1.2** + jsdom **31.0.1** | 覆盖纯逻辑（时间戳识别、时区换算、格式渲染） |
| 规范/校验 | ESLint **10.16.0**（flat config）+ typescript-eslint **8.74.0** + Prettier **3.10.2** | `tsc --noEmit` 作为类型门禁 |

> **关于章程工作流第 6 步的类型门禁**：章程原文写的是「`astro check` 或等价工具报 0 errors」。本项目不是 Astro 项目，**等价工具为 `tsc --noEmit`**（TypeScript 6.0.3），门禁要求不变。
| 打包 | archiver **8.0.0** | 生成 Chrome Web Store 上传的 ZIP（manifest 必须在 ZIP 根） |
| 包管理 | pnpm | 用户已确认（仓库此前无既有约定） |

**运行时第三方依赖**：无（内容脚本与 background 不引入任何运行时库；时区数据、日期格式化全部走 `Intl`）

**Storage**:

| 键 | 类型 | 说明 |
|----|------|------|
| `settings.timezones` | `TimezoneConfig[]` | 用户配置的时区（≤3），含 `id`/`displayName`/`order` |
| `settings.dateTimeFormat` | `DateTimeFormatId` | 预设格式 ID，默认 `iso`（`YYYY-MM-DD HH:mm:ss`） |
| `settings.autoDismissMs` | `number` | 弹窗自动消失时长，默认 5000，范围 3000–10000 |
| `settings.searchHistory` | `SearchHistoryEntry[]` | 时区搜索历史，最多 10 条，按时间倒序 |
| `enabledSites` | `EnabledSite[]` | 已启用的站点（`{ origin, enabledAt }`），按 origin 持久化 |

**Testing**: Vitest 5.1.2（单元测试，`jsdom` 环境）+ Chrome 手工验证（浅色/深色模式、真实页面选区交互）
> **TZ 设置**：在 `vitest.config.ts` **顶层**写 `process.env.TZ = process.env.VITEST_TZ ?? 'UTC'`（主进程设置，任何 pool 都生效）。`test.env.TZ` 仅在 `forks`/`vmForks` pool 生效，Vitest 5 默认 pool 为 `forks`，但不应依赖该默认值。
> 更重要的是：时区换算逻辑一律**显式传 `timeZone`**，不依赖进程 TZ；进程 TZ 只是「用户本地时区兜底」路径的防线。

**Target Platform**: 桌面 Chromium（Chrome / Edge 等），Manifest V3。不支持移动端浏览器与 Firefox（非 Chromium 内核）

**Project Type**: browser-extension（纯前端，无服务端运行时）

**Performance Goals**:

| 指标 | 目标 | 来源 |
|------|------|------|
| 弹窗呈现延迟 | ≤ 100ms（双击/选中 → 弹窗可见） | SC-001 |
| 时区检索响应 | ≤ 100ms（400+ 时区全量列表） | SC-005 |
| 时间戳识别准确率 | ≥ 95% | SC-002 |
| 弹窗自动消失 | 默认 5s，可配置 3–10s | FR-014 |

**Constraints**:

- 包体积 ≤ 1MB；单页内存占用 ≤ 20MB
- 禁止远程代码与 `eval`；遵循 MV3 默认 CSP（`script-src 'self'`）
- 仅声明实现必需的最少权限；新增/扩大权限须单独确认
- 用户配置仅存本地浏览器
- 界面文案中文
- 纯前端，无服务端

**Scale/Scope**:

- 单用户本地扩展，无账号、无服务端、无遥测
- 每个用户最多 3 个时区；时区全量列表约 400+ 条（`Intl.supportedValuesOf('timeZone')`）
- 同一时刻最多 1 个时间戳弹窗（浮于页面之上）
- 首批交付范围 = US1 + US4 + US2 + US3 + US5（P1 + P2）

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

### 原则门禁

| # | 原则 | 门禁判定 | 结论 | 依据 |
|---|------|---------|------|------|
| 一 | 用户优先设计（不可妥协） | 是否简单、美观、直觉 | ✅ PASS | 核心交互为「点图标启用 → 选时间戳 → 看弹窗」，零配置即可用；多时区/格式均为预设选择，无格式字符串输入 |
| 二 | MVP 优先开发 | 是否按 P1/P2/P3 独立可交付 | ✅ PASS | P1（US1+US4）构成最小可用产品；P2（US2/US3/US5）为本轮增量，用户已确认纳入 v1 |
| 三 | Chrome 扩展最佳实践 | MV3 / CSP / 权限 / 性能 / 分发 | ✅ PASS | MV3 + `service worker`；无远程代码；权限收敛为 `storage` + `activeTab` + `scripting` + 可选主机权限 |
| 四 | 最小可用优先交付（不可协商） | 是否收敛到「能部署、能用」 | ⚠️ PASS（带论证） | 交付 P1+P2 而非全量 spec；核心换算逻辑单文件、零运行时依赖，无抽象层。超出部分（批量转换）推迟，见「显式非目标」 |
| 五 | 不确定先确认（不可协商） | 是否已就歧义提问 | ✅ PASS | 已用交互式选项逐题确认 3 项：范围（P1+P2）、工具链（Vite+pnpm）、UI 技术（React） |
| 六 | 逐任务确认（不可协商） | 是否一次只做一个任务 | ➡️ 适用于实现阶段 | 由 `/speckit.tasks` 与 `/speckit.implement` 执行 |
| 七 | 决策以选项形式提出 | 是否以可点击选项给出 | ✅ PASS | 三项决策均以交互式选项控件、一次一问完成 |
| 八 | 显式非目标（YAGNI） | 是否显式列出推迟项 | ✅ PASS | 见下方「显式非目标」章节，v1 范围被显式收敛 |
| 九 | 越界改动需先确认（不可协商） | 是否触碰其他模块约定 | ➡️ 适用于实现阶段 | 本计划本身不改动既有约定；实现阶段任何跨模块改动须先确认 |
| 十 | 缺陷修复五步流程（不可协商） | 是否为缺陷修复任务 | ➡️ 不适用 | 本计划为新功能实现 |
| 十一 | 先查现成方案（不可协商） | 是否已检索现成实现 | ✅ PASS | Phase 0 已检索：MV3+TS 构建方案、`Intl` 时区 API、`Intl.supportedValuesOf`、Shadow DOM 隔离、动态 content script 注册；结论见 [research.md](./research.md) |

### 附加约束门禁

| 约束 | 门禁判定 | 结论 | 依据 |
|------|---------|------|------|
| 技术栈：MV3 + TypeScript、纯前端、包管理器与既有约定一致 | MV3+TS？无服务端？包管理器？ | ✅ PASS | MV3 + TS；无服务端；仓库无既有约定，用户选定 pnpm |
| 平台：仅桌面 Chromium | 是否引入移动端/非 Chromium 适配 | ✅ PASS | 仅针对 Chromium；不写 Firefox 兼容层 |
| 界面语言中文、专有名词保留英文 | 文案策略 | ✅ PASS | React 组件内文案全中文；Chrome/Manifest/JMESPath 不翻译 |
| 功能边界：不支持非 Unix 时间戳、反向转换、跨设备同步、JSONPath | 是否越界实现 | ✅ PASS | 识别逻辑仅接受单一连续数字序列；不做反向转换；配置仅本地 |
| 时区配置：≤3 个、名称/城市名检索、10 条搜索历史 | 3 条上限？检索？历史？ | ✅ PASS | `settings.timezones` 硬上限 3；检索覆盖 IANA ID 与城市别名；历史上限 10 |
| 日期时间格式：3–5 预设、默认 `YYYY-MM-DD HH:mm:ss`、显示顺序「日期时间 + 偏移量 + 时区 ID」、时区 ID 12px 淡色、其余 14px | 预设数？默认值？顺序？字号？ | ✅ PASS | 4 个预设（ISO/美式/欧式/长日期），默认 `iso`；渲染顺序固定；字号与颜色在 Shadow DOM 样式中固化 |
| 弹窗行为：可拖动；自动消失默认 5s 可配 3–10s；DOM 变更即关闭 | 拖动？计时？DOM 变更？ | ✅ PASS | 指针事件拖拽；`setTimeout` 计时；MutationObserver 检测 DOM 变更 |
| 页面启用状态：默认全站不启用、按域名/URL 持久化 | 默认关闭？持久化？ | ✅ PASS | 默认关闭；`enabledSites` 持久化站点 origin |
| 静默失败：非法时间戳不显示任何 UI、不报错 | 是否会弹错误？ | ✅ PASS | 识别失败直接 return，不创建任何节点、不提示 |
| 权限：仅声明必需的最少权限、解释用途 | 权限集是否最小 | ✅ PASS | `storage`、`activeTab`、`scripting` + 可选主机权限（用户逐站点授予）；设置页内说明用途 |
| 数据存储：仅本地、不上传 | 是否外发 | ✅ PASS | 无网络请求、无远程脚本、无遥测 |
| 性能预算：弹窗 100ms / 内存 20MB / 包体 1MB / 检索 100ms | 是否满足 | ✅ PASS | 内容脚本零运行时依赖；时区列表来自 `Intl`；无时区库打包 |
| 时间戳识别：10 位秒级 + 13 位毫秒级（秒级可带小数毫秒）、仅单一连续数字序列 | 识别规则 | ✅ PASS | 见 [data-model.md](./data-model.md) 的 `parseTimestamp` 规则表 |

**门禁结论**：无违反项。原则四带论证但不构成违反（已显式说明推迟范围与理由）。可进入 Phase 0。

---

## Constitution Check（Phase 1 设计后复核）

*设计产出后重新核对，确认设计本身没有引入新的违反项。*

| 检查维度 | 设计中的实际做法 | 结论 |
|----------|------------------|------|
| 是否引入了未经确认的权限 | 最终权限集 = `storage` + `activeTab` + `scripting` + 可选主机权限；**无 `<all_urls>`**；无新增权限需求 | ✅ PASS |
| 是否引入了服务端/远程依赖 | 零网络请求、零远程代码、零运行时第三方依赖（content script / background） | ✅ PASS |
| 是否违反「最小可用优先交付」 | 引入的 4 处非平凡设计均有**硬性约束**驱动，不是假想场景的通用化：① 动态注册 content script ← 权限最小化 + FR-008 持久化；② Shadow DOM ← 任意第三方页面上的样式隔离；③ MutationObserver ← FR-011 的 DOM 变更关闭；④ 按站点授权 ← FR-007 默认关闭 + FR-008 持久化 | ✅ PASS |
| 是否违反「显式非目标」 | 已列出 10 项推迟项，均标注来源与推迟到哪一版 | ✅ PASS |
| 是否违反「不确定先确认」 | 4 项歧义已用交互式选项逐题确认（范围 / 工具链 / UI 技术 / 工具栏形态） | ✅ PASS |
| 是否违反「静默失败」 | 识别失败路径全程无 DOM 创建、无消息发送、无控制台错误输出 | ✅ PASS |
| 是否违反「界面中文、专有名词保留英文」 | React 组件文案中文；Chrome / Manifest / JMESPath / AM / PM 保留英文 | ✅ PASS |
| 是否违反「数据仅存本地」 | 5 个存储键全部在 `chrome.storage.local`；`enabledSites` 只存 origin，不存完整 URL 与查询串 | ✅ PASS |
| 是否违反「性能预算」 | 换算逻辑零依赖且实测 706B；时区检索实测 45.5µs；formatter 按 tz 缓存；弹窗零消息往返 | ✅ PASS |
| 产物路径是否自洽 | `plan.md` 结构树、`contracts/manifest.md` §5 产物路径、`research.md` D7 构建配置三方一致；已按调研结果修正（`css:['content.css']`、`insertCSS`、删除 `default_locale`、TS 6.0.3 / Vite 8.4.1） | ✅ PASS |
| 契约文档是否覆盖外部接口 | 5 份契约覆盖：消息协议、存储接口、时间戳识别、日期时间渲染、扩展清单与权限 | ✅ PASS |

**复核结论**：设计未引入新的违反项，全部门禁通过，可进入 Phase 2（任务拆分）。

## 显式非目标（推迟项 / v1 不做）

以下内容**明确不在 v1 范围**，属于后续迭代而非遗漏工作：

| 推迟项 | 来源 | 推迟到 | 理由 |
|--------|------|--------|------|
| JSON 粘贴 + JMESPath 提取 + 批量转换（US6 / FR-009 / FR-010） | spec US6 (P3) | v2 | 用户已确认；面向技术用户的高级功能，核心链路稳定后再做 |
| 时间戳格式的合理取值区间校验（如 2000–2100） | checklist 改进建议 1 | v2 | 章程原则四：先上线观察，避免首版堆砌校验 |
| 弹窗「复制时间」/「固定显示」 | checklist 改进建议 2 | v2 | 非核心 |
| 搜索历史按使用频率智能排序 | checklist 改进建议 3 | v2 | 10 条上限已足够 |
| 时区列表本地缓存 / 预计算偏移表 | 自行推断 | 不做 | `Intl` 已满足 100ms 检索指标，缓存属过度设计 |
| 「宽松模式」：从选区中提取数字串（允许 `1704700800ms` 被识别） | research D9 | v2 | 严格判定符合 FR-001 字面；宽松会误判 `2024-01-08` 这类日期串 |
| 拖拽后重置弹窗倒计时 + 总生命周期上限（如 60s） | research D11 | v2 | v1 按 FR-011 字面语义实现（倒计时不重置），行为最简可预期 |
| 弹窗改用 `popover` API（进 top layer，彻底免疫页面 stacking context） | research D8 | v2 | UA 默认样式（`inset:0; margin:auto; border:3px`）需大量覆盖；默认方案已足够 |
| `chrome.permissions.addHostAccessRequest()` 替代 `permissions.request()` | research D10 | v2 | 需 Chrome 133+；v1 用兼容性更好的方案 |
| Firefox / Safari 兼容层 | 章程附加约束 | 不做 | 仅支持 Chromium |
| 跨设备配置同步 | 章程附加约束 | 不做 | 仅本地存储 |
| 自定义日期时间格式字符串 | spec 排除范围 | 不做 | 仅预设 |
| 深色模式专项配色体系 | 自行推断 | v2（仅保证跟随系统渲染正确） | 章程只要求「深浅色下渲染正确」，未要求双套配色 |
| 单元测试覆盖率目标 / E2E 自动化框架 | 自行推断 | v2 | 章程只要求核心业务逻辑有单测。v2 做 E2E 时优先选 **Puppeteer 26**（已原生支持扩展测试：`enableExtensions` / `installExtension` / `triggerExtensionAction` / `extensionRealms`），而非 Playwright（扩展只在 persistent context 下可用，且 Chrome/Edge 已移除侧载扩展所需的命令行 flag） |

## Project Structure

### Documentation (this feature)

```text
specs/001-create-timelens/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/
│   ├── messaging.md         # 运行时消息协议（SW ↔ content ↔ popup/options）
│   ├── storage.md           # 配置存储接口
│   ├── timestamp-parsing.md # 时间戳识别接口
│   ├── datetime-format.md   # 日期时间格式渲染接口
│   ├── popup-ui.md          # 页面内弹窗的 DOM / 样式 / 交互契约
│   └── manifest.md          # 扩展清单与权限契约
├── spec.md              # Feature specification (input)
├── checklists/
│   └── requirements.md  # Spec quality checklist (input)
└── tasks.md             # Phase 2 output (/speckit.tasks — NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── background/
│   ├── service-worker.ts         # 消息路由、动态 content script 注册、badge 状态
│   ├── site-permissions.ts       # 可选主机权限授予/撤销 + 注册表同步
│   └── actions.ts                # toolbar 图标启用/停用动作
├── content/
│   ├── index.ts                  # 内容脚本入口（仅在已授权站点注入）
│   ├── detector.ts               # 双击/选区检测 → 候选时间戳
│   ├── popup-host.ts             # Shadow DOM 宿主与样式隔离
│   ├── popup-render.ts           # 弹窗内容渲染（原生 DOM，无 React）
│   ├── popup-content.ts          # 弹窗行生成 + 刷新条件（纯逻辑，可单测）
│   ├── popup-drag.ts             # 指针事件拖拽
│   ├── auto-dismiss.ts           # 自动消失计时 + DOM 变更监听
│   └── content.css               # 弹窗样式（构建为 dist/content.css，随动态注册注入）
├── shared/
│   ├── types.ts                  # 跨上下文共享的类型定义
│   ├── messages.ts               # 消息协议（名称 + 载荷 + 类型守卫）
│   ├── storage.ts                # chrome.storage 封装（读写 + 默认值 + 校验）
│   └── constants.ts              # 存储键、限额、默认时长等常量
├── types/
│   └── css.d.ts                  # declare module '*.css'（TS6 的 noUncheckedSideEffectImports 需要）
├── lib/                          # 纯逻辑，无 DOM 依赖，可独立单测
│   ├── timestamp.ts              # 时间戳识别与归一化
│   ├── timezone.ts               # 时区列表、搜索、UTC 偏移量计算
│   ├── datetime-format.ts        # 日期时间格式预设渲染
│   └── format-catalog.ts         # 4 个预设的定义与示例文案
├── popup/                        # React：工具栏弹窗
│   ├── index.html
│   ├── main.tsx
│   ├── App.tsx
│   └── components/
│       ├── SiteToggle.tsx        # 「在本页启用/停用」
│       └── QuickPreview.tsx      # 当前配置时区预览
└── options/                      # React：设置页
    ├── index.html
    ├── main.tsx
    ├── App.tsx
    ├── options.css               # 设置页样式（含 prefers-color-scheme 深浅色）
    ├── timezone-actions.ts       # 时区写入链路（上限/幂等/压紧，可单测）
    └── components/
        ├── TimezoneList.tsx      # 已配置时区列表（≤3）
        ├── SitePermissions.tsx   # 已启用站点列表 + 撤销入口
        ├── TimezonePicker.tsx    # 搜索 + 历史 + 选择
        ├── SearchHistory.tsx
        ├── FormatPicker.tsx      # 日期时间格式预设
        └── AutoDismissPicker.tsx # 弹窗自动消失时长

tests/
├── unit/
│   ├── timestamp.test.ts             # 时间戳识别矩阵
│   ├── timezone.test.ts              # 时区目录、搜索、偏移量、纯内存检索
│   ├── datetime-format.test.ts       # 4 个格式预设与边界
│   ├── storage.test.ts               # 默认值、夹取、上限、去重
│   ├── site-permissions.test.ts      # 权限原语与双向同步
│   ├── actions.test.ts               # 启用/停用编排与回滚
│   ├── content-popup.test.ts         # 弹窗渲染、定位、拖拽、自动消失
│   ├── content-popup-content.test.ts # 弹窗行生成与刷新条件
│   └── options-timezone-actions.test.ts # 设置页时区写入链路
└── fixtures/
    └── timestamps.json

public/                            # Vite 静态资源原样拷贝
├── icons/                        # 16/32/48/128 图标
└── manifest.json

vite.config.ts                     # 三次独立 build()：SW(ESM) / content(IIFE) / 扩展页(HTML)
vitest.config.ts                   # 顶层设置 process.env.TZ = 'UTC'
tsconfig.json                      # types:["chrome"]、moduleResolution:"bundler"、noEmit
eslint.config.mjs
.prettierrc.json
package.json
scripts/
└── package.mjs                     # archiver 打包 dist/ → timelens-<version>.zip
```

**Structure Decision**：采用**单一项目**结构（Option 1）。理由：本扩展无服务端、无跨应用复用需求，且内容脚本/background/扩展页需共享同一套类型与换算逻辑（`src/shared`、`src/lib`），单一 `src/` 目录 + 单一 `pnpm-workspace` 根包最简单。构建上通过 Vite 的多入口 + 独立 content script IIFE 构建区分四种产物，不拆 npm workspace——拆包带来的版本管理成本对单扩展项目不划算。

**关键分层约束**：
- `src/lib/**` 不得依赖 `chrome.*` 或 DOM，保证可在 Vitest 中纯函数单测。
- `src/content/**` 不得引入 React（控制注入页面的代码体积与内存）。
- `src/popup/**` 与 `src/options/**` 为 React 应用，共享 `src/shared/**` 与 `src/lib/**`。

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| 无强制违反项。原则四的「v1 = P1+P2 而非全量 spec」已在上文显式论证（用户确认，且 P3 为面向技术用户的独立可交付增量） | — | — |
