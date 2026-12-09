# Implementation Plan: 整合设置到扩展弹窗

**Branch**: `003-consolidate-into-popup` | **Date**: 2026-12-09 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-consolidate-into-popup/spec.md`

---

## Summary

TimeLens v0.2.0 已交付并通过验证。当前用户可见界面分散在**三处**：工具栏弹窗（只有启停 + 时间预览）、独立设置页（6 块设置）、独立批量转换页。用户反馈「所有设置都要打开单独的页面来执行」，希望「点图标 → 就地完成」。

本计划把**全部设置能力**迁入工具栏弹窗，并**彻底删除独立设置页**。

**交付范围**（3 个用户故事，按优先级）：

| 故事 | 优先级 | 内容 | 依赖 |
|------|--------|------|------|
| **US1** | P1 | 弹窗内完成全部设置（时区 / 搜索 / 历史 / 格式 / 时长 / 权限） | 独立 |
| **US2** | P2 | 从弹窗直达批量转换（入口保留在独立页） | 独立（不回归约束） |
| **US3** | P2 | 保留当前站点状态、启停与时间预览 | 独立（不回归约束） |

**技术方案**：

- **构建**：沿用 Vite 8.4.1 + pnpm + TypeScript 6.0.3 三次独立 `build()`。`pages` 模式**移除** `options` HTML 入口，**保留** `popup` 与 `batch`。内容脚本的 IIFE 构建保持不变。
- **界面**：弹窗改为**外部样式表 + class 体系**（从 `options.css` 迁移并收紧），采用「三区 flex 布局」（固定头部 / 可滚动中区 / 固定尾部）。6 个设置组件**直接复用**，仅 `AutoDismissPicker` 改写为步进器。
- **依赖**：**零新增**。既有 6 个组件 + `timezone-actions.ts` 写入链路全部复用。
- **权限**：**完全不变**（`storage` + `activeTab` + `scripting` + 可选主机权限）。
- **存储**：**零新增键、零迁移**。`settings.timezones` / `settings.dateTimeFormat` / `settings.autoDismissMs` / `settings.searchHistory` / `enabledSites` 五个键的**语义与结构完全不变**（FR-017）。
- **移除**：`manifest.json` 的 `options_ui` 声明 + `src/options/` 整个目录。

**关键技术决策**（详见 [research.md](./research.md)）：

| # | 决策 | 关键理由 |
|---|------|---------|
| D1 | 弹窗 `body` 设 `max-height: 580px` + `overflow-y: auto`，滚动发生在弹窗内部 | Chrome 硬上限 800×600；且规避 Chromium issue 541684116（内容高 >600px 会把弹窗宽度撑到 800px） |
| D2 | 自动消失时长改为步进器 `[-] 5 秒 [+]`，**不再用数字输入框** | Chrome 弹窗失焦即销毁 JS 上下文 → 现有「失焦提交」会**静默丢值** |
| D4 | **移除**时区目录的挂载期预热（65ms），改为按需构建 | 弹窗高频打开、搜索低频；高频路径不该为低频路径买单。首次检索仍 ≈66ms，达标 |
| D5 | 样式统一到 `src/popup/popup.css`（从 `options.css` 迁移 + 收紧） | 避免两套样式体系并存导致漂移；`prefers-color-scheme` 只维护一处 |
| D7 | 移除 `options_ui` + `src/options/`，连带影响 10 项（见 research.md D7） | FR-011 |

---

## Technical Context

**Language/Version**: TypeScript **6.0.3**（`strict: true`，target ES2022，module ESNext），运行于 Chromium 内置 V8
> 沿用 v0.1.0 / v0.2.0 的选型。本轮**无新增类型工具链依赖**。

**Primary Dependencies**:

| 用途 | 选型 | 说明 |
|------|------|------|
| 构建 | Vite **8.4.1** + `@vite/plugin-react` **6.3.1** | `pages` 模式移除 `options` 入口 |
| UI | React **19.3.1** + `react-dom` | 沿用；内容脚本仍不引入 React |
| JSON 查询 | `@jmespath-community/jmespath` **1.6.0** | **不变**——仍在批量转换页，**不进弹窗** |
| 扩展 API 类型 | `@types/chrome` **0.3.10** | 不变 |
| 测试 | Vitest **5.1.2** + jsdom **31.0.1** | 改 import 路径；新增步进器用例 |
| 规范/校验 | ESLint **10.16.0** + typescript-eslint **8.74.0** + Prettier **3.10.2** | `tsc --noEmit` 作为类型门禁 |
| 打包 | archiver **8.0.0** | 不变 |

> **运行时第三方依赖矩阵（变更点）**：

| 上下文 | v0.2.0 | v0.3.0 |
|--------|--------|---------|
| content script | 0 | **0**（不变） |
| service worker | 0 | **0**（不变） |
| popup | React | React（不变） |
| options | React | **—（已移除）** |
| batch | React + JMESPath | React + JMESPath（不变） |

> ✅ **无新增依赖、零依赖变更**。

**Storage**: `chrome.storage.local`（仅本地；不使用 `sync`）

| 键 | 类型 | 变更 |
|----|------|------|
| `settings.timezones` | `TimezoneConfig[]` | **不变** |
| `settings.dateTimeFormat` | `DateTimeFormatId` | **不变** |
| `settings.autoDismissMs` | `number` | **不变**（控件变了，存储语义没变） |
| `settings.searchHistory` | `SearchHistoryEntry[]` | **不变** |
| `enabledSites` | `EnabledSite[]` | **不变** |

> **零新增存储键、零迁移、零格式变更**（FR-017）。

**Testing**: Vitest 5.1.2（`tests/unit/**/*.test.ts`，jsdom）+ Chrome 手工验证（弹窗尺寸、浅色/深色、真实权限气泡）
> **TZ 设置不变**：`vitest.config.ts` 顶层 `process.env.TZ = process.env.VITEST_Z ?? 'UTC'`。

**Target Platform**: 桌面 Chromium（Chrome / Edge 等），Manifest V3。不支持移动端浏览器与 Firefox（非 Chromium 内核）

**Project Type**: browser-extension（纯前端，无服务端运行时）

**Performance Goals**:

| 指标 | 目标 | 来源 | 现状/实测 |
|------|------|------|-----------|
| 弹窗呈现延迟 | ≤ 100ms | SC-004 | v0.2.0 已达标；**本轮不劣化**（D4 移除 65ms 预热） |
| 时区检索响应 | ≤ 100ms | FR-002 | **首次 ≈66ms**（含 65ms 目录构建）/ 后续 <1ms |
| 弹窗宽度 | ≈380px | 澄清记录 | 280px → 380px |

> 实测数据见 [research.md](./research.md)「实测数据汇总」。

**Constraints**:

- 包体积 ≤ 1MB（SC-005）；v0.2.0 为 ~350KB / ~115KB ZIP → 本轮预期**略降**（移除整个设置页产物）
- 单页内存占用 ≤ 20MB
- 禁止远程代码与 `eval`；遵循 MV3 默认 CSP
- **权限画像 MUST 与 v0.2.0 完全一致**（FR-013）——MUST NOT 引入 `sidePanel`
- **Chrome 弹窗硬上限 800×600**（`body` MUST 设 `max-height` + 内部滚动）
- **Chrome 弹窗失焦即销毁 JS 上下文**——MUST NOT 依赖 `blur` 事件提交数据
- 界面文案中文；JMESPath / Chrome / Manifest 等专有名词保留英文

**Scale/Scope**:

- 单用户本地扩展，无账号、无服务端、无遥测
- 每个用户最多 3 个时区；时区全量目录 419 条（不变）
- 搜索历史 10 条上限（不变）
- 弹窗承载 8 个区块（站点状态 / 时间预览 / 时区 / 历史 / 格式 / 时长 / 权限 / 批量入口），紧凑后总高 ≈720px > 580px → 内部滚动
- 批量转换：维持独立页，单次会话，粘贴上限 5 MB（全部不变）

---

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

### 原则门禁

| # | 原则 | 门禁判定 | 结论 | 依据 |
|---|------|---------|------|------|
| 一 | 用户优先设计（不可妥协） | 是否简单、美观、直觉 | ✅ PASS | 设置全部收进一个弹窗，去掉「找设置页」这一步；紧凑化 + 步进器让交互更短。**代价**：弹窗内容长需滚动——但这是「一个窗口」与「紧凑」的固有取舍，已由用户确认 |
| 二 | MVP 优先开发 | 是否按 P1/P2/P3 独立可交付 | ✅ PASS | US1 (P1) 单独上线即产生完整价值（设置全部可用）；US2/US3 为不回归约束，各自独立可测 |
| 三 | Chrome 扩展最佳实践 | MV3 / CSP / 权限 / 性能 / 分发 | ✅ PASS | MV3 不变；**权限集零变更**；无远程代码；弹窗尺寸与失焦语义均按 Chromium 实测约束设计 |
| 四 | 最小可用优先交付（不可协商） | 是否收敛到「能部署、能用」 | ⚠️ PASS（带论证） | 见下方复核表「4 处非平凡设计均有硬性约束驱动」 |
| 五 | 不确定先确认（不可协商） | 是否已就歧义提问 | ✅ PASS | 已用交互式选项确认 **5 项**：设置页去留、批量转换承载、弹窗组织方式、紧凑化呈现、时长控件选型 |
| 六 | 逐任务确认（不可协商） | 是否一次只做一个任务 | ➡️ 适用于实现阶段 | 由 `/speckit.tasks` 与实现阶段执行 |
| 七 | 决策以选项形式提出 | 是否以可点击选项给出 | ✅ PASS | 全部 5 项决策均以 A/B/C 具体选项提交，用户逐项拍板 |
| 八 | 显式非目标（YAGNI） | 是否显式列出推迟项 | ✅ PASS | 见下方「显式非目标」章节 + research.md D9 |
| 九 | 越界改动需先确认（不可协商） | 是否触碰其他模块约定 | ✅ PASS（**已确认**） | **改动 1（移除 `options_ui`）** 属清单变更 → 已由用户在选项 A 中明确拍板。**改动 2（`timezone-actions.ts` 迁出 `src/options/`）** 属文件位置变更，不改公开 API 与存储契约 → 实现阶段在任务汇报中明示 |
| 十 | 缺陷修复五步流程（不可协商） | 是否为缺陷修复任务 | ➡️ 不适用 | 本计划为新功能实现 |
| 十一 | 先查现成方案（不可协商） | 是否已检索现成实现 | ✅ PASS | Phase 0 已检索：弹窗尺寸约束（Chrome 官方文档 + Chromium issue 541684116 / 40738633）、权限气泡在弹窗内的行为（issue 40278832 / 379441920）、项目内 6 个可复用组件、样式体系归属。结论见 [research.md](./research.md) D1/D3/D6 |

### 附加约束门禁

| 约束 | 门禁判定 | 结论 | 依据 |
|------|---------|------|------|
| 技术栈：MV3 + TypeScript、纯前端、包管理器与既有约定一致 | MV3+TS？无服务端？包管理器？ | ✅ PASS | 沿用 Vite + pnpm + TS 6.0.3；零新增依赖；无服务端 |
| 平台：仅桌面 Chromium | 是否引入移动端/非 Chromium 适配 | ✅ PASS | 仅针对 Chromium |
| 界面语言中文、专有名词保留英文 | 文案策略 | ✅ PASS | 新增文案全中文；JMESPath / Chrome / Manifest / IANA 保留英文 |
| 功能边界：不支持非 Unix 时间戳、反向转换、跨设备同步、JSONPath | 是否越界实现 | ✅ PASS | 本轮零新增功能边界；存储语义零变更 |
| 时区配置：≤3 个、名称/城市名检索、10 条搜索历史 | 3 条上限？检索？历史？ | ✅ PASS | **完全沿用**既有实现，只换承载位置 |
| 日期时间格式：3–5 预设、默认、显示顺序、字号 | 预设数？默认值？顺序？字号？ | ✅ PASS | 4 个预设与渲染顺序不变；字号仅在**弹窗内**收紧，页面内弹窗的 14px/12px 层级**不变** |
| 弹窗行为：可拖动；自动消失默认 5s 可配 3–10s；DOM 变更即关闭 | 拖动？计时？DOM 变更？ | ✅ PASS | **完全不变**——本轮只改设置**控件**（数字输入框 → 步进器），不改时长语义（3–10s / 0.5s / 默认 5s） |
| 页面启用状态：默认全站不启用、按域名/URL 持久化 | 默认关闭？持久化？ | ✅ PASS | 完全不变；「在本页启用」按钮从弹窗中部**上移到固定头部**（见复核表） |
| 静默失败：非法时间戳不显示任何 UI、不报错 | 是否会弹错误？ | ✅ PASS | 检测器路径零改动 |
| 权限：仅声明必需的最少权限、解释用途 | 权限集是否最小 | ✅ PASS（**关键决策**） | **权限集零变更**。刻意**不引入 `sidePanel`**——它会让设置进入一个常驻侧栏，但会改变权限画像（research.md D1 方案 C 已否决） |
| 数据存储：仅本地、不上传 | 是否外发 | ✅ PASS | 无网络请求；**存储键与语义零变更** |
| 性能预算：弹窗 100ms / 内存 20MB / 包体 1MB / 检索 100ms | 是否满足 | ✅ PASS | **移除** 65ms 目录预热 → 弹窗呈现**改善**；首次检索 ≈66ms 仍达标 |
| 时间戳识别：10 位秒级 + 13 位毫秒级、仅单一连续数字序列 | 识别规则 | ✅ PASS | 完全不变 |

**门禁结论**：无违反项。原则四带论证但不构成违反。原则九的两处跨模块改动中，清单变更已获用户拍板，文件迁移将在实现阶段明示。

### 4 处非平凡设计的硬性约束驱动（原则四论证）

| 设计 | 硬性约束 |
|------|---------|
| 弹窗内部滚动（D1） | Chrome 弹窗硬上限 800×600（官方文档）**且** Chromium issue 541684116 实测：内容高 >600px 会把弹窗宽度撑到 800px |
| 步进器替代数字输入框（D2） | Chrome 弹窗失焦即销毁 JS 上下文 → `blur` 提交必然丢值（项目内 `src/popup/main.tsx:9` 已注明该约束） |
| 移除目录预热（D4） | 实测 65ms vs 弹窗 100ms 预算；弹窗打开频次 >> 搜索频次 |
| 页面内浮层浮雕**不**随弹窗收紧 | 章程附加约束「日期时间格式」明确规定时区 ID 用 12px、日期时间用 14px → 浮层字号**冻结** |

---

## Phase 1 设计后复核

*设计产出后重新核对，确认设计本身没有引入新的违反项。*

| 检查维度 | 设计中的实际做法 | 结论 |
|----------|------------------|------|
| 是否引入了未经确认的权限 | 最终权限集 = `storage` + `activeTab` + `scripting` + 可选主机权限；**无 `sidePanel`**、**无 `tabs`**、**无 `clipboardWrite`** | ✅ PASS |
| 是否引入了服务端/远程依赖 | 零网络请求、零远程代码、零新增依赖 | ✅ PASS |
| 是否违反「最小可用优先交付」 | 4 处非平凡设计均有硬性约束驱动（见上方论证表）；无一是为假想场景的通用化 | ✅ PASS |
| 是否违反「显式非目标」 | 已列出 9 项推迟项，均标注来源与理由 | ✅ PASS |
| 是否违反「不确定先确认」 | 5 项歧义全部用交互式选项确认，记录在 spec「澄清记录」 | ✅ PASS |
| 是否违反「静默失败」 | 时间戳识别路径零改动；弹窗内的错误提示是**设置操作**的失败反馈，与「非法时间戳静默」不冲突 | ✅ PASS |
| 是否违反「界面中文、专有名词保留英文」 | 新增文案全中文；IANA ID / JMESPath / Chrome 保留英文 | ✅ PASS |
| 是否违反「数据仅存本地」 | 存储键零变更；弹窗内无任何持久化写入（批量转换会话仍在独立页，不受影响） | ✅ PASS |
| 是否违反「性能预算」 | 移除 65ms 预热 → 弹窗呈现改善；首次检索 ≈66ms（<100ms）；总高 ≈720px > 580px → 内部滚动 | ✅ PASS |
| 产物路径是否自洽 | `vite.config.ts` 移除 `options` 入口 → `dist/` 不再产出 `dist/src/options/index.html`；`manifest.json` 同步移除 `options_ui`；二者一致 | ✅ PASS |
| 契约文档是否覆盖外部接口 | 新增 2 份契约：弹窗布局与紧凑化、清单增量；其余契约**延续** v0.2.0 | ✅ PASS |
| 是否引入不必要的新抽象 | 新增 1 个组件（步进器）；6 个既有组件**复用不重写**；`timezone-actions.ts` **迁移不重写** | ✅ PASS |
| 是否会丢失既有能力 | 逐项核对 spec FR-001~FR-007 的 6 块设置能力 → 全部有对应的复用组件或新控件 | ✅ PASS |
| 是否会引入「设置找不到」的空壳 | FR-012 明确要求；quickstart.md §2 有专项验证步骤 | ✅ PASS |

**复核结论**：设计未引入新的违反项，全部门禁通过，可进入 Phase 2（任务拆分）。

---

## 显式非目标（推迟项 / v0.3.0 不做）

以下内容**明确不在 v0.3.0 范围**，属于后续迭代而非遗漏工作：

| 推迟项 | 来源 | 推迟到 | 理由 |
|--------|------|--------|------|
| 批量转换搬进弹窗 | spec 排除范围 | v0.4 | 用户已确认保留独立页（选项 C） |
| 浏览器侧边栏承载设置 | spec 排除范围 | v0.4 | 需新增 `sidePanel` 权限，违反 FR-013 |
| 弹窗内的配置项搜索 | spec 显式非目标 | v0.4 | 弹窗内容量不足以让搜索成为瓶颈 |
| 弹窗内的键盘快捷键体系 | spec 显式非目标 | v0.4 | 与核心诉求无直接关系 |
| 批量转换结果的多种导出格式 | v0.2.0 推迟项 | v0.4 | 维持既有形态 |
| 批量转换也提供「复制全部结果」 | spec 澄清记录 | v0.4 | 批量转换维持独立页，原生选中复制已够用 |
| 页面内浮层（content script）改造 | v0.2.0 推迟项 | v0.4 | 属于另一个界面，本次不触碰 |
| 深色模式专项配色体系 | v0.1.0 推迟项 | v0.4 | 现有方案已跟随系统主题正确渲染；紧凑化只改尺寸不改色板 |
| 端到端自动化测试框架 / 覆盖率目标 | v0.1.0 推迟项 | v0.4 | 工程化投入而非用户功能 |

---

## Project Structure

### Documentation (this feature)

```text
specs/003-consolidate-into-popup/
├── plan.md              # This file
├── research.md          # Phase 0 output —— 9 项技术决策 + 实测数据
├── data-model.md        # Phase 1 output —— 状态、存储契约、验证规则
├── quickstart.md        # Phase 1 output —— 端到端验证指南
├── contracts/
│   ├── popup-layout.md       # 🆕 弹窗布局与紧凑化契约
│   └── manifest-v3.md        # 🆕 清单增量（移除 options_ui）
├── spec.md              # Feature specification (input)
├── checklists/
│   └── requirements.md  # Spec quality checklist (input)
└── tasks.md             # Phase 2 output (/speckit.tasks — NOT created by /speckit.plan)
```

> **契约的组织方式**：本轮的 2 份契约**扩展** v0.1.0 / v0.2.0 的 `contracts/`，不取代它们。实现时 MUST 同时对照两套契约——既有契约定义不回归的行为，本轮的契约定义增量行为。

### Source Code (repository root)

```text
src/
├── background/
│   ├── service-worker.ts         # ⬅ 不变
│   ├── site-permissions.ts       # ⬅ 不变
│   └── actions.ts                # ⬅ 不变
├── content/                      # ⬅ 全部不变（零改动）
│   ├── index.ts
│   ├── detector.ts
│   ├── popup-host.ts
│   ├── popup-render.ts
│   ├── popup-content.ts
│   ├── popup-drag.ts
│   ├── auto-dismiss.ts
│   ├── popup-actions.ts
│   └── content.css
├── shared/
│   ├── types.ts                  # ⬅ 仅改注释（4 个上下文 → 3 个）
│   ├── messages.ts               # ⬅ 不变
│   ├── storage.ts                # ⬅ 不变（存储语义零变更）
│   ├── constants.ts              # ⬅ 不变
│   └── batch-page.ts             # ⬅ 不变（批量转换仍走独立页）
├── types/
│   └── css.d.ts                  # ⬅ 不变
├── lib/                          # ⬅ 全部不变（纯逻辑层，零改动）
│   ├── timestamp.ts
│   ├── timezone.ts               # ⬅ 不变（懒构建逻辑已在内部实现）
│   ├── datetime-format.ts
│   ├── format-catalog.ts
│   └── jmespath-batch.ts
├── popup/                        # React：工具栏弹窗（本轮主体）
│   ├── index.html                # ⬅ 改动：内联 <style> → <link> 样式表
│   ├── main.tsx                  # ⬅ 改动：import './popup.css'
│   ├── App.tsx                   # ⬅ 改动：单列纵向滚动编排（承接设置页 App 的逻辑）
│   ├── popup.css                 # 🆕 从 src/options/options.css 迁移 + 全面收紧
│   ├── timezone-actions.ts       # 🆕 从 src/options/timezone-actions.ts 迁移（内容不变）
│   └── components/
│       ├── SiteToggle.tsx        # ⬅ 改动：内联样式 → class；位置上移到固定头部
│       ├── QuickPreview.tsx      # ⬅ 改动：内联样式 → class；删除「打开设置」链接
│       ├── TimezoneList.tsx      # 🆕 从 src/options/components/ 迁移
│       ├── TimezonePicker.tsx    # ⬅ 改动：迁移 + 删除挂载期 65ms 预热
│       ├── SearchHistory.tsx     # 🆕 从 src/options/components/ 迁移
│       ├── FormatPicker.tsx      # 🆕 从 src/options/components/ 迁移
│       ├── AutoDismissPicker.tsx # 🗑️ 删除（由 DurationStepper 取代，见 research.md D2）
│       ├── SitePermissions.tsx   # 🆕 从 src/options/components/ 迁移
│       └── DurationStepper.tsx   # 🆕 步进器组件（− / 值 / +），取代 AutoDismissPicker
├── batch/                        # ⬅ 全部不变（批量转换页维持现状）
│   ├── index.html / main.tsx / App.tsx / batch.css
│   └── components/
└── options/                      # 🗑️ 删除（整个目录）

