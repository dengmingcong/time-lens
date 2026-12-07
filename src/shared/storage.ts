/**
 * 配置存储层 —— **唯一写入点**（契约：contracts/storage.md）。
 *
 * - 介质：`chrome.storage.local`（仅本地，不使用 `sync`，不支持跨设备同步）。
 * - 读取：**永不抛异常**，数据非法时回退默认值；套用字段级校验。
 * - 写入：整体覆盖单个键；写入失败抛错，由调用方（UI 层）转成中文提示。
 * - 隐私：本文件 MUST NOT 包含任何网络请求代码；MUST NOT 存储页面内容、
 *   URL 路径或选中文本（`enabledSites` 仅存 origin）。
 */

import {
  AUTO_DISMISS_STEP_MS,
  DEFAULT_AUTO_DISMISS_MS,
  DEFAULT_DATE_TIME_FORMAT,
  MAX_AUTO_DISMISS_MS,
  MAX_SEARCH_HISTORY,
  MAX_TIMEZONES,
  MIN_AUTO_DISMISS_MS,
  STORAGE_KEY_AUTO_DISMISS,
  STORAGE_KEY_ENABLED_SITES,
  STORAGE_KEY_FORMAT,
  STORAGE_KEY_SEARCH_HISTORY,
  STORAGE_KEY_TIMEZONES,
} from './constants';
import { isDateTimeFormatId } from '../lib/format-catalog';
import { getTimezoneDisplayName, isValidTimezoneId } from '../lib/timezone';
import type { DateTimeFormatId, EnabledSite, SearchHistoryEntry, TimezoneConfig } from './types';

/** origin 形态：`scheme://host[:port]`，不含路径、查询串与片段。 */
const ORIGIN_PATTERN = /^[a-z][a-z0-9+.-]*:\/\/[^/?#\s]+$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 校验一个 origin 是否为合法的 `scheme://host[:port]`。 */
export function isValidOrigin(origin: unknown): origin is string {
  return typeof origin === 'string' && ORIGIN_PATTERN.test(origin);
}

/* ------------------------------------------------------------------ *
 * 读取底层
 * ------------------------------------------------------------------ */

async function readRaw(key: string): Promise<unknown> {
  try {
    const result = await chrome.storage.local.get([key]);
    return result?.[key];
  } catch (error) {
    console.warn(`[TimeLens] 读取存储项 ${key} 失败，已回退默认值`, error);
    return undefined;
  }
}

/* ------------------------------------------------------------------ *
 * 字段级规范化（读取与写入共用）
 * ------------------------------------------------------------------ */

/**
 * 规范化时区列表：丢弃非法 ID、丢弃重复 ID（保留第一条）、截断到前 3 项、压紧 `order`。
 */
function normalizeTimezones(value: unknown): TimezoneConfig[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const seen = new Set<string>();
  const result: TimezoneConfig[] = [];

  for (const item of value) {
    if (!isRecord(item)) {
      continue;
    }
    const id = item.id;
    if (!isValidTimezoneId(id) || seen.has(id)) {
      continue;
    }
    seen.add(id);
    const displayName =
      typeof item.displayName === 'string' && item.displayName.trim().length > 0
        ? item.displayName
        : getTimezoneDisplayName(id);
    result.push({ id, displayName, order: result.length });
  }

  return result.slice(0, MAX_TIMEZONES);
}

/** 规范化格式预设 ID：未知值回退 `iso`。 */
function normalizeDateTimeFormat(value: unknown): DateTimeFormatId {
  return isDateTimeFormatId(value) ? value : DEFAULT_DATE_TIME_FORMAT;
}

/**
 * 规范化自动消失时长：非数字回退默认；越界夹取到 `[3000, 10000]`；
 * 非 500 的整数倍向下取整到 500 的整数倍（且不低于 3000）。
 */
function normalizeAutoDismissMs(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_AUTO_DISMISS_MS;
  }
  const clamped = Math.min(Math.max(value, MIN_AUTO_DISMISS_MS), MAX_AUTO_DISMISS_MS);
  const aligned = Math.floor(clamped / AUTO_DISMISS_STEP_MS) * AUTO_DISMISS_STEP_MS;
  return Math.max(aligned, MIN_AUTO_DISMISS_MS);
}

/**
 * 规范化 `useCount`：缺失或非法时一律视为 `1`。
 *
 * 向后兼容的关键（FR-026）：v0.1.0 写入的条目**没有**该字段。缺失 MUST 视为 1
 * —— MUST NOT 因此丢弃条目，否则升级后用户的历史会被清空。
 *
 * 非法值（非数字 / 非有限 / < 1）夹取到 1；小数向下取整（次数应是整数）。
 */
function normalizeUseCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 1) {
    return 1;
  }
  return Math.floor(value);
}

