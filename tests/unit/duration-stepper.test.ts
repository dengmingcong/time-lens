import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AutoDismissSlider, {
  AUTO_DISMISS_VISUAL_MIN_MS,
} from '../../src/components/AutoDismissSlider';
import {
  AUTO_DISMISS_STEP_MS,
  MAX_AUTO_DISMISS_MS,
  MIN_AUTO_DISMISS_MS,
} from '../../src/shared/constants';

/**
 * 自动消失时长滑块的单测（v0.4.0 由「步进器」改为 shadcn `Slider`）。
 *
 * 覆盖：右侧显示当前值、值域为 `[3000, 10000]`（上限 10 秒）、调整即时生效，
 * 以及「**最小值 MUST NOT 停在最左端**」（2026-12-26 用户反馈轮）。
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

  it('上限显示 10s', () => {
    const { container } = render(
      createElement(AutoDismissSlider, {
        value: MAX_AUTO_DISMISS_MS,
        onValueChange: () => undefined,
      }),
    );

    expect(container.textContent).toContain('10s');
  });

  it('滑块的值域为 [3000, 10000]', () => {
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

describe('最小值 MUST NOT 停在**最左端**（用户反馈轮）', () => {
  it('轨道 MUST 从**比真实下限小几格**的地方起画（10 格，3 秒 = 第 3 格）', () => {
    // 3 秒时滑块停在 30%（第 3 格的右边界）而不是 0% → 左边有 3 格已填充
    expect(AUTO_DISMISS_VISUAL_MIN_MS).toBe(0);
    expect(AUTO_DISMISS_VISUAL_MIN_MS).toBeLessThan(MIN_AUTO_DISMISS_MS);
    // 3 秒正好占 10 格里的 3 格
    expect(MIN_AUTO_DISMISS_MS / (MAX_AUTO_DISMISS_MS / 10)).toBe(3);
  });

  it('无障碍上报的最小值 MUST 仍是**能选到的那个**（3 秒），不是轨道起点', () => {
    const { container } = render(
      createElement(AutoDismissSlider, { value: 3000, onValueChange: () => undefined }),
    );

    const thumb = container.querySelector('[role="slider"]');
    expect(thumb?.getAttribute('aria-valuemin')).toBe(String(MIN_AUTO_DISMISS_MS));
    expect(thumb?.getAttribute('aria-valuenow')).toBe('3000');
  });

  it('往左拖 MUST **夹回 3 秒**（最小值不能减小）', () => {
    const onValueChange = vi.fn();
    const { container } = render(
      createElement(AutoDismissSlider, { value: MIN_AUTO_DISMISS_MS, onValueChange }),
    );

    const thumb = container.querySelector('[role="slider"]');
    thumb?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));

    // Radix 给的是 2000（轨道起点）→ 夹回 3000
    expect(onValueChange).toHaveBeenCalledWith(MIN_AUTO_DISMISS_MS);
  });

  it('往右拖 MUST 照常**加一格**（3s → 4s）', () => {
    const onValueChange = vi.fn();
    const { container } = render(
      createElement(AutoDismissSlider, { value: MIN_AUTO_DISMISS_MS, onValueChange }),
    );

    const thumb = container.querySelector('[role="slider"]');
    thumb?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));

    expect(onValueChange).toHaveBeenCalledWith(MIN_AUTO_DISMISS_MS + AUTO_DISMISS_STEP_MS);
  });
});

describe('轨道分成 10 格（用户反馈轮）', () => {
  it('MUST NOT 再画分隔线（用户反馈：样式看着奇怪，去掉分割线）', () => {
    const { container } = render(
      createElement(AutoDismissSlider, { value: 3000, onValueChange: () => undefined }),
    );

    // 轨道上 MUST NOT 有任何 1px 的分隔线元素
    expect(container.querySelectorAll('span.w-px')).toHaveLength(0);
  });

  it('「到头了」的固定区 MUST 占前 3 格（30%）且画上**浅灰斜纹**', () => {
    const { container } = render(
      createElement(AutoDismissSlider, { value: 3000, onValueChange: () => undefined }),
    );

    const floor = container.querySelector<HTMLElement>(
      'span[style*="repeating-linear-gradient(45deg"]',
    );
    expect(floor).not.toBeNull();
    expect(floor?.style.width).toBe('30%');
    // 浅灰（不透明）→ 与填充条对比明显（用户反馈：「灰度更大一些」）
    // hsl(0 0% 78%) → jsdom 归一化成 rgb
    expect(floor?.style.backgroundImage).toContain('rgb(199, 199, 199)');
    expect(floor?.style.backgroundImage).not.toContain('/');
  });
});
