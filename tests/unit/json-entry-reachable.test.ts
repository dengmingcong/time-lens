import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Popup from '../../src/popup';
import { setupChromeStorage } from '../helpers/chrome-storage';

/**
 * 「扩展」入口（Extensions）的**可达性**测试（tasks.md T046 / T067 · 契约 §1.3）。
 *
 * ⚠️ 这个测试存在的理由：v0.4.0 重建弹窗时，JSON 入口**根本没渲染**
 * （`openBatchPage()` 函数还活着，但**没人调用**）—— 功能「活着但没人能碰到」。
 *
 * → 所以这里 MUST 测「**点它真能打开提取页**」，
 * MUST NOT 只测「按钮渲染出来了」（那正是当初漏掉的那一半）。
 *
 * 入口的形态在本轮又变了一次：它不再是「直接开页面」的按钮，而是
 * **一个代表扩展的下拉菜单**（后续加功能 = 往菜单里加一项）。
 * → 所以「可达」这条链是 **触发器 → 菜单 → 菜单项 → 页面**，三段都要走通。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/** 当前标签页在窗口里的下标（新标签页要开在它的右边 → 下标 + 1）。 */
const CURRENT_TAB_INDEX = 4;

/** 渲染整个弹窗，并返回一个 `chrome.tabs.create` 的 spy。 */
function renderPopup(): { create: ReturnType<typeof vi.fn> } {
  const create = vi.fn(async () => ({ id: 1 }));

  setupChromeStorage({
    extra: {
      tabs: {
        query: async () => [{ id: 1, index: CURRENT_TAB_INDEX, url: 'https://example.com/' }],
        create,
      },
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

/** 打开下拉菜单（点触发器）。 */
async function openMenu(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  const trigger = await screen.findByRole('button', { name: 'Extensions' });
  await user.click(trigger);
  await screen.findByRole('menu');
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('弹窗头部的「扩展」入口', () => {
  it('MUST 渲染出**可点**的「扩展」入口（图标按钮 + 无障碍名称）', async () => {
    renderPopup();

    const entry = await screen.findByRole('button', { name: 'Extensions' });
    expect(entry).toBeInTheDocument();
  });

  it('MUST 用 lucide `Blocks` 图标（一组可插拔的模块 = 插件）', async () => {
    renderPopup();

    const entry = await screen.findByRole('button', { name: 'Extensions' });
    const icon = entry.querySelector('svg');
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute('class') ?? '').toContain('lucide-blocks');
  });

  it('MUST 有 **tooltip** 文本 `Extensions`（MUST NOT 是「只有图标、悬停也不说是什么」的按钮）', async () => {
    const user = userEvent.setup();
    renderPopup();

    const entry = await screen.findByRole('button', { name: 'Extensions' });
    await user.hover(entry);

    await waitFor(() => {
      expect(screen.getByRole('tooltip')).toHaveTextContent('Extensions');
    });
  });

  it('点它 MUST 打开**下拉菜单**（MUST NOT 直接开页面 —— 菜单要能装下后续功能）', async () => {
    const user = userEvent.setup();
    const { create } = renderPopup();

    await openMenu(user);

    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('菜单里 MUST 有 `JSON Timestamp Converter` 这一项（名字是「更容易懂」的那个）', async () => {
    const user = userEvent.setup();
    renderPopup();

    await openMenu(user);

    const item = await screen.findByRole('menuitem', { name: 'JSON Timestamp Converter' });
    expect(item).toBeInTheDocument();
  });

  it('**点菜单项 MUST 真能打开提取页** —— MUST NOT 只测「按钮渲染出来了」', async () => {
    const user = userEvent.setup();
    const { create } = renderPopup();

    await openMenu(user);
    const item = await screen.findByRole('menuitem', { name: 'JSON Timestamp Converter' });
    await user.click(item);

    await waitFor(() => {
      expect(create).toHaveBeenCalledTimes(1);
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'chrome-extension://timelens-test/tabs/json.html',
      }),
    );
  });

  it('新标签页 MUST 开在**当前标签页的右边**（index = 当前下标 + 1，MUST NOT 落在窗口末尾）', async () => {
    const user = userEvent.setup();
    const { create } = renderPopup();

    await openMenu(user);
    const item = await screen.findByRole('menuitem', { name: 'JSON Timestamp Converter' });
    await user.click(item);

    await waitFor(() => {
      expect(create).toHaveBeenCalledTimes(1);
    });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ index: CURRENT_TAB_INDEX + 1 }));
  });

  it('入口 MUST 在**头部**里，且与齿轮按钮**并排**', async () => {
    renderPopup();

    const entry = await screen.findByRole('button', { name: 'Extensions' });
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

    await openMenu(user);
    const item = await screen.findByRole('menuitem', { name: 'JSON Timestamp Converter' });
    await user.click(item);

    await waitFor(() => {
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ active: false }));
    });
  });

  it('菜单 MUST 支持方向键在菜单项之间移动焦点（后续加到第二项时仍然好用）', async () => {
    const user = userEvent.setup();
    renderPopup();

    await openMenu(user);

    const item = await screen.findByRole('menuitem', { name: 'JSON Timestamp Converter' });
    // 菜单一打开，焦点 MUST 已经落在第一项上（而不是停在面板容器上）
    expect(item).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(item).toHaveFocus();
  });
});
