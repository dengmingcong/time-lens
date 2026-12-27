import { act, cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ConverterInput from '../../src/components/ConverterInput';
import ModeToggle from '../../src/components/ModeToggle';

/**
 * 转换器输入区与模式切换的单测（用户反馈第 3 / 4 / 5 条）。
 *
 * - 弹窗打开时 MUST **不**自动聚焦输入框（用户自己点击后再选中）；
 * - 切换方向时同样 MUST NOT 聚焦；
 * - 模式按钮 MUST 用「说清是哪种时间」的文案，且首字母大写。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  cleanup();
});

describe('ConverterInput', () => {
  it('弹窗打开时 MUST NOT 自动聚焦输入框', () => {
    const { container } = render(
      createElement(ConverterInput, {
        mode: 'timestamp',
        value: '1704686400.123',
        onChange: () => undefined,
        onRefresh: () => undefined,
        onApply: () => undefined,
        error: null,
      }),
    );

    const input = container.querySelector('input');
    expect(input).not.toBeNull();
    expect(document.activeElement).not.toBe(input);
  });

  it('刷新按钮 MUST 在**输入框里面**（与输入框同一个边框）', () => {
    const { container } = render(
      createElement(ConverterInput, {
        mode: 'timestamp',
        value: '1704686400.123',
        onChange: () => undefined,
        onRefresh: () => undefined,
        onApply: () => undefined,
        error: null,
      }),
    );

    const input = container.querySelector('input');
    const refresh = container.querySelector('[aria-label="Refresh to the current time"]');
    expect(input).not.toBeNull();
    expect(refresh).not.toBeNull();

    // 两者 MUST 共用同一个**定位容器**（`relative`）—— 按钮是**画在输入框里**的
    const frame = input?.parentElement;
    expect(frame?.getAttribute('class')).toContain('relative');
    expect(frame?.contains(refresh as HTMLElement)).toBe(true);
    // 按钮 MUST 是**绝对定位**贴在输入框右端，而不是并排的兄弟节点
    expect(refresh?.getAttribute('class')).toContain('absolute');

    // 输入框 MUST 给按钮留出位置（文字 MUST NOT 跑到按钮底下）
    // ⚠️ Unix Time 方向：文字最多写到离左边 112px（给右边的状态列让位）
    expect(input?.getAttribute('class')).toContain('pr-[calc(100%_-_113px)]');
  });

  it('输入框里的文字 MUST 是 **12px**（`text-xs`，契约 §2.2 的「正文」档）', () => {
    const { container } = render(
      createElement(ConverterInput, {
        mode: 'timestamp',
        value: '1704686400.123',
        onChange: () => undefined,
        onRefresh: () => undefined,
        onApply: () => undefined,
        error: null,
      }),
    );

    const input = container.querySelector('input');
    const tokens = (input?.getAttribute('class') ?? '').split(/\s+/);
    expect(tokens).toContain('text-xs');
    // MUST NOT 再用 14px（`text-sm`）—— 时间戳在 32px 高的框里显得过大
    // （注意 `file:text-sm` 是「选文件时的字号」，与输入值无关）
    expect(tokens).not.toContain('text-sm');
  });
});

describe('ConverterInput —— Date & Time 方向', () => {
  const datetimeProps = {
    mode: 'datetime' as const,
    value: '2024-01-08T04:00:00',
    onChange: () => undefined,
    onRefresh: () => undefined,
    onApply: () => undefined,
    error: null,
    inputTimezone: 'Asia/Shanghai',
    onTimezoneChange: () => undefined,
  };

  it('输入框 MUST 是**原生日期时间选择控件**（`datetime-local`）', () => {
    const { container } = render(createElement(ConverterInput, datetimeProps));

    const input = container.querySelector('input');
    expect(input?.getAttribute('type')).toBe('datetime-local');
    // 秒可编辑 → `step="1"`（与 openreplay 的 timestamp converter 一致）
    expect(input?.getAttribute('step')).toBe('1');
  });

  it('刷新键 MUST 仍在输入框**内部**，但 MUST NOT 压住原生选择器图标', () => {
    const { container } = render(createElement(ConverterInput, datetimeProps));

    const input = container.querySelector('input');
    const refresh = container.querySelector('[aria-label="Refresh to the current time"]');
    expect(refresh).not.toBeNull();

    // 两者共用同一个**定位容器** —— 按钮是**画在输入框里**的
    const frame = input?.parentElement;
    expect(frame?.getAttribute('class')).toContain('relative');
    expect(frame?.contains(refresh as HTMLElement)).toBe(true);

    // 输入框 MUST 给「刷新键 + 日历键」都留出位置（`pr-11` = 44px）
    expect(input?.getAttribute('class')).toContain('pr-11');
    // 刷新键 MUST 在输入框**最右端**（`right-1` = 4px）
    expect(refresh?.getAttribute('class')).toContain('right-1');
  });

  it('原生日历图标 MUST 被隐藏，改用**自建**的日历按钮（UA 图标位置随平台变）', () => {
    const { container } = render(createElement(ConverterInput, datetimeProps));

    const input = container.querySelector('input');
    // 隐藏 UA 自绘图标的开关（规则在 `src/style.css`）
    expect(input?.getAttribute('data-native-picker-hidden')).toBe('true');

    // 自建的日历按钮：在输入框内部，排在刷新键左边（`right-6` = 24px）
    const calendar = container.querySelector('[aria-label="Open date and time picker"]');
    expect(calendar).not.toBeNull();
    expect(input?.parentElement?.contains(calendar as HTMLElement)).toBe(true);
    expect(calendar?.getAttribute('class')).toContain('right-6');

    // 两个按钮各占 24px 槽位 → 永远不会重叠
    const refresh = container.querySelector('[aria-label="Refresh to the current time"]');
    expect(calendar?.getAttribute('class')).toContain('absolute');
    expect(refresh?.getAttribute('class')).toContain('absolute');
  });

  it('点日历按钮 MUST 调 `showPicker()`（打开原生选择器），出错则退化为聚焦', () => {
    const { container } = render(createElement(ConverterInput, datetimeProps));

    const input = container.querySelector('input') as HTMLInputElement;
    const calendar = container.querySelector(
      '[aria-label="Open date and time picker"]',
    ) as HTMLElement;
    const showPicker = vi.fn();
    (input as HTMLInputElement & { showPicker?: () => void }).showPicker = showPicker;

    act(() => {
      calendar.click();
    });

    expect(showPicker).toHaveBeenCalled();
  });

  it('输入框**左边** MUST 有时区选择框（FR-062）', () => {
    const { container } = render(createElement(ConverterInput, datetimeProps));

    const trigger = container.querySelector('[aria-label="Input time zone"]');
    expect(trigger).not.toBeNull();
    // 显示当前选中的时区（IANA 标识）
    expect(trigger?.textContent).toContain('Asia/Shanghai');

    // 位置：时区选择框在**输入框左边**（同一行）
    // ⚠️ jsdom 没有布局引擎（`getBoundingClientRect()` 恒为 0）→ 用**DOM 顺序**断言
    const input = container.querySelector('input');
    expect(input).not.toBeNull();
    const follows = trigger?.compareDocumentPosition(input as Node) ?? 0;
    expect(follows & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // 两者同属一行（同一个 flex 容器）
    const zoneRoot = trigger?.closest('div.shrink-0');
    expect(zoneRoot?.parentElement).toBe(input?.parentElement?.parentElement);
  });

  it('Unix Time 方向 MUST NOT 出现时区选择框', () => {
    const { container } = render(
      createElement(ConverterInput, {
        mode: 'timestamp',
        value: '1704686400.123',
        onChange: () => undefined,
        onRefresh: () => undefined,
        onApply: () => undefined,
        error: null,
      }),
    );

    expect(container.querySelector('[aria-label="Input time zone"]')).toBeNull();
    expect(container.querySelector('input')?.getAttribute('type')).not.toBe('datetime-local');
  });
});

describe('ConverterInput —— 应用键（✓）', () => {
  const datetimeProps = {
    mode: 'datetime' as const,
    value: '2024-01-08T04:00:00',
    onChange: () => undefined,
    onRefresh: () => undefined,
    onApply: () => undefined,
    error: null,
    inputTimezone: 'Asia/Shanghai',
    onTimezoneChange: () => undefined,
  };

  it('MUST 在**输入框后面**（DOM 顺序：输入框 → 应用键），且两个方向都有', () => {
    for (const mode of ['timestamp', 'datetime'] as const) {
      const { container } = render(
        createElement(ConverterInput, {
          ...datetimeProps,
          mode,
          ...(mode === 'timestamp' ? { inputTimezone: undefined } : {}),
        }),
      );

      const input = container.querySelector('input');
      const apply = container.querySelector('[aria-label="Apply to the time zones below"]');
      expect(input).not.toBeNull();
      expect(apply).not.toBeNull();

      // 应用键 MUST 排在输入框**之后**
      const order = apply?.compareDocumentPosition(input as Node) ?? 0;
      expect(order & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();

      // MUST NOT 画在输入框**里面**（它的动作作用于下面的清单，不是输入框本身）
      expect(input?.parentElement?.contains(apply as HTMLElement)).toBe(false);

      cleanup();
    }
  });

  it('图标 MUST 是 **回车箭头**（`CornerDownLeft`），MUST NOT 再是「↓ 到横线」或对勾', () => {
    for (const mode of ['timestamp', 'datetime'] as const) {
      const { container } = render(
        createElement(ConverterInput, {
          ...datetimeProps,
          mode,
          ...(mode === 'timestamp' ? { inputTimezone: undefined } : {}),
        }),
      );

      const apply = container.querySelector('[aria-label="Apply to the time zones below"]');
      const svg = apply?.querySelector('svg');
      expect(svg).not.toBeNull();
      // lucide 的 `CornerDownLeft`：键盘上那个 ⏎（横线 + 折角 + 箭头）
      expect(svg?.innerHTML).toContain('M20 4v7a4 4 0 0 1-4 4H4');
      expect(svg?.innerHTML).toContain('m9 10-5 5 5 5');
      // 「↓ 到横线」（`ArrowDownToLine`）MUST NOT 再出现 —— 看着像**下载**图标
      expect(svg?.innerHTML).not.toContain('M12 17V3');
      expect(svg?.innerHTML).not.toContain('M19 21H5');
      // 对勾（`Check`）MUST NOT 再出现
      expect(svg?.innerHTML).not.toContain('M20 6 9 17l-5-5');
      // 旧箭头（`ArrowRight`）MUST NOT 再出现
      expect(svg?.innerHTML).not.toContain('M5 12h14');

      cleanup();
    }
  });

  it('点应用键 MUST 调 `onApply`', () => {
    const onApply = vi.fn();
    const { container } = render(createElement(ConverterInput, { ...datetimeProps, onApply }));

    const apply = container.querySelector('[aria-label="Apply to the time zones below"]');
    act(() => {
      apply?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('输入框里按 **Enter** MUST 等同于点应用键（两个方向都要）', () => {
    for (const mode of ['timestamp', 'datetime'] as const) {
      const onApply = vi.fn();
      const { container } = render(
        createElement(ConverterInput, {
          ...datetimeProps,
          mode,
          onApply,
          ...(mode === 'timestamp' ? { inputTimezone: undefined } : {}),
        }),
      );

      const input = container.querySelector('input');
      act(() => {
        input?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }),
        );
      });

      expect(onApply).toHaveBeenCalledTimes(1);

      cleanup();
    }
  });

  it('按 Enter 后输入框 MUST **失焦**（提交完了不该还留着插入符）', () => {
    for (const mode of ['timestamp', 'datetime'] as const) {
      const { container } = render(
        createElement(ConverterInput, {
          ...datetimeProps,
          mode,
          ...(mode === 'timestamp' ? { inputTimezone: undefined } : {}),
        }),
      );

      const input = container.querySelector('input') as HTMLInputElement;
      act(() => {
        input.focus();
      });
      expect(document.activeElement).toBe(input);

      act(() => {
        input.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }),
        );
      });

      expect(document.activeElement).not.toBe(input);

      cleanup();
    }
  });

  it('按**别的键** MUST NOT 触发应用', () => {
    const onApply = vi.fn();
    const { container } = render(createElement(ConverterInput, { ...datetimeProps, onApply }));

    const input = container.querySelector('input');
    act(() => {
      input?.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', bubbles: true }));
    });

    expect(onApply).not.toHaveBeenCalled();
  });

  it('**输入法组字中**按 Enter MUST NOT 触发应用（那时的回车是「确认候选词」）', () => {
    const onApply = vi.fn();
    const { container } = render(createElement(ConverterInput, { ...datetimeProps, onApply }));

    const input = container.querySelector('input');
    act(() => {
      input?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          bubbles: true,
          isComposing: true,
        }),
      );
    });

    expect(onApply).not.toHaveBeenCalled();
  });

  it('有**未应用的改动**时 MUST 点亮（`bg-primary`）；没有时 MUST 是幽灵按钮', () => {
    const { container, rerender } = render(
      createElement(ConverterInput, { ...datetimeProps, pending: false }),
    );

    const apply = () => container.querySelector('[aria-label="Apply to the time zones below"]');
    expect(apply()?.getAttribute('class')).not.toContain('bg-primary');

    act(() => {
      rerender(createElement(ConverterInput, { ...datetimeProps, pending: true }));
    });

    // 有未应用的改动 → 按钮 MUST 显眼（否则用户改完就忘了点）
    expect(apply()?.getAttribute('class')).toContain('bg-primary');
  });
});

describe('ModeToggle', () => {
  it('两个按钮 MUST 用说清「是哪种时间」的文案', () => {
    const { container } = render(
      createElement(ModeToggle, {
        value: 'timestamp',
        onValueChange: () => undefined,
      }),
    );

    const text = container.textContent ?? '';
    expect(text).toContain('Unix Time');
    expect(text).toContain('Date & Time');
    // 旧文案 MUST NOT 再出现
    expect(text).not.toContain('Timestamp');
    expect(text).not.toContain('Datetime');
  });

  it('切换方向时输入框 MUST NOT 获得焦点', () => {
    const { container, rerender } = render(
      createElement(ConverterInput, {
        mode: 'timestamp',
        value: '1704686400.123',
        onChange: () => undefined,
        onRefresh: () => undefined,
        onApply: () => undefined,
        error: null,
      }),
    );

    const input = container.querySelector('input');
    expect(input).not.toBeNull();

    act(() => {
      rerender(
        createElement(ConverterInput, {
          mode: 'datetime',
          value: '2024-01-08T04:00:00.000Z',
          onChange: () => undefined,
          onRefresh: () => undefined,
          onApply: () => undefined,
          error: null,
        }),
      );
    });

    expect(document.activeElement).not.toBe(input);
  });
});
