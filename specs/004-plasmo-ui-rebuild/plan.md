# Implementation Plan: Plasmo 底座与全新界面重构

**Branch**: `004-plasmo-ui-rebuild` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/speckit.specify` → `specs/004-plasmo-ui-rebuild/spec.md`

---

## Summary

TimeLens v0.3.0 已交付：自建 Vite 三次构建 + 手写 CSS 的工具栏弹窗，界面中文，配置能力以紧凑表单堆叠在弹窗内。

本轮是一次**整体重构**，不是增量迭代：底层换成 Plasmo，界面全面改用 shadcn/ui + 英文文案，主页从「设置面板」变成「时间戳 / 日期时间 → 各时区当地时间」的双向转换器，站点默认全局启用、逐站点关停并跨设备同步，日期时间格式从 4 个固定预设变成用户自维护的可拖动列表。

**交付范围**（**5 个用户故事一次性交付** —— 用户于 2026-12-20 确认接受整体体量，不拆分为薄切片；按优先级排序）：

| 故事 | 优先级 | 内容 | 依赖 |
|------|--------|------|------|
| **US1** | P1 | 时间戳 → 各时区当地时间（弹窗主页） | 独立 |
| **US2** | P1 | 日期时间 → 各时区当地时间（同页切换输入类型） | 独立（与 US1 共享时区清单） |
| **US3** | P1 | 时区清单：搜索添加 / 拖动排序 / 行内删除确认 / 复制 | 独立 |
| **US4** | P2 | 自定义格式串列表（增删改、拖动排序、实时预览） | 独立（格式下拉依赖它） |
| **US5** | P2 | 站点默认启用 + 逐站点关停 + 跨设备同步 | 独立（不回归约束） |

**技术方案**：

- **构建底座**：**Plasmo 0.90.5**（内部为 Parcel 2.9.3）替换自建 Vite 三次构建。既有 `src/` 业务代码按 Plasmo 的文件约定重排，**逻辑层零重写**。
- **样式**：**shadcn/ui**（CLI 2.x 的 v3 流程）+ **Tailwind CSS 3.4.x**（经 `postcss` + `autoprefixer`）。**不上 v4** —— v4 在 Plasmo 0.90.5 上构建失败（research.md D6）。令牌沿用 Figma 原型里的 shadcn 主题（`--primary:#171717`、`--radius-2xl:18px`、`--size/xs:12px`）。
- **界面语言**：全英文；IANA 时区 ID、ISO、JMESPath、Plasmo 等专有名词保留原拼写。
- **存储**：本地配置继续走 `chrome.storage.local`；**新增** `chrome.storage.sync` 承载「被关闭站点清单」（每站点一个键），其余配置**不进同步**。
- **权限**：`host_permissions` 改为声明式全站 + 声明式 `content_scripts.matches`（这是「默认全局启用」的必然代价，安装提示会变化）—— **已于 2026-12-20 经用户明确批准**（章程原则九）。
- **依赖**：新增 Plasmo + Tailwind + shadcn 组件树 + Radix 原语；既有 `@jmespath-community/jmespath` 不变（批量转换页保留并重做视觉）。

**关键技术决策**（详见 [research.md](./research.md)）：

