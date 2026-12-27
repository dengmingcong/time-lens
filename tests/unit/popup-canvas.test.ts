import { cleanup, render, waitFor } from '@testing-library/react';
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

describe('主页结构', () => {
  it('格式选择框 MUST 是**时区卡片的头部工具条**（同一张卡片、清单之上）', () => {
    const { container } = renderPopup();

    const format = container.querySelector('[aria-label="Date and time format"]');
    const list = container.querySelector('[data-reorder-viewport]');
    expect(format).not.toBeNull();
    expect(list).not.toBeNull();

    // 两者 MUST 在**同一张卡片**里 —— 格式是这张清单的「工具条」，
    // 放在卡片外面就与清单看着不相干，还白占一道边框与间隙
    const card = list?.parentElement;
    expect(card?.contains(format as Element)).toBe(true);

    // DOM 顺序：格式在清单**之前**
    const ordered = [...(container.querySelector('.rounded-2xl')?.children ?? [])].flatMap(
      (child) => Array.from(child.querySelectorAll('*')),
    );
    expect(ordered.indexOf(format as Element)).toBeLessThan(ordered.indexOf(list as Element));
  });

  it('画布 MUST NOT 是**浮层的定位基准**（浮层锚在入口上，不该盖满主页）', () => {
    const { container } = renderPopup();

    const canvas = container.firstElementChild as HTMLElement | null;
    expect(canvas?.getAttribute('class')).not.toContain('relative');
  });

  it('头部 MUST 带 `data-popup-header`（浮层靠它量「头部下边缘」）', () => {
    const { container } = renderPopup();

    // 浮层变窄后 MUST NOT 再盖到主页顶端 —— 否则品牌与齿轮会被切掉一半。
    // 浮层靠这个标记找到「头部下边缘」，把自己收在头部下方。
    const header = container.querySelector('[data-popup-header]');
    expect(header).not.toBeNull();
    expect(header?.tagName.toLowerCase()).toBe('header');
  });

  it('「添加时区」的入口 MUST 留在时区卡片里（清单**下方**）', () => {
    const { container } = renderPopup();

    const list = container.querySelector('[data-reorder-viewport]');
    const search = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Search a time zone'),
    );
    expect(list).not.toBeNull();
    expect(search).toBeDefined();

    // 两者在**同一张卡片**里
    const card = list?.parentElement;
    expect(card?.contains(search as Element)).toBe(true);

    // 入口排在清单**之后**（iOS「添加」在列表底部的写法）
    const ordered = Array.from(container.querySelectorAll('*'));
    expect(ordered.indexOf(search as Element)).toBeGreaterThan(ordered.indexOf(list as Element));
  });

  it('站点状态未读到之前 MUST NOT 渲染开关', async () => {
    const { container } = renderPopup();

    // 首帧：状态还没读到 —— 没有开关（也就没有「从开到关」的动画）
    expect(container.querySelector('[role="switch"]')).toBeNull();

    // 状态到达后，开关**直接就是最终状态**
    await waitFor(() => {
      expect(container.querySelector('[role="switch"]')).not.toBeNull();
    });
    const toggle = container.querySelector('[role="switch"]');
    expect(toggle?.getAttribute('data-state')).toBe('checked');
    expect(toggle?.getAttribute('aria-label')).toBe('Disable on this page');
  });
});
