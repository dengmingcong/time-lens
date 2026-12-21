import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AutoDismissSlider from '../../src/components/AutoDismissSlider';
import {
  AUTO_DISMISS_STEP_MS,
  MAX_AUTO_DISMISS_MS,
  MIN_AUTO_DISMISS_MS,
} from '../../src/shared/constants';

/**
 * 自动消失时长滑块的单测（v0.4.0 由「步进器」改为 shadcn `Slider`）。
 *
 * 覆盖：右侧显示当前值、值域为 `[3000, 30000]`（上限 30 秒）、调整即时生效。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('AutoDismissSlider', () => {
  it('右侧显示当前值（秒）', () => {
    const { container } = render(
      createElement(AutoDismissSlider, { value: 5000, onValueChange: () => undefined }),
    );

    expect(container.textContent).toContain('5s');
  });

  it('非整秒显示一位小数', () => {
    const { container } = render(
      createElement(AutoDismissSlider, { value: 7500, onValueChange: () => undefined }),
    );

    expect(container.textContent).toContain('7.5s');
  });

  it('上限显示 30s', () => {
    const { container } = render(
      createElement(AutoDismissSlider, {
        value: MAX_AUTO_DISMISS_MS,
        onValueChange: () => undefined,
      }),
    );

    expect(container.textContent).toContain('30s');
  });

  it('滑块的值域为 [3000, 30000]', () => {
    const { container } = render(
      createElement(AutoDismissSlider, { value: 5000, onValueChange: () => undefined }),
    );

    const thumb = container.querySelector('[role="slider"]');
    expect(thumb?.getAttribute('aria-valuemin')).toBe(String(MIN_AUTO_DISMISS_MS));
    expect(thumb?.getAttribute('aria-valuemax')).toBe(String(MAX_AUTO_DISMISS_MS));
    expect(thumb?.getAttribute('aria-valuenow')).toBe('5000');
  });

  it('MUST NOT 需要额外的保存动作 —— 调整回调即刻触发', () => {
    const onValueChange = vi.fn();
    const { container } = render(createElement(AutoDismissSlider, { value: 5000, onValueChange }));

    const thumb = container.querySelector('[role="slider"]');
    expect(thumb).not.toBeNull();

    // Radix Slider 的键盘交互：方向键调整
    thumb?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));

    expect(onValueChange).toHaveBeenCalled();
  });

  it('调整步长为 1 秒', () => {
    expect(AUTO_DISMISS_STEP_MS).toBe(1000);

    const onValueChange = vi.fn();
    const { container } = render(createElement(AutoDismissSlider, { value: 5000, onValueChange }));

    const thumb = container.querySelector('[role="slider"]');
    thumb?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));

    // 5s → 6s（而不是 5.5s）
    expect(onValueChange).toHaveBeenCalledWith(6000);
  });
});
