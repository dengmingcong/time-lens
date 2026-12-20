/**
 * Service Worker 入口 —— Plasmo 文件约定（`src/background.ts`）。
 *
 * 契约依据：contracts/messaging.md；contracts/storage-sync.md §6。
 *
 * 三条硬性约束：
 *
 * 1. 响应机制 MUST 用 `return true` + `sendResponse`，MUST NOT 直接返回 `Promise`
 *    （Chrome 148+ 才支持在 listener 中返回 Promise，为兼容更早版本统一用 `return true`）。
 * 2. MUST NOT 混用两种响应方式。
 * 3. service worker MUST NOT 在事件监听器之外依赖任何内存状态 —— MV3 的 service worker
 *    空闲约 30s 即被回收，所有状态都从 `chrome.storage` 读取。
 */

import { isTlMessage, TL_MESSAGES } from './shared/messages';
import {
  disableSite,
  enableSite,
  getSiteState,
  refreshBadgeForActiveTab,
} from './background/actions';

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  // 未知消息一律忽略（不抛错、不打印堆栈）
  if (!isTlMessage(message)) {
    return false;
  }

  switch (message.type) {
    case TL_MESSAGES.GET_SITE_STATE:
    case TL_MESSAGES.GET_SITE_ENABLED_STATE: {
      const { origin } = message.payload;
      void getSiteState(origin)
        .then((state) => {
          sendResponse(state);
        })
        .catch((error: unknown) => {
          console.error('[TimeLens] Failed to read the site state', error);
          sendResponse({ enabled: true, origin });
        });
      return true;
    }

    case TL_MESSAGES.ENABLE_SITE:
    case TL_MESSAGES.UNMARK_SITE_DISABLED: {
      const { origin } = message.payload;
      const tabId = 'tabId' in message.payload ? message.payload.tabId : undefined;
      void enableSite(origin, tabId ?? 0)
        .then((result) => {
          sendResponse(result);
        })
        .catch((error: unknown) => {
          console.error('[TimeLens] Failed to enable the site', error);
          sendResponse({ ok: false, error: 'Could not enable this page. Please try again.' });
        });
      return true;
    }

    case TL_MESSAGES.DISABLE_SITE:
    case TL_MESSAGES.MARK_SITE_DISABLED: {
      const { origin } = message.payload;
      void disableSite(origin)
        .then((result) => {
          sendResponse(result);
        })
        .catch((error: unknown) => {
          console.error('[TimeLens] Failed to disable the site', error);
          sendResponse({ ok: false, error: 'Could not disable this page. Please try again.' });
        });
      return true;
    }

    default:
      return false;
  }
});

/** 切换标签页时按当前标签页重算徽标。 */
chrome.tabs.onActivated.addListener(() => {
  void refreshBadgeForActiveTab();
});

/** 标签页导航或加载完成时重算徽标。 */
chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
  if (changeInfo.url || changeInfo.status === 'complete') {
    void refreshBadgeForActiveTab();
  }
});

/** 扩展安装 / 更新后重算徽标。 */
chrome.runtime.onInstalled.addListener(() => {
  void refreshBadgeForActiveTab();
});

/** service worker 冷启动时也把徽标对齐到当前标签页。 */
void refreshBadgeForActiveTab();
