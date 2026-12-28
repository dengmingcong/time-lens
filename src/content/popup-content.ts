/**
 * 浮层显示内容的纯逻辑 —— **行生成**与**刷新条件**。
 *
 * 契约：contracts/popup-ui.md §3.2；data-model.md §2.1。
 *
 * ⚠️ **调用方已变**（005 US3）：行**怎么画**已交给 React（`OverlayRow`），
 *   本模块仍然只负责「**有哪些行**」与「**什么时候要重算**」—— 逻辑零改动。
 *
 * 三条规则：
 *
 * 1. **空时区列表回退**到浏览器本地时区一行（data-model.md §2.1「空列表回退规则」）。
 * 2. **显示格式由调用方传入** —— 弹窗创建时定格（spec.md US5 场景 4：
 *    已有弹窗不受格式变更影响）；本模块 MUST NOT 去读「当前配置」。
 * 3. **仅时区列表变化**才刷新已打开的弹窗 —— 格式与自动消失时长在弹窗创建时
 *    已定格，其变更不影响已打开的弹窗。
 */

import { formatZoneLine } from '../lib/datetime-format';
import { formatUtcOffsetLabel } from '../lib/timezone-format';
import { STORAGE_KEY_TIMEZONES } from '../shared/constants';
import type { ZoneRow } from './popup-render';

/**
 * 生成弹窗的各行。
 *
 * @param timezones 已配置的时区（可为空 → 回退到浏览器本地时区一行）
 * @param pattern   显示格式串 —— **由调用方在弹窗创建时定格传入**
 * @param epochMs   被识别出的时间戳时刻（Unix 毫秒）—— 弹窗显示的是**它**的
 *                  本地时间，MUST NOT 用 `Date.now()` 代替
 */
export function buildZoneRows(
  timezones: readonly { id: string }[],
  pattern: string,
  epochMs: number,
): ZoneRow[] {
  // 回退只发生在渲染层，MUST NOT 写入存储
  const ids =
    timezones.length > 0
      ? timezones.map((timezone) => timezone.id)
      : [Intl.DateTimeFormat().resolvedOptions().timeZone];

  return ids.map((timezoneId, index) => ({
    timezoneId,
    ...formatZoneLine(epochMs, timezoneId, pattern),
    utcOffsetLabel: formatUtcOffsetLabel(epochMs, timezoneId),
    isPrimary: index === 0,
  }));
}

/**
 * 判断存储变化是否需要刷新**已打开**的弹窗。
 *
 * 只有时区列表变化才刷新：增删时区应即时反映到已打开的弹窗上（US2）；
 * 显示格式与自动消失时长在弹窗创建时定格，其变更不影响已打开的弹窗
 * （spec.md US5 场景 4）。新弹窗一律读取最新值，无需本判断。
 */
export function shouldRefreshOnChange(
  changes: Record<string, chrome.storage.StorageChange>,
): boolean {
  return STORAGE_KEY_TIMEZONES in changes;
}
