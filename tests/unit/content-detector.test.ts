import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startDetector } from '../../src/content/detector';

/**
 * 检测器「排除来自弹窗宿主的事件」单测（tasks.md T022）。
 *
 * 覆盖 contracts/popup-actions.md §6 的用例 10。
 *
 * 背景：点击弹窗内的「复制」按钮会在宿主页上产生 `mouseup` → 触发一次新的识别
 * → 旧弹窗被销毁 → 复制行为丢失。修复方式是用 `event.composedPath()` 判断事件
 * 是否来自弹窗宿主（MUST NOT 用 `event.target` —— closed 模式的 Shadow DOM 会
 * 把 target 重定向到宿主元素）。
 */

/** 构造一个能通过「唯一数字序列」判定的选区替身。 */
function stubSelection(text: string): void {
  const rect = new DOMRect(10, 20, 80, 18);
  const selection = {
    toString: () => text,
    isCollapsed: false,
    rangeCount: 1,
    anchorNode: null,
    getRangeAt: () => ({
      getBoundingClientRect: () => rect,
    }),
  } as unknown as Selection;

  vi.spyOn(window, 'getSelection').mockReturnValue(selection);
}

/** 创建一个与内容脚本同构的弹窗宿主（closed 模式的 Shadow DOM）。 */
function createPopupHost(): HTMLElement {
  const host = document.createElement('div');
  host.id = 'timelens-root';
  const shadow = host.attachShadow({ mode: 'closed' });
  const panel = document.createElement('div');
  panel.className = 'tl-panel';
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('data-action', 'copy');
  panel.appendChild(button);
  shadow.appendChild(panel);
  document.documentElement.appendChild(host);
  return host;
}

beforeEach(() => {
  document.body.innerHTML = '';
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('检测器排除弹窗宿主的事件', () => {
  it('事件路径包含弹窗宿主时不触发识别', () => {
    stubSelection('1704700800');
    const onDetect = vi.fn();
    const host = createPopupHost();

    const detector = startDetector(onDetect, { getPopupHost: () => host });

    // 从 shadow root 内部派发 mouseup —— composedPath 含宿主元素
    const inner = host.shadowRoot?.querySelector('button');
    inner?.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, composed: true }));

    expect(onDetect).not.toHaveBeenCalled();

    detector.stop();
  });

  it('对照组：来自页面其它位置的事件照常触发识别', () => {
    stubSelection('1704700800');
    const onDetect = vi.fn();
    const host = createPopupHost();

    const detector = startDetector(onDetect, { getPopupHost: () => host });

    document.body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, composed: true }));

    expect(onDetect).toHaveBeenCalledTimes(1);

    detector.stop();
  });

  it('无弹窗时（宿主为 null）事件照常触发识别', () => {
    stubSelection('1704700800');
    const onDetect = vi.fn();

    const detector = startDetector(onDetect, { getPopupHost: () => null });

    document.body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, composed: true }));

    expect(onDetect).toHaveBeenCalledTimes(1);

    detector.stop();
  });

  it('抑制窗口内的 selectionchange 不触发识别', () => {
    stubSelection('1704700800');
    const onDetect = vi.fn();

    const detector = startDetector(onDetect, { getPopupHost: () => null });

    detector.suppress(200);
    document.dispatchEvent(new Event('selectionchange'));

    expect(onDetect).not.toHaveBeenCalled();

    detector.stop();
  });
});
