import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement, type ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OverlayRoot } from '../../src/content/overlay/OverlayRoot';
import { buildCopyText, writeToClipboard } from '../../src/content/popup-actions';
import type { ZoneRow } from '../../src/content/popup-render';

/**
 * 页面内浮层的 **React 渲染形态**（005 US3 / FR-027~FR-031 · 改版稿）。
 *
 * 覆盖：
 *
 * 1. 浮层渲染出**卡片外观**（`bg-card` + 12px 圆角 + 边框 + 阴影 + 圆角裁切）；
 * 2. **每个时区一行**，行间有**发丝线**；
 * 3. 头部 = **抓手 + 品牌徽章 + 标题** + 右上角**两个图标按钮**（`Pin` / `X`）——
 *    MUST NOT 是文字按钮，MUST NOT 存在**浮层级**的复制按钮（复制已下沉到行内，
 *    FR-030 / O15）；
 * 4. 每行末尾一个**复制**图标，**靠右成一条固定轨道**（所有行同一尺寸档）；
 * 5. 五个按钮的**无障碍名称**（`Pin overlay` / `Unpin overlay` / `Close overlay` /
 *    `Copy this row`，FR-027 / O14）；
 * 6. 头部**没有**「Pinned」文字标签 —— 固定状态由固定按钮自己表达
 *    （图标空心/实心 + 激活底 + `aria-pressed`）；
 * 7. 点**某一行**的复制图标 → 复制的是**该行自己**的文本，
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
  it('渲染出卡片外观：bg-card + 12px 圆角 + 边框 + 阴影（且圆角裁切）', () => {
    renderOverlay();

    const panel = document.querySelector('[data-slot="overlay-panel"]');
    expect(panel).not.toBeNull();

    const className = panel?.className ?? '';
    expect(className).toContain('bg-card');
    expect(className).toContain('rounded-[12px]');
    expect(className).toContain('border');
    expect(className).toContain('shadow-[var(--overlay-shadow)]');
    // 头部淡蓝底 MUST 被卡片圆角裁住，否则会「贴了个方块」
    expect(className).toContain('overflow-hidden');
    // 宽度 MUST NOT 写死（时间格式用户可配）→ 给下限、留上限
    expect(className).toContain('min-w-[292px]');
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

    // 数值 13.5px，但 **MUST NOT 加粗**（用户拍板）—— 层级靠字号 + 颜色
    const value = first?.querySelector('[data-slot="overlay-time"]');
    expect(value?.className).toContain('text-[13.5px]');
    expect(value?.className).not.toContain('font-semibold');
    expect(value?.className).not.toContain('font-bold');

    // 标签 11px / 500 淡色
    const labelEl = first?.querySelector('[data-slot="overlay-label"]');
    expect(labelEl?.className).toContain('text-[11px]');
    expect(labelEl?.className).toContain('text-muted-foreground');
  });

  it('行之间有发丝线，末行没有（改版稿的「1px 细分割线」）', () => {
    renderOverlay();

    const rows = [...document.querySelectorAll('[data-slot="overlay-row"]')];
    for (const row of rows) {
      expect(row.className).toContain('border-b');
      expect(row.className).toContain('border-[hsl(var(--overlay-tint-hairline))]');
    }
    // 末行 MUST NOT 有下边框（否则卡片底部多一条线）
    expect(rows.at(-1)?.className).toContain('last:border-b-0');
  });

  it('有头部行：抓手 + 标题「Time Lens」+ 浮层级动作（MUST NOT 有品牌图标）', () => {
    renderOverlay();

    const header = document.querySelector('[data-slot="overlay-header"]');
    expect(header).not.toBeNull();

    // 头部 MUST 有标题
    const title = header?.querySelector('[data-slot="overlay-title"]');
    expect(title?.textContent).toBe('Time Lens');

    // 标题是 12px/600 —— 头部整体降级，把视觉重心让给「数值」
    expect(title?.className).toContain('text-[12px]');
    expect(title?.className).toContain('font-semibold');

    // 头部 MUST NOT 有品牌图标（用户拍板）—— 完整品牌 SVG 在小尺寸下会糊，
    // 18px 的简化徽章也仍是多余的视觉重量
    expect(header?.querySelector('[data-slot="overlay-badge"]')).toBeNull();
    // 标题里 MUST NOT 嵌 SVG
    expect(title?.querySelector('svg')).toBeNull();

    // 头部 MUST 有拖拽抓手（纯装饰）
    expect(header?.querySelector('svg')).not.toBeNull();

    // 动作按钮在头部行里（右对齐），不在任何时区行里
    const actions = header?.querySelector('[data-slot="overlay-actions"]');
    expect(actions).not.toBeNull();
    expect(within(actions as HTMLElement).getAllByRole('button')).toHaveLength(2);

    // 每个时区行里 MUST NOT 出现 Pin / Close
    for (const row of document.querySelectorAll('[data-slot="overlay-row"]')) {
      expect(
        within(row as HTMLElement).queryByRole('button', { name: /Pin overlay|Unpin overlay/ }),
      ).toBeNull();
      expect(
        within(row as HTMLElement).queryByRole('button', { name: 'Close overlay' }),
      ).toBeNull();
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
      // 圆角矩形（改版稿：图标按钮统一圆角矩形，不是圆形）
      expect(button.className).toContain('rounded-[6px]');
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

  it('复制按钮靠右成一条固定轨道：所有行同尺寸档（28×28）', () => {
    renderOverlay();

    const buttons = screen.getAllByRole('button', { name: 'Copy this row' });
    for (const button of buttons) {
      expect(button.className).toContain('h-[28px]');
      expect(button.className).toContain('w-[28px]');
      expect(button.className).toContain('shrink-0');
    }

    // 每行的复制按钮 MUST 是该行的**最后一个**元素（靠右成列）
    for (const row of document.querySelectorAll('[data-slot="overlay-row"]')) {
      const children = [...(row as HTMLElement).children];
      const copy = within(row as HTMLElement).getByRole('button', { name: 'Copy this row' });
      expect(children.at(-1)).toBe(copy);
      // 行用 space-between 把复制按钮推到右边
      expect((row as HTMLElement).className).toContain('justify-between');
    }
  });

  it('五个按钮都有可读的无障碍名称（FR-027 / O14）', () => {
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

  /**
   * 头部 MUST NOT 有「**Pinned**」文字标签（2026-12-30 用户拍板）。
   *
   * ⚠️ 固定状态由**固定按钮自己**表达（图标空心/实心 + 激活底 + `aria-pressed`），
   *   文字标签是多余的 —— 标题行只讲「Time Lens」一个信息。
   */
  it('头部 MUST NOT 有「Pinned」文字标签（固定状态由按钮自己表达）', () => {
    const { unmount } = renderOverlay();

    expect(document.querySelector('[data-slot="overlay-pin-tag"]')).toBeNull();
    // 整个浮层里都不该再有这行字
    expect(document.body.textContent).not.toContain('Pinned');

    unmount();

    renderOverlay({ pinned: true });
    expect(document.querySelector('[data-slot="overlay-pin-tag"]')).toBeNull();
    expect(document.body.textContent).not.toContain('Pinned');
  });

  it('固定状态由按钮自己表达：`aria-pressed` 随固定与否翻转', () => {
    const { unmount } = renderOverlay();

    expect(screen.getByRole('button', { name: 'Pin overlay' }).getAttribute('aria-pressed')).toBe(
      'false',
    );

    unmount();

    renderOverlay({ pinned: true });
    expect(screen.getByRole('button', { name: 'Unpin overlay' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  /**
   * 固定按钮的图标：**未固定 = 空心**，**已固定 = 实心**（飞书云文档的置顶图标）。
   *
   * ⚠️ 守的是「**状态**」的隐喻 —— 同一个 `Pin` 字形，只靠填充区分；
   *   MUST NOT 换成一个带斜杠的 `PinOff`（那是「动作」的隐喻）。
   */
  it('固定按钮：未固定时空心、已固定时实心（同一个字形，靠填充表达状态）', () => {
    const { unmount } = renderOverlay();

    const unpinnedIcon = screen.getByRole('button', { name: 'Pin overlay' }).querySelector('svg');
    // 空心 = 不填充
    expect(unpinnedIcon?.getAttribute('fill')).toBe('none');
    // 未固定时描边是常规档（2）
    expect(unpinnedIcon?.getAttribute('stroke-width')).toBe('2');

    unmount();

    renderOverlay({ pinned: true });
    const pinnedIcon = screen.getByRole('button', { name: 'Unpin overlay' }).querySelector('svg');
    // 实心 = 填充当前文字色（跟着按钮的颜色走）
    expect(pinnedIcon?.getAttribute('fill')).toBe('currentColor');
    // 实心时描边 MUST 收窄（描边居中于轮廓，否则 14px 下会糊成一坨）
    expect(pinnedIcon?.getAttribute('stroke-width')).toBe('1.5');
  });

  it('固定按钮 MUST NOT 用带斜杠的 `PinOff` 图标（那是「动作」而非「状态」的隐喻）', () => {
    const { unmount } = renderOverlay();

    // lucide 的类名带图标名 —— `PinOff` 会渲染成 `lucide-pin-off`
    expect(screen.getByRole('button', { name: 'Pin overlay' }).innerHTML).not.toContain('pin-off');

    unmount();

    renderOverlay({ pinned: true });
    expect(screen.getByRole('button', { name: 'Unpin overlay' }).innerHTML).not.toContain(
      'pin-off',
    );
  });

  it('有 notice 时显示**可见提示**（role=status），6 秒后自动收起', () => {
    vi.useFakeTimers();
    try {
      renderOverlay({ notice: { text: 'Pinned limit reached.', seq: 1 } });

      const notice = document.querySelector('[data-slot="overlay-notice"]');
      expect(notice).not.toBeNull();
      expect(notice?.textContent).toBe('Pinned limit reached.');
      // 无障碍：读屏软件会念出来
      expect(notice?.getAttribute('role')).toBe('status');

      // 6 秒后自动收起
      act(() => {
        vi.advanceTimersByTime(6000);
      });
      expect(document.querySelector('[data-slot="overlay-notice"]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('notice 文案相同时也要**重新**显示（靠 seq 区分，FR-047）', () => {
    vi.useFakeTimers();
    try {
      const { rerender } = renderOverlay({ notice: { text: 'Pinned limit reached.', seq: 1 } });
      expect(document.querySelector('[data-slot="overlay-notice"]')).not.toBeNull();

      act(() => {
        vi.advanceTimersByTime(6000);
      });
      expect(document.querySelector('[data-slot="overlay-notice"]')).toBeNull();

      // 同样的文案，但 seq 变了 → MUST 重新显示
      rerender(
        createElement(OverlayRoot, {
          rows: ROWS,
          pinned: false,
          notice: { text: 'Pinned limit reached.', seq: 2 },
          onPin: vi.fn(),
          onUnpin: vi.fn(),
          onClose: vi.fn(),
          onCopy: vi.fn(async () => true),
        }),
      );
      expect(document.querySelector('[data-slot="overlay-notice"]')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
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
