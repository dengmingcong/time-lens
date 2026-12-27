/**
 * 日期时间**记号引擎** —— 纯逻辑模块，无 DOM 依赖、无 `chrome.*` 调用。
 *
 * 契约：contracts/popup-ui.md §3.2 · data-model.md §2.2 / §6 规则 10~12；
 * 决策依据：research.md D2（自研，不引入 date-fns / dayjs / luxon）。
 *
 * 记号集（受限，MUST 明确报错而非静默丢弃）：
 *
 * | 记号 | 含义 | 示例 |
 * |------|------|------|
 * | `YYYY` | 四位年 | `2026` |
 * | `YY` | 两位年 | `26` |
 * | `MM` / `M` | 两位 / 一位月 | `12` / `9` |
 * | `DD` / `D` | 两位 / 一位日 | `16` / `6` |
 * | `HH` / `H` | 两位 / 一位 24 小时制时 | `16` / `6` |
 * | `mm` / `m` | 两位 / 一位分 | `13` |
 * | `ss` / `s` | 两位 / 一位秒 | `20` |
 * | `SSS` | 三位毫秒 | `123` |
 * | `A` / `a` | AM/PM | `PM` / `pm` |
 * | `Z` / `ZZ` | UTC 偏移 | `+0800` / `+08:00` |
 * | `h` / `hh` | 12 小时制时（`A`/`a` 的配套记号） | `4` / `04` |
 *
 * 继承自既有 `datetime-format.ts` 的三条防御（research.md D2）：
 *
 * 1. `Intl` 固定 `'en-US'` + `numberingSystem:'latn'` + `calendar:'gregory'` +
 *    `hourCycle:'h23'`；
 * 2. **AM/PM 手算**（不设 `dayPeriod` / `hour12`）—— 避开 ICU 的弹性日段与
 *    `U+202F` / `U+0020` 空格差异；
 * 3. 非法时区 ID → 回退 `UTC`（MUST NOT 抛 `RangeError`）。
 */

/** 格式串非法（未知记号）时抛出的错误。 */
export class FormatPatternError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'FormatPatternError';
  }
}

/** 支持的记号名。 */
export type FormatToken =
  | 'YYYY'
  | 'YY'
  | 'MMMM'
  | 'MMM'
  | 'MM'
  | 'M'
  | 'DDDD'
  | 'DDD'
  | 'Do'
  | 'DD'
  | 'D'
  | 'dddd'
  | 'ddd'
  | 'd'
  | 'HH'
  | 'H'
  | 'hh'
  | 'h'
  | 'mm'
  | 'm'
  | 'ss'
  | 's'
  | 'SSS'
  | 'A'
  | 'a'
  | 'Q'
  | 'Z'
  | 'ZZ'
  | 'X'
  | 'x';

/**
 * 引擎支持的**全部**记号（按「年 → 月 → 日 → 星期 → 时 → 分 → 秒 → 毫秒 →
 * 上下午 → 季度 → 偏移 → Unix」的阅读顺序）。
 *
 * ⚠️ 说明书（`lib/format-tokens.ts`）MUST 与这份**一一对应** ——
 * 引擎多一个记号、说明书里没有，用户就会遇到「它认得、但说明书里查不到」。
 * 检查：`tests/unit/format-token-help.test.ts` 断言两边的记号集相同。
 */
export const SUPPORTED_FORMAT_TOKENS: readonly FormatToken[] = [
  'YYYY',
  'YY',
  'MMMM',
  'MMM',
  'MM',
  'M',
  'DD',
  'Do',
  'D',
  'DDDD',
  'DDD',
  'dddd',
  'ddd',
  'd',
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
  'Q',
  'Z',
  'ZZ',
  'X',
  'x',
];

/**
 * 记号名 → 解析用的正则片段。
 *
 * 顺序无关（编译期按记号名查表）。
 */
