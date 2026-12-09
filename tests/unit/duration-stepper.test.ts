import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DurationStepper from '../../src/popup/components/DurationStepper';

/**
 * 自动消失时长步进器的单测。
 *
 * 覆盖 contracts/popup-layout.md §7 的用例 1~8。
 *
 * 说明：本文件用 `.ts` 扩展名（vitest 的 include 只匹配 `*.test.ts`），
 * 因此用 `createElement` 而非 JSX —— 不改动 vitest 配置。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

/** 渲染组件并等待 React 完成提交。 */
async function render(
  props: Partial<React.ComponentProps<typeof DurationStepper>> = {},
): Promise<void> {
  await act(async () => {
    root.render(
      createElement(DurationStepper, {
        value: 5000,
        onChange: () => {},
        ...props,
      }),
    );
  });
}

/** 在 act 中派发一次点击。 */
async function click(element: Element | null | undefined): Promise<void> {
  await act(async () => {
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

/** 取「减少」按钮。 */
function minusButton(): HTMLButtonElement | null {
  return container.querySelector<HTMLButtonElement>(
    '.tl-stepper-btn[aria-label="减少 0.5 秒"]',
  );
}

/** 取「增加」按钮。 */
function plusButton(): HTMLButtonElement | null {
  return container.querySelector<HTMLButtonElement>('.tl-stepper-btn[aria-label="增加 0.5 秒"]');
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
});

describe('自动消失时长步进器', () => {
  it('用例 1：渲染出「−」/ 数值 /「+」三个元素，两个按钮均为 type="button"', async () => {
    await render();

    const buttons = container.querySelectorAll('.tl-stepper-btn');
    expect(buttons).toHaveLength(2);
    expect(buttons[0]?.getAttribute('type')).toBe('button');
    expect(buttons[1]?.getAttribute('type')).toBe('button');
    expect(buttons[0]?.textContent).toBe('−');
    expect(buttons[1]?.textContent).toBe('+');

    const value = container.querySelector('.tl-stepper-value');
    expect(value).not.toBeNull();
  });

  it('用例 2：两个按钮均带 aria-label', async () => {
    await render();

    expect(minusButton()?.getAttribute('aria-label')).toBe('减少 0.5 秒');
    expect(plusButton()?.getAttribute('aria-label')).toBe('增加 0.5 秒');
  });

  it('用例 3：当前值 3000ms 时「−」为 disabled', async () => {
    await render({ value: 3000 });

    expect(minusButton()?.disabled).toBe(true);
    expect(plusButton()?.disabled).toBe(false);
  });

  it('用例 4：当前值 10000ms 时「+」为 disabled', async () => {
    await render({ value: 10000 });

    expect(plusButton()?.disabled).toBe(true);
    expect(minusButton()?.disabled).toBe(false);
  });

  it('用例 5：当前值 5000ms 时两个按钮均可用', async () => {
    await render({ value: 5000 });

    expect(minusButton()?.disabled).toBe(false);
    expect(plusButton()?.disabled).toBe(false);
  });

  it('用例 6：点击「+」的写入值为 5500', async () => {
    const onChange = vi.fn();
    await render({ value: 5000, onChange });

    await click(plusButton());

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(5500);
  });

  it('用例 7：点击「−」的写入值为 4500', async () => {
    const onChange = vi.fn();
    await render({ value: 5000, onChange });

    await click(minusButton());

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(4500);
  });

  it('用例 8：数值呈现为「5 秒」「5.5 秒」（整数秒不带小数）', async () => {
    await render({ value: 5000 });
    expect(container.querySelector('.tl-stepper-value')?.textContent).toBe('5 秒');

    await render({ value: 5500 });
    expect(container.querySelector('.tl-stepper-value')?.textContent).toBe('5.5 秒');

    await render({ value: 3000 });
    expect(container.querySelector('.tl-stepper-value')?.textContent).toBe('3 秒');

    await render({ value: 10000 });
    expect(container.querySelector('.tl-stepper-value')?.textContent).toBe('10 秒');
  });

  it('边界值不产生越界写入：3000ms 时点「−」不写入，10000ms 时点「+」不写入', async () => {
    const onChange = vi.fn();
    await render({ value: 3000, onChange });
    await click(minusButton());
    expect(onChange).not.toHaveBeenCalled();

    await render({ value: 10000, onChange });
    await click(plusButton());
    expect(onChange).not.toHaveBeenCalled();
  });

  it('MUST NOT 存在数字输入框（会引入「失焦丢值」）', async () => {
    await render();

    expect(container.querySelector('input')).toBeNull();
  });
});
