/**
 * 时区的**完整格式**渲染 —— 纯逻辑模块，无 DOM 依赖、无 `chrome.*` 调用。
 *
 * 契约：contracts/popup-ui.md 约束 24（完整格式 `UTC 偏移 + IANA 标识`）；
 * 章程附加约束「日期时间格式」要求主页与页面内浮层**使用同一套格式**。
 *
 * 两种形态：
 *
 * - **标准形态**（主页与页面内浮层共用）：`(UTC+08:00) Asia/Shanghai`
 * - **带缩写形态**：`(GMT-05:00) America/New_York (EST)` —— 缩写取不到时回退为纯偏移量。
 */

import { getTimezoneCatalogItem, getUtcOffsetMinutes } from './timezone';

/** UTC 偏移的文本形态：`UTC+08:00` / `UTC-05:00`。 */
export function formatUtcOffsetLabel(epochMs: number, timezoneId: string): string {
  const minutes = getUtcOffsetMinutes(epochMs, timezoneId);
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);
  const hours = String(Math.floor(absolute / 60)).padStart(2, '0');
  const remainder = String(absolute % 60).padStart(2, '0');
  return `UTC${sign}${hours}:${remainder}`;
}

/** GMT 偏移的文本形态：`GMT+08:00` / `GMT-05:00`。 */
export function formatGmtOffsetLabel(epochMs: number, timezoneId: string): string {
  const minutes = getUtcOffsetMinutes(epochMs, timezoneId);
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);
  const hours = String(Math.floor(absolute / 60)).padStart(2, '0');
  const remainder = String(absolute % 60).padStart(2, '0');
  return `GMT${sign}${hours}:${remainder}`;
}

/**
 * 渲染时区的**标准完整格式**（FR-037）。
 *
 * 例：`(UTC+08:00) Asia/Shanghai`
 *
 * ⚠️ MUST NOT 再追加「可读地名」（`- Beijing, Shanghai`）——
 * IANA 标识里**已经带了城市**（`Asia/Shanghai`），再写一遍是重复信息，
 * 还会把一行撑长（用户反馈：「不再显示类似于 - Beijing, Shanghai 这样的城市，有点重复了」）。
 */
export function formatTimezoneLabel(epochMs: number, timezoneId: string): string {
  const offsetLabel = formatUtcOffsetLabel(epochMs, timezoneId);
  return `(${offsetLabel}) ${timezoneId}`;
}

/**
 * 渲染**短**的 UTC 偏移量 —— 形如 `+0` / `+9` / `-8` / `+5:30`。
 *
 * 与 `formatUtcOffsetLabel()`（`UTC+08:00`）、`formatUtcOffset()`（`+0800`）
 * 的区别：这一档**不带 `UTC` 前缀、不补零到两位** —— 卡片上的小标签用。
 *
 * 例：`Asia/Shanghai` → `+8`；`America/Los_Angeles` → `-8`；`UTC` → `+0`。
 */
export function formatShortUtcOffset(epochMs: number, timezoneId: string): string {
  const minutes = getUtcOffsetMinutes(epochMs, timezoneId);
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);
  const hours = Math.floor(absolute / 60);
  const remainder = absolute % 60;

  return remainder === 0
    ? `${sign}${hours}`
    : `${sign}${hours}:${String(remainder).padStart(2, '0')}`;
}

/**
 * 渲染带时区缩写的完整格式。
 *
 * 例：`(GMT-05:00) America/New_York (EST)`；
 * 缩写取不到时**回退为纯偏移量**（即标准形态）。
 */
export function formatTimezoneLabelWithAbbreviation(epochMs: number, timezoneId: string): string {
  const abbreviation = getTimezoneCatalogItem(timezoneId)?.abbreviations[0];
  if (!abbreviation) {
    return formatTimezoneLabel(epochMs, timezoneId);
  }
  return `(${formatGmtOffsetLabel(epochMs, timezoneId)}) ${timezoneId} (${abbreviation})`;
}
