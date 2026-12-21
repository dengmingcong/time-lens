import { act, cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import TimezoneList from '../../src/components/TimezoneList';
import { formatZoneLine } from '../../src/lib/datetime-format';
import type { TimezoneConfig } from '../../src/shared/types';

/**
 * 时区清单的显示与复制一致性单测（用户反馈第 7 / 9 条）。
 *
 * 背景：原先列表第 2 行只显示 `2026-12-20 23:57:31`，而「复制」写入剪贴板的是
 * `2026-12-20 23:57:31 -0500` —— 显示与复制**不一致**，用户会以为粘贴后被改了。
 *
 * 现在：第 2 行 MUST 与复制内容**逐字一致**（日期时间 + 空格 + UTC 偏移），
 * 且偏移量按**当前时刻**计算（夏令时切换时自动变化）。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/** 基准瞬时：2024-01-08T04:00:00Z（纽约为 EST = -0500）。 */
const BASE_EPOCH_MS = Date.UTC(2024, 0, 8, 4, 0, 0);

const PATTERN = 'YYYY-MM-DD HH:mm:ss';

function zone(id: string, order = 0): TimezoneConfig {
  return { id, displayName: id, order };
}

/** 渲染清单并返回容器与复制回调。 */
function renderList(
  timezones: TimezoneConfig[],
  epochMs = BASE_EPOCH_MS,
): {
  container: HTMLElement;
  onCopy: ReturnType<typeof vi.fn>;
} {
  const onCopy = vi.fn();

  const { container } = render(
    createElement(TimezoneList, {
      timezones,
      epochMs,
      pattern: PATTERN,
      deletingId: null,
      onReorder: () => undefined,
      onRequestDelete: () => undefined,
      onCancelDelete: () => undefined,
      onConfirmDelete: () => undefined,
      onCopy,
    }),
  );

  return { container, onCopy };
}

afterEach(() => {
  cleanup();
});

describe('时区清单：显示与复制一致', () => {
  it('第 2 行显示的内容 = 复制写入剪贴板的内容', () => {
    const { container, onCopy } = renderList([zone('America/New_York')]);

    const expected = formatZoneLine(BASE_EPOCH_MS, 'America/New_York', PATTERN);
    expect(container.textContent).toContain(`${expected.dateTimeText} ${expected.offsetText}`);

    // 点击复制 → 回调的内容与显示**逐字一致**
    const copyButton = container.querySelector<HTMLButtonElement>('[aria-label="Copy this time"]');
    act(() => {
      copyButton?.click();
    });

    expect(onCopy).toHaveBeenCalledWith(
      'America/New_York',
      `${expected.dateTimeText} ${expected.offsetText}`,
    );
  });

  it('第 2 行 MUST 带 UTC 偏移量', () => {
    const { container } = renderList([zone('America/New_York')]);

    // 2024-01-08 → 纽约为 EST = -0500
    expect(container.textContent).toContain('-0500');
  });

  it('偏移量 MUST 随时刻变化（夏令时）', () => {
    const winter = renderList([zone('America/New_York')], Date.UTC(2024, 0, 8, 4, 0, 0));
    const summer = renderList([zone('America/New_York')], Date.UTC(2024, 6, 8, 4, 0, 0));

    expect(winter.container.textContent).toContain('-0500');
    expect(summer.container.textContent).toContain('-0400');
  });

  it('时区名那一行仍带 `(UTC±HH:MM)` 形式的偏移量', () => {
    const { container } = renderList([zone('America/New_York')]);

    expect(container.textContent).toContain('(UTC-05:00)');
  });
});
