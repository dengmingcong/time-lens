import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SiteSwitch from '../../src/components/SiteSwitch';
import { TooltipProvider } from '../../src/components/ui/tooltip';
import { originToHostname } from '../../src/shared/origin';

/**
 * 主页头部「站点开关」的单测（v0.4.0 由「启用 / 停用按钮」改为「开关 + 域名」）。
 *
 * 覆盖：反映当前站点的启用状态、旁显示域名（不含协议 / 端口 / 路径）、
 * 提示文案说明**悬停后将执行的动作**、不支持站点开关的页面不渲染开关。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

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
    const { container } = render(
      createElement(
        TooltipProvider,
        null,
        createElement(SiteSwitch, {
          origin: 'https://example.com',
          enabled: true,
          onToggle: () => undefined,
        }),
      ),
    );

    expect(container.textContent).toContain('example.com');
  });

  it('布局 MUST 是业界的「设置行」：域名在上、说明在下、开关右对齐', () => {
    const { container } = render(
      createElement(
        TooltipProvider,
        null,
        createElement(SiteSwitch, {
          origin: 'https://example.com',
          enabled: true,
          onToggle: () => undefined,
        }),
      ),
    );

    // 域名与说明在**同一个按钮**里上下叠放（不是一个挤在一行的三元组）
    const label = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Convert selected text'),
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
      child.textContent?.includes('Convert selected text'),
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

  it('当前为开启态时提示动作为「Enable on this page」', () => {
    const { container } = render(
      createElement(
        TooltipProvider,
        null,
        createElement(SiteSwitch, {
          origin: 'https://example.com',
          enabled: true,
          onToggle: () => undefined,
        }),
      ),
    );

    const toggle = container.querySelector<HTMLElement>('[role="switch"]');
    expect(toggle?.getAttribute('aria-label')).toBe('Enable on this page');
  });

  it('当前为关闭态时提示动作为「Disable on this page」', () => {
    const { container } = render(
      createElement(
        TooltipProvider,
        null,
        createElement(SiteSwitch, {
          origin: 'https://example.com',
          enabled: false,
          onToggle: () => undefined,
        }),
      ),
    );

    const toggle = container.querySelector<HTMLElement>('[role="switch"]');
    expect(toggle?.getAttribute('aria-label')).toBe('Disable on this page');
    expect(toggle?.getAttribute('data-state')).toBe('unchecked');
  });

  it('切换时回调新的状态', () => {
    const onToggle = vi.fn();
    const { container } = render(
      createElement(
        TooltipProvider,
        null,
        createElement(SiteSwitch, {
          origin: 'https://example.com',
          enabled: true,
          onToggle,
        }),
      ),
    );

    const toggle = container.querySelector<HTMLElement>('[role="switch"]');
    toggle?.click();

    expect(onToggle).toHaveBeenCalledWith(false);
  });

  it('不支持站点开关的页面（origin 为 null）不渲染开关，且不报错', () => {
    const { container } = render(
      createElement(
        TooltipProvider,
        null,
        createElement(SiteSwitch, {
          origin: null,
          enabled: true,
          onToggle: () => undefined,
        }),
      ),
    );

    expect(container.querySelector('[role="switch"]')).toBeNull();
    expect(container.textContent).toContain('unavailable');
  });

  it('有**可见的说明文字**说明这个开关控制的是「转换日期」', () => {
    const { container } = render(
      createElement(
        TooltipProvider,
        null,
        createElement(SiteSwitch, {
          origin: 'https://example.com',
          enabled: true,
          onToggle: () => undefined,
        }),
      ),
    );

    expect(container.textContent).toContain('Convert selected text');
  });

  it('点击说明文字等同于切换开关', () => {
    const onToggle = vi.fn();
    const { container } = render(
      createElement(
        TooltipProvider,
        null,
        createElement(SiteSwitch, {
          origin: 'https://example.com',
          enabled: true,
          onToggle,
        }),
      ),
    );

    const label = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Convert selected text'),
    );
    expect(label).not.toBeUndefined();

    label?.click();
    expect(onToggle).toHaveBeenCalledWith(false);
  });

  it('开关自身的 data-state MUST NOT 被 Tooltip 的 data-state 覆盖', () => {
    const { container } = render(
      createElement(
        TooltipProvider,
        null,
        createElement(SiteSwitch, {
          origin: 'https://example.com',
          enabled: true,
          onToggle: () => undefined,
        }),
      ),
    );

    // Radix Tooltip 的 `data-state="closed"` MUST NOT 落到 Switch 上
    const toggle = container.querySelector<HTMLElement>('[role="switch"]');
    expect(toggle?.getAttribute('data-state')).toBe('checked');
  });
});