| # | 决策 | 关键理由 |
|---|------|---------|
| D1 | 构建底座换 Plasmo，**业务逻辑层零重写** | `src/lib/**` 是纯函数层（无 `chrome.*`、无 DOM），换底座不影响；重写它属于违反原则八的过度设计 |
| D2 | Tailwind **锁 v3.4.x** + `postcss` + `autoprefixer`（**不上 v4**） | Plasmo 官方只文档化 v3；**v4 在 Plasmo 0.90.5 上是坏的**（Parcel 2.9.3 解析不了 `jiti` 的 `node:` 导入，issue #1188，上游 PR #1346 未合并）。绕过要 patch 两个传递依赖，构建不可复现（research.md D6） |
| D3 | 被关闭站点清单：**每站点一个 `chrome.storage.sync` 键**，而非一个数组项 | 单项 8KB 上限下，一个数组项会在几十个站点后溢出；per-item 键同时让同步的冲突合并变成「按站点独立」，天然符合需求 |
| D4 | 权限改为**声明式**全站 `host_permissions` + `content_scripts.matches` | 「默认全局启用」要求用户访问任意站点时即可注入；声明式内容脚本是唯一无需逐站点授权的路径 |
| D5 | 弹窗 **400px 固定宽 + `max-height`**，**四段式 flex 布局**，时区清单是唯一滚动区 | Chrome 弹窗硬上限 800×600；原型首页 732px 超限，必须让清单弹性收缩 |
| D6 | 所有下拉用 **Popover + Command**，**不用** Radix `Select`、**不用**原生 `<select>` | **理由经检索修正**：原生 `<select>` 在 Chrome 里其实安全（2009/2010 已修 issue 40330897），真正的坑是 **Radix `Select` 强制包 `RemoveScroll`**，往 `body` 注入 `overflow:hidden !important` + `margin-right:15px !important` → 冻结列表滚动、放大文档 `scrollWidth`（触发 541684116 的 800px 回归）、拦截滚动事件；且 Radix `Select` **根本不可搜索**。`Popover`（`modal={false}`）不改 `body`，同时满足「可搜索」「分组」「限高不出界」（research.md D7b） |
| D7 | 图标**统一 lucide**，等宽字体用 **shadcn 默认等宽栈** | 原型混用 hugeicons/lucide；Roboto Mono 需单独下载字体文件，违反 FR-006 |
| D8 | 拖动排序用 **pointer events**（`setPointerCapture`）实现，不用 HTML5 `dragstart` | 弹窗内 HTML5 DnD 的事件派发与拖拽影像在 Chromium 上有已知不稳定；pointer events 路径更可控 |
| D9 | 日期时间格式引擎**自研**（约 15 个记号，格式化 + 解析双向），不引入 date-fns / dayjs / luxon | 引入库等于引入**第二套**记号语义，违背「沿用既有记号体系」；且需保留既有代码刻意手算 AM/PM 的 ICU 防御（research.md D2） |
| D10 | 时区检索索引**扩展**（补国家 / 缩写 / 偏移三个维度 + 洲分组元数据），不引入倒排索引 | FR-044 当前 3/4 关键词不命中；419 条目录线性扫描实测 66ms 已在 100ms 预算内，倒排索引属为假想规模做的通用化（research.md D1） |
| D11 | 站点启用改为**拒绝清单**（`disabledSite:<origin>`），`site-permissions.ts` 大部分作废 | 「默认全局启用」使逐站点授权失去意义；判定只看拒绝清单（research.md R0.4） |
| D12 | 新增 `@testing-library/react` + jsdom polyfill 装置 | Radix 组件在 jsdom 下无法直接交互；既有「规则外提」手法保留（research.md D4） |
| D13 | Plasmo 版本**精确锁定 0.90.5**（不跟 `latest`、不用 `lab` tag） | `lab` tag（0.65.4-lab.0）比 latest 还旧；`main` 未发布。构建必须可复现（research.md D5） |
| D14 | 内容脚本用 **`.ts`（非 `.tsx`）** | Plasmo 只为 `.tsx` 内容脚本打包 React 运行时；`.ts` 天然满足「内容脚本零依赖」分层约束（research.md D5）<br>⚠ **005 勘误（2026-12-27）**：这条**理由**已被实测推翻 —— Plasmo 按**导入图**决定打包内容，`.ts` 入口 `import` 了 React 就**照样**被打包（实测 238 KB）。**结论保留、理由更换**：入口仍用 `.ts`，因为 `.tsx` 会被 Plasmo 自动包装成 Content Script UI 并渲进**页面 DOM**（research.md D5 的「005 勘误」行 / `specs/005-brand-refresh/research.md` D5） |
| D15 | 沿用既有 `src/shared/storage.ts`，**不引入** `@plasmohq/storage` | 后者只是 `chrome.storage` 的薄封装；本项目的规范化逻辑（丢弃非法 ID / 压紧 order / 夹取时长 / 失效选择回退）是资产（research.md D5） |
| D16 | Radix 用**各个 `@radix-ui/react-*` 包**，不用新版统一包 `radix-ui` | **理由经实测修正**：体积上两者**完全等价**（A/B 实测 259.26 vs 259.24 kB，`sideEffects: false` 摇树生效）；真正的原因是 shadcn `new-york` 组件源码的 import 路径就是各个包，统一包是 v4 时代 `radix-*` 风格的产物（research.md D8） |
| D17 | `darkMode: 'media'`，深色令牌放 `@media (prefers-color-scheme: dark)` | 这是对 shadcn v3 默认 `class` 策略的**刻意偏离** —— 弹窗里的 `prefers-color-scheme` 跟随 Chrome 外观设置，零 JS 且不受扩展 CSP 的内联脚本限制（research.md D7 / D8） |
| D18 | **跳过** shadcn 的独立 `combobox` 组件，用 **Popover + Command** | `radix-*` 风格的 `combobox` 实际包的是 **Base UI**，实测单独带来 **+117 kB raw / +40 kB gzip**；且 Base UI 的 API 与 Radix 不同（`render` 而非 `asChild`）→ 混用两套原语不划算。Popover+Command 还额外满足「可搜索」「可分组」「限高不出界」（research.md D8） |
| D19 | **不引入字体包**，用系统字体栈 | shadcn 默认装 `@fontsource-variable/geist`，实测 5 个 woff2 子集共 **76 kB**；系统栈零加载、零 `web_accessible_resources` 声明（research.md D8） |

---

## Technical Context

**Language/Version**: TypeScript **6.0.3**（`strict: true`，target ES2022，module ESNext）
> **注意**：Plasmo 0.90.5 内部捆绑 TypeScript 5.8.2 用于其 Parcel 转译。本项目**保留 TS 6.0.3** 作为 `tsc --noEmit` 类型门禁的唯一来源；Plasmo 自带的 TS 仅用于转译，不作为类型权威。

**Primary Dependencies**:

| 用途 | 选型 | 版本 | 说明 |
|------|------|------|------|
| 构建 | **plasmo** | **0.90.5** | 🆕 替换 Vite；内部 Parcel 2.9.3 |
| 样式 | **tailwindcss** + **postcss** + **autoprefixer** | **3.4.x** | 🆕 **锁 v3** —— v4 在 Plasmo 0.90.5 上是坏的（research.md D6） |
| 组件 | shadcn/ui 组件（源码入仓） | CLI **2.x**（v3 流程） | 🆕 组件源码进 `src/components/ui/`，非运行时依赖。CLI 本体 MUST 保持 **devDependency**（Node CLI，MUST NOT 进扩展 bundle） |
| 组件（缺失项） | `input-group` 等 legacy `new-york` 未收录的组件 | — | 🆕 **手写**（纯 div + Input，无第三方依赖） |
| UI 原语 | `@radix-ui/react-*`（**各个包**：`switch` / `slider` / `popover` / `toggle-group` / `tooltip` / `label` / `slot`） | 见 research.md D8 | 🆕 shadcn v3 流程的组件源码 import 的是各个包；统一包 `radix-ui` 是 v4 时代产物，与 v3 组件源码不匹配 |
| 命令面板 | `cmdk` | **1.1.1** | 🆕 Command 组件底层 |
| 工具类 | `clsx` + `tailwind-merge` + `class-variance-authority` | 2.1.1 / **2.x** / 0.7.1 | 🆕 `cn()` 与组件 variant；`tailwind-merge` MUST 用 **2.x**（v3 类名匹配） |
| 图标 | `lucide-react` | **1.94.0** | 🆕 统一图标库（D7） |
| 动画 | `tailwindcss-animate` | **1.0.7** | 🆕 Tailwind **v3** 对应的 shadcn 动画（**不用** v4 的 `tw-animate-css`） |
| UI | React + react-dom | **19.3.1** | 不变 |
| JSON 查询 | `@jmespath-community/jmespath` | **1.6.0** | **不变**——仍在批量转换页 |
| 扩展 API 类型 | `@types/chrome` | **0.3.10** | 不变 |
| 测试 | Vitest **5.1.2** + jsdom **31.0.1** | | 改 import 路径；新增用例 |
| 组件测试 | **@testing-library/react** + **@testing-library/user-event** | 🆕 | shadcn/Radix 组件在 jsdom 下需 `PointerEvent` / `ResizeObserver` / `matchMedia` polyfill |
| shadcn CLI | **2.x**（v3 流程） | 🆕 | 最新 CLI 默认 v4 + `tw-animate-css` —— 与 Plasmo 不兼容（research.md D6 / D8） |
| 测试 polyfill | jsdom polyfill 装置（`setupFiles`） | 🆕 | Radix 交互测试的前置 |
| 规范/校验 | ESLint **10.16.0** + typescript-eslint **8.74.0** + Prettier **3.10.2** | | `tsc --noEmit` 作为类型门禁 |
| 打包 | archiver **8.0.0** | | 不变；`plasmo package` 亦可产出 zip |