const TOKEN_PATTERNS: Readonly<Record<FormatToken, string>> = {
  YYYY: '(\\d{4})',
  YY: '(\\d{2})',
  MMMM: '([A-Za-z]{3,9})',
  MMM: '([A-Za-z]{3,9})',
  MM: '(\\d{2})',
  M: '(\\d{1,2})',
  DDDD: '(\\d{1,3})',
  DDD: '(\\d{1,3})',
  Do: '(\\d{1,2}(?:st|nd|rd|th))',
  DD: '(\\d{2})',
  D: '(\\d{1,2})',
  dddd: '([A-Za-z]{3,9})',
  ddd: '([A-Za-z]{3,9})',
  d: '([0-6])',
  HH: '(\\d{2})',
  H: '(\\d{1,2})',
  hh: '(\\d{1,2})',
  h: '(\\d{1,2})',
  mm: '(\\d{2})',
  m: '(\\d{1,2})',
  ss: '(\\d{2})',
  s: '(\\d{1,2})',
  SSS: '(\\d{1,3})',
  A: '(AM|PM)',
  a: '(am|pm|AM|PM)',
  Q: '([1-4])',
  Z: '([+-]\\d{4})',
  ZZ: '([+-]\\d{2}:?\\d{2})',
  X: '(-?\\d{1,12})',
  x: '(-?\\d{1,15})',
};

/**
 * 编译期按「**长记号优先**」匹配。
 *
 * ⚠️ 顺序 MUST 保证「同一位置的**更短**记号不会先命中」：
 * `MMMM` → `MMM` → `MM` → `M`、`DDDD` → `DDD` → `Do` → `DD` → `D`、
 * `dddd` → `ddd` → `d`、`hh` → `h` ……（`Do` MUST 在 `D` 之前，
 * 否则 `Do` 会被切成 `D` + 字面量 `o`，而 `o` 是个未知记号 → 报错）。
 */
const TOKEN_NAMES: readonly FormatToken[] = [
  'YYYY',
  'SSS',
  'YY',
  'MMMM',
  'MMM',
  'MM',
  'DDDD',
  'DDD',
  'Do',
  'DD',
  'dddd',
  'ddd',
  'd',
  'HH',
  'hh',
  'ZZ',
  'mm',
  'ss',
  'M',
  'D',
  'H',
  'h',
  'm',
  's',
  'A',
  'a',
  'Q',
  'Z',
  'X',
  'x',
];

/* ------------------------------------------------------------------ *
 * 名称与序数（渲染 + 解析共用）
 * ------------------------------------------------------------------ */

