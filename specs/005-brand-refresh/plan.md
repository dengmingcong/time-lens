# Implementation Plan: TimeLens 品牌焕新（图标 / 主色 / Slogan / README / 浮层重构 / JSON 提取）

**Branch**: `005-brand-refresh` | **Date**: 2026-12-27 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/speckit.specify` → `specs/005-brand-refresh/spec.md`

---

## Summary

TimeLens v0.4.0 已交付：一套**中性灰阶**的 shadcn 界面 + 一个**手写 DOM**的页面内浮层。

本轮是一次**品牌层收敛 + 浮层重构**，分四块：

| 块 | 内容 | 从 → 到 |
|----|------|----------|
| **品牌层** | 图标、主色、slogan、README | 灰阶默认皮肤 → 电光蓝 `#0A84FF` 的品牌皮肤；README 从 7.2 KB 手册 → 落地页 |
| **浮层重构** | 页面内浮层改用 **React + shadcn/ui** | 手写 DOM + 独立样式表 → 与工具栏弹窗**同款**的 shadcn 组件 |
| **多浮层** | 同时固定多个浮层 | 单例（`active: ActivePopup \| null`）→ **固定集合（≤5）+ 至多 1 个临时** |
| **JSON 提取** | 补回入口、改名、重做页面 | 入口**丢失**（`openBatchPage()` 无人调用）→ 弹窗头部入口 + shadcn 重做页 |

**技术方案**（详见 [research.md](./research.md)）：

- **图标**：SVG 是**唯一真相源**，位图是**构建期派生产物**（`sharp` 光栅化，挂在 `predev`/`prebuild`）。
  Chrome 不接受 SVG 清单图标，Plasmo 只扫 `assets/*.png` → 必须派生。
- **主色**：只改 `src/style.css` 的**一个令牌** `--primary` → `210.1 100% 52%`（= `#0A84FF`）；
  Tooltip 气泡与 `Badge` 默认变体**显式钉回中性色**；焦点环 `--ring` 本来就是独立令牌，不碰。
  ⚠️ 编码 MUST 实测复核（`210.1 100% 52%` → `rgb(10,132,255)` = `#0A84FF`）；
  前景用**白字**（业界通用做法，实测 3.65:1 —— 组件级 3:1 达标）。
- **浮层**：React 根**手动** `createRoot(shadowRoot)` 挂进**现有的 closed shadow root**；
  样式经 Plasmo 的 `data-text:` 管线编译成字符串注入影子根。
  ⚠️ **入口保持 `.ts`**（Q23）—— 实测证明 `.tsx` 会被 Plasmo 自动包装进**页面 DOM**。
- **多浮层**：共享**一份** `MutationObserver` + **一个** rAF 循环 + **一份** 样式表；
  宿主 `id` 唯一化。
- **JSON**：查询引擎 **JMESPath 零改动**；入口复用 `openBatchPage()`（改名 `openJsonPage()`）；
  提取页补齐 shadcn `Textarea` + `Table`（registry 直取，**不装** CLI）。

