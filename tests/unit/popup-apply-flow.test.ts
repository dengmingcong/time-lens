import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import Popup from '../../src/popup';
import { setupChromeStorage } from '../helpers/chrome-storage';
import { STORAGE_KEY_TIMEZONES } from '../../src/shared/constants';

/**
 * **「点应用才更新清单」** 的行为单测（FR-066）。
 *
 * 输入框是**草稿**：
 *
 * 1. 打字 MUST NOT 立刻改下面的时区清单；
 * 2. 点「→」才更新；
 * 3. 点刷新 / 换输入时区是**明确动作** → 立即更新（不必再点应用）。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/** 已配置的一个时区（用于断言清单里显示的时间）。 */
const ZONE = { id: 'Asia/Shanghai', displayName: 'Asia/Shanghai', order: 0 };

/** 渲染整个弹窗（预置一个时区）。 */
function renderPopup(): { container: HTMLElement } {
  setupChromeStorage({
    local: { [STORAGE_KEY_TIMEZONES]: [ZONE] },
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

/** 清单里那一行（时区行）。 */
function zoneRow(container: HTMLElement): HTMLElement | null {
  return container.querySelector(`[data-reorder-id="${ZONE.id}"]`);
}

/** 输入框（两个方向各一个，按类型取）。 */
function input(container: HTMLElement, type?: string): HTMLInputElement | null {
  return container.querySelector<HTMLInputElement>(
    type ? `input[type="${type}"]` : 'input:not([type="datetime-local"])',
  );
}

/** 应用键（→）。 */
function applyButton(container: HTMLElement): HTMLElement | null {
  return container.querySelector('[aria-label="Apply to the time zones below"]');
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('草稿与清单', () => {
  it('Unix Time 方向：打字 MUST NOT 更新清单，点「→」才更新', async () => {
    const { container } = renderPopup();

    await waitFor(() => {
      expect(zoneRow(container)).not.toBeNull();
    });

    // 打字 —— 清单 MUST NOT 变
    await act(async () => {
      fireEvent.change(input(container) as HTMLInputElement, {
        target: { value: '1704686400' },
      });
    });
    expect(zoneRow(container)?.textContent).not.toContain('2024-01-08 12:00:00');

    // 有未应用的改动 → 「→」点亮
    expect(applyButton(container)?.getAttribute('class')).toContain('bg-primary');

    // 点「→」—— 清单更新
    await act(async () => {
      applyButton(container)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(zoneRow(container)?.textContent).toContain('2024-01-08 12:00:00');
    // 已应用 → 「→」不再点亮
    expect(applyButton(container)?.getAttribute('class')).not.toContain('bg-primary');
  });

  it('输入框里按 **Enter** MUST 等同于点「应用键」（清单立刻更新）', async () => {
    const { container } = renderPopup();

    await waitFor(() => {
      expect(zoneRow(container)).not.toBeNull();
    });

    // 打字 —— 清单 MUST NOT 变
    await act(async () => {
      fireEvent.change(input(container) as HTMLInputElement, {
        target: { value: '1704686400' },
      });
    });
    expect(zoneRow(container)?.textContent).not.toContain('2024-01-08 12:00:00');

    // 按回车 —— 清单更新（= 点应用键）
    await act(async () => {
      input(container)?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }),
      );
    });
    expect(zoneRow(container)?.textContent).toContain('2024-01-08 12:00:00');
    // 已应用 → 应用键不再点亮
    expect(applyButton(container)?.getAttribute('class')).not.toContain('bg-primary');
  });

  it('Date & Time 方向：打字 MUST NOT 更新清单，点「→」才更新', async () => {
    const { container } = renderPopup();

    await waitFor(() => {
      expect(zoneRow(container)).not.toBeNull();
    });

    // 切到 Date & Time 方向
    await act(async () => {
      const toggle = Array.from(container.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === 'Date & Time',
      );
      toggle?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    await act(async () => {
      fireEvent.change(input(container, 'datetime-local') as HTMLInputElement, {
        target: { value: '2024-01-08T04:00:00' },
      });
    });
    // 清单 MUST NOT 变（墙上时间还没提交）
    expect(zoneRow(container)?.textContent).not.toContain('2024-01-08 12:00:00');

    await act(async () => {
      applyButton(container)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(zoneRow(container)?.textContent).toContain('2024-01-08 12:00:00');
  });

  it('点刷新 MUST 把时间戳**变回默认形态**（10 位 + 三位小数），不管之前是几位', async () => {
    const { container } = renderPopup();

    await waitFor(() => {
      expect(zoneRow(container)).not.toBeNull();
    });

    // 输入一个 13 位的时间戳
    await act(async () => {
      fireEvent.change(input(container) as HTMLInputElement, {
        target: { value: '1704686400000' },
      });
    });
    expect((input(container) as HTMLInputElement).value).toBe('1704686400000');

    // 刷新 → 变回**默认形态**（10 位整数 + 三位小数）
    await act(async () => {
      container
        .querySelector('[aria-label="Refresh to the current time"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect((input(container) as HTMLInputElement).value).toMatch(/^\d{10}\.\d{3}$/);
  });

  it('点刷新 MUST **立即**更新清单（不必再点应用）', async () => {
    const { container } = renderPopup();

    await waitFor(() => {
      expect(zoneRow(container)).not.toBeNull();
    });

    // 先应用一个固定值，让清单显示一个可辨认的时间
    await act(async () => {
      fireEvent.change(input(container) as HTMLInputElement, {
        target: { value: '1704686400' },
      });
    });
    await act(async () => {
      applyButton(container)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(zoneRow(container)?.textContent).toContain('2024-01-08 12:00:00');

    // 刷新 → 回到「现在」，**立刻**生效
    await act(async () => {
      container
        .querySelector('[aria-label="Refresh to the current time"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(zoneRow(container)?.textContent).not.toContain('2024-01-08 12:00:00');
  });
});