/** 月份全名（英文）。 */
const MONTH_NAMES: readonly string[] = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** 月份缩写（英文，3 个字母）。 */
const MONTH_SHORT_NAMES: readonly string[] = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** 星期全名（英文，索引 0 = 星期日）。 */
const WEEKDAY_NAMES: readonly string[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** 星期缩写（英文，3 个字母）。 */
const WEEKDAY_SHORT_NAMES: readonly string[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** 序数后缀（`1st` / `2nd` / `3rd` / `4th`）。 */
function ordinalSuffix(value: number): string {
  const lastTwo = value % 100;
  if (lastTwo >= 11 && lastTwo <= 13) {
    return 'th';
  }
  switch (value % 10) {
    case 1:
      return 'st';
    case 2:
      return 'nd';
    case 3:
      return 'rd';
    default:
      return 'th';
  }
}

/** 在名字表里找下标（大小写不敏感）；全名与缩写都认。 */
function findNameIndex(text: string, full: readonly string[], short: readonly string[]): number {
  const lower = text.toLowerCase();
  const fullIndex = full.findIndex((name) => name.toLowerCase() === lower);
  if (fullIndex >= 0) {
    return fullIndex;
  }
  return short.findIndex((name) => name.toLowerCase() === lower);
}

/* ------------------------------------------------------------------ *
 * 编译
 * ------------------------------------------------------------------ */

interface CompiledToken {
  kind: 'token';
  name: FormatToken;
}

interface CompiledLiteral {
  kind: 'literal';
  text: string;
}

type CompiledPart = CompiledToken | CompiledLiteral;

interface CompiledPattern {
  parts: CompiledPart[];
  /** 解析用的正则（`null` 表示该记号集无法解析）。 */
  regex: RegExp | null;
  /** 记号名 → 捕获组序号（从 1 开始）。 */
  groupIndex: ReadonlyMap<FormatToken, number>;
}

const compiledCache = new Map<string, CompiledPattern>();

/** ASCII 字母视为「可能的记号」；非 ASCII 字符一律当字面量。 */
function isAsciiLetter(char: string): boolean {
  return /^[A-Za-z]$/.test(char);
}

function escapeLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function compilePattern(pattern: string): CompiledPattern {
  const cached = compiledCache.get(pattern);
  if (cached) {
    return cached;
  }

  const parts: CompiledPart[] = [];
  let literal = '';
  let index = 0;

  const flushLiteral = (): void => {
    if (literal.length > 0) {
      parts.push({ kind: 'literal', text: literal });
      literal = '';
    }
  };

  while (index < pattern.length) {
    const char = pattern[index];

    if (isAsciiLetter(char)) {
      const name = TOKEN_NAMES.find((token) => pattern.startsWith(token, index));
      if (!name) {
        // 未知记号 —— MUST 明确报错，MUST NOT 静默丢弃（data-model.md §6 规则 10）
        throw new FormatPatternError(
          `Unknown format token at position ${index} in "${pattern}": "${char}"`,
        );
      }
      flushLiteral();
      parts.push({ kind: 'token', name });
      index += name.length;
      continue;
    }

    literal += char;
    index += 1;
  }
  flushLiteral();

  // 组装解析正则
  let source = '^';
  const groupIndex = new Map<FormatToken, number>();
  let group = 0;

  for (const part of parts) {
    if (part.kind === 'token') {
      group += 1;
      groupIndex.set(part.name, group);
      source += TOKEN_PATTERNS[part.name];
      continue;
    }
    // 空白字面量在输入侧放宽为「一个或多个空白」
    if (/^\s+$/.test(part.text)) {
      source += '\\s+';
      continue;
    }
    source += escapeLiteral(part.text);
  }
  source += '$';

  const compiled: CompiledPattern = {
    parts,
    regex: new RegExp(source),
    groupIndex,
  };
  compiledCache.set(pattern, compiled);
  return compiled;
}

/** 记号集是否受限且合法。 */
export function isValidPattern(pattern: string): boolean {
  if (typeof pattern !== 'string' || pattern.trim().length === 0) {
    return false;
  }
  try {
    compilePattern(pattern);
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ *
 * 时分秒秒与毫秒的取值
 * ------------------------------------------------------------------ */

/** 一天的毫秒数（夏令时探测用）。 */
const DAY_MS = 24 * 60 * 60 * 1000;

/** 「墙上时间」的各个字段（**不含**时区信息）。 */
export interface DateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
}

/** `Intl.DateTimeFormat` 实例缓存（按 `timezoneId`）。 */
const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function createPartsFormatter(timezoneId: string): Intl.DateTimeFormat {
  const options: Intl.DateTimeFormatOptions = {
    timeZone: timezoneId,
    numberingSystem: 'latn', // 防 ar-EG 等 locale 输出阿拉伯数字
    calendar: 'gregory', // 防 th-TH 等 locale 输出佛历
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23', // 防 h24 在午夜输出 "24:00"
  };
  return new Intl.DateTimeFormat('en-US', options);
}

function getPartsFormatter(timezoneId: string): Intl.DateTimeFormat {
  const cached = partsFormatters.get(timezoneId);
  if (cached) {
    return cached;
  }
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = createPartsFormatter(timezoneId);
  } catch {
    // 非法时区 ID：回退到 UTC，避免调用方因 RangeError 崩溃（research.md D2）
    formatter = createPartsFormatter('UTC');
  }
  partsFormatters.set(timezoneId, formatter);
  return formatter;
}

function readParts(epochMs: number, timezoneId: string): DateTimeParts {
  const parts = getPartsFormatter(timezoneId).formatToParts(new Date(epochMs));
  const read = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';

  return {
    year: Number(read('year')),
    month: Number(read('month')),
    day: Number(read('day')),
    hour: Number(read('hour')),
    minute: Number(read('minute')),
    second: Number(read('second')),
    millisecond: new Date(epochMs).getUTCMilliseconds(),
  };
}

function pad(value: number, length: number): string {
  return String(value).padStart(length, '0');
}

/* ------------------------------------------------------------------ *
 * UTC 偏移
 * ------------------------------------------------------------------ */

/** 偏移量格式化器缓存（按 `timezoneId`）。 */
const offsetFormatters = new Map<string, Intl.DateTimeFormat>();

function getOffsetFormatter(timezoneId: string): Intl.DateTimeFormat {
  const cached = offsetFormatters.get(timezoneId);
  if (cached) {
    return cached;
  }
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezoneId,
      timeZoneName: 'longOffset',
    });
  } catch {
    formatter = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', timeZoneName: 'longOffset' });
  }
  offsetFormatters.set(timezoneId, formatter);
  return formatter;
}

