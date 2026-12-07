/**
 * 启用 / 停用两个动作的编排层。
 *
 * 契约依据：contracts/messaging.md §3–§6。
 *
 * 分工：
 * - `src/background/site-permissions.ts` 提供原语（授权、注册、注入、同步）。
 * - 本模块负责**顺序编排、失败回滚、徽标状态与标签页通知**。
 * - `src/background/service-worker.ts` 只做消息路由与事件监听，不含业务编排。
 *
 * ⚠️ 状态唯一真相来源是 `chrome.storage.local`：service worker 随时可能被回收，
 * 本模块 MUST NOT 在函数之外依赖任何内存状态。
 */

import { addEnabledSite, getEnabledSites, removeEnabledSite } from '../shared/storage';
import { TL_MESSAGES } from '../shared/messages';
import {
  buildMatchPattern,
  hasSitePermission,
  injectContentScript,
  registerSiteContentScript,
  revokeSitePermission,
  unregisterSiteContentScript,
} from './site-permissions';

/** 站点启用状态。 */
export interface SiteState {
  /** 是否已启用（存储有记录 **且** 主机权限仍被授予）。 */
  enabled: boolean;
  /** 站点 origin。 */
  origin: string;
}

/** 动作结果：失败时 `error` 为中文提示。 */
export interface ActionResult {
  ok: boolean;
  enabled?: boolean;
  error?: string;
}

/** 徽标文案与颜色（contracts/messaging.md §6）。 */
const BADGE_TEXT = 'ON';
const BADGE_COLOR = '#16a34a';

/* ------------------------------------------------------------------ *
 * 徽标
 * ------------------------------------------------------------------ */

/** 设置「已启用」徽标（绿色 `ON`）。 */
export async function setBadgeEnabled(): Promise<void> {
  await chrome.action.setBadgeText({ text: BADGE_TEXT });
  await chrome.action.setBadgeBackgroundColor({ color: BADGE_COLOR });
}

/** 清空徽标（未启用态）。 */
export async function clearBadge(): Promise<void> {
  await chrome.action.setBadgeText({ text: '' });
}

/* ------------------------------------------------------------------ *
 * 查询
 * ------------------------------------------------------------------ */

/**
 * 查询某站点是否处于启用态。
 *
 * `enabled` 为真，当且仅当 origin 存在于 `enabledSites` **且**该 origin 的主机权限
 * 当前仍被授予 —— 避免「存储有记录但授权已被用户撤销」的悬空状态。
 */
export async function getSiteState(origin: string): Promise<SiteState> {
  const sites = await getEnabledSites();
  const recorded = sites.some((site) => site.origin === origin);
  if (!recorded) {
    return { enabled: false, origin };
  }
  return { enabled: await hasSitePermission(origin), origin };
}

/** 找出某个 origin 下已打开的标签页 ID。 */
async function findTabsForOrigin(origin: string): Promise<number[]> {
  try {
    const tabs = await chrome.tabs.query({ url: buildMatchPattern(origin) });
    return tabs.map((tab) => tab.id).filter((id): id is number => typeof id === 'number');
  } catch (error) {
    console.warn(`[TimeLens] 查询站点 ${origin} 的标签页失败`, error);
    return [];
  }
}

/**
 * 当前活动标签页是否落在某个已启用站点上。
 *
 * ⚠️ 未声明 `tabs` 权限，因此拿不到标签页 URL。改为按已启用站点逐个用
 * `url` 过滤器查询（持有对应主机权限时该过滤器才生效），据此判断活动标签页归属。
 */
async function isActiveTabEnabled(): Promise<boolean> {
  const sites = await getEnabledSites();
  for (const site of sites) {
    try {
      const tabs = await chrome.tabs.query({
        url: buildMatchPattern(site.origin),
        active: true,
        lastFocusedWindow: true,
      });
      if (tabs.length > 0) {
        return true;
      }
    } catch (error) {
      console.warn(`[TimeLens] 查询站点 ${site.origin} 的活动标签页失败`, error);
    }
  }
  return false;
}

/**
 * 按当前活动标签页重算徽标。
 *
 * 在 `chrome.tabs.onActivated` / `chrome.tabs.onUpdated` 时调用，使图标状态始终
 * 反映当前页面（US4 场景 2）。
 */
export async function refreshBadgeForActiveTab(): Promise<void> {
  if (await isActiveTabEnabled()) {
    await setBadgeEnabled();
  } else {
    await clearBadge();
  }
}

/* ------------------------------------------------------------------ *
 * 启用 / 停用
 * ------------------------------------------------------------------ */

/**
 * 启用某个站点。
 *
 * 顺序（contracts/messaging.md §4.1）：写存储 → 注册动态脚本 → 立即注入当前标签页
 * → 更新徽标。
 *
 * 失败时**整笔回滚**：撤销存储写入、注销脚本、撤销主机权限，回到「未启用」态，
 * 避免留下「有权限但无记录 / 有记录但无脚本」的悬空状态。
 */
export async function enableSite(origin: string, tabId: number): Promise<ActionResult> {
  try {
    await addEnabledSite(origin);
  } catch (error) {
    console.error('[TimeLens] 写入站点启用状态失败', error);
    return { ok: false, error: '启用失败：无法保存站点状态，请重试' };
  }

  try {
    await registerSiteContentScript(origin);
    await injectContentScript(tabId);
    await setBadgeEnabled();
    return { ok: true, enabled: true };
  } catch (error) {
    console.error('[TimeLens] 启用站点失败，开始回滚', error);
    await unregisterSiteContentScript(origin);
    await removeEnabledSite(origin);
    try {
      await revokeSitePermission(origin);
    } catch (revokeError) {
      console.warn('[TimeLens] 回滚主机权限失败', revokeError);
    }
    await refreshBadgeForActiveTab();
    return { ok: false, error: '启用失败：无法在此页面启动，请重试' };
  }
}

/**
 * 停用某个站点。
 *
 * 顺序（contracts/messaging.md §4.2）：移除存储记录 → 注销动态脚本 → 撤销主机权限
 * → 通知已注入的标签页 → 复位徽标。
 *
 * 步骤 2–5 的失败只记录警告并继续 —— 存储才是唯一真相来源。
 */
export async function disableSite(origin: string): Promise<ActionResult> {
  // 先捕获标签页：主机权限撤销后就查不到该 origin 的标签页了
  const tabIds = await findTabsForOrigin(origin);

  try {
    await removeEnabledSite(origin);
  } catch (error) {
    console.error('[TimeLens] 移除站点启用状态失败', error);
    return { ok: false, error: '停用失败：无法保存站点状态，请重试' };
  }

  await unregisterSiteContentScript(origin);

  try {
    await revokeSitePermission(origin);
  } catch (error) {
    console.warn('[TimeLens] 撤销主机权限失败', error);
  }

  await notifySiteDisabled(tabIds);
  await refreshBadgeForActiveTab();

  return { ok: true, enabled: false };
}

/** 向指定标签页下发「站点已停用」通知，让内容脚本停止工作。 */
async function notifySiteDisabled(tabIds: number[]): Promise<void> {
  await Promise.all(
    tabIds.map(async (tabId) => {
      try {
        await chrome.tabs.sendMessage(tabId, {
          type: TL_MESSAGES.SITE_DISABLED,
          payload: {},
        });
      } catch (error) {
        // 标签页可能已关闭或内容脚本尚未注入 —— 忽略即可
        console.warn(`[TimeLens] 通知标签页 ${tabId} 停用失败`, error);
      }
    }),
  );
}
