/**
 * 浮层拖拽（Pointer Events）。
 *
 * 决策依据：research.md D12。
 *
 * ⚠️ **调用方已变**（005 US3）：面板由 React 渲染 → `OverlayPanel` 在挂载时
 *   调用 `enableDrag(panel)`，并把控制器回传给入口（定位 + 「用户拖过」判定）。
 *   本模块的**逻辑零改动**（FR-032：行为不变）。
 *
 * 要点：
 * 1. 用 Pointer Events 而非 Mouse Events —— 统一鼠标/触控/笔；
 *    `setPointerCapture` 保证指针移出面板时仍能收到事件。
 * 2. `pointerdown` 上 `preventDefault()` + 面板 `user-select: none` → 拖拽时不会在
 *    页面上拉出选区（否则会与检测路径互相触发）。
 * 3. 4px 阈值区分「拖拽」与「点击」。
 * 4. 记录抓取偏移，避免面板「跳到指针位置」。
 * 5. 只移动影子根内的面板（`transform: translate()`），宿主保持不动。
 */

import { clampToViewport } from './popup-render';

/** 判定为拖拽的最小位移（像素）。 */
const DRAG_THRESHOLD = 4;

/**
 * 面板内**可交互元素**的选择器。
 *
 * ⚠️ 它们的 `pointerdown` MUST NOT 启动拖拽 —— 拖拽处理器会
 *   `setPointerCapture()`，而**一旦捕获，后续的 `click` 会被重定向到捕获元素**
 *   （面板）→ 按钮永远收不到 click。
 *
 * ⚠️ **为什么 MUST 在「拖拽这一侧」排除，而不是让按钮 `stopPropagation()`**：
 *   React 的事件是**委托**的 —— 监听器挂在 **React 根容器**上，而根容器是面板的
 *   **祖先** → React 的 `onPointerDown` 处理器**跑得比面板的原生监听器更晚**
 *   → 在 React 里 `stopPropagation()` **追不上**（实测：点「固定」按钮毫无反应，
 *   click 被面板吃掉，浮层也不会被固定）。
 */
const INTERACTIVE_SELECTOR =
  'button, a, input, textarea, select, [role="button"], [role="link"], [contenteditable="true"]';

/** 拖拽控制器。 */
export interface DragController {
  /** 用户是否真正拖动过（拖动后不再因锚点位移而关闭弹窗）。 */
  readonly moved: boolean;
  /** 解除全部监听。 */
  destroy(): void;
}

/**
 * 为面板启用拖拽。
 */
export function enableDrag(panel: HTMLElement): DragController {
  let dragging = false;
  let moved = false;
  let pointerId: number | null = null;
  let grabX = 0;
  let grabY = 0;

  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) {
      return;
    }

    // 可交互元素上的按下**不启动拖拽** —— 否则 pointer capture 会把它的 click 吃掉
    const target = event.target;
    if (target instanceof Element && target.closest(INTERACTIVE_SELECTOR)) {
      return;
    }

    // 阻止页面开始选区/文本拖拽
    event.preventDefault();

    const rect = panel.getBoundingClientRect();
    grabX = event.clientX - rect.left;
    grabY = event.clientY - rect.top;

    pointerId = event.pointerId;
    dragging = true;
    moved = false;

    try {
      panel.setPointerCapture(event.pointerId);
    } catch {
      // 某些环境下捕获失败时降级为普通拖拽
    }
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!dragging || event.pointerId !== pointerId) {
      return;
    }

    const left = event.clientX - grabX;
    const top = event.clientY - grabY;

    if (!moved) {
      const rect = panel.getBoundingClientRect();
      if (Math.hypot(left - rect.left, top - rect.top) <= DRAG_THRESHOLD) {
        return;
      }
      moved = true;
    }

    const clampedLeft = clampToViewport(left, 0, window.innerWidth - panel.offsetWidth);
    const clampedTop = clampToViewport(top, 0, window.innerHeight - panel.offsetHeight);

    panel.style.transform = `translate(${clampedLeft}px, ${clampedTop}px)`;
  };

  const endDrag = (event: PointerEvent): void => {
    if (!dragging || (pointerId !== null && event.pointerId !== pointerId)) {
      return;
    }
    dragging = false;
    pointerId = null;
    try {
      panel.releasePointerCapture(event.pointerId);
    } catch {
      // 已释放
    }
  };

  panel.addEventListener('pointerdown', onPointerDown);
  panel.addEventListener('pointermove', onPointerMove);
  panel.addEventListener('pointerup', endDrag);
  panel.addEventListener('pointercancel', endDrag);
  panel.addEventListener('lostpointercapture', endDrag);

  return {
    get moved(): boolean {
      return moved;
    },
    destroy(): void {
      panel.removeEventListener('pointerdown', onPointerDown);
      panel.removeEventListener('pointermove', onPointerMove);
      panel.removeEventListener('pointerup', endDrag);
      panel.removeEventListener('pointercancel', endDrag);
      panel.removeEventListener('lostpointercapture', endDrag);
    },
  };
}
