# Implementation Plan: TimeLens v0.2.0 功能补齐

**Branch**: `002-v2-deferred-features` | **Date**: 2026-12-07 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-v2-deferred-features/spec.md`

---

## Summary

TimeLens v0.1.0 已交付并通过验证（`specs/001-create-timelens/verification.md` 结论「全部通过」），覆盖 P1 + P2 全部用户故事。v0.1.0 的计划文档显式列出一批「推迟到 v2」的功能条目——本计划把它们收敛为 **v0.2.0** 一次交付。

**交付范围**（4 个用户故事，按优先级）：

| 故事 | 优先级 | 内容 | 依赖 |
|------|--------|------|------|
| **US1** | P1 | JSON 粘贴 + JMESPath 提取 + 批量转换（独立扩展页） | 独立 |
| **US2** | P2 | 页面内弹窗「复制」与「固定」 | 独立（复用 v0.1.0 的弹窗层） |
| **US3** | P2 | 时间戳取值区间校验 | 独立（纯逻辑，1 个函数） |
| **US4** | P3 | 时区搜索历史智能排序 | 独立（存储层 1 个字段） |

**技术方案**：

- **构建**：沿用 Vite 8.4.1 + pnpm + TypeScript 6.0.3 三次独立 `build()`。新增**第三个 HTML 入口** `src/batch/index.html`（React 扩展页）。内容脚本的 IIFE 构建保持不变。
- **界面**：扩展页（工具栏弹窗、设置页、批量转换页）用 React + TypeScript；页面内弹窗仍是**原生 Shadow DOM**（零 React），新增 `.tl-actions` 按钮行。
- **JSON 查询**：引入 `@jmespath-community/jmespath@1.6.0`（MPL-2.0，88 KB raw / 20.9 KB gzip）。**仅出现在批量转换页产物**——内容脚本与 service worker 保持零第三方运行时依赖。
- **时间**：时间戳识别、时区换算、格式渲染全部沿用 v0.1.0 的 `Intl` 实现与 formatter 缓存，**不新增任何时间库**。
- **存储**：新增 `useCount` 字段到既有 `settings.searchHistory` 键——**键名不变、无迁移、无新增键**。
- **权限**：**完全不变**（`storage` + `activeTab` + `scripting` + 可选主机权限）。复制功能用 `navigator.clipboard.writeText` + `execCommand('copy')` 回退，**不引入 `clipboardWrite`**。

---

## Technical Context

**Language/Version**: TypeScript **6.0.3**（`strict: true`，target ES2022，module ESNext），运行于 Chromium 内置 V8
> 沿用 v0.1.0 的选型与理由（TS 6.0.3 而非 5.9 / 7.0.2，因 typescript-eslint 8.74.0 的 peer 区间为 `>=4.8.4 <6.1.0`）。本轮**无新增类型工具链依赖**。

**Primary Dependencies**:

| 用途 | 选型 | 说明 |
|------|------|------|
| 构建 | Vite **8.4.1** + `@vite/plugin-react` **6.3.1** | 四次 build() 中的 `pages` 模式新增 `batch` HTML 入口 |
| UI | React **19.3.1** + `react-dom` | 用于扩展页（含新增的批量转换页）；内容脚本不引入 React |
| **JSON 查询（新增）** | **`@jmespath-community/jmespath` 1.6.0**（MPL-2.0） | **仅**用于 `src/lib/jmespath-batch.ts`；实测 88 KB raw / 20.9 KB gzip；实测 `eval`/`new Function` **0 命中**（MV3 CSP 零 workaround） |
| 扩展 API 类型 | `@types/chrome` **0.3.10** | 无变化 |
| 测试 | Vitest **5.1.2** + jsdom **31.0.1** | 新增 JMESPath 批处理与弹窗操作的单测 |
| 规范/校验 | ESLint **10.16.0** + typescript-eslint **8.74.0** + Prettier **3.10.2** | `tsc --noEmit` 作为类型门禁 |
| 打包 | archiver **8.0.0** | 无变化 |

> **运行时第三方依赖矩阵（变更点）**：

| 上下文 | v0.1.0 | v0.2.0 |
|--------|--------|---------|
| content script | 0 | **0**（不变） |
| service worker | 0 | **0**（不变） |
| popup / options | React | React |
| **batch** | — | React + **JMESPath** |

**Storage**: `chrome.storage.local`（仅本地；不使用 `sync`）

| 键 | 类型 | 变更 |
|----|------|------|
| `settings.timezones` | `TimezoneConfig[]` | 不变 |
| `settings.dateTimeFormat` | `DateTimeFormatId` | 不变 |
| `settings.autoDismissMs` | `number` | 不变 |
| `settings.searchHistory` | `SearchHistoryEntry[]` | 🆕 **新增 `useCount` 字段**（键名不变、无迁移） |
| `enabledSites` | `EnabledSite[]` | 不变 |

> **无新增存储键**。批量会话**仅存于内存**（FR-028：粘贴的 JSON 不得持久化）。

**Testing**: Vitest 5.1.2（`tests/unit/**/*.test.ts`，jsdom）+ Chrome 手工验证（浅色/深色、真实页面选区交互、剪贴板）
> **TZ 设置不变**：`vitest.config.ts` 顶层 `process.env.TZ = process.env.VITEST_TZ ?? 'UTC'`。

**Target Platform**: 桌面 Chromium（Chrome / Edge 等），Manifest V3。不支持移动端浏览器与 Firefox（非 Chromium 内核）

**Project Type**: browser-extension（纯前端，无服务端运行时）

**Performance Goals**:

| 指标 | 目标 | 来源 | 实测 |
|------|------|------|------|
| 批量转换 100 个时间戳 | ≤ 1s | SC-002 | **4.97ms**（热路径）/ 39.85ms（冷启动） |
| 弹窗呈现延迟 | ≤ 100ms | SC-001 | 不变（v0.1.0 已达标） |
| 时区检索响应 | ≤ 100ms | SC-005 | 不变 |
| JMESPath 提取 100 项 | — | — | **0.05ms** |

> 实测数据见 [research.md](./research.md)「性能预算实测」。全部有 25×–200× 余量。

**Constraints**:

- 包体积 ≤ 1MB（SC-007）；v0.1.0 为 300KB / 89.4KB ZIP → v0.2.0 预期 ~350KB / ~115KB ZIP
- 单页内存占用 ≤ 20MB
- 禁止远程代码与 `eval`；遵循 MV3 默认 CSP（`script-src 'self'`）
- **权限画像 MUST 与 v0.1.0 完全一致**（FR-027）——MUST NOT 引入 `clipboardWrite`
- 用户配置仅存本地浏览器；**粘贴的 JSON 不得持久化**（FR-028）
- 内容脚本与 service worker MUST 保持零第三方运行时依赖
- 界面文案中文；JMESPath / Chrome / Manifest 等专有名词保留英文

**Scale/Scope**:

- 单用户本地扩展，无账号、无服务端、无遥测
- 每个用户最多 3 个时区；时区全量列表约 400+ 条（沿用 v0.1.0）
- 同一时刻最多 1 个页面内弹窗
- 批量转换：单次会话，粘贴上限 5 MB，提取上限 5000 条（实测 100 项仅 0.05ms）
- 搜索历史：10 条上限（不变）
- 本轮交付范围 = US1 + US2 + US3 + US4

---

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

### 原则门禁

| # | 原则 | 门禁判定 | 结论 | 依据 |
|---|------|---------|------|------|
| 一 | 用户优先设计（不可妥协） | 是否简单、美观、直觉 | ✅ PASS | US1 主流程「粘贴 → 输表达式 → 看结果」三步；US2 的复制/固定是弹窗内一键操作；US3/US4 无新增交互面（用户零感知） |
| 二 | MVP 优先开发 | 是否按 P1/P2/P3 独立可交付 | ✅ PASS | US1（P1）单独上线即产生完整价值；US2/US3/US4 各自独立可测 |
| 三 | Chrome 扩展最佳实践 | MV3 / CSP / 权限 / 性能 / 分发 | ✅ PASS | MV3 + `service worker`；JMESPath 实测零 `eval`/`new Function`，**无需**声明 CSP；权限集零变更 |
| 四 | 最小可用优先交付（不可协商） | 是否收敛到「能部署、能用」 | ⚠️ PASS（带论证） | 4 个故事均为 v0.1.0 已识别并推迟的条目，非新增范围。每项设计都有**硬性约束**驱动，非假想场景的通用化（见下方复核表） |
| 五 | 不确定先确认（不可协商） | 是否已就歧义提问 | ✅ PASS | 已用交互式选项确认 1 项：取值区间的下界表述（research.md D11，实测发现下界不可达） |
| 六 | 逐任务确认（不可协商） | 是否一次只做一个任务 | ➡️ 适用于实现阶段 | 由 `/speckit.tasks` 与 `/speckit.implement` 执行 |
| 七 | 决策以选项形式提出 | 是否以可点击选项给出 | ✅ PASS | 取值区间下界以 A/B 两个具体选项提交，用户选 B |
| 八 | 显式非目标（YAGNI） | 是否显式列出推迟项 | ✅ PASS | 见下方「显式非目标」章节 |
| 九 | 越界改动需先确认（不可协商） | 是否触碰其他模块约定 | ➡️ 适用于实现阶段 | **本计划本身**不改动既有约定；**但实现阶段有两处跨模块改动**，已在本计划中显式标注并需按原则九确认（见下方「跨模块改动清单」） |
| 十 | 缺陷修复五步流程（不可协商） | 是否为缺陷修复任务 | ➡️ 不适用 | 本计划为新功能实现 |
| 十一 | 先查现成方案（不可协商） | 是否已检索现成实现 | ✅ PASS | Phase 0 已检索：JMESPath 库选型（复用 D13 并**实测复核**版本/体积/CSP）、剪贴板 API 的权限与安全上下文约束（实测检索）、Pointer Events 的 `preventDefault` 与 `click` 关系（规范原文）、批量界面形态（复用 D13）；结论见 [research.md](./research.md) |

### 附加约束门禁

| 约束 | 门禁判定 | 结论 | 依据 |
|------|---------|------|------|
| 技术栈：MV3 + TypeScript、纯前端、包管理器与既有约定一致 | MV3+TS？无服务端？包管理器？ | ✅ PASS | 沿用 v0.1.0 的 Vite + pnpm + TS 6.0.3；无服务端；JMESPath 是**纯前端**库（实测零 node 内置依赖） |
| 平台：仅桌面 Chromium | 是否引入移动端/非 Chromium 适配 | ✅ PASS | 仅针对 Chromium；不写 Firefox 兼容层 |
| 界面语言中文、专有名词保留英文 | 文案策略 | ✅ PASS | 新增界面文案全中文；Chrome / Manifest / JMESPath / JSONPath / AM / PM 保留英文 |
| 功能边界：不支持非 Unix 时间戳、反向转换、跨设备同步、JSONPath | 是否越界实现 | ✅ PASS | 识别逻辑仅接受 10/13 位数字；不做反向转换；配置仅本地；**明确排除 JSONPath** |
| 时区配置：≤3 个、名称/城市名检索、10 条搜索历史 | 3 条上限？检索？历史？ | ✅ PASS | `settings.timezones` 硬上限 3；检索沿用 v0.1.0；**历史条数上限 10 不变**（FR-026），仅调整排序 |
| 日期时间格式：3–5 预设、默认、显示顺序、字号 | 预设数？默认值？顺序？字号？ | ✅ PASS | 沿用 v0.1.0 的 4 个预设与渲染顺序；批量结果**复用** `formatZoneLine`，字号层级一致 |
| 弹窗行为：可拖动；自动消失默认 5s 可配 3–10s；DOM 变更即关闭 | 拖动？计时？DOM 变更？ | ✅ PASS（**范围扩大，已论证**） | US2 引入「固定」——固定状态下**主动抑制**这两条关闭路径。这是 spec FR-018 明确要求，且已列入 spec 的用户故事与验收场景。v0.1.0 的默认行为（未固定）**完全不变** |
| 页面启用状态：默认全站不启用、按域名/URL 持久化 | 默认关闭？持久化？ | ✅ PASS | 完全不变 |
| 静默失败：非法时间戳不显示任何 UI、不报错 | 是否会弹错误？ | ✅ PASS | US3 的区间外数字**同等静默**（FR-023）；检测器路径零改动 |
| 权限：仅声明必需的最少权限、解释用途 | 权限集是否最小 | ✅ PASS（**关键决策**） | **权限集零变更**。复制功能刻意不引入 `clipboardWrite`——改用 `navigator.clipboard` + `execCommand` 回退（research.md D8/D9）。理由：常驻权限会改变隐私画像，需按原则九单独确认，而本功能并不需要它 |
| 数据存储：仅本地、不上传 | 是否外发 | ✅ PASS | 无网络请求、无远程脚本、无遥测；**新增**：粘贴的 JSON 仅存内存（FR-028） |
| 性能预算：弹窗 100ms / 内存 20MB / 包体 1MB / 检索 100ms | 是否满足 | ✅ PASS | 实测批量 100 ts × 3 tz = 4.97ms（热）/ 39.85ms（冷），余量 25×–200×；包体增量 ~21KB gzip |
| 时间戳识别：10 位秒级 + 13 位毫秒级、仅单一连续数字序列 | 识别规则 | ✅ PASS（**新增上界约束**） | 位数规则不变；新增**上界**约束（2100-01-01），下界由位数规则隐含 |

**门禁结论**：无违反项。原则四带论证但不构成违反（4 个故事均为已识别并推迟的 v2 条目）。原则九的两处跨模块改动已显式列出。

### 跨模块改动清单（实现阶段 MUST 按原则九确认）

| # | 改动 | 影响的模块 | 依据 | 确认方式 |
|---|------|-----------|------|---------|
| 1 | `SearchHistoryEntry` 新增 `useCount` 字段 | `src/shared/types.ts` · `src/shared/storage.ts` · `src/options/components/SearchHistory.tsx` · `tests/unit/storage.test.ts` | FR-025 / FR-026 + data-model §2.1 | spec 已授权；实现阶段在任务汇报中明示 |
| 2 | `startAutoDismiss` 返回值从 `() => void` 改为控制器对象 | `src/content/auto-dismiss.ts` · `src/content/index.ts` · `tests/unit/content-popup.test.ts` | FR-018 / FR-019（固定状态需要暂停计时） | spec 已授权；契约见 contracts/popup-actions.md §3.2 |
| 3 | `vite.config.ts` 的 `pages` 模式新增 `batch` 入口 | `vite.config.ts` · `public/manifest.json`（不变） | FR-001 / FR-003 | spec 已授权；契约见 contracts/manifest-v2.md §2.2 |

> 改动 2 改变了既有模块的**公开 API 形状**——这是 v0.1.0 未预期的跨模块变更，MUST 在实现该任务时单独向用户确认。

---

## Phase 1 设计后复核

*设计产出后重新核对，确认设计本身没有引入新的违反项。*

| 检查维度 | 设计中的实际做法 | 结论 |
|----------|------------------|------|
| 是否引入了未经确认的权限 | 最终权限集 = `storage` + `activeTab` + `scripting` + 可选主机权限；**无 `clipboardWrite`**、**无 `sidePanel`**、**无 `tabs`** | ✅ PASS |
| 是否引入了服务端/远程依赖 | 零网络请求、零远程代码；JMESPath 实测零 node 内置依赖、零 `eval` | ✅ PASS |
| 是否违反「最小可用优先交付」 | 4 处非平凡设计均有**硬性约束**驱动：① 独立扩展页 ← FR-002（popup 失焦即销毁）+ FR-003；② `execCommand` 回退 ← HTTP 非安全上下文（实测 Clipboard API 不可用）；③ 区间仅上界 ← 实测下界不可达（位数规则已隐含 2001-09-09）；④ `useCount` 字段 ← FR-025 的排序要求 | ✅ PASS |
| 是否违反「显式非目标」 | 已列出 9 项推迟项，均标注来源与推迟到哪一版 | ✅ PASS |
| 是否违反「不确定先确认」 | 1 项歧义（下界表述）已用交互式选项确认（research.md D11） | ✅ PASS |
| 是否违反「静默失败」 | 区间外数字的路径全程无 DOM 创建、无消息发送、无控制台错误输出 | ✅ PASS |
| 是否违反「界面中文、专有名词保留英文」 | 新增界面文案中文；Chrome / Manifest / JMESPath / JSONPath 保留英文 | ✅ PASS |
| 是否违反「数据仅存本地」 | 粘贴的 JSON **仅存于内存**（内存态 → 关闭标签页即丢失）；`useCount` 是本地计数 | ✅ PASS |
| 是否违反「性能预算」 | 批量路径实测 4.97ms（热）/ 39.85ms（冷）；formatter 按 tz 缓存复用；JMESPath 库不进内容脚本 | ✅ PASS |
| 产物路径是否自洽 | `vite.config.ts` 入口表、`contracts/manifest-v2.md` §2.3 的 `dist/` 布局、`contracts/batch-conversion.md` §8 的页面路径三方一致 | ✅ PASS |
| 契约文档是否覆盖外部接口 | 4 份新契约覆盖：批量转换、弹窗操作、取值区间、搜索历史排序 + 1 份清单增量；清单增量**扩展**而非取代 v0.1.0 的契约 | ✅ PASS |
| 是否引入不必要的新抽象 | `isWithinTimestampRange` 是唯一新增的导出，且被 `parseTimestamp` 与批量归一化**共用**——不是重复抽象；MUST NOT 为 `ZoneRow`/`BatchResultRow` 抽象公共基类（数据形状不同） | ✅ PASS |

**复核结论**：设计未引入新的违反项，全部门禁通过，可进入 Phase 2（任务拆分）。

---

## 显式非目标（推迟项 / v0.2.0 不做）

以下内容**明确不在 v0.2.0 范围**，属于后续迭代而非遗漏工作：

| 推迟项 | 来源 | 推迟到 | 理由 |
|--------|------|--------|------|
| 批量结果导出为文件（CSV / JSON） | spec 排除范围 | v0.3 | 超出核心场景；核心价值是「看一眼」 |
| 用户自定义时间戳取值区间 | spec 排除范围 | v0.3 | 固定区间已足够；自定义会削弱 FR-023 的一致性 |
| 宽松识别模式（从含字母选区中提取数字串） | v0.1.0 research D9 | v0.3 | 会把 `2024-01-08` 这类日期串误判为时间戳，与 FR-021/FR-023 冲突 |
| 拖拽后重置弹窗倒计时 | v0.1.0 research D11 | v0.3 | 与「固定」功能语义重叠；固定已覆盖「长时间查看」场景 |
| 弹窗改用 `popover` API | v0.1.0 research D8 | v0.3 | 内部实现手段变更；现有隔离方案已满足可见性目标，用户无感知差异 |
| 非模态主机权限申请 | v0.1.0 research D10 | v0.3 | 需更高浏览器版本门槛；现有「用户手势内申请 + 可撤销」已满足最小权限 |
| 深色模式专项配色体系 | v0.1.0 plan | v0.3 | 现有已跟随系统主题正确渲染；双套配色属打磨项 |
| 端到端自动化测试框架 | v0.1.0 plan | v0.3 | 工程化投入而非用户功能；v0.2.0 先保证核心逻辑的单测覆盖 |
| 单元测试覆盖率目标 | v0.1.0 plan | v0.3 | 同上 |
| 批量结果的多标签页/多窗口共享会话 | spec 排除范围 | v0.3 | 会话仅存内存（FR-028），跨标签页共享需持久化——与 FR-028 冲突 |

---

## Project Structure

### Documentation (this feature)

```text
specs/002-v2-deferred-features/
├── plan.md              # This file
├── research.md          # Phase 0 output —— 12 项技术决策
├── data-model.md        # Phase 1 output —— 实体、状态机、校验规则
├── quickstart.md        # Phase 1 output —— 端到端验证指南
├── contracts/
│   ├── batch-conversion.md          # 🆕 批量转换（查询、归一化、错误、扩展页）
│   ├── popup-actions.md             # 🆕 弹窗复制与固定（DOM、事件、剪贴板）
│   ├── timestamp-range.md           # 🆕 取值区间校验
│   ├── search-history-sorting.md    # 🆕 搜索历史智能排序
│   └── manifest-v2.md               # 🆕 清单与产物路径增量
├── spec.md              # Feature specification (input)
├── checklists/
│   └── requirements.md  # Spec quality checklist (input)
└── tasks.md             # Phase 2 output (/speckit.tasks — NOT created by /speckit.plan)
```

> **契约的组织方式**：本轮的 5 份契约**扩展** v0.1.0 的 `specs/001-create-timelens/contracts/`，不取代它们。实现时 MUST 同时对照两套契约——v0.1.0 的契约定义既有行为（不回归），本轮的契约定义增量行为。

### Source Code (repository root)

```text
src/
├── background/
│   ├── service-worker.ts         # ⬅ 不变
│   ├── site-permissions.ts       # ⬅ 不变
│   └── actions.ts                # ⬅ 不变
├── content/
│   ├── index.ts                  # ⬅ 改动：接入固定状态、按钮事件、检测器抑制
│   ├── detector.ts               # ⬅ 改动：排除来自弹窗宿主的事件
│   ├── popup-host.ts             # ⬅ 不变
│   ├── popup-render.ts           # ⬅ 不变
│   ├── popup-content.ts          # ⬅ 不变
│   ├── popup-drag.ts             # ⬅ 不变
│   ├── auto-dismiss.ts           # ⬅ 改动：返回控制器，支持 setPinned
│   ├── popup-actions.ts          # 🆕 操作按钮行 + 剪贴板写入
│   └── content.css               # ⬅ 改动：追加 .tl-actions 样式
├── shared/
│   ├── types.ts                  # ⬅ 改动：SearchHistoryEntry 加 useCount
│   ├── messages.ts               # ⬅ 不变
│   ├── storage.ts                # ⬅ 改动：useCount 归一化/递增/复合排序
│   └── constants.ts              # ⬅ 不变
├── types/
│   └── css.d.ts                  # ⬅ 不变
├── lib/                          # 纯逻辑，无 DOM 依赖，可独立单测
│   ├── timestamp.ts              # ⬅ 改动：区间校验（新增 isWithinTimestampRange）
│   ├── timezone.ts               # ⬅ 不变
│   ├── datetime-format.ts        # ⬅ 不变（批量页复用）
│   ├── format-catalog.ts         # ⬅ 不变
│   └── jmespath-batch.ts         # 🆕 JMESPath 查询与归一化封装
├── popup/                        # React：工具栏弹窗
│   ├── index.html / main.tsx / App.tsx    # ⬅ 改动：加「批量转换」入口
│   └── components/
│       ├── SiteToggle.tsx        # ⬅ 不变
│       └── QuickPreview.tsx      # ⬅ 不变
├── options/                      # React：设置页
│   ├── index.html / main.tsx / App.tsx    # ⬅ 改动：加「批量转换」入口
│   ├── options.css               # ⬅ 不变
│   ├── timezone-actions.ts        # ⬅ 不变
│   └── components/
│       ├── TimezoneList.tsx      # ⬅ 不变
│       ├── SitePermissions.tsx   # ⬅ 不变
│       ├── TimezonePicker.tsx    # ⬅ 不变
│       ├── SearchHistory.tsx     # ⬅ 改动：显示使用次数
│       ├── FormatPicker.tsx      # ⬅ 不变
│       └── AutoDismissPicker.tsx # ⬅ 不变
└── batch/                        # 🆕 React：批量转换页
    ├── index.html                # 🆕 独立扩展页入口
    ├── main.tsx                  # 🆕
    ├── App.tsx                   # 🆕 会话状态与流程编排
    ├── batch.css                 # 🆕 页面样式（含深浅色）
    └── components/
        ├── JsonInput.tsx         # 🆕 粘贴区 + 体积上限提示
        ├── ExpressionInput.tsx   # 🆕 JMESPath 表达式输入
        ├── ResultList.tsx        # 🆕 结果表格（复用 formatZoneLine）
        └── ErrorNotice.tsx       # 🆕 中文错误提示

