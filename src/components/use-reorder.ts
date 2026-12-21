import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';

/**
 * 拖拽排序 hook —— 基于 **pointer events** 实现。
 *
 * 决策依据：research.md D7 / D8。
 *
 * ⚠️ MUST NOT 使用 HTML5 `dragstart`：
 *
 * 1. 弹窗内的 HTML5 拖拽会进入**浏览器进程的系统级拖拽循环** —— 拖拽源可能在
 *    拖拽中途被销毁（弹窗失焦即销毁），导致整个拖拽会话异常结束。
 * 2. 操作系统绘制的拖拽影像会溢出弹窗边界。
 *
 * pointer events 路径不进入该循环，还能顺带得到**键盘等价路径**（手柄聚焦后
 * `↑` / `↓` 移动）—— 契约约束 58。
 *
 * ## 「被拿起来」的交互（iPhone 式）
 *
 * 拖拽 MUST 做到「手一碰就把它从列表里拿起来」：
 *
 * 1. **被拖的行跟着手指走**（`translateY` = 指针位移）；
 * 2. **其余行让开**，在落点处**裂开一个口子**（iOS 的空位效果）；
 * 3. 被拖的行**浮起来**（圆角 + 内描边 + 实底色 + 层级），其余行变暗。
 *
 * ⚠️ 关键约束：DOM 顺序在拖拽过程中**保持不变**，只用 `transform` 做位移。
 * 若改 DOM 顺序，位移量就要减去「新槽位」的偏移，逻辑会碎；而且
 * 「让开的口子」必须靠位移实现，才有过渡动画。
 *
 * ⚠️ 位移 MUST NOT 改变元素的**尺寸**（`scale` 之类）—— 那会让行比滚动容器宽，
 * 立刻冒出横向滚动条（契约约束 10-a / 23-c）。
 */

export interface ReorderableItem {
  /** 唯一 ID（用作 React key 与拖拽定位）。 */
  id: string;
}

/** 拖拽手柄的 props。 */
export interface ReorderHandleProps {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  /** 手柄 MUST 设 `touch-none`，否则移动端会滚动页面而不是拖拽。 */
  className: string;
  tabIndex: number;
  role: string;
  'aria-label': string;
  'aria-roledescription': string;
}

/** `useReorder` 的返回值。 */
export interface UseReorderResult<T extends ReorderableItem> {
  /** 按当前顺序排列的条目（拖拽过程中顺序**不变**，位移靠 transform）。 */
  orderedItems: T[];
  /** 正在被拖拽的条目 ID。 */
  draggingId: string | null;
  /** 取某个条目的手柄 props。 */
  getHandleProps: (id: string) => ReorderHandleProps;
  /** 拖拽中某个条目的**视觉位移**（px）—— 0 表示不动。 */
  getItemOffset: (id: string) => number;
}

/** 一次拖拽会话里，每个条目在视口中的原始位置。 */
interface RowBox {
  id: string;
  top: number;
  height: number;
}

/** 拖拽会话的内部状态。 */
interface DragSession {
  id: string;
  pointerId: number;
  /** 指针按下时的 Y。 */
  startY: number;
  /** 各条目的原始位置（视口坐标）。 */
  rows: RowBox[];
  /** 可视区（滚动容器）的上下边界（视口坐标）。 */
  viewportTop: number;
  viewportBottom: number;
}

/** 拖拽中的实时状态（会驱动重渲染）。 */
interface DragState {
  /** 被拖条目的位移量（px）。 */
  dy: number;
  /** 落点索引（相对于原始顺序）。 */
  targetIndex: number;
  /** 相邻条目之间的距离（行高 + 间距），让位时整体挪动这么多。 */
  step: number;
}

function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) {
    return [...list];
  }
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** FLIP 动画时长（ms）—— 与拖拽让位的过渡保持一致。 */
const FLIP_DURATION_MS = 200;
/** FLIP 缓动曲线 —— ease-out。 */
const FLIP_EASING = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)';

