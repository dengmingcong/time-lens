/**
 * 最近添加的时区（`Recent` 分组）—— **仅本地**（v0.4.0 新增）。
 *
 * 契约：contracts/popup-ui.md 约束 36；data-model.md §2.3。
 *
 * 硬性规则：
 *
 * 1. 最多 3 条，按 `addedAt` **降序**。
 * 2. 同 ID **幂等** —— 重复添加只更新 `addedAt`，不新增条目。
 * 3. 与清单内容**解耦** —— 用户从清单删除某时区后，它**仍可能**出现在 Recent。
 */

import { MAX_RECENT_TIMEZONES, STORAGE_KEY_RECENT_TIMEZONES } from './constants';
import { readArea, writeArea } from './storage';
import { isValidTimezoneId } from '../lib/timezone';
import type { RecentTimezoneEntry } from './types';

/** 规范化 Recent 列表：丢弃非法 ID、同 ID 合并（保留较新 `addedAt`）、按 `addedAt` 降序、截断到 3 条。 */
export function normalizeRecentTimezones(value: unknown): RecentTimezoneEntry[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const byId = new Map<string, RecentTimezoneEntry>();
  for (const item of value) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      continue;
    }
    const record = item as Record<string, unknown>;
    const timezoneId = record.timezoneId;
    const addedAt = record.addedAt;
    if (!isValidTimezoneId(timezoneId)) {
      continue;
    }
    if (typeof addedAt !== 'number' || !Number.isFinite(addedAt)) {
      continue;
    }
    const existing = byId.get(timezoneId);
    if (!existing || addedAt > existing.addedAt) {
      byId.set(timezoneId, { timezoneId, addedAt });
    }
  }

  return [...byId.values()].sort((a, b) => b.addedAt - a.addedAt).slice(0, MAX_RECENT_TIMEZONES);
}

/** 读取 Recent 列表（最多 3 条，按 `addedAt` 降序）。 */
export async function getRecentTimezones(): Promise<RecentTimezoneEntry[]> {
  const raw = await readArea('local', STORAGE_KEY_RECENT_TIMEZONES);
  if (raw === undefined) {
    return [];
  }
  return normalizeRecentTimezones(raw);
}

/** 记录一个最近添加的时区（同 ID 幂等，只更新 `addedAt`）。 */
export async function addRecentTimezone(timezoneId: string): Promise<RecentTimezoneEntry[]> {
  if (!isValidTimezoneId(timezoneId)) {
    throw new Error('Invalid timezone');
  }
  const current = await getRecentTimezones();
  const next = normalizeRecentTimezones([
    { timezoneId, addedAt: Date.now() },
    ...current.filter((entry) => entry.timezoneId !== timezoneId),
  ]);
  await writeArea('local', STORAGE_KEY_RECENT_TIMEZONES, next);
  return next;
}

/** 从 Recent 中移除一个时区（幂等空操作）。 */
export async function removeRecentTimezone(timezoneId: string): Promise<RecentTimezoneEntry[]> {
  const current = await getRecentTimezones();
  const next = current.filter((entry) => entry.timezoneId !== timezoneId);
  if (next.length === current.length) {
    return current;
  }
  await writeArea('local', STORAGE_KEY_RECENT_TIMEZONES, next);
  return next;
}
