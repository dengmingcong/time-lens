---

description: "Task list for TimeLens 品牌焕新（图标 / 主色 / Slogan / README / 浮层重构 / JSON 提取）"
---

# Tasks: TimeLens 品牌焕新（图标 / 主色 / Slogan / README / 浮层重构 / JSON 提取）

**Input**: Design documents from `/specs/005-brand-refresh/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: 测试任务**包含在内**。依据：① `plan.md`「Project Structure」明确列出两个新的测试文件（`tests/unit/json-page.test.ts`、`tests/unit/content-overlay*.test.ts`）；② `spec.md`「边界情况」明确要求「补入口时 MUST 有对应的**可达性测试**（点入口 MUST 能打开提取页），MUST NOT 只测『按钮渲染出来了』」；③ 章程「开发工作流 §6 质量门禁」要求单元测试覆盖核心业务逻辑且全部通过；④ `contracts/overlay-ui.md` §5 / `contracts/json-page.md` §1.3 把可测行为写成了编号约束（O1–O24 / J1–J20）。其余靠 `quickstart.md` 的实测项与 Chrome 手工走查验收。

**Organization**: 任务按用户故事分组，每个故事可独立实现、独立测试、独立交付。
**交付批次**（`plan.md`「交付计划：三批」）：① 品牌层（US1 + US2 + US5 的文字部分）→ ② 浮层重构 + 多浮层（US3 + US4）→ ③ JSON 入口 + 提取页（US6）。**截图 MUST 在三批全部完成后才拍**（FR-025）→ 落在最后的 Polish 阶段。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（不同文件、无未完成任务的依赖）
- **[Story]**: 所属用户故事（US1 ~ US6）；Setup / Foundational / Polish 阶段**无**故事标签
- 描述中包含**精确文件路径**与该任务必须满足的关键约束（约束原文 MUST 逐字落进描述，不留给实现期自由裁量）

## Path Conventions

- **单一项目**：`src/`、`tests/`、`assets/`、`scripts/` 位于仓库根目录
- **Plasmo 文件约定**：`src/popup.tsx`（工具栏弹窗）、`src/background.ts`（service worker）、
  `src/contents/*.ts`（内容脚本，**入口 MUST 保持 `.ts`** → 避免 Plasmo 的 CSUI 自动包装）、
  `src/tabs/*.tsx`（独立标签页）、`src/style.css`（全局样式）
- **shadcn/ui 组件源码入仓**：`src/components/ui/`（`new-york` 变体），**不是**运行时依赖
- **纯逻辑层**：`src/lib/**` —— MUST NOT 依赖 `chrome.*` 或 DOM（`src/lib/json-extract.ts` 的**引擎逻辑**本轮零改动 —— 只改名与措辞）
- **内容脚本层**：`src/content/**` —— 本轮**推翻**「零 UI 库依赖」，改为 React + shadcn/ui

---

## Phase 1: Setup (共享基础设施：图标派生管线与仓库卫生)

**Purpose**: 把「仓库只提交一份矢量源 + 位图构建期自动派生」的管线接好。此阶段**不改变任何用户可见行为**。

- [X] T001 更新 `.gitignore`：新增 `assets/icon.png`（派生产物**不入库**，FR-002 / I2）；执行 `git rm --cached assets/icon.png` 取消跟踪（仓库 MUST 只剩矢量源一份图标资产，SC-009 / I1）
- [X] T002 更新 `package.json` 的 `devDependencies`：新增 `sharp@0.33.5`（**精确锁定**，与 plasmo 锁定的版本一致）；MUST **NOT** 进 `dependencies`（构建期专用，不进扩展运行时 → 不违反 FR-018）；确认 `pnpm.onlyBuiltDependencies` **已含** `sharp`（MUST NOT 新增构建批准项）
- [X] T003 更新 `package.json` 的 `scripts`：新增 `"predev": "node scripts/derive-icon.mjs"` 与 `"prebuild": "node scripts/derive-icon.mjs"`（派生 MUST 在开发启动与构建之前**自动**发生，MUST NOT 需要人工额外跑一步，FR-003 / V6）
- [X] T004 创建 `scripts/derive-icon.mjs`：用 `sharp` 把 `assets/icon.svg` 光栅化为 `assets/icon.png`（**512×512**、PNG、带 alpha）；MUST **失败即失败**（非零退出码，MUST NOT 静默跳过或沿用旧产物，FR-003 / V7）；MUST **幂等**（可重复执行）；MUST 可选传入输出尺寸参数
- [X] T005 把用户指定的矢量源入库为 `assets/icon.svg`（**唯一真相源**）：`viewBox` = `0 0 1024 1024`、四角**完全透明**（内含一枚浅冰蓝圆角方底）、放大镜渐变起点色 = `#0077FF`（与主色天然同源）、`<title>` = `TimeLens Icon (Light)`；MUST NOT 为深色模式另做一份图形资源；MUST NOT 出现第二份手工维护的位图

**Checkpoint**: 删掉 `assets/icon.png` 后 `pnpm build` 仍能成功 → 图标管线的「唯一真相源」成立

---

## Phase 2: Foundational (阻塞性前置：口径同步与回归基线)

**Purpose**: 本轮**推翻了 4 条已定约定**（章程原则九）—— MUST 先把新旧口径统一，再动手实现；同时固定回归基线供每一批对照。

**⚠️ CRITICAL**: 本阶段未完成前，任何用户故事都不能开始

- [X] T006 [P] 在 `specs/004-plasmo-ui-rebuild/plan.md` 的**技术约束表第 8 行**加勘误注：「内容脚本 MUST 零 UI 库依赖（MUST NOT 引入 Tailwind / shadcn / Radix）」**已被 005 推翻** —— 浮层本轮改为 React + shadcn/ui（005 FR-033）；保留历史正文不改写
- [X] T007 [P] 在 `specs/004-plasmo-ui-rebuild/research.md` 的 **D3 / D14** 两处加勘误注：D14 的前提「Plasmo 只为 `.tsx` 内容脚本打包 React 运行时」**已被实测推翻**（实测：`.ts` 入口 `import` React 组件后产物同样含 React，238 KB）；D3 的「内容脚本零 UI 库」约束**已被 005 推翻**；保留历史正文不改写
- [X] T008 在 `specs/005-brand-refresh/spec.md` 的「假设」与「非目标」两节加**作废标注**：那句「页面内浮层（`src/content/content.css`）本轮不改配色 …… MUST NOT 引入 Tailwind 依赖」已被 **Q11 裁决推翻**（浮层本轮整体重做为 React + shadcn/ui，FR-033 ~ FR-039）；同节「页面内浮层的版式与配色 MUST NOT 改动（Q1 裁决）」亦作废（FR-027 ~ FR-031）；保留历史正文不改写，只加标注
- [X] T009 在 `specs/005-brand-refresh/research.md` 末尾新增「§16 回归基线快照」小节，实测并记录：`pnpm test`（基线 **45 个文件 / 637 个用例全过**）、`pnpm build`（≈ 6.5s）、`pnpm package`（zip = **591,293 B**）、`wc -c README.md`（= **7,247 B**）、`build/chrome-mv3-prod/manifest.json` 的 `content_scripts[].css` 当前值、产物内 `popup.js` raw 体积（基线 **1,107,917 B**）、内容脚本 raw 体积（基线 **57,035 B**）—— 后续每一批的验收都以此为对照（SC-007 / SC-008 / SC-015）

**Checkpoint**: 新旧口径无冲突、回归基线固定 —— 用户故事实现可以开始

---

## Phase 3: User Story 1 - 认出「这是 Time Lens」（Priority: P1）🎯 MVP

**Goal**: 扩展栏、商店条目、打包产物三处显示的图标是同一张新的「放大镜里的时钟」；弹窗标题 `Time Lens` 旁是**同一只**放大镜时钟；仓库里只有一份矢量源，位图是它的**构建期派生产物**。

**Independent Test**: 把新图标装到扩展上，在扩展栏图标列表中确认显示为新图即可，**不需要验证任何交互**。

### Implementation for User Story 1

- [X] T010 [US1] 运行 `node scripts/derive-icon.mjs` 生成 `assets/icon.png`（512×512、PNG、带 alpha），并核验光栅化结果与契约基线一致：128px = **5,824 B** / 48px = **1,825 B** / 32px = **1,080 B** / 16px = **489 B**，四档尺寸校验通过且带 alpha；再跑 `pnpm build`，核验产物 `build/chrome-mv3-prod/manifest.json` 的 `icons` 字段有 16/32/48/64/128 五档、`action.default_icon` 指向同一组
- [X] T011 [US1] 做**派生失败必须中断**的负向验证：把 `assets/icon.svg` 临时破坏成非法 SVG → `pnpm build` MUST 以**非零退出码**中断，MUST NOT 静默沿用上一轮的旧产物；恢复矢量源后重新构建 MUST 成功（契约 §3.1 / A3、FR-003 / V7 / V8）
- [X] T012 [US1] 更新 `src/popup.tsx` 的标题区（第 628–629 行附近）：把 lucide `Clock` 组件换成**直接引用矢量源 `assets/icon.svg` 本身**的 `<img>`（经 Plasmo 的资源管线取 URL；若根 `assets/` 目录不可直接导入，则用 `chrome.runtime.getURL('icon.svg')` 或等价方式引用**同一份**矢量源 —— MUST NOT 复制出第二份文件）；渲染尺寸 MUST 为 **20px**（16px 下放大镜环与时针会糊成一团）；MUST NOT 引用派生的 `assets/icon.png`；MUST NOT 残留 `lucide-react` 的 `Clock` 导入
- [X] T013 [US1] 调整 `src/popup.tsx` 标题区新图标的呈现样式：MUST NOT 加任何滤镜（深浅滤镜会破坏蓝青渐变）；浅色与深色模式下 MUST 清晰可辨；MUST NOT 出现「突兀的白色方块」—— SVG 的**透明角**与浅冰蓝圆角方底 MUST 保留（FR-019）
- [X] T014 [US1] 做仓库与产物的一致性核对：`git ls-files assets` MUST 只返回 `assets/icon.svg`（MUST NOT 有 `icon.png`）；产物中 MUST NOT 残留旧图标（换图后 MUST NOT 有旧图以别的名字继续被打包，I3 / SC-009）；扩展栏 / 商店条目 / 产物三处 MUST 是**同一张**图（SC-001 / I4）

**Checkpoint**: 用户故事 1 可独立验收 —— 扩展栏图标是新的放大镜时钟，且它只有一份来源

---

## Phase 4: User Story 2 - 一眼分辨「该点哪里」（Priority: P1）

**Goal**: 界面主色是电光蓝 `#0A84FF`：输入框右边的 `→` 应用键在「有未应用的改动」时亮起为 `#0A84FF`，设置里的 `Save` 按钮、站点开关开启态、自动消失时长滑块、提取页执行按钮是同一个蓝；而 Tooltip 气泡、`Badge` 默认变体、焦点环**保持中性**。

**Independent Test**: 改一下弹窗输入框的值（不点应用），观察 `→` 键变蓝；进设置编辑一个格式串，观察 `Save` 为蓝色 —— 两者都**不需要触碰其它功能**。

### Implementation for User Story 2

- [X] T015 [US2] 修改 `src/style.css`：`:root` 的 `--primary` 改为 **`210.1 100% 52%`**（= `#0A84FF`），且 `@media (prefers-color-scheme: dark)` 里的 `--primary` **必须是同一个值** `210.1 100% 52%`（浅深**共用**一个基准值，MUST NOT 各自为政引入第二套蓝，FR-006 / V2）；`--primary-foreground` 浅色 = `0 0% 100%`（= `#FFFFFF` **白字**）、深色 = **同一个值** `0 0% 100%`（实测 3.65:1，SC-010 —— 主按钮文字用**白字**是业界通用做法：实测 Bootstrap / AntD / Radix / Primer / Tailwind / M3 六家系统**全是白字**；主色的**明度**取到白字 ≥ 3:1 的 UI 组件线，低于 AA 正文 4.5:1 属**已裁定的取舍**，与 AntD 4.10 / Radix 3.26 同档）；焦点环 `--ring`（浅 `0 0% 44.1%` / 深 `0 0% 83.1%`）MUST **保持不变**；MUST NOT 在任何组件里写死 `#0A84FF`（MUST 以**单一令牌**表达，FR-009 / V1）
  > ⚠️ **三次修正（均为实测，2026-12-28）**：
  > 1. **等式写错了** —— 本任务原写「`214 100% 50%`（= `#0077FF`）」，但
  >    `hsl(214 100% 50%)` 实测渲染成 **`#006EFF`**（绿通道少 8）。
  >    `#0077FF` 的真实 HSL 是 `212 100% 50%`。
  > 2. **主色太深** —— 用户看实物后反馈「**太深、显得笨重**」→ 换 `#3B9EFF`。
  > 3. **前景该用白字** —— 用户再反馈「**黑字压蓝底很奇怪**」→ 按**业界通用做法**
  >    （六家系统实测全是白字）改用白字；此时 `#3B9EFF` 太亮、**撑不住白字**
  >    （2.79:1），主色随之定为 **`#0A84FF`**（Apple 系统蓝，明度 52%，白字 3.65:1）。
  >
  > **教训一**：HSL 只是十六进制的**编码**，十六进制才是规范值 ——
  > 每次换色 MUST **实测取色**复核，不能靠心算 HSL。
  > **教训二**：**主色与前景是成对的** —— 主色一动 MUST 连带复核对比度。
  > 详见 research.md §16.7。
- [X] T016 [US2] 修改 `src/components/ui/tooltip.tsx`：气泡底色由 `bg-primary text-primary-foreground` 改为 **`bg-foreground text-background`**（Tooltip 气泡**豁免**，保持近黑 / 近白的中性色 —— 它是阅读辅助，MUST NOT 跟随主色令牌，FR-009 / V3 / SC-004）
- [X] T017 [US2] 修改 `src/components/ui/badge.tsx`：默认变体由 `bg-primary text-primary-foreground` 改为 **`bg-secondary text-secondary-foreground`**（`Badge` 默认变体**豁免**，保持中性色，FR-009 / V3 / SC-004）
- [X] T018 [US2] 核对 `src/components/ConverterInput.tsx` 的 `→` 应用键：高亮态 MUST 走 `bg-primary text-primary-foreground`（**已有**，随令牌生效）；**没有**未应用的改动时 MUST 保持静默灰阶，MUST NOT 常驻主色（FR-007）；MUST NOT 写死任何色值
- [X] T019 [US2] 核对 `src/components/FormatEditor.tsx` 的 `Save` / `Cancel`：`Save` MUST 保持 shadcn `Button` 的 `default` 变体（`bg-primary` → 主色，FR-008）；`Cancel` MUST 保持 `ghost` 变体 —— 两者 MUST 保持视觉层级差异（MUST NOT 让它们同色）
- [X] T020 [P] [US2] 核对 `src/components/ui/switch.tsx` 与 `src/components/ui/slider.tsx`：站点开关的**开启态**（`data-[state=checked]:bg-primary`）与自动消失时长滑块的**填充条 + 滑块描边** MUST 走 `bg-primary`（**已有**，随令牌生效）；只做必要调整，MUST NOT 新增硬编码色值
- [X] T021 [US2] 在**浅色与深色两种模式**下逐屏走查并实测取色（记入 `specs/005-brand-refresh/quickstart.md` §2.2 / §2.3）：`→` 高亮态、`Save` 按钮、站点开关开启态、滑块填充条、提取页执行按钮这 **5 处**的像素色值 MUST == `#0A84FF`（允许抗锯齿边缘偏差，SC-003）；Tooltip 气泡底色 / `Badge` 默认变体 / 焦点环这 **3 处** MUST 仍为中性色（SC-004）；主色按钮上的文字 MUST 达到 WCAG AA 正文 **≥ 4.5:1**（实测判定；不达标时 MUST 改用**同色相**的深色前景 `#0B1220`，MUST NOT 把主色换成别的色相，SC-010 / V4）

**Checkpoint**: 用户故事 2 可独立验收 —— 5 处落点是电光蓝、3 处豁免项仍是中性色

---

## Phase 5: User Story 3 - 页面内浮层与工具栏弹窗同款（Priority: P1）

**Goal**: 页面内浮层改用 **React + shadcn/ui** 实现，与工具栏弹窗肉眼同款；右上角是「固定 / 关闭」两个**图标**按钮；每个时区行末尾有一个**行内复制**图标，复制的是该行自己的文本；宿主页的 CSS 进不来也出不去。

**Independent Test**: 在任意页面双击一个时间戳，检查浮层的版式、按钮位置与行内复制；再在一个带全局 CSS 的页面上检查隔离性。**不需要打开扩展弹窗**。

> ⚠️ **本阶段的前置**：依赖 Phase 4 的主色令牌（`--primary: 210.1 100% 52%` = `#0A84FF`、`--primary-foreground: 0 0% 100%` = `#0B1220`）—— 浮层的 `:host` 令牌 MUST 与之同值（批次② 依赖批次①）。

### Tests for User Story 3 ⚠️

> **NOTE: 先写测试并确认其失败，再实现**

- [X] T022 [P] [US3] 创建 `tests/unit/content-overlay-react.test.ts`（**按任务指定的 `.ts` 路径** → `.ts` 里不能写 JSX → 用 `createElement()`，与内容脚本入口同一手法）：覆盖 —— 浮层渲染出卡片外观 + 每时区一行 + 右上角**两个**图标按钮（`Pin` / `X`，MUST NOT 存在文字按钮，MUST NOT 存在浮层级复制按钮）+ 每行末尾一个**复制**图标 + 四个按钮的无障碍名称（`Pin overlay` / `Unpin overlay` / `Close overlay` / `Copy this row`）+ 点某行的复制图标后复制的是**该行自己**的文本（MUST NOT 是第一行，FR-030 / FR-031 / O15 / O16）
- [X] T023 [P] [US3] 创建 `tests/unit/content-overlay-isolation.test.ts`：覆盖 —— 影子根为 **closed** 模式（MUST NOT 改成 open，O2）+ 宿主用 `all: initial` 阻断宿主页继承（O3 / FR-038）+ 宿主 `id` **唯一化**（`timelens-root-<n>`，MUST NOT 复用同一个 id，FR-042 / O4）+ 浮层样式 MUST **不出现 `rem` 单位**（一律 px，FR-037 / O6）+ 设计令牌定义在 **`:host`** 上而非 `:root`（FR-036 / O10）+ 浮层销毁时调用 `root.unmount()`（MUST NOT 留下孤儿节点，V15 / O5）

### Implementation for User Story 3

- [X] T024 [P] [US3] 创建 `src/content/overlay/overlay-tokens.css`：`@tailwind base; @tailwind components; @tailwind utilities;` + `@layer base` 内的 `:host` 令牌（浅色：`--primary: 210.1 100% 52%` 与 `src/style.css` **同值**、`--primary-foreground: 0 0% 100%`、`--background: 0 0% 100%`、`--foreground: 0 0% 3.9%`、`--card: 0 0% 100%`、`--card-foreground: 0 0% 3.9%`、`--border: 0 0% 89.8%`、`--muted: 0 0% 96.1%`、`--muted-foreground: 0 0% 44.1%`、`--radius: 0.625rem`；深色档放在 `@media (prefers-color-scheme: dark)` 的 `:host` 内，MUST NOT 引入 `.dark` 类或任何 JS）；令牌 MUST 挂在 `:host`（影子根里 `:root` **不生效**），MUST NOT 依赖宿主页定义的同名自定义属性（FR-036 / O10 / O11 / O12）；文件头部 MUST 写明「浮层已引入 React + shadcn/ui（005 FR-033）；样式经 `data-text:` 注入影子根」与「尺寸一律 px」
  > ⚠️ **两处与任务原文的偏离（均为实测裁决）**：
  >
  > 1. **`--radius` 写成 `10px`，不是 `0.625rem`** —— `0.625rem` 在默认 16px
  >    根字号下正好是 10px（与 `src/style.css` 视觉一致），但它**会**随宿主页的
  >    根字号漂移（宿主页 `html{font-size:20px}` → 浮层圆角变 12.5px）→ 与
  >    FR-037 / O6「一律 px」直接冲突。**取更强的那条 MUST**（FR-037 是约束、
  >    T024 的字面值是示例）→ 写 px，数值等价。
  > 2. **额外新增 `src/content/overlay/overlay-classes.ts`**（本任务未列）——
  >    存 shadcn `Button` 的**px 覆盖类名**。原因：shadcn `Button` 的默认尺寸档
  >    是 **rem 档**（`h-9 w-9` / `text-sm` / `gap-2` / `[&_svg]:size-4`）→
  >    MUST 全部覆盖成 px 任意值。集中一处避免三个组件各抄一遍。
  >
  > ⚠️ **实测发现的缺陷（已修）**：`src/style.css` 里的 `* { @apply border-border }`
  >   **必须同步**到浮层 —— 否则 Tailwind preflight 的默认边框色 `#e5e7eb`
  >   会在深色模式下留下一条刺眼的亮线（实测深色档边框 == `#e5e7eb`，
  >   而非 `--border` 的 `#3d3d3d`）。已加进令牌文件并有回归断言（T023）。
- [X] T025 [P] [US3] 创建 `src/content/overlay/OverlayActions.tsx`：浮层**右上角**的两个**图标**按钮（lucide `Pin` / `PinOff` + `X`），无障碍名称分别为 `Pin overlay` / `Unpin overlay` 与 `Close overlay`；MUST NOT 用文字按钮（FR-027 / O13 / O14）；MUST **NOT** 在此处放复制按钮（FR-030 / O15）；MUST NOT 新增「关闭全部」类批量入口（FR-050 / O17）
- [X] T026 [P] [US3] 创建 `src/content/overlay/OverlayRow.tsx`：每个时区一行 —— 标签 `(UTC+08:00) Asia/Shanghai` **12px** 淡色（`--muted-foreground`）+ 本地时间 **14px** 常规色（`--foreground`）+ 偏移量；数字 MUST 用 `font-variant-numeric: tabular-nums`；行末一个**复制**图标按钮（lucide `Copy`，无障碍名称 `Copy this row`），点击复制**该行自己显示的文本**（FR-030 / FR-031 / O16）
- [X] T027 [US3] 创建 `src/content/overlay/OverlayPanel.tsx`：卡片外观（圆角 `--radius`、边框 `--border`、`bg-card`、阴影）+ 作为拖拽挂载点（复用 `src/content/popup-drag.ts` 的 pointer events + **4px** 阈值逻辑）；MUST NOT 对面板宿主加 `transform` 之外的会破坏隔离的样式
- [X] T028 [US3] 创建 `src/content/overlay/OverlayRoot.tsx`：React 根组件，props 为 `rows`（各时区行）/ `pinned` / `onPin` / `onUnpin` / `onClose` / `onCopy`；组合 `OverlayPanel` + `OverlayActions` + N × `OverlayRow`；MUST NOT 在此组件里读写 `chrome.storage`
- [X] T029 [US3] 修改 `src/content/popup-host.ts`：`createPopupHost()` 的 `host.id` 从写死的 `'timelens-root'` 改为**唯一化**的 `timelens-root-<n>`（递增计数器；多个宿主 id 重复是非法 HTML，且按 id 查询只命中第一个，FR-042 / O4）；保留 closed shadow root（`attachShadow({ mode: 'closed' })`）与宿主的 `all: initial` + 逐条 `!important` 隔离写法（O2 / O3）
- [X] T030 [US3] 修改 `src/contents/timelens.ts`（入口**保持 `.ts`**，MUST NOT 改成 `.tsx` —— Plasmo 会把 `.tsx` 内容脚本自动包装进**页面 DOM**，与 FR-034 直接冲突）：**移除** `import '../content/content.css'`（普通 import 会把 Tailwind preflight 投进宿主页，MUST 只保留 `data-text:` 导入，O8 / O9）；改用 `createElement()` + `createRoot(shadowRoot)` **手动**挂载 `OverlayRoot`（入口是 `.ts` → 不能写 JSX）；MUST 显式 `import` React 运行时并管理卸载（`root.unmount()`，FR-039 / O1 / V15）；更新文件头部注释（「入口**仍为 `.ts`**：实测证明 `.tsx` 会被 Plasmo 自动包装进页面 DOM（005 Q23）；React 组件另放 `src/content/overlay/*.tsx`」）
- [X] T031 [US3] 删除 `src/content/content.css`（手写样式表整体废弃）：`.tl-panel` / `.tl-row` / `.tl-action[data-active]` 与旧蓝 **`#2563eb`** 全部移除，MUST NOT 保留第二份样式表；样式来源改为 `src/content/overlay/overlay-tokens.css`，`src/contents/timelens.ts` 的 `data-text:` 导入路径 MUST 同步更新
- [X] T032 [US3] 修改 `src/content/popup-render.ts` 与 `src/content/popup-actions.ts`：行渲染交给 React 组件；**保留** `positionPopup` 的定位 / 翻转 / 夹取逻辑与 `writeToClipboard`（`navigator.clipboard` 主路径 + `execCommand` 回退 + **200ms** 抑制窗口）；浮层级复制按钮 MUST **移除**（下沉到行内，FR-030 / O15）；复制内容来源改为**该行自己**的文本（FR-031 / O16）
- [X] T033 [US3] 修改 `src/content/popup-drag.ts` 与 `src/content/popup-content.ts`
  > ⚠️ **实测发现的缺陷（已修，用户实测报告）**：面板的 `pointerdown` 会
  > `setPointerCapture()` → **一旦捕获，后续的 `click` 会被重定向到面板**
  > → 按钮永远收不到 click（点「固定」毫无反应、浮层也不会被固定）。
  >
  > v0.4.0 没事是因为按钮是**原生 DOM**（按钮上的 `stopPropagation()` 早于面板的
  > 监听器）；改用 React 后事件是**委托**的（监听器挂在 React 根容器 = 面板的
  > **祖先**）→ React 的处理器**跑得更晚** → `stopPropagation()` 追不上。
  >
  > → 修复方向：**在拖拽这一侧排除可交互元素**（`INTERACTIVE_SELECTOR`），
  > 而不是指望按钮拦住事件。回归断言见 `tests/unit/content-popup.test.ts`。：拖拽逻辑（pointer events + **4px** 阈值、只移动面板的 `transform`）保留，改为由 React 面板挂载；`buildZoneRows` / `shouldRefreshOnChange` 保留（「格式在浮层创建时定格、时区清单是实时的」的刷新语义 MUST 不变，FR-045 / V22）

**Checkpoint**: 用户故事 3 可独立验收 —— 浮层与弹窗肉眼同款、按钮全是图标、复制在行内、样式双向隔离

---

## Phase 5.5: 浮层版式重做（2026-12-29 · 用户提供改版稿）

**Goal**: 按用户提供的改版稿「TimeLens 悬浮卡片改版对比预览 (Before vs After).html」
重做浮层的**视觉与版式**。**行为零变化**（FR-032）—— 触发 / 拖拽 / 固定 /
自动消失 / 复制内容 / 多浮层共存全部不动。

**Independent Test**: 在任意页面双击一个时间戳 → 浮层呈现改版稿的版式
（淡蓝头部 + 18px 徽章 + 抓手 + 发丝线 + 右侧固定复制轨道）；
拖拽仍可从**卡片任意位置**发起；复制仍复制该行自己的文本。

> ⚠️ **本阶段推翻的已定裁决**（均记在 `contracts/overlay-ui.md` §3.3 与
> `research.md` D6-c）：
> 1. **头部动作按钮从「圆形」改成「圆角矩形」**（6px / 7px）——
>    上一轮的依据讲的是「弹层角落的关闭件」，而**图标按钮**的行业档位
>    是圆角矩形（shadcn / Radix Themes / Carbon）。
> 2. **标题从 16px/600 降到 12px/600、数值从 14px/400 升到 13.5px/600** ——
>    上一轮「标题 MUST 比正文大」的前提是「标题是应用名」；
>    改版稿的版本层级是**头部让位给数值**。
> 3. **复制按钮从「紧跟文本」改成「右侧固定轨道」**（28×28）——
>    仍与该行数值同一水平带（所见即所得的语义没丢），但横向固定在右缘，
>    消除逐行错位。
> 4. **头部 MUST NOT 有任何品牌图标** —— 完整品牌 SVG 在 20px 以下会糊（§16.6）；
>    改版稿原本的 18px 简化徽章也被**用户审阅后拍板去掉**（品牌已由扩展栏
>    图标与标题文字承担，头部再放图形是重复的视觉重量）。

### Implementation for Phase 5.5

- [X] T033a 修改 `src/content/overlay/overlay-tokens.css`：新增**品牌淡色家族**
  令牌（`--overlay-tint-header/soft/border/hairline`、`--overlay-success/success-soft`）
  与 `--overlay-shadow`（中性柔影 + `hsl(var(--primary) / …)` 主色辉光），
  **浅深两档**（深色档在 `@media (prefers-color-scheme: dark)` 的 `:host` 内）；
  MUST NOT 写死 `#0A84FF`；MUST NOT 进 `tailwind.config.js`（那份是弹窗与浮层共用的）
- [X] T033b 修改 `src/content/overlay/overlay-classes.ts`：新增
  `OVERLAY_HEADER_BUTTON_CLASS`（24×24 / 圆角 6px）、
  `OVERLAY_COPY_BUTTON_CLASS`（28×28 / 圆角 7px）、
  `OVERLAY_SOFT_BG_CLASS` / `OVERLAY_HAIRLINE_CLASS` / `OVERLAY_BORDER_CLASS` /
  `OVERLAY_HEADER_BG_CLASS`；⚠️ 悬停类名 MUST 写成**字面量**
  （Tailwind 扫源码，模板插值扫不到）
- [X] T033c 修改 `src/content/overlay/OverlayPanel.tsx`：卡片外壳改成
  圆角 **12px** + 品牌淡色边框 + `shadow-[var(--overlay-shadow)]` + `overflow-hidden`
  （头部底色被圆角裁住）+ `min-w-[292px]` / `max-w-[min(420px,calc(100vw_-_16px))]`
  + `cursor-grab`；MUST NOT 写死宽度
- [X] T033d 修改 `src/content/overlay/OverlayActions.tsx`：两个头部按钮改成
  **24×24 / 圆角 6px**；固定按钮加**激活态**（品牌淡蓝底 + 主色 + `aria-pressed`），
  关闭按钮 hover 转 `destructive`
- [X] T033e 修改 `src/content/overlay/OverlayRow.tsx`：行改成
  `px-[14px] py-[10px]` + **发丝线**（末行无）+ **悬停淡蓝底**；
  标签 **11px/500**、数值 **13.5px 常规字重**（MUST NOT 加粗 —— 用户拍板）；
  复制按钮换成 **28×28 固定轨道**
  （常态淡灰 / hover 淡蓝底 + 主色 / 成功绿 / 失败红）
- [X] T033f 修改 `src/content/overlay/OverlayRoot.tsx`：头部改成
  **抓手 + 标题 12px/600 +「Pinned」标签** + 右侧动作；
  **MUST NOT 有任何品牌图标**（用户拍板去掉改版稿的 18px 徽章）；
  「Pinned」标签文字 MUST 用**前景色**（主色压淡蓝底只有 ≈3.3:1，10px 小字达不到 AA）；
  MUST NOT 再 `import` 完整品牌 SVG
  （⚠️ 2026-12-30：**「Pinned」标签已被 T073 去掉** —— 状态改由固定按钮自己表达）
- [X] T033g 修改 `tests/unit/content-overlay-react.test.ts`：断言随版式更新
  （12px 圆角 / `overflow-hidden` / `min-w-[292px]` / 发丝线 / 28×28 固定轨道 /
  「Pinned」标签 / 头部 MUST NOT 有品牌图标），并补「复制按钮 MUST 是每行最后一个元素」
- [X] T033h 修改 `contracts/overlay-ui.md` §3 / §4.1 与 `research.md` D6-c：
  写清改版后的视觉规格、三处**与改版稿的偏离**及依据、推翻的旧裁决
- [X] T033i 在 `specs/005-brand-refresh/preview/` 留下 **Before / After** 对照：
  `after/` 用**真实构建产物**（CSS 取自 `plasmo build` 的内容脚本产物，
  DOM 取自 React 组件的真实渲染输出）

**Checkpoint**: 浮层版式与改版稿一致；`pnpm test` 全绿；`plasmo build` 通过；
清单 `content_scripts[].css` 仍为 `[]`

---

## Phase 6: User Story 4 - 同时钉住几个时间戳对照看（Priority: P1）

**Goal**: 页面上可以同时存在**多个已固定的浮层**；双击新时间戳不会顶掉、不会关闭其中任何一个；固定上限 **5** 个，超出时移除最早固定的那个并给可见提示。

**Independent Test**: 在任意页面依次双击三个时间戳并固定每一个，观察前两个浮层是否还在；再逐个关闭。**不需要打开扩展弹窗**。

### Tests for User Story 4 ⚠️

- [X] T034 [P] [US4] 创建 `tests/unit/content-overlay-multi.test.ts`：覆盖 —— 双击新时间戳**不动**任何已固定浮层（位置 / 内容 / 固定状态都不变，V18 / O18）+ 未固定的临时浮层被新浮层顶掉（V19 / O19）+ 固定到第 6 个时**最早固定**的那个被移除（V20 / O20）+ 取消固定只影响它自己（V21 / O21）+ 站点被关停 / 扩展被禁用时销毁**全部**浮层（V21 / O22）+ 时区列表变化时刷新**全部**浮层而格式仍按「创建时定格」（V22 / O23）+ 每个浮层独立的宿主 id / 计时器 / 拖动（FR-043 / O21）
  - **实际落点**：分成 **A · 模型层**（直接测 `createOverlayManager()`，纯逻辑）与
    **B · 接线层**（装上真实内容脚本，断言页面上真的并存着多个浮层）。
    额外覆盖：观察器 / 样式**共享**（FR-046 / SC-024）、点第 2 个浮层不误触发
    （SC-025）、拖动一个只动它自己、上下文失效（扩展被禁用）→ 全部消失。

### Implementation for User Story 4

- [X] T035 [US4] 修改 `src/contents/timelens.ts`：把单例 `active: ActivePopup | null` 改为**固定集合 + 至多一个临时浮层** —— `pinned: OverlayInstance[]`（**上限 5**，队首 = 最早固定）+ `temp: OverlayInstance | null`（至多 1 个）；双击新时间戳 MUST 只顶掉 `temp`，**一个已固定的都不动**（FR-040 / FR-041 / V18 / V19 / O18 / O19）
  - **实际落点**：集合模型抽到新文件 **`src/content/overlay-manager.ts`**（纯逻辑、
    可独立测试）；`timelens.ts` 只做接线（造视图 + 转发动作）。
    实现用**一份 `OverlayInstance[]`** + 每实例的 `state.pinned` 标志，
    「已固定 / 未固定」是派生视图（详见 `contracts/overlay-ui.md` §5.1）。
- [X] T036 [US4] 修改 `src/content/auto-dismiss.ts`：把「每浮层各起一份」改为**共享** —— **1** 份全局 `MutationObserver(document.body)`（回调只置 dirty 标志）+ **1** 个全局 rAF 循环（遍历所有浮层逐个判定）；样式 MUST 用**同一个** `CSSStyleSheet`（`adoptedStyleSheets`）或同一份共享字符串引用，MUST NOT 每个影子根各存一份完整副本（FR-046 / V24 / O-共享表 / SC-024）
  - **实际落点**：`startAutoDismiss()` 改成**共享控制器**（`add()` 拿句柄）；
    样式共享在 `src/content/overlay/overlay-styles.ts`（模块级缓存
    `CSSStyleSheet`，所有影子根采用**同一个对象**）。
- [X] T037 [US4] 修改 `src/content/detector.ts`：把「排除来自弹窗的事件」从「当前那一个宿主」改为排除**全部**宿主 —— `getPopupHosts: () => OverlayInstance[]`，判定 MUST 用 `event.composedPath().includes(host)` 对**任一**宿主命中即排除（closed 影子根会把 `event.target` 重定向到宿主元素）；点第 2 个浮层 MUST NOT 被误判为「一次新选择」而冒出第 6 个浮层（SC-025 / O §5.3）
  - **实际落点**：`DetectorOptions.getPopupHosts: () => HTMLElement[]`；
    `composedPath()` 只取一次再逐个比对。
- [X] T038 [US4] 修改 `src/content/popup-host.ts` 与 `src/contents/timelens.ts`：站点被关停 / 扩展被禁用时 MUST 销毁**全部**浮层（`pinned` + `temp`，MUST NOT 只销毁当前那个，FR-044 / V21 / O22）；时区列表变化时 MUST 刷新**全部**已打开的浮层（显示格式仍按「创建时定格」处理，FR-045 / V22 / O23）
  - **实际落点**：`popup-host.ts` 加了 `removePopupHosts()`（兜底扫掉页面上
    **全部**宿主）；「扩展被禁用 / 重载」走**上下文失效**探测
    （`chrome.runtime.id` 变 `undefined` → 共享 rAF 循环销毁全部浮层）——
    Chrome 不会替我们清理内容脚本造出来的 DOM。
- [X] T039 [US4] 修改 `src/content/overlay/OverlayActions.tsx` 与 `src/contents/timelens.ts`：固定 / 取消固定 / 关闭三个动作 MUST **只作用于目标浮层**（一个浮层的「取消固定」MUST NOT 影响其它浮层，FR-043 / O21）；取消固定后该浮层**重新计满**一个完整的自动消失时长（不恢复剩余时间）；固定到第 **6** 个时 MUST 移除**最早固定**的那个并给用户一句**可见提示**（英文，如 `Pinned limit reached — the oldest pinned overlay was removed.`），MUST NOT 静默移除一个用户特意固定下来的浮层（FR-047 / V20 / O20 / SC-022）
  - **实际落点**：三个动作是**实例绑定**的回调（按浮层 id 注入）→ 组件本身
    不知道还有别的浮层。提示渲染在**被固定的那个浮层**里
    （`[data-slot="overlay-notice"]`，`role="status"`，6 秒后自动收起）。
- [X] T040 [US4] 修改 `src/content/overlay/OverlayPanel.tsx` 与 `src/content/popup-render.ts`：每个浮层 MUST 出现在**它自己**被双击的位置附近（沿用现有的定位与翻转逻辑）；MUST NOT 为「避免互相遮挡」把固定浮层挪到别处，MUST NOT 自动错开（FR-049 / V14 / O24）；在其中一个浮层上拖动时 MUST 只有它移动（FR-043）
  - **实际落点**：`positionPopup(panel, rect)` 收的是**这个浮层自己的**选区矩形
    （入口按实例传入）→ 天然满足「不挪位」；拖拽控制器是**每个面板自己**的
    （`OverlayPanel` 挂载时创建）→ 拖一个只动它自己（有单测）。

**Checkpoint**: 用户故事 4 可独立验收 —— 三个浮层能并存、第 6 个有可见提示、关站时一起消失

---

## Phase 7: User Story 5 - 第一次认识 TimeLens（Priority: P2）

**Goal**: 仓库首页是一张**落地页**：图标 + 新 slogan + 一句话简介（含触发方式）+ 真实截图 + 两节功能清单（`## Features` 10 条 + `## Interaction details` 14 条）；商店条目描述与 README 首行与 slogan **逐字一致**。

**Independent Test**: 只看 README 首屏，验证标语、图标、截图、清单四件齐全；再拿两节清单**逐条**对一遍实际界面（主 10 + 交互 14），正文说清了怎么用即可，**不需要安装扩展**。

### Implementation for User Story 5

- [X] T041 [US5] 更新 `package.json`：`description` 与 `manifest.description` 改为 **"Zoom into any moment, across the time zones you follow."**（新 slogan，62 字符）；MUST 与 README 首行**逐字一致**（FR-010 / FR-011 / V10 / SC-005）；MUST NOT 出现「同一个产品两套说法」
- [X] T042 [US5] 重写 `README.md` 为落地页结构，依次为：`# TimeLens` → **引用仓库里的矢量源本身**的图标图（`assets/icon.svg`，GitHub 能直接渲染 SVG，MUST NOT 另存一份位图，FR-014 / R8）→ slogan 引用行 → 一句话简介（**含触发方式：双击 / 选中文本**，MUST NOT 留下 slogan 未写操作方式的信息断层，FR-016 / R15）→ **真实截图**（本任务先放占位与图片路径；实际拍摄见 Polish 阶段 T054 —— 截图 MUST 反映**本轮全部改动之后**的界面，FR-025 / R7）→ `## Features` → `## Interaction details` → `## Permissions, and why they are needed` → `## Install from source` → `## Development` → `## License`（FR-020 / R1）
- [X] T043 [US5] 填写 `README.md` 的两节清单：`## Features` **10 条**（Two-way conversion · Two input modes · Up to 4 time zones · Multi-dimensional search · Your own date & time formats · Double-click any timestamp · Full format · Pin several at once · Extract from JSON · On by default everywhere）+ `## Interaction details` **14 条**（Jump to now · Digit counter · Enter commits · Native date & time picker · Continent grouping + Recent · Drag to reorder · Delete in place · Copy a row · Live preview · Remembered globally · Drag, pin, copy, dismiss · The JSON never leaves the tab · Auto-dismiss 1–10 s · Follows your system theme），每条 MUST 是「**粗体小标题 + 一句说明**」的紧凑结构、整节一屏内扫完（FR-022 / FR-023）；两节 MUST 合起来覆盖 v0.4.0 的**每一个**用户可见能力且**不重复**（FR-023 / R9 / R10）；MUST **删除**原 `## Features` 下的 5 个 `###` 长文小节（Two-way converter / Your time-zone list / Your own date-time formats / On-page overlay / Batch conversion，FR-024 / R3 / SC-014）；MUST **删除** `## Development` 下的「Repository layout」代码树，但**保留**命令清单与 Tech stack 表（FR-026a / R4）
- [X] T044 [US5] 对 `README.md` 做事实核对与篇幅验收：时区上限 MUST 写 **4**（实现 `MAX_TIMEZONES = 4`；现行 README 写的「Up to 5」是**事实错误**，FR-013 / R13）；技术栈与命令清单 MUST 与仓库现状一致（FR-015 / R14）；MUST NOT 出现「Batch conversion / 批量转换」（FR-053）；`wc -c README.md` MUST **≤ 7,247 B**（FR-026 / R6 / SC-015）

**Checkpoint**: 用户故事 5 可独立验收 —— README 是落地页、两节清单无遗漏无重复、篇幅不增

---

## Phase 8: User Story 6 - 从 JSON 里把时间戳挑出来（Priority: P2）

**Goal**: 弹窗头部有一个 **JSON** 入口；点它在新标签页打开提取页（标题 `Time Lens — JSON`）；用户粘贴 JSON、写一条 JMESPath 表达式，结果以 **shadcn 表格**呈现，每行末尾一个行内复制图标。

**Independent Test**: 从弹窗头部点 JSON 入口 → 在打开的页面粘贴 JSON + 表达式 → 看到结果表 → 复制其中一行。**不需要改动任何设置**。

### Tests for User Story 6 ⚠️

- [X] T045 [P] [US6] 把 `tests/unit/batch-page.test.ts` 改名为 `tests/unit/json-page.test.ts`（并更新其引用）：覆盖 `JSON_PAGE_PATH === 'tabs/json.html'`、`openJsonPage()` MUST 用 `chrome.tabs.create({ url, active: false })`（MUST NOT 用 `window.open`；`active: true` 会激活新标签页 → 弹窗销毁 → JS 上下文销毁 → 回调永不触发，J1 / J2）
- [X] T046 [P] [US6] 创建 `tests/unit/json-entry-reachable.test.ts`：覆盖弹窗头部渲染出 **JSON** 入口（lucide `Braces` 图标按钮）+ tooltip 文本 `JSON` + 无障碍名称 `aria-label="JSON"`；**点击**它 MUST 真能打开提取页（`chrome.tabs.create` 被调用且 URL 正确）—— MUST NOT 只测「按钮渲染出来了」（这个入口在 v0.4.0 就是「函数活着但没人调用」而丢失的，J §1.3）
- [X] T047 [P] [US6] 扩展 `tests/unit/json-extract.test.ts`（**保留**既有全部用例，MUST NOT 修改任何断言）：作为 JMESPath 引擎**零回归**的守门（FR-057 / J11 / SC-030）

### Implementation for User Story 6

- [X] T048 [US6] 把 `src/shared/batch-page.ts` 改名为 `src/shared/json-page.ts`：导出 `JSON_PAGE_PATH = 'tabs/json.html'` 与 `openJsonPage()`（MUST 用 `chrome.tabs.create` + `active: false`）；MUST NOT 保留 `BATCH_PAGE_PATH` / `openBatchPage()`（FR-058）
- [X] T049 [US6] 修改 `src/popup.tsx` 的头部：在品牌名右侧、齿轮按钮旁加一个 **JSON** 入口 —— `Button` 的 `ghost` / `icon-sm` 变体 + lucide **`Braces`** 图标（JSON / 花括号意象，语义 unmistakable）+ shadcn `Tooltip` 文本 **`JSON`** + `aria-label="JSON"`；点击调用 `openJsonPage()`；MUST NOT 做成「只有图标、悬停也不说是什么」的按钮（FR-051 / FR-052 / J §1.1）
- [X] T050 [P] [US6] 创建 `src/components/ui/textarea.tsx` 与 `src/components/ui/table.tsx`：从 shadcn 官方 registry 的 **`new-york`** 变体直取源码入库（`https://ui.shadcn.com/r/styles/new-york/textarea.json` / `table.json`）；两个组件**零依赖**（MUST NOT 装 shadcn CLI —— 它会带一整棵依赖树 + 网络）；MUST NOT 自行发明第二套组件（FR-055 / J5 / J6）
- [X] T051 [US6] 把 `src/tabs/batch.tsx` 改名为 `src/tabs/json.tsx` 并**整页重做**：`Textarea`（JSON 输入）+ `InputGroup`（表达式输入 + 执行按钮）+ `Alert`（**英文内联**错误提示，MUST NOT 用 `alert()` / `confirm()`，MUST **NOT** 清空已粘贴的 JSON）+ `Badge` × N（结果数 / 跳过数）+ `Separator` + `Table`（结果表）+ 每行末尾一个**行内复制**图标（复制**该行显示的文本**，与浮层、弹窗时区行的复制行为一致）+ 分页（**200 条/页**）；页面标题 `Time Lens — JSON`；页首说明 MUST 说清「粘贴 JSON，用一条 JMESPath 表达式指出时间戳所在的位置，按你配置的时区列表逐个转换」+「会话只保存在这个标签页里，关掉即消失」；MUST NOT 残留裸 `<textarea>` / 裸 `<table>`（FR-054 / FR-055 / FR-056 / J4 / J7 / J8 / J9）
- [X] T052 [US6] 核对 `src/lib/json-extract.ts` 的**引擎逻辑零改动**（原 `src/lib/jmespath-batch.ts`）：查询语言 MUST 保持 **JMESPath**，MUST NOT 更换引擎或语法（FR-057 / J10 / J11）；章程「附加约束 · 功能边界」**无需修订**（章程只约束「MUST NOT 支持 JMESPath 之外的查询语言」，与本轮改名无关）
- [X] T053 [US6] 全项目措辞与文件名清查：`rg -n "Batch conversion|批量转换" src/ tests/ README.md` MUST **无命中**（FR-053 / SC-027）；文件名 MUST NOT 继续出现 `batch`（`tabs/batch.*` → `tabs/json.*`，FR-058）；「隐私 / 数据不出本机」这类价值承诺 MUST NOT 在 README 的两节清单里重复陈述（FR-023d / R11）

**Checkpoint**: 用户故事 6 可独立验收 —— 弹窗里的 JSON 入口点得开，提取页是 shadcn 组件，行为零回归

> ⚠️ **Phase 8.5 追加**：US6 的入口形态在本轮之后**已变**（JSON 按钮 → 「扩展」下拉菜单）→ 见下方 Phase 8.5。

---

## Phase 8.5: 「扩展」下拉菜单入口 + 菜单项改名 + 新标签页开在当前标签页右边（2026-12-30 · 用户拍板）

**Goal**: 弹窗头部的入口从「一个直接开页面的 JSON 按钮」改成「**一个代表扩展的下拉菜单**」（lucide `Blocks`，名称 `Extensions`）；菜单里那一项叫 `JSON Timestamp Converter`（比「JSON」更容易懂）；点它开出的新标签页 MUST 开在**当前标签页的右边**，MUST NOT 落在窗口末尾。

**Independent Test**: 打开弹窗 → 头部看到一个方块图标（悬停显示 `Extensions`）→ 点开是一张菜单 → 点 `JSON Timestamp Converter` → 新标签页**紧挨着当前标签页**打开，标题是 `Time Lens — JSON Timestamp Converter`。

> ⚠️ **本阶段推翻的已定裁决**（Q17 / Q18 的措辞部分）：
> 1. 入口**不再**代表某一个功能，而是代表**扩展本身** → 图标 `Braces` → `Blocks`；
> 2. 入口名称 `JSON` → `Extensions`；菜单项 / 页面标题 / README 清单项 → `JSON Timestamp Converter`；
> 3. 入口点击**不再**直接开页面，而是先开**下拉菜单**（菜单项**数据驱动**，后续加功能 = 加一项）；
> 4. 新标签页位置：窗口末尾 → **当前标签页的右边**（`index` = 当前活动标签页下标 + 1）。
>
> **为什么用 `Popover` 而不是 Radix `DropdownMenu`**：`DropdownMenu` 与 `Dialog` / `Select`
> 一样**强制包 `RemoveScroll`** → 往 `body` 注入 `overflow:hidden !important` →
> 冻结滚动、改写文档宽度（契约约束 31 / 32 记录过的真实故障）；`Popover` 默认
> `modal={false}` → **不改 `body`**，且仓库**已有**这个依赖 → **零新依赖**（原则十一 / 原则四）。

- [X] T080 [P] 创建 `src/components/ExtensionsMenu.tsx`：头部触发按钮（`Button` 的 `ghost` / `icon-sm` 变体 + lucide **`Blocks`** 图标 + shadcn `Tooltip` 文本 **`Extensions`** + `aria-label="Extensions"` + `aria-haspopup="menu"`）+ **下拉菜单**（Radix `Popover` 承载，`role="menu"` + `role="menuitem"`，方向键 `ArrowUp` / `ArrowDown` / `Home` / `End` 在菜单项间移动，打开即聚焦第一项，`Esc` 关闭）；菜单项 MUST **数据驱动**（`MENU_ITEMS` 数组，当前只有 `JSON Timestamp Converter` → `openJsonPage()`）；MUST NOT 新增依赖
- [X] T081 修改 `src/popup.tsx` 的头部：用 `<ExtensionsMenu />` 替换原来的 JSON 图标按钮（**位置不变**：品牌名右侧、齿轮旁）；移除 `Braces` 与 `openJsonPage` 的导入（`Tooltip` / `TooltipTrigger` / `TooltipContent` 随之不再被 `popup.tsx` 直接使用 → 一并移除该导入）
- [X] T082 修改 `src/shared/json-page.ts`：`openJsonPage()` 改为**先 `await chrome.tabs.query({ active: true, currentWindow: true })`** 取当前活动标签页下标，再用 `chrome.tabs.create({ url, active: false, index })` 把新标签页开在**当前标签页的右边**；查不到（查询失败 / 没有活动标签页）时 MUST **回退到「窗口末尾打开」**（MUST NOT 因此打不开页面）；MUST NOT 新增 `tabs` 权限（`index` 不受该权限管辖 → 权限画像不变）；函数改为**异步**（调用方 MUST `void openJsonPage()`）
- [X] T083 修改 `src/tabs/json.tsx`：页面标题 `Time Lens — JSON` → `Time Lens — JSON Timestamp Converter`
- [X] T084 修改 `tests/unit/json-entry-reachable.test.ts`：可达性测试改为走**完整三段**（触发器 → 菜单 → 菜单项 → 页面）；断言「点触发器只开菜单、MUST NOT 直接开页面」+ 菜单项名 `JSON Timestamp Converter` + `chrome.tabs.create` 的 URL / `active: false` / `index`（= 当前下标 + 1）+ 菜单打开即聚焦第一项 + 方向键导航
- [X] T085 修改 `tests/unit/json-page.test.ts`：`openJsonPage()` 的用例改 `await`；补「开在当前标签页右边」断言 + 「查不到 / 查询失败 → 回退到窗口末尾」两个用例；页面标题断言同步为 `Time Lens — JSON Timestamp Converter`
- [X] T086 修改 `README.md`：功能清单项 `Extract from JSON` → `JSON Timestamp Converter`（MUST NOT 撑破 `wc -c README.md` ≤ 7,247 B 的篇幅门禁）
- [X] T087 同步文档口径：`contracts/json-page.md`（§0 命名表 / §1.1 形态 / §1.2 开法（J4 / J5）/ §1.3 可达性 / §1.4 菜单结构 / §2 页面构成 / §4 验收 + §6 落地记录）+ `contracts/readme-structure.md`（§2 第 9 项）+ `spec.md`（澄清表 11–14 / Q17 / Q18 追加裁决 / US6 描述与验收场景 / FR-023a / FR-051 / FR-052 / SC-026 / README 清单表）+ `plan.md`（批次 ③ 勘误注 + Project Structure）+ `research.md`（D8 勘误注）
- [X] T088 全量回归门禁（章程工作流 §6）：`pnpm typecheck` → **0 errors**；`pnpm lint` → **0 warnings**；`pnpm test` → **全过**（49 个文件 / 698 个用例）；`pnpm build` → 成功；`manifest.json` 的 `permissions` MUST NOT 增加（仍为 `["storage"]`）
- [X] T089 [P] 菜单的**视觉规格**调研与落地（用户反馈「下拉后的菜单样式有点不像菜单」）：拉取 shadcn 官方 registry 的 `DropdownMenu` 源码逐条比对 → 改 `src/components/ExtensionsMenu.tsx`：面板宽度改 **`w-max` + `min-w-[13rem]`**（MUST NOT 写死宽面板）、菜单项改 **`text-sm` / `rounded-sm` / `px-2 py-1.5` / 16px 图标**、投影改 **`shadow-lg`**（shadcn 默认的 `shadow-md` 太弱 → 菜单贴在画布上）、面板 `role="menu"`（覆盖 Radix `Popover` 默认的 `dialog`）；留 `specs/005-brand-refresh/preview/menu/`（浅色 + 深色对照图 + 决定清单，CSS 取自**真实构建产物**）
- [X] T090 [P] 菜单改按 **macOS 系统菜单**的规格重做（用户 2026-12-30 拍板「仿照 macOS 的菜单做」）：查 Apple HIG / AppKit 的系统菜单度量 → 在 `src/style.css` 新增 **5 个 `--menu-*` 令牌**（浅/深两档：`--menu-surface` 半透明面 / `--menu-foreground` / `--menu-border` 发丝描边 / `--menu-highlight` 内缩胶囊高亮 / `--menu-shadow` 深投影）；`src/components/ExtensionsMenu.tsx` 的面板改 **`rounded-[10px]` + `backdrop-blur-xl` + `p-[5px]`**，菜单项改 **`text-[13px]` + `leading-[17px]` + `py-[2px]` + `rounded-[4px]` + `px-[6px]`**（≈21px 行高、13px 文字、内缩 5px 的圆角胶囊高亮）；面板最小宽 **200px**（`min-w-[12.5rem]`）；高亮底色用**中性**（浅色黑 8% / 深色白 14%，MUST NOT 用品牌蓝 —— 那是 macOS 右键菜单的样式，用户拍板选中性）；⚠️ 透明度 MUST **烘进令牌**（Tailwind 的颜色是 `hsl(var(--x))`、无 `<alpha-value>` 占位 → 组件里的 `/0.78` 修饰符不生效）

**Checkpoint**: 「扩展」下拉菜单点得开、菜单项名字说得清、新标签页紧挨着当前标签页开、**观感是 macOS 的菜单**（不是面板、不是列表）

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: 跨故事的收尾 —— 截图、变更日志、版本号、体积与性能门禁、发布前清单。

> ⚠️ **截图的排序约束**：T054 MUST 在 Phase 1~8 全部完成后执行（FR-025：截图 MUST 反映本轮改动之后的界面；MUST NOT 用静态 mock 页面代替，必须在**加载了扩展的浏览器**里截）。

- [X] T054 [P] 实拍截图：把打包后的扩展加载进**本机 Chrome**（`build/chrome-mv3-prod/` → `chrome://extensions` → 「加载已解压的扩展程序」），在**浅色与深色两种模式**下各截一张弹窗图，存到 `docs/screenshots/`（按 `plan.md` 批次③ 3.7 的约定；MUST NOT 用于安置 README 被删掉的细节）；MUST 能看出本轮的品牌改动（新主色 `#0A84FF` + 新图标）；MUST NOT 引入 Puppeteer / Playwright 等截图自动化工具链
- [X] T055 `README.md`：用 T054 的真实截图替换 T042 的占位；`wc -c README.md` 仍 MUST **≤ 7,247 B**（截图不得把篇幅撑破）；MUST NOT 出现「示意图 / mockup」（FR-025 / R7 / SC-013）
- [X] T056 `CHANGELOG.md`：新增 **`[0.5.0]`** 条目（MINOR 递增：品牌层 + 浮层重构 + 多浮层 + JSON 入口），记录**用户可见**变更（新图标 / 主色 `#0A84FF` / 新 slogan / 浮层 React+shadcn 与行内复制 / 同时固定多个浮层 / JSON 入口与提取页重做）；本轮条目 MUST 用「JSON / 从 JSON 中提取」的措辞，MUST NOT 用「批量转换」（FR-053）
- [X] T057 `package.json`：`version` 从 `0.4.0` 改为 **`0.5.0`**（语义化版本 MAJOR.MINOR.PATCH 的 MINOR 递增）
- [X] T058 [P] 全量回归门禁（章程工作流 §6）：`pnpm typecheck` → **0 errors**；`pnpm lint` → **0 warnings**；`pnpm test` → **全过**（基线 45 文件 / 637 用例，本轮新增用例后 MUST 更多且全过）；`pnpm build` + `pnpm package` → 成功
- [X] T059 [P] 体积与性能门禁：zip **≤ 1 MB** 且相对基线 591,293 B 的增量 **≤ +100 KB**（实测投影 ≈650 KB，SC-007）；内容脚本 raw ≈ **238 KB**（基线 57,035 B）；产物 `popup.js` raw MUST **NOT** 变大（基线 1,107,917 B）；内存 ≤ 20 MB（5 个浮层时抽查）；「双击时间戳 → 浮层出现」MUST 实测 **≤ 100ms**（SC-020）；内容脚本的**启动**成本另列一项实测（React 运行时是 `import` 即打包 → 页面加载时解析）
- [X] T060 [P] 页面零注入核对：`build/chrome-mv3-prod/manifest.json` 的 `content_scripts[].css` MUST 为 **`[]`**（Tailwind preflight MUST NOT 投进宿主页，FR-035 / O9 / A11）
- [X] T061 跑 `specs/005-brand-refresh/quickstart.md` 的全量验证（§1 构建门禁 / §2 品牌层 / §3 浮层 / §4 JSON 提取 / §5 回归对照 / §6 体积与性能），把实测结果与偏差写回该文件；任何不达标项 MUST 显式记录处理方式
- [X] T062 发布前清单（章程工作流 §8）：确认权限画像**未增加**（`permissions = ["storage"]`、`host_permissions = ["http://*/*","https://*/*"]` 不变，FR-004）；商店条目的图标 / 描述 / slogan 与仓库**逐字一致**；包体积未超限；README 的截图与文案与产物一致
- [X] T072 固定按钮的图标改成「**空心 → 实心**」（用户 2026-12-30 拍板）：**同一个** lucide `Pin` 字形，未固定时 `fill="none"`（空心）、已固定时 `fill="currentColor"`（实心，像飞书云文档的置顶图标）；实心时描边收窄（`strokeWidth` 2 → 1.5，描边居中于轮廓，不收窄会糊）；MUST NOT 再用带斜杠的 `PinOff`（那是「动作」而非「状态」的隐喻）；同步 `contracts/overlay-ui.md` §4.1 + `preview/README.md`
- [X] T073 去掉头部的「**Pinned**」文字标签（用户 2026-12-30 拍板）：固定状态已由固定按钮自己表达（图标空心/实心 + 品牌淡蓝激活底 + 主色 + `aria-pressed`），状态只说一遍；`src/content/overlay/OverlayRoot.tsx` 删掉 `data-slot="overlay-pin-tag"` 那枚标签；`tests/unit/content-overlay-multi.test.ts` 的 `isPinned()` 判据改用按钮的 `aria-pressed="true"`（标签没了，它本来就是更准的信号）；`tests/unit/content-overlay-react.test.ts` 改为断言「头部 MUST NOT 有 Pinned 文字」+「`aria-pressed` 随固定与否翻转」；同步 `contracts/overlay-ui.md` §3 / §3.2 / §3.3 / §4.1 + `research.md` + `preview/README.md`

