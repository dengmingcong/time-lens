import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Popup from '../../src/popup';
import { setupChromeStorage } from '../helpers/chrome-storage';

/**
 * 弹窗**画布**的结构单测（契约约束 12-h）。
 *
 * 画布 = 弹窗最外层的灰底容器（`--muted`）。它 MUST 带**圆角**，
 * 并且 MUST 把内容裁在圆角里（`overflow-hidden`），否则卡片会溢出到圆角外面。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/** 渲染整个弹窗。 */
function renderPopup(): { container: HTMLElement } {
  setupChromeStorage({
    extra: {
      tabs: { query: async () => [{ id: 1, url: 'https://example.com/' }] },
      runtime: {
        sendMessage: async () => ({}),
        onMessage: { addListener: () => undefined, removeListener: () => undefined },
      },
    },
  });

  const { container } = render(createElement(Popup));
  return { container };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('弹窗画布', () => {
  it('MUST 带圆角（`rounded-2xl`）并把内容裁进圆角（`overflow-hidden`）', () => {
    const { container } = renderPopup();

    // 画布 = 根元素下第一个带 `--muted` 底色的容器
    const canvas = container.firstElementChild as HTMLElement | null;
    expect(canvas).not.toBeNull();

    const className = canvas?.getAttribute('class') ?? '';
    expect(className).toContain('rounded-2xl');
    expect(className).toContain('overflow-hidden');
    expect(className).toContain('bg-muted');
  });
});
