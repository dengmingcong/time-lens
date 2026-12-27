/**
 * 格式记号的**说明书数据** —— 给「格式串该怎么写」浮窗与**完整参考页**用。
 *
 * 与 `lib/format-parser.ts` 的记号集一一对应（那边是**引擎**，这里是**文档**）：
 * 引擎决定「哪些记号认得」，这里决定「怎么跟用户解释它们」。
 *
 * ⚠️ 记号集 MUST NOT 在两处各写一份 —— 引擎里多一个记号、说明书里没有，
 * 用户就会遇到「它认得、但说明书里查不到」的记号。两处保持同步的检查：
 * `tests/unit/format-token-help.test.ts` 断言说明书的记号集 = 引擎的记号集
 * （`SUPPORTED_FORMAT_TOKENS`）。
 *
 * ## 两处用法不同（2026-12-27 用户反馈轮）
 *
 * 用户反馈：「view all tokens 页展示的内容和下拉框的内容一致，那就没有必要做
 * view all tokens 了，view all tokens 应该展示语言支持的**所有的** token。」
 *
 * - **浮窗**（帮助浮窗）= **速查**：只列最常用的那些，340px 宽里能一屏看完。
 * - **完整参考页**（`tabs/tokens.html`）= **全量**：**所有**记号，按用途分组。
 */

/** 一个记号的说明。 */
export interface FormatTokenDoc {
  /** 记号本身（如 `YYYY`）。 */
  token: string;
  /** 它做什么（英文）。 */
  meaning: string;
  /** 渲染出来的样子（英文，如 `2026`）。 */
  example: string;
  /** 所属分组（完整参考页按组展示）。 */
  group: FormatTokenGroupId;
}

/** 记号的分组。 */
export type FormatTokenGroupId =
  | 'year'
  | 'month'
  | 'day'
  | 'dayOfYear'
  | 'weekday'
  | 'hour'
  | 'minute'
  | 'second'
  | 'millisecond'
  | 'meridiem'
  | 'quarter'
  | 'offset'
  | 'unix';

/** 一个分组（完整参考页的一节）。 */
export interface FormatTokenGroup {
  id: FormatTokenGroupId;
  /** 分组标题（英文）。 */
  title: string;
  /** 这个分组的一句话说明（英文）。 */
  note: string;
}

/**
 * 全部**分组** —— 完整参考页按它分段展示。
 *
 * 顺序 = 从大到小（年 → 月 → 日 → … → Unix），符合读时间串的习惯。
 */
export const FORMAT_TOKEN_GROUPS: readonly FormatTokenGroup[] = [
  { id: 'year', title: 'Year', note: 'The calendar year.' },
  { id: 'month', title: 'Month', note: 'The month, as a number or as a name.' },
  { id: 'day', title: 'Day of month', note: 'The day inside the month.' },
  {
    id: 'dayOfYear',
    title: 'Day of year',
    note: 'How many days since January 1st (1 = the first day).',
  },
  {
    id: 'weekday',
    title: 'Weekday',
    note: 'The day of the week. It is derived from the date, never the other way round.',
  },
  { id: 'hour', title: 'Hour', note: '24-hour (HH, H) or 12-hour (hh, h) clock.' },
  { id: 'minute', title: 'Minute', note: 'The minute inside the hour.' },
  { id: 'second', title: 'Second', note: 'The second inside the minute.' },
  { id: 'millisecond', title: 'Millisecond', note: 'The millisecond inside the second.' },
  { id: 'meridiem', title: 'AM / PM', note: 'Uppercase (A) or lowercase (a).' },
  { id: 'quarter', title: 'Quarter', note: 'The quarter of the year: 1, 2, 3 or 4.' },
  { id: 'offset', title: 'UTC offset', note: 'The offset of the time zone from UTC.' },
  {
    id: 'unix',
    title: 'Unix time',
    note: 'The moment itself — seconds (X) or milliseconds (x). It ignores the time zone.',
  },
];

/**
 * 全部记号 —— **完整参考页**用的那份（30 个）。
 *
 * 顺序与 `SUPPORTED_FORMAT_TOKENS`（引擎的那份）一致。
 */
