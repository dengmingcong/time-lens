import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement, type ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OverlayRoot } from '../../src/content/overlay/OverlayRoot';
import { buildCopyText, writeToClipboard } from '../../src/content/popup-actions';
import type { ZoneRow } from '../../src/content/popup-render';

/**
 * 页面内浮层的 **React 渲染形态**（005 US3 / FR-027~FR-031）。
 *
 * 覆盖：
 *
 * 1. 浮层渲染出**卡片外观**（`bg-card` + 圆角 + 边框 + 阴影）；
 * 2. **每个时区一行**；
 * 3. 右上角**两个图标按钮**（`Pin` / `X`）—— MUST NOT 是文字按钮，
 *    MUST NOT 存在**浮层级**的复制按钮（复制已下沉到行内，FR-030 / O15）；
 * 4. 每行末尾一个**复制**图标（FR-030）；
 * 5. 四个按钮的**无障碍名称**（`Pin overlay` / `Unpin overlay` /
 *    `Close overlay` / `Copy this row`，FR-027 / O14）；
 * 6. 点**某一行**的复制图标 → 复制的是**该行自己**的文本，
 *    MUST NOT 是第一行（FR-031 / O16）。
 *
 * ⚠️ 本文件是 **`.ts`**（不是 `.tsx`）—— 与 `tasks.md` 指定的路径一致；
 *   `.ts` 里不能写 JSX → 用 `createElement()`（与内容脚本入口同一手法）。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/** 两行时区数据 —— 第二行用来验证「复制的是该行自己」而不是第一行。 */
const ROWS: ZoneRow[] = [
  {
    timezoneId: 'Asia/Shanghai',
    dateTimeText: '2024-01-08 16:00:00',
    offsetText: '+0800',
    utcOffsetLabel: 'UTC+08:00',
    isPrimary: true,
  },
  {
    timezoneId: 'America/New_York',
    dateTimeText: '2024-01-08 03:00:00',
    offsetText: '-0500',
    utcOffsetLabel: 'UTC-05:00',
  },
];

/** 浮层根组件的属性类型（从组件本身推导，避免手写重复）。 */
type OverlayRootProps = ComponentProps<typeof OverlayRoot>;

