# Specification Quality Checklist: TimeLens 品牌焕新（图标 / 主色 / Slogan / README）

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-27
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details (languages, frameworks, APIs)
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed

## Requirement Completeness

- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic (no implementation details)
- [x] All acceptance scenarios are defined
- [x] Edge cases are identified
- [x] Scope is clearly bounded
- [x] Dependencies and assumptions identified

## Feature Readiness

- [x] All functional requirements have clear acceptance criteria
- [x] User scenarios cover primary flows
- [x] Feature meets measurable outcomes defined in Success Criteria
- [x] No implementation details leak into specification

## Notes

- **歧义已全部裁决**（见 spec.md「澄清记录」节，2026-12-27，共 7 处）：
  - **Q1 主色落点范围** → 整体改 `--primary` 令牌为 `#0077FF`，Tooltip 豁免；
    `Badge` 默认变体、焦点环、页面内浮层旧蓝明确不改。
  - **Q2 新 slogan** → "Zoom into any moment, across the time zones you follow."
  - **Q3 标题旁图标** → 全项目统一用矢量源 `icon.svg`。
  - **Q3-b 图标文件布局** → 仓库只提交矢量源；扩展位图在构建期自动派生（不入库）。
  - **Q4 README 写多详细** → 按业界落地页标准重写，细节不进 README
    （用户否决了「摘要 + 详细章节」两层方案）。
  - **Q5 清单每条写多详细** → 粗体小标题 + 一句说明。
  - **Q6 清单列哪几项** → **完整功能清单**：v0.4.0 的每一个用户可见能力一条，
    共 **25 条**（用户明确要求「把我当前所有的 feature 都列出来，应该不止 5 条」）。
  - **Q7 README 精简到什么程度** → 标准落地页：图标 + 截图 + 短列表，
    删除原 5 个 `###` 详细小节。
  - **Q8 浮层按钮行怎么改** → 图标按钮 + 固定/关闭移到右上角 + 样式统一 shadcn
    （复核确认三个按钮 copy/pin/close **都在**，git 全历史从未丢过按钮）。
  - **Q9 浮层级复制按钮怎么办** → 去掉浮层级复制，改为**每个时区行一个**复制按钮，
    位置在该行日期时间之后；复制内容改为「该行自己」的文本（所见即所得）。
  - **Q10 要不要去掉浮层里的时间戳** → **作废**：当前浮层本就没有显示 Unix 时间戳，
    每行只有各时区的本地时间。
  - **Q11 React + shadcn 挂到哪里** → **挂进现有的 closed shadow root**
    （用户要求先看业界最佳实践；检索结论：shadow DOM 是业界标准，
    React 渲进 shadow root 是成熟做法）。
  - **Q12 能否同时固定多个浮层** → **能**；模型 = 已固定浮层 N 个共存
    + 未固定（临时）浮层至多 1 个。双击新时间戳 MUST NOT 顶掉已固定的。
  - **Q13 固定浮层要不要设上限** → **上限 5 个**（用户自定）；超出时移除
    **最早固定**的那个并给可见提示；上限是运行时态，不入存储。
  - **Q14 多个浮层位置怎么摆** → **各就各位，允许重叠**；不为避免遮挡而挪位。
  - **Q15 攒到 5 个怎么一次性清掉** → **只留各自的关闭按钮**，
    不新增「关闭全部」类批量入口。
  - **Q16 查询语言要换成 JSONPath 吗** → **不换，保持 JMESPath**（用户更正）；
    不新增依赖、章程「只支持 JMESPath」无需修订。
  - **Q17 JSON 入口放哪** → **弹窗头部，图标按钮**（齿轮旁）；MUST 带 tooltip
    与无障碍名称 —— 这个入口当初就是「找不到」丢的，不能重蹈覆辙。
  - **Q18 这个功能叫什么** → **就叫「JSON」**；入口 tooltip、页面标题
    （`Time Lens — JSON`）、README 清单项统一用它，说明文字承担完整语义。
  - **Q19 提取页用什么组件重做** → **补齐 shadcn `Textarea` + `Table`** 整页重做
    （InputGroup / Badge / Separator / 行内复制）。
  - **Q20 主列表太长怎么拆** → **主列表只留能力型 10 条，交互型另开一节**
    （用户拍板：整体列表太长，交互型 feature 不要挤在主列表里）。
  - **Q21 交互细节那节放哪、什么形态** → **README 内的独立章节
    `## Interaction details`，无序列表**，紧跟 `## Features`。
  - **Q22 README 篇幅上限** → **保持 ≤ 7.2KB**，并**删掉「Repository layout」
    代码树**腾空间（私有仓库，贡献者就是自己）。
  - **Q23 内容脚本入口用 `.ts` 还是 `.tsx`** → **保持 `.ts`**，React 组件另放
    `src/content/overlay/*.tsx`（计划阶段追加，用户拍板）。
    起因是**实测推翻了本规格早先的裁决**（「入口改为 `.tsx`」）：
    Plasmo 会把 `.tsx` 内容脚本自动包装成 Content Script UI，
    `createRoot(document.documentElement)` 渲进**页面 DOM** → 与 FR-034 冲突；
    且「Plasmo 只为 `.tsx` 内容脚本打包 React」这条前提**实测是错的**
    （`.ts` 入口 import 了 React 就照样打包，238 KB）。
