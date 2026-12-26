import type { DateTimeFormatItem } from './types';

/* ------------------------------------------------------------------ *
 * 存储键（chrome.storage.local）
 * ------------------------------------------------------------------ */

/** 用户配置的时区列表。 */
export const STORAGE_KEY_TIMEZONES = 'settings.timezones';
/** 用户自维护的日期时间格式列表（v0.4.0 新增）。 */
export const STORAGE_KEY_DATE_TIME_FORMATS = 'settings.dateTimeFormats';
/** 弹窗自动消失时长（毫秒）。 */
export const STORAGE_KEY_AUTO_DISMISS = 'settings.autoDismissMs';
/** 时区搜索历史。 */
export const STORAGE_KEY_SEARCH_HISTORY = 'settings.searchHistory';
/** 最近添加的时区（v0.4.0 新增）。 */
export const STORAGE_KEY_RECENT_TIMEZONES = 'settings.recentTimezones';
/**
 * 当前选中的日期时间格式 ID（v0.4.3 新增，仅本地）—— **全局一份**。
 *
 * ⚠️ 早先按站点分别记（`settings.siteFormat` = origin → formatId 的映射）；
 * 用户反馈「不管切换到哪个网站，都使用相同的选择，不用为每一个网站记录选择」
 * → 改为**一个** ID，对所有网站生效。
 */
export const STORAGE_KEY_SELECTED_FORMAT = 'settings.selectedFormatId';
/** 输入时区（v0.4.2 新增，仅本地）—— Date & Time 方向的墙上时间属于哪个时区。 */
export const STORAGE_KEY_INPUT_TIMEZONE = 'settings.inputTimezone';
/** 被关闭站点清单的**本地镜像**（v0.4.0 新增，离线兜底）。 */
export const STORAGE_KEY_DISABLED_MIRROR = 'disabledSites.mirror';

/* ------------------------------------------------------------------ *
 * 同步键（chrome.storage.sync）—— 仅「被关闭站点清单」
 * ------------------------------------------------------------------ */

/** 同步键前缀：每站点一个键 `disabledSite:<origin>`（决策 D3）。 */
export const SYNC_KEY_PREFIX = 'disabledSite:';

/* ------------------------------------------------------------------ *
 * 迁移源键（v0.3.0 → v0.4.0）
 * ------------------------------------------------------------------ */

/** v0.3.0 的「日期时间格式预设 ID」键 —— 首次读取时迁移后删除。 */
export const LEGACY_STORAGE_KEY_FORMAT = 'settings.dateTimeFormat';
/** v0.3.0 的「已启用站点（允许清单）」键 —— 语义已反转，**不做值迁移**，直接删除。 */
export const LEGACY_STORAGE_KEY_ENABLED_SITES = 'enabledSites';
/**
 * v0.4.x 的「按站点记住的格式选择」键（origin → formatId 的映射）——
 * v0.4.3 改为**全局一份**后直接删除（**不做值迁移**：那张表没有时间戳，
 * 无法判断「最近用过哪个」，猜测性迁移会让用户看到意料之外的格式）。
 */
export const LEGACY_STORAGE_KEY_SITE_FORMAT = 'settings.siteFormat';

/* ------------------------------------------------------------------ *
 * 限额与默认值
 * ------------------------------------------------------------------ */

/**
 * 时区配置条数上限（FR-004）。
 *
 * v0.4.0 沿用 v0.3.0 的 **3** 条；v0.4.1 放宽到 **5** 条（用户反馈）；
 * v0.4.2 再收紧到 **4** 条（用户反馈：5 行会把弹窗画布撑破，research.md D38 / D39）——
 * 章程「附加约束 · 时区配置」的「最多 3 个」→「5 个」→「**4 个**」。
 */
export const MAX_TIMEZONES = 4;
/** 搜索历史条数上限（FR-006）。 */
export const MAX_SEARCH_HISTORY = 10;
/** Recent 分组的条数上限（FR-042）。 */
export const MAX_RECENT_TIMEZONES = 3;
/** 弹窗自动消失默认时长（毫秒，FR-014）。 */
export const DEFAULT_AUTO_DISMISS_MS = 5000;
/** 弹窗自动消失时长下限（毫秒）。 */
export const MIN_AUTO_DISMISS_MS = 3000;
/** 弹窗自动消失时长上限（毫秒）—— v0.4.1 从 30s 收紧到 **10s**（用户反馈轮）。 */
export const MAX_AUTO_DISMISS_MS = 10000;
/** 弹窗自动消失时长的调整步长（毫秒）—— v0.4.1 从 500ms 改为 **1 秒**。 */
export const AUTO_DISMISS_STEP_MS = 1000;
/** 格式名称的最大长度。 */
export const MAX_FORMAT_NAME_LENGTH = 60;

/** 内置的默认格式项 —— 列表**至少保留 1 条**，首项即默认值（data-model.md §2.2）。 */
export const DEFAULT_DATE_TIME_FORMAT_ITEM: DateTimeFormatItem = {
  id: 'builtin-iso',
  name: 'ISO 8601',
  pattern: 'YYYY-MM-DD HH:mm:ss',
  order: 0,
};

/**
 * v0.3.0 的 4 个固定预设 → v0.4.0 格式列表首项的映射（data-model.md §1.3）。
 *
 * 只迁移**命中**的那一个预设 —— 其余预设用户从未自定义过，丢弃即可。
 */
export const LEGACY_FORMAT_MIGRATION: Readonly<Record<string, { name: string; pattern: string }>> =
  {
    iso: { name: 'ISO 8601', pattern: 'YYYY-MM-DD HH:mm:ss' },
    us: { name: 'US Style', pattern: 'MM/DD/YYYY h:mm A' },
    eu: { name: 'European Style', pattern: 'DD/MM/YYYY HH:mm:ss' },
    long: { name: 'Long Date', pattern: 'YYYY年MM月DD日 HH:mm:ss' },
  };
