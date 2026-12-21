import { cleanup, fireEvent, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useReorder } from '../../src/components/use-reorder';

/**
 * 拖拽排序的「被拿起来」交互单测（iPhone 式）。
 *
 * 覆盖：
 *
 * 1. 拖拽中，被拖的行**跟着指针走**（位移 = 指针位移）；
 * 2. 落点与原位**之间**的行整体挪开一个身位（裂出口子）；
 * 3. 松手后按新顺序回调；
 * 4. 被拖的行 MUST 始终留在可视区内（夹住）。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

interface Item {
  id: string;
}

const IDS = ['a', 'b', 'c'];

/** 每行的高度与行距（px）。 */
const ROW_HEIGHT = 50;
const VIEWPORT_HEIGHT = 200;

/** 渲染一个带滚动容器与三行的测试台。 */
function Harness({ onReorder }: { onReorder: (ids: string[]) => void }): React.JSX.Element {
  const items: Item[] = IDS.map((id) => ({ id }));
  const { orderedItems, getHandleProps, getItemOffset } = useReorder(items, onReorder);

  return (
    <div data-reorder-viewport>
      {orderedItems.map((item) => (
        <div
          key={item.id}
          data-reorder-id={item.id}
          data-testid={`row-${item.id}`}
          style={{ transform: `translateY(${getItemOffset(item.id)}px)` }}
        >
          <span data-testid={`handle-${item.id}`} {...getHandleProps(item.id)} />
        </div>
      ))}
    </div>
  );
}

/** 读取某一行当前的位移（从 `translateY(...)` 里解析）。 */
function offsetOf(row: HTMLElement | null): number {
  const match = /translateY\((-?\d+(?:\.\d+)?)px\)/.exec(row?.getAttribute('style') ?? '');
  return match ? Number(match[1]) : 0;
}

beforeEach(() => {
  // jsdom 没有布局引擎 —— 用假的矩形把三行摆成固定位置
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const id = this.getAttribute('data-reorder-id');
    const index = id ? IDS.indexOf(id) : -1;
    const top = index >= 0 ? index * ROW_HEIGHT : 0;
    const height = index >= 0 ? ROW_HEIGHT : VIEWPORT_HEIGHT;
    return {
      top,
      bottom: top + height,
      left: 0,
      right: 300,
      width: 300,
      height,
      x: 0,
      y: top,
      toJSON: () => ({}),
    } as DOMRect;
  });

  // jsdom 未实现指针捕获
  Element.prototype.setPointerCapture = () => undefined;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.hasPointerCapture = () => false;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('useReorder：被拿起来的交互', () => {
  it('拖拽中，被拖的行跟着指针走', () => {
    const { getByTestId } = render(createElement(Harness, { onReorder: () => undefined }));

    const handle = getByTestId('handle-a');
    fireEvent.pointerDown(handle, { clientY: 25, button: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientY: 95, pointerId: 1 });

    // 指针从 25 移到 95 → 位移 70
    expect(offsetOf(getByTestId('row-a'))).toBe(70);
  });

  it('落点与原位之间的行整体挪开一个身位，裂出口子', () => {
    const { getByTestId } = render(createElement(Harness, { onReorder: () => undefined }));

    const handle = getByTestId('handle-a');
    fireEvent.pointerDown(handle, { clientY: 25, button: 0, pointerId: 1 });
    // 移到第 2 行（b）的槽位
    fireEvent.pointerMove(handle, { clientY: 95, pointerId: 1 });

    // b 让位一个身位（-50），c 不动
    expect(offsetOf(getByTestId('row-b'))).toBe(-ROW_HEIGHT);
    expect(offsetOf(getByTestId('row-c'))).toBe(0);
  });

  it('往上拖时，中间的行整体下移一个身位', () => {
    const { getByTestId } = render(createElement(Harness, { onReorder: () => undefined }));

    const handle = getByTestId('handle-c');
    fireEvent.pointerDown(handle, { clientY: 125, button: 0, pointerId: 1 });
    // 移到第 1 行（a）的槽位
    fireEvent.pointerMove(handle, { clientY: 35, pointerId: 1 });

    // a、b 整体下移一个身位，给 c 让出最上面的位置
    expect(offsetOf(getByTestId('row-a'))).toBe(ROW_HEIGHT);
    expect(offsetOf(getByTestId('row-b'))).toBe(ROW_HEIGHT);
    // 被拖的 c 跟着指针走
    expect(offsetOf(getByTestId('row-c'))).toBe(-90);
  });

  it('被拖的行 MUST 留在可视区内（超出部分被夹住）', () => {
    const { getByTestId } = render(createElement(Harness, { onReorder: () => undefined }));

    const handle = getByTestId('handle-a');
    fireEvent.pointerDown(handle, { clientY: 25, button: 0, pointerId: 1 });
    // 往上拖很远 → 位移被夹在 0（行顶不能越过视口顶）
    fireEvent.pointerMove(handle, { clientY: -200, pointerId: 1 });

    expect(offsetOf(getByTestId('row-a'))).toBe(0);
  });

  it('松手后按新顺序回调', () => {
    const onReorder = vi.fn();
    const { getByTestId } = render(createElement(Harness, { onReorder }));

    const handle = getByTestId('handle-a');
    fireEvent.pointerDown(handle, { clientY: 25, button: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientY: 95, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientY: 95, pointerId: 1 });

    expect(onReorder).toHaveBeenCalledWith(['b', 'a', 'c']);
  });

  it('没有拖拽时，所有行都不位移', () => {
    const { getByTestId } = render(createElement(Harness, { onReorder: () => undefined }));

    expect(offsetOf(getByTestId('row-a'))).toBe(0);
    expect(offsetOf(getByTestId('row-b'))).toBe(0);
    expect(offsetOf(getByTestId('row-c'))).toBe(0);
  });
});
