/**
 * 内容脚本入口 —— 只在用户主动授权的站点上注入。
 *
 * 职责串联：检测 → 解析 → 渲染 → 计时 → 变更监听 → 拖拽。
 *
 * 三条硬性约束：
 *
 * 1. **配置直接读 `chrome.storage.local`**（content script 默认可读），
 *    MUST NOT 经消息通道 —— 省一次往返，保证 100ms 弹窗预算（SC-001）。
 * 2. **不引入 React**：内容脚本要零运行时依赖、控体积与内存。
 * 3. **同一时刻只有 1 个弹窗**：新识别结果直接替换旧弹窗。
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
import { startDetector } from './detector';
import { enableDrag } from './popup-drag';
import type { DragController } from './popup-drag';
import { buildZoneRows, shouldRefreshOnChange } from './popup-content';
import { createPopupHost, removePopupHost } from './popup-host';
import type { PopupHost } from './popup-host';
import { positionPopup, renderZoneRows } from './popup-render';
import type { ZoneRow } from './popup-render';

/** 当前弹窗的全部运行时状态。 */
interface ActivePopup {
  host: PopupHost;
  drag: DragController;
  stopAutoDismiss: () => void;
  /** 生成各时区行（配置变化后用它就地刷新）。 */
  render: () => void;
}

let active: ActivePopup | null = null;
/** 已启用的站点被停用后置位，用于静默停止一切工作。 */
let disabled = false;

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
 */
function buildRows(formatId: DateTimeFormatId): ZoneRow[] {
  return buildZoneRows(settings.timezones, formatId, Date.now());
}

/** 关闭并销毁当前弹窗（所有关闭路径都走这里）。 */
function destroyPopup(): void {
  if (!active) {
    return;
  }
  const current = active;
  active = null;
  current.stopAutoDismiss();
  current.drag.destroy();
  removePopupHost(current.host.host);
}

/** 显示弹窗。 */
function showPopup(anchor: Text | null, rect: DOMRect): void {
  destroyPopup();

  const host = createPopupHost();

  // 把样式注入影子根内：Shadow DOM 内外样式互不可见
  const style = document.createElement('style');
  style.textContent = cssText;
  host.shadow.appendChild(style);

  // 显示格式在**弹窗创建时定格**（spec.md US5 场景 4：已有弹窗不受格式变更影响）。
  // 时区列表则是活的 —— 增删时区会即时反映到已打开的弹窗上。
  const formatId = settings.formatId;

  const render = (): void => {
    renderZoneRows(host.panel, buildRows(formatId));
  };
  render();

  positionPopup(host.panel, rect);

  const drag = enableDrag(host.panel);

  const stopAutoDismiss = startAutoDismiss({
    host: host.host,
    anchor,
    initialRect: rect,
    autoDismissMs: settings.autoDismissMs,
    hasDragged: () => drag.moved,
    onDismiss: destroyPopup,
  });

  active = { host, drag, stopAutoDismiss, render };
}

/* ------------------------------------------------------------------ *
 * 启动
 * ------------------------------------------------------------------ */

void (async () => {
  await loadSettings();

  if (disabled) {
    return;
  }

  startDetector((result) => {
    if (disabled) {
      return;
    }
    showPopup(result.anchor, result.rect);
  });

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