tests/
├── unit/
│   ├── timestamp.test.ts             # ⬅ 改动：追加区间用例（既有用例全通过）
│   ├── timezone.test.ts              # ⬅ 不变
│   ├── datetime-format.test.ts       # ⬅ 不变
│   ├── storage.test.ts               # ⬅ 改动：追加 useCount 用例
│   ├── site-permissions.test.ts      # ⬅ 不变
│   ├── actions.test.ts               # ⬅ 不变
│   ├── content-popup.test.ts         # ⬅ 改动：按钮行渲染 + pointerdown
│   ├── content-popup-content.test.ts # ⬅ 不变
│   ├── options-timezone-actions.test.ts # ⬅ 不变
│   ├── jmespath-batch.test.ts        # 🆕 批量转换纯逻辑
│   ├── content-popup-actions.test.ts # 🆕 固定状态机 + 剪贴板
│   ├── content-detector.test.ts      # 🆕 检测器排除弹窗事件
│   └── options-search-history.test.ts # 🆕 历史列表渲染与交互
└── fixtures/
    ├── timestamps.json               # ⬅ 不变
    └── batch-samples.json            # 🆕 批量转换测试样例

public/
├── manifest.json               # ⬅ 改动：version 0.2.0（权限不变）
└── icons/                      # ⬅ 不变

