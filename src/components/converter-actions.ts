/**
 * 弹窗**双向转换器**的纯逻辑 —— 无 React 依赖，可直接单测。
 *
 * 契约：contracts/popup-ui.md §3.1 / §3.4；FR-029~FR-035、FR-062。
 *
 * 四条硬性规则：
 *
 * 1. 两个方向**各自独立维护输入** —— 切换方向 MUST NOT 把一个方向的内容带入
 *    另一个方向，也 MUST NOT 静默改写对方已输入的内容（FR-035）。
 * 2. 时间戳方向：预填当前时刻的「10 位整数 + 三位小数」；刷新时保持**用户粘贴
 *    时的形态**（FR-030 / FR031）。
 * 3. 日期时间方向：输入是**日期时间选择控件**（原生 `datetime-local`），值是
 *    **墙上时间**；它属于**所选输入时区**（FR-032 / FR-033 / FR-062），
 *    刷新时回填该时区下的当前时刻。
 * 4. 日期时间方向 MUST **不展示、复制或以任何形式呈现 Unix 时间戳**（FR-035）。
 */

import { detectTimestampShape, formatTimestampByShape, parseTimestamp } from '../lib/timestamp';
import type { TimestampShape } from '../lib/timestamp';
import { formatDateTimeLocalValue, parseDateTimeLocalInput } from '../lib/format-parser';

/** 输入方向。 */
export type ConverterMode = 'timestamp' | 'datetime';

/** 时间戳方向的默认形态（FR-030）。 */
export const DEFAULT_TIMESTAMP_SHAPE: TimestampShape = 'seconds10fraction';

/** 时间戳方向的解析结果。 */
export type TimestampParseResult =
  { ok: true; epochMs: number; source: 'timestamp' } | { ok: false; error: string };

/** 日期时间方向的解析结果。 */
export type DatetimeParseResult = { ok: true; epochMs: number } | { ok: false; error: string };

/** 时间戳方向的错误提示（英文）。 */
export const TIMESTAMP_ERROR =
  'Invalid timestamp. Enter a 10-digit, 13-digit, or fractional Unix timestamp.';

/** 日期时间方向的错误提示（英文）。 */
export const DATETIME_ERROR = 'Invalid date and time. Pick a valid date and time.';

/**
 * 时间戳输入框里的**位数计数器**的提示语（悬停显示，英文）。
 *
 * 说清「该输几位」：10 位（秒级）、13 位（毫秒级），或 10 位带小数（秒级 + 毫秒）。
 */
export const TIMESTAMP_DIGIT_HINT =
  'Enter a 10-digit or 13-digit Unix timestamp (10 digits with a decimal fraction also works).';

/** 位数计数器的档位。 */
export type TimestampDigitState = 'empty' | 'good' | 'warn' | 'bad';

/** 位数计数器的结果。 */
export interface TimestampDigitInfo {
  /** **小数点前**的数字个数（用户拍板：数整数部分）。 */
  digits: number;
  /** 颜色档位：`good` 绿 / `warn` 黄 / `bad` 红 / `empty` 灰。 */
  state: TimestampDigitState;
  /** 跟在数字后面的**说明**（英文）—— 讲清这个数字是什么、哪些才算对。 */
  note: string;
}

/**
 * 说明：位数正确。
 *
 * ⚠️ 文案 MUST **短** —— 它与计数徽标并排待在输入框里（框宽固定 300px，
 * 徽标占 24px，留给说明的只有 ≈114px）。
 */
const NOTE_CORRECT = '10 or 13 is correct';
/** 说明：位数不对。 */
const NOTE_USE_10_OR_13 = 'use 10 or 13 digits';
/** 说明：13 位后面不该跟小数（秒级才允许小数毫秒部分）。 */
const NOTE_NO_FRACTION_AFTER_13 = 'no fraction after 13';
/** 说明：10 位后面跟了小数点，但小数还没写完。 */
const NOTE_FINISH_FRACTION = 'finish the fraction';
/** 说明：混进了非数字字符。 */
const NOTE_NUMBERS_ONLY = 'numbers only';

