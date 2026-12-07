/**
 * 时间戳检测：把「用户选中了什么」转成「识别出的时间戳」。
 *
 * 决策依据：research.md D9（Chrome 158 + CDP 真实鼠标序列实测）。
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

/**
 * 启动检测。
 *
 * @param onDetect 识别成功时的回调
 * @returns 停止检测的函数
 */
export function startDetector(onDetect: (result: DetectionResult) => void): () => void {
  let lastText: string | null = null;
  let lastAnchor: Text | null = null;
  let lastAt = 0;

  const tryDetect = (): void => {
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

  const onMouseUp = (): void => {
    tryDetect();
  };

  const onSelectionChange = (): void => {
    tryDetect();
  };

  document.addEventListener('mouseup', onMouseUp, true);
  document.addEventListener('selectionchange', onSelectionChange);

  return () => {
    document.removeEventListener('mouseup', onMouseUp, true);
    document.removeEventListener('selectionchange', onSelectionChange);
  };
}
