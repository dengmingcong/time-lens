/**
 * 站点启用 / 关停两个动作的编排层。
 *
 * 契约依据：contracts/storage-sync.md §6；contracts/manifest-permissions.md §3。
 *
 * v0.4.0 的语义反转（v0.3.0 是「允许清单」，v0.4.0 是「拒绝清单」）：
 *
 * - 站点**默认启用** —— 「被关闭」才进拒绝清单。
 * - `getSiteState` 只查拒绝清单，MUST NOT 再查 `chrome.permissions`。
 * - `enableSite` / `disableSite` 的语义反转为「取消关闭 / 标记关闭」。
 * - 徽标默认显示 `ON`，仅当该 origin 在拒绝清单里时清空。
 * - MUST NOT 再调用 `chrome.permissions.remove` —— 全站权限是**声明式**的，
 *   不存在单站点授权。
 *
 * ⚠️ 状态唯一真相来源是 `chrome.storage`：service worker 随时可能被回收，
 * 本模块 MUST NOT 在函数之外依赖任何内存状态。
 */

import { TL_MESSAGES } from '../shared/messages';
import { extractOrigin } from '../shared/origin';
import { isSiteEnabled, markSiteDisabled, unmarkSiteDisabled } from '../shared/site-storage';

/** 站点启用状态。 */
export interface SiteState {
  /** 是否处于启用态（**不在**拒绝清单里即为启用）。 */
  enabled: boolean;
  /** 站点 origin。 */
  origin: string;
}

/** 动作结果：失败时 `error` 为英文提示。 */
export interface ActionResult {
  ok: boolean;
  enabled?: boolean;
  error?: string;
}

/** 徽标文案与颜色。 */
const BADGE_TEXT = 'ON';
const BADGE_COLOR = '#16a34a';

/* ------------------------------------------------------------------ *
 * 工具
 * ------------------------------------------------------------------ */

/** 去掉 origin 的协议头，得到 `host[:port]`。 */
function stripScheme(origin: string): string {
  return origin.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
}

/**
 * 由 origin 派生动态注册脚本的 ID：`tl-site-${host[:port]}`。
 *
 * 例：`https://example.com` → `tl-site-example.com`；
 * `http://localhost:8080` → `tl-site-localhost:8080`。
 */
export function deriveRegistrationId(origin: string): string {
  return `tl-site-${stripScheme(origin)}`;
}

/** 由 origin 派生 content script 的 matches 模式：`${origin}/*`。 */
export function buildMatchPattern(origin: string): string {
  return `${origin}/*`;
}

/* ------------------------------------------------------------------ *
 * 徽标
 * ------------------------------------------------------------------ */

/** 设置「已启用」徽标（绿色 `ON`）。 */
export async function setBadgeEnabled(): Promise<void> {
  await chrome.action.setBadgeText({ text: BADGE_TEXT });
  await chrome.action.setBadgeBackgroundColor({ color: BADGE_COLOR });
}

/** 清空徽标（已关闭态）。 */
export async function clearBadge(): Promise<void> {
  await chrome.action.setBadgeText({ text: '' });
}

/* ------------------------------------------------------------------ *
 * 查询
 * ------------------------------------------------------------------ */

/**
 * 查询某站点是否处于启用态。
 *
 * 判定 = 「**不**在拒绝清单里」—— MUST NOT 再查 `chrome.permissions`
 * （拒绝清单是唯一真相，契约 §6 规则 22 / 23）。
 */
export async function getSiteState(origin: string): Promise<SiteState> {
  return { enabled: await isSiteEnabled(origin), origin };
}

/** 找出某个 origin 下已打开的标签页 ID。 */
async function findTabsForOrigin(origin: string): Promise<number[]> {
  try {
    const tabs = await chrome.tabs.query({ url: buildMatchPattern(origin) });
    return tabs.map((tab) => tab.id).filter((id): id is number => typeof id === 'number');
  } catch (error) {
    console.warn(`[TimeLens] Failed to query tabs of ${origin}`, error);
    return [];
  }
}

