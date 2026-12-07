/**
 * 日期时间格式渲染 —— **纯逻辑模块**，无 DOM 依赖、无 `chrome.*` 调用。
 *
 * 契约：contracts/datetime-format.md；决策依据：research.md D4。
 *
 * 三条关键约束：
 *
 * 1. **locale 无关**：底层 `Intl.DateTimeFormat` 固定 `en-US` + `numberingSystem:'latn'`
 *    + `calendar:'gregory'` + `hourCycle:'h23'`；输出由「数值 + 写死的分隔符」拼装，
 *    **不依赖 `Intl` 的 `literal` 片段**。
 * 2. **AM/PM 手算**：MUST NOT 设置 `dayPeriod`（会让 ICU 切到 flexible day period
 *    输出 "in the afternoon"），MUST NOT 使用 `hour12: true`。
 *    手算同时规避了 Chrome（`U+0020`）与 Node/ICU 78（`U+202F`）的 AM/PM 空格差异。
 * 3. **实例缓存**：`Intl.DateTimeFormat` MUST 按 `timezoneId` 缓存
 *    （实测构造 ~48µs/次，热 `formatToParts` ~3.8µs/次）。
 */

import { getUtcOffsetMinutes } from './timezone';
import type { DateTimeFormatId } from '../shared/types';

export { FORMAT_PRESETS, getFormatPreset, isDateTimeFormatId } from './format-catalog';
export type { DateTimeFormatId, DateTimeFormatPreset } from '../shared/types';

/** 取某个时区的「数值 + 原始值」格式化器（按 `timezoneId` 缓存）。 */
const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timezoneId: string): Intl.DateTimeFormat {
  const cached = partsFormatters.get(timezoneId);
  if (cached) {
    return cached;
  }
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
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
    });
  } catch {
    // 非法时区 ID：回退到 UTC，避免调用方因 RangeError 崩溃
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      numberingSystem: 'latn',
      calendar: 'gregory',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
  }
  partsFormatters.set(timezoneId, formatter);
  return formatter;
}

interface DateTimeParts {
  year: string;
  month: string;
  day: string;
  hour: number;
  minute: string;
  second: string;
}

function readParts(epochMs: number, timezoneId: string): DateTimeParts {
  const parts = getPartsFormatter(timezoneId).formatToParts(new Date(epochMs));
  const read = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';

  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: Number(read('hour')),
    minute: read('minute'),
    second: read('second'),
  };
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * 渲染某时区的本地时间文本（不含偏移量与时区 ID）。
 *
 * 输出与用户浏览器的 locale / 时区 / 数字系统完全无关。
 */
export function formatDateTime(
  epochMs: number,
  timezoneId: string,
  formatId: DateTimeFormatId,
): string {
  const { year, month, day, hour, minute, second } = readParts(epochMs, timezoneId);

  switch (formatId) {
    case 'iso':
      return `${year}-${month}-${day} ${pad2(hour)}:${minute}:${second}`;
    case 'us': {
      // 12 小时制手算：午夜与正午都是 12，下午不补零（`h:mm A` 的语义）
      const hour12 = hour % 12 === 0 ? 12 : hour % 12;
      const meridiem = hour < 12 ? 'AM' : 'PM';
      return `${month}/${day}/${year} ${hour12}:${minute} ${meridiem}`;
    }
    case 'eu':
      return `${day}/${month}/${year} ${pad2(hour)}:${minute}:${second}`;
    case 'long':
      return `${year}年${month}月${day}日 ${pad2(hour)}:${minute}:${second}`;
  }
}

/**
 * 渲染该时区的 UTC 偏移量，形如 `+0800` / `-0430` / `+0000`。
 *
 * 小时与分钟均补零到 2 位；零偏移用 `+0000`（不用 `Z`、不用 `-0000`）。
 */
export function formatUtcOffset(epochMs: number, timezoneId: string): string {
  const minutes = getUtcOffsetMinutes(epochMs, timezoneId);
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);
  return `${sign}${pad2(Math.floor(absolute / 60))}${pad2(absolute % 60)}`;
}

/**
 * 组合弹窗一行的完整内容（日期时间 + 偏移量）。
 */
export function formatZoneLine(
  epochMs: number,
  timezoneId: string,
  formatId: DateTimeFormatId,
): { dateTimeText: string; offsetText: string } {
  return {
    dateTimeText: formatDateTime(epochMs, timezoneId, formatId),
    offsetText: formatUtcOffset(epochMs, timezoneId),
  };
}
