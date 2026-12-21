import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

  it('画布**之外**的那一圈 MUST 与画布同色（否则是四个白色直角）', () => {
    /**
     * Chrome 会把扩展弹窗的 WebContents **裁成原生气泡的圆角**
     * （`ExtensionPopup::AddedToWidget` → `SetNativeViewCornerRadii`），
     * 画布之外露出来的是 `body` 的底色。
     *
     * `body` 若是默认白底，就会看到**四个白色的直角**（外侧是浏览器的圆角、
     * 内侧是画布自己的圆角，两段弧之间夹着的白色看着像硬角）。
     * 所以弹窗页面的 `html` / `body` 底色 MUST 与画布同色（`--muted`）。
     *
     * ⚠️ 令牌是**裸的 HSL 三元组**，MUST 写成 `hsl(var(--muted))` ——
     * 直接写 `var(--muted)` 是非法值，声明被丢弃 → 退回 `transparent` → 又变白。
     */
    const css = readFileSync(resolve(process.cwd(), 'src/popup.css'), 'utf8');

    expect(css).toMatch(/html,?\s*body\s*\{[^}]*background-color:\s*hsl\(var\(--muted\)\)/);
    // 裸写法是非法值，MUST NOT 出现
    expect(css).not.toMatch(/background-color:\s*var\(--muted\)/);
  });
});