/**
 * 拖拽排序 hook。
 *
 * @param items     当前条目列表（顺序即展示顺序）
 * @param onReorder 拖拽结束（或键盘移动）后的回调，参数是**新的 ID 顺序**
 */
export function useReorder<T extends ReorderableItem>(
  items: readonly T[],
  onReorder: (orderedIds: string[]) => void,
): UseReorderResult<T> {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const sessionRef = useRef<DragSession | null>(null);
  /** 上一次渲染时各行的位置（FLIP 的「First」）。 */
  const prevTopsRef = useRef<Map<string, number>>(new Map());
  /** 上一次处理过的顺序 —— 顺序没变就不该播 FLIP。 */
  const orderRef = useRef<string>('');
  /** FLIP 期间被临时关掉过渡的行（结束后恢复）。 */
  const frozenRowsRef = useRef<HTMLElement[]>([]);

  const itemIds = useMemo(() => items.map((item) => item.id), [items]);

  /** 取当前视口内各行的**视觉**位置（FLIP 的「First」）。 */
  const capturePositions = useCallback((): Map<string, number> => {
    const positions = new Map<string, number>();
    for (const element of document.querySelectorAll<HTMLElement>(
      '[data-reorder-viewport] [data-reorder-id]',
    )) {
      positions.set(element.dataset.reorderId ?? '', element.getBoundingClientRect().top);
    }
    return positions;
  }, []);

  /**
   * 临时关掉各行的 CSS 过渡。
   *
   * ⚠️ 这是放下动画能「干净」的关键：
   *
   * 行的 `transform` 上挂着 200ms 的 CSS 过渡（拖拽时靠它做「让位」的滑动）。
   * 松手那一刻这套过渡**可能还在跑** —— 如果不管它：
   *
   * 1. 行会先「弹回」自己的槽位（过渡把 transform 撤掉）；
   * 2. FLIP 量到的是**过渡中途**的位置 → 差值算错 → 又播一段动画 → 抖。
   *
   * 所以松手时先把过渡关掉（让位移瞬间归位），再由 FLIP 从「用户看到的位置」
   * 平滑送到新槽位 —— 中间那一下用户看不到。
   */
  const freezeTransitions = useCallback((): void => {
    const rows = Array.from(
      document.querySelectorAll<HTMLElement>('[data-reorder-viewport] [data-reorder-id]'),
    );
    for (const element of rows) {
      // 取消正在跑的 CSS 过渡 / 动画，让 transform 立刻落到最终值
      element.getAnimations?.().forEach((animation) => animation.cancel());
      element.style.transition = 'none';
    }
    frozenRowsRef.current = rows;
  }, []);

  /** 恢复各行的 CSS 过渡。 */
  const restoreTransitions = useCallback((): void => {
    for (const element of frozenRowsRef.current) {
      element.style.transition = '';
    }
    frozenRowsRef.current = [];
  }, []);

  /**
   * FLIP（First · Last · Invert · Play）—— 业界通用的「顺序变了要平滑过渡」做法。
   *
   * 1. **First**：每次渲染后记录各行的位置；
   * 2. **Last**：DOM 提交后再测一次；
   * 3. **Invert**：把差值做成 `transform`，视觉上「没动」；
   * 4. **Play**：用 Web Animations API 把 transform 动画回 0。
   *
   * 放在 `useLayoutEffect` 里 —— React 改完 DOM、浏览器还没绘制时执行，
   * 所以用户**看不到中间的跳变**，只看到一段平滑的滑入。
   *
   * ⚠️ 拖拽过程中 MUST NOT 播这段动画 —— 位置由拖拽逻辑（跟手位移 + 让位）
   * 接管，否则两者会打架。此时只记录位置。
   *
   * 顺带覆盖了**所有**顺序变化：拖拽放下、键盘 `↑`/`↓`、保存失败后的回滚。
   */
  useLayoutEffect(() => {
    const rows = Array.from(
      document.querySelectorAll<HTMLElement>('[data-reorder-viewport] [data-reorder-id]'),
    );
    if (rows.length === 0) {
      return;
    }

    const positions = new Map<string, number>();
    for (const element of rows) {
      positions.set(element.dataset.reorderId ?? '', element.getBoundingClientRect().top);
    }
    const previous = prevTopsRef.current;
    prevTopsRef.current = positions;

    // 顺序没变 → 没有任何东西该动。
    // ⚠️ 这一条很关键：存储写回后那次 setState 会再渲染一次，若此时还播 FLIP，
    // 量到的就是「动画中途」的位置 → 差值巨大 → 又跳一次（用户看到的抖动）。
    const signature = itemIds.join(' ');
    const orderChanged = signature !== orderRef.current;
    orderRef.current = signature;
    if (!orderChanged) {
      return;
    }

    // 拖拽中：位置由拖拽逻辑接管，只记录不播放
    if (draggingId) {
      return;
    }
    // 尊重系统的「减少动态效果」设置
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    let animated = false;
    for (const element of rows) {
      const id = element.dataset.reorderId ?? '';
      const before = previous.get(id);
      const after = positions.get(id);
      if (before === undefined || after === undefined) {
        continue;
      }
      const delta = before - after;
      if (Math.abs(delta) < 0.5) {
        continue;
      }
      // 取消上一轮还没播完的动画，避免叠加
      element.getAnimations?.().forEach((animation) => animation.cancel());
      element.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], {
        duration: FLIP_DURATION_MS,
        easing: FLIP_EASING,
        fill: 'none',
      });
      animated = true;
    }

    // FLIP 播完后把过渡还回去
    if (animated) {
      window.setTimeout(() => restoreTransitions(), FLIP_DURATION_MS + 20);
    } else {
      restoreTransitions();
    }
  });

  const commit = useCallback(
    (ordered: T[]) => {
      onReorder(ordered.map((item) => item.id));
    },
    [onReorder],
  );

  const moveByKeyboard = useCallback(
    (id: string, delta: number) => {
      const ids = items.map((item) => item.id);
      const from = ids.indexOf(id);
      if (from < 0) {
        return;
      }
      const to = from + delta;
      if (to < 0 || to >= ids.length) {
        return;
      }
      // 与拖拽放下同理：**先**记下用户看到的位置，**再**冻结过渡，
      // 交给 FLIP 平滑送过去（顺序反了就录到「跳完之后」的位置 → 又变成瞬移）。
      prevTopsRef.current = capturePositions();
      freezeTransitions();
      const byId = new Map(items.map((item) => [item.id, item]));
      commit(
        moveItem(ids, from, to)
          .map((itemId) => byId.get(itemId))
          .filter((item): item is T => Boolean(item)),
      );
    },
    [items, commit, freezeTransitions, capturePositions],
  );

  const getHandleProps = useCallback(
    (id: string): ReorderHandleProps => ({
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (event.button !== 0) {
          return;
        }
        // MUST 阻止默认行为 —— 否则会触发文本选择 / 原生拖拽
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);

        // 上一次拖拽的过渡冻结可能还没恢复
        restoreTransitions();

        const handle = event.currentTarget;
        const viewport = handle.closest<HTMLElement>('[data-reorder-viewport]');
        const viewportRect = viewport?.getBoundingClientRect();
        const rows: RowBox[] = viewport
          ? Array.from(viewport.querySelectorAll<HTMLElement>('[data-reorder-id]')).map(
              (element) => {
                const rect = element.getBoundingClientRect();
                return { id: element.dataset.reorderId ?? '', top: rect.top, height: rect.height };
              },
            )
          : [];

        const index = rows.findIndex((row) => row.id === id);
        const next = rows[index + 1];
        const step = next ? next.top - rows[index].top : (rows[index]?.height ?? 0);

        sessionRef.current = {
          id,
          pointerId: event.pointerId,
          startY: event.clientY,
          rows,
          viewportTop: viewportRect?.top ?? Number.NEGATIVE_INFINITY,
          viewportBottom: viewportRect?.bottom ?? Number.POSITIVE_INFINITY,
        };
        setDraggingId(id);
        setDrag({ dy: 0, targetIndex: index < 0 ? 0 : index, step });
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        const session = sessionRef.current;
        if (!session || session.id !== id) {
          return;
        }
        event.preventDefault();

        const row = session.rows.find((item) => item.id === id);
        if (!row) {
          return;
        }

        // 被拖的行 MUST 始终留在可视区内（iOS 拖到边缘也会被挡住）
        const raw = event.clientY - session.startY;
        const dy = Math.min(
          session.viewportBottom - (row.top + row.height),
          Math.max(session.viewportTop - row.top, raw),
        );

        // 落点 = 被拖行的中心落在哪个（原始）槽位
        const center = row.top + row.height / 2 + dy;
        let targetIndex = session.rows.findIndex(
          (item) => center >= item.top && center < item.top + item.height,
        );
        if (targetIndex < 0) {
          targetIndex =
            center < (session.rows[0]?.top ?? 0) ? 0 : Math.max(0, session.rows.length - 1);
        }

        setDrag((current) =>
          current && current.dy === dy && current.targetIndex === targetIndex
            ? current
            : { dy, targetIndex, step: current?.step ?? 0 },
        );
      },
      onPointerUp: (event: PointerEvent<HTMLElement>) => {
        const session = sessionRef.current;
        if (!session || session.id !== id) {
          return;
        }
        event.preventDefault();
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
        sessionRef.current = null;

        // **先**记下「用户看到的位置」，**再**冻结过渡 → 交给 FLIP 平滑送到新槽位。
        // ⚠️ 顺序不能反：冻结过渡会让行瞬间归位，那时再量就量到「跳完之后」的位置，
        // FLIP 的差值会变成 0 → 行直接瞬移 → 就是用户看到的那一下抖动。
        prevTopsRef.current = capturePositions();
        freezeTransitions();

        const from = itemIds.indexOf(id);
        const to = drag?.targetIndex ?? from;
        setDraggingId(null);
        setDrag(null);

        if (from >= 0 && to >= 0 && from !== to) {
          const byId = new Map(items.map((item) => [item.id, item]));
          commit(
            moveItem(itemIds, from, to)
              .map((itemId) => byId.get(itemId))
              .filter((item): item is T => Boolean(item)),
          );
        }
      },
      onPointerCancel: (event: PointerEvent<HTMLElement>) => {
        const session = sessionRef.current;
        if (!session || session.id !== id) {
          return;
        }
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
        sessionRef.current = null;
        setDraggingId(null);
        setDrag(null);
      },
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          moveByKeyboard(id, -1);
          return;
        }
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          moveByKeyboard(id, 1);
        }
      },
      className: 'cursor-grab touch-none select-none',
      tabIndex: 0,
      role: 'button',
      'aria-label': 'Reorder time zone',
      'aria-roledescription': 'Sortable item',
    }),
    [
      itemIds,
      items,
      commit,
      moveByKeyboard,
      drag,
      freezeTransitions,
      restoreTransitions,
      capturePositions,
    ],
  );

  /**
   * 某个条目在拖拽过程中的位移量。
   *
   * - 被拖的行：跟着手指走（`dy`）；
   * - 落点与原位**之间**的行：整体挪开一个身位（`step`），裂出口子；
   * - 其余行：不动。
   */
  const getItemOffset = useCallback(
    (itemId: string): number => {
      if (!draggingId || !drag) {
        return 0;
      }
      if (itemId === draggingId) {
        return drag.dy;
      }
      const from = itemIds.indexOf(draggingId);
      const to = drag.targetIndex;
      const index = itemIds.indexOf(itemId);
      if (from < 0 || to < 0 || index < 0) {
        return 0;
      }
      // 往下拖：中间的行整体上移一个身位
      if (to > from && index > from && index <= to) {
        return -drag.step;
      }
      // 往上拖：中间的行整体下移一个身位
      if (to < from && index >= to && index < from) {
        return drag.step;
      }
      return 0;
    },
    [draggingId, drag, itemIds],
  );

  return { orderedItems: [...items], draggingId, getHandleProps, getItemOffset };
}
