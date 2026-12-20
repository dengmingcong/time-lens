/**
 * 被关闭站点清单 —— **拒绝清单**（v0.4.0 新增）。
 *
 * 契约：contracts/storage-sync.md §2 / §3 / §6；data-model.md §2.5 / §5。
 *
 * 语义反转（v0.3.0 → v0.4.0）：
 *
 * - v0.3.0：`enabledSites` 是**允许清单**（在列表里 = 已启用）。
 * - v0.4.0：`disabledSite:<origin>` 是**拒绝清单**（在列表里 = **已关闭**）——
 *   站点**默认启用**。
 *
 * 三条硬性约束：
 *
 * 1. **每站点一个键**（MUST NOT 用单个数组项）—— 单项 8KB 上限 + 冲突粒度
 *    （决策 D3）。
 * 2. **本地镜像先写**且本地效果**立即生效**；同步写入失败 MUST NOT 抛错中断 UI。
 * 3. 判定 MUST **只看拒绝清单**，MUST NOT 再查 `chrome.permissions`。
 */

import { STORAGE_KEY_DISABLED_MIRROR, SYNC_KEY_PREFIX } from './constants';
import { isValidOrigin, readArea, readAreaAll, removeArea, writeArea } from './storage';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 规范化本地镜像：丢弃非法 origin 与非数字时间戳。 */
function normalizeMirror(value: unknown): Record<string, number> {
  if (!isRecord(value)) {
    return {};
  }
  const result: Record<string, number> = {};
  for (const [origin, disabledAt] of Object.entries(value)) {
    if (!isValidOrigin(origin)) {
      continue;
    }
    if (typeof disabledAt !== 'number' || !Number.isFinite(disabledAt)) {
      continue;
    }
    result[origin] = disabledAt;
  }
  return result;
}

/** 读取本地镜像。 */
export async function getDisabledMirror(): Promise<Record<string, number>> {
  const raw = await readArea('local', STORAGE_KEY_DISABLED_MIRROR);
  if (raw === undefined) {
    return {};
  }
  return normalizeMirror(raw);
}

/**
 * 读取完整的拒绝清单。
 *
 * 读取顺序：**先读 `sync`、再读本地镜像并合并**，`sync` 优先（契约 §3.1 规则 7）
 * —— 离线 / 未登录时仍可用。
 */
export async function getDisabledSites(): Promise<Record<string, number>> {
  const synced: Record<string, number> = {};
  try {
    const all = await readAreaAll('sync');
    for (const [key, value] of Object.entries(all)) {
      if (!key.startsWith(SYNC_KEY_PREFIX)) {
        continue;
      }
      const origin = key.slice(SYNC_KEY_PREFIX.length);
      if (!isValidOrigin(origin)) {
        continue;
      }
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        continue;
      }
      synced[origin] = value;
    }
  } catch {
    // 同步不可用（未登录 / 策略禁用）→ 只用本地镜像
  }

  const mirror = await getDisabledMirror();
  return { ...mirror, ...synced };
}

/**
 * 站点是否处于**启用**态。
 *
 * 判定 = 「**不**在拒绝清单里」（契约 §6）。
 */
export async function isSiteEnabled(origin: string): Promise<boolean> {
  if (!isValidOrigin(origin)) {
    return true;
  }
  const disabled = await getDisabledSites();
  return !(origin in disabled);
}

/**
 * 把某个站点标记为「已关闭」。
 *
 * 顺序（契约 §3.2）：**本地镜像先写**（本地效果立即生效）→ 同步写入**尽力而为**
 * （失败 MUST NOT 抛错）。
 */
export async function markSiteDisabled(origin: string): Promise<void> {
  if (!isValidOrigin(origin)) {
    throw new Error('Invalid site origin');
  }
  const disabledAt = Date.now();

  // ① 本地镜像先写 —— 本地效果立即生效
  const mirror = await getDisabledMirror();
  mirror[origin] = disabledAt;
  await writeArea('local', STORAGE_KEY_DISABLED_MIRROR, mirror);

  // ② 同步写入 —— 尽力而为，失败静默降级
  try {
    await writeArea('sync', `${SYNC_KEY_PREFIX}${origin}`, disabledAt);
  } catch (error) {
    console.warn(`[TimeLens] Failed to sync the disabled state of ${origin}`, error);
  }
}

/**
 * 取消某个站点的「已关闭」标记。
 *
 * 删除 MUST 同时作用于**两个介质**（本地镜像 + 同步键），避免镜像残留。
 */
export async function unmarkSiteDisabled(origin: string): Promise<void> {
  if (!isValidOrigin(origin)) {
    return;
  }

  const mirror = await getDisabledMirror();
  if (origin in mirror) {
    delete mirror[origin];
    await writeArea('local', STORAGE_KEY_DISABLED_MIRROR, mirror);
  }

  try {
    await removeArea('sync', `${SYNC_KEY_PREFIX}${origin}`);
  } catch (error) {
    console.warn(`[TimeLens] Failed to sync the enabled state of ${origin}`, error);
  }
}
