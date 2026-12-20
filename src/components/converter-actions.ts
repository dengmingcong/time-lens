/**
 * 弹窗**双向转换器**的纯逻辑 —— 无 React 依赖，可直接单测。
 *
 * 契约：contracts/popup-ui.md §3.1；FR-029~FR-035。
 *
 * 四条硬性规则：
 *
 * 1. 两个方向**各自独立维护输入** —— 切换方向 MUST NOT 把一个方向的内容带入
 *    另一个方向，也 MUST NOT 静默改写对方已输入的内容（FR-035）。
 * 2. 时间戳方向：预填当前时刻的「10 位整数 + 三位小数」；刷新时保持**用户粘贴
 *    时的形态**（FR-030 / FR031）。
 * 3. 日期时间方向：预填当前 **UTC** 时刻的 **ISO** 表示；解析按「当前格式优先、
 *    ISO 兜底」（FR-033）；刷新时保持**用户所采用的那种格式**（FR-033）。
 * 4. 日期时间方向 MUST **不展示、复制或以任何形式呈现 Unix 时间戳**（FR-035）。
 */

import { detectTimestampShape, formatTimestampByShape, parseTimestamp } from '../lib/timestamp';
import type { TimestampShape } from '../lib/timestamp';
import { formatByPattern, getLocalTimezoneId, parseDateTimeInput } from '../lib/format-parser';

/** 输入方向。 */
export type ConverterMode = 'timestamp' | 'datetime';

/** 时间戳方向的默认形态（FR-030）。 */
export const DEFAULT_TIMESTAMP_SHAPE: TimestampShape = 'seconds10fraction';

/** 时间戳方向的解析结果。 */
export type TimestampParseResult =
  { ok: true; epochMs: number; source: 'timestamp' } | { ok: false; error: string };

/** 日期时间方向的解析结果。 */
export type DatetimeParseResult =
  { ok: true; epochMs: number; source: 'pattern' | 'iso' } | { ok: false; error: string };

/** 时间戳方向的错误提示（英文）。 */
export const TIMESTAMP_ERROR =
  'Invalid timestamp. Enter a 10-digit, 13-digit, or fractional Unix timestamp.';

/** 日期时间方向的错误提示（英文）。 */
export const DATETIME_ERROR = 'Invalid date and time. Enter a value such as 2026-12-16 16:13:20.';

/** 时间戳方向的预填文本：当前时刻，10 位整数 + 三位小数。 */
export function buildTimestampPrefill(now: number): string {
  return formatTimestampByShape(DEFAULT_TIMESTAMP_SHAPE, now);
}

/** 日期时间方向的预填文本：当前 **UTC** 时刻的 ISO 表示。 */
export function buildDatetimePrefill(now: number): string {
  return new Date(now).toISOString();
}

/**
 * 解析时间戳方向的输入。
 *
 * 解析失败 MUST 给出**英文内联提示**，且调用方 MUST **不清空输入**（FR-034）。
 */
export function parseTimestampInput(text: string): TimestampParseResult {
  const parsed = parseTimestamp(text);
  if (!parsed) {
    return { ok: false, error: TIMESTAMP_ERROR };
  }
  return { ok: true, epochMs: parsed.epochMs, source: 'timestamp' };
}

/**
 * 识别用户粘贴的时间戳形态 —— 决定刷新时用什么形态回填（FR-031）。
 *
 * 识别不出（非法输入）时返回 `null`，调用方保持原有形态。
 */
export function resolveTimestampShape(text: string, fallback: TimestampShape): TimestampShape {
  return detectTimestampShape(text) ?? fallback;
}

/**
 * 解析日期时间方向的输入。
 *
 * 「当前格式优先、ISO 兜底」的组合逻辑 MUST 落在**同一处**（FR-033）——
 * 本模块直接委托记号引擎的 `parseDateTimeInput`。
 */
export function parseDatetimeInput(text: string, pattern: string): DatetimeParseResult {
  const parsed = parseDateTimeInput(text, pattern);
  if (!parsed) {
    return { ok: false, error: DATETIME_ERROR };
  }
  return { ok: true, epochMs: parsed.epochMs, source: parsed.source };
}

/**
 * 刷新时该回填什么文本。
 *
 * - 时间戳方向：保持**用户粘贴的形态**（`shape`）。
 * - 日期时间方向：保持**用户所采用的那种格式** —— ISO 就用 ISO，自定义格式就用
 *   自定义格式（FR-033）。
 */
export function buildRefreshText(
  mode: ConverterMode,
  now: number,
  options: { shape: TimestampShape; pattern: string; source: 'pattern' | 'iso' | null },
): string {
  if (mode === 'timestamp') {
    return formatTimestampByShape(options.shape, now);
  }
  if (options.source === 'iso') {
    return buildDatetimePrefill(now);
  }
  return formatByPattern(now, getLocalTimezoneId(), options.pattern);
}
