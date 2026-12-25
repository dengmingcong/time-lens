import { act, cleanup, render, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import TimezoneCombobox from '../../src/components/TimezoneCombobox';
import { TimezoneSelect } from '../../src/components/TimezonePanel';
import { TooltipProvider } from '../../src/components/ui/tooltip';
import { setupChromeStorage } from '../helpers/chrome-storage';
import { addRecentTimezone, getRecentTimezones } from '../../src/shared/recent-storage';
import type { TimezoneConfig } from '../../src/shared/types';

/**
 * **两个时区选择框共用 Recent**（FR-068）。
 *
 * 「添加时区」与「输入时区选择器」写的是**同一个**存储键
 * （`settings.recentTimezones`）：
 *
 * 1. 一个改了，另一个 MUST 跟着变（面板订阅 `chrome.storage.onChanged`）；
 * 2. 在「输入时区选择器」里选过的时区，MUST 也进 Recent —— 反之亦然。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  setupChromeStorage();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** 展开「输入时区选择器」。 */
function openSelect(container: HTMLElement): void {
  act(() => {
    container.querySelector<HTMLButtonElement>('[aria-label="Input time zone"]')?.click();
  });
}

/** 展开「添加时区」。 */
function openCombobox(container: HTMLElement): void {
  act(() => {
    const trigger = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Search a time zone'),
    );
    trigger?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

/** 已配置的一个时区。 */
function zone(id: string, order = 0): TimezoneConfig {
  return { id, displayName: id, order };
}

describe('Recent —— 两个选择框共享同一份数据', () => {
  it('「添加时区」写入后，「输入时区选择器」的 Recent 分组 MUST 跟着出现', async () => {
    const { container } = render(
      createElement(TimezoneSelect, { value: 'Asia/Shanghai', onSelect: () => undefined }),
    );

    openSelect(container);
    // 初始没有 Recent 分组
    expect(container.textContent).not.toContain('Recent');

    // 模拟「添加时区」那边写入 Recent
    await act(async () => {
      await addRecentTimezone('Asia/Tokyo');
    });

    await waitFor(() => {
      expect(container.textContent).toContain('Recent');
      expect(container.textContent).toContain('Asia/Tokyo');
    });
  });

  it('「输入时区选择器」写入后，「添加时区」的 Recent 分组 MUST 跟着出现', async () => {
    const { container } = render(
      createElement(TooltipProvider, {
        delayDuration: 200,
        children: createElement(TimezoneCombobox, { timezones: [], onSelect: () => undefined }),
      }),
    );

    openCombobox(container);
    expect(container.textContent).not.toContain('Recent');

    await act(async () => {
      await addRecentTimezone('Europe/Berlin');
    });

    await waitFor(() => {
      expect(container.textContent).toContain('Recent');
      expect(container.textContent).toContain('Europe/Berlin');
    });
  });

  it('两个面板 MUST 读到**同一份** Recent（不是各自缓存）', async () => {
    await act(async () => {
      await addRecentTimezone('Asia/Tokyo');
    });

    const { container: selectContainer } = render(
      createElement(TimezoneSelect, { value: 'Asia/Shanghai', onSelect: () => undefined }),
    );
    const { container: comboboxContainer } = render(
      createElement(TooltipProvider, {
        delayDuration: 200,
        children: createElement(TimezoneCombobox, { timezones: [], onSelect: () => undefined }),
      }),
    );

    openSelect(selectContainer);
    openCombobox(comboboxContainer);

    await waitFor(() => {
      expect(selectContainer.textContent).toContain('Asia/Tokyo');
      expect(comboboxContainer.textContent).toContain('Asia/Tokyo');
    });
  });

  it('「添加时区」的面板 MUST 也显示**已在清单里**的 Recent（带对勾、不可再选）', async () => {
    // 用户反馈：「上面选了以后，下面看不到」—— 清单里本来就有那个时区时，
    // 下面的 Recent 组曾经是**空的**（旧规则把它藏了）。
    setupChromeStorage();
    await act(async () => {
      await addRecentTimezone('Asia/Shanghai');
    });

    const { container } = render(
      createElement(TooltipProvider, {
        delayDuration: 200,
        children: createElement(
          TimezoneCombobox,
          // 清单里已经有 Asia/Shanghai
          { timezones: [zone('Asia/Shanghai')], onSelect: () => undefined },
        ),
      }),
    );

    openCombobox(container);

    await waitFor(() => {
      expect(container.textContent).toContain('Recent');
    });
    // Recent 组里**要有**它，且带「已添加」对勾、不可再选
    const recentGroup = Array.from(container.querySelectorAll('[cmdk-group]')).find((group) =>
      group.textContent?.includes('Recent'),
    );
    const item = Array.from(recentGroup?.querySelectorAll('[cmdk-item]') ?? []).find((element) =>
      element.textContent?.includes('Asia/Shanghai'),
    );
    expect(item).toBeDefined();
    expect(item?.querySelector('[aria-label="Already added"]')).not.toBeNull();
    expect(item?.getAttribute('aria-disabled')).toBe('true');
  });
});

describe('Recent —— 存储层规则不变', () => {
  it('同 ID 幂等：重复添加不新增条目', async () => {
    await addRecentTimezone('Asia/Shanghai');
    await addRecentTimezone('Europe/London');
    await addRecentTimezone('Asia/Shanghai');

    const recent = await getRecentTimezones();
    expect(recent).toHaveLength(2);
    expect(recent.map((entry) => entry.timezoneId).sort()).toEqual([
      'Asia/Shanghai',
      'Europe/London',
    ]);
  });
});
