/**
 * 内容脚本入口 —— Plasmo 文件约定（`src/contents/timelens.ts`）。
 *
 * ⚠️ 文件名 MUST 是 **`.ts`（非 `.tsx`）** —— Plasmo 只为 `.tsx` 内容脚本打包
 * React 运行时；`.ts` 天然满足「内容脚本零 React / 零 UI 库」的分层约束
 * （决策 D14）。
 *
 * 五条硬性约束：
 *
 * 1. **默认全站启用** —— 清单**声明式**注入；启动前 MUST 先读拒绝清单，
 *    被关闭则**静默**不激活（MUST NOT 显示任何 UI）。
 * 2. `config` 是**构建期 AST 静态解析** —— MUST NOT 依赖 `matches` 做运行时
 *    条件化；运行时判定放在脚本内部。
 * 3. **不引入 React**：内容脚本要零运行时依赖、控体积与内存。
 * 4. **同一时刻只有 1 个弹窗**：新识别结果直接替换旧弹窗。
 * 5. **固定状态是运行时内存态** —— MUST NOT 写入 `chrome.storage`。
 */

import type { PlasmoCSConfig } from 'plasmo';
import '../content/content.css';
import cssText from 'data-text:../content/content.css';

import { getAutoDismissMs, getTimezones, onStorageChanged } from '../shared/storage';
import { getDateTimeFormats } from '../shared/format-storage';
import { getSiteFormatId } from '../shared/site-format-storage';
import { isSiteEnabled } from '../shared/site-storage';
import { isTlMessage, TL_MESSAGES } from '../shared/messages';
import { startAutoDismiss } from '../content/auto-dismiss';
import type { AutoDismissController } from '../content/auto-dismiss';
import { startDetector } from '../content/detector';
import type { DetectorController } from '../content/detector';
import { enableDrag } from '../content/popup-drag';
import type { DragController } from '../content/popup-drag';
import { buildZoneRows, shouldRefreshOnChange } from '../content/popup-content';
import { createPopupHost, removePopupHost } from '../content/popup-host';
import type { PopupHost } from '../content/popup-host';
import { positionPopup, renderZoneRows } from '../content/popup-render';
import type { ZoneRow } from '../content/popup-render';
import { createPopupActions } from '../content/popup-actions';
import type { PopupActionsController } from '../content/popup-actions';

/** Plasmo 的内容脚本配置 —— `matches` 与清单的 `host_permissions` 保持一致。 */
export const config: PlasmoCSConfig = {
  matches: ['http://*/*', 'https://*/*'],
  // Chrome 应用商店是 `https:` 源 —— MUST 显式排除（契约约束 6-a）。
  // `chrome://` 与 PDF 查看器（`chrome-extension://`）天然不注入，无需额外排除。
  exclude_matches: ['*://*/*chromewebstore.google.com/*', '*://*/*chrome.google.com/webstore*'],
  run_at: 'document_idle',
};

/** 当前弹窗的全部运行时状态。 */
interface ActivePopup {
  host: PopupHost;
  drag: DragController;
  /** 自动消失控制器（承载「固定」状态）。 */
  autoDismiss: AutoDismissController;
  /** 操作按钮行。 */
  actions: PopupActionsController;
  /** 生成各时区行（配置变化后用它就地刷新）。 */
  render: () => void;
}

let active: ActivePopup | null = null;
/** 站点被关闭后置位，用于静默停止一切工作。 */
let disabled = false;
/** 检测器控制器（供弹窗抑制检测器用）。 */
let detector: DetectorController | null = null;
/** 当前页面自身的 origin（用于读取「按站点记住的格式」）。 */
const pageOrigin = (() => {
  try {
    const { protocol, origin } = window.location;
    if (protocol !== 'http:' && protocol !== 'https:') {
      return null;
    }
    return origin;
  } catch {
    return null;
  }
})();

/** 当前生效的配置。 */
interface Settings {
  timezones: { id: string }[];
  /** 显示格式串（在**弹窗创建时**定格）。 */
  pattern: string;
  autoDismissMs: number;
}

