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
import { clearBadge, disableSite, enableSite, getSiteState } from './background/actions';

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

/**
 * 扩展安装 / 更新后清一次徽标。
 *
 * 工具栏图标上曾经有一个绿色 `ON` 徽标（表示「本页已启用」）。现在站点状态
 * 由**弹窗里的开关**表达，图标 MUST NOT 再带徽标 ——
 * 而 `chrome.action.setBadgeText` 是**持久化**的，不清就会一直留在旧用户的图标上。
 */
chrome.runtime.onInstalled.addListener(() => {
  void clearBadge();
});
