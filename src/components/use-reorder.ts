import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  /** 按当前顺序排列的条目（拖拽过程中是**预览顺序**）。 */
  orderedItems: T[];
  /** 正在被拖拽的条目 ID。 */
  draggingId: string | null;
  /** 取某个条目的手柄 props。 */
  getHandleProps: (id: string) => ReorderHandleProps;
  /** 键盘等价路径：上移 / 下移一条。 */
  moveByKeyboard: (id: string, delta: number) => void;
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
  const [previewIds, setPreviewIds] = useState<string[] | null>(null);
  const dragRef = useRef<{ id: string; pointerId: number } | null>(null);

  const itemIds = useMemo(() => items.map((item) => item.id), [items]);

  // 未在拖拽时，跟随外部顺序
  useEffect(() => {
    if (!draggingId) {
      setPreviewIds(null);
    }
  }, [draggingId, itemIds]);

  const orderedItems = useMemo(() => {
    if (!previewIds) {
      return [...items];
    }
    const byId = new Map(items.map((item) => [item.id, item]));
    const ordered: T[] = [];
    for (const id of previewIds) {
      const item = byId.get(id);
      if (item) {
        ordered.push(item);
        byId.delete(id);
      }
    }
    ordered.push(...byId.values());
    return ordered;
  }, [items, previewIds]);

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
      const byId = new Map(items.map((item) => [item.id, item]));
      commit(
        moveItem(ids, from, to)
          .map((itemId) => byId.get(itemId))
          .filter((item): item is T => Boolean(item)),
      );
    },
    [items, commit],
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
        dragRef.current = { id, pointerId: event.pointerId };
        setDraggingId(id);
        setPreviewIds(items.map((item) => item.id));
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.id !== id) {
          return;
        }
        event.preventDefault();

        const target = document.elementFromPoint(event.clientX, event.clientY);
        const row = target?.closest('[data-reorder-id]');
        const overId = row?.getAttribute('data-reorder-id');
        if (!overId || overId === drag.id) {
          return;
        }

        setPreviewIds((current) => {
          const ids = current ?? items.map((item) => item.id);
          const from = ids.indexOf(drag.id);
          const to = ids.indexOf(overId);
          if (from < 0 || to < 0) {
            return ids;
          }
          return moveItem(ids, from, to);
        });
      },
      onPointerUp: (event: PointerEvent<HTMLElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.id !== id) {
          return;
        }
        event.preventDefault();
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
        dragRef.current = null;
        setDraggingId(null);
        setPreviewIds((current) => {
          const ids = current ?? items.map((item) => item.id);
          const byId = new Map(items.map((item) => [item.id, item]));
          commit(ids.map((itemId) => byId.get(itemId)).filter((item): item is T => Boolean(item)));
          return null;
        });
      },
      onPointerCancel: (event: PointerEvent<HTMLElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.id !== id) {
          return;
        }
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
        dragRef.current = null;
        setDraggingId(null);
        setPreviewIds(null);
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
    [items, commit, moveByKeyboard],
  );

  return { orderedItems, draggingId, getHandleProps, moveByKeyboard };
}