/**
 * 按当前活动标签页重算徽标。
 *
 * 默认显示 `ON`；仅当活动标签页的 origin 在拒绝清单里时清空。
 */
export async function refreshBadgeForActiveTab(): Promise<void> {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const origin = extractOrigin(tabs[0]?.url);
    if (!origin) {
      // 非 http/https 页面（`chrome://` 等）不在拒绝清单里 → 默认启用
      await setBadgeEnabled();
      return;
    }
    if (await isSiteEnabled(origin)) {
      await setBadgeEnabled();
    } else {
      await clearBadge();
    }
  } catch (error) {
    console.warn('[TimeLens] Failed to refresh the badge', error);
  }
}

/* ------------------------------------------------------------------ *
 * 启用 / 关停
 * ------------------------------------------------------------------ */

/**
 * 取消某个站点的「已关闭」标记（即「启用该站点」）。
 *
 * 顺序：移除拒绝清单条目（本地 + 同步）→ 通知已注入的标签页 → 复位徽标。
 *
 * MUST NOT 撤销任何主机权限（全站权限是声明式的）。
 *
 * ⚠️ 通知 MUST 覆盖该 origin 下的**全部**已打开标签页：调用方（弹窗）只带
 * origin、不带 tabId —— 若把缺失的 tabId 当成 `0` 通知，消息会投递失败，
 * 被关闭的页面就永远收不到「已重新启用」的通知（实测复现）。
 */
export async function enableSite(origin: string, tabId: number): Promise<ActionResult> {
  try {
    await unmarkSiteDisabled(origin);
  } catch (error) {
    console.error('[TimeLens] Failed to persist the enabled state of the site', error);
    return { ok: false, error: 'Could not save the site state. Please try again.' };
  }

  const tabIds = new Set(await findTabsForOrigin(origin));
  if (tabId > 0) {
    tabIds.add(tabId);
  }
  await notifySiteEnabled([...tabIds]);
  await refreshBadgeForActiveTab();

  return { ok: true, enabled: true };
}

/**
 * 把某个站点标记为「已关闭」。
 *
 * 顺序：写入拒绝清单（本地先写、立即生效）→ 通知已注入的标签页停止 → 复位徽标。
 */
export async function disableSite(origin: string): Promise<ActionResult> {
  try {
    await markSiteDisabled(origin);
  } catch (error) {
    console.error('[TimeLens] Failed to persist the disabled state of the site', error);
    return { ok: false, error: 'Could not save the site state. Please try again.' };
  }

  const tabIds = await findTabsForOrigin(origin);
  await notifySiteDisabled(tabIds);
  await refreshBadgeForActiveTab();

  return { ok: true, enabled: false };
}

/** 向指定标签页下发「站点已关闭」通知，让内容脚本停止工作。 */
export async function notifySiteDisabled(tabIds: number[]): Promise<void> {
  await Promise.all(
    tabIds.map(async (tabId) => {
      try {
        await chrome.tabs.sendMessage(tabId, {
          type: TL_MESSAGES.SITE_DISABLED,
          payload: {},
        });
      } catch (error) {
        // 标签页可能已关闭或内容脚本尚未注入 —— 忽略即可
        console.warn(`[TimeLens] Failed to notify tab ${tabId} about the disabled site`, error);
      }
    }),
  );
}

/** 向指定标签页下发「站点已启用」通知，让内容脚本恢复工作。 */
export async function notifySiteEnabled(tabIds: number[]): Promise<void> {
  await Promise.all(
    tabIds.map(async (tabId) => {
      try {
        await chrome.tabs.sendMessage(tabId, {
          type: TL_MESSAGES.SETTINGS_UPDATED,
          payload: {},
        });
      } catch (error) {
        console.warn(`[TimeLens] Failed to notify tab ${tabId} about the enabled site`, error);
      }
    }),
  );
}