let settings: Settings = {
  timezones: [],
  pattern: 'YYYY-MM-DD HH:mm:ss',
  autoDismissMs: 5000,
};

/**
 * 读取配置（直接读 `chrome.storage.local`）。
 *
 * 显示格式优先取「**当前站点**记住的那一条」，没有则取列表首项 —— 与主页的
 * 行为一致（FR-048）。
 */
async function loadSettings(): Promise<void> {
  const [timezones, formats, autoDismissMs] = await Promise.all([
    getTimezones(),
    getDateTimeFormats(),
    getAutoDismissMs(),
  ]);

  let pattern = formats[0]?.pattern ?? 'YYYY-MM-DD HH:mm:ss';
  if (pageOrigin) {
    const rememberedId = await getSiteFormatId(
      pageOrigin,
      formats.map((item) => item.id),
    );
    const remembered = formats.find((item) => item.id === rememberedId);
    if (remembered) {
      pattern = remembered.pattern;
    }
  }

  settings = { timezones, pattern, autoDismissMs };
}

/**
 * 生成弹窗各行。
 *
 * @param pattern 显示格式 —— 由调用方在**弹窗创建时**定格传入
 *   （spec.md US5 场景 4：已有弹窗不受格式变更影响）。
 * @param epochMs 被识别出的时间戳时刻（Unix 毫秒）。
 */
function buildRows(pattern: string, epochMs: number): ZoneRow[] {
  return buildZoneRows(settings.timezones, pattern, epochMs);
}

/** 关闭并销毁当前弹窗（所有关闭路径都走这里）。 */
function destroyPopup(): void {
  if (!active) {
    return;
  }
  const current = active;
  active = null;
  current.autoDismiss.stop();
  current.actions.destroy();
  current.drag.destroy();
  removePopupHost(current.host.host);
}

/**
 * 显示弹窗。
 *
 * @param epochMs 被识别出的时间戳时刻（Unix 毫秒）—— 弹窗 MUST 显示**它**的
 *   本地时间，MUST NOT 显示「当前时间」。
 */
function showPopup(epochMs: number, anchor: Text | null, rect: DOMRect): void {
  destroyPopup();

  const host = createPopupHost();

  // 把样式注入影子根内：Shadow DOM 内外样式互不可见
  const style = document.createElement('style');
  style.textContent = cssText;
  host.shadow.appendChild(style);

  // 显示格式在**弹窗创建时定格**（spec.md US5 场景 4：已有弹窗不受格式变更影响）。
  // 时区列表则是活的 —— 增删时区会即时反映到已打开的弹窗上。
  const pattern = settings.pattern;

  /** 最近一次渲染的行数据 —— 复制内容 MUST 取自这里，MUST NOT 重新计算。 */
  let rows: ZoneRow[] = [];
  /** 操作按钮行控制器（首次渲染时尚未创建）。 */
  let actions: PopupActionsController | null = null;

  const render = (): void => {
    rows = buildRows(pattern, epochMs);
    renderZoneRows(host.panel, rows);
    // 渲染会清空面板 —— 按钮行 MUST 重新保持在各时区行之后
    if (actions) {
      host.panel.appendChild(actions.element);
    }
  };
  render();

  const drag = enableDrag(host.panel);

  const autoDismiss = startAutoDismiss({
    host: host.host,
    anchor,
    initialRect: rect,
    autoDismissMs: settings.autoDismissMs,
    hasDragged: () => drag.moved,
    onDismiss: destroyPopup,
  });

  actions = createPopupActions({
    container: host.panel,
    getPrimaryRow: () => {
      const primary = rows[0];
      return primary
        ? {
            dateTimeText: primary.dateTimeText,
            offsetText: primary.offsetText,
            timezoneId: primary.timezoneId,
          }
        : null;
    },
    isPinned: () => autoDismiss.pinned,
    onPinnedChange: (pinned) => autoDismiss.setPinned(pinned),
    onClose: destroyPopup,
    onSuppressDetection: (durationMs) => detector?.suppress(durationMs),
  });
  host.panel.appendChild(actions.element);

  // 面板内容已完整（行 + 按钮行）—— 此时定位才不会算错高度
  positionPopup(host.panel, rect);

  active = { host, drag, autoDismiss, actions, render };
}

