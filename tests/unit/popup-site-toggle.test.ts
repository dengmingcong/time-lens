import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SiteSwitch from '../../src/components/SiteSwitch';
import { originToHostname } from '../../src/shared/origin';

/**
 * 主页头部「站点开关」的单测（v0.4.0 由「启用 / 停用按钮」改为「开关 + 域名」）。
 *
 * 覆盖：反映当前站点的启用状态、旁显示域名（不含协议 / 端口 / 路径）、
 * 说明文字讲清「开了会怎样」、说明文字可点击、开关**不挂**悬浮提示、
 * 不支持站点开关的页面不渲染开关。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/** 渲染站点开关（不带 TooltipProvider —— 开关上已经没有提示了）。 */
function renderSwitch(props: {
  origin: string | null;
  enabled: boolean;
  pending?: boolean;
  onToggle?: (next: boolean) => void;
}): { container: HTMLElement } {
  const { container } = render(
    createElement(SiteSwitch, {
      origin: props.origin,
      enabled: props.enabled,
      pending: props.pending ?? false,
      onToggle: props.onToggle ?? (() => undefined),
    }),
  );
  return { container };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('originToHostname', () => {
  it('去掉协议、端口与路径', () => {
    expect(originToHostname('https://example.com')).toBe('example.com');
    expect(originToHostname('http://localhost:8080/path?x=1')).toBe('localhost');
    expect(originToHostname('not an origin')).toBe('not an origin');
  });
});

describe('SiteSwitch', () => {
  it('显示当前站点的域名', () => {
    const { container } = renderSwitch({ origin: 'https://example.com', enabled: true });

    expect(container.textContent).toContain('example.com');
  });

  it('开关的可访问名说明的是「**将执行的动作**」', () => {
    const enabled = renderSwitch({ origin: 'https://example.com', enabled: true });
    const toggle = enabled.container.querySelector<HTMLElement>('[role="switch"]');
    // 开启态 → 点击会关掉 → 动作是「Disable」
    expect(toggle?.getAttribute('aria-label')).toBe('Disable on this page');

    const disabled = renderSwitch({ origin: 'https://example.com', enabled: false });
    const toggle2 = disabled.container.querySelector<HTMLElement>('[role="switch"]');
    expect(toggle2?.getAttribute('aria-label')).toBe('Enable on this page');
  });

  it('切换时回调新的状态', () => {
    const onToggle = vi.fn();
    const { container } = renderSwitch({
      origin: 'https://example.com',
      enabled: true,
      onToggle,
    });

    const toggle = container.querySelector<HTMLElement>('[role="switch"]');
    toggle?.click();

    expect(onToggle).toHaveBeenCalledWith(false);
  });

  it('不支持站点开关的页面（origin 为 null）不渲染开关，且不报错', () => {
    const { container } = renderSwitch({ origin: null, enabled: true });

    expect(container.querySelector('[role="switch"]')).toBeNull();
    expect(container.textContent).toContain('unavailable');
  });

  it('有**可见的说明文字**说清这个开关控制的是「选中文字后弹出日期时间」', () => {
    const { container } = renderSwitch({ origin: 'https://example.com', enabled: true });

    expect(container.textContent).toContain('Show the date & time above selected text');
  });

  it('点击说明文字等同于切换开关', () => {
    const onToggle = vi.fn();
    const { container } = renderSwitch({
      origin: 'https://example.com',
      enabled: true,
      onToggle,
    });

    const label = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Show the date & time above selected text'),
    );
    expect(label).not.toBeUndefined();

    label?.click();
    expect(onToggle).toHaveBeenCalledWith(false);
  });

  it('说明文字 hover 时 MUST NOT 出现下划线', () => {
    const { container } = renderSwitch({ origin: 'https://example.com', enabled: true });

    const description = Array.from(container.querySelectorAll('span')).find((span) =>
      span.textContent?.includes('Show the date & time above selected text'),
    );
    expect(description).toBeDefined();
    expect(description?.className).not.toContain('underline');
  });

  it('说明文字 MUST **只是置灰** —— MUST NOT 随 hover 变色（2026-12-31 用户反馈）', () => {
    const { container } = renderSwitch({ origin: 'https://example.com', enabled: true });

    const description = Array.from(container.querySelectorAll('span')).find((span) =>
      span.textContent?.includes('Show the date & time above selected text'),
    );
    expect(description).toBeDefined();
    // 置灰：MUST 仍是 muted
    expect(description?.className).toContain('text-muted-foreground');
    // MUST NOT 有任何 hover 变色 / 过渡
    expect(description?.className).not.toContain('group-hover:text-foreground');
    expect(description?.className).not.toContain('hover:text-foreground');
    expect(description?.className).not.toContain('transition-colors');
  });

  it('开关 MUST NOT 挂悬浮提示（说明文字已经把话说清楚了）', () => {
    const { container } = renderSwitch({ origin: 'https://example.com', enabled: true });

    // 没有 Radix Tooltip 的触发结构（`data-state="closed"` 的 trigger 包裹层）
    const trigger = container.querySelector('[data-radix-tooltip-trigger]');
    expect(trigger).toBeNull();
  });

  it('开关自身的 data-state MUST 反映真实状态', () => {
    const { container } = renderSwitch({ origin: 'https://example.com', enabled: true });

    const toggle = container.querySelector<HTMLElement>('[role="switch"]');
    expect(toggle?.getAttribute('data-state')).toBe('checked');
  });

  it('布局 MUST 是业界的「设置行」：域名在上、说明在下、开关右对齐', () => {
    const { container } = renderSwitch({ origin: 'https://example.com', enabled: true });

    // 域名与说明在**同一个按钮**里上下叠放（不是一个挤在一行的三元组）
    const label = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Show the date & time above selected text'),
    );
    expect(label).not.toBeUndefined();

    const hostname = Array.from(container.querySelectorAll('span')).find((span) =>
      span.textContent?.trim().startsWith('example.com'),
    );
    expect(hostname).not.toBeUndefined();

    // 说明文字 MUST 在域名的**下面**（DOM 顺序 + 视觉顺序都是「先上后下」）
    const children = Array.from(label?.children ?? []);
    const hostnameIndex = children.findIndex((child) => child.textContent?.includes('example.com'));
    const descriptionIndex = children.findIndex((child) =>
      child.textContent?.includes('Show the date & time above selected text'),
    );
    expect(hostnameIndex).toBeGreaterThanOrEqual(0);
    expect(descriptionIndex).toBeGreaterThan(hostnameIndex);

    // 开关 MUST 在行的**最右边**（`justify-between` 的两端）
    const row = label?.parentElement;
    expect(row?.className).toContain('justify-between');
    const toggle = container.querySelector<HTMLElement>('[role="switch"]');
    expect(toggle).not.toBeNull();
    expect(row?.lastElementChild?.contains(toggle as HTMLElement)).toBe(true);
  });

  it('状态未读取完成时 MUST NOT 渲染开关（否则会先画一个猜的状态再动画过去）', () => {
    const { container } = renderSwitch({
      origin: 'https://example.com',
      enabled: true,
      pending: true,
    });

    // 没有开关 —— 一出现就是最终状态，不会有「从开到关」的滑动
    expect(container.querySelector('[role="switch"]')).toBeNull();

    // 但**占位**与真实行同尺寸（`h-5 w-9`）→ 状态到达时不跳位
    const placeholder = container.querySelector('span.h-5');
    expect(placeholder).not.toBeNull();
    expect(placeholder?.getAttribute('class')).toContain('w-9');
  });
});
