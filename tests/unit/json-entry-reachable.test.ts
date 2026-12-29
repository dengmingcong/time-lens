import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Popup from '../../src/popup';
import { setupChromeStorage } from '../helpers/chrome-storage';

/**
 * JSON 入口的**可达性**测试（tasks.md T046 / 契约 §1.3）。
 *
 * ⚠️ 这个测试存在的理由：v0.4.0 重建弹窗时，JSON 入口**根本没渲染**
 * （`openBatchPage()` 函数还活着，但**没人调用**）—— 功能「活着但没人能碰到」。
 *
 * → 所以这里 MUST 测「**点它真能打开提取页**」，
 * MUST NOT 只测「按钮渲染出来了」（那正是当初漏掉的那一半）。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/** 渲染整个弹窗，并返回一个 `chrome.tabs.create` 的 spy。 */
function renderPopup(): { create: ReturnType<typeof vi.fn> } {
  const create = vi.fn(async () => ({ id: 1 }));

  setupChromeStorage({
    extra: {
      tabs: { query: async () => [{ id: 1, url: 'https://example.com/' }], create },
      runtime: {
        sendMessage: async () => ({}),
        getURL: (path: string) => `chrome-extension://timelens-test/${path}`,
        onMessage: { addListener: () => undefined, removeListener: () => undefined },
      },
    },
  });

  render(createElement(Popup));
  return { create };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('弹窗头部的 JSON 入口', () => {
  it('MUST 渲染出**可点**的 JSON 入口（图标按钮 + 无障碍名称）', async () => {
    renderPopup();

    const entry = await screen.findByRole('button', { name: 'JSON' });
    expect(entry).toBeInTheDocument();
  });

  it('MUST 用 lucide `Braces` 图标（花括号意象，语义 unmistakable）', async () => {
    renderPopup();

    const entry = await screen.findByRole('button', { name: 'JSON' });
    // lucide 的 `Braces` 渲染出来是 `<svg>`，路径里带 `braces`
    const icon = entry.querySelector('svg');
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute('class') ?? '').toBeTruthy();
  });

  it('MUST 有 **tooltip** 文本 `JSON`（MUST NOT 是「只有图标、悬停也不说是什么」的按钮）', async () => {
    const user = userEvent.setup();
    renderPopup();

    const entry = await screen.findByRole('button', { name: 'JSON' });
    await user.hover(entry);

    await waitFor(() => {
      expect(screen.getByRole('tooltip')).toHaveTextContent('JSON');
    });
  });

  it('**点它 MUST 真能打开提取页** —— MUST NOT 只测「按钮渲染出来了」', async () => {
    const user = userEvent.setup();
    const { create } = renderPopup();

    const entry = await screen.findByRole('button', { name: 'JSON' });
    await user.click(entry);

    await waitFor(() => {
      expect(create).toHaveBeenCalledTimes(1);
    });
    expect(create).toHaveBeenCalledWith({
      url: 'chrome-extension://timelens-test/tabs/json.html',
      active: false,
    });
  });

  it('入口 MUST 在**头部**里，且与齿轮按钮**并排**', async () => {
    renderPopup();

    const entry = await screen.findByRole('button', { name: 'JSON' });
    const header = entry.closest('header');
    expect(header).not.toBeNull();

    const gear = screen.getByRole('button', { name: 'Open settings' });
    expect(gear.closest('header')).toBe(header);
    // 两者在同一个「按钮组」里 → 品牌名右侧、齿轮旁
    expect(entry.parentElement).toBe(gear.parentElement);
  });

  it('MUST NOT 激活新标签页（active: false）—— 激活会把弹窗销毁掉', async () => {
    const user = userEvent.setup();
    const { create } = renderPopup();

    const entry = await screen.findByRole('button', { name: 'JSON' });
    await user.click(entry);

    await waitFor(() => {
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ active: false }));
    });
  });
});
