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
 * 覆盖：右侧显示当前值、值域为 `[1000, 10000]`（**下限 1 秒**、上限 10 秒）、
 * 调整即时生效，以及「**整条轨道都能拖**、没有固定区」（2026-12-27 用户反馈轮）。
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

  it('滑块的值域为 [1000, 10000]', () => {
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

describe('整条轨道都能拖 · 下限 1 秒（用户反馈轮）', () => {
  it('下限 MUST 是 **1 秒**（用户反馈：最小可以设置为 1）', () => {
    expect(MIN_AUTO_DISMISS_MS).toBe(1000);
    // 1–10 秒、每格 1 秒 → 整条轨道正好 10 格
    expect(MAX_AUTO_DISMISS_MS / AUTO_DISMISS_STEP_MS).toBe(10);
  });

  it('无障碍上报的最小值 MUST 就是**能选到的那个**（1 秒）', () => {
    const { container } = render(
      createElement(AutoDismissSlider, { value: 1000, onValueChange: () => undefined }),
    );

    const thumb = container.querySelector('[role="slider"]');
    expect(thumb?.getAttribute('aria-valuemin')).toBe('1000');
    expect(thumb?.getAttribute('aria-valuenow')).toBe('1000');
  });

  it('往左拖 MUST **到不了 1 秒以下**', () => {
    const onValueChange = vi.fn();
    const { container } = render(
      createElement(AutoDismissSlider, { value: MIN_AUTO_DISMISS_MS, onValueChange }),
    );

    const thumb = container.querySelector('[role="slider"]');
    thumb?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));

    // ⚠️ 真实下限就是 Radix 的 `min` → Radix 自己不会给出更小的值
    // （回调要么不触发，要么仍是 1 秒）；MUST NOT 出现低于下限的值
    for (const call of onValueChange.mock.calls) {
      expect(call[0]).toBeGreaterThanOrEqual(MIN_AUTO_DISMISS_MS);
    }
  });

  it('往右拖 MUST 照常**加一格**（1s → 2s）', () => {
    const onValueChange = vi.fn();
    const { container } = render(
      createElement(AutoDismissSlider, { value: MIN_AUTO_DISMISS_MS, onValueChange }),
    );

    const thumb = container.querySelector('[role="slider"]');
    thumb?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));

    expect(onValueChange).toHaveBeenCalledWith(MIN_AUTO_DISMISS_MS + AUTO_DISMISS_STEP_MS);
  });

  it('轨道上 MUST **没有固定区**（MUST NOT 有斜纹 / 分隔线 / 覆盖层）', () => {
    const { container } = render(
      createElement(AutoDismissSlider, { value: 1000, onValueChange: () => undefined }),
    );

    // 整条轨道都能拖 → 轨道里只有「填充条」一个元素
    const track = container.querySelector('span.rounded-full.bg-muted');
    expect(track).not.toBeNull();
    expect(track?.children).toHaveLength(1);
    // MUST NOT 有 1px 的分隔线
    expect(container.querySelectorAll('span.w-px')).toHaveLength(0);
    // MUST NOT 有斜纹（固定区）
    expect(container.querySelector('[style*="repeating-linear-gradient"]')).toBeNull();
  });

  it('MUST 是 **shadcn/ui 当前默认样式**（轨道 `h-1.5` + `bg-muted`、填充条 `bg-primary`）', () => {
    const { container } = render(
      createElement(AutoDismissSlider, { value: 5000, onValueChange: () => undefined }),
    );

    // 来源：shadcn/ui 注册表 `new-york-v4`
    const track = container.querySelector('span.rounded-full.bg-muted');
    expect(track?.className.split(/\s+/)).toContain('h-1.5');

    const range = track?.querySelector('span');
    expect(range?.className.split(/\s+/)).toContain('bg-primary');
    expect(range?.className.split(/\s+/)).not.toContain('bg-foreground/70');
  });
});
