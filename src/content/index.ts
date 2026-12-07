/**
 * 内容脚本入口 —— 只在用户主动授权的站点上注入。
 *
 * 职责串联：检测 → 解析 → 渲染 → 计时 → 变更监听 → 拖拽 → 操作按钮。
 *
 * 四条硬性约束：
 *
 * 1. **配置直接读 `chrome.storage.local`**（content script 默认可读），
 *    MUST NOT 经消息通道 —— 省一次往返，保证 100ms 弹窗预算（SC-001）。
 * 2. **不引入 React**：内容脚本要零运行时依赖、控体积与内存。
 * 3. **同一时刻只有 1 个弹窗**：新识别结果直接替换旧弹窗。
 * 4. **固定状态是运行时内存态** —— MUST NOT 写入 `chrome.storage`：
 *    固定的是「这一次查看」，不是「这个站点」（contracts/popup-actions.md §3.4）。
 */

import './content.css';
import cssText from './content.css?inline';

import {
  getAutoDismissMs,
  getDateTimeFormat,
  getTimezones,
  onStorageChanged,
} from '../shared/storage';
import { isTlMessage, TL_MESSAGES } from '../shared/messages';
import type { DateTimeFormatId } from '../shared/types';
import { startAutoDismiss } from './auto-dismiss';
import type { AutoDismissController } from './auto-dismiss';
import { startDetector } from './detector';
import type { DetectorController } from './detector';
import { enableDrag } from './popup-drag';
import type { DragController } from './popup-drag';
import { buildZoneRows, shouldRefreshOnChange } from './popup-content';
import { createPopupHost, removePopupHost } from './popup-host';
import type { PopupHost } from './popup-host';
import { positionPopup, renderZoneRows } from './popup-render';
import type { ZoneRow } from './popup-render';
import { createPopupActions } from './popup-actions';
import type { PopupActionsController } from './popup-actions';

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
/** 已启用的站点被停用后置位，用于静默停止一切工作。 */
let disabled = false;
/** 检测器控制器（供弹窗抑制检测器用）。 */
let detector: DetectorController | null = null;

/** 当前生效的配置。 */
interface Settings {
  timezones: { id: string }[];
  formatId: DateTimeFormatId;
  autoDismissMs: number;
}

let settings: Settings = { timezones: [], formatId: 'iso', autoDismissMs: 5000 };

/** 读取配置（直接读 `chrome.storage.local`）。 */
async function loadSettings(): Promise<void> {
  const [timezones, formatId, autoDismissMs] = await Promise.all([
    getTimezones(),
    getDateTimeFormat(),
    getAutoDismissMs(),
  ]);
  settings = { timezones, formatId, autoDismissMs };
}

/**
 * 生成弹窗各行。
 *
 * @param formatId 显示格式 —— 由调用方在**弹窗创建时**定格传入
 *   （spec.md US5 场景 4：已有弹窗不受格式变更影响）。
 * @param epochMs  被识别出的时间戳时刻（Unix 毫秒）。
 *
 * ⚠️ MUST 传入**被识别的时间戳**的时刻，MUST NOT 用 `Date.now()` ——
 * 弹窗显示的必须是用户选中的那个时间戳的本地时间，而不是「当前时间」。
 */
function buildRows(formatId: DateTimeFormatId, epochMs: number): ZoneRow[] {
  return buildZoneRows(settings.timezones, formatId, epochMs);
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
  const formatId = settings.formatId;

  /** 最近一次渲染的行数据 —— 复制内容 MUST 取自这里，MUST NOT 重新计算。 */
  let rows: ZoneRow[] = [];
  /** 操作按钮行控制器（首次渲染时尚未创建）。 */
  let actions: PopupActionsController | null = null;

  const render = (): void => {
    rows = buildRows(formatId, epochMs);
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

void (async () => {
  await loadSettings();

  if (disabled) {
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

  /**
   * 配置变化 → 就地刷新已打开的弹窗。
   *
   * 只有**时区列表**变化才刷新：
   * - 时区列表：增删时区应即时反映到已打开的弹窗上（US2）。
   * - 显示格式：在弹窗创建时已定格，已打开的弹窗**不受**格式变更影响
   *   （spec.md US5 场景 4）；新弹窗一律使用最新值。
   * - 自动消失时长：计时器在弹窗创建时启动，已打开的弹窗**不受**影响。
   */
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

  // 站点被停用 → 移除弹窗并解绑监听器，进入静默状态直到页面刷新
  chrome.runtime.onMessage.addListener((message: unknown) => {
    if (!isTlMessage(message) || message.type !== TL_MESSAGES.SITE_DISABLED) {
      return;
    }
    disabled = true;
    destroyPopup();
  });
})();
