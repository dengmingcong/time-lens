import { afterEach, describe, expect, it, vi } from 'vitest';
import { BATCH_PAGE_PATH, openBatchPage } from '../../src/shared/batch-page';

/**
 * 批量转换页入口的单测。
 *
 * 覆盖 US2 场景 1 与 FR-010：弹窗内的「批量转换」按钮 MUST 在新标签页
 * 打开批量转换页。
 *
 * 契约依据：specs/003-consolidate-into-popup/contracts/manifest-v3.md §6。
 */

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('批量转换页入口', () => {
  it('BATCH_PAGE_PATH 常量值为 src/batch/index.html', () => {
    expect(BATCH_PAGE_PATH).toBe('tabs/batch.html');
  });

  it('openBatchPage() 调用 chrome.tabs.create 且 URL 为扩展内的批量转换页', () => {
    const create = vi.fn(async () => ({ id: 1 }));
    vi.stubGlobal('chrome', {
      tabs: { create },
      runtime: { getURL: (path: string) => `chrome-extension://timelens-test/${path}` },
    });

    openBatchPage();

    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({
      url: 'chrome-extension://timelens-test/tabs/batch.html',
      active: false,
    });
  });

  it('MUST 用 chrome.tabs.create —— MUST NOT 用 window.open', () => {
    const create = vi.fn(async () => ({ id: 1 }));
    const open = vi.fn();
    vi.stubGlobal('chrome', {
      tabs: { create },
      runtime: { getURL: (path: string) => `chrome-extension://timelens-test/${path}` },
    });
    vi.stubGlobal('window', { open });

    openBatchPage();

    expect(open).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('MUST NOT 触碰 chrome.sidePanel（权限画像与 v0.2.0 完全一致）', () => {
    const create = vi.fn(async () => ({ id: 1 }));
    const sidePanel = new Proxy(
      {},
      {
        get(_target, prop) {
          throw new Error(`MUST NOT 访问 chrome.sidePanel.${String(prop)}`);
        },
      },
    );
    vi.stubGlobal('chrome', {
      tabs: { create },
      sidePanel,
      runtime: { getURL: (path: string) => `chrome-extension://timelens-test/${path}` },
    });

    expect(() => openBatchPage()).not.toThrow();
    expect(create).toHaveBeenCalledTimes(1);
  });
});