---

## Phase 10: JSON 提取页按改版稿重做（2026-12-30 · 用户提供改版稿）

**Purpose**: 把 `tabs/json.html`（JSON 时间戳提取与批量转换页）按用户提供的改版稿**整页重做** —— 左右分栏、实时预览、卡片式结果、字段自动补全、CSV 复制等。**明确不做**：改版稿里的「**Popup entry**」入口说明块与开关按钮（用户拍板不要）。

> **用户 2026-12-30 的两项拍板**：
> 1. **时区**：用扩展里**已配置**的那份时区列表，页内浮层只是**临时勾选**「这一页显示哪几列」（会话内，不写存储）—— 不照抄改版稿里写死的 4 个时区。
> 2. **显示格式**：**只用**扩展里自维护的格式串（记号引擎）—— **不引入**改版稿里的 `ISO 8601` / `Relative` 两套新渲染。

**Checkpoint**: 页面观感与改版稿一致（分栏 + 实时预览 + 卡片），时区取自扩展配置，格式仍走用户自己的格式串，且**页面上没有** Popup entry 入口说明。

- [X] T100 [P] 新建 `src/lib/json-cards.ts`（**纯逻辑**，无 DOM / 无 `chrome.*`）：`parseJsonTimestamp()`（复用 `lib/timestamp.ts` 的 `parseTimestamp` —— 时间戳识别的**唯一实现**）/ `isLikelyTimestamp()`（数值区间 + 键名启发式）/ `buildJsonCards()`（标量与 `{}` 投影对象**都**能拆成「上下文字段 + 时间戳字段」）/ `countNonTimestampItems()` / `formatCardCsv()`（CSV 导出；格式化由调用方注入 → 本模块保持零依赖）
- [X] T101 [P] 新建 `src/lib/json-preview.ts`（**纯逻辑**）：`tokenizeJson()`（JSON 语法高亮的**记号数组** —— MUST NOT 用 `dangerouslySetInnerHTML` 拼 HTML 字符串）/ `resolveBaseNode()` + `collectFieldSuggestions()` + `collectAllFieldSuggestions()`（字段自动补全的候选来源）
- [X] T102 修改 `src/lib/json-extract.ts`：新增 `extractRawResult()` —— 返回 JMESPath 的**原始**匹配值（页面要拿 `{}` 投影出来的对象，卡片化需要它）；`extractTimestamps()` 改为**委托**它 → 查询语法、错误分类、资源限制、归一化规则**一字不动**（`tests/unit/json-extract.test.ts` 是零回归门禁，MUST 全过）
- [X] T103 新建 `src/components/json/`：`JsonPathField.tsx`（表达式输入 + 字段自动补全 + 括号/引号自动配对 + 越位覆盖）/ `JsonLivePreview.tsx`（实时预览：状态点 / 路径回显 / 提示行 / 语法高亮）/ `JsonCardList.tsx`（结果卡片，Rows 与 2×2 Grid 两种版式）/ `JsonTimezoneMenu.tsx`（时区浮层：勾选本次显示哪几列）/ `JsonToast.tsx`
- [X] T104 重做 `src/tabs/json.tsx`：顶栏（品牌 + `{}` 标记 + 时区浮层）+ 左右分栏 + JSON 编辑区（Beautify / Load Sample / 行数与字符数）+ 表达式栏 + 实时预览 + 卡片结果区（计数 / 待转换提示 / Copy CSV / 行内复制）；**MUST NOT** 出现改版稿里的「Popup entry」按钮与入口说明块
- [X] T105 新建 `src/tabs/json.css`：分栏栅格（`--left-pane-pct`）、两条可拖拽分隔条、语法高亮配色、卡片样式；会话状态 MUST **只存内存**（MUST NOT 写 `localStorage` —— 契约约束「会话只在标签页内存里」）
- [X] T106 更新 `tests/unit/json-page.test.ts`（页面构成断言随新设计调整：卡片列表取代 `Table`，但**裸 `<textarea>` / 裸 `<table>` 仍然禁止**）+ 新建 `tests/unit/json-cards.test.ts` 与 `tests/unit/json-preview.test.ts`
- [X] T107 同步文档：`specs/005-brand-refresh/contracts/json-page.md`（§2 页面构成改写、§3 行为边界修订、新增落地记录）+ `tasks.md` 本节勾选
- [X] T108 全量回归门禁（章程工作流 §6）：`pnpm typecheck` → 0 errors；`pnpm lint` → 0 warnings；`pnpm test` → 全过；`pnpm build` → 成功；`permissions` MUST 仍为 `["storage"]`
- [X] T109 **视觉对齐改版稿**（用户 2026-12-30 反馈「样式要和原型一致，我看到的和原型不一样」）：把 `src/tabs/json.css` 按改版稿的 CSS **逐条重写** —— ① 令牌化改版稿的色值（`--json-*`，**MUST 是完整颜色值**，写 HSL 三元组会让整条声明失效）；② 顶栏 = 深色徽标 + `{}` 标记 + 药丸按钮；③ 主容器居中 1520px、两栏留白；④ JSON 编辑区**带描边**（原来是无框）；⑤ 查询栏**下边框**；⑥ 实时预览 = **灰色面板 + 灰色头 + 绿色状态点 + 改版稿那套语法配色**（键 #52525B / 串 #047857 / 数 #0F766E / 布尔 #6D28D9）；⑦ 卡片 = **浅蓝头部** + 白色 `#序号` 徽标 + 单位小标签；⑧ 行式版式 = 「时区名 + **短偏移小标签**」在左、**时间值右对齐**（无衬线）；⑨ 分段控件 = 灰底 + 白色选中块；⑩ 顶栏标题改回 `Time Lens — JSON`；⑪ 补 `--preview-flex`（与 `--json-flex` 配对）—— ⚠️ 这两个变量 MUST 是**无单位数字**（落在 `flex` 简写的 grow 槽位，写 `52%` 会让整条声明失效 → JSON 编辑区被内容挤扁）；⑫ 原始值带毫秒时补一段毫秒（用记号引擎的 `SSS`）；新增 `formatShortUtcOffset()`（`+0` / `+9` / `-8`）
- [X] T110 **直接用改版稿的样式**（用户 2026-12-30 二次反馈「还是有一些差异，你直接用原型中的样式不行吗」）：把改版稿的 `<style>` 块**原样搬进** `src/tabs/json.css`（186 条规则），页面组件**沿用改版稿的类名**（`app-shell` / `topbar` / `pane-card` / `ts-card` / `tz-row` / `syn-*` …）→ 样式表**一行都不用改写**。只做四处**机械**改动：① 变量加 `jl-` 前缀（47 个）—— 改版稿的 `--border` 与项目令牌**同名**，同名即**自引用** → 整条声明失效、**所有描边消失**；② 变量映射到项目令牌 + 补**深色档**；③ 删「Popup entry」块；④ 补 `#__plasmo` 高度。另修两处：时区浮层面板补 `.tz-popover-panel`（沿用改版稿 `.tz-popover` 外观，定位交给 Radix）+ 关掉 `PopoverContent` 自带的入场动画（否则面板停在 `opacity: 0`）；时区名 / IANA 改用 `<div>`（`<span>` 是行内元素会挤在一行）