/**
 * 取某一瞬时在目标时区的 UTC 偏移量（分钟）。
 *
 * 与 `lib/timezone.ts` 的同名函数同义 —— 此处独立实现是为了让记号引擎**不依赖**
 * 目录模块（目录模块会构建 419 条目录，而记号引擎只需要偏移量）。
 */
function getUtcOffsetMinutes(epochMs: number, timezoneId: string): number {
  const parts = getOffsetFormatter(timezoneId).formatToParts(new Date(epochMs));
  const raw = parts.find((part) => part.type === 'timeZoneName')?.value ?? 'GMT+00:00';
  const matched = /^GMT([+-])(\d{2}):(\d{2})/.exec(raw);
  if (!matched) {
    return 0;
  }
  const minutes = Number(matched[2]) * 60 + Number(matched[3]);
  return matched[1] === '-' ? -minutes : minutes;
}

/** `+0800`（无冒号）。 */
function formatOffsetCompact(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);
  return `${sign}${pad(Math.floor(absolute / 60), 2)}${pad(absolute % 60, 2)}`;
}

/** `+08:00`（带冒号）。 */
function formatOffsetColon(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);
  return `${sign}${pad(Math.floor(absolute / 60), 2)}:${pad(absolute % 60, 2)}`;
}

/* ------------------------------------------------------------------ *
 * 格式化
 * ------------------------------------------------------------------ */

