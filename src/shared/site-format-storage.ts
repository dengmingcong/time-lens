/**
 * 按站点记住的日期时间格式选择 —— **仅本地**（v0.4.0 新增）。
 *
 * 契约：contracts/storage-sync.md §2.1；data-model.md §2.4。
 *
 * 硬性规则：
 *
 * 1. key = `origin`，value = `DateTimeFormatItem.id`。
 * 2. 目标格式**不存在**时 MUST 视为「未设置」，并**删除**该记录（FR-051）。
 * 3. 不同站点的选择 MUST **相互独立**（FR-049）。
 * 4. MUST **只存本地** —— MUST NOT 进入同步范围。
 */

import { readArea, writeArea } from './storage';
import { STORAGE_KEY_SITE_FORMAT } from './constants';
import { isValidOrigin } from './storage';

/** 读取全部「站点 → 格式 ID」的映射（非法 origin 与非法值已丢弃）。 */
export async function getSiteFormatMap(): Promise<Record<string, string>> {
  const raw = await readArea('local', STORAGE_KEY_SITE_FORMAT);
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {};
  }

  const result: Record<string, string> = {};
  for (const [origin, formatId] of Object.entries(raw as Record<string, unknown>)) {
    if (!isValidOrigin(origin)) {
      continue;
    }
    if (typeof formatId !== 'string' || formatId.length === 0) {
      continue;
    }
    result[origin] = formatId;
  }
  return result;
}

/**
 * 读取某站点记住的格式 ID。
 *
 * @param availableIds 当前存在的格式 ID 集合 —— 目标格式已删除时返回 `null`
 *   并**清理**该失效记录。
 */
export async function getSiteFormatId(
  origin: string,
  availableIds: readonly string[],
): Promise<string | null> {
  if (!isValidOrigin(origin)) {
    return null;
  }
  const map = await getSiteFormatMap();
  const formatId = map[origin];
  if (!formatId) {
    return null;
  }
  if (!availableIds.includes(formatId)) {
    // 失效记录 MUST 被清理（data-model.md §2.4）
    await clearSiteFormat(origin);
    return null;
  }
  return formatId;
}

/** 为某站点记住一个格式 ID。 */
export async function setSiteFormatId(origin: string, formatId: string): Promise<void> {
  if (!isValidOrigin(origin)) {
    throw new Error('Invalid site origin');
  }
  if (typeof formatId !== 'string' || formatId.length === 0) {
    throw new Error('Invalid format id');
  }
  const map = await getSiteFormatMap();
  map[origin] = formatId;
  await writeArea('local', STORAGE_KEY_SITE_FORMAT, map);
}

/** 清除某站点的格式记忆。 */
export async function clearSiteFormat(origin: string): Promise<void> {
  if (!isValidOrigin(origin)) {
    return;
  }
  const map = await getSiteFormatMap();
  if (!(origin in map)) {
    return;
  }
  delete map[origin];
  await writeArea('local', STORAGE_KEY_SITE_FORMAT, map);
}

/**
 * 清理所有指向**已删除格式**的记录（格式列表变更后调用）。
 */
export async function pruneSiteFormats(availableIds: readonly string[]): Promise<void> {
  const map = await getSiteFormatMap();
  let changed = false;
  for (const [origin, formatId] of Object.entries(map)) {
    if (!availableIds.includes(formatId)) {
      delete map[origin];
      changed = true;
    }
  }
  if (changed) {
    await writeArea('local', STORAGE_KEY_SITE_FORMAT, map);
  }
}