---

---

## Phase 11: README 版式重排（2026-12-31 · 参考业界主流 README 做法）

**Goal**: 在不改变 §1 章节顺序、24 条功能清单与事实口径的前提下，按业界主流 README
版式重排视觉：居中 hero（图标 / 标题 / slogan / 简介 / 静态徽章）、浅深截图并排、
安装步骤编号化。

- [X] T111 重排 `README.md` 首屏：图标、标题、slogan、简介、4 枚静态 shields.io 徽章居中；保留图标引用矢量源 `assets/icon.svg`、slogan 逐字一致、简介含触发方式
- [X] T112 将两张真实截图改为并排展示（各 390px），安装步骤改为编号列表；其余章节与 24 条清单内容保持不变
- [X] T113 验收：`wc -c README.md` = 7,023 B（≤ 7,247 B）；清单 24 条；Prettier check 通过；同步 `contracts/readme-structure.md` §8
- [X] T114 按用户 2026-12-31 调整：首屏移除图标；标题改为 `Time Lens`；去掉深色模式截图，仅保留浅色模式截图
- [X] T115 按用户确认重排首屏顺序：标题 → 徽章 → Slogan → 截图 → 简介 → Features

---

---

## Phase 12: 两条用户报告缺陷的修复（2026-12-31 · 走章程「缺陷修复五步流程」）

