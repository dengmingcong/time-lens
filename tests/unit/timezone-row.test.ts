import { act, cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TimezoneRow from '../../src/components/TimezoneRow';
import { TooltipProvider } from '../../src/components/ui/tooltip';
import type { ReorderHandleProps } from '../../src/components/use-reorder';

/**
 * 时区行的结构与交互单测（tasks.md T038）。
 *
 * 覆盖：两行结构、第 1 行**没有**删除按钮、复制后图标变对勾并在约 2 秒后复原、
 * 删除为**行内确认**（MUST NOT 出现弹窗）。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const LABEL = '(UTC+08:00) Asia/Shanghai';
const TIME_TEXT = '2024-01-08 12:00:00';

/** 构造一个可用的拖拽手柄 props。 */
const DRAG_HANDLE_PROPS: ReorderHandleProps = {
  onPointerDown: () => undefined,
  onPointerMove: () => undefined,
  onPointerUp: () => undefined,
  onPointerCancel: () => undefined,
  onKeyDown: () => undefined,
  className: '',
  tabIndex: 0,
  role: 'button',
  'aria-label': 'Reorder time zone',
  'aria-roledescription': 'Sortable item',
};

interface RenderOptions {
  /** 是否**可以**删除（只剩 1 条时为 false）。 */
  canDelete?: boolean;
  deleting?: boolean;
}

/** 渲染一行并返回容器与回调记录。 */
function renderRow(options: RenderOptions = {}): {
  container: HTMLElement;
  onRequestDelete: ReturnType<typeof vi.fn>;
  onCancelDelete: ReturnType<typeof vi.fn>;
  onConfirmDelete: ReturnType<typeof vi.fn>;
  onCopy: ReturnType<typeof vi.fn>;
} {
  const onRequestDelete = vi.fn();
  const onCancelDelete = vi.fn();
  const onConfirmDelete = vi.fn();
  const onCopy = vi.fn();

  const { container } = render(
    createElement(TooltipProvider, {
      delayDuration: 200,
      children: createElement(TimezoneRow, {
        timezoneId: 'Asia/Shanghai',
        label: LABEL,
        timeText: TIME_TEXT,
        canDelete: options.canDelete ?? true,
        deleting: options.deleting ?? false,
        dragging: false,
        dimmed: false,
        offset: 0,
        dragHandleProps: DRAG_HANDLE_PROPS,
        onRequestDelete,
        onCancelDelete,
        onConfirmDelete,
        onCopy,
      }),
    }),
  );

  return { container, onRequestDelete, onCancelDelete, onConfirmDelete, onCopy };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('两行结构', () => {
  it('第 1 行 = 完整格式时区名；第 2 行 = 时间字符串 + 操作区（复制 / 删除）', () => {
    const { container } = renderRow();

    const label = container.textContent ?? '';
    expect(label).toContain(LABEL);
    expect(label).toContain(TIME_TEXT);

    expect(container.querySelector('[aria-label="Delete this timezone"]')).not.toBeNull();
    // 删除图标 MUST 是**垃圾桶**（业界通用的「删除」符号）
    expect(container.querySelector('.lucide-trash-2')).not.toBeNull();
    expect(container.querySelector('.lucide-minus')).toBeNull();
    expect(container.querySelector('.lucide-x')).toBeNull();
    expect(container.querySelector('[aria-label="Copy this time"]')).not.toBeNull();
  });

  it('两个操作按钮 MUST 在**同一行**（时间串那一行），且中间留出间距', () => {
    const { container } = renderRow();

    const copy = container.querySelector('[aria-label="Copy this time"]');
    const remove = container.querySelector('[aria-label="Delete this timezone"]');

    // 复制的是**时间串** → 按钮 MUST 与它在同一行
    const time = Array.from(container.querySelectorAll('span')).find(
      (span) => span.textContent === TIME_TEXT,
    );
    expect(copy?.parentElement?.parentElement).toBe(time?.parentElement);

    // 破坏性动作 MUST 离无害动作远一点（NN/g）：间距 ≥ 6px
    const actions = copy?.parentElement;
    expect(actions?.getAttribute('class')).toContain('gap-2');
    // 删除 MUST 排在**最后**（最右）
    expect(actions?.lastElementChild?.contains(remove as Node)).toBe(true);
  });

  it('时间字符串使用 muted-foreground（契约约束 26）', () => {
    const { container } = renderRow();

    // 时间字符串是**第 2 行**那个 —— MUST NOT 只按 class 找（删除按钮也用中性色）
    const time = Array.from(container.querySelectorAll('span')).find(
      (span) => span.textContent === TIME_TEXT,
    );
    expect(time?.getAttribute('class')).toContain('text-muted-foreground');
  });

  it('删除按钮 MUST NOT 压成「置灰」的样子（半透明 = 看着像禁用）', () => {
    const { container } = renderRow();

    const remove = container.querySelector('[aria-label="Delete this timezone"]');
    const className = remove?.getAttribute('class') ?? '';
    // 中性色，但**满不透明** —— 半透明的中性色看着像「不可点」
    expect(className).toContain('text-muted-foreground');
    expect(className).not.toContain('text-muted-foreground/');
    // 半透明 = 看着像「禁用」（`disabled:opacity-50` 是基类自带的，不算）
    expect(className).not.toMatch(/\sopacity-/);
  });

  it('左侧有拖拽手柄', () => {
    const { container } = renderRow();

    expect(container.querySelector('[aria-label="Reorder time zone"]')).not.toBeNull();
  });
});

describe('只剩一条时不能删', () => {
  it('删除按钮**一直渲染**（布局永远稳定，MUST NOT 靠少一个按钮来对齐）', () => {
    const { container } = renderRow({ canDelete: false });

    const remove = container.querySelector('[aria-label="Delete this timezone"]');
    expect(remove).not.toBeNull();
    // 不可删时 MUST 标记出来
    expect(remove?.getAttribute('aria-disabled')).toBe('true');
  });

  it('不可删时点击 MUST NOT 触发删除', () => {
    const { container, onRequestDelete } = renderRow({ canDelete: false });

    const remove = container.querySelector<HTMLButtonElement>(
      '[aria-label="Delete this timezone"]',
    );
    act(() => {
      remove?.click();
    });

    expect(onRequestDelete).not.toHaveBeenCalled();
  });

  it('可删时按钮可点（不进确认态，由上层决定）', () => {
    const { container, onRequestDelete } = renderRow({ canDelete: true });

    const remove = container.querySelector<HTMLButtonElement>(
      '[aria-label="Delete this timezone"]',
    );
    expect(remove?.getAttribute('aria-disabled')).toBeNull();

    act(() => {
      remove?.click();
    });
    expect(onRequestDelete).toHaveBeenCalledTimes(1);
  });
});

describe('复制反馈', () => {
  it('点击复制后图标变对勾，约 2 秒后复原', () => {
    const { container, onCopy } = renderRow();

    const copyButton = container.querySelector<HTMLButtonElement>('[aria-label="Copy this time"]');
    expect(copyButton).not.toBeNull();

    act(() => {
      copyButton?.click();
    });

    expect(onCopy).toHaveBeenCalledTimes(1);
    // 对勾：`.lucide-check`；复制图标：`.lucide-copy`
    expect(container.querySelector('.lucide-check')).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(1900);
    });
    expect(container.querySelector('.lucide-check')).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(container.querySelector('.lucide-check')).toBeNull();
    expect(container.querySelector('.lucide-copy')).not.toBeNull();
  });
});

describe('行内删除确认', () => {
  it('进入确认态后显示提示与 Delete / Cancel，且不出现弹窗', () => {
    const { container } = renderRow({ deleting: true });

    const text = container.textContent ?? '';
    expect(text).toContain('Delete this timezone?');
    expect(text).toContain('Delete');
    expect(text).toContain('Cancel');

    // MUST NOT 使用弹窗
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it('确认态下替换掉原来的删除按钮', () => {
    const { container } = renderRow({ deleting: true });

    expect(container.querySelector('[aria-label="Delete this timezone"]')).toBeNull();
  });

  it('确认与取消都会回调', () => {
    const { container, onConfirmDelete, onCancelDelete } = renderRow({ deleting: true });

    const buttons = Array.from(container.querySelectorAll('button'));
    const confirm = buttons.find((button) => button.textContent === 'Delete');
    const cancel = buttons.find((button) => button.textContent === 'Cancel');

    act(() => {
      confirm?.click();
    });
    act(() => {
      cancel?.click();
    });

    expect(onConfirmDelete).toHaveBeenCalledTimes(1);
    expect(onCancelDelete).toHaveBeenCalledTimes(1);
  });
});