vite.config.ts                  # ⬅ 改动：pages 模式新增 batch 入口
vitest.config.ts                # ⬅ 不变
tsconfig.json                   # ⬅ 不变
eslint.config.mjs               # ⬅ 不变
.prettierrc.json                # ⬅ 不变
package.json                    # ⬅ 改动：加 @jmespath-community/jmespath，version 0.2.0
scripts/package.mjs             # ⬅ 不变
```

**Structure Decision**：沿用 v0.1.0 的**单一项目**结构（Option 1）。理由不变：本扩展无服务端、无跨应用复用需求，内容脚本/background/扩展页共享同一套类型与换算逻辑。

**本轮新增目录 `src/batch/`** 的定位：与 `src/popup/`、`src/options/` 平级的**扩展页**目录。三者共享 `src/shared/**` 与 `src/lib/**`。`src/lib/jmespath-batch.ts` 落在 `lib/` 而非 `batch/`，以维持「`src/lib/**` 是零 DOM 依赖的纯逻辑层」这一既有分层约束（可独立单测）。

**关键分层约束（沿用 + 新增）**：

- `src/lib/**` MUST NOT 依赖 `chrome.*` 或 DOM —— 🆕 `jmespath-batch.ts` MUST 遵守此约束（JMESPath 库本身零 node 内置依赖，实测合规）。
- `src/content/**` MUST NOT 引入 React —— 新增的 `popup-actions.ts` 是原生 DOM。
- `src/popup/**`、`src/options/**`、`src/batch/**` 为 React 应用，共享 `src/shared/**` 与 `src/lib/**`。
- 🆕 **JMESPath 库 MUST NOT 进入 `content.js` / `service-worker.js`**——由「独立 HTML 入口」的构建隔离天然保证。

---

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| 无强制违反项。原则四的「本轮 = v0.1.0 已推迟的 4 个 v2 条目」已在上文显式论证（收敛而非扩张，且区间下界表述经用户确认）。原则九的 3 处跨模块改动已列入「跨模块改动清单」，实现阶段须逐项确认 | — | — |
