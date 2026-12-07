/**
 * 时间戳识别与归一化 —— **纯逻辑模块**。
 *
 * 契约：contracts/timestamp-parsing.md；决策依据：research.md D5。
 *
 * 三条关键约束：
 *
 * 1. **按字符串长度判定位数**（13 位 → 毫秒级，10 位 → 秒级），不使用数值大小启发式
 *    ——避免 `>= 1e11` 的边界歧义。
 * 2. **字符串切分解析**，彻底绕开浮点运算；小数部分用 `slice(0, 3)` **截断**
 *    （与 `Date` 构造器语义一致），而非四舍五入。
 * 3. **静默失败**：非法输入一律返回 `null`，调用方直接结束 —— 不创建 DOM、
 *    不发消息、不显示任何提示（FR-012）。
 */

import type { ParsedTimestamp } from '../shared/types';

/**
 * 选区的最小结构（与 DOM 的 `Selection` 结构兼容）。
 *
 * 用结构化类型而非 DOM 的 `Selection`，是为了让本模块保持**零 DOM 依赖**，
 * 可在 Vitest 中作为纯函数单测（plan.md「关键分层约束」）。
 */
export interface SelectionLike {
  /** 选区文本。 */
  toString(): string;
  /** 是否为折叠选区（单击只放光标）。 */
  readonly isCollapsed: boolean;
  /** 选区范围数量。 */
  readonly rangeCount: number;
}

/** 13 位 → 毫秒级。 */
const MILLIS_PATTERN = /^\d{13}$/;
/** 10 位 → 秒级。 */
const SECONDS_PATTERN = /^\d{10}$/;
/** 10 位 + 小数 → 秒级（秒级带毫秒小数）。 */
const SECONDS_WITH_FRACTION_PATTERN = /^(\d{10})\.(\d+)$/;

/**
 * 识别文本是否为合法 Unix 时间戳。
 *
 * @param raw 候选文本（内部会 `trim()`）
 * @returns 识别结果；非法时返回 `null`（静默失败）
 */
export function parseTimestamp(raw: string): ParsedTimestamp | null {
  const text = raw.trim();

  if (MILLIS_PATTERN.test(text)) {
    return { raw: text, unit: 'milliseconds', epochMs: Number(text) };
  }

  if (SECONDS_PATTERN.test(text)) {
    return { raw: text, unit: 'seconds', epochMs: Number(text) * 1000 };
  }

  const matched = SECONDS_WITH_FRACTION_PATTERN.exec(text);
  if (matched) {
    // 小数部分截断到毫秒（slice 而非四舍五入），不足 3 位补零
    const milliseconds = Number(matched[2].slice(0, 3).padEnd(3, '0'));
    return { raw: text, unit: 'seconds', epochMs: Number(matched[1]) * 1000 + milliseconds };
  }

  return null;
}

/**
 * 从选区中提取候选时间戳文本。
 *
 * 规则（contracts/timestamp-parsing.md §5）：
 *
 * 1. `selection` 为 `null` 或 `rangeCount === 0` → `null`
 * 2. `isCollapsed` → `null`（单击只放光标，无选区）
 * 3. `toString().trim()` 结果含**多于一个**数字序列 → `null`
 * 4. 否则返回 trim 后的文本
 *
 * ⚠️ MUST 使用 `selection.toString()` 而非 `range.toString()` —— 实测跨 `<span>` 的
 * 选区（`170406` + `7200000`）只有 `selection.toString()` 能正确拼成 `1704067200000`。
 */
export function extractCandidateText(selection: SelectionLike | null): string | null {
  if (!selection || selection.rangeCount === 0) {
    return null;
  }
  if (selection.isCollapsed) {
    return null;
  }

  const text = selection.toString().trim();

  // 数字序列 = 数字与小数点构成的连续段 —— 小数形式的一个数字算**一个**序列
  // （否则 "1704700800.123" 会被切成两段而被误判为「多个数字序列」）
  const numberRuns = text.match(/[\d.]+/g);

  // 多于一个数字序列即视为非法（如 "123 456"）
  if (numberRuns && numberRuns.length > 1) {
    return null;
  }

  return text;
}
