import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startAutoDismiss } from '../../src/content/auto-dismiss';
import { enableDrag } from '../../src/content/popup-drag';
import { createPopupHost } from '../../src/content/popup-host';
import { clampToViewport, positionPopup } from '../../src/content/popup-render';

/**
 * 页面内浮层的**定位**与**宿主**单测。
 *
 * ⚠️ v0.5.0 起浮层改用 **React + shadcn/ui**（005 US3）：
 *   - 行渲染 → `src/content/overlay/OverlayRow.tsx`
 *     （用例见 `tests/unit/content-overlay-react.test.ts`）
 *   - 按钮行 → `src/content/overlay/OverlayActions.tsx`
 *     （用例见 `tests/unit/content-overlay-react.test.ts`）
 *   - 隔离性 → `tests/unit/content-overlay-isolation.test.ts`
 *
 * 本文件保留的是**与 React 无关**的部分：视口夹取、定位翻转、宿主隔离、
 * 拖拽阈值与自动消失计时。
 */

/** jsdom 没有布局引擎，offsetWidth/offsetHeight 恒为 0 —— 用 defineProperty 模拟尺寸。 */
function stubSize(element: HTMLElement, width: number, height: number): void {
  Object.defineProperty(element, 'offsetWidth', { value: width, configurable: true });
  Object.defineProperty(element, 'offsetHeight', { value: height, configurable: true });
}

beforeEach(() => {
  document.body.innerHTML = '';
  // 宿主挂在 documentElement 上 → 逐个清掉上一轮留下的
  for (const host of document.querySelectorAll('[id^="timelens-root"]')) {
    host.remove();
  }
});

afterEach(() => {
  vi.useRealTimers();
});

describe('clampToViewport', () => {
  it('把数值夹取到区间内', () => {
    expect(clampToViewport(50, 0, 100)).toBe(50);
    expect(clampToViewport(-20, 0, 100)).toBe(0);
    expect(clampToViewport(200, 0, 100)).toBe(100);
  });

  it('上界小于下界时返回下界', () => {
    expect(clampToViewport(50, 10, 5)).toBe(10);
  });
});

describe('positionPopup', () => {
  it('下方空间足够时放在选区下方', () => {
    const panel = document.createElement('div');
    stubSize(panel, 200, 100);
    const rect = new DOMRect(100, 200, 80, 18);

    positionPopup(panel, rect);

    // translate 的 Y = 选区底部 + 间距
    expect(panel.style.transform).toMatch(/translate\(100px, 226px\)/);
  });

  it('下方空间不足时翻转到选区上方', () => {
    const panel = document.createElement('div');
    stubSize(panel, 200, 100);
    const rect = new DOMRect(100, 700, 80, 18);

    positionPopup(panel, rect);

    // 上方空间足够 → Y = 选区顶部 - 面板高 - 间距
    expect(panel.style.transform).toMatch(/translate\(100px, 592px\)/);
  });

  it('超出视口时夹取到视口内', () => {
    const panel = document.createElement('div');
    stubSize(panel, 200, 100);
    const rect = new DOMRect(5000, 200, 80, 18);

    positionPopup(panel, rect);

    const match = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(panel.style.transform);
    expect(match).not.toBeNull();
    const left = Number(match?.[1]);
    expect(left).toBeLessThanOrEqual(window.innerWidth - 200);
    expect(left).toBeGreaterThanOrEqual(0);
  });
});