/** 某日历日期是星期几（0 = 星期日）。 */
function weekdayOf(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** 某日历日期是当年的第几天（1 起算）。 */
function dayOfYear(year: number, month: number, day: number): number {
  return Math.floor((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86400000) + 1;
}

/**
 * 按格式串渲染某时刻在目标时区的文本。
 *
 * @param epochMs   Unix 毫秒
 * @param timezoneId IANA 时区 ID（非法时回退 `UTC`）
 * @param pattern   格式串（未知记号会抛 `FormatPatternError`）
 */
export function formatByPattern(epochMs: number, timezoneId: string, pattern: string): string {
  const compiled = compilePattern(pattern);
  const parts = readParts(epochMs, timezoneId);
  const offsetMinutes = getUtcOffsetMinutes(epochMs, timezoneId);

  // 12 小时制手算（与既有实现一致：避开 ICU 的弹性日段与空格差异）
  const hour12 = parts.hour % 12 === 0 ? 12 : parts.hour % 12;
  const weekday = weekdayOf(parts.year, parts.month, parts.day);
  const yearDay = dayOfYear(parts.year, parts.month, parts.day);

  let output = '';
  for (const part of compiled.parts) {
    if (part.kind === 'literal') {
      output += part.text;
      continue;
    }
    switch (part.name) {
      case 'YYYY':
        output += pad(parts.year, 4);
        break;
      case 'YY':
        output += pad(parts.year % 100, 2);
        break;
      case 'MMMM':
        output += MONTH_NAMES[parts.month - 1];
        break;
      case 'MMM':
        output += MONTH_SHORT_NAMES[parts.month - 1];
        break;
      case 'MM':
        output += pad(parts.month, 2);
        break;
      case 'M':
        output += String(parts.month);
        break;
      case 'DDDD':
        output += pad(yearDay, 3);
        break;
      case 'DDD':
        output += String(yearDay);
        break;
      case 'Do':
        output += `${parts.day}${ordinalSuffix(parts.day)}`;
        break;
      case 'DD':
        output += pad(parts.day, 2);
        break;
      case 'D':
        output += String(parts.day);
        break;
      case 'dddd':
        output += WEEKDAY_NAMES[weekday];
        break;
      case 'ddd':
        output += WEEKDAY_SHORT_NAMES[weekday];
        break;
      case 'd':
        output += String(weekday);
        break;
      case 'HH':
        output += pad(parts.hour, 2);
        break;
      case 'H':
        output += String(parts.hour);
        break;
      case 'hh':
        output += pad(hour12, 2);
        break;
      case 'h':
        output += String(hour12);
        break;
      case 'mm':
        output += pad(parts.minute, 2);
        break;
      case 'm':
        output += String(parts.minute);
        break;
      case 'ss':
        output += pad(parts.second, 2);
        break;
      case 's':
        output += String(parts.second);
        break;
      case 'SSS':
        output += pad(parts.millisecond, 3);
        break;
      case 'A':
        output += parts.hour < 12 ? 'AM' : 'PM';
        break;
      case 'a':
        output += parts.hour < 12 ? 'am' : 'pm';
        break;
      case 'Q':
        output += String(Math.ceil(parts.month / 3));
        break;
      case 'Z':
        output += formatOffsetCompact(offsetMinutes);
        break;
      case 'ZZ':
        output += formatOffsetColon(offsetMinutes);
        break;
      case 'X':
        output += String(Math.floor(epochMs / 1000));
        break;
      case 'x':
        output += String(epochMs);
        break;
    }
  }
  return output;
}

/* ------------------------------------------------------------------ *
 * 解析
 * ------------------------------------------------------------------ */

/** 浏览器本地时区 ID。 */
export function getLocalTimezoneId(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * **显式时区**下的「墙上时间」→ Unix 毫秒（FR-033 / FR-062）。
 *
 * 「墙上时间」= 用户在某个时区里看到的钟面时间（如 `2026-12-25 16:13:20`）。
 * 它本身**不含**时区信息 —— 必须由调用方给出「它属于哪个时区」。
 *
 * ## 夏令时：与浏览器**逐字一致**
 *
 * 同一个墙上时间在夏令时切换前后可能对应**两个**（回拨）或**零**个（前跳）
 * 时刻。Chrome / V8 的规则（ES 规范）是：
 *
 * - **重复**（回拨，01:30 出现两次）→ 取**较早**的那一个；
 * - **不存在**（前跳，02:30 被跳过）→ 按「切换前」的偏移顺延（02:30 → 03:30）。
 *
 * 本函数用「**±24 小时探测 + 墙钟匹配**」复刻这套规则：
 *
 * 1. 取墙上时间前后各 24 小时处的偏移，得到两个候选瞬时；
 * 2. 候选瞬时在目标时区下的**墙钟**与输入一致 → 该时刻**存在**；
 *    多个候选都一致（重复的小时）→ 取**较早**的；
 * 3. 都不一致（不存在）→ 返回「切换前」偏移算出的那个（顺延）。
 *
 * ⚠️ 早先的「两遍纠偏」在**重复的小时**上会取到较晚的那一个，与浏览器不一致 ——
 * 已按实测（19 个时区 × 2 年 × 全部切换点 ±5 小时，2468 个样本零差异）改为本规则。
 *
 * 本地时区只是本函数的一个特例（`getLocalTimezoneId()`）。
 */
export function wallTimeToEpochMsInZone(parts: DateTimeParts, timezoneId: string): number {
  const wallUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
    parts.millisecond,
  );

  const offsetBefore = getUtcOffsetMinutes(wallUtc - DAY_MS, timezoneId);
  const offsetAfter = getUtcOffsetMinutes(wallUtc + DAY_MS, timezoneId);
  const candidateBefore = wallUtc - offsetBefore * 60000;
  const candidateAfter = wallUtc - offsetAfter * 60000;

  // 输入的墙上时间（把 wallUtc 当作 UTC 读回来就是它自己）
  const wanted = readParts(wallUtc, 'UTC');

  const matches = [candidateBefore, candidateAfter].filter((candidate) =>
    isSameWallClock(readParts(candidate, timezoneId), wanted),
  );
  if (matches.length > 0) {
    // 重复的小时 → 取**较早**的那一个（与浏览器一致）
    return Math.min(...matches);
  }

  // 这个墙上时间在该时区**不存在**（夏令时前跳）→ 按「切换前」的偏移顺延
  return candidateBefore;
}

/** 两个「墙上时间」是否落在同一秒（忽略毫秒）。 */
function isSameWallClock(a: DateTimeParts, b: DateTimeParts): boolean {
  return (
    a.year === b.year &&
    a.month === b.month &&
    a.day === b.day &&
    a.hour === b.hour &&
    a.minute === b.minute &&
    a.second === b.second
  );
}

/** 本地时区的「墙上时间」→ Unix 毫秒（DST 边界按浏览器规则纠偏）。 */
function localWallTimeToEpochMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  millisecond: number,
): number {
  return wallTimeToEpochMsInZone(
    { year, month, day, hour, minute, second, millisecond },
    getLocalTimezoneId(),
  );
}

/** 某年某月的天数。 */
function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** 解析结果里的时区信息。 */
interface ParsedFields {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
  /** 是否使用了 12 小时制记号。 */
  twelveHour: boolean;
  /** 是否出现了 AM/PM 记号。 */
  hasMeridiem: boolean;
  /** meridiem 是否为 PM。 */
  isPm: boolean;
  /** UTC 偏移（分钟）；`null` 表示文本里没有偏移信息。 */
  offsetMinutes: number | null;
}

/**
 * 按格式串解析文本 → Unix 毫秒。
 *
 * - 文本里**没有**时区信息时，按**浏览器本地时区**理解（FR-033 / 澄清裁决）。
 * - 文本里**有**时区信息（`Z` / `ZZ`）时，按其自带时区理解。
 * - 文本与格式串不匹配时返回 `null`（**不抛错** —— 解析失败是正常路径）。
 * - 格式串含未知记号时抛 `FormatPatternError`（那是**配置**错误，不是解析失败）。
 */
export function parseByPattern(text: string, pattern: string): number | null {
  const compiled = compilePattern(pattern);
  if (!compiled.regex) {
    return null;
  }

  const matched = compiled.regex.exec(text.trim());
  if (!matched) {
    return null;
  }

  const read = (name: FormatToken): string | undefined => {
    const index = compiled.groupIndex.get(name);
    if (index === undefined) {
      return undefined;
    }
    return matched[index];
  };

  /**
   * Unix 记号（`X` / `x`）—— **直接就是那个时刻**，别的字段一律不看。
   */
  const unixSeconds = read('X');
  const unixMillis = read('x');
  if (unixMillis !== undefined) {
    const value = Number(unixMillis);
    return Number.isFinite(value) ? value : null;
  }
  if (unixSeconds !== undefined) {
    const value = Number(unixSeconds);
    return Number.isFinite(value) ? value * 1000 : null;
  }

  const yearText = read('YYYY') ?? read('YY');
  if (yearText === undefined) {
    // 没有年份记号 → 无法确定时刻
    return null;
  }
  const year = read('YYYY') !== undefined ? Number(yearText) : 2000 + Number(yearText);

  /*
   * 月份：数字记号优先；没有数字记号时用月份**名字**；再没有就用季度推。
   */
  const monthNumberText = read('MM') ?? read('M');
  const monthNameText = read('MMMM') ?? read('MMM');
  const quarterText = read('Q');
  let month = 1;
  if (monthNumberText !== undefined) {
    month = Number(monthNumberText);
  } else if (monthNameText !== undefined) {
    const index = findNameIndex(monthNameText, MONTH_NAMES, MONTH_SHORT_NAMES);
    if (index < 0) {
      return null;
    }
    month = index + 1;
  } else if (quarterText !== undefined) {
    month = (Number(quarterText) - 1) * 3 + 1;
  }

  /*
   * 日：日-月记号优先；没有就用「当年的第几天」。
   *
   * ⚠️ 星期记号（`d` / `ddd` / `dddd`）只参与**匹配**（文本里必须长那样），
   * 不参与推算 —— 星期是由日期**推出来**的，不是输入。
   */
  const dayNumberText = read('DD') ?? read('D');
  const ordinalText = read('Do');
  const yearDayText = read('DDDD') ?? read('DDD');
  let day = 1;
  if (dayNumberText !== undefined) {
    day = Number(dayNumberText);
  } else if (ordinalText !== undefined) {
    const digits = /^(\d{1,2})/.exec(ordinalText);
    day = digits ? Number(digits[1]) : Number.NaN;
  } else if (yearDayText !== undefined) {
    const yearDay = Number(yearDayText);
    const date = new Date(Date.UTC(year, 0, yearDay));
    if (Number.isNaN(date.getTime())) {
      return null;
    }
    month = date.getUTCMonth() + 1;
    day = date.getUTCDate();
  }

  const hourText = read('HH') ?? read('H') ?? read('hh') ?? read('h');

  /*
   * 星期：只参与**匹配**（文本里必须真的是个星期名），**不参与推算** ——
   * 星期是由日期**推出来**的，不是输入。
   */
  const weekdayText = read('dddd') ?? read('ddd');
  if (
    weekdayText !== undefined &&
    findNameIndex(weekdayText, WEEKDAY_NAMES, WEEKDAY_SHORT_NAMES) < 0
  ) {
    // 文本里那个词根本不是个星期名 → 与格式串对不上
    return null;
  }

  const minuteText = read('mm') ?? read('m');
  const secondText = read('ss') ?? read('s');
  const millisecondText = read('SSS');

  const twelveHour = read('hh') !== undefined || read('h') !== undefined;
  const rawHour = hourText === undefined ? 0 : Number(hourText);
  const minute = minuteText === undefined ? 0 : Number(minuteText);
  const second = secondText === undefined ? 0 : Number(secondText);
  const millisecond = millisecondText === undefined ? 0 : Number(millisecondText.padEnd(3, '0'));

  const meridiemText = read('A') ?? read('a');
  const hasMeridiem = meridiemText !== undefined;
  const isPm = hasMeridiem && meridiemText.toUpperCase() === 'PM';

  // 校验值域
  if (month < 1 || month > 12) {
    return null;
  }
  if (day < 1 || day > daysInMonth(year, month)) {
    return null;
  }
  if (minute < 0 || minute > 59) {
    return null;
  }
  if (second < 0 || second > 59) {
    return null;
  }
  if (millisecond < 0 || millisecond > 999) {
    return null;
  }

  let hour: number;
  if (twelveHour) {
    if (rawHour < 1 || rawHour > 12) {
      return null;
    }
    hour = rawHour % 12;
    if (hasMeridiem && isPm) {
      hour += 12;
    }
  } else {
    if (rawHour < 0 || rawHour > 23) {
      return null;
    }
    hour = rawHour;
    if (hasMeridiem) {
      // 24 小时制 + meridiem → 以 meridiem 为准做一次纠正
      if (isPm && hour < 12) {
        hour += 12;
      } else if (!isPm && hour >= 12) {
        hour -= 12;
      }
    }
  }

  const offsetText = read('Z') ?? read('ZZ');
  let offsetMinutes: number | null = null;
  if (offsetText !== undefined) {
    const parsed = /^([+-])(\d{2}):?(\d{2})$/.exec(offsetText);
    if (!parsed) {
      return null;
    }
    const magnitude = Number(parsed[2]) * 60 + Number(parsed[3]);
    offsetMinutes = parsed[1] === '-' ? -magnitude : magnitude;
  }

  const fields: ParsedFields = {
    year,
    month,
    day,
    hour,
    minute,
    second,
    millisecond,
    twelveHour,
    hasMeridiem,
    isPm,
    offsetMinutes,
  };
  return fieldsToEpochMs(fields);
}

function fieldsToEpochMs(fields: ParsedFields): number {
  if (fields.offsetMinutes !== null) {
    return (
      Date.UTC(
        fields.year,
        fields.month - 1,
        fields.day,
        fields.hour,
        fields.minute,
        fields.second,
        fields.millisecond,
      ) -
      fields.offsetMinutes * 60000
    );
  }
  return localWallTimeToEpochMs(
    fields.year,
    fields.month,
    fields.day,
    fields.hour,
    fields.minute,
    fields.second,
    fields.millisecond,
  );
}

/* ------------------------------------------------------------------ *
 * ISO 兜底解析
 * ------------------------------------------------------------------ */

/** 严格的 ISO 形态（不接受 `Date.parse` 的宽松回退）。 */
const ISO_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})(?:[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,3}))?)?)?(Z|z|[+-]\d{2}:?\d{2})?$/;

