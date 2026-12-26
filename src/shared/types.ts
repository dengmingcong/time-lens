/**
 * 跨上下文共享的类型定义。
 *
 * 本文件 MUST NOT 引入任何运行时依赖、`chrome.*` 调用或 DOM 引用——
 * 它会被 content script / popup / service worker 三个上下文同时打包。
 */

/** 用户配置的时区（最多 3 个，有序）。 */
export interface TimezoneConfig {
  /** IANA 时区 ID，如 `Asia/Shanghai`。 */
  id: string;
  /** 展示用名称（CLDR 英文长名，取不到时回退到城市短名）。 */
  displayName: string;
  /** 展示顺序，与数组下标一致，恒为 `0..n-1`。 */
  order: number;
}

/**
 * 用户自维护的日期时间格式项（v0.4.0 新增）。
 *
 * 取代 v0.3.0 的「4 个固定预设」——固定预设被用户可增删改的列表取代
 * （FR-018~FR-026）。
 */
export interface DateTimeFormatItem {
  /** 内部唯一标识（生成，非用户可见）。 */
  id: string;
  /** 用户可见名称，**非空**，≤ 60 字符。 */
  name: string;
  /** 格式化字符串，**非空**，MUST 可被记号引擎解析。 */
  pattern: string;
  /** 展示顺序，与数组下标一致，恒为 `0..n-1`。 */
  order: number;
}

/** 最近添加的时区（v0.4.0 新增，用于组合框的 `Recent` 分组）。 */
export interface RecentTimezoneEntry {
  /** canonical IANA ID。 */
  timezoneId: string;
  /** 添加时间（`Date.now()` 毫秒时间戳），用于倒序与去重。 */
  addedAt: number;
}

/** 被关闭的站点（v0.4.0 新增，存放在 `chrome.storage.sync`）。 */
export interface DisabledSite {
  /** `scheme://host[:port]`，不含路径与查询串。 */
  origin: string;
  /** 关闭时间（`Date.now()`），供将来可能的展示。 */
  disabledAt: number;
}

/** 弹窗配置。 */
export interface PopupConfig {
  /** 自动消失时长（毫秒）：`3000 ≤ autoDismissMs ≤ 10000`，且为 1000 的整数倍。 */
  autoDismissMs: number;
}

/** 搜索历史条目。 */
export interface SearchHistoryEntry {
  /** 被搜索命中的时区 ID。 */
  timezoneId: string;
  /** 搜索时间（`Date.now()` 毫秒时间戳），用于倒序与去重。 */
  searchedAt: number;
  /**
   * 累计使用次数（v0.2.0 新增）—— 排序的第一依据（FR-025）。
   *
   * 向后兼容：v0.1.0 写入的条目**没有**该字段，读取时 MUST 视为 `1`
   * （MUST NOT 丢弃条目，否则升级后用户的历史会被清空）。
   */
  useCount: number;
}

/** 时间戳单位。 */
export type TimestampUnit = 'seconds' | 'milliseconds';

/** 识别出的时间戳。 */
export interface ParsedTimestamp {
  /** 用户选中的原始文本（已 trim）。 */
  raw: string;
  /** 秒级 / 毫秒级。 */
  unit: TimestampUnit;
  /** 归一化后的 Unix 毫秒（整数）。 */
  epochMs: number;
}

/** 弹窗中单行的渲染结果。 */
export interface FormattedZoneTime {
  /** IANA 时区 ID（如 `Asia/Shanghai`）。 */
  timezoneId: string;
  /** 按格式串渲染后的本地时间（如 `2024-01-08 12:00:00`）。 */
  dateTimeText: string;
  /** UTC 偏移量，形如 `+0800`（可为负，如 `-0430`）。 */
  offsetText: string;
  /** 是否为该行的「主时区」（用户配置中的第一个时区）。 */
  isPrimary: boolean;
}
