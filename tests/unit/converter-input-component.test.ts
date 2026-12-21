import { act, cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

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
        error: null,
      }),
    );

    const input = container.querySelector('input');
    expect(input).not.toBeNull();
    expect(document.activeElement).not.toBe(input);
  });

  it('输入框与刷新按钮之间 MUST 有间距（focus 时不挤）', () => {
    const { container } = render(
      createElement(ConverterInput, {
        mode: 'timestamp',
        value: '1704686400.123',
        onChange: () => undefined,
        onRefresh: () => undefined,
        error: null,
      }),
    );

    const row = container.querySelector('input')?.parentElement;
    expect(row?.className).toContain('gap-2');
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
          error: null,
        }),
      );
    });

    expect(document.activeElement).not.toBe(input);
  });
});
