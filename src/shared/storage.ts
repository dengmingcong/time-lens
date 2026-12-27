/**
 * 配置存储层 —— **唯一写入点**（契约：contracts/storage-sync.md）。
 *
 * - 介质：`chrome.storage.local`（全部用户配置）+ `chrome.storage.sync`
 *   （**仅**「被关闭站点清单」）。
 * - 读取：**永不抛异常**，数据非法时回退默认值；套用字段级校验。
 * - 写入：整体覆盖单个键；写入失败抛错，由调用方（UI 层）转成英文内联提示。
 * - 隐私：本文件 MUST NOT 包含任何网络请求代码；MUST NOT 存储页面内容、
 *   URL 路径或选中文本（拒绝清单仅存 origin）。
 * - 迁移：v0.3.0 → v0.4.0 的单向迁移，**幂等**，失败 MUST NOT 阻塞启动
 *   （data-model.md §1.3 / 契约 §7）。
 */

import {
  AUTO_DISMISS_STEP_MS,
  DEFAULT_AUTO_DISMISS_MS,
  LEGACY_FORMAT_MIGRATION,
  LEGACY_STORAGE_KEY_ENABLED_SITES,
  LEGACY_STORAGE_KEY_FORMAT,
  LEGACY_STORAGE_KEY_SITE_FORMAT,
  MAX_AUTO_DISMISS_MS,
  MAX_SEARCH_HISTORY,
  MAX_TIMEZONES,
  MIN_AUTO_DISMISS_MS,
  STORAGE_KEY_AUTO_DISMISS,
  STORAGE_KEY_DATE_TIME_FORMATS,
  STORAGE_KEY_SEARCH_HISTORY,
  STORAGE_KEY_TIMEZONES,
} from './constants';
import { getTimezoneDisplayName, isValidTimezoneId, toCanonicalTimezoneId } from '../lib/timezone';
import type { DateTimeFormatItem, SearchHistoryEntry, TimezoneConfig } from './types';

/** 存储区域。 */
export type StorageArea = 'local' | 'sync';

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
 * 区域感知的底层读写
 * ------------------------------------------------------------------ */

function getArea(area: StorageArea): chrome.storage.StorageArea {
  return area === 'sync' ? chrome.storage.sync : chrome.storage.local;
}

/** 读取底层（**不**触发迁移，供迁移自身使用）。 */
async function readRawArea(area: StorageArea, key: string): Promise<unknown> {
  try {
    const result = await getArea(area).get([key]);
    return result?.[key];
  } catch (error) {
    console.warn(`[TimeLens] Failed to read storage key ${key}, falling back to default`, error);
    return undefined;
  }
}

/**
 * 读取某个区域的一个键。
 *
 * **永不抛异常** —— 读不到或数据非法时返回 `undefined`，由调用方回退默认值
 * （契约 §4.1 规则 15）。
 */
export async function readArea(area: StorageArea, key: string): Promise<unknown> {
  await ensureMigrations();
  return readRawArea(area, key);
}

/**
 * 读取某个区域的**全部**键值。
 *
 * **永不抛异常** —— 读不到时返回空对象。
 * 用于「每站点一个键」的同步存储（拒绝清单）。
 */
export async function readAreaAll(area: StorageArea): Promise<Record<string, unknown>> {
  try {
    const result = await getArea(area).get(null);
    return result ?? {};
  } catch (error) {
    console.warn(`[TimeLens] Failed to read the ${area} storage area`, error);
    return {};
  }
}

/**
 * 覆盖写入某个区域的一个键。
 *
 * 写入失败 MUST **抛错**，由 UI 层转成英文内联提示（契约 §4.1 规则 16）。
 */
export async function writeArea(area: StorageArea, key: string, value: unknown): Promise<void> {
  await getArea(area).set({ [key]: value });
}

/** 删除某个区域的一个键（写入失败抛错）。 */
export async function removeArea(area: StorageArea, key: string): Promise<void> {
  await getArea(area).remove([key]);
}

/* ------------------------------------------------------------------ *
 * 迁移（v0.3.0 → v0.4.0）
 * ------------------------------------------------------------------ */

let migrationPromise: Promise<void> | null = null;

/**
 * 执行一次性迁移；**幂等**，且失败 MUST NOT 阻塞扩展启动。
 */