describe('popup-host', () => {
  it('宿主挂在 documentElement 上且关键样式带 !important', () => {
    const { host } = createPopupHost();

    expect(host.parentElement).toBe(document.documentElement);
    expect(host.id).toMatch(/^timelens-root-\d+$/);
    expect(host.style.getPropertyValue('z-index')).toBe('2147483647');
    expect(host.style.getPropertyPriority('z-index')).toBe('important');
    expect(host.style.getPropertyPriority('position')).toBe('important');
    // 宿主绝不可带非 none 的 transform（那会创建 stacking context，毁掉隔离前提）
    // `all: initial` 会把 transform 重置为 initial/none —— 属于安全取值
    expect(['', 'none', 'initial']).toContain(host.style.getPropertyValue('transform'));

    host.remove();
  });

  it('宿主只提供 closed 影子根 —— 面板由 React 渲染（FR-033）', () => {
    const { shadow } = createPopupHost();

    expect(shadow).toBeInstanceOf(ShadowRoot);
    // MUST NOT 再手写一个面板 —— 否则影子根里会有两份面板
    expect(shadow.querySelector('.tl-panel')).toBeNull();
    expect(shadow.childElementCount).toBe(0);

    document.querySelector('[id^="timelens-root-"]')?.remove();
  });
});

describe('enableDrag', () => {
  it('指针按下并移动超过阈值后才算拖动', () => {
    const panel = document.createElement('div');
    stubSize(panel, 200, 100);
    document.body.appendChild(panel);

    const controller = enableDrag(panel);
    const down = new Event('pointerdown', { bubbles: true }) as PointerEvent;
    Object.assign(down, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    panel.dispatchEvent(down);

    expect(controller.moved).toBe(false);

    const move = new Event('pointermove', { bubbles: true }) as PointerEvent;
    Object.assign(move, { clientX: 101, clientY: 101, pointerId: 1 });
    panel.dispatchEvent(move);

    expect(controller.moved).toBe(false);

    controller.destroy();
  });

  it('可交互元素上的 pointerdown MUST NOT 捕获指针（否则它的 click 会被面板吃掉）', () => {
    // 实测踩到的坑：面板的 pointerdown 会 `setPointerCapture()` → 捕获期间
    // 后续的 click 会被**重定向到面板** → 按钮永远收不到 click
    // （点「固定」毫无反应、浮层也不会被固定）。
    // → 拖拽这一侧 MUST 排除可交互元素。
    const panel = document.createElement('div');
    stubSize(panel, 200, 100);
    document.body.appendChild(panel);

    const button = document.createElement('button');
    panel.appendChild(button);

    const capture = vi.fn();
    // jsdom 不实现 `setPointerCapture` → 自己塞一个探针
    (panel as unknown as { setPointerCapture: (pointerId: number) => void }).setPointerCapture =
      capture;
    const controller = enableDrag(panel);

    const down = new Event('pointerdown', { bubbles: true }) as PointerEvent;
    Object.assign(down, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    button.dispatchEvent(down);

    expect(capture).not.toHaveBeenCalled();

    // 对照组：面板空白处的按下**照旧**捕获（拖拽行为零变化）
    const blankDown = new Event('pointerdown', { bubbles: true }) as PointerEvent;
    Object.assign(blankDown, { button: 0, clientX: 10, clientY: 10, pointerId: 2 });
    panel.dispatchEvent(blankDown);

    expect(capture).toHaveBeenCalledTimes(1);

    controller.destroy();
  });
});

describe('startAutoDismiss', () => {
  it('到达自动消失时长后关闭', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame'] });

    const onDismiss = vi.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);

    const controller = startAutoDismiss();
    const handle = controller.add({
      host,
      anchor: null,
      initialRect: new DOMRect(0, 0, 0, 0),
      autoDismissMs: 5000,
      hasDragged: () => false,
      onDismiss,
    });

    vi.advanceTimersByTime(4999);
    expect(onDismiss).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);

    handle.dispose();
    controller.stop();
  });

  it('宿主被页面摘除后关闭', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame'] });

    const onDismiss = vi.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);

    const controller = startAutoDismiss();
    const handle = controller.add({
      host,
      anchor: null,
      initialRect: new DOMRect(0, 0, 0, 0),
      autoDismissMs: 60000,
      hasDragged: () => false,
      onDismiss,
    });

    host.remove();
    // 等待 MutationObserver 的微任务交付
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(50);

    expect(onDismiss).toHaveBeenCalledTimes(1);

    handle.dispose();
    controller.stop();
  });
});
