import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SiteToggle from '../../src/popup/components/SiteToggle';
import { TL_MESSAGES } from '../../src/shared/messages';

/**
 * 「在本页启用 / 停用」开关的单测。
 *
 * 覆盖 US3 场景 2/3 与 Chromium issue 40278832 的手势约束：
 * `chrome.permissions.request()` MUST 在用户手势的**同步调用栈**内被调用
 * —— 其前不得有任何 `await`（await 之后再调用会丢失 transient activation）。
 *
 * 说明：本文件用 `.ts` 扩展名（vitest 的 include 只匹配 `*.test.ts`），
 * 因此用 `createElement` 而非 JSX —— 不改动 vitest 配置。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ORIGIN = 'https://example.com';

let container: HTMLDivElement;
let root: Root;

/** chrome.permissions.request 的模拟实现。 */
let requestImpl: (permissions: { origins: string[] }) => Promise<boolean>;
/** chrome.runtime.sendMessage 的模拟实现。 */
let sendMessageImpl: (message: unknown) => Promise<unknown>;

const request = vi.fn(async (permissions: { origins: string[] }) =>
  requestImpl(permissions),
);
const sendMessage = vi.fn(async (message: unknown) => sendMessageImpl(message));

/** 渲染组件并等待 React 完成提交。 */
async function render(props: Partial<React.ComponentProps<typeof SiteToggle>> = {}): Promise<void> {
  await act(async () => {
    root.render(
      createElement(SiteToggle, {
        origin: ORIGIN,
        tabId: 7,
        enabled: false,
        onChanged: () => {},
        onError: () => {},
        ...props,
      }),
    );
  });
}

/** 找出文案匹配的按钮。 */
function buttonByText(text: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll('button')).find(
    (button) => button.textContent === text,
  );
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);

  requestImpl = async () => true;
  sendMessageImpl = async () => ({ ok: true });

  vi.stubGlobal('chrome', {
    permissions: { request },
    runtime: { sendMessage },
  });
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  vi.unstubAllGlobals();
});

describe('站点启停开关', () => {
  it('US3 场景 2：未启用时渲染「在本页启用」按钮', async () => {
    await render({ enabled: false });

    expect(buttonByText('在本页启用')).toBeDefined();
    expect(buttonByText('停用')).toBeUndefined();
  });

  it('US3 场景 3：已启用时渲染「停用」按钮', async () => {
    await render({ enabled: true });

    expect(buttonByText('停用')).toBeDefined();
    expect(buttonByText('在本页启用')).toBeUndefined();
  });

  it('点击「在本页启用」时 chrome.permissions.request 是第一个调用（其前无 await）', async () => {
    await render({ enabled: false });

    await act(async () => {
      buttonByText('在本页启用')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      // 点击的**同步调用栈**内已发起权限请求 —— 说明其前没有任何 await
      expect(request).toHaveBeenCalledTimes(1);
      expect(request).toHaveBeenCalledWith({ origins: [`${ORIGIN}/*`] });
      // 此时尚未走到 service worker 消息（说明 request 之前没有异步等待）
      expect(sendMessage).not.toHaveBeenCalled();
    });

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith({
      type: TL_MESSAGES.ENABLE_SITE,
      payload: { origin: ORIGIN, tabId: 7 },
    });
  });

  it('用户拒绝授权时中止后续流程，不发送 TL_ENABLE_SITE', async () => {
    requestImpl = async () => false;
    const onChanged = vi.fn();

    await render({ enabled: false, onChanged });

    await act(async () => {
      buttonByText('在本页启用')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(request).toHaveBeenCalledTimes(1);
    expect(sendMessage).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('点击「停用」发送 TL_MESSAGES.DISABLE_SITE', async () => {
    const onChanged = vi.fn();
    await render({ enabled: true, onChanged });

    await act(async () => {
      buttonByText('停用')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(request).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith({
      type: TL_MESSAGES.DISABLE_SITE,
      payload: { origin: ORIGIN },
    });
    expect(onChanged).toHaveBeenCalledWith(false);
  });
});