/* ------------------------------------------------------------------ *
 * 启动
 * ------------------------------------------------------------------ */

/** 启动探测器（幂等）。 */
function startDetection(): void {
  if (detector || disabled) {
    return;
  }

  detector = startDetector(
    (result) => {
      if (disabled) {
        return;
      }
      // MUST 把**识别出的时间戳时刻**传给弹窗 —— 弹窗显示的是被选中的那个
      // 时间戳的本地时间，不是「当前时间」。
      showPopup(result.parsed.epochMs, result.anchor, result.rect);
    },
    {
      // 检测器 MUST 持有当前弹窗宿主的引用 —— 用于排除来自弹窗的事件
      getPopupHost: () => active?.host.host ?? null,
    },
  );
}

/** 停止探测器（幂等）。 */
function stopDetection(): void {
  detector?.stop();
  detector = null;
}

/** 是否已订阅存储变更（只订阅一次）。 */
let storageSubscribed = false;

/**
 * 订阅配置变化（幂等）。
 *
 * 只有**时区列表**变化才刷新已打开的浮层：
 * - 时区列表：增删时区应即时反映到已打开的浮层上（US2）。
 * - 显示格式：在浮层创建时已定格，已打开的浮层**不受**格式变更影响
 *   （spec.md US5 场景 4）；新浮层一律使用最新值。
 * - 自动消失时长：计时器在浮层创建时启动，已打开的浮层**不受**影响。
 */
function subscribeStorageChanges(): void {
  if (storageSubscribed) {
    return;
  }
  storageSubscribed = true;

  onStorageChanged((changes) => {
    void (async () => {
      await loadSettings();
      if (!active) {
        return;
      }
      if (!shouldRefreshOnChange(changes)) {
        return;
      }
      active.render();
    })();
  });
}

/**
 * 激活探测器（幂等）—— 站点被重新启用时调用。
 *
 * MUST 先把配置读进来：站点被关闭期间配置可能已变化。
 */
async function activate(): Promise<void> {
  if (disabled) {
    return;
  }
  await loadSettings();
  subscribeStorageChanges();
  startDetection();
}

void (async () => {
  /**
   * ① 消息监听 MUST **最先**注册。
   *
   * ⚠️ 站点在加载时就被关闭 → 脚本会提前 return（静默不激活）。若监听器注册在
   * 那个 return **之后**，被关闭的页面将永远收不到「站点已重新启用」的消息 ——
   * 用户在弹窗里重新开启站点后，当前页面仍不会恢复，直到手动刷新（实测复现）。
   * 因此监听器 MUST 在任何提前 return **之前**注册。
   */
  chrome.runtime.onMessage.addListener((message: unknown) => {
    if (!isTlMessage(message)) {
      return;
    }

    // 站点被关闭 → 立即停止探测器与浮层，进入静默状态
    if (message.type === TL_MESSAGES.SITE_DISABLED) {
      disabled = true;
      stopDetection();
      destroyPopup();
      return;
    }

    // 站点被重新启用 → 重新读取拒绝清单，若不再被关闭则恢复探测器
    if (message.type === TL_MESSAGES.SETTINGS_UPDATED) {
      void (async () => {
        if (!pageOrigin) {
          return;
        }
        try {
          if (await isSiteEnabled(pageOrigin)) {
            disabled = false;
            await activate();
          }
        } catch (error) {
          console.warn('[TimeLens] Failed to re-check the disabled site list', error);
        }
      })();
    }
  });

  // ② 再读拒绝清单 —— 被关闭则**静默**不激活（MUST NOT 显示任何 UI）
  if (pageOrigin) {
    try {
      if (!(await isSiteEnabled(pageOrigin))) {
        disabled = true;
      }
    } catch (error) {
      console.warn('[TimeLens] Failed to read the disabled site list', error);
    }
  }

  if (disabled) {
    return;
  }

  await activate();
})();