> **运行时第三方依赖矩阵（变更点）**：

| 上下文 | v0.3.0 | v0.4.0 |
|--------|--------|--------|
| content script | 0 | **0**（保持不引入 React 与 UI 库） |
| service worker | 0 | **0** |
| popup | React | React + **Radix + cmdk + lucide** |
| batch | React + JMESPath | React + JMESPath + **Radix + lucide**（视觉重做） |
| options | —（已移除） | — |

> ✅ **content script 与 service worker 的第三方依赖仍为 0** —— 页面内浮层维持手写 DOM，不引入 shadcn/ui。

**Storage**: `chrome.storage.local`（本地配置）+ `chrome.storage.sync`（**新增**，仅被关闭站点清单）

| 键 | 介质 | 类型 | 变更 |
|----|------|------|------|
| `settings.timezones` | local | `TimezoneConfig[]`（≤3） | 结构不变；上限从「不设」改回 **3** |
| `settings.dateTimeFormat` | local | `DateTimeFormatId` | **删除**（格式从预设改为用户列表） |
| `settings.dateTimeFormats` | local | `DateTimeFormatItem[]` | 🆕 用户自维护的格式列表 |
| `settings.autoDismissMs` | local | `number` | 值域 `[3000, 30000]`，上限从 10s → **30s** |
| `settings.searchHistory` | local | `SearchHistoryEntry[]` | 结构不变；上限 10 条 |
| `settings.recentTimezones` | local | `RecentTimezoneEntry[]` | 🆕 Recent 分组（最近 3 条添加） |
| `settings.selectedFormatId` | local | `string` | 🆕 **全局**选中的格式（取代 `settings.siteFormat`） |
| `disabledSites.mirror` | local | `Record<origin, number>` | 🆕 拒绝清单的本地镜像（离线兜底） |
| `disabledSite:<origin>` | **sync** | `number`（关闭时间戳 ms） | 🆕 每站点一个键（D3） |

> **同步范围严格限定为「被关闭站点清单」**（FR-012）：时区清单、格式列表、时长等其余配置**只存本地**。

**Testing**: Vitest 5.1.2（`tests/unit/**/*.test.ts`，jsdom）+ Chrome 手工验证（弹窗尺寸、浅色/深色、权限提示、跨设备同步）
> **TZ 设置不变**：`vitest.config.ts` 顶层 `process.env.TZ = process.env.VITEST_Z ?? 'UTC'`。

**Target Platform**: 桌面 Chromium（Chrome / Edge 等），Manifest V3。不支持移动端浏览器与 Firefox（非 Chromium 内核）

**Project Type**: browser-extension（纯前端，无服务端运行时）

**Performance Goals**:

| 指标 | 目标 | 来源 | v0.3.0 实测 |
|------|------|------|-----------|
| 弹窗呈现延迟 | ≤ 100ms | SC-004 | 已达标；**本轮不得劣化**（Radix + Tailwind 引入后重测） |
| 时区检索响应 | ≤ 100ms | FR-045 | 首次 ≈66ms / 后续 <1ms |
| 搜索多维命中 | China / Beijing / CST / +8 均命中 Asia/Shanghai | FR-044 | ❌ **当前实现 3/4 不命中**，须扩展检索索引（research.md D1） |
| 弹窗宽度 | 400px | 原型校准 | 380px → 400px |
| 弹窗高度 | ≤ 600px（Chrome 硬上限） | D5 | 折叠态 ≈475px；**下拉展开态必须限高** |
| 包体积 | ≤ 1MB | SC-012 | 当前 360KB（zip 108KB）→ **实测预期 ~487KB raw / ~144KB gzip**（React 19 + 16 组件 + CSS，research.md D8） |
| 构建产物目录 | `build/chrome-mv3-prod/` | Plasmo 约定 | v0.3.0 是 `dist/` —— **路径变更** |
| 格式串解析 | ≤ 1ms / 次 | FR-033 | ❌ **当前不存在任何格式串解析器**，须新写记号引擎（research.md D2） |

**Constraints**:

- 包体积 ≤ 1MB（SC-012）；内存占用 ≤ 20MB
- 禁止远程代码与 `eval`；遵循 MV3 默认 CSP；**MUST NOT 从网络加载字体**
- **Chrome 弹窗硬上限 800×600**；失焦即销毁 JS 上下文 → MUST NOT 依赖 `blur` 提交数据
- **权限画像 MUST 扩大**（全站访问）—— 属 FR-054 与章程原则九要求的**单独确认**项，实现前需用户点头
- 界面文案**英文**；IANA ID / ISO / JMESPath / Plasmo 等专有名词保留英文
- 弹窗内 MUST NOT 使用 Radix `Select`（强制 `RemoveScroll` → 改 `body` → 触发 800px 宽度回归）或原生 `<select>`（FR-060；理由见 research.md D7b）
- **弹窗销毁模型**（精确）：同一浏览器窗口内任何部件被激活、或活动标签页改变 → 弹窗销毁；`Escape` 未被消费时销毁；`chrome.tabs.create` 默认 `active:true` 会销毁。切到**其它应用/窗口不会**销毁（research.md D7）
- 弹窗宽度 MUST 挂在 `html`（ICB 基准），MUST NOT 挂 `body`；`body` MUST NOT 是滚动容器
- **内容脚本 MUST 保持零 React / 零 UI 库**（既有分层约束）——页面内浮层维持手写 CSS，不引入 Tailwind/shadcn（research.md D3）
  > ⚠️ **已被 005 推翻**（2026-12-27，`005-brand-refresh`）：用户授权浮层改用 React + shadcn/ui。
  > 浮层现引入 React + Tailwind；**入口仍为 `.ts`**（实测：`.tsx` 内容脚本会被 Plasmo
  > 自动包装进页面 DOM）。详见 `specs/005-brand-refresh/contracts/overlay-ui.md`。
- **既有 19 个测试文件 MUST 全部保留**，仅改 import 路径；业务规则 MUST 继续外提到非 React 模块（research.md D4）

**Scale/Scope**:

- 单用户本地扩展，无账号、无自有服务端、无遥测
- 时区清单 1–5 条（上限由 3 放宽到 5）；时区全量目录 ~419 条（不变）
- 日期时间格式列表**不限条数**（用户自维护）；Recent 分组 3 条
- 弹窗承载 4 段（头部 / 输入区 / 弹性时区清单 / 底部），纵向单列
- 被关闭站点清单**长度不设上限**（受同步通道容量约束，见 research.md D3）

---

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

### 原则门禁

| # | 原则 | 门禁判定 | 结论 | 依据 |
|---|------|---------|------|------|
| 一 | 用户优先设计（不可妥协） | 是否简单、美观、直觉 | ✅ PASS | 主页从「一堆设置表单」变成「一个转换器」；设置收进同一弹窗的覆盖视图，零页面跳转。**代价**：弹窗内交互密度高 → 由四段式布局 + 弹性滚动区化解（FR-058） |
| 二 | MVP 优先开发 | 是否按 P1/P2/P3 独立可交付 | ✅ PASS | US1/US2/US3 (P1) 构成可上线的最小增量；US4/US5 为增量价值 |
| 三 | Chrome 扩展最佳实践 | MV3 / CSP / 权限 / 性能 / 分发 | ✅ PASS（**已确认**） | MV3 不变；无远程代码；**权限画像扩大**（全站访问）—— FR-054；章程原则九要求的**单独确认已于 2026-12-20 取得用户批准** |
| 四 | 最小可用优先交付（不可协商） | 是否收敛到「能部署、能用」 | ⚠️ PASS（带论证） | 见下方复核表「19 处非平凡设计均有硬性约束驱动」 |
| 五 | 不确定先确认（不可协商） | 是否已就歧义提问 | ✅ PASS | 已用交互式选项确认 **16 项**：同步机制、承载形态、批量转换去留、原型 3 项视觉、澄清 7 项、权限/章程/交付范围 3 项（见 spec「澄清记录」） |
| 六 | 逐任务确认（不可协商） | 是否一次只做一个任务 | ➡️ 适用于实现阶段 | 由 `/speckit.tasks` 与实现阶段执行 |
| 七 | 决策以选项形式提出 | 是否以可点击选项给出 | ✅ PASS | 全部 16 项决策均以 A/B/C 具体选项提交，用户逐项拍板 |
| 八 | 显式非目标（YAGNI） | 是否显式列出推迟项 | ✅ PASS | 见下方「显式非目标」章节 |
| 九 | 越界改动需先确认（不可协商） | 是否触碰其他模块约定 | ✅ PASS（**全部已确认**） | 构建底座（Vite → Plasmo）、样式体系（手写 CSS → shadcn）、存储介质（新增 sync）、权限画像，四项均触及其他模块约定 → **权限项已于 2026-12-20 单独确认**，其余三项已由用户在选项中明确拍板 |
| 十 | 缺陷修复五步流程 | 是否为缺陷修复任务 | ➡️ 不适用 | 本计划为新功能实现 |
| 十一 | 先查现成方案（不可协商） | 是否已检索现成实现 | ✅ PASS | Phase 0 已检索：Plasmo 官方文档与源码、shadcn/ui v4 文档与 registry、Chromium 弹窗与同步源码、项目内 11 个可复用模块。结论见 [research.md](./research.md) |

### 附加约束门禁