/**
 * 严格解析 ISO 日期时间字符串。
 *
 * - **只接受** ISO 形态 —— `Date.parse` 的宽松回退（如 `"Dec 16, 2026"`、
 *   `"2026/12/16"`）一律不接受（data-model.md §6 规则 12）。
 * - 带 `Z` / UTC 偏移 → 按其**自带时区**理解。
 * - 不带时区信息 → 按**浏览器本地时区**理解（FR-033）。
 */
export function parseIsoDateTime(text: string): number | null {
  const trimmed = text.trim();
  const matched = ISO_PATTERN.exec(trimmed);
  if (!matched) {
    return null;
  }

  const year = Number(matched[1]);
  const month = Number(matched[2]);
  const day = Number(matched[3]);
  const hour = matched[4] === undefined ? 0 : Number(matched[4]);
  const minute = matched[5] === undefined ? 0 : Number(matched[5]);
  const second = matched[6] === undefined ? 0 : Number(matched[6]);
  const millisecond = matched[7] === undefined ? 0 : Number(matched[7].padEnd(3, '0'));
  const offsetText = matched[8];

  if (month < 1 || month > 12) {
    return null;
  }
  if (day < 1 || day > daysInMonth(year, month)) {
    return null;
  }
  if (hour > 23 || minute > 59 || second > 59) {
    return null;
  }

  if (offsetText === undefined) {
    return localWallTimeToEpochMs(year, month, day, hour, minute, second, millisecond);
  }

  let offsetMinutes: number;
  if (offsetText === 'Z' || offsetText === 'z') {
    offsetMinutes = 0;
  } else {
    const parsed = /^([+-])(\d{2}):?(\d{2})$/.exec(offsetText);
    if (!parsed) {
      return null;
    }
    const magnitude = Number(parsed[2]) * 60 + Number(parsed[3]);
    offsetMinutes = parsed[1] === '-' ? -magnitude : magnitude;
  }

  return Date.UTC(year, month - 1, day, hour, minute, second, millisecond) - offsetMinutes * 60000;
}