tests/
├── unit/
│   ├── timestamp.test.ts             # ⬅ 不变
│   ├── timezone.test.ts              # ⬅ 不变
│   ├── datetime-format.test.ts       # ⬅ 不变
│   ├── storage.test.ts               # ⬅ 不变（存储语义零变更）
│   ├── site-permissions.test.ts      # ⬅ 不变
│   ├── actions.test.ts               # ⬅ 不变
│   ├── content-popup.test.ts         # ⬅ 不变
│   ├── content-popup-content.test.ts # ⬅ 不变
│   ├── content-popup-integration.test.ts # ⬅ 不变
│   ├── content-popup-actions.test.ts  # ⬅ 不变
│   ├── content-detector.test.ts      # ⬅ 不变
│   ├── jmespath-batch.test.ts        # ⬅ 不变
│   ├── options-search-history.test.ts # ⬅ 改动：仅改 import 路径 → 重命名 popup-search-history.test.ts
│   ├── options-timezone-actions.test.ts # ⬅ 改动：仅改 import 路径 → 重命名 timezone-actions.test.ts
│   └── duration-stepper.test.ts      # 🆕 步进器行为单测
└── fixtures/                        # ⬅ 不变

public/
├── manifest.json               # ⬅ 改动：移除 options_ui；version 0.3.0（权限不变）
└── icons/                      # ⬅ 不变