| 约束 | 门禁判定 | 结论 | 依据 |
|------|---------|------|------|
| 技术栈：MV3 + TypeScript、纯前端、包管理器一致 | MV3+TS？无服务端？包管理器？ | ✅ PASS | Plasmo 产出 MV3；仍纯前端；**继续用 pnpm** |
| 平台：仅桌面 Chromium | 是否引入移动端/非 Chromium 适配 | ✅ PASS | 仅针对 Chromium |
| 界面语言中文、专有名词保留英文 | 文案策略 | ❌ **FAIL（已获授权放宽）** | 用户本轮总体原则 2 要求**界面全英文**。spec「章程偏离说明」已逐条记录；**建议随本规格修订章程** |
| 功能边界：不支持非 Unix 时间戳、反向转换、跨设备同步、JSONPath | 是否越界实现 | ❌ **FAIL（已获授权放宽）** | 「跨设备同步」按用户需求 3 放开，**且仅限被关闭站点清单**（FR-012）；其余边界不变 |
| 时区配置：≤3 个、名称/城市名检索、10 条搜索历史 | 3 条上限？检索？历史？ | ✅ PASS | 上限先恢复为 3（澄清裁决），后按用户反馈**放宽到 5**（2026-12-21 会话）；历史 10 条不变；检索**增强**为多维关键词（FR-044），是「按名称或城市名检索」的超集 |
| 日期时间格式：3–5 预设、默认、显示顺序、字号 | 预设数？默认值？顺序？字号？ | ❌ **FAIL（已获授权放宽）** | 开放用户自维护的格式串列表（FR-018~FR-026）；默认仍为 `YYYY-MM-DD HH:mm:ss`（列表首项）；**页面内浮层的显示顺序与字号一并改为完整格式**（FR-052，澄清裁决） |
| 弹窗行为：可拖动；自动消失默认 5s 可配 3–10s；DOM 变更即关闭 | 拖动？计时？DOM 变更？ | ⚠️ PASS（带放宽） | 拖动与 DOM 变更即关闭**不变**；自动消失**上限放宽到 30s**（FR-028），其余不变 |
| 页面启用状态：默认全站不启用、按域名持久化 | 默认关闭？持久化？ | ❌ **FAIL（已获授权放宽）** | **默认反转为启用**，逐站点关停；粒度为 origin（FR-010） |
| 静默失败：非法时间戳不显示任何 UI、不报错 | 是否会弹错误？ | ✅ PASS | 时间戳识别路径零改动；弹窗内的错误提示是**设置操作**的失败反馈，与「非法时间戳静默」不冲突 |
| 权限：仅声明必需的最少权限、解释用途 | 权限集是否最小 | ✅ **PASS（已获用户批准）** | 「默认全局启用」**必然**要求全站访问权限（research.md D4 / D9）。这是需求 2 的代价，不是可选项 → **2026-12-20 已按原则九单独取得用户批准** |
| 数据存储：仅本地、不上传 | 是否外发 | ⚠️ PASS（**带放宽**） | 不上传任何**自有服务端**；被关闭站点清单走浏览器自带同步通道（用户浏览器账号，非本项目服务器）→ 无自建后端、无隐私政策改动 |
| 性能预算：弹窗 100ms / 内存 20MB / 包体 1MB / 检索 100ms | 是否满足 | ✅ PASS | Tailwind 产物为按需生成；Radix 按组件引入；预期包体 ~450KB（预算 1MB）；检索增强后仍 <100ms |
| 时间戳识别：10 位秒级 + 13 位毫秒级、仅单一连续数字序列 | 识别规则 | ✅ PASS | 完全不变；主页的 10 位+三位小数识别是**同一套**规则的扩展视图（FR-031），不改变识别逻辑 |

**门禁结论**：5 项附加约束因用户本轮需求被显式放宽（界面语言、跨设备同步、自定义格式串、默认启用、页面内格式顺序），均已在 spec「章程偏离说明」逐条记录，并**已于 2026-12-20 修订章程（v1.3.0 → v1.4.0）**；全站访问权限**已获用户单独批准**。**无未授权的违反项、无未决确认项。**

### 19 处非平凡设计的硬性约束驱动（原则四论证）

| 设计 | 硬性约束 |
|------|---------|
| Plasmo 替换 Vite（D1） | 用户总体原则 1「底层改为使用 plasmo 框架实现」——硬性要求，非偏好 |
| Tailwind 锁 v3 而非 v4（D2） | v4 与 Plasmo 0.90.5 不兼容（Parcel 2.9.3 解析不了 `jiti` 的 `node:` 导入，issue #1188；上游 PR #1346 未合并）；绕过需 patch 传递依赖 → 构建不可复现；shadcn/ui 对 v3 完全支持 |
| 每站点一个 sync 键（D3） | `chrome.storage.sync` 单项 8KB 上限；数组项在几十个站点后溢出且冲突会整体覆盖 |
| 声明式全站 `host_permissions`（D4） | 「默认全局启用」要求用户访问任意站点即注入；`activeTab` 与 `optional_host_permissions` 都做不到「无需用户操作即生效」 |
| 弹窗四段式 + 清单弹性滚动（D5） | Chrome 弹窗硬上限 800×600；原型首页 732px 超限 |
| Popover + Command 而非 Radix Select（D6） | **理由经检索修正**：原生 `<select>` 在 Chrome 里其实安全（2009/2010 已修 issue 40330897）；真正的坑是 **Radix `Select` 强制包 `RemoveScroll`**，往 `body` 注入 `overflow:hidden !important` + `margin-right:15px !important` → 冻结列表滚动、放大文档 `scrollWidth`（触发 541684116 的 800px 宽度回归）、拦截滚动事件；且 Radix `Select` 根本不可搜索。`Popover`（`modal={false}`）不改 `body`（research.md D7b） |
| 统一 lucide + 默认等宽栈（D7） | 原型混用两套图标库；Roboto Mono 需远程字体文件，违反 FR-006 |
| pointer events 拖拽而非 HTML5 DnD（D8） | HTML5 DnD 会进入**浏览器进程的系统级拖拽循环**（拖拽源可能在拖拽中途被销毁 → issue 40185449），且 OS 绘制的拖拽影像会溢出弹窗边界；pointer events 路径不进入该循环，且能顺带得到键盘等价路径（research.md D7） |
| Tailwind 锁 v3 而非 v4（D2） | v4 与 Plasmo 0.90.5 不兼容（issue #1188），绕过需 patch 传递依赖 → 构建不可复现；shadcn/ui 对 v3 完全支持 |
| Plasmo 版本精确锁定（D13） | Plasmo 自述 alpha，latest 已 19 个月未发；`lab` tag 更旧、`main` 未发布 |
| 内容脚本用 `.ts`（D14） | Plasmo 只为 `.tsx` 打包 React 运行时；`.ts` 是保住「内容脚本零依赖」的最直接手段<br>⚠ **005 勘误（2026-12-27）**：这条**理由**已被实测推翻（`.ts` 入口 `import` React 后照样打包，238 KB）；**结论保留、理由更换** —— `.tsx` 会被 Plasmo 自动包装进**页面 DOM**，故入口**仍**用 `.ts`（research.md D5 的「005 勘误」行） |
| 不引入 `@plasmohq/storage`（D15） | 既有存储层的规范化逻辑是可复用资产，换成薄封装等于重写 |
| Radix 用各个包而非统一包（D16） | shadcn v3 流程的组件源码 import 的是 `@radix-ui/react-*`；统一包与 v3 组件源码不匹配 |
| `darkMode: 'media'` 而非 shadcn 默认的 `class`（D17） | 弹窗的 `prefers-color-scheme` 跟随 Chrome 外观设置 → 零 JS 实现「跟随系统」，且不受扩展 CSP 限制 |
| 跳过 Base UI `combobox`（D18） | 实测单独 +40 kB gzip，且会混用两套原语（Radix + Base UI） |
| 不用字体包（D19） | Geist 的 5 个 woff2 子集共 76 kB；系统栈零加载 |
| 记号引擎自研（D9） | 第三方日期库带来**第二套**记号语义，与「沿用既有记号体系」冲突；且需保留既有代码手算 AM/PM 的 ICU 防御 |
| 检索索引扩展而非倒排索引（D10） | 419 条目录线性扫描实测 66ms，已在 100ms 预算内；倒排索引属为假想规模做的通用化 |
| 拒绝清单取代允许清单（D11） | 「默认全局启用」使逐站点主机授权失去意义；继续维护允许清单会与拒绝清单产生两套真相 |
| 新增组件测试库（D12） | Radix 组件在 jsdom 下需 `PointerEvent` / `ResizeObserver` / `matchMedia` polyfill 才能交互测试 |