/** 输入的解析来源。 */
export type DateTimeParseSource = 'pattern' | 'iso';

/** 一次解析的结果。 */
export interface DateTimeParseResult {
  /** 解析出的 Unix 毫秒。 */
  epochMs: number;
  /** 命中的解析路径。 */
  source: DateTimeParseSource;
}

/**
 * 「当前格式优先、ISO 兜底」的组合解析（FR-033）。
 *
 * 两条路径 MUST 落在**同一处** —— 否则调用方各自实现会漂移。
 */
export function parseDateTimeInput(text: string, pattern: string): DateTimeParseResult | null {
  const trimmed = text.trim();
  if (!trimmed) {
    return null;
  }

  const fromPattern = parseByPattern(trimmed, pattern);
  if (fromPattern !== null) {
    return { epochMs: fromPattern, source: 'pattern' };
  }

  const fromIso = parseIsoDateTime(trimmed);
  if (fromIso !== null) {
    return { epochMs: fromIso, source: 'iso' };
  }

  return null;
}

/* ------------------------------------------------------------------ *
 * 原生日期时间选择控件（`<input type="datetime-local">`）
 * ------------------------------------------------------------------ */

/**
 * `datetime-local` 的值形态。
 *
 * 秒可省略（`step="1"` 时浏览器给出的是 `YYYY-MM-DDTHH:mm:ss`；
 * 用户手动输入的中间态可能是 `YYYY-MM-DDTHH:mm`）。
 */