/**
 * 规范化搜索历史：丢弃非法条目、同 ID 合并、按 `useCount` 降序 → `searchedAt`
 * 降序 → 原序排序、截断到 10 条。
 *
 * 契约：contracts/search-history-sorting.md §2。
 */
function normalizeSearchHistory(value: unknown): SearchHistoryEntry[] {
  if (!Array.isArray(value)) {
    return [];
  }

  // 每条记录附带其**首次出现**的下标，作为排序的最终 tiebreaker ——
  // MUST NOT 依赖 `Array.prototype.sort` 的稳定性作为契约（§2.1）。
  const byTimezoneId = new Map<string, { entry: SearchHistoryEntry; index: number }>();

  for (const [index, item] of value.entries()) {
    if (!isRecord(item)) {
      continue;
    }
    const timezoneId = item.timezoneId;
    const searchedAt = item.searchedAt;
    if (!isValidTimezoneId(timezoneId)) {
      continue;
    }
    if (typeof searchedAt !== 'number' || !Number.isFinite(searchedAt)) {
      continue;
    }

    const useCount = normalizeUseCount(item.useCount);
    const existing = byTimezoneId.get(timezoneId);

    if (!existing) {
      byTimezoneId.set(timezoneId, { entry: { timezoneId, searchedAt, useCount }, index });
      continue;
    }

    // 同 ID 多条：保留 `useCount` 较大者；相同时保留 `searchedAt` 较新者
    if (
      useCount > existing.entry.useCount ||
      (useCount === existing.entry.useCount && searchedAt > existing.entry.searchedAt)
    ) {
      byTimezoneId.set(timezoneId, {
        entry: { timezoneId, searchedAt, useCount },
        index: existing.index,
      });
    }
  }

  return [...byTimezoneId.values()]
    .sort(
      (a, b) =>
        b.entry.useCount - a.entry.useCount ||
        b.entry.searchedAt - a.entry.searchedAt ||
        a.index - b.index,
    )
    .slice(0, MAX_SEARCH_HISTORY)
    .map((record) => record.entry);
}

/** 规范化已启用站点：丢弃非法 origin、去重。 */
function normalizeEnabledSites(value: unknown): EnabledSite[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const seen = new Set<string>();
  const result: EnabledSite[] = [];

  for (const item of value) {
    if (!isRecord(item)) {
      continue;
    }
    const origin = item.origin;
    if (!isValidOrigin(origin) || seen.has(origin)) {
      continue;
    }
    seen.add(origin);
    const enabledAt =
      typeof item.enabledAt === 'number' && Number.isFinite(item.enabledAt) ? item.enabledAt : 0;
    result.push({ origin, enabledAt });
  }

  return result;
}

/* ------------------------------------------------------------------ *
 * 公开 API：读取（永不抛异常）
 * ------------------------------------------------------------------ */

/** 读取用户配置的时区列表（≤ 3 项，`order` 已压紧为 `0..n-1`）。 */
export async function getTimezones(): Promise<TimezoneConfig[]> {
  const raw = await readRaw(STORAGE_KEY_TIMEZONES);
  if (raw === undefined) {
    return [];
  }
  if (!Array.isArray(raw)) {
    console.warn('[TimeLens] settings.timezones 数据结构非法，已回退默认值');
    return [];
  }
  return normalizeTimezones(raw);
}

/** 读取日期时间格式预设 ID（未知值回退 `iso`）。 */
export async function getDateTimeFormat(): Promise<DateTimeFormatId> {
  const raw = await readRaw(STORAGE_KEY_FORMAT);
  if (raw === undefined) {
    return DEFAULT_DATE_TIME_FORMAT;
  }
  if (!isDateTimeFormatId(raw)) {
    console.warn('[TimeLens] settings.dateTimeFormat 取值未知，已回退为 iso');
  }
  return normalizeDateTimeFormat(raw);
}

/** 读取弹窗自动消失时长（毫秒，已夹取到 `[3000, 10000]` 并对齐 500ms 步长）。 */
export async function getAutoDismissMs(): Promise<number> {
  const raw = await readRaw(STORAGE_KEY_AUTO_DISMISS);
  if (raw === undefined) {
    return DEFAULT_AUTO_DISMISS_MS;
  }
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    console.warn('[TimeLens] settings.autoDismissMs 数据结构非法，已回退默认值');
    return DEFAULT_AUTO_DISMISS_MS;
  }
  return normalizeAutoDismissMs(raw);
}

/** 读取搜索历史（≤ 10 条，按 `useCount` 降序 → `searchedAt` 降序）。 */
export async function getSearchHistory(): Promise<SearchHistoryEntry[]> {
  const raw = await readRaw(STORAGE_KEY_SEARCH_HISTORY);
  if (raw === undefined) {
    return [];
  }
  if (!Array.isArray(raw)) {
    console.warn('[TimeLens] settings.searchHistory 数据结构非法，已回退默认值');
    return [];
  }
  return normalizeSearchHistory(raw);
}

