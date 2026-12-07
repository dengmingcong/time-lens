/**
 * 弹窗自动消失：定时器 + 页面 DOM 变更检测。
 *
 * 决策依据：research.md D11。
 *
 * 要点：
 * 1. 计时器在**内容脚本**里（`setTimeout`），不受 service worker 30s 空闲回收影响。
 * 2. 倒计时从弹窗出现起算，**拖拽不重置**（FR-011 的字面语义，行为最可预期）。
 * 3. `MutationObserver(document.body, {childList, subtree})` +
 *    `documentElement` 顶层 `childList` 双观察 —— 后者用于发现「宿主被页面摘除」
 *    （body 观察者看不到 documentElement 的顶层变动）。
 * 4. 观察回调**只置 dirty 标志**，MUST NOT 逐条遍历 records；不开启
 *    `attributes` / `characterData`（会成倍放大 record 量且无必要）。
 * 5. 弹窗内部的 DOM 变动位于 shadow root 内 → 对外不可见 → 天然不会自触发关闭。
 * 6. rAF 循环**只在弹窗存在期间运行**（由 `stop()` 取消），页面空闲时不占用渲染管线。
 */

/** 锚点位移超过该值即视为「位置已失效」（仅当用户未拖动过弹窗时判定）。 */
const ANCHOR_SHIFT_THRESHOLD = 2;

/** 自动消失机制的参数。 */
export interface AutoDismissOptions {
  /** 弹窗宿主（用于判断是否被页面摘除）。 */
  host: HTMLElement;
  /** 锚点文本节点（捕获时点的强引用，可能为 `null`）。 */
  anchor: Text | null;
  /** 锚点出现时的矩形（用于位移判定）。 */
  initialRect: DOMRect;
  /** 弹窗自动消失时长（毫秒）。 */
  autoDismissMs: number;
  /** 用户是否拖动过弹窗（拖动后不再因锚点位移而关闭）。 */
  hasDragged: () => boolean;
  /** 统一的关闭入口。 */
  onDismiss: () => void;
}

/**
 * 启动自动消失机制。
 *
 * @returns 停止函数（清理计时器、断开观察者、取消 rAF）
 */
export function startAutoDismiss(options: AutoDismissOptions): () => void {
  const { host, anchor, initialRect, autoDismissMs, hasDragged, onDismiss } = options;

  // 1) 定时器：到期即关闭
  const timerId = window.setTimeout(() => {
    onDismiss();
  }, autoDismissMs);

  // 2) DOM 变更观察：回调只置标志
  let dirty = false;

  const bodyObserver = new MutationObserver(() => {
    dirty = true;
  });
  bodyObserver.observe(document.body, { childList: true, subtree: true });

  const rootObserver = new MutationObserver(() => {
    dirty = true;
  });
  rootObserver.observe(document.documentElement, { childList: true });

  // 3) 自建 Range 用于测量锚点当前矩形（不依赖实时选区，实时选区可能被重定向）
  let range: Range | null = null;
  if (anchor) {
    range = document.createRange();
    range.selectNodeContents(anchor);
  }

  const check = (): void => {
    if (!dirty) {
      return;
    }
    dirty = false;

    // 宿主被页面摘除
    if (!host.isConnected) {
      onDismiss();
      return;
    }

    if (!anchor) {
      return;
    }

    // 锚点节点已被移除（实测 isConnected 可靠）
    if (!anchor.isConnected) {
      onDismiss();
      return;
    }

    const rect = range?.getBoundingClientRect();
    if (!rect) {
      return;
    }

    // 锚点矩形塌缩（元素被 display:none 或移出视口）
    if (rect.width === 0 || rect.height === 0) {
      onDismiss();
      return;
    }

    // 锚点位移（用户主动拖走弹窗后不再判定）
    if (!hasDragged() && Math.abs(rect.top - initialRect.top) > ANCHOR_SHIFT_THRESHOLD) {
      onDismiss();
    }
  };

  let rafId = 0;
  const loop = (): void => {
    check();
    rafId = window.requestAnimationFrame(loop);
  };
  rafId = window.requestAnimationFrame(loop);

  return () => {
    window.clearTimeout(timerId);
    bodyObserver.disconnect();
    rootObserver.disconnect();
    if (rafId) {
      window.cancelAnimationFrame(rafId);
    }
  };
}
