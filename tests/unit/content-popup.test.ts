import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startAutoDismiss } from '../../src/content/auto-dismiss';
import { enableDrag } from '../../src/content/popup-drag';
import { createPopupHost } from '../../src/content/popup-host';
import { clampToViewport, positionPopup, renderZoneRows } from '../../src/content/popup-render';
import type { ZoneRow } from '../../src/content/popup-render';
import { createPopupActions } from '../../src/content/popup-actions';

/**
 * 页面内弹窗的渲染与定位单测（对应 tasks.md T044 中可在 jsdom 内验证的部分）。
 */

const ROWS: ZoneRow[] = [
  {
    timezoneId: 'Asia/Shanghai',
    dateTimeText: '2024-01-08 12:00:00',
    offsetText: '+0800',
    utcOffsetLabel: 'UTC+08:00',
    placeText: 'Beijing, Shanghai',
    isPrimary: true,
  },
  {
    timezoneId: 'America/New_York',
    dateTimeText: '2024-01-07 23:00:00',
    offsetText: '-0500',
    utcOffsetLabel: 'UTC-05:00',
    placeText: 'New York',
  },
];

/** jsdom 没有布局引擎，offsetWidth/offsetHeight 恒为 0 —— 用 defineProperty 模拟尺寸。 */
function stubSize(element: HTMLElement, width: number, height: number): void {
  Object.defineProperty(element, 'offsetWidth', { value: width, configurable: true });
  Object.defineProperty(element, 'offsetHeight', { value: height, configurable: true });
}

beforeEach(() => {
  document.body.innerHTML = '';
});

afterEach(() => {
  vi.useRealTimers();
});

describe('renderZoneRows', () => {
  it('每行 = 完整格式标签 + 日期时间 + 偏移量（FR-052）', () => {
    const container = document.createElement('div');
    renderZoneRows(container, ROWS);

    const lines = container.querySelectorAll('.tl-row');
    expect(lines).toHaveLength(2);

    const time = lines[0]?.querySelector('.tl-time');
    const label = lines[0]?.querySelector('.tl-label');
    expect(time?.textContent).toBe('2024-01-08 12:00:00 +0800');
    expect(label?.textContent).toBe('(UTC+08:00) Asia/Shanghai - Beijing, Shanghai');
  });

  it('标签拆成「UTC 偏移 / IANA 标识 / 可读地名」三段，便于分级字号', () => {
    const container = document.createElement('div');
    renderZoneRows(container, ROWS);

    const line = container.querySelector('.tl-row');
    expect(line?.querySelector('.tl-label-offset')?.textContent).toBe('(UTC+08:00) ');
    expect(line?.querySelector('.tl-label-zone')?.textContent).toBe('Asia/Shanghai');
    expect(line?.querySelector('.tl-label-place')?.textContent).toBe(' - Beijing, Shanghai');
  });

  it('新识别结果替换旧内容（同一时刻只有一个弹窗）', () => {
    const container = document.createElement('div');
    renderZoneRows(container, ROWS);
    renderZoneRows(container, [ROWS[0]!]);

    expect(container.querySelectorAll('.tl-row')).toHaveLength(1);
  });

  it('空行列表时清空内容', () => {
    const container = document.createElement('div');
    renderZoneRows(container, ROWS);
    renderZoneRows(container, []);

    expect(container.querySelectorAll('.tl-row')).toHaveLength(0);
  });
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
    expect(host.id).toBe('timelens-root');
    expect(host.style.getPropertyValue('z-index')).toBe('2147483647');
    expect(host.style.getPropertyPriority('z-index')).toBe('important');
    expect(host.style.getPropertyPriority('position')).toBe('important');
    // 宿主绝不可带非 none 的 transform（那会创建 stacking context，毁掉隔离前提）
    // `all: initial` 会把 transform 重置为 initial/none —— 属于安全取值
    expect(['', 'none', 'initial']).toContain(host.style.getPropertyValue('transform'));

    host.remove();
  });

  it('面板位于影子根内', () => {
    const { shadow, panel } = createPopupHost();

    expect(shadow.contains(panel)).toBe(true);
    expect(panel.className).toBe('tl-panel');

    document.getElementById('timelens-root')?.remove();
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
});

describe('startAutoDismiss', () => {
  it('到达自动消失时长后关闭', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame'] });

    const onDismiss = vi.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);

    const controller = startAutoDismiss({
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

    controller.stop();
  });

  it('宿主被页面摘除后关闭', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame'] });

    const onDismiss = vi.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);

    const controller = startAutoDismiss({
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

    controller.stop();
  });
});

/* ------------------------------------------------------------------ *
 * 操作按钮行（contracts/popup-actions.md §6 用例 8–9）
 * ------------------------------------------------------------------ */

describe('操作按钮行', () => {
  /** 创建一个只含按钮行（无时区行）的面板。 */
  function createPanelWithActions(): {
    panel: HTMLElement;
    controller: ReturnType<typeof createPopupActions>;
  } {
    const panel = document.createElement('div');
    panel.className = 'tl-panel';
    document.body.appendChild(panel);

    const controller = createPopupActions({
      container: panel,
      getPrimaryRow: () => null,
      isPinned: () => false,
      onPinnedChange: () => {},
      onClose: () => {},
    });

    return { panel, controller };
  }

  it('渲染后存在 .tl-actions，含 copy / pin / close 三个 data-action 按钮', () => {
    const { panel, controller } = createPanelWithActions();

    const actions = panel.querySelector('.tl-actions');
    expect(actions).not.toBeNull();

    const copy = actions?.querySelector('button[data-action="copy"]');
    const pin = actions?.querySelector('button[data-action="pin"]');
    const close = actions?.querySelector('button[data-action="close"]');

    expect(copy).not.toBeNull();
    expect(pin).not.toBeNull();
    expect(close).not.toBeNull();
    // MUST NOT 触发表单提交
    expect(copy?.getAttribute('type')).toBe('button');

    controller.destroy();
  });

  it('按钮的 pointerdown 阻止冒泡到面板（避免被拖拽逻辑吞掉 click）', () => {
    const { panel, controller } = createPanelWithActions();

    const onPanelPointerDown = vi.fn();
    panel.addEventListener('pointerdown', onPanelPointerDown);

    const button = panel.querySelector<HTMLButtonElement>('button[data-action="copy"]');
    const event = new Event('pointerdown', { bubbles: true, cancelable: true });
    button?.dispatchEvent(event);

    expect(onPanelPointerDown).not.toHaveBeenCalled();

    controller.destroy();
  });

  it('重新渲染各时区行后，按钮行仍在最后（契约 §1：.tl-actions MUST 位于 .tl-row 之后）', () => {
    const { panel, controller } = createPanelWithActions();

    // 模拟 index.ts 中 render() 的做法：先渲染各时区行，再把按钮行放回最后
    const render = (): void => {
      renderZoneRows(panel, ROWS);
      panel.appendChild(controller.element);
    };

    render();
    render();

    const lastChild = panel.lastElementChild;
    expect(lastChild?.className).toBe('tl-actions');
    expect(lastChild?.querySelector('button[data-action="copy"]')).not.toBeNull();
    // 各时区行仍在按钮行之前
    expect(panel.querySelectorAll('.tl-row')).toHaveLength(ROWS.length);

    controller.destroy();
  });
});
