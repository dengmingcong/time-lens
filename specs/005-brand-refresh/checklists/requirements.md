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

- **歧义已全部裁决**（见 spec.md「澄清记录」节，2026-12-27）：
  - **Q1 主色落点范围** → 整体改 `--primary` 令牌为 `#0077FF`，Tooltip 豁免；
    `Badge` 默认变体、焦点环、页面内浮层旧蓝明确不改。
  - **Q2 新 slogan** → "Zoom into any moment, across the time zones you follow."
  - **Q3 标题旁图标** → 全项目统一用矢量源 `icon.svg`。
  - **Q3-b 图标文件布局** → 仓库只提交矢量源；扩展位图在构建期自动派生（不入库）。
- 模板规定最多 3 个 `[NEEDS CLARIFICATION]` 标记 —— 最终规格中**标记数为 0**；
  Q3-b 是用户在 Q3 之后追加的指令（「统一改为 svg」+ 文件布局选择），
  属新增决策而非第 4 个未决标记。
- 章程原则七要求「交互式选项 + 一次一问」，故四问按 Q1 → Q2 → Q3 → Q3-b 顺序逐题提出，
  与本命令模板里「一次性列出全部问题」的默认做法不同；此处以章程为准。
- 「主色与对比度」「主色落点裁决表」「图标资产与生成管线」「非目标」四节为本次新增的
  决策辅助材料，供实现阶段直接取用，不属于模板结构。
- **技术约束已核实**（非推测）：
  - Chrome 不接受 SVG 清单图标 —— 官方文档「WebP and SVG files are not supported」。
  - Plasmo 只扫描 `assets/*.png` 作基础图标，再用 sharp 缩放出 16/32/48/64/128。
  - 矢量源光栅化已实测通过（sharp / librsvg）：128 / 48 / 32 / 16 各档渐变、
    阴影与透明角均正常。