/**
 * 统计时间戳输入的**位数**，并给出颜色档位与说明。
 *
 * ## 数的是**小数点前**的数字个数
 *
 * 用户拍板：`1765900000.123` → **10** 位（提示语说的是「10 位带小数」——
 * 小数位不算进「位数」）；`1765900000000` → **13** 位。
 *
 * ## 档位
 *
 * - `good`（绿）—— 正是引擎认得的形态：10 位整数、13 位整数、10 位整数 + 小数；
 * - `warn`（黄）—— **差一位**的形态：9 / 11 / 12 位；或 13 位后面跟了小数
 *   （引擎不认 —— 小数毫秒部分只属于**秒级**）；
 * - `bad`（红）—— 明显不对：≤8 位、≥14 位，或混进了非数字字符；
 * - `empty`（灰）—— 还没输入。
 *
 * ## 说明 MUST 与数字**不矛盾**
 *
 * 用户反馈：「如果是 13 位加小数的话，这个提示就没法匹配上，因为按照提示，
 * 13 位加小数也是正确的」→ 说明按**形态**分别给，而不是一句话套所有情况
 * （否则会出现「数字写着 13，说明却说『用 10 或 13 位』」这种自相矛盾）。
 *
 * ⚠️ `good` MUST 与 `parseTimestamp` 认得的形态**一致** —— 计数器说绿、
 * 解析却失败，比没有计数器更让人困惑。
 */
export function describeTimestampDigits(text: string): TimestampDigitInfo {
  const trimmed = text.trim();
  if (trimmed === '') {
    return { digits: 0, state: 'empty', note: NOTE_USE_10_OR_13 };
  }

  const dotCount = (trimmed.match(/\./g) ?? []).length;
  const dotIndex = trimmed.indexOf('.');
  const hasDot = dotIndex >= 0;
  const integerPart = hasDot ? trimmed.slice(0, dotIndex) : trimmed;
  const fractionPart = hasDot ? trimmed.slice(dotIndex + 1) : '';
  const digits = (integerPart.match(/\d/g) ?? []).length;

  /** 非法字符：除数字与**至多一个**小数点以外的东西。 */
  const junk = /[^0-9.]/.test(trimmed) || dotCount > 1;

  // ① 混进了非数字字符
  if (junk) {
    return { digits, state: 'bad', note: NOTE_NUMBERS_ONLY };
  }

  // ② 整数部分不是 10 位、也不是 13 位
  if (digits !== 10 && digits !== 13) {
    const near = digits === 9 || digits === 11 || digits === 12;
    return { digits, state: near ? 'warn' : 'bad', note: NOTE_USE_10_OR_13 };
  }

  // ③ 没有小数点 → 10 位或 13 位整数，合法
  if (!hasDot) {
    return { digits, state: 'good', note: NOTE_CORRECT };
  }

  // ④ 13 位后面跟小数 → 引擎不认（小数毫秒部分只属于秒级）
  if (digits === 13) {
    return { digits, state: 'warn', note: NOTE_NO_FRACTION_AFTER_13 };
  }

  // ⑤ 10 位 + 小数：小数部分必须写完（`1234567890.` 还不是合法形态）
  if (fractionPart === '' || !/^\d+$/.test(fractionPart)) {
    return { digits, state: 'warn', note: NOTE_FINISH_FRACTION };
  }

  return { digits, state: 'good', note: NOTE_CORRECT };
}

/** 时间戳方向的预填文本：当前时刻，10 位整数 + 三位小数。 */
export function buildTimestampPrefill(now: number): string {
  return formatTimestampByShape(DEFAULT_TIMESTAMP_SHAPE, now);
}

/**
 * 日期时间方向的预填值：**所选输入时区**下的当前时刻。
 *
 * 形态是原生日期时间选择控件的值（`YYYY-MM-DDTHH:mm:ss`）—— 墙上时间，
 * 不带时区信息（FR-032）。
 */
export function buildDatetimePrefill(now: number, timezoneId: string): string {
  return formatDateTimeLocalValue(now, timezoneId);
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
 * 值是**墙上时间**（原生选择控件的形态），按**所选输入时区**理解（FR-033）。
 * 空值（用户清空 / 正在输入）MUST NOT 报错 —— 那不是「非法输入」，
 * 只是「还没填完」。
 */
export function parseDatetimeInput(text: string, timezoneId: string): DatetimeParseResult {
  if (!text.trim()) {
    return { ok: false, error: '' };
  }
  const epochMs = parseDateTimeLocalInput(text, timezoneId);
  if (epochMs === null) {
    return { ok: false, error: DATETIME_ERROR };
  }
  return { ok: true, epochMs };
}

/**
 * 刷新时该回填什么内容。
 *
 * - 时间戳方向：保持**用户粘贴的形态**（`shape`）。
 * - 日期时间方向：回填**所选输入时区**下的当前时刻（FR-032）。
 */
export function buildRefreshText(
  mode: ConverterMode,
  now: number,
  options: { shape: TimestampShape; timezoneId: string },
): string {
  if (mode === 'timestamp') {
    return formatTimestampByShape(options.shape, now);
  }
  return formatDateTimeLocalValue(now, options.timezoneId);
}
