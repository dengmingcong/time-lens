/**
 * 时间戳检测：把「用户选中了什么」转成「识别出的时间戳」。
 *
 * 决策依据：research.md D9（Chrome 158 + CDP 真实鼠标序列实测）；
 * 契约：contracts/popup-actions.md §2.3 与 §4.2。
 *
 * 触发策略：
 * - **主触发器**：`mouseup`（**捕获阶段**，挂在 `document` 上）—— 单个处理器同时
 *   覆盖双击（mouseup 时选区已就绪）与拖选（mouseup 时选区也是完整的）。
 * - **补充触发器**：`selectionchange` —— 覆盖键盘选区（Shift+方向键）。
 *
 * 静默失败（FR-012）：识别不出合法时间戳时**完全静默** —— 不创建 DOM、不发消息、
 * 不输出 `console.error`。
 *
 * ⚠️ 不移动 caret、不清空选区 —— 双击后浏览器已把选区放在被点击的词上，
 * 扩展不应再动它。
 *
 * 两条 v0.2.0 新增的排除规则：
 *
 * 1. **排除来自浮层宿主的事件** —— 点击浮层内的「复制」按钮会在宿主页上产生
 *    `mouseup` → 触发一次新的识别 → 旧浮层被销毁 → 复制行为丢失。
 *    MUST 用 `event.composedPath()` 判断（MUST NOT 用 `event.target` ——
 *    `mode: 'closed'` 的 Shadow DOM 会把 target 重定向到宿主元素）。
 *    ⚠️ 005 US4：多浮层下 MUST 排除**全部**宿主（SC-025）。
 * 2. **抑制窗口** —— 剪贴板回退路径会创建临时选区，MUST 在该窗口内忽略事件。
 */

import { extractCandidateText, parseTimestamp } from '../lib/timestamp';
import type { ParsedTimestamp } from '../shared/types';

/** 一次识别结果。 */
export interface DetectionResult {
  /** 识别出的时间戳。 */
  parsed: ParsedTimestamp;
  /** 选区起点的 Text 节点（**强引用**，后续判定只看这份引用）。 */
  anchor: Text | null;
  /** 选区的视口矩形。 */
  rect: DOMRect;
}

/**
 * 抑制同一选区在 `mouseup` 与 `selectionchange` 之间的重复触发的窗口（毫秒）。
 *
 * 实测双击时 `selectionchange` 晚于 `mouseup`，若不去重会重复弹出。
 */
const DUPLICATE_WINDOW_MS = 500;

/** 检测器的配置。 */
export interface DetectorOptions {
  /**
   * 当前**全部**浮层宿主的引用（无浮层时 MUST 返回**空数组**）。
   *
   * MUST 持有引用而非每次按 ID 查询 —— 检测器需要据此排除来自浮层的事件。
   *
   * ⚠️ 005 US4：多浮层下 MUST 返回**全部**宿主（SC-025）—— 点第 2 个浮层
   *   MUST NOT 被误判为「一次新选择」而冒出第 6 个浮层。
   */
  getPopupHosts: () => HTMLElement[];
}

/** 检测器的控制器。 */
export interface DetectorController {
  /** 停止检测（解绑监听器）。 */
  stop(): void;
  /**
   * 开启抑制窗口（毫秒）—— 窗口内的 `mouseup` / `selectionchange` 一律忽略。
   *
   * 用于剪贴板回退路径创建临时选区的瞬间，避免误识别。
   */
  suppress(durationMs: number): void;
}

/**
 * 启动检测。
 *
 * @param onDetect 识别成功时的回调
 * @param options  检测器的配置
 * @returns 控制器
 */
export function startDetector(
  onDetect: (result: DetectionResult) => void,
  options: DetectorOptions = { getPopupHosts: () => [] },
): DetectorController {
  let lastText: string | null = null;
  let lastAnchor: Text | null = null;
  let lastAt = 0;

  /** 抑制窗口的截止时刻（Unix 毫秒）。 */
  let suppressedUntil = 0;

  const isSuppressed = (): boolean => Date.now() < suppressedUntil;

  /** 事件是否来自浮层宿主（MUST 用 `composedPath()`）。 */
  const isFromPopup = (event: Event): boolean => {
    const hosts = options.getPopupHosts();
    if (hosts.length === 0) {
      // 无浮层 → 视为「非来自浮层」
      return false;
    }
    // ⚠️ `composedPath()` 只取一次 —— 逐个宿主调用会重复构造整条路径
    const path = event.composedPath();
    return hosts.some((host) => path.includes(host));
  };

  const tryDetect = (event: Event): void => {
    if (isSuppressed()) {
      return;
    }

    if (isFromPopup(event)) {
      // 来自弹窗内部的事件（按钮点击等）MUST NOT 触发新的识别
      return;
    }

    const selection = window.getSelection();
    const text = extractCandidateText(selection);
    if (!text) {
      return;
    }

    const parsed = parseTimestamp(text);
    if (!parsed) {
      // 静默失败：不创建 DOM、不发消息、不打日志
      return;
    }

    const anchor = selection ? resolveAnchorText(selection) : null;

    const now = Date.now();
    if (text === lastText && anchor === lastAnchor && now - lastAt < DUPLICATE_WINDOW_MS) {
      // 同一选区的重复触发（mouseup 之后的 selectionchange）
      return;
    }
    lastText = text;
    lastAnchor = anchor;
    lastAt = now;

    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    const rect = range?.getBoundingClientRect();

    onDetect({
      parsed,
      anchor,
      rect: rect ?? new DOMRect(window.innerWidth / 2, window.innerHeight / 2, 0, 0),
    });
  };

  const onMouseUp = (event: Event): void => {
    tryDetect(event);
  };

  const onSelectionChange = (event: Event): void => {
    tryDetect(event);
  };

  document.addEventListener('mouseup', onMouseUp, true);
  document.addEventListener('selectionchange', onSelectionChange);

  return {
    stop(): void {
      document.removeEventListener('mouseup', onMouseUp, true);
      document.removeEventListener('selectionchange', onSelectionChange);
    },
    suppress(durationMs: number): void {
      suppressedUntil = Math.max(suppressedUntil, Date.now() + durationMs);
    },
  };
}

/**
 * 取出选区起点的 Text 节点。
 *
 * ⚠️ 必须在**识别的那一刻**读取并强引用：之后浏览器的实时 Range 可能把
 * `startContainer` 重定向到祖先节点（实测删除后由 `#text` 变为 `BODY`），
 * 判定存活只能靠这份捕获下来的引用（`isConnected` 实测可靠）。
 */
function resolveAnchorText(selection: Selection): Text | null {
  const node = selection.anchorNode;
  if (!node) {
    return null;
  }
  if (node.nodeType === Node.TEXT_NODE) {
    return node as Text;
  }
  if (node.nodeType === Node.ELEMENT_NODE) {
    const first = (node as Element).firstChild;
    if (first && first.nodeType === Node.TEXT_NODE) {
      return first as Text;
    }
  }
  return null;
}