**Goal**: 修掉用户报告的两条界面缺陷。两条均已按原则十完成「复现 → 用户确认 → 定位原因 → 用户确认 → 方案确认」五步。

- [X] T116 修 `src/components/SiteSwitch.tsx`：站点开关的说明文字改为**只是置灰** —— 去掉 `transition-colors group-hover:text-foreground`，MUST NOT 随 hover 变色；左侧整块 `<button>` 热区与 `onClick`（点击 = 切换开关）**保持不变**（用户拍板）
- [X] T117 修 `src/components/ConverterInput.tsx`：位数说明文字的 `leading-none` → `leading-[1.3]`（10px 行盒 → 13px，≥ 字体所需 12px）→ `g` 的下伸部不再被 `truncate` 的 `overflow: hidden` 裁掉
- [X] T118 补回归断言：`tests/unit/popup-site-toggle.test.ts`（说明文字 MUST NOT 带 `group-hover:text-foreground` / `hover:text-foreground` / `transition-colors`，且 MUST 仍是 `text-muted-foreground`；点击仍切换开关）+ `tests/unit/timestamp-digit-counter.test.ts`（说明文字 MUST NOT 带 `leading-none`，MUST 带 `leading-[1.3]`）
- [X] T119 同步契约：`specs/004-plasmo-ui-rebuild/contracts/popup-ui.md` 新增 **12-g-a′**（说明文字只是置灰、MUST NOT 随 hover 变色；12-g 的热区语义不变）与 **81-a**（说明文字行高 MUST ≥ 12px，MUST NOT `leading-none`）
- [X] T120 全量回归门禁：`pnpm typecheck` → 0 errors；`pnpm lint` → 0 warnings；`pnpm test` → 全过；headless Chrome 用**真实构建产物 CSS** 复测说明文字 `scrollHeight == clientHeight` 且 `g` 完整

