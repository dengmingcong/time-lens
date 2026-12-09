import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SearchHistory from '../../src/options/components/SearchHistory';
import type { SearchHistoryEntry } from '../../src/shared/types';

/**
 * 搜索历史列表的渲染与交互单测（tasks.md T036）。
 *
 * 覆盖 contracts/search-history-sorting.md §6 的用例 10–12。
 *
 * 说明：本文件用 `.ts` 扩展名（vitest 的 include 只匹配 `*.test.ts`），
 * 因此用 `createElement` 而非 JSX —— 不改动 vitest 配置。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ENTRIES: SearchHistoryEntry[] = [
  { timezoneId: 'Asia/Tokyo', searchedAt: 3000, useCount: 5 },
  { timezoneId: 'America/New_York', searchedAt: 2000, useCount: 1 },
  { timezoneId: 'Europe/London', searchedAt: 1000, useCount: 3 },
];

let container: HTMLDivElement;
let root: Root;

/** 渲染组件并等待 React 完成提交。 */
async function render(
  props: Partial<React.ComponentProps<typeof SearchHistory>> = {},
): Promise<void> {
  await act(async () => {
    root.render(
      createElement(SearchHistory, {
        entries: ENTRIES,
        onSelect: () => {},
        onClear: () => {},
        ...props,
      }),
    );
  });
}

/** 在 act 中派发一次点击。 */
async function click(element: Element | null | undefined): Promise<void> {
  await act(async () => {
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
});

describe('搜索历史列表', () => {
  it('用例 10：按给定顺序渲染条目（不自行重排）', async () => {
    await render();

    const labels = Array.from(container.querySelectorAll('.tl-list-label')).map(
      (element) => element.textContent,
    );

    expect(labels).toEqual(['Asia/Tokyo', 'America/New_York', 'Europe/London']);
  });

  it('用例 10 补充：条目展示使用次数（让排序依据对用户可见）', async () => {
    await render();

    const subs = Array.from(container.querySelectorAll('.tl-list-sub')).map(
      (element) => element.textContent,
    );

    expect(subs[0]).toContain('用过 5 次');
    expect(subs[1]).toContain('用过 1 次');
  });

  it('用例 11：点击条目触发 onSelect(timezoneId)', async () => {
    const onSelect = vi.fn();
    await render({ onSelect });

    const buttons = container.querySelectorAll('.tl-list-row button');
    await click(buttons[0]);
    await click(buttons[1]);

    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(onSelect).toHaveBeenNthCalledWith(1, 'Asia/Tokyo');
    expect(onSelect).toHaveBeenNthCalledWith(2, 'America/New_York');
  });

  it('用例 12：「清空历史」触发 onClear', async () => {
    const onClear = vi.fn();
    await render({ onClear });

    const clearButton = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === '清空历史',
    );
    expect(clearButton).toBeDefined();

    await click(clearButton);

    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('空历史时不渲染「清空历史」入口', async () => {
    await render({ entries: [] });

    expect(container.textContent).toContain('暂无搜索历史');
    const clearButton = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === '清空历史',
    );
    expect(clearButton).toBeUndefined();
  });

  it('主标签保持为 IANA ID（不变）', async () => {
    await render();

    const label = container.querySelector('.tl-list-label');
    expect(label?.textContent).toBe('Asia/Tokyo');
  });
});
