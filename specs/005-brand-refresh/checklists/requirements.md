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