---

## Phase 13: 「扩展」菜单改回实心卡片风格 + 提取页左右默认占比（2026-12-31 · 用户拍板）

**Goal**: ① 「扩展」下拉菜单与弹窗里的卡片**同款**（实心纯白 / 12px 档圆角 / 细灰描边 / 一层景深阴影），
触发按钮**打开时有激活底色**，菜单项行尾一枚淡色 `↗` 提示「会开新标签页」；
② JSON 提取页左右分栏的**默认**占比从 44 : 56 改为 **6 : 4**。

> ⚠️ **本阶段推翻 T090**（macOS 毛玻璃菜单：半透明面 + `backdrop-blur-xl` + `rounded-[10px]` + 内缩胶囊高亮）
> —— 用户 2026-12-31 指出三处问题：① 底色半透明 → 下面的 `www.epochconverter…`、说明文字与开关**全透出来**；
> ② 阴影与描边不够实、圆角偏大（胶囊感重）；③ 触发按钮**没有激活态**，菜单与按钮像飘在一起的两个元素。
> `--menu-*` 五个令牌随之**不再被引用**（仍留在 `src/style.css` → 清理待用户确认，不在本阶段顺手删）。
>
> ⚠️ 深色档（用户 2026-12-31 拍板「浅色照抄 + 深色给等价实心档」）：面 `#272727`（= 弹窗深色卡片）、
> 描边 `#3D3D3D`、文字 `#FAFAFA`、悬停/焦点 `#383838`、箭头 `#A6A6A6` —— **同样实心不透明**。