vite.config.ts                  # ⬅ 改动：pages 模式移除 options 入口
vitest.config.ts                # ⬅ 不变
tsconfig.json                   # ⬅ 不变
eslint.config.mjs               # ⬅ 不变
.prettierrc.json                # ⬅ 不变
package.json                    # ⬅ 改动：version 0.3.0（依赖零变更）
scripts/package.mjs             # ⬅ 不变
```

**Structure Decision**：沿用 v0.1.0 / v0.2.0 的**单一项目**结构（Option 1）。理由不变：本扩展无服务端、无跨应用复用需求。

**本轮结构变化的核心**：`src/options/` 消失，其内容按职责分流到两处：

| 原文件 | 新位置 | 理由 |
|--------|--------|------|
| `options/components/*.tsx`（6 个） | `src/popup/components/` | 它们是唯一的消费者 |
| `options/options.css` | `src/popup/popup.css` | 同一份样式表服务同一批组件 |
| `options/timezone-actions.ts` | `src/popup/timezone-actions.ts` | 纯逻辑、无 React 依赖（保持可单测），与唯一消费者同处 |
| `options/components/AutoDismissPicker.tsx` | 🗑️ **删除**，由 `src/popup/components/DurationStepper.tsx` 取代 | D2：数字输入框在弹窗内会「失焦丢值」；步进器是**取代**而非「改造」，避免留下一个只包一层壳的空组件 |
| `options/index.html` / `main.tsx` / `App.tsx` | `src/popup/App.tsx`（逻辑并入） | 编排逻辑保留，写入路径改为弹窗 |

**关键分层约束（沿用 + 新增）**：

- `src/lib/**` MUST NOT 依赖 `chrome.*` 或 DOM —— **本轮零改动**
- `src/content/**` MUST NOT 引入 React —— **本轮零改动**
- `src/shared/**` 是跨上下文共享层 —— **本轮仅改注释**
- 🆕 **`src/popup/**` MUST NOT 依赖「页面卸载后仍存活」的假设** —— 弹窗失焦即销毁，任何 MUST 持久化的状态必须**立即写入 `chrome.storage`**（这是 D2 步进器决策的根因）

---

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| 无强制违反项。原则四的「4 处非平凡设计均有硬性约束驱动」已在上方显式论证（Chromium 弹窗尺寸上限 / 失焦销毁语义 / 65ms 预热实测 / 章程字号约定）。原则九的 2 处跨模块改动中，清单变更已获用户拍板（选项 A），文件迁移将在实现阶段逐项明示 | — | — |