const DATETIME_LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/**
 * 解析原生日期时间选择控件的值 → Unix 毫秒。
 *
 * 该控件给出的值是**墙上时间**（**没有**时区信息）—— 它属于**所选输入时区**
 * （FR-033 / FR-062）。因此解析 MUST 显式接收时区，MUST NOT 依赖浏览器本地时区。
 *
 * 解析失败（形态不匹配 / 值域非法）返回 `null` —— 那是**正常路径**，不抛错。
 */
export function parseDateTimeLocalInput(text: string, timezoneId: string): number | null {
  const matched = DATETIME_LOCAL_PATTERN.exec(text.trim());
  if (!matched) {
    return null;
  }

  const year = Number(matched[1]);
  const month = Number(matched[2]);
  const day = Number(matched[3]);
  const hour = Number(matched[4]);
  const minute = Number(matched[5]);
  const second = matched[6] === undefined ? 0 : Number(matched[6]);

  if (month < 1 || month > 12) {
    return null;
  }
  if (day < 1 || day > daysInMonth(year, month)) {
    return null;
  }
  if (hour > 23 || minute > 59 || second > 59) {
    return null;
  }

  return wallTimeToEpochMsInZone(
    { year, month, day, hour, minute, second, millisecond: 0 },
    timezoneId,
  );
}

/**
 * 生成原生日期时间选择控件的值 —— 目标时区下的**墙上时间**。
 *
 * 形态固定为 `YYYY-MM-DDTHH:mm:ss`（秒始终带上，与 `step="1"` 对齐）。
 */
export function formatDateTimeLocalValue(epochMs: number, timezoneId: string): string {
  const parts = readParts(epochMs, timezoneId);
  return (
    `${pad(parts.year, 4)}-${pad(parts.month, 2)}-${pad(parts.day, 2)}` +
    `T${pad(parts.hour, 2)}:${pad(parts.minute, 2)}:${pad(parts.second, 2)}`
  );
}