**交付批次**（章程原则四「最小可用优先交付」，详见 [D11](./research.md#d11-三批交付章程原则四最小可用优先交付)）：

| 批次 | 内容 | 风险 | 依赖 |
|------|------|------|------|
| **① 品牌层** | 图标 + 主色 + slogan + README（文字部分） | **零** | — |
| **② 浮层重构 + 多浮层** | React + shadcn 浮层 + 多浮层共存 | **高** | ① 的主色令牌 |
| **③ JSON 入口 + 提取页** | 入口 + 页面重做 + 改名 | 中 | — |

---

## Technical Context

**Language/Version**: TypeScript **6.0.3**（`strict: true`）· React **19.3.1** · Node **≥20** · pnpm **10.11.0**

**Primary Dependencies**:

| 用途 | 选型 | 版本 | 本轮变更 |
|------|------|------|---------|
| 构建底座 | **plasmo** | **0.90.5**（精确锁定） | 不变 |
| 样式 | **tailwindcss** + `postcss` + `autoprefixer` | **3.4.19**（锁 v3，**不上 v4**） | 不变 |
| 组件 | shadcn/ui 组件源码（入仓） | `new-york` 变体 | **+`Textarea` + `Table`** |
| UI 原语 | `@radix-ui/react-*`（各个包） | 现有 7 个 | 不变 |
| UI | `react` + `react-dom` | **19.3.1** | **扩到内容脚本**（本轮新增） |
| 图标 | `lucide-react` | **1.94.0** | 不变（新增 `Braces` / `Copy` 等图标） |
| JSON 查询 | `@jmespath-community/jmespath` | **1.6.0** | **零改动**（FR-057） |
| **图标光栅化** | **sharp** | **0.33.5** | 🆕 **新增 devDependency**（构建期专用） |
| 测试 | Vitest **5.1.2** + jsdom **31.0.1** + `@testing-library/react` **16.3.0** | | 用例增补 |
| 规范 | ESLint **10.16.0** + typescript-eslint **8.74.0** + Prettier **3.10.2** | | 不变 |

> **运行时第三方依赖矩阵（本轮变更点）**：

| 上下文 | v0.4.0 | v0.5.0 |
|--------|--------|--------|
| content script | **0** | **React + ReactDOM**（本轮新增，浮层用） |
| service worker | 0 | 0 |
| popup | React + Radix + cmdk + lucide | 不变 |
| tabs（JSON 页） | React + JMESPath | + Radix（shadcn 组件） |
| **构建期** | plasmo（含 sharp 传递依赖） | **+sharp（直接依赖）** |

> ⚠️ **`sharp` 是构建期依赖，不进扩展运行时** → 不违反 FR-018。
> `pnpm.onlyBuiltDependencies` **已含 `sharp`** → 安装无需新的构建批准。

**Storage**: `chrome.storage.local`（本地配置）+ `chrome.storage.sync`（仅被关闭站点清单）
→ **本轮零变更**。固定浮层的数量与状态是**运行时内存态**（FR-048），MUST NOT 落盘。

**Testing**: Vitest 5.1.2（`tests/unit/**/*.test.ts`，jsdom，637 个用例全过）
+ Chrome 手工验证（弹窗 / 浮层 / 提取页，浅色 + 深色）
> **基线**：`pnpm test` → **45 个文件 / 637 个用例全过**（2026-12-27 实测）。

**Target Platform**: 桌面 Chromium（Chrome / Edge 等），Manifest V3。

**Project Type**: browser-extension（纯前端，无服务端运行时）。

**Performance Goals**:

| 指标 | 目标 | v0.4.0 实测 | 本轮 |
|------|------|-----------|------|
| 弹窗呈现延迟 | ≤ 100ms | 已达标 | MUST NOT 劣化 |
| **浮层出现延迟** | ≤ 100ms（章程） | 已达标 | **引入 React 后 MUST 实测**（SC-020）—— 实测见 research.md D6-b |
| 时区检索响应 | ≤ 100ms | ≈66 ms | 不变 |
| 包体积（zip） | ≤ 1 MB | **591,293 B**（0.56 MB） | **实测 770,760 B（73.5%）** ✅ —— 比投影的 ≈650 KB 大，差值全在 React 运行时（见 research.md D6-b） |
| 内容脚本体积（raw） | — | **57,035 B** | **实测 886,246 B**（其中 react-dom 占 820 KB；压缩后仅 190,827 B）—— 计划里「238 KB」的投影**低估了 React 19** |
| 弹窗 bundle（raw） | MUST NOT 变大 | **1,107,917 B** | **实测 1,110,493 B（+2,576 B）** —— 其中 +1,756 B 是 minifier 改名噪声、+820 B 是 US1 的图标；**零新逻辑** |
| 扩展图标（raw） | — | 1,963 B | 32,290 B（512×512 派生）→ zip **+6,206 B** |

**Constraints**:

- 包体积 ≤ 1 MB（zip 后）；内存 ≤ 20 MB。
- 禁止远程代码与 `eval`；遵循 MV3 默认 CSP。
- **权限画像 MUST 不变**：`permissions = ["storage"]` +
  `host_permissions = ["http://*/*","https://*/*"]`（FR-004）。
- 界面文案**英文**；IANA / ISO / JMESPath / Plasmo 等专有名词保留英文。
- **Tailwind 锁 v3.4.x** —— v4 的 `@property` 在影子根内会被浏览器忽略；v4 在 Plasmo 0.90.5 上构建失败。
- Plasmo **精确锁 0.90.5**；`data-text:` 管线是 Plasmo 内部实现 → 升级时 MUST 重跑 research.md D4 的对照实验。
- 浮层 MUST NOT 让宿主页的 `rem` / 根字号影响尺寸 → 一律 px。
- 浮层的样式 MUST NOT 经清单的 `css` 键投放（那会进页面文档）。

**Scale/Scope**:

- 时区清单 1–4 条（`MAX_TIMEZONES = 4`）；时区目录 419 条。
- **同时存在的浮层**：固定 ≤ **5** + 临时 ≤ **1** = 最多 6 个影子根。
- 固定浮层的上限是**运行时**约束，不持久化。
- 提取页分页 200 条/页。

---

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

### 原则门禁

| # | 原则 | 门禁判定 | 结论 | 依据 |
|---|------|---------|------|------|
| 一 | 用户优先设计 | 简单 / 美观 / 直观 | ✅ PASS | 浮层与弹窗**同款** → 用户不用在两套心智模型间切换；「扩展」入口带 tooltip + 无障碍名称（Q17 的可发现性要求） |
| 二 | MVP 优先开发 | 按 P1/P2/P3 独立可交付 | ✅ PASS | US1/US2/US3/US4 为 P1；US5/US6 为 P2。**分三批上线**（D11） |
| 三 | Chrome 扩展最佳实践 | MV3 / CSP / 权限 / 性能 / 分发 | ✅ PASS | 权限画像**零变化**（FR-004）；无远程代码；包体 591 KB → ≈650 KB，仍在 1 MB 内；性能预算的验证项写进 quickstart |
| 四 | 最小可用优先交付 | 收敛到「能部署、能用」 | ⚠️ PASS（带论证） | **三批交付**：① 零风险可独立上线；② 行为风险最高单独一批；③ 独立闭环。论证见下方「原则四论证」 |
| 五 | 不确定先确认 | 歧义已提问 | ✅ PASS | 规格阶段 **23 问**全部以交互式选项拍板；**Q23**（入口扩展名）在计划阶段用实测证据追加确认 |
| 六 | 逐任务确认 | 一次只做一个任务 | ➡️ 适用于实现阶段 | 由 `/speckit.tasks` 与实现阶段执行 |
| 七 | 决策以选项形式提出 | 可点击选项 | ✅ PASS | 23 项决策均以 A/B/C 具体选项提交 |
| 八 | 显式非目标（YAGNI） | 显式列出推迟项 | ✅ PASS | 见「显式非目标」章节 |
| 九 | 越界改动需先确认 | 触及其他模块 / 已定约定 | ✅ PASS（**已确认**） | 本轮推翻 4 条已定约定（浮层零 UI 库、入口扩展名、浮层版式、旧蓝），用户**已逐条授权**；Q23 的修正也已单独确认 |
| 十 | 缺陷修复五步流程 | 是否为缺陷修复 | ➡️ 不适用 | 本计划为新功能实现（入口缺失是**实现漏项**，规格阶段已查明并作为新需求 FR-051 处理，不走缺陷流程） |
| 十一 | 先查现成方案 | 是否已检索 | ✅ PASS | Phase 0 实测了 Plasmo 的 `data-text:` / `.tsx` 包装 / 图标扫描三条管线，检索了 shadcn registry（`Textarea`/`Table` 可达、零依赖），并盘点了项目内 10 项可复用资产 → [research.md](./research.md) |

### 附加约束门禁

| 约束 | 门禁判定 | 结论 | 依据 |
|------|---------|------|------|
| 技术栈：MV3 + TS、纯前端、pnpm、Plasmo 锁版、Tailwind + shadcn | 逐条 | ✅ PASS | Plasmo 仍锁 0.90.5；仍纯前端；仍 pnpm；**Tailwind + shadcn 现在也覆盖浮层**（与约束方向一致） |
| 平台：仅桌面 Chromium | 是否引入移动端 | ✅ PASS | 仅 Chromium |
| 界面语言：英文 | 文案策略 | ✅ PASS | 全部新文案英文；`Time Lens — JSON`、tooltip `JSON`、aria-label 英文 |
| 功能边界：只支持 Unix 时间戳、不反向转换、**只用 JMESPath** | 是否越界 | ✅ PASS | **JMESPath 零改动**（Q16 裁决，章程无需修订）；本轮只改**入口、措辞、组件** |
| 时区配置：≤4 个、多维检索、10 条历史 | 逐条 | ✅ PASS | 全部不变；README 的「Up to 5」是**旧 README 的事实错误**，本轮按实现改正为 4（FR-013） |
| 日期时间格式：自维护列表、默认首项、既有记号、完整格式 | 逐条 | ✅ PASS | 零改动；浮层继续用「UTC 偏移 + IANA 标识 + 可读地名」的完整格式 |
| 弹窗行为：可拖动、自动消失 5s 可配 1–10s、DOM 变更即关闭 | 逐条 | ✅ PASS | **行为零变化**（FR-032）；只改**版式与配色** |
| 页面启用状态：默认全站启用、逐站点关停、跨设备同步 | 逐条 | ✅ PASS | 零改动；关停时销毁**全部**浮层（FR-044，多浮层下的新要求） |
| 静默失败 | 识别路径零改动 | ✅ PASS | `detector.ts` 不动 |
| 权限：最少权限、解释用途 | 权限集是否最小 | ✅ PASS | `permissions = ["storage"]` **不变**；新增的只是内部实现，无任何新权限 |
| 数据存储：仅本地、不上传 | 是否外发 | ✅ PASS | 零新增持久化；提取页的 JSON 仍只在标签页内存里 |
| 性能预算：弹窗 100ms / 内存 20MB / 包体 1MB / 检索 100ms | 是否满足 | ✅ PASS（**待实测确认**） | 包体实测投影 ≈650 KB ✅；**浮层 100ms** 写进 quickstart 的**强制验证项**（SC-020） |
| 时间戳识别：10 位 + 13 位、单一连续数字序列 | 识别规则 | ✅ PASS | 零改动 |

**门禁结论**：**无未授权的违反项、无未决确认项。**
4 条被推翻的已定约定均**已获用户逐条授权**，其中「入口扩展名」一条在计划阶段
因**实测证据**被再次修正（Q23），也已由用户拍板。

### 原则四论证（为什么分三批，而不是一次全交）

| 非平凡设计 | 硬性约束驱动 |
|-----------|-------------|
| 分三批交付 | 章程原则四「先上线，再观察，再修」；浮层是**主频界面**且行为风险最高 → MUST NOT 与「零风险的品牌层」绑在一次发布里 |
| React 运行时进内容脚本 | 用户明确授权「浮层真的引入 shadcn + React」；浮层是**独立手写 DOM**（FR-033） |
| 入口保持 `.ts` | Plasmo 会自动包装 `.tsx` 内容脚本并渲进**页面 DOM**（实测证据见 research.md D5）→ 与 FR-034「唯一的 shadow root 挂载点」直接冲突 |
| Tailwind 经 `data-text:` 注入影子根 | FR-035 要求字符串注入；实测该管线会跑 PostCSS/Tailwind；普通 `import` 会让 preflight 泄漏进宿主页 |
| 令牌定义在 `:host` | FR-036：影子根里 `:root` 不生效；自定义属性跨边界继承 → MUST 显式声明压过继承 |
| 共享 1 observer / 1 rAF / 1 样式表 | FR-046 / SC-024：现状是每浮层一份；5 个浮层 = 5 份 → 线性膨胀不可接受 |
| 固定浮层上限 5 | Q13 用户自定；与「最多 4 个时区」量级一致 |
| 入口图标带 tooltip + 无障碍名称 | Q17 的可发现性硬要求 —— 这个入口当初就是「找不到」丢的 |
| registry 直取 `Textarea`/`Table`，不装 CLI | 两个组件零依赖；装 CLI = 整棵依赖树 + 网络（原则四/八） |
| JMESPath 零改动 | Q16 用户更正；章程「功能边界」无需修订 |

---

## Phase 1 设计后复核

*设计产出后重新核对，确认设计本身没有引入新的违反项。*

| 检查维度 | 设计中的实际做法 | 结论 |
|----------|------------------|------|
| 是否引入未经确认的权限 | 最终 `permissions = ["storage"]`、`host_permissions` 不变；**零新权限** | ✅ PASS |
| 是否引入服务端 / 远程依赖 | 零自有服务端、零远程代码、零远程字体 | ✅ PASS |
| 是否引入新的**运行时**依赖 | 内容脚本新增 React / ReactDOM —— **用户已明确授权**；`sharp` 是**构建期** devDependency | ✅ PASS（已授权） |
| 是否违反「最小可用优先交付」 | 三批交付；每批可独立部署 | ✅ PASS |
| 是否违反「显式非目标」 | 已列出推迟项（见下节） | ✅ PASS |
| 是否违反「不确定先确认」 | 23 项歧义全部交互式确认；Q23 追加确认 | ✅ PASS |
| 是否违反「界面英文」 | 全部新文案英文 | ✅ PASS |
| 是否违反「数据仅存本地」 | 零新增持久化；提取页 JSON 仍只在标签页内存 | ✅ PASS |
| 是否违反「性能预算」 | zip 591 KB → ≈650 KB（实测投影）；浮层 100ms 列为强制验证项 | ✅ PASS（待实测） |
| 是否会丢失既有能力 | FR-001~FR-058 逐条映射到任务（见 tasks.md 的追溯表） | ✅ PASS |
| 是否引入「功能不见了」的空壳 | 入口从「函数存在但没人调用」变成「有入口 + 有可达性测试」 | ✅ PASS |
| 宿主页是否会被污染 | 实测：只用 `data-text:` → 清单 `content_scripts[].css = []` → 页面零注入 | ✅ PASS |
| 页面内浮层是否仍隔离 | closed shadow root 保留；`all: initial` 保留；React 只在影子根内渲染 | ✅ PASS |
| 内容脚本**启动**是否被 React 拖慢 | React 是 `import` 即打包 → **启动时**加载 | ⚠️ 已知取舍 → quickstart 单列实测项 |
| 契约文档是否覆盖外部接口 | 新增 5 份契约（品牌令牌 / 图标管线 / 浮层 UI / JSON 页 / README 结构） | ✅ PASS |

**复核结论**：设计未引入新的违反项；**无未决确认项**。

---

## 显式非目标（推迟项）

| 推迟项 | 来源 | 理由 |
|--------|------|------|
| 影子根专用的 Tailwind 配置（`src/content/postcss.config.js`） | research.md D4 备选 | 技术上可行、实测省 ~12 KB；但多出「两份 Tailwind 配置 + 一条 cwd 相对路径」的脆弱性 → 等影子根真的变大再开 |
| 焦点环 `--ring` 改主色 | Q1 已裁决 | 中性焦点环在所有背景上都更稳 |
| `Badge` 默认变体改主色 | Q1 已裁决 | 当前业务里几乎未用，改了没收益 |
| 深色模式另设一个更亮的蓝 | FR-006 | 深浅共用一个基准值，靠前景色分档 |
| 浮层的批量操作（一次关掉多个 / 批量重排） | Q15 已否决 | 每个浮层只显示「关我自己的」语义最简单 |
| 固定浮层的跨页面继承 | FR-048 | 固定的是「这一次查看」 |
| 浮层位置自动避让 / 自动错开 | Q14 | 挪位会扔掉「浮层对应哪行文本」的空间线索 |
| README 的功能手册形态 / `docs/` 目录 / wiki | FR-024 / 非目标 | README 是落地页；细节归**商店描述**与扩展本身 |
| 截图自动化工具链（Puppeteer / Playwright） | 非目标 | 本机 Chrome 实拍即可 |
| 提取结果的导出（CSV / JSON / 剪贴板批量） | v0.2.0 推迟项 | 维持既有边界；本轮只加**行内复制** |
| 提取页的两栏（输入｜结果）布局 | Q19 已裁决 | 整页组件化重做，不改信息架构 |
| 深色模式专用的图标资源 | 非目标 | 同一份浅色矢量，靠透明角与尺寸解决 |
| 主题切换器 / 用户自选主色 | 非目标 | 跟随系统深浅色已足够 |

---

## 交付计划：三批（章程原则四）

### 批次 ① —— 品牌层（零行为风险）

| # | 任务 | 涉及文件 | 验收 |
|---|------|---------|------|
| 1.1 | 图标资产入仓：`assets/icon.svg` 入库；`assets/icon.png` 从 git 移除 + 加 `.gitignore` | `assets/`, `.gitignore` | 仓库里只有一份图标资产 |
| 1.2 | 新增派生脚本 `scripts/derive-icon.mjs`（sharp → 512×512 PNG）；失败即失败 | `scripts/derive-icon.mjs` | 删掉 `icon.png` 后构建仍成功 |
| 1.3 | 挂 `predev` / `prebuild` | `package.json` | `pnpm build` 自动派生 |
| 1.4 | `sharp` 加为 devDependency（锁 0.33.5） | `package.json` | `pnpm install` 无新构建批准 |
| 1.5 | 主色令牌：`--primary` → `210.1 100% 52%` = `#0A84FF`（浅 + 深共用）；前景 `--primary-foreground` → `0 0% 100%`（白字） | `src/style.css` | SC-002 / SC-003 / SC-010 |
| 1.6 | Tooltip 气泡 + `Badge` 默认变体**钉回中性** | `src/components/ui/tooltip.tsx`, `badge.tsx` | SC-004 |
| 1.7 | 标题旁图标改用矢量源（20px） | `src/popup.tsx` | SC-013 |
| 1.8 | slogan 三处逐字一致（清单描述 / 商店描述 / README 首行） | `package.json`, `README.md` | SC-005 |
| 1.9 | README 重写：落地页 + `## Features`(10) + `## Interaction details`(14)，删 5 个 `###` 小节与仓库结构树 | `README.md` | SC-012 / SC-014 / SC-015 |
| 1.10 | README 引用矢量源图标本身 | `README.md` | FR-014 |

### 批次 ② —— 浮层 React + shadcn 重构 + 多浮层

| # | 任务 | 涉及文件 | 验收 |
|---|------|---------|------|
| 2.1 | `assets` 无关；新建 `src/content/overlay/overlay-tokens.css`（`@tailwind` + `:host` 令牌） | 新文件 | D4 实测对照 |
| 2.2 | `popup-host.ts`：`host.id` 唯一化；暴露 `shadow` 供 React 挂载 | `src/content/popup-host.ts` | FR-042 |
| 2.3 | 新建 React 组件：`OverlayRoot` / `OverlayPanel` / `OverlayRow` / `OverlayActions`（+ `overlay-classes.ts`：shadcn `Button` 的 px 覆盖类名） | `src/content/overlay/*.tsx` | FR-033 |
| 2.4 | 行内复制（每个时区行一个图标） | `OverlayRow.tsx` | FR-030 / FR-031 |
| 2.5 | 右上角两个图标按钮（Pin / Close），带无障碍名称 | `OverlayActions.tsx` | FR-027 / FR-028 |
| 2.6 | 入口 `timelens.ts`：**移除**普通 `import '../content/content.css'`，只保留 `data-text:`；改用 `createElement()` 手动 `createRoot(shadowRoot)` | `src/contents/timelens.ts` | FR-034 / FR-035 / FR-039 |
| 2.7 | 多浮层模型：固定集合（≤5）+ 至多 1 个临时 | `src/content/overlay-manager.ts`（**新增**：集合模型抽成纯逻辑模块）+ `src/contents/timelens.ts`（接线） | FR-040 / FR-041 / FR-047 |
| 2.8 | 共享 observer / rAF / 样式表 | `src/content/auto-dismiss.ts`（共享控制器）+ `src/content/overlay/overlay-styles.ts`（共享 `CSSStyleSheet`） | FR-046 / SC-024 |
| 2.9 | 检测器排除**全部**宿主的点击 | `src/content/detector.ts` | SC-025 |
| 2.10 | 同步被推翻的约定注释（`content.css` / `timelens.ts` 头部） | 两处 | 见下方同步清单 |

### 批次 ③ —— JSON 入口 + 提取页重做

> ⚠️ **勘误（2026-12-30 · 用户拍板，Phase 8.5）**：批次 ③ 的「入口」已从
> 「一个直接开页面的 JSON 按钮」改成「**一个代表扩展的下拉菜单**」
> （lucide `Blocks`，名称 `Extensions`，菜单项叫 `JSON Timestamp Converter`），
> 且新标签页 MUST 开在**当前标签页的右边**（`index` = 当前活动标签页下标 + 1）。
> 详细口径见 `contracts/json-page.md` §0 / §1 与 `research.md` D8 的勘误注。

| # | 任务 | 涉及文件 | 验收 |
|---|------|---------|------|
| 3.1 | 补齐 shadcn `Textarea` + `Table`（registry 直取，零依赖） | `src/components/ui/textarea.tsx`, `table.tsx` | FR-055 |
| 3.2 | 弹窗头部加 **JSON** 图标入口（`Braces` + tooltip + aria-label） | `src/popup.tsx` | FR-051 / FR-052 |
| 3.3 | `openBatchPage()` → `openJsonPage()`；`tabs/batch.*` → `tabs/json.*`；`src/lib/jmespath-batch.ts` → `src/lib/json-extract.ts`（**逻辑零改动**，只改名 + 措辞） | `src/shared/`, `src/tabs/`, `src/lib/` | FR-053 / FR-058 |
| 3.4 | 提取页整页重做：`Textarea` + `InputGroup` + `Table` + `Badge` + `Separator` + 行内复制 | `src/tabs/json.tsx` | FR-055 / FR-056 |
| 3.5 | **可达性测试**：点入口 MUST 真能打开提取页 | `tests/unit/` | spec「边界情况」 |
| 3.6 | 全项目检索并清除「Batch conversion / 批量转换」 | 全项目 | SC-027 |
| 3.7 | 实拍截图（浅色 + 深色）并补进 README | `README.md` + `docs/` 截图 | FR-025 / SC-013 |

> **截图的排序约束**：3.7 MUST 在 ①②③ 全部完成后执行（FR-025：截图 MUST 反映本轮改动之后）。
>
> **占位图约定**（Phase 7 落地）：README 在批次① 就先引用
> `docs/screenshots/popup-{light,dark}.png`，本阶段放**明确标注**「Screenshot placeholder」的占位图；
> 3.7 / T054 实拍后由 T055 覆盖同名文件。占位图 MUST NOT 画成「看起来像真的」UI
> —— 那会变成 FR-025 禁止的 mockup。

---

## 本轮推翻的已定约定 · 同步清单（原则九）

> 005 规格要求「每一条 MUST 在 `/speckit.plan` 阶段同步修订对应文档，
> MUST NOT 留下新旧口径冲突」。以下**逐条列出要改哪、改成什么**，
> 实施时 MUST 逐条落地（不得跳过）。

| # | 被推翻的约定 | 同步对象 | 同步动作 |
|---|-------------|---------|---------|
| 1 | 内容脚本 MUST 零 UI 库依赖（MUST NOT 引入 Tailwind / shadcn / Radix） | ~~`src/content/content.css` 头部约束注释~~ → **`src/content/overlay/overlay-tokens.css` 头部**（旧样式表已整体删除，见第 4 行） | ✅ **已完成** —— 改为「浮层已引入 React + shadcn/ui（005 FR-033）；样式经 `data-text:` 注入影子根」 |
| 1b | 同上 | `specs/004-plasmo-ui-rebuild/plan.md`（技术约束表第 8 行）、`specs/004-plasmo-ui-rebuild/research.md`（D3 / D14） | ✅ **已完成** —— 勘误注已加（「该约束已被 005 推翻」），历史正文保留不改写 |
| 2 | 内容脚本入口 MUST 是 `.ts`（决策 D14） | `src/contents/timelens.ts` 头部注释 | ✅ **已完成** —— 改为「入口**仍为 `.ts`**：实测证明 `.tsx` 会被 Plasmo 自动包装进页面 DOM（005 Q23）；React 组件另放 `src/content/overlay/*.tsx`」 |
| 3 | 页面内浮层的版式与配色 MUST NOT 改动（Q1 裁决） | ~~`src/content/content.css` 头部约束注释~~ → **同 #1** | ✅ **已完成** —— 随 #1 一并改写（该文件已删除） |
| 4 | 浮层里的旧蓝 `#2563eb` MUST NOT 改（Q1 裁决） | ~~`src/content/content.css`（`.tl-action[data-active]`）~~ | ✅ **已完成** —— 旧样式表整体删除（`.tl-panel` / `.tl-row` / `.tl-action[data-active]` 与 `#2563eb` 全部消失），改用 `--primary` 令牌 |

> 同步动作归属：**批次 ② 的任务 2.10**（代码注释）与**批次 ② 的 1b**（历史文档勘误注）。

---

## Project Structure

### Documentation (this feature)

```text
specs/005-brand-refresh/
├── plan.md              # This file —— 本文件
├── research.md          # Phase 0 —— 15 条技术决策 + 实测证据 + 残余风险
├── data-model.md        # Phase 1 —— 实体、状态流转、验证规则
├── quickstart.md        # Phase 1 —— 端到端验证指南
├── contracts/
│   ├── brand-tokens.md      # 🆕 主色令牌契约 + 落点表 + 豁免项
│   ├── icon-pipeline.md     # 🆕 图标资产与派生管线契约
│   ├── overlay-ui.md        # 🆕 浮层 UI 契约（React+shadcn / 多浮层 / 隔离）
│   ├── json-page.md         # 🆕 JSON 入口与提取页契约
│   └── readme-structure.md  # 🆕 README 结构与清单契约
├── spec.md              # Feature specification (input)
├── checklists/
│   └── requirements.md  # Spec quality checklist (input)
└── tasks.md             # Phase 2 output (/speckit.tasks —— 本命令不生成)
```

> **契约的组织方式**：本轮的 5 份契约**扩展**既有 `specs/001~004/contracts/`，不取代它们。
> 既有契约（`popup-ui.md` / `popup-actions.md` / `manifest*.md` / `storage*.md`）定义**不回归**的行为。

### Source Code (repository root)

```text
assets/
└── icon.svg                  # 🆕 唯一真相源（入库）；icon.png 为派生产物（不入库）

docs/
└── screenshots/              # 🆕 README 的真实截图（T054 实拍 → T055 替换占位图）
    ├── popup-light.png
    └── popup-dark.png

scripts/
├── derive-icon.mjs           # 🆕 SVG → PNG（sharp）；失败即失败
└── post-build.mjs            # ⬅ 不变

src/
├── popup.tsx                 # ⬅ 改动：标题旁图标改矢量源；头部加「扩展」下拉菜单入口
├── style.css                 # ⬅ 改动：--primary 主色 + 深浅档；Tooltip/Badge 钉回中性
├── components/ui/
│   ├── textarea.tsx          # 🆕 shadcn Textarea（registry 直取）
│   ├── table.tsx             # 🆕 shadcn Table（registry 直取）
│   ├── tooltip.tsx           # ⬅ 改动：气泡底色钉回中性
│   ├── badge.tsx             # ⬅ 改动：默认变体钉回中性
│   └── …（其余 17 个不变）
├── components/
│   └── ExtensionsMenu.tsx    # 🆕「扩展」下拉菜单（Popover + role="menu"；菜单项数据驱动）
├── contents/
│   └── timelens.ts           # ⬅ 改动：保持 .ts；手动 createRoot(shadowRoot)；
│                              #   多浮层模型（固定集合 + 临时单例）；只留 data-text: 导入
├── content/
│   ├── popup-host.ts         # ⬅ 改动：host.id 唯一化；暴露 shadow；removePopupHosts()
│   ├── popup-actions.ts      # ⬅ 改动：行内复制 + 图标按钮（React 组件化后此文件的职责收窄）
│   ├── popup-render.ts       # ⬅ 改动：行渲染交给 React；保留定位/翻转/夹取
│   ├── popup-content.ts      # ⬅ 不变（纯逻辑：行生成 + 刷新条件）
│   ├── popup-drag.ts         # ⬅ 不变（pointer events 拖拽）
│   ├── detector.ts           # ⬅ 改动：排除「全部」宿主的点击
│   ├── auto-dismiss.ts       # ⬅ 改动：**共享** observer / rAF / 样式表
│   ├── overlay-manager.ts    # 🆕 多浮层模型（固定集合 + 至多一个临时；纯逻辑）
│   ├── content.css           # 🗑️ 手写样式表整体废弃 → 改为 Tailwind + :host 令牌
│   └── overlay/              # 🆕 浮层的 React 层
│       ├── OverlayRoot.tsx   #    React 根组件
│       ├── OverlayPanel.tsx  #    卡片外观
│       ├── OverlayRow.tsx    #    时区行 + 行内复制
│       ├── OverlayActions.tsx#    右上角图标按钮
│       ├── overlay-classes.ts#    shadcn Button 的 px 覆盖类名（rem 档 MUST 覆盖掉）
│       └── overlay-tokens.css#    @tailwind 指令 + :host 令牌（深色档）
├── tabs/
│   ├── json.tsx              # 🆕 改名 + 整页重做（原 batch.tsx）
│   └── tokens.tsx            # ⬅ 不变
├── shared/
│   ├── json-page.ts          # 🆕 改名（原 batch-page.ts）：openJsonPage() / JSON_PAGE_PATH
│   └── …（其余 12 个不变）
└── lib/                      # ⬅ 引擎逻辑不变（json-extract.ts：仅改名 + 措辞）

tests/
├── unit/
│   ├── json-page.test.ts     # 🆕 改名 + 组件构成守门
│   ├── json-entry-reachable.test.ts # 🆕 入口可达性（点它真能打开提取页）
│   ├── json-extract.test.ts  # 🆕 改名 + 新增 8 条「查询语言守门」用例
│   ├── content-overlay*.test.ts # 🆕 浮层（React + 多浮层）用例
│   └── …（其余 43 个文件保留）
├── fixtures/
│   └── json-samples.json     # 🆕 改名（原 batch-samples.json）
```

**Structure Decision**：沿用**单一项目**结构（Option 1）。理由不变：纯前端扩展、无服务端、
无跨应用复用需求。本轮的结构变化集中在**「浮层的实现形态」**——
`src/content/**` 从「手写 DOM」变成「React 组件 + 一个 CSS 入口」，
但**入口文件、shadow root 隔离机制、检测器、拖拽、剪贴板**全部沿用。

### 分层约束的变化（关键）

| 层 | v0.4.0 | v0.5.0 |
|----|--------|--------|
| `src/lib/**` | 纯函数（无 `chrome.*`、无 DOM） | **不变** |
| `src/shared/**` | 跨上下文共享层 | **不变**（仅 `batch-page.ts` → `json-page.ts` 改名） |
| `src/lib/**` | 纯函数（无 `chrome.*`、无 DOM） | **不变**（`jmespath-batch.ts` → `json-extract.ts`：**逻辑逐字未动**） |
| `src/components/ui/**` | shadcn 源码入仓 | **不变**（+2 个组件） |
| `src/components/**` | 业务组件 | **不变** |
| `src/content/**` | **零 React / 零 UI 库** | 🆕 **React + shadcn/ui**（本轮推翻，005 FR-033） |
| `src/contents/**` | Plasmo 入口（`.ts`） | **仍 `.ts`**（Q23），但**显式管理 React 运行时** |

---

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| 内容脚本引入 React + Tailwind（推翻「内容脚本零 UI 库」约定） | 用户明确授权「浮层真的引入 shadcn + React」；浮层是**手写 DOM**，与工具栏弹窗割裂成两个产品（005 US3） | 继续手写 CSS → 与 shadcn 令牌永远对不齐，违反 FR-029「与工具栏弹窗肉眼同款」 |
| 新增 `sharp` 直接依赖 | SVG→PNG 光栅化无现成方案；`sharp` 已在依赖树内但 pnpm 严格隔离使根目录**解析不到** | 换 `@resvg/resvg-js` → 多一个原生依赖，且 sharp 已被 `onlyBuiltDependencies` 批准、实测可用 |
| 入口**保持** `.ts`（与 005 规格早先的「改为 `.tsx`」相反） | 实测：Plasmo 会把 `.tsx` 内容脚本自动包装进**页面 DOM**（`createRoot(document.documentElement)`）→ 与 FR-034 冲突；且入口无 default export 时运行时抛错 | 改成 `.tsx` + `default () => null` → 页面里多一个空宿主 + 第二个 React 根，仍不满足「唯一挂载点」 |
| 影子根用**项目级** Tailwind 构建（不另开配置） | 多一份 Tailwind 配置 + 一条 cwd 相对路径的脆弱性，收益只有 ~12 KB（原则四/八） | 独立 Tailwind 配置 → 技术上可行（实测省 12 KB、弹窗类名零泄漏），但收益不抵复杂度 → 列为推迟项 |
| README 引入一张真实截图（增加仓库体积） | FR-025 要求真实截图；当前 README **零张图片** | 用示意图/mockup → 明确禁止；自动化截图工具链 → 非目标 |