---

## Phase 1 设计后复核

*设计产出后重新核对，确认设计本身没有引入新的违反项。*

| 检查维度 | 设计中的实际做法 | 结论 |
|----------|------------------|------|
| 是否引入了未经确认的权限 | 最终 `permissions` = **`["storage"]`**（比 v0.3.0 **少 2 项**：`scripting` / `activeTab` 均不再需要）+ **`host_permissions: ["http://*/*","https://*/*"]`**；**无 `sidePanel`**、**无 `tabs`**、**无 `clipboardWrite`**、**无 `identity`** | ✅ 全站权限**已于 2026-12-20 获用户批准**（原则九） |
| 是否引入了服务端/远程依赖 | 零自有服务端、零远程代码、零远程字体；同步走浏览器自带通道 | ✅ PASS |
| 是否违反「最小可用优先交付」 | 19 处非平凡设计均有硬性约束驱动；`src/lib/**` 中 `timestamp.ts` / `jmespath-batch.ts` **零重写**，`datetime-format.ts` / `timezone.ts` 按需扩展 | ✅ PASS |
| 是否违反「显式非目标」 | 已列出推迟项，均标注来源与理由 | ✅ PASS |
| 是否违反「不确定先确认」 | 16 项歧义全部用交互式选项确认，记录在 spec「澄清记录」 | ✅ PASS |
| 是否违反「静默失败」 | 时间戳识别路径零改动 | ✅ PASS |
| 是否违反「界面英文」 | 全部新文案英文；IANA ID / ISO / JMESPath / Plasmo 保留英文 | ✅ PASS（章程已建议修订） |
| 是否违反「数据仅存本地」 | 除被关闭站点清单（走浏览器同步通道）外，其余配置零外发 | ✅ PASS（章程已建议修订） |
| 是否违反「性能预算」 | 预期包体 ~450KB / 内存 ≤20MB / 弹窗 ≤100ms / 检索 ≤100ms；quickstart 有专项验证步骤 | ✅ PASS |
| 是否违反「数据仅存本地」 | 同步只写 `disabledSite:*`，**不引入自有服务端 / 账号体系**；本地镜像保证离线可用 | ✅ PASS（章程已建议修订） |
| 构建底座是否可复现 | Plasmo **精确锁 0.90.5**（不用 `latest` / `lab` / `main`）；Tailwind **锁 v3.4.x**（v4 与 Plasmo 不兼容） | ✅ PASS |
| 是否引入不必要的抽象 | 新增 shadcn 组件源码（入仓）+ 3 个业务组件 + 1 个记号引擎；`timestamp.ts` / `jmespath-batch.ts` **零重写** | ✅ PASS |
| 弹窗的物理约束是否被尊重 | 宽度挂 `html`、body 非滚动容器、文档滚动高度 ≤600px、无 `transform`/`filter` 祖先、下拉向上弹出并限高 | ✅ PASS |
| 权限是否最小 | 最终 `permissions` = `["storage"]`（比 v0.3.0 **少 2 项**）；未引入 `sidePanel` / `tabs` / `clipboardWrite` / `identity` | ✅ 全站 `host_permissions` **已获用户批准**（原则九） |
| 产物路径是否自洽 | Plasmo 产出的 manifest 与 `host_permissions` / `content_scripts` 声明一致；`public/manifest.json` 的迁移路径明确 | ✅ PASS |
| 契约文档是否覆盖外部接口 | 新增 3 份契约：存储与同步、弹窗布局与交互、权限与清单；其余契约**延续** v0.1.0~v0.3.0 | ✅ PASS |
| 是否引入不必要的新抽象 | 新增 shadcn 组件（源码入仓）+ 3 个业务组件；既有纯逻辑模块**复用不重写** | ✅ PASS |
| 是否会丢失既有能力 | 逐项核对 spec FR-001~FR-060 → 每条都有对应的复用模块或新组件 | ✅ PASS |
| 是否会引入「功能不见了」的空壳 | 批量转换页保留（FR-055/056）；页面内浮层不回归（FR-052） | ✅ PASS |

**复核结论**：设计未引入新的违反项；**章程已修订、全站权限已获批准，无未决确认项**。

---

## 显式非目标（推迟项 / v0.4.0 不做）

