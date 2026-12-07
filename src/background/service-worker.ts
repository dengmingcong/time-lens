/**
 * Service Worker —— 消息路由与事件监听。
 *
 * 契约依据：contracts/messaging.md。
 *
 * 三条硬性约束：
 *
 * 1. 响应机制 MUST 用 `return true` + `sendResponse`，MUST NOT 直接返回 `Promise`
 *    （Chrome 148+ 才支持在 listener 中返回 Promise，为兼容更早版本统一用 `return true`）。
 * 2. MUST NOT 混用两种响应方式。
 * 3. service worker MUST NOT 在事件监听器之外依赖任何内存状态 —— MV3 的 service worker
 *    空闲约 30s 即被回收，所有状态都从 `chrome.storage.local` 读取。
 */

import { isTlMessage, TL_MESSAGES } from '../shared/messages';
import { disableSite, enableSite, getSiteState, refreshBadgeForActiveTab } from './actions';

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  // 未知消息一律忽略（不抛错、不打印堆栈）
  if (!isTlMessage(message)) {
    return false;
  }

  switch (message.type) {
    case TL_MESSAGES.GET_SITE_STATE: {
      const { origin } = message.payload;
      void getSiteState(origin)
        .then((state) => {
          sendResponse(state);
        })
        .catch((error: unknown) => {
          console.error('[TimeLens] 查询站点状态失败', error);
          sendResponse({ enabled: false, origin });
        });
      return true;
    }

    case TL_MESSAGES.ENABLE_SITE: {
      const { origin, tabId } = message.payload;
      void enableSite(origin, tabId)
        .then((result) => {
          sendResponse(result);
        })
        .catch((error: unknown) => {
          console.error('[TimeLens] 启用站点失败', error);
          sendResponse({ ok: false, error: '启用失败：未知错误，请重试' });
        });
      return true;
    }

    case TL_MESSAGES.DISABLE_SITE: {
      const { origin } = message.payload;
      void disableSite(origin)
        .then((result) => {
          sendResponse(result);
        })
        .catch((error: unknown) => {
          console.error('[TimeLens] 停用站点失败', error);
          sendResponse({ ok: false, error: '停用失败：未知错误，请重试' });
        });
      return true;
    }

    default:
      return false;
  }
});

/** 切换标签页时按当前标签页重算徽标（US4 场景 2）。 */
chrome.tabs.onActivated.addListener(() => {
  void refreshBadgeForActiveTab();
});

/** 标签页导航或加载完成时重算徽标。 */
chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
  if (changeInfo.url || changeInfo.status === 'complete') {
    void refreshBadgeForActiveTab();
  }
});
