import { act, cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ConverterInput from '../../src/components/ConverterInput';
import { describeTimestampDigits } from '../../src/components/converter-actions';

/**
 * **时间戳输入框里的「位数计数器」**（用户反馈第 1 条）。
 *
 * - 常驻显示当前输入的**位数**（数**小数点前**的数字 —— 用户拍板）；
 * - 绿 = 10 / 13 位；黄 = 差一位；红 = 明显不对；
 * - 悬停有提示（该输几位）。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  cleanup();
});

/** 这一层里有没有「透明镜像」（用来让计数器跟着文字跑）。 */
function container_has_mirror(container: HTMLElement): boolean {
  return container.querySelector('span.text-transparent') !== null;
}

/** 渲染输入区（Unix Time 方向）。 */
function renderInput(value: string): {
  container: HTMLElement;
  rerender: (ui: React.ReactElement) => void;
} {
  const { container, rerender } = render(
    createElement(ConverterInput, {
      mode: 'timestamp',
      value,
      onChange: () => undefined,
      onRefresh: () => undefined,
      onApply: () => undefined,
      error: null,
    }),
  );
  return { container, rerender };
}

describe('describeTimestampDigits —— 计数与配色', () => {
  it('数的是**小数点前**的数字个数（小数位不算进「位数」）', () => {
    expect(describeTimestampDigits('1765900000').digits).toBe(10);
    expect(describeTimestampDigits('1765900000000').digits).toBe(13);
    // 「10 位带小数」→ 10 位
    expect(describeTimestampDigits('1765900000.123').digits).toBe(10);
    expect(describeTimestampDigits('1765900000.1').digits).toBe(10);
  });

  it('10 位 / 13 位 → **绿**', () => {
    expect(describeTimestampDigits('1765900000').state).toBe('good');
    expect(describeTimestampDigits('1765900000000').state).toBe('good');
    // 「10 位带小数」也是合法形态 → 绿
    expect(describeTimestampDigits('1765900000.123').state).toBe('good');
    expect(describeTimestampDigits('1765900000.1').state).toBe('good');
  });

  it('差一位 → **黄**（9 / 11 / 12 位）', () => {
    expect(describeTimestampDigits('176590000').state).toBe('warn');
    expect(describeTimestampDigits('17659000000').state).toBe('warn');
    expect(describeTimestampDigits('176590000000').state).toBe('warn');
  });

  it('13 位 + 小数 → **黄**（引擎不认：小数毫秒部分只属于秒级）', () => {
    const info = describeTimestampDigits('1765900000000.123');
    expect(info.state).toBe('warn');
    expect(info.digits).toBe(13);
  });

  it('明显不对 → **红**（≤8 位、≥14 位、混入非数字字符）', () => {
    expect(describeTimestampDigits('1765900').state).toBe('bad');
    expect(describeTimestampDigits('17659000000000').state).toBe('bad');
    expect(describeTimestampDigits('17659000ab').state).toBe('bad');
    expect(describeTimestampDigits('17.65.90').state).toBe('bad');
  });

  it('空 → 灰（`empty`，不是红）', () => {
    expect(describeTimestampDigits('').state).toBe('empty');
    expect(describeTimestampDigits('   ').state).toBe('empty');
    expect(describeTimestampDigits('').digits).toBe(0);
  });

  it('说明 MUST 与数字**不矛盾**（用户反馈：「13 位加小数时提示没法匹配上」）', () => {
    // 数字写着 13 → 说明 MUST NOT 说「用 10 或 13 位」
    const thirteen = describeTimestampDigits('1765900000000.123');
    expect(thirteen.note).not.toContain('use 10 or 13');
    expect(thirteen.note).toContain('no fraction after 13');

    // 数字写着 9 → 说明该说「用 10 或 13 位」
    expect(describeTimestampDigits('176590000').note).toContain('use 10 or 13');

    // 数字写着 10 且合法 → 说明「10 或 13 是对的」
    expect(describeTimestampDigits('1765900000').note).toContain('is correct');
    expect(describeTimestampDigits('1765900000.123').note).toContain('is correct');
  });

  it('说明 MUST 按**形态**分别给（每种形态都能对上号）', () => {
    expect(describeTimestampDigits('1765900000').note).toBe('digits - 10 or 13 is correct');
    expect(describeTimestampDigits('1765900000000').note).toBe('digits - 10 or 13 is correct');
    expect(describeTimestampDigits('1765900000.123').note).toBe('digits - 10 or 13 is correct');
    expect(describeTimestampDigits('1765900000000.123').note).toBe('digits - no fraction after 13');
    expect(describeTimestampDigits('176590000').note).toBe('digits - use 10 or 13 digits');
    expect(describeTimestampDigits('1765900').note).toBe('digits - use 10 or 13 digits');
    // 小数点打了但小数没写完
    expect(describeTimestampDigits('1765900000.').note).toBe('digits - finish the fraction');
    // 混进了非数字字符
    expect(describeTimestampDigits('17659000ab').note).toBe('digits - numbers only');
  });

  it('「绿」MUST 与解析器认得的形态**一致**（计数器说绿、解析却失败 = 更让人困惑）', () => {
    // 引擎只认：10 位整数 / 13 位整数 / 10 位整数 + 小数
    const accepted = ['1765900000', '1765900000000', '1765900000.123', '1765900000.1'];
    for (const text of accepted) {
      expect(describeTimestampDigits(text).state).toBe('good');
    }
    // 13 位整数后面带小数 → 引擎不认 → 计数器 MUST NOT 说绿
    expect(describeTimestampDigits('1765900000000.5').state).not.toBe('good');
  });
});

describe('ConverterInput —— 位数计数器', () => {
  it('MUST 常驻显示在**输入框里面**，且显示当前位数', () => {
    const { container } = renderInput('1765900000.123');

    const badge = container.querySelector('[data-testid="timestamp-digit-count"]');
    expect(badge).not.toBeNull();
    // 画在输入框**内部**（与刷新键同一个定位容器）
    const input = container.querySelector('input');
    expect(input?.parentElement?.contains(badge as HTMLElement)).toBe(true);
    // 显示的正是**整数部分**的位数
    expect(badge?.textContent).toContain('10');
  });

  it('数字后面 MUST 有**说明**（这个数字是干什么的、哪些才算对）', () => {
    const { container } = renderInput('1765900000');

    const note = container.querySelector('[data-testid="timestamp-digit-note"]');
    // 说明 MUST 以「digits -」开头 → 徽标的数字是「几位」
    expect(note?.textContent).toContain('digits -');
    // 说明讲清「哪些位数是对的」
    expect(note?.textContent).toContain('10 or 13');
    expect(note?.textContent).toContain('is correct');
  });

  it('说明 MUST 随档位变化（对的时候说「对」，不对的时候说「该输几位」）', () => {
    const good = renderInput('1765900000');
    expect(
      good.container.querySelector('[data-testid="timestamp-digit-note"]')?.textContent,
    ).toContain('correct');
    cleanup();

    const warn = renderInput('176590000');
    expect(
      warn.container.querySelector('[data-testid="timestamp-digit-note"]')?.textContent,
    ).toContain('use 10 or 13');
  });

  it('MUST 按档位上色（绿 / 黄 / 红 / 灰）', () => {
    const cases = [
      { value: '1765900000', token: 'text-emerald-600' },
      { value: '176590000', token: 'text-amber-600' },
      { value: '1765900', token: 'text-destructive' },
      { value: '', token: 'text-muted-foreground/60' },
    ];

    for (const { value, token } of cases) {
      const { container } = renderInput(value);
      const badge = container.querySelector('[data-testid="timestamp-digit-count"]');
      expect(badge?.getAttribute('class')).toContain(token);
      cleanup();
    }
  });

  it('MUST 有**提示**（说明该输几位）', () => {
    const { container } = renderInput('1765900000');

    // 提示挂在**输入框**上（计数器那一层是 `pointer-events-none`，挂不住 tooltip）
    const input = container.querySelector('input');
    expect(input?.getAttribute('title')).toContain('10-digit');
    expect(input?.getAttribute('title')).toContain('13-digit');
  });

  it('说明文字 MUST NOT 把行高压到 `leading-none`（否则 g 的下伸部会被裁掉）', () => {
    const { container } = renderInput('1765900000');

    const note = container.querySelector('[data-testid="timestamp-digit-note"]');
    expect(note).not.toBeNull();
    // 2026-12-31 用户反馈：「输入框后面的 10 digits 中的 g 有一部分被遮挡了」。
    // `leading-none` = 行盒 10px < 字体所需 12px → 纵向溢出 1px 被 `truncate` 的
    // `overflow: hidden` 裁掉。行高 MUST ≥ 12px。
    expect(note?.getAttribute('class')).not.toContain('leading-none');
    expect(note?.getAttribute('class')).toContain('leading-[1.3]');
  });

  it('位置 MUST 是**固定**的（不随输入内容左右移动）', () => {
    const first = renderInput('1765900000');
    const column = first.container
      .querySelector('[data-testid="timestamp-digit-count"]')
      ?.parentElement?.getAttribute('class');
    cleanup();

    const second = renderInput('1765900000000');
    const column2 = second.container
      .querySelector('[data-testid="timestamp-digit-count"]')
      ?.parentElement?.getAttribute('class');

    // 状态列的定位 MUST 与输入内容**无关**
    expect(column).toBe(column2);
    expect(column).toContain('left-[126px]');

    // MUST NOT 用「跟着文字跑」的方式实现（透明镜像）
    expect(container_has_mirror(first.container)).toBe(false);
  });

  it('状态列 MUST **嵌在**输入框里（MUST NOT 盖住它的上下边框）', () => {
    const { container } = renderInput('1765900000');

    const column = container
      .querySelector('[data-testid="timestamp-digit-count"]')
      ?.parentElement?.getAttribute('class');
    // ⚠️ 不透明背景 MUST 缩进 1px = 落在边框内侧（否则那截边框会被背景涂白）
    expect(column).toContain('inset-y-px');
    expect(column).not.toContain('inset-y-0');
    // 背景与输入框同色 → 看不见接缝
    expect(column).toContain('bg-background');
  });

  it('输入框的文字 MUST NOT 滑到状态列下面（被它的背景挡住会像凭空少了一截）', () => {
    const { container } = renderInput('1765900000');

    const input = container.querySelector('input');
    // 右内边距 = 输入框宽度 − 113px → 文字最多写到离左边 112px 的地方
    expect(input?.getAttribute('class')).toContain('pr-[calc(100%_-_113px)]');
  });

  it('MUST NOT 出现在 Date & Time 方向（那里没有「位数」这回事）', () => {
    const { container } = render(
      createElement(ConverterInput, {
        mode: 'datetime',
        value: '2024-01-08T04:00:00',
        onChange: () => undefined,
        onRefresh: () => undefined,
        onApply: () => undefined,
        error: null,
        inputTimezone: 'Asia/Shanghai',
        onTimezoneChange: () => undefined,
      }),
    );

    expect(container.querySelector('[data-testid="timestamp-digit-count"]')).toBeNull();
  });

  it('计数器 MUST 随输入实时更新（它读的是草稿）', () => {
    const { container, rerender } = renderInput('1765900000');
    expect(container.querySelector('[data-testid="timestamp-digit-count"]')?.textContent).toContain(
      '10',
    );

    act(() => {
      rerender(
        createElement(ConverterInput, {
          mode: 'timestamp',
          value: '1765900000000',
          onChange: () => undefined,
          onRefresh: () => undefined,
          onApply: () => undefined,
          error: null,
        }),
      );
    });

    expect(container.querySelector('[data-testid="timestamp-digit-count"]')?.textContent).toContain(
      '13',
    );
  });

  it('MUST NOT 抢焦点（它只是个读数）', () => {
    const onChange = vi.fn();
    const { container } = render(
      createElement(ConverterInput, {
        mode: 'timestamp',
        value: '1765900000',
        onChange,
        onRefresh: () => undefined,
        onApply: () => undefined,
        error: null,
      }),
    );

    expect(document.activeElement).not.toBe(container.querySelector('input'));
  });
});