- [X] T121 改 `src/components/ExtensionsMenu.tsx`：面板 `bg-white`（**绝不透明**，MUST NOT 再有 `backdrop-blur` / 任何 alpha）+ `rounded-xl` + `border border-[#E5E7EB]` + `shadow-[0_8px_24px_-4px_rgba(15,23,42,0.12),0_2px_6px_rgba(15,23,42,0.06)]` + `p-1.5`；菜单项 `text-[13px] font-medium text-[#18181B]` + `rounded-lg px-2.5 py-2` + 悬停与键盘焦点共用 `#F4F4F5`；行尾 `↗`（lucide `ArrowUpRight`：`ml-auto` + `text-[#9CA3AF]` + `aria-hidden`，MUST NOT 污染无障碍名称）；触发按钮**打开时**补 `bg-[#F4F4F5] rounded-md`（用 React 的 `open` 状态给类名，MUST NOT 靠 `data-[state=open]:` —— 该按钮同时挂 Tooltip 与 Popover 两层 `data-state`，谁赢取决于 Slot 合并顺序）；`sideOffset={6}` ≡ `mt-1.5`（右对齐贴合触发按钮下方）；菜单项 `opensInNewTab` 仍是**数据驱动**（加一项 = 加一行）
- [X] T122 补回归断言：`tests/unit/json-entry-reachable.test.ts` 新增 5 条 —— 面板 MUST `bg-white` 且 MUST NOT `backdrop-blur` / alpha；面板 `rounded-xl` + `border-[#E5E7EB]` + `p-1.5` + 那层阴影；菜单项 13px / medium / `#18181B` / `rounded-lg` / `px-2.5 py-2` / hover+focus `#F4F4F5`；行尾 `↗` 是这一行**最后一个**元素且 `aria-hidden`；触发器**打开时**有 `#F4F4F5`、**关闭时**没有
- [X] T123 改 `src/tabs/json.tsx` 的 `DEFAULT_LEFT_PCT` **44 → 60**（左 6 右 4；双击分隔条回到 60%），并同步 `src/tabs/json.css` 的 `--left-pane-pct` 兜底值 **44% → 60%**；拖拽范围（`MIN_LEFT_PX = 280` / `MAX_LEFT_RATIO = 0.65`）与「会话只存内存」**不变**
- [X] T124 全量回归门禁：`tsc --noEmit` → 0 errors；`eslint .` → 0 warnings；`vitest run` → **51 个文件 / 747 个用例全过**；`plasmo build` → 成功；产物 CSS 里 MUST 能查到 `.bg-white` / `.border-\[\#E5E7EB\]` / 那两层阴影 / `dark:` 等价档（证明 Tailwind 真的生成了这些任意值类，MUST NOT 只看源码里的类名）；`manifest.json` 的 `permissions` 仍为 `["storage"]`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 无依赖 —— 可立即开始
- **Foundational (Phase 2)**: 依赖 Setup 完成 —— **阻塞全部用户故事**
- **User Stories (Phase 3~8)**: 全部依赖 Foundational 完成
  - **US3 依赖 US2**（浮层的 `:host` 令牌 MUST 与 `src/style.css` 的 `--primary: 210.1 100% 52%` 同值 —— `plan.md` 批次② 依赖批次①）
  - **US5 依赖 US1**（README 引用的是仓库里的**矢量源本身**，由 T005 入库）
  - **US5 的截图依赖 US1~US6 全部完成**（截图 MUST 反映本轮改动之后）→ 拍摄动作落在 Polish 阶段
  - US2 / US4 / US6 之间技术上可并行
