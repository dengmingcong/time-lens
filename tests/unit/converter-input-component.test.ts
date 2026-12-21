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

  it('刷新按钮 MUST 在**输入框里面**（与输入框同一个边框）', () => {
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
    expect(input?.getAttribute('class')).toContain('pr-9');
  });

  it('输入框里的文字 MUST 是 **12px**（`text-xs`，契约 §2.2 的「正文」档）', () => {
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
    const tokens = (input?.getAttribute('class') ?? '').split(/\s+/);
    expect(tokens).toContain('text-xs');
    // MUST NOT 再用 14px（`text-sm`）—— 时间戳在 32px 高的框里显得过大
    // （注意 `file:text-sm` 是「选文件时的字号」，与输入值无关）
    expect(tokens).not.toContain('text-sm');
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