| 推迟项 | 来源 | 理由 |
|--------|------|------|
| 批量转换搬进弹窗 | spec 排除范围 | 已确认保留独立页 |
| 浏览器侧边栏承载主页 | spec 排除范围 | 需新增 `sidePanel` 权限，扩大权限画像 |
| 主页的键盘快捷键体系 | spec 显式非目标 | 与「重构 + 重设计」核心诉求无直接关系 |
| 时区清单的批量操作（多选删除、批量置顶） | spec 显式非目标 | 上限 5 条，批量操作用不上 |
| 格式串的可视化构建器 | spec 显式非目标 | 用户要的是直接写格式串 |
| 被关闭站点清单的查看 / 导出 / 批量恢复 | spec 排除范围 | 需求明确「不展示给用户」 |
| 主页的多标签页对照 | spec 显式非目标 | 需额外信息架构设计 |
| 主题自选配色 | spec 显式非目标 | 跟随系统深浅色已足够 |
| 批量转换结果的多种导出格式 | v0.2.0 推迟项 | 维持既有边界 |
| 页面内浮层的**交互**重做（拖动 / 固定 / 复制手感） | v0.2.0 推迟项 | 交互契约本轮不回归；仅统一其时区显示格式 |
| 端到端自动化测试框架 / 覆盖率目标 | v0.1.0 推迟项 | 工程化投入而非用户功能 |
| 格式列表的导入 / 导出 | 本轮新增 | 未在需求中提出 |

---

## Project Structure

### Documentation (this feature)

```text
specs/004-plasmo-ui-rebuild/
├── plan.md              # This file
├── research.md          # Phase 0 output —— 技术决策 + 检索结论
├── data-model.md        # Phase 1 output —— 实体、存储契约、验证规则
├── quickstart.md        # Phase 1 output —— 端到端验证指南
├── contracts/
│   ├── storage-sync.md       # 🆕 存储契约 + 同步语义
│   ├── popup-ui.md           # 🆕 弹窗布局与交互契约
│   └── manifest-permissions.md # 🆕 清单与权限契约
├── spec.md              # Feature specification (input)
├── checklists/
│   └── requirements.md  # Spec quality checklist (input)
└── tasks.md             # Phase 2 output (/speckit.tasks — NOT created by /speckit.plan)
```

> **契约的组织方式**：本轮的 3 份契约**扩展** v0.1.0~v0.3.0 的既有 `contracts/`，不取代它们。既有契约定义不回归的行为，本轮的契约定义增量行为。

### Source Code (repository root)

```text
src/
├── popup.tsx                 # 🆕 Plasmo 约定：工具栏弹窗入口（替代 src/popup/index.html）
├── background.ts             # 🆕 Plasmo 约定：service worker 入口（替代 src/background/service-worker.ts）
├── contents/
│   └── timelens.ts           # 🆕 Plasmo 约定：**`.ts`（非 .tsx）→ 不打包 React 运行时**
│                              #   （替代 src/content/index.ts；内容脚本零依赖约束天然保住）
├── tabs/
│   └── batch.tsx             # 🆕 Plasmo 约定：独立标签页（替代 src/batch/index.html）
├── style.css                 # 🆕 Tailwind v3 入口 + shadcn 令牌（替代 src/popup/popup.css）
├── content.css               # 🆕 内容脚本的手写 CSS（经 `data-text:` 注入 shadow root）
├── components/
│   ├── ui/                   # 🆕 shadcn/ui 组件源码（CLI 生成，入仓）
│   │   ├── button.tsx / switch.tsx / toggle-group.tsx / slider.tsx
│   │   ├── popover.tsx / command.tsx / tooltip.tsx / input-group.tsx
│   │   └── card.tsx / badge.tsx / separator.tsx / scroll-area.tsx / alert.tsx
│   ├── SiteSwitch.tsx        # 站点开关 + 域名
│   ├── ModeToggle.tsx        # 输入类型切换
│   ├── ConverterInput.tsx    # 输入框 + 刷新
│   ├── TimezoneRow.tsx       # 时区行（拖拽 / 行内删除 / 复制）
│   ├── TimezoneList.tsx      # 弹性滚动清单
│   ├── TimezoneCombobox.tsx  # 分组 + 多维搜索
│   ├── FormatCombobox.tsx    # 格式下拉
│   ├── FormatList.tsx        # 格式列表（编辑 / 行内删除 / 拖拽）
│   ├── FormatEditor.tsx      # 原地编辑态
│   ├── AutoDismissSlider.tsx # 时长滑块
│   └── SettingsView.tsx      # 设置视图（覆盖主页）
│
├── lib/
│   ├── utils.ts              # 🆕 shadcn 的 cn() helper（clsx + tailwind-merge@2）
│   ├── timestamp.ts          # ⬅ 扩展：暴露 10位/13位/带小数 三种形态的识别
│   ├── timezone.ts           # ⬅ 扩展：检索索引加国家 / 缩写 / 偏移 + 洲分组
│   ├── datetime-format.ts    # ⬅ 扩展：委托给记号引擎
│   ├── format-catalog.ts     # 🗑️ 删除（固定预设被格式列表取代）
│   ├── jmespath-batch.ts     # ⬅ 不变
│   └── format-parser.ts      # 🆕 记号引擎：格式化 + 解析双向
├── shared/                   # ⬅ 跨上下文共享层
│   ├── types.ts              # ⬅ 扩展：新增实体类型
│   ├── messages.ts           # ⬅ 扩展：站点关停 / 格式记忆
│   ├── storage.ts            # ⬅ 扩展：新增键 + sync 写入路径
│   ├── constants.ts          # ⬅ 扩展：上限与键名
│   └── batch-page.ts         # ⬅ 不变
├── content/                  # ⬅ 页面内浮层（保持无 React / 无 UI 库）
│   ├── popup-host.ts / popup-render.ts / popup-content.ts
│   ├── popup-drag.ts / popup-actions.ts / auto-dismiss.ts
│   └── content.css           # ⬅ 改动：时区行改用完整格式
└── types/css.d.ts

tests/
├── unit/                     # ⬅ 扩充：新增用例，路径随目录重排
└── fixtures/

assets/
└── icon.png                  # 🆕 Plasmo 自动生成 gen-assets/icon{16,32,48,64,128}.plasmo.png

package.json                  # ⬅ 改动：**`manifest` 字段**（清单覆写）+ 依赖 + 脚本
tsconfig.json                 # ⬅ 改动：extends plasmo/templates/tsconfig.base + 路径别名（~* 与 @/*）
components.json               # 🆕 shadcn CLI 配置（v3 流程）
tailwind.config.js            # 🆕 Tailwind v3 配置（darkMode / content 覆盖 src/components/ui/**）
postcss.config.js             # 🆕 PostCSS 接入（**必须是 .js，不能是 .cjs**）
```

