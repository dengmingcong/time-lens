/**
 * 内容脚本入口 —— Plasmo 文件约定（`src/contents/timelens.ts`）。
 *
 * ⚠️ 文件名 MUST 是 **`.ts`（非 `.tsx`）** —— 实测证明 `.tsx` 内容脚本会被
 * Plasmo **自动包装成 Content Script UI**：`createRoot(document.documentElement)`
 * 把入口的 `default` export 渲进**页面 DOM**，且那个影子根是 `mode: 'open'`
 * —— 与 FR-034（唯一的 shadow root 挂载点）、FR-038（隔离）直接冲突
 * （research.md D5，005 Q23）。
 * → React 组件另放 `src/content/overlay/*.tsx`，入口**手动** `createRoot(shadowRoot)`。
 *
 * 五条硬性约束：
 *
 * 1. **默认全站启用** —— 清单**声明式**注入；启动前 MUST 先读拒绝清单，
 *    被关闭则**静默**不激活（MUST NOT 显示任何 UI）。
 * 2. `config` 是**构建期 AST 静态解析** —— MUST NOT 依赖 `matches` 做运行时
 *    条件化；运行时判定放在脚本内部。
 * 3. **显式管理 React 运行时**：入口 MUST 显式 `import` React / ReactDOM，
 *    并在浮层销毁时 `root.unmount()` —— MUST NOT 留下孤儿节点（FR-039 / V15）。
 * 4. **同一时刻只有 1 个弹窗**：新识别结果直接替换旧弹窗（多浮层见 Phase 6）。
 * 5. **固定状态是运行时内存态** —— MUST NOT 写入 `chrome.storage`。
 */

import type { PlasmoCSConfig } from 'plasmo';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import cssText from 'data-text:../content/overlay/overlay-tokens.css';

import { getAutoDismissMs, getTimezones, onStorageChanged } from '../shared/storage';
import { getDateTimeFormats } from '../shared/format-storage';
import { getSelectedFormatId } from '../shared/selected-format-storage';
import { isSiteEnabled } from '../shared/site-storage';
import { isTlMessage, TL_MESSAGES } from '../shared/messages';
import { startAutoDismiss } from '../content/auto-dismiss';
import type { AutoDismissController } from '../content/auto-dismiss';
import { startDetector } from '../content/detector';
import type { DetectorController } from '../content/detector';
import { buildZoneRows, shouldRefreshOnChange } from '../content/popup-content';
import { createPopupHost, removePopupHost } from '../content/popup-host';
import type { PopupHost } from '../content/popup-host';
import { positionPopup } from '../content/popup-render';
import type { ZoneRow } from '../content/popup-render';
import {
  buildCopyText,
  DETECTOR_SUPPRESSION_MS,
  writeToClipboard,
} from '../content/popup-actions';
import { OverlayRoot } from '../content/overlay/OverlayRoot';
import { applyOverlayStyles } from '../content/overlay/overlay-styles';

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
  /** React 根 —— 销毁时 MUST `unmount()`（FR-039 / V15）。 */
  root: Root;
  /** 自动消失控制器（承载「固定」状态）。 */
  autoDismiss: AutoDismissController;
  /** 重算各时区行并重绘（配置变化后用它就地刷新）。 */
  render: () => void;
}

let active: ActivePopup | null = null;
/** 站点被关闭后置位，用于静默停止一切工作。 */
let disabled = false;
/** 检测器控制器（供浮层抑制检测器用）。 */
let detector: DetectorController | null = null;
/** 当前页面自身的 origin（用于判定站点是否被关闭）。 */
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
 * 显示格式取「**全局选中的那个**」，没有则取列表首项 —— 与主页的行为一致
 * （FR-048：格式是全局设置，不按站点分别记）。
 */
async function loadSettings(): Promise<void> {
  const [timezones, formats, autoDismissMs] = await Promise.all([
    getTimezones(),
    getDateTimeFormats(),
    getAutoDismissMs(),
  ]);

  const selectedId = await getSelectedFormatId(formats.map((item) => item.id));
  const selected = formats.find((item) => item.id === selectedId);
  const pattern = selected?.pattern ?? formats[0]?.pattern ?? 'YYYY-MM-DD HH:mm:ss';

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
  // MUST 先卸载 React 根 —— 否则影子根里会留下孤儿节点（FR-039 / V15 / O5）
  current.root.unmount();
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
  // ⚠️ MUST 走 `adoptedStyleSheets` —— `<style>` 元素会被**页面的 CSP** 挡掉
  //   （实测：严格 CSP 的站点上浮层完全没有样式）→ 见 overlay-styles.ts
  applyOverlayStyles(host.shadow, cssText);

  // React 的挂载点（在影子根内 —— MUST NOT 挂到页面 DOM）
  const mount = document.createElement('div');
  host.shadow.appendChild(mount);

  // 显示格式在**弹窗创建时定格**（spec.md US5 场景 4：已有弹窗不受格式变更影响）。
  // 时区列表则是活的 —— 增删时区会即时反映到已打开的弹窗上。
  const pattern = settings.pattern;

  /** 最近一次渲染的行数据 —— 复制内容 MUST 取自这里，MUST NOT 重新计算。 */
  let rows: ZoneRow[] = [];
  /** 固定状态（与 `autoDismiss.pinned` 同步）。 */
  let pinned = false;
  /** 拖拽控制器 —— 由 React 面板挂载后回传。 */
  let drag: { readonly moved: boolean } | null = null;

  const autoDismiss = startAutoDismiss({
    host: host.host,
    anchor,
    initialRect: rect,
    autoDismissMs: settings.autoDismissMs,
    hasDragged: () => drag?.moved ?? false,
    onDismiss: destroyPopup,
  });

  const root = createRoot(mount);

  /** 重绘 React 树（行或固定状态变化时）。 */
  const paint = (): void => {
    root.render(
      createElement(OverlayRoot, {
        rows,
        pinned,
        onPin: () => {
          pinned = true;
          autoDismiss.setPinned(true);
          paint();
        },
        onUnpin: () => {
          pinned = false;
          autoDismiss.setPinned(false);
          paint();
        },
        onClose: () => destroyPopup(),
        onCopy: (row: ZoneRow) =>
          writeToClipboard(buildCopyText(row), {
            onFallback: () => detector?.suppress(DETECTOR_SUPPRESSION_MS),
          }),
        onPanelReady: (panel: HTMLElement, controller) => {
          drag = controller;
          // 面板内容已完整（行 + 按钮）—— 此时定位才不会算错高度
          positionPopup(panel, rect);
        },
      }),
    );
  };

  /** 重算各时区行并重绘。 */
  const refreshRows = (): void => {
    rows = buildRows(pattern, epochMs);
    paint();
  };

  refreshRows();

  active = { host, root, autoDismiss, render: refreshRows };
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
   *    那个 return **之后**，被关闭的页面将永远收不到「站点已重新启用」的消息 ——
   *    用户在弹窗里重新开启站点后，当前页面仍不会恢复，直到手动刷新（实测复现）。
   *    因此监听器 MUST 在任何提前 return **之前**注册。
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