- **Polish (Phase 9)**: 依赖全部用户故事完成

### User Story Dependencies

- **US1 (P1)**: Foundational 完成后即可开始 —— 不依赖其他故事
- **US2 (P1)**: Foundational 完成后即可开始 —— 不依赖其他故事
- **US3 (P1)**: 依赖 US2 的主色令牌（值层面的依赖，实现上可与 US2 同批完成）—— 不依赖 US1/US4/US5/US6
- **US4 (P1)**: 依赖 US3 的浮层 React 层（宿主 / 面板 / 行 / 操作按钮）—— 不依赖 US1/US2/US5/US6
- **US5 (P2)**: 依赖 US1 的矢量源入库（T005）—— 不依赖 US2/US3/US4/US6
- **US6 (P2)**: Foundational 完成后即可开始 —— 不依赖 US1~US5（但 US2 的主色令牌会连带生效于提取页执行按钮）

### Within Each User Story

- 测试 MUST 先写并确认**失败**，再实现（仅 T022 / T023 / T034 / T045 / T046 / T047 六项有新增测试任务）
- 纯逻辑层 → 令牌层 → 组件层 → 入口装配
- 故事完成后 MUST 独立验收（`quickstart.md` 对应章节）再进入下一条

### Parallel Opportunities

- Phase 1 的 T002 / T003 同文件（`package.json`）→ **串行**；T004 依赖 T002 的 `sharp` 可用
- Phase 2 的 T006 / T007 可并行（不同文件）；T008 / T009 串行
- Phase 3 的 T010 / T011 可并行（不同验证动作）
- Phase 5 的 T022 / T023 / T024 / T025 / T026 可并行（不同新文件）；T027 依赖 T026；T028 依赖 T024~T027；T029~T033 在 T028 之后串行
- Phase 6 的 T034 可与 T035 并行启动（测试先行）
- Phase 8 的 T045 / T046 / T047 / T050 可并行（不同文件）；T048 / T049 / T051 串行（都触及 `src/popup.tsx` / 命名）
- Phase 9 的 T054 / T058 / T059 / T060 可并行（只读验证与截图）
- **不同用户故事可由不同人并行推进**（前提是 Foundational 已完成，且 US3 已拿到 US2 的令牌值）