export function ensureMigrations(): Promise<void> {
  if (!migrationPromise) {
    migrationPromise = runMigrations().catch((error: unknown) => {
      console.warn('[TimeLens] Data migration failed, falling back to defaults', error);
    });
  }
  return migrationPromise;
}

async function runMigrations(): Promise<void> {
  // ① `settings.dateTimeFormat`（预设 ID）→ `settings.dateTimeFormats`（唯一一项）
  const legacyFormat = await readRawArea('local', LEGACY_STORAGE_KEY_FORMAT);
  if (legacyFormat !== undefined) {
    const mapped =
      typeof legacyFormat === 'string' ? LEGACY_FORMAT_MIGRATION[legacyFormat] : undefined;
    const existing = await readRawArea('local', STORAGE_KEY_DATE_TIME_FORMATS);
    if (!Array.isArray(existing) || existing.length === 0) {
      const item: DateTimeFormatItem = {
        id: `builtin-${typeof legacyFormat === 'string' ? legacyFormat : 'iso'}`,
        name: mapped?.name ?? 'ISO 8601',
        pattern: mapped?.pattern ?? 'YYYY-MM-DD HH:mm:ss',
        order: 0,
      };
      await writeArea('local', STORAGE_KEY_DATE_TIME_FORMATS, [item]);
    }
    await removeArea('local', LEGACY_STORAGE_KEY_FORMAT);
  }

  // ② `enabledSites`（允许清单）—— 语义已反转为拒绝清单，**不做值迁移**，直接删除
  const legacyEnabledSites = await readRawArea('local', LEGACY_STORAGE_KEY_ENABLED_SITES);
  if (legacyEnabledSites !== undefined) {
    await removeArea('local', LEGACY_STORAGE_KEY_ENABLED_SITES);
  }

  // ③ `settings.siteFormat`（按站点记的格式选择）—— 改为**全局一份**后直接删除
  //
  // ⚠️ **不做值迁移**：那张表（origin → formatId）**没有时间戳** → 无法判断
  // 「用户最近用过哪个格式」。猜一个会把用户看到的格式改成他没选过的那个，
  // 宁可回落到列表首项（那是可见的默认值）。
  const legacySiteFormat = await readRawArea('local', LEGACY_STORAGE_KEY_SITE_FORMAT);
  if (legacySiteFormat !== undefined) {
    await removeArea('local', LEGACY_STORAGE_KEY_SITE_FORMAT);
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

/**
 * 规范化自动消失时长：非数字回退默认；越界夹取到 `[1000, 10000]`；
 * 非 1 秒整数倍的向下取整到 1 秒的整数倍（且不低于 1000）。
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
 */
function normalizeSearchHistory(value: unknown): SearchHistoryEntry[] {
  if (!Array.isArray(value)) {
    return [];
  }

  // 每条记录附带其**首次出现**的下标，作为排序的最终 tiebreaker ——
  // MUST NOT 依赖 `Array.prototype.sort` 的稳定性作为契约。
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

/* ------------------------------------------------------------------ *
 * 公开 API：读取（永不抛异常）
 * ------------------------------------------------------------------ */

/** 读取用户配置的时区列表（≤ 3 项，`order` 已压紧为 `0..n-1`）。 */
export async function getTimezones(): Promise<TimezoneConfig[]> {
  const raw = await readArea('local', STORAGE_KEY_TIMEZONES);
  if (raw === undefined) {
    return [];
  }
  if (!Array.isArray(raw)) {
    console.warn('[TimeLens] settings.timezones has an invalid shape, falling back to default');
    return [];
  }
  return normalizeTimezones(raw);
}

/**
 * 浏览器所在的时区（canonical ID）。
 *
 * 取 `Intl.DateTimeFormat().resolvedOptions().timeZone` 并映射到目录里的
 * canonical 名（浏览器**可能**返回 legacy 别名，见 `toCanonicalTimezoneId`）。
 * 目录里没有该时区时回退 `UTC`。
 */
export function getBrowserTimezoneId(): string {
  try {
    const raw = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return toCanonicalTimezoneId(raw) ?? 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * **首次使用**时把「本地时区」写成默认时区（幂等）。
 *
 * 目的：用户第一次打开弹窗就能看到**一个**时区（系统本地时区），而不是空列表。
 *
 * - 已有条目 → 原样返回，**不写存储**。
 * - 没有条目 → 写入本地时区并返回。
 * - 写入失败 → 抛错（由 UI 层转成英文内联提示）。
 */
export async function ensureDefaultTimezone(): Promise<TimezoneConfig[]> {
  const existing = await getTimezones();
  if (existing.length > 0) {
    return existing;
  }

  const timezoneId = getBrowserTimezoneId();
  const item: TimezoneConfig = {
    id: timezoneId,
    displayName: getTimezoneDisplayName(timezoneId),
    order: 0,
  };
  await setTimezones([item]);
  return [item];
}

/** 读取弹窗自动消失时长（毫秒，已夹取到 `[1000, 10000]` 并对齐 1 秒步长）。 */
export async function getAutoDismissMs(): Promise<number> {
  const raw = await readArea('local', STORAGE_KEY_AUTO_DISMISS);
  if (raw === undefined) {
    return DEFAULT_AUTO_DISMISS_MS;
  }
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    console.warn('[TimeLens] settings.autoDismissMs has an invalid shape, falling back to default');
    return DEFAULT_AUTO_DISMISS_MS;
  }
  return normalizeAutoDismissMs(raw);
}

/** 读取搜索历史（≤ 10 条，按 `useCount` 降序 → `searchedAt` 降序）。 */
export async function getSearchHistory(): Promise<SearchHistoryEntry[]> {
  const raw = await readArea('local', STORAGE_KEY_SEARCH_HISTORY);
  if (raw === undefined) {
    return [];
  }
  if (!Array.isArray(raw)) {
    console.warn('[TimeLens] settings.searchHistory has an invalid shape, falling back to default');
    return [];
  }
  return normalizeSearchHistory(raw);
}

/* ------------------------------------------------------------------ *
 * 公开 API：写入（整体覆盖单个键）
 * ------------------------------------------------------------------ */

/** 覆盖写入时区列表（写入前先套用与读取相同的字段级规范化）。 */
export async function setTimezones(value: TimezoneConfig[]): Promise<void> {
  if (!Array.isArray(value)) {
    throw new Error('Timezone configuration must be an array');
  }
  await writeArea('local', STORAGE_KEY_TIMEZONES, normalizeTimezones(value));
}

/** 覆盖写入弹窗自动消失时长（越界值夹取并对齐步长后写入）。 */
export async function setAutoDismissMs(value: number): Promise<void> {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('Auto-dismiss duration must be a number');
  }
  await writeArea('local', STORAGE_KEY_AUTO_DISMISS, normalizeAutoDismissMs(value));
}

/**
 * 写入一条搜索历史：移除同 `timezoneId` 的旧条目 → 新条目置于数组头部 →
 * 长度 > 10 截断尾部 → 写回（保证 10 条上限不被同一时区占满）。
 *
 * 新条目继承同 ID 旧条目的 `useCount` 并 +1（无旧条目则从 1 起）。
 */
export async function addSearchHistory(timezoneId: string): Promise<void> {
  if (!isValidTimezoneId(timezoneId)) {
    throw new Error('Invalid timezone');
  }
  const current = await getSearchHistory();
  const previous = current.find((entry) => entry.timezoneId === timezoneId);
  const next: SearchHistoryEntry[] = [
    { timezoneId, searchedAt: Date.now(), useCount: (previous?.useCount ?? 0) + 1 },
    ...current.filter((entry) => entry.timezoneId !== timezoneId),
  ];
  await writeArea('local', STORAGE_KEY_SEARCH_HISTORY, next.slice(0, MAX_SEARCH_HISTORY));
}

/** 清空搜索历史。 */
export async function clearSearchHistory(): Promise<void> {
  await writeArea('local', STORAGE_KEY_SEARCH_HISTORY, []);
}

/* ------------------------------------------------------------------ *
 * 变更订阅
 * ------------------------------------------------------------------ */

/**
 * 订阅存储变更；返回 `unsubscribe` 函数供调用方释放。
 *
 * ⚠️ MUST 同时监听 `local` 与 `sync` 两个区域（契约 §3.3 约束 13）——
 * 否则另一台设备的关停记录不会实时反映到当前设备。
 */
export function onStorageChanged(
  handler: (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: chrome.storage.AreaName,
  ) => void,
): () => void {
  const listener = (
    changes: { [key: string]: chrome.storage.StorageChange },
    areaName: string,
  ): void => {
    handler(changes, areaName as chrome.storage.AreaName);
  };

  chrome.storage.onChanged.addListener(listener);

  return () => {
    chrome.storage.onChanged.removeListener(listener);
  };
}
