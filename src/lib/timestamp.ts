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
 * 4. **取值区间判定单点定义**：`isWithinTimestampRange` 是唯一的区间判定实现
 *    （契约：contracts/timestamp-range.md §2）—— 批量转换（US1）与
 *    `parseTimestamp`（US3）MUST 共用它，MUST NOT 各写一份比较逻辑。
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
 * 取值区间上界（Unix 毫秒）：2100-01-01T00:00:00Z。
 *
 * 闭区间 —— 恰好等于该时刻的值（`4102444800000` ms / `4102444800` 秒）MUST 被接受。
 *
 * 下界由位数规则自然确定（10 位秒级最小 `1000000000`、13 位毫秒级最小
 * `1000000000000`，均对应 2001-09-09T01:46:40Z）——因此**不存在**可达的下界，
 * 实现 MUST NOT 引入一个永不生效的下界常量（research.md D11）。
 */
export const MAX_TIMESTAMP_EPOCH_MS = 4102444800000;

/**
 * 判断某个 Unix 毫秒是否落在有效取值区间内。
 *
 * 规则：`Number.isFinite(epochMs)` 且 `0 <= epochMs <= MAX_TIMESTAMP_EPOCH_MS`。
 *
 * 下界的性质：`0` 不是**语义**下界，而是「非负」这一物理约束 —— 位数规则只接受
 * 纯数字串，`parseTimestamp` 产出的 `epochMs` 永远 ≥ 0，因此该下界对既有行为
 * **零影响**，同时让「负数不是合法时间戳」这条契约（contracts/timestamp-range.md
 * §1.2、§6 用例 16）有唯一实现。语义下界（2000-01-01）不可达，MUST NOT 引入
 * （research.md D11）。
 *
 * ⚠️ 本函数**仅供批量转换等不经过字符串识别的场景**使用（JSON 数值已丢失原始
 * 字面量形态，无法走 `parseTimestamp` 的字符串路径）。它同时是区间判定的
 * **唯一实现**——`parseTimestamp` MUST 复用它，MUST NOT 复制比较逻辑。
 */
export function isWithinTimestampRange(epochMs: number): boolean {
  return Number.isFinite(epochMs) && epochMs >= 0 && epochMs <= MAX_TIMESTAMP_EPOCH_MS;
}

/**
 * 识别文本是否为合法 Unix 时间戳。
 *
 * 判定 = **位数规则成立** ∧ **落在有效取值区间内**（`isWithinTimestampRange`）。
 * 区间判定 MUST 基于**归一化后的 `epochMs`** —— `4102444800.001` 的原始字符串
 * 不含上界信息，其归一化结果才含（FR-024）。
 *
 * @param raw 候选文本（内部会 `trim()`）
 * @returns 识别结果；非法或越界时返回 `null`（静默失败）
 */
export function parseTimestamp(raw: string): ParsedTimestamp | null {
  const text = raw.trim();

  if (MILLIS_PATTERN.test(text)) {
    const epochMs = Number(text);
    return isWithinTimestampRange(epochMs) ? { raw: text, unit: 'milliseconds', epochMs } : null;
  }

  if (SECONDS_PATTERN.test(text)) {
    const epochMs = Number(text) * 1000;
    return isWithinTimestampRange(epochMs) ? { raw: text, unit: 'seconds', epochMs } : null;
  }

  const matched = SECONDS_WITH_FRACTION_PATTERN.exec(text);
  if (matched) {
    // 小数部分截断到毫秒（slice 而非四舍五入），不足 3 位补零
    const milliseconds = Number(matched[2].slice(0, 3).padEnd(3, '0'));
    const epochMs = Number(matched[1]) * 1000 + milliseconds;
    return isWithinTimestampRange(epochMs) ? { raw: text, unit: 'seconds', epochMs } : null;
  }

  return null;
}

/* ------------------------------------------------------------------ *
 * 形态识别与按形态格式化（v0.4.0 新增）
 * ------------------------------------------------------------------ */

/**
 * 用户粘贴的时间戳**形态**。
 *
 * - `seconds10` —— 10 位整数秒级（如 `1765900000`）
 * - `millis13` —— 13 位整数毫秒级（如 `1765900000000`）
 * - `seconds10fraction` —— 10 位整数 + 小数秒（如 `1765900000.123`）
 *
 * 主页的「刷新」按钮 MUST 保持用户粘贴时的形态（FR-031），因此需要单独记录形态
 * ——`parseTimestamp` 只返回归一化后的 `epochMs`，形态信息已丢失。
 */
export type TimestampShape = 'seconds10' | 'millis13' | 'seconds10fraction';

/**
 * 识别文本属于哪种时间戳形态。
 *
 * 判定规则与 `parseTimestamp` **完全一致**（同一批正则）—— MUST NOT 出现第二套
 * 识别规则，否则「能解析但识别不出形态」会成为一类难查的缺陷。
 *
 * @returns 形态；文本不是合法时间戳时返回 `null`
 */
export function detectTimestampShape(raw: string): TimestampShape | null {
  const text = raw.trim();

  if (MILLIS_PATTERN.test(text)) {
    return 'millis13';
  }
  if (SECONDS_PATTERN.test(text)) {
    return 'seconds10';
  }
  if (SECONDS_WITH_FRACTION_PATTERN.test(text)) {
    return 'seconds10fraction';
  }
  return null;
}

/**
 * 把某个时刻按指定形态格式化为文本（FR-030 / FR-031）。
 *
 * - `seconds10` → `1765900000`
 * - `millis13` → `1765900000000`
 * - `seconds10fraction` → `1765900000.123`
 *
 * ⚠️ 小数部分用 `slice(0, 3)` **截断**（与 `parseTimestamp` 的语义一致），
 * 而非四舍五入。
 */
export function formatTimestampByShape(shape: TimestampShape, epochMs: number): string {
  const milliseconds = Math.floor(epochMs);
  const seconds = Math.floor(milliseconds / 1000);
  const fraction = milliseconds % 1000;

  switch (shape) {
    case 'seconds10':
      return String(seconds);
    case 'millis13':
      return String(milliseconds);
    case 'seconds10fraction':
      return `${seconds}.${String(fraction).padStart(3, '0')}`;
  }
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
