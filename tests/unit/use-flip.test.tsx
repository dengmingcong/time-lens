import { cleanup, fireEvent, render } from '@testing-library/react';
import { createElement, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useReorder } from '../../src/components/use-reorder';

/**
 * 「顺序变化要平滑过渡」的 FLIP 单测（业界通用做法）。
 *
 * FLIP = First（记录位置）· Last（DOM 提交后再测）· Invert（用 transform 反转）
 * · Play（把 transform 动画回 0）。
 *
 * 这里用 Web Animations API 的 `element.animate()` —— 它走合成器、不触发布局，
 * 且优先级高于内联样式，**不会**被 React 的重渲染打断。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

interface Item {
  id: string;
}

const IDS = ['a', 'b', 'c'];
const ROW_HEIGHT = 50;

/** 记录调用过 `animate()` 的参数。 */
const animateCalls: { element: HTMLElement; from: string; to: string }[] = [];

/**
 * 渲染一个带滚动容器与三行的测试台。
 *
 * 父组件 MUST **同步**把新顺序写回 state —— 这正是「乐观更新」：
 * 界面不等存储往返就换顺序，FLIP 才能在同一次提交里把滑动过程播出来。
 */
function Harness({ onReorder }: { onReorder: (ids: string[]) => void }): React.JSX.Element {
  const [items, setItems] = useState<Item[]>(IDS.map((id) => ({ id })));
  const { orderedItems, getHandleProps, getItemOffset } = useReorder(items, (ids) => {
    setItems((current) => {
      const byId = new Map(current.map((item) => [item.id, item]));
      return ids.map((id) => byId.get(id)).filter((item): item is Item => Boolean(item));
    });
    onReorder(ids);
  });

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

beforeEach(() => {
  animateCalls.length = 0;

  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    // 位置取决于**当前 DOM 顺序** + 行上的内联位移（与真实布局一致）
    const siblings = this.parentElement ? [...this.parentElement.children] : [];
    const index = siblings.indexOf(this as Element);
    const isViewport = this.hasAttribute('data-reorder-viewport');
    const base = isViewport ? 0 : index * ROW_HEIGHT;
    const style = (this as HTMLElement).style;
    const match = /translateY\((-?[\d.]+)px\)/.exec(style?.transform ?? '');
    const offset = match ? Number(match[1]) : 0;
    // 过渡被冻结 → 位移瞬间归零（行「跳」回原位）
    const frozen = style?.transition === 'none';
    const top = frozen ? base : base + offset;
    const height = isViewport ? 200 : ROW_HEIGHT;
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

  Element.prototype.setPointerCapture = () => undefined;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.hasPointerCapture = () => false;

  // 记录 WAAPI 调用
  Element.prototype.animate = function animate(
    this: HTMLElement,
    keyframes: Keyframe[],
  ): Animation {
    const first = String((keyframes[0] as { transform?: string })?.transform ?? '');
    const last = String(
      (keyframes[keyframes.length - 1] as { transform?: string })?.transform ?? '',
    );
    animateCalls.push({ element: this, from: first, to: last });
    return {
      cancel: () => undefined,
      finish: () => undefined,
    } as unknown as Animation;
  };
  Element.prototype.getAnimations = () => [] as unknown as Animation[];
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('FLIP：顺序变化平滑过渡', () => {
  it('拖拽放下后，行 MUST 用 FLIP 动画滑到新位置（而不是瞬移）', () => {
    const onReorder = vi.fn();
    const { getByTestId } = render(createElement(Harness, { onReorder }));

    const handle = getByTestId('handle-a');
    fireEvent.pointerDown(handle, { clientY: 25, button: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientY: 95, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientY: 95, pointerId: 1 });

    // 至少有一行被 FLIP 动画接管
    expect(animateCalls.length).toBeGreaterThan(0);
    for (const call of animateCalls) {
      // 从「反转后的位置」动画回 none
      expect(call.from).toMatch(/^translateY\(-?\d+(\.\d+)?px\)$/);
      expect(call.to).toBe('none');
    }
  });

  it('拖拽过程中 MUST NOT 播 FLIP 动画（位置由拖拽逻辑接管）', () => {
    const onReorder = vi.fn();
    const { getByTestId } = render(createElement(Harness, { onReorder }));

    const handle = getByTestId('handle-a');
    fireEvent.pointerDown(handle, { clientY: 25, button: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientY: 95, pointerId: 1 });

    expect(animateCalls).toHaveLength(0);
  });

  it('「First」 MUST 在冻结过渡**之前**采集 —— 否则量到的是「跳完之后」的位置，差值变 0 → 瞬移', () => {
    const onReorder = vi.fn();
    const { getByTestId } = render(createElement(Harness, { onReorder }));

    const handle = getByTestId('handle-a');
    fireEvent.pointerDown(handle, { clientY: 25, button: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientY: 95, pointerId: 1 });
    animateCalls.length = 0;
    fireEvent.pointerUp(handle, { clientY: 95, pointerId: 1 });

    // 被拖的行 MUST 从「用户看到的位置」（视觉位移 +70）平滑送回新槽位（+50）
    const dragged = animateCalls.find((call) => call.element.dataset.reorderId === 'a');
    expect(dragged).toBeDefined();
    expect(dragged?.from).toBe('translateY(20px)');
  });

  it('位置没变时 MUST NOT 播动画', () => {
    const { getByTestId } = render(createElement(Harness, { onReorder: () => undefined }));

    // 触发一次无关的重渲染
    fireEvent.pointerMove(getByTestId('handle-a'), { clientY: 30, pointerId: 1 });

    expect(animateCalls).toHaveLength(0);
  });
});
