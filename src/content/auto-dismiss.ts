/**
 * 浮层的**自动消失**：定时器 + 页面 DOM 变更检测。
 *
 * 决策依据：research.md D7 / D11；契约：contracts/popup-actions.md §3、
 * `contracts/overlay-ui.md` §5.2。
 *
 * ## ⚠️ 为什么是**共享**实现（005 US4 / FR-046 / SC-024）
 *
 * v0.4.0 的实现是「**每个浮层各起一份**」：每个浮层自带 2 个
 * `MutationObserver` + 1 个 rAF 循环。多浮层下（最多 5 个已固定 + 1 个临时）
 * 就会变成 12 个观察器 + 6 条 rAF 循环 —— 随浮层数量**线性膨胀**。
 *
 * → 现在：**1 份全局** `MutationObserver`（回调只置 dirty 标志）+
 *   **1 个全局** rAF 循环（遍历所有浮层逐个判定）。
 *   每个浮层**仍然拥有自己的 `setTimeout`**（FR-043：计时器 MUST 独立），
 *   但观察器与调度循环是共享的。
 *
 * 要点：
 * 1. 计时器在**内容脚本**里（`setTimeout`），不受 service worker 30s 空闲回收影响。
 * 2. 倒计时从浮层出现起算，**拖拽不重置**（FR-011 的字面语义，行为最可预期）。
 * 3. `MutationObserver(document.body, {childList, subtree})` +
 *    `documentElement` 顶层 `childList` 双观察 —— 后者用于发现「宿主被页面摘除」
 *    （body 观察者看不到 documentElement 的顶层变动）。
 * 4. 观察回调**只置 dirty 标志**，MUST NOT 逐条遍历 records；不开启
 *    `attributes` / `characterData`（会成倍放大 record 量且无必要）。
 * 5. 浮层内部的 DOM 变动位于 shadow root 内 → 对外不可见 → 天然不会自触发关闭。
 * 6. rAF 循环**只在有浮层存在期间运行**（最后一个浮层注销时取消），页面空闲时
 *    不占用渲染管线。
 * 7. **固定状态**（v0.2.0）：固定后计时器停摆、锚点相关的关闭判定跳过，但
 *    「宿主被页面摘除」仍照常关闭 —— 宿主已不在屏幕上，继续保留是资源泄漏。
 */

/** 锚点位移超过该值即视为「位置已失效」（仅当用户未拖动过浮层时判定）。 */
const ANCHOR_SHIFT_THRESHOLD = 2;

/** 参与自动消失判定的**一个**浮层。 */
export interface AutoDismissTarget {
  /** 浮层宿主（用于判断是否被页面摘除）。 */
  readonly host: HTMLElement;
  /** 锚点文本节点（捕获时点的强引用，可能为 `null`）。 */
  readonly anchor: Text | null;
  /** 锚点出现时的矩形（用于位移判定）。 */
  readonly initialRect: DOMRect;
  /** 自动消失时长（毫秒）—— **创建时定格**（老浮层不受设置变更影响）。 */
  readonly autoDismissMs: number;
  /** 用户是否拖动过这个浮层（拖动后不再因锚点位移而关闭）。 */
  hasDragged(): boolean;
  /** 统一的关闭入口。 */
  onDismiss(): void;
}

/** 单个浮层的自动消失句柄。 */
export interface AutoDismissHandle {
  /**
   * 设置固定状态。
   *
   * - `true` → 停掉自动消失计时（锚点相关的关闭判定同时跳过）；
   * - `false` → **从此刻起重新计满**一个完整的 `autoDismissMs`
   *   （MUST NOT 恢复「剩余时间」—— 用户心智是「我重新开始看」）。
   */
  setPinned(pinned: boolean): void;
  /** 当前固定状态。 */
  readonly pinned: boolean;
  /** 注销这个浮层（浮层销毁时调用 —— 清计时器、摘出共享表）。 */
  dispose(): void;
}

/** 自动消失机制的控制器（**全局共享**）。 */
export interface AutoDismissController {
  /** 注册一个浮层。 */
  add(target: AutoDismissTarget): AutoDismissHandle;
  /** 当前登记的浮层数（抽查用 —— MUST NOT 随浮层数量线性膨胀的是观察器 / rAF）。 */
  readonly size: number;
  /** 停止一切（清全部计时器、断开观察器、取消 rAF）。 */
  stop(): void;
}

/** 自动消失机制的**可选**参数。 */
export interface AutoDismissOptions {
  /**
   * 扩展上下文是否仍然有效 —— 返回 `false` 时**全部**浮层 MUST 被销毁。
   *
   * ## 为什么需要它（FR-044）
   *
   * 扩展被**禁用 / 重载**时，Chrome 会让内容脚本的上下文**失效**，但它
   * 在页面里造出来的 DOM **不会**被 Chrome 清理 → 那些浮层会变成孤儿，
   * 留在别人的页面上（还挡着内容）。
   *
   * → 由我们自己收掉。这个 rAF 循环**只在有浮层存活时运行**，正好是
   *   做这件事的时机（页面空闲时不做任何检查）。
   */
  isContextAlive?: () => boolean;
}