- 模板规定最多 3 个 `[NEEDS CLARIFICATION]` 标记 —— 最终规格中**标记数为 0**。
- 章程原则七要求「交互式选项 + 一次一问」，故问题按序逐题提出，
  与本命令模板里「一次性列出全部问题」的默认做法不同；此处以章程为准。
- **本轮（clarify）共提 5 问**，已达模板上限；Q4 的作答推翻了自己的选项，
  连带 Q5/Q6 重新表述后再各问一次。
- 决策辅助材料（不属于模板结构，供实现阶段直接取用）：
  「主色与对比度」「主色落点裁决表」「图标资产与生成管线」「README 目标结构」
  「README Features 清单」「非目标」六节。技术性说明集中在「边界情况」「假设」
  「非目标」三节，FR 列表本身保持「用户可见结果」层级。
- **技术约束已核实**（非推测）：
  - Chrome 不接受 SVG 清单图标 —— 官方文档「WebP and SVG files are not supported」。
  - Plasmo 只扫描 `assets/*.png` 作基础图标，再用 sharp 缩放出 16/32/48/64/128。
  - 矢量源光栅化已实测通过（sharp / librsvg）：128 / 48 / 32 / 16 各档渐变、
    阴影与透明角均正常。
- **业界 README 形态已检索核实**（Q4）：uBlock Origin 把功能细节搬去 Wiki、
  README 只做落地页；Dark Reader 无 Features 章节；Chrome 官方 store-listing
  指南的推荐结构为「一句话 + FEATURES 要点 + HOW TO USE + PRIVACY + PERMISSIONS」。
  → 复用该结构，不自创第三种。
- **一致性复扫**：Q6 改为 25 条完整清单后，User Story 4 与澄清记录里遗留的
  「五行 / 五条清单」「≤ 15 行」「3KB 以内」等 5 条时代表述已全部替换，
  全文无新旧口径冲突。
- **原则九「推翻已定约定」已显式记录**：spec.md 新增「本轮推翻的已定约定」节，
  逐条列出被 Q8 ~ Q11 推翻的 4 条约定（内容脚本零 UI 库依赖 / `.ts` 入口 /
  浮层不改版式配色 / 浮层旧蓝不改）及其出处，交给 `/speckit.plan` 同步修订。
- **业界做法已检索核实**（Q11）：MV3 Extension Dev Hub「Default to a shadow root」、
  Plasmo 官方博客「shadow DOM 是推荐解 / React 可渲进 shadow root」、
  WXT `createShadowRootUi`、Extension.js shadow root 契约 —— 全部指向同一条路。
  → 复用该做法，不自创。
- **多浮层的实现约束已记录**（Q12~Q15）：检测器 MUST 排除**全部**浮层的事件
  （现只排除一个）、DOM 观察与 rAF MUST 共享、影子根样式 MUST 共享、
  `host.id` MUST 唯一化、站点关停 MUST 销毁全部浮层、
  时区变更 MUST 刷新全部浮层 —— 六条均已落进「边界情况」与 FR-040~FR-050。
- **README 功能清单随之扩到 26 条**（新增「Pin several at once」），
  全文「25 条」表述已同步为「26 条」。
- **清单已拆成两节**（Q20~Q22）：`## Features`（能力型 10 条）+
  `## Interaction details`（交互型 14 条），覆盖 26 个原始能力 ——
  其中「Unix Time 模式 + Date & Time 模式」与「自定义格式串 + 30 个记号」
  两组做了合并，故条目数 24。全文「26 条」的表述已同步为「主 10 + 交互 14」。
- **编号 bug 已修**：清单里曾出现两条都编成 21（末尾止于 25），
  已重排为 1–26 连续。
- **入口缺失已查明**：不是「找不到」，是**根本没渲染** ——
  `src/shared/batch-page.ts` 的 `openBatchPage()` 还在，但没有任何地方调用它；
  v0.4.0 重建弹窗时漏掉，而 003 规格明确要求它是「唯一可达入口」。
  → 本轮补入口时 MUST 有**可达性测试**（点入口能打开页面），不能只测「按钮渲染出来了」。
- **命名口径已统一**：全项目（界面 / README / 规格内部表述）的「批量转换 /
  Batch conversion」已改为「JSON / 提取页」；仅保留两处**对照旧状态**的引用
  （原 README 的旧小节名、SC-027 的禁止项表述）。
- **计划阶段的实测更正（Q23）**：本规格早先写的「入口改为 `.tsx`」已被实测推翻并
  更正为「入口保持 `.ts`」。三条硬证据（构建产物标记、Plasmo 模板源码、字节数）
  记录在 `research.md` D5；「本轮推翻的已定约定」表的第 2 行与 FR-039 已同步。
  → 旧口径（004 的「内容脚本零 React」约束与 D14 的前提）已在
  `specs/004-plasmo-ui-rebuild/plan.md` 与 `research.md` 加**勘误注**，历史正文保留不改写。
