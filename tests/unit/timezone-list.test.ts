import { act, cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TooltipProvider } from '../../src/components/ui/tooltip';
import TimezoneList from '../../src/components/TimezoneList';
import { formatDateTime } from '../../src/lib/datetime-format';
import type { TimezoneConfig } from '../../src/shared/types';

/**
 * 时区清单的显示与复制一致性单测（用户反馈第 6 / 9 条）。
 *
 * 背景：第 2 行 MUST **严格按用户选中的格式**渲染 —— 不得额外拼接 UTC 偏移量。
 * 偏移量是「时区搜索框列表」里要展示的东西，不是清单行要拼上去的东西。
 * 需要偏移量时，用户可以在自己的格式串里写 `Z`（`-0500`）或 `ZZ`（`-05:00`）。
 *
 * 同时，第 2 行显示的内容 MUST 与「复制」写入剪贴板的内容**逐字一致**。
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
    createElement(TooltipProvider, {
      delayDuration: 200,
      children: createElement(TimezoneList, {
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
    }),
  );

  return { container, onCopy };
}

afterEach(() => {
  cleanup();
});

describe('时区清单：严格按格式显示', () => {
  it('第 1 行 MUST NOT 再显示「可读地名」（IANA 标识里已经带了城市）', () => {
    const { container } = renderList([zone('Asia/Shanghai')]);

    const text = container.textContent ?? '';
    expect(text).toContain('(UTC+08:00) Asia/Shanghai');
    // 旧的 `- Beijing, Shanghai` 尾巴 MUST NOT 再出现
    expect(text).not.toContain('Beijing');
    expect(text).not.toContain('- Shanghai');
  });

  it('第 2 行 = 用户格式的渲染结果，MUST NOT 额外拼接 UTC 偏移量', () => {
    const { container } = renderList([zone('America/New_York')]);

    const expected = formatDateTime(BASE_EPOCH_MS, 'America/New_York', PATTERN);
    expect(container.textContent).toContain(expected);
    // 偏移量 MUST NOT 出现在第 2 行（它只属于时区名那一行与选择面板）
    expect(container.textContent).not.toContain(`${expected} -0500`);
  });

  it('第 2 行显示的内容 = 复制写入剪贴板的内容（所见即所得）', () => {
    const { container, onCopy } = renderList([zone('America/New_York')]);

    const expected = formatDateTime(BASE_EPOCH_MS, 'America/New_York', PATTERN);

    const copyButton = container.querySelector<HTMLButtonElement>('[aria-label="Copy this time"]');
    act(() => {
      copyButton?.click();
    });

    expect(onCopy).toHaveBeenCalledWith('America/New_York', expected);
  });

  it('用户在格式串里写 `ZZ` 时，偏移量由格式决定', () => {
    const { container } = renderList([zone('America/New_York')], BASE_EPOCH_MS);
    expect(container.textContent).toContain('(UTC-05:00)');

    const withOffset = render(
      createElement(TooltipProvider, {
        delayDuration: 200,
        children: createElement(TimezoneList, {
          timezones: [zone('America/New_York')],
          epochMs: BASE_EPOCH_MS,
          pattern: 'YYYY-MM-DD HH:mm:ss ZZ',
          deletingId: null,
          onReorder: () => undefined,
          onRequestDelete: () => undefined,
          onCancelDelete: () => undefined,
          onConfirmDelete: () => undefined,
          onCopy: () => undefined,
        }),
      }),
    );

    expect(withOffset.container.textContent).toContain('2024-01-07 23:00:00 -05:00');
  });
});