/** 挂载浮层（默认未固定态）。 */
function renderOverlay(overrides: Partial<OverlayRootProps> = {}) {
  const onCopy = vi.fn(async () => true);
  const props: OverlayRootProps = {
    rows: ROWS,
    pinned: false,
    onPin: vi.fn(),
    onUnpin: vi.fn(),
    onClose: vi.fn(),
    onCopy,
    ...overrides,
  };
  const utils = render(createElement(OverlayRoot, props));
  return { ...utils, onCopy };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('页面内浮层 —— React 渲染形态（US3）', () => {
  it('渲染出卡片外观：bg-card + 圆角 + 边框 + 阴影', () => {
    renderOverlay();

    const panel = document.querySelector('[data-slot="overlay-panel"]');
    expect(panel).not.toBeNull();

    const className = panel?.className ?? '';
    expect(className).toContain('bg-card');
    expect(className).toContain('rounded-lg');
    expect(className).toContain('border');
    expect(className).toContain('shadow');
  });

  it('每个时区渲染一行，且行内含标签 + 本地时间 + 偏移量', () => {
    renderOverlay();

    const rows = document.querySelectorAll('[data-slot="overlay-row"]');
    expect(rows).toHaveLength(ROWS.length);

    const first = rows[0];
    const label = first?.querySelector('[data-slot="overlay-label"]')?.textContent ?? '';
    expect(label).toContain('(UTC+08:00)');
    expect(label).toContain('Asia/Shanghai');

    const time = first?.querySelector('[data-slot="overlay-time"]')?.textContent ?? '';
    expect(time).toContain('2024-01-08 16:00:00');
    expect(time).toContain('+0800');
  });

  it('有头部行：标题「Time Lens」+ 浮层级动作（MUST NOT 和某个时区同行）', () => {
    renderOverlay();

    const header = document.querySelector('[data-slot="overlay-header"]');
    expect(header).not.toBeNull();

    // 头部 MUST 有标题 —— 否则顶部左侧空一块，图标与正文脱节
    const title = header?.querySelector('[data-slot="overlay-title"]');
    expect(title?.textContent).toBe('Time Lens');

    // 标题 MUST 比正文（14px）大 —— 否则只差一档字重，看不出层级
    expect(title?.className).toContain('text-[16px]');

    // 标题里 MUST 有品牌图标（与工具栏弹窗头部同款）
    const icon = title?.querySelector('svg');
    expect(icon).not.toBeNull();
    // ⚠️ Parcel 的 SVGO 会剥掉 viewBox → 内联的 SVG 必须显式补上，否则只裁剪不缩放
    expect(icon?.getAttribute('viewBox')).toBe('0 0 1024 1024');
    // 图标 MUST NOT 有文字替代（它是纯图形）
    expect(icon?.getAttribute('aria-hidden')).toBe('true');

    // 动作按钮在头部行里（右对齐），不在任何时区行里
    const actions = header?.querySelector('[data-slot="overlay-actions"]');
    expect(actions).not.toBeNull();
    expect(within(actions as HTMLElement).getAllByRole('button')).toHaveLength(2);

    // 每个时区行里 MUST NOT 出现 Pin / Close
    for (const row of document.querySelectorAll('[data-slot="overlay-row"]')) {
      expect(
        within(row as HTMLElement).queryByRole('button', { name: /Pin overlay|Unpin overlay/ }),
      ).toBeNull();
      expect(within(row as HTMLElement).queryByRole('button', { name: 'Close overlay' })).toBeNull();
    }
  });

  it('右上角是两个图标按钮（Pin / X），MUST NOT 是文字按钮', () => {
    renderOverlay();

    const actions = document.querySelector('[data-slot="overlay-actions"]');
    expect(actions).not.toBeNull();

    const buttons = within(actions as HTMLElement).getAllByRole('button');
    expect(buttons).toHaveLength(2);

    for (const button of buttons) {
      // 图标按钮 → 没有可见文字
      expect(button.textContent).toBe('');
      expect(button.querySelector('svg')).not.toBeNull();
    }
  });

  it('浮层级 MUST NOT 存在复制按钮（复制已下沉到行内，FR-030 / O15）', () => {
    renderOverlay();

    const actions = document.querySelector('[data-slot="overlay-actions"]');
    expect(actions).not.toBeNull();

    // 右上角只有 Pin / Close 两个按钮
    expect(within(actions as HTMLElement).queryAllByRole('button')).toHaveLength(2);
    expect(
      within(actions as HTMLElement).queryByRole('button', { name: 'Copy this row' }),
    ).toBeNull();

    // 复制按钮的数量 == 行数（每行一个）
    expect(screen.getAllByRole('button', { name: 'Copy this row' })).toHaveLength(ROWS.length);
  });

  it('四个按钮都有可读的无障碍名称（FR-027 / O14）', () => {
    const { unmount } = renderOverlay();

    expect(screen.getByRole('button', { name: 'Pin overlay' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close overlay' })).toBeInTheDocument();
    // 未固定 → 显示「固定」；每个时区行一个「复制」
    expect(screen.getAllByRole('button', { name: 'Copy this row' })).toHaveLength(ROWS.length);

    unmount();

    // 已固定 → 同一个按钮变成「取消固定」
    renderOverlay({ pinned: true });
    expect(screen.getByRole('button', { name: 'Unpin overlay' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pin overlay' })).toBeNull();
  });

  it('点某一行末尾的复制图标 → 复制的是**该行自己**的文本（MUST NOT 是第一行）', async () => {
    const user = userEvent.setup();

    const writeText = vi.fn(async (_text: string) => undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    // 走真实的剪贴板路径（主路径 + 回退路径都在 `writeToClipboard` 里）
    renderOverlay({ onCopy: (row) => writeToClipboard(buildCopyText(row)) });

    const copyButtons = screen.getAllByRole('button', { name: 'Copy this row' });
    await user.click(copyButtons[1]!);

    expect(writeText).toHaveBeenCalledTimes(1);

    const copied = writeText.mock.calls[0]?.[0] ?? '';
    expect(copied).toBe(buildCopyText(ROWS[1]!));
    expect(copied).toContain('America/New_York');
    expect(copied).toContain('2024-01-08 03:00:00');
    // MUST NOT 复制第一行
    expect(copied).not.toContain('Asia/Shanghai');
    expect(copied).not.toContain('2024-01-08 16:00:00');
  });
});
