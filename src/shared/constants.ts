import type { DateTimeFormatId } from './types';

/* ------------------------------------------------------------------ *
 * 存储键（chrome.storage.local）
 * ------------------------------------------------------------------ */

/** 用户配置的时区列表。 */
export const STORAGE_KEY_TIMEZONES = 'settings.timezones';
/** 用户选中的日期时间格式预设 ID。 */
export const STORAGE_KEY_FORMAT = 'settings.dateTimeFormat';
/** 弹窗自动消失时长（毫秒）。 */
export const STORAGE_KEY_AUTO_DISMISS = 'settings.autoDismissMs';
/** 时区搜索历史。 */
export const STORAGE_KEY_SEARCH_HISTORY = 'settings.searchHistory';
/** 已启用的站点。 */
export const STORAGE_KEY_ENABLED_SITES = 'enabledSites';

/* ------------------------------------------------------------------ *
 * 限额与默认值
 * ------------------------------------------------------------------ */

/** 时区配置条数上限（FR-004）。 */
export const MAX_TIMEZONES = 3;
/** 搜索历史条数上限（FR-006）。 */
export const MAX_SEARCH_HISTORY = 10;
/** 默认的日期时间格式预设（FR-003-3）。 */
export const DEFAULT_DATE_TIME_FORMAT: DateTimeFormatId = 'iso';
/** 弹窗自动消失默认时长（毫秒，FR-014）。 */
export const DEFAULT_AUTO_DISMISS_MS = 5000;
/** 弹窗自动消失时长下限（毫秒）。 */
export const MIN_AUTO_DISMISS_MS = 3000;
/** 弹窗自动消失时长上限（毫秒）。 */
export const MAX_AUTO_DISMISS_MS = 10000;
/** 弹窗自动消失时长的调整步长（毫秒）。 */
export const AUTO_DISMISS_STEP_MS = 500;