> ⚠️ **`public/manifest.json` 与 `public/icons/` 全部作废** —— Plasmo 自己生成清单与图标。
> ⚠️ **构建产物目录从 `dist/` 变为 `build/chrome-mv3-prod/`**；`scripts/package.mjs` 由
> `plasmo package` 取代（research.md D5）。
> ⚠️ **`tsconfig.json` MUST 显式覆盖 Plasmo 基座的 `strict: false`** —— 本项目 MUST 保持
> `strict: true`；`verbatimModuleSyntax: true` 意味着类型导入 MUST 写 `import type`。

**Structure Decision**：沿用**单一项目**结构（Option 1）。理由不变：本扩展无服务端、无跨应用复用需求。本轮的结构变化集中在**「文件约定」层**——Plasmo 用文件名约定入口，取代 Vite 的多入口 HTML 映射。

### 与 v0.3.0 的文件映射（逐文件去向）

| v0.3.0 | v0.4.0 | 说明 |
|--------|--------|------|
| `src/popup/index.html` + `main.tsx` | `src/popup.tsx` | Plasmo 约定，HTML 由 Plasmo 生成 |
| `src/popup/App.tsx` | `src/components/**` + `src/popup.tsx` | 拆成业务组件，App 逻辑归入 popup.tsx |
| `src/popup/popup.css` | `src/style.css` | 手写 CSS → Tailwind v4 + shadcn 令牌 |
| `src/popup/components/*.tsx` (7) | `src/components/**` | 逐个重写为 shadcn 组件组合；逻辑不重写 |
| `src/batch/index.html` + `main.tsx` + `App.tsx` | `src/tabs/batch.tsx` | Plasmo 标签页约定；视觉重做 |
| `src/background/service-worker.ts` | `src/background.ts` | Plasmo 约定 |
| `src/content/index.ts` | `src/content.ts` | Plasmo 约定；**保持非 React** |
| `src/lib/*` | `src/lib/*` | **复用不重写**（仅按需扩展） |
| `src/shared/*` | `src/shared/*` | 扩展存储与类型 |

**关键分层约束（沿用 + 新增）**：

- `src/lib/**` MUST NOT 依赖 `chrome.*` 或 DOM —— **本轮保持**
- `src/content/**` MUST NOT 引入 React / shadcn / Radix —— **本轮保持**（页面内浮层继续手写 DOM）
- `src/shared/**` 是跨上下文共享层
- 🆕 `src/ui/**` 是 shadcn/ui 组件源码（**入仓**，非运行时依赖）—— 只被 `src/components/**` 与 `src/tabs/**` 引用，MUST NOT 被 `src/content/**` 引用
- 🆕 `src/components/**` MUST NOT 依赖「页面卸载后仍存活」的假设 —— 弹窗失焦即销毁，任何 MUST 持久化的状态必须**立即写入 `chrome.storage`**

---

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| 章程「附加约束 · 界面语言」要求界面中文 | 用户总体原则 2 明确要求「界面及文字全部使用英文」 | 界面语言是本轮重构的显式目标之一，不可用「同时提供中英切换」绕开——那会增加双倍文案维护成本且违背 YAGNI（原则八） |
| 章程「附加约束 · 功能边界」排除跨设备同步 | 用户需求 3 明确要求「需要跨设备同步记录」 | 采用**浏览器自带同步通道**而非自建服务端：零后端、零账号、零隐私政策改动，是实现该需求的最小路径 |
| 章程「附加约束 · 数据存储」要求仅存本地 | 同上 | 同上——「发送到远程服务」指的是本项目自有服务；浏览器账号同步通道由用户浏览器自身承载，且同步范围严格限定为被关闭站点清单 |
| 章程「附加约束 · 日期时间格式」禁止自定义格式串输入 | 用户需求 4.1 明确要求格式列表可增删改 | 预设无法覆盖用户真实诉求（如日志格式 `YYYY-MM-DD HH:mm:ss.SSS Z`），是核心功能而非增强 |
| 章程「附加约束 · 页面启用状态」要求默认不启用 | 用户需求 2 明确要求「页面默认启用本插件」 | 这是产品定位的反转，不是实现细节；关停清单同步是它的兜底能力 |
| 章程「附加约束 · 日期时间格式」规定展示顺序为「日期时间 + 偏移 + 时区 ID」 | 澄清裁决 Q7：页面内浮层与主页统一使用完整格式 | 全局一套格式优于两套；代价是浮层变宽，已在 FR-052 中约束「不遮挡被双击的原始文本」 |
| 章程「附加约束 · 弹窗行为」自动消失上限 10 秒 | 用户需求 4.2 要求 slider 上限 30 秒 | 用户显式指定；其余语义（默认 5s、拖动、DOM 变更即关闭）不变 |
| 构建底座由 Vite 换成 Plasmo | 用户总体原则 1 硬性要求 | 这是**用户指定的底座**，不是代理的技术选型；Vite 的多入口 HTML 映射方案无法满足「使用 plasmo 框架实现」的要求 |