/** 读取已启用的站点列表。 */
export async function getEnabledSites(): Promise<EnabledSite[]> {
  const raw = await readRaw(STORAGE_KEY_ENABLED_SITES);
  if (raw === undefined) {
    return [];
  }
  if (!Array.isArray(raw)) {
    console.warn('[TimeLens] enabledSites 数据结构非法，已回退默认值');
    return [];
  }
  return normalizeEnabledSites(raw);
}

/* ------------------------------------------------------------------ *
 * 公开 API：写入（整体覆盖单个键）
 * ------------------------------------------------------------------ */

/** 覆盖写入时区列表（写入前先套用与读取相同的字段级规范化）。 */
export async function setTimezones(value: TimezoneConfig[]): Promise<void> {
  if (!Array.isArray(value)) {
    throw new Error('时区配置必须是数组');
  }
  await chrome.storage.local.set({ [STORAGE_KEY_TIMEZONES]: normalizeTimezones(value) });
}

/** 覆盖写入日期时间格式预设 ID。 */
export async function setDateTimeFormat(value: DateTimeFormatId): Promise<void> {
  if (!isDateTimeFormatId(value)) {
    throw new Error('无效的日期时间格式');
  }
  await chrome.storage.local.set({ [STORAGE_KEY_FORMAT]: value });
}

/** 覆盖写入弹窗自动消失时长（越界值夹取并对齐步长后写入）。 */
export async function setAutoDismissMs(value: number): Promise<void> {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('自动消失时长必须是数字');
  }
  await chrome.storage.local.set({
    [STORAGE_KEY_AUTO_DISMISS]: normalizeAutoDismissMs(value),
  });
}

/**
 * 写入一条搜索历史：移除同 `timezoneId` 的旧条目 → 新条目置于数组头部 →
 * 长度 > 10 截断尾部 → 写回（保证 10 条上限不被同一时区占满）。
 *
 * 新条目继承同 ID 旧条目的 `useCount` 并 +1（无旧条目则从 1 起）——
 * 这是「使用次数」累计的**唯一**来源（contracts/search-history-sorting.md §3）。
 */
export async function addSearchHistory(timezoneId: string): Promise<void> {
  if (!isValidTimezoneId(timezoneId)) {
    throw new Error('无效的时区');
  }
  const current = await getSearchHistory();
  const previous = current.find((entry) => entry.timezoneId === timezoneId);
  const next: SearchHistoryEntry[] = [
    { timezoneId, searchedAt: Date.now(), useCount: (previous?.useCount ?? 0) + 1 },
    ...current.filter((entry) => entry.timezoneId !== timezoneId),
  ];
  await chrome.storage.local.set({
    [STORAGE_KEY_SEARCH_HISTORY]: next.slice(0, MAX_SEARCH_HISTORY),
  });
}

/** 清空搜索历史。 */
export async function clearSearchHistory(): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEY_SEARCH_HISTORY]: [] });
}

/** 记录一个已启用站点（同一 origin 重复调用为幂等）。 */
export async function addEnabledSite(origin: string): Promise<void> {
  if (!isValidOrigin(origin)) {
    throw new Error('无效的站点地址');
  }
  const current = await getEnabledSites();
  if (current.some((site) => site.origin === origin)) {
    return;
  }
  await chrome.storage.local.set({
    [STORAGE_KEY_ENABLED_SITES]: [...current, { origin, enabledAt: Date.now() }],
  });
}

/** 移除一个已启用站点（不存在时为幂等空操作）。 */
export async function removeEnabledSite(origin: string): Promise<void> {
  const current = await getEnabledSites();
  const next = current.filter((site) => site.origin !== origin);
  if (next.length === current.length) {
    return;
  }
  await chrome.storage.local.set({ [STORAGE_KEY_ENABLED_SITES]: next });
}

/* ------------------------------------------------------------------ *
 * 变更订阅
 * ------------------------------------------------------------------ */

/**
 * 订阅 `chrome.storage.local` 的变更；返回 `unsubscribe` 函数供调用方释放。
 *
 * 变更监听仅用于**已打开弹窗**的即时刷新；新弹窗一律读取最新值。
 */
export function onStorageChanged(
  handler: (changes: Record<string, chrome.storage.StorageChange>) => void,
): () => void {
  const listener = (
    changes: { [key: string]: chrome.storage.StorageChange },
    areaName: string,
  ): void => {
    if (areaName !== 'local') {
      return;
    }
    handler(changes);
  };

  chrome.storage.onChanged.addListener(listener);

  return () => {
    chrome.storage.onChanged.removeListener(listener);
  };
}