---

## Parallel Example: User Story 3

```bash
# 测试先行（并行，不同文件）：
Task: "创建 tests/unit/content-overlay-react.test.ts"
Task: "创建 tests/unit/content-overlay-isolation.test.ts"

# 组件与令牌并行（不同新文件）：
Task: "创建 src/content/overlay/overlay-tokens.css"
Task: "创建 src/content/overlay/OverlayActions.tsx"
Task: "创建 src/content/overlay/OverlayRow.tsx"

# 随后串行装配：
Task: "创建 src/content/overlay/OverlayPanel.tsx"（依赖 OverlayRow）
Task: "创建 src/content/overlay/OverlayRoot.tsx"（依赖上面四个）
Task: "修改 src/content/popup-host.ts"（host.id 唯一化）
Task: "修改 src/contents/timelens.ts"（手动 createRoot + 只留 data-text: 导入）
Task: "删除 src/content/content.css"（手写样式表整体废弃）
Task: "修改 src/content/popup-render.ts / popup-actions.ts / popup-drag.ts / popup-content.ts"
```

---

## Parallel Example: User Story 6

```bash
# 测试与组件先行（并行，不同文件）：
Task: "把 tests/unit/batch-page.test.ts 改名为 tests/unit/json-page.test.ts"
Task: "创建 tests/unit/json-entry-reachable.test.ts"
Task: "创建 src/components/ui/textarea.tsx 与 table.tsx"

# 随后串行装配（共享 src/popup.tsx 与命名）：
Task: "把 src/shared/batch-page.ts 改名为 src/shared/json-page.ts"
Task: "修改 src/popup.tsx 加 JSON 入口"
Task: "把 src/tabs/batch.tsx 改名为 src/tabs/json.tsx 并整页重做"
Task: "全项目措辞与文件名清查"
```

---

## Implementation Strategy

### MVP First (User Story 1)

1. 完成 Phase 1: Setup
2. 完成 Phase 2: Foundational（CRITICAL —— 阻塞所有故事）
3. 完成 Phase 3: User Story 1
4. **STOP and VALIDATE**: 独立验收用户故事 1（扩展栏图标 = 新图，且只有一份来源）

> 本轮**没有**停在 US1 —— `plan.md`「交付计划」已把本轮拆成**三批**（章程原则四「最小可用优先交付」）。
> 下面的批次切点即发布切点：
>
> | 批次 | 内容 | 对应阶段 | 风险 |
> |------|------|----------|------|
> | ① 品牌层 | 图标派生管线 + 主色令牌 + 标题旁图标 + slogan + README（文字部分） | Phase 1 + 2 + 3 + 4 + 7 | **零**（不改任何行为） |
> | ② 浮层重构 + 多浮层 | React + shadcn 浮层 + 多浮层共存 + 行内复制 | Phase 5 + 6 | **高**（浮层是主频界面） |
> | ③ JSON 入口 + 提取页 | 弹窗头部入口 + 提取页 shadcn 重做 + 改名 | Phase 8 | 中（独立闭环） |
> | 发布收尾 | 截图 + CHANGELOG + 版本号 + 门禁 | Phase 9 | — |

### Incremental Delivery（三批上线）

1. Phase 1 + Phase 2 → 管线与口径就位
2. Phase 3 (US1) + Phase 4 (US2) + Phase 7 (US5 的文字部分) → **批次①可上线**（零行为风险）
3. Phase 5 (US3) + Phase 6 (US4) → **批次②**（行为风险最高，单独验收与发布）
4. Phase 8 (US6) → **批次③**
5. Phase 9 → 补拍截图（**必须晚于 ①②③**）→ 跑全量门禁 → 发布 **v0.5.0**

### Parallel Team Strategy

With multiple developers:

1. 团队一起完成 Phase 1 + Phase 2
2. Foundational 完成后：
   - 开发 A：US1 + US2（共享 `package.json` 与 `src/style.css`）
   - 开发 B：US3 + US4（浮层是同一条线，US4 紧跟 US3）
   - 开发 C：US5（README 独立文件；截图等 Phase 9）
   - 开发 D：US6（`src/popup.tsx` 与 A 有交叠 → A 完成后再动头部，或由同一人负责）
3. 各故事独立完成与集成，Phase 9 统一收尾

---

## Notes

- **[P]** = 不同文件、无未完成任务的依赖
- **[Story]** 标签映射到 spec.md 的用户故事，用于可追溯性
- 每个用户故事 MUST 能独立完成与独立测试
- 实现前 MUST 确认测试失败（仅限六项新增测试任务）
- 每个任务或逻辑分组完成后提交（章程原则十二：改动 MUST 先经用户审阅再入 Git 历史）
- 任何 checkpoint 都可停下验收
- 避免：模糊任务、同文件并发冲突、破坏故事独立性的跨故事依赖
- **章程 v1.8.0 的附加约束是本清单的硬约束** —— 实现期 MUST NOT 引入与章程冲突的行为
  （权限画像零变化、`src/lib/json-extract.ts` 的引擎逻辑零改动、界面文案英文、JMESPath 不换引擎）
- **本轮推翻的已定约定**（原则九）已拆成 T006 / T007 / T008 三个显式同步任务 —— MUST 逐条落地，不得跳过
