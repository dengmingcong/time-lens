/**
 * 日期时间格式渲染 —— **纯逻辑模块**，无 DOM 依赖、无 `chrome.*` 调用。
 *
 * 契约：contracts/popup-ui.md §3.2；决策依据：research.md D2 / D4。
 *
 * v0.4.0 的变化：`formatDateTime` / `formatZoneLine` 改为**委托给记号引擎**
 * （`src/lib/format-parser.ts`），输入从「固定预设 ID」变为「用户自维护的格式串」。
 *
 * 保留下来的三条既有约束：
 *
 * 1. **locale 无关**：底层 `Intl.DateTimeFormat` 固定 `en-US` + `numberingSystem:'latn'`
 *    + `calendar:'gregory'` + `hourCycle:'h23'`。
 * 2. **AM/PM 手算**：MUST NOT 设置 `dayPeriod`，MUST NOT 使用 `hour12: true`。
 * 3. **实例缓存**：`Intl.DateTimeFormat` MUST 按 `timezoneId` 缓存
 *    （实测构造 ~48µs/次，热 `formatToParts` ~3.8µs/次）—— 缓存实现位于记号引擎内。
 */

import { formatByPattern } from './format-parser';
import { getUtcOffsetMinutes } from './timezone';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * 渲染某时区的本地时间文本（不含偏移量与时区 ID）。
 *
 * @param epochMs   Unix 毫秒
 * @param timezoneId IANA 时区 ID（非法时回退 `UTC`）
 * @param pattern   格式串（未知记号会抛 `FormatPatternError`）
 */
export function formatDateTime(epochMs: number, timezoneId: string, pattern: string): string {
  return formatByPattern(epochMs, timezoneId, pattern);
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
 *
 * 复制文本的构成**不变**：`dateTimeText + ' ' + offsetText`（FR-038）——
 * 只是 `dateTimeText` 现在由用户的格式串渲染。
 */
export function formatZoneLine(
  epochMs: number,
  timezoneId: string,
  pattern: string,
): { dateTimeText: string; offsetText: string } {
  return {
    dateTimeText: formatDateTime(epochMs, timezoneId, pattern),
    offsetText: formatUtcOffset(epochMs, timezoneId),
  };
}
