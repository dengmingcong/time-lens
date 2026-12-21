/**
 * 格式记号的**说明书数据** —— 给「格式串该怎么写」浮窗用。
 *
 * 与 `lib/format-parser.ts` 的记号集一一对应（那边是**引擎**，这里是**文档**）：
 * 引擎决定「哪些记号认得」，这里决定「怎么跟用户解释它们」。
 *
 * ⚠️ 记号集 MUST NOT 在两处各写一份 —— 引擎里多一个记号、说明书里没有，
 * 用户就会遇到「它认得、但说明书里查不到」的记号。两处保持同步的检查：
 * `tests/unit/format-token-help.test.ts` 断言说明书的记号集 = 引擎的记号集。
 */

/** 一个记号的说明。 */
export interface FormatTokenDoc {
  /** 记号本身（如 `YYYY`）。 */
  token: string;
  /** 它做什么（英文）。 */
  meaning: string;
  /** 渲染出来的样子（英文，如 `2026`）。 */
  example: string;
}

/**
 * 全部记号 —— 顺序按「年 → 月 → 日 → 时 → 分 → 秒 → 毫秒 → 上下午 → 偏移」，
 * 与引擎的 `TOKEN_NAMES` 一致（长记号优先）。
 */
export const FORMAT_TOKEN_DOCS: readonly FormatTokenDoc[] = [
  { token: 'YYYY', meaning: 'Four-digit year', example: '2026' },
  { token: 'YY', meaning: 'Two-digit year', example: '26' },
  { token: 'MM', meaning: 'Two-digit month', example: '12' },
  { token: 'M', meaning: 'Month, no padding', example: '9' },
  { token: 'DD', meaning: 'Two-digit day', example: '16' },
  { token: 'D', meaning: 'Day, no padding', example: '6' },
  { token: 'HH', meaning: 'Hour (24-hour), two digits', example: '16' },
  { token: 'H', meaning: 'Hour (24-hour), no padding', example: '6' },
  { token: 'hh', meaning: 'Hour (12-hour), two digits', example: '04' },
  { token: 'h', meaning: 'Hour (12-hour), no padding', example: '4' },
  { token: 'mm', meaning: 'Two-digit minute', example: '13' },
  { token: 'm', meaning: 'Minute, no padding', example: '3' },
  { token: 'ss', meaning: 'Two-digit second', example: '20' },
  { token: 's', meaning: 'Second, no padding', example: '0' },
  { token: 'SSS', meaning: 'Millisecond', example: '123' },
  { token: 'A', meaning: 'AM / PM', example: 'PM' },
  { token: 'a', meaning: 'am / pm', example: 'pm' },
  { token: 'Z', meaning: 'UTC offset, no colon', example: '+0800' },
  { token: 'ZZ', meaning: 'UTC offset, with colon', example: '+08:00' },
];

/** 一条常用整串示例。 */
export interface FormatPatternExample {
  /** 这一串叫什么（英文）。 */
  label: string;
  /** 格式串本身。 */
  pattern: string;
}

/**
 * 常用整串 —— 浮窗下半部分，**点一下就填进输入框**。
 *
 * 覆盖用户最常写的几种：ISO 8601、美式、欧式、带毫秒、带偏移、只有时间、只有日期。
 */
export const FORMAT_PATTERN_EXAMPLES: readonly FormatPatternExample[] = [
  { label: 'ISO 8601', pattern: 'YYYY-MM-DD HH:mm:ss' },
  { label: 'US date', pattern: 'MM/DD/YYYY hh:mm A' },
  { label: 'European date', pattern: 'DD/MM/YYYY HH:mm:ss' },
  { label: 'With milliseconds', pattern: 'YYYY-MM-DD HH:mm:ss.SSS' },
  { label: 'With UTC offset', pattern: 'YYYY-MM-DD HH:mm:ss ZZ' },
  { label: 'Time only', pattern: 'HH:mm:ss' },
  { label: 'Date only', pattern: 'YYYY-MM-DD' },
];

/** 记号之外的一切（数字、空格、标点）都**原样照抄** —— 说明书的脚注。 */
export const FORMAT_TOKEN_FOOTNOTE =
  'Everything else is copied as-is, so "-" and "/" stay "-" and "/". Use h or hh with A or a for a 12-hour clock.';