/** 一个浮层在共享表里的状态。 */
interface TargetState {
  target: AutoDismissTarget;
  /** 是否已固定。 */
  pinned: boolean;
  /** 自动消失计时器。 */
  timerId: number;
  /** 自建 Range —— 用于测量锚点当前矩形（不依赖实时选区）。 */
  range: Range | null;
}

/**
 * 启动自动消失机制（**共享**）。
 *
 * @param options 可选项（上下文存活探测）
 * @returns 控制器（注册 / 查询 / 停止）
 */
export function startAutoDismiss(options: AutoDismissOptions = {}): AutoDismissController {
  const { isContextAlive } = options;

  /** 当前登记的全部浮层。 */
  const states = new Set<TargetState>();

  /** DOM 变更标志 —— 由**唯一**那个观察器置位。 */
  let dirty = false;

  let bodyObserver: MutationObserver | null = null;
  let rootObserver: MutationObserver | null = null;
  let rafId = 0;

  const ensureObservers = (): void => {
    if (bodyObserver) {
      return;
    }
    bodyObserver = new MutationObserver(() => {
      dirty = true;
    });
    bodyObserver.observe(document.body, { childList: true, subtree: true });

    rootObserver = new MutationObserver(() => {
      dirty = true;
    });
    rootObserver.observe(document.documentElement, { childList: true });
  };

  const releaseObservers = (): void => {
    bodyObserver?.disconnect();
    bodyObserver = null;
    rootObserver?.disconnect();
    rootObserver = null;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  /** 逐个浮层判定是否该关闭。 */
  const check = (state: TargetState): void => {
    const { target } = state;

    // 宿主被页面摘除 —— **固定状态下仍需关闭**（浮层已不在屏幕上）
    if (!target.host.isConnected) {
      target.onDismiss();
      return;
    }

    // 已固定：跳过锚点相关的全部关闭判定（锚点移除 / 矩形塌缩 / 位移）
    if (state.pinned) {
      return;
    }

    if (!target.anchor) {
      return;
    }

    // 锚点节点已被移除（实测 isConnected 可靠）
    if (!target.anchor.isConnected) {
      target.onDismiss();
      return;
    }

    const rect = state.range?.getBoundingClientRect();
    if (!rect) {
      return;
    }

    // 锚点矩形塌缩（元素被 display:none 或移出视口）
    if (rect.width === 0 || rect.height === 0) {
      target.onDismiss();
      return;
    }

    // 锚点位移（用户主动拖走浮层后不再判定）
    if (
      !target.hasDragged() &&
      Math.abs(rect.top - target.initialRect.top) > ANCHOR_SHIFT_THRESHOLD
    ) {
      target.onDismiss();
    }
  };

  const loop = (): void => {
    if (states.size === 0) {
      rafId = 0;
      return;
    }

    // 扩展上下文失效（扩展被禁用 / 重载）→ MUST 销毁**全部**浮层，
    // 否则它们会变成留在别人页面上的孤儿 DOM（FR-044）。
    if (isContextAlive && !isContextAlive()) {
      for (const state of Array.from(states)) {
        state.target.onDismiss();
      }
      if (states.size === 0) {
        rafId = 0;
        return;
      }
    }

    if (dirty) {
      dirty = false;
      // 快照 —— 判定过程中可能有浮层被销毁（onDismiss → close）
      for (const state of Array.from(states)) {
        check(state);
      }
    }
    rafId = window.requestAnimationFrame(loop);
  };

  const add = (target: AutoDismissTarget): AutoDismissHandle => {
    ensureObservers();

    const state: TargetState = {
      target,
      pinned: false,
      timerId: 0,
      range: null,
    };

    // 自建 Range 用于测量锚点当前矩形（不依赖实时选区，实时选区可能被重定向）
    if (target.anchor) {
      const range = document.createRange();
      range.selectNodeContents(target.anchor);
      state.range = range;
    }

    const startTimer = (): void => {
      window.clearTimeout(state.timerId);
      state.timerId = window.setTimeout(() => {
        target.onDismiss();
      }, target.autoDismissMs);
    };

    startTimer();
    states.add(state);

    if (!rafId) {
      rafId = window.requestAnimationFrame(loop);
    }

    return {
      get pinned(): boolean {
        return state.pinned;
      },
      setPinned(next: boolean): void {
        state.pinned = next;

        if (next) {
          // 固定：停掉自动消失计时
          window.clearTimeout(state.timerId);
          return;
        }

        // 取消固定：从此刻起重新计满一个完整的 autoDismissMs
        startTimer();
      },
      dispose(): void {
        window.clearTimeout(state.timerId);
        states.delete(state);
        if (states.size === 0) {
          // 没有浮层了 → 停掉共享的观察器与 rAF（页面空闲时不占用渲染管线）
          releaseObservers();
        }
      },
    };
  };

  return {
    add,
    get size(): number {
      return states.size;
    },
    stop(): void {
      for (const state of states) {
        window.clearTimeout(state.timerId);
      }
      states.clear();
      releaseObservers();
    },
  };
}