export const FORMAT_TOKEN_DOCS: readonly FormatTokenDoc[] = [
  // Year
  { token: 'YYYY', meaning: 'Four-digit year', example: '2026', group: 'year' },
  { token: 'YY', meaning: 'Two-digit year', example: '26', group: 'year' },

  // Month
  { token: 'MMMM', meaning: 'Full month name', example: 'December', group: 'month' },
  { token: 'MMM', meaning: 'Short month name', example: 'Dec', group: 'month' },
  { token: 'MM', meaning: 'Two-digit month', example: '12', group: 'month' },
  { token: 'M', meaning: 'Month, no padding', example: '9', group: 'month' },

  // Day of month
  { token: 'DD', meaning: 'Two-digit day', example: '16', group: 'day' },
  { token: 'Do', meaning: 'Ordinal day', example: '16th', group: 'day' },
  { token: 'D', meaning: 'Day, no padding', example: '6', group: 'day' },

  // Day of year
  { token: 'DDDD', meaning: 'Three-digit day of year', example: '350', group: 'dayOfYear' },
  { token: 'DDD', meaning: 'Day of year, no padding', example: '350', group: 'dayOfYear' },

  // Weekday
  { token: 'dddd', meaning: 'Full weekday name', example: 'Sunday', group: 'weekday' },
  { token: 'ddd', meaning: 'Short weekday name', example: 'Sun', group: 'weekday' },
  { token: 'd', meaning: 'Day of week (0 = Sunday)', example: '0', group: 'weekday' },

  // Hour
  { token: 'HH', meaning: 'Two-digit hour, 24-hour clock', example: '16', group: 'hour' },
  { token: 'H', meaning: 'Hour, no padding, 24-hour clock', example: '6', group: 'hour' },
  { token: 'hh', meaning: 'Two-digit hour, 12-hour clock', example: '04', group: 'hour' },
  { token: 'h', meaning: 'Hour, no padding, 12-hour clock', example: '4', group: 'hour' },

  // Minute
  { token: 'mm', meaning: 'Two-digit minute', example: '13', group: 'minute' },
  { token: 'm', meaning: 'Minute, no padding', example: '3', group: 'minute' },

  // Second
  { token: 'ss', meaning: 'Two-digit second', example: '20', group: 'second' },
  { token: 's', meaning: 'Second, no padding', example: '0', group: 'second' },

  // Millisecond
  { token: 'SSS', meaning: 'Three-digit millisecond', example: '123', group: 'millisecond' },

  // AM / PM
  { token: 'A', meaning: 'AM / PM', example: 'PM', group: 'meridiem' },
  { token: 'a', meaning: 'am / pm', example: 'pm', group: 'meridiem' },

  // Quarter
  { token: 'Q', meaning: 'Quarter of the year', example: '4', group: 'quarter' },

  // UTC offset
  { token: 'Z', meaning: 'UTC offset, no colon', example: '+0800', group: 'offset' },
  { token: 'ZZ', meaning: 'UTC offset, with colon', example: '+08:00', group: 'offset' },

  // Unix time
  { token: 'X', meaning: 'Unix timestamp (seconds)', example: '1765900000', group: 'unix' },
  {
    token: 'x',
    meaning: 'Unix timestamp (milliseconds)',
    example: '1765900000000',
    group: 'unix',
  },
];

/**
 * 帮助浮窗里列的**速查**记号（最常用的那些）。
 *
 * ⚠️ 完整清单在「View all tokens」页（`tabs/tokens.html`）—— 浮窗只有 340px 宽，
 * 列全 30 条会让人一路滚（用户反馈：「view all tokens 页展示的内容和下拉框的
 * 内容一致」→ 两处 MUST 有分工：浮窗速查、页面全量）。
 */
export const FORMAT_QUICK_TOKEN_IDS: readonly string[] = [
  'YYYY',
  'YY',
  'MM',
  'M',
  'DD',
  'D',
  'HH',
  'H',
  'hh',
  'h',
  'mm',
  'm',
  'ss',
  's',
  'SSS',
  'A',
  'a',
  'Z',
  'ZZ',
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

/**
 * 记号之外的一切（数字、空格、标点）都**原样照抄** —— 说明书的脚注。
 *
 * ⚠️ 早先这里还有两句（12 小时制的说明 + 「星期/季度是由日期推出来的」），
 * 浮窗只有 340px 宽，两句话把脚注撑成了三行、挤走了记号表（用户反馈：
 * 「点击问号弹出的下拉框中的说明要简化，『Use h or hh with A or a for a
 * 12-hour clock. The weekday tokens (d, ddd, dddd) and the quarter (Q) are
 * derived from the date — they show it, they never define it.』这些都要去掉」）。
 *
 * → 脚注只留**一句**；被删掉的信息在**完整参考页**的分组说明里已经写着
 * （「24-hour (HH, H) or 12-hour (hh, h) clock.」/「It is derived from the
 * date, never the other way round.」）→ 不会丢。
 */
export const FORMAT_TOKEN_FOOTNOTE =
  'Everything else is copied as-is, so "-" and "/" stay "-" and "/".';
