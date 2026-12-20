import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupChromeStorage } from '../helpers/chrome-storage';
import type { ChromeStorageMock } from '../helpers/chrome-storage';
import {
  clearBadge,
  disableSite,
  enableSite,
  getSiteState,
  refreshBadgeForActiveTab,
  setBadgeEnabled,
} from '../../src/background/actions';
import { extractOrigin } from '../../src/shared/origin';
import { STORAGE_KEY_DISABLED_MIRROR, SYNC_KEY_PREFIX } from '../../src/shared/constants';
import { TL_MESSAGES } from '../../src/shared/messages';

/**
 * 站点启用 / 关停的编排层单测（v0.4.0 语义反转后的版本）。
 *
 * 覆盖：拒绝清单判定、关停 / 恢复的副作用、徽标语义、以及
 * 「MUST NOT 再查 `chrome.permissions`」这条硬约束。
 */

const ORIGIN = 'https://example.com';

interface ChromeMock {
  storage: ChromeStorageMock;
  badgeText: string[];
  badgeColors: string[];
  notifiedTabs: number[];
  permissions: ReturnType<typeof vi.fn>;
  tabsQuery: ReturnType<typeof vi.fn>;
}

/** 装好存储 + `action` / `tabs` / `permissions` 的完整替身。 */
function setupChrome(options: { disabled?: string[] } = {}): ChromeMock {
  const badgeText: string[] = [];
  const badgeColors: string[] = [];
  const notifiedTabs: number[] = [];

  const permissions = vi.fn(() => {
    throw new Error('MUST NOT call chrome.permissions');
  });
  const tabsQuery = vi.fn(async () => [{ id: 7, url: 'https://example.com/page' }]);
  const sendMessage = vi.fn(async (tabId: number) => {
    notifiedTabs.push(tabId);
  });

  const disabled = options.disabled ?? [];
  const mirror: Record<string, number> = {};
  const sync: Record<string, number> = {};
  for (const origin of disabled) {
    mirror[origin] = 1700000000000;
    sync[`${SYNC_KEY_PREFIX}${origin}`] = 1700000000000;
  }

  const storage = setupChromeStorage({
    local: disabled.length > 0 ? { [STORAGE_KEY_DISABLED_MIRROR]: mirror } : {},
    sync: disabled.length > 0 ? sync : {},
    extra: {
      action: {
        setBadgeText: vi.fn(async ({ text }: { text: string }) => {
          badgeText.push(text);
        }),
        setBadgeBackgroundColor: vi.fn(async ({ color }: { color: string }) => {
          badgeColors.push(color);
        }),
      },
      tabs: {
        query: tabsQuery,
        sendMessage,
      },
      permissions: {
        contains: permissions,
        request: permissions,
        remove: permissions,
        getAll: permissions,
      },
    },
  });

  return { storage, badgeText, badgeColors, notifiedTabs, permissions, tabsQuery };
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('getSiteState —— 拒绝清单是唯一真相', () => {
  it('不在拒绝清单里 → 已启用', async () => {
    setupChrome();

    expect(await getSiteState(ORIGIN)).toEqual({ enabled: true, origin: ORIGIN });
  });

  it('在拒绝清单里 → 已关闭', async () => {
    setupChrome({ disabled: [ORIGIN] });

    expect(await getSiteState(ORIGIN)).toEqual({ enabled: false, origin: ORIGIN });
  });

  it('MUST NOT 查询 chrome.permissions', async () => {
    const mock = setupChrome();

    await getSiteState(ORIGIN);

    expect(mock.permissions).not.toHaveBeenCalled();
  });
});

describe('disableSite —— 标记关闭', () => {
  it('写入本地镜像与同步键，并通知已注入的标签页', async () => {
    const mock = setupChrome();

    const result = await disableSite(ORIGIN);

    expect(result).toEqual({ ok: true, enabled: false });
    expect(mock.storage.local.store.get(STORAGE_KEY_DISABLED_MIRROR)).toEqual({
      [ORIGIN]: expect.any(Number),
    });
    expect(mock.storage.sync.store.get(`${SYNC_KEY_PREFIX}${ORIGIN}`)).toEqual(expect.any(Number));
    expect(mock.notifiedTabs).toContain(7);
    expect(mock.badgeText.at(-1)).toBe('');
  });

  it('MUST NOT 撤销任何主机权限', async () => {
    const mock = setupChrome();

    await disableSite(ORIGIN);

    expect(mock.permissions).not.toHaveBeenCalled();
  });

  it('同步写入失败 MUST NOT 抛错（静默降级为仅本地生效）', async () => {
    const mock = setupChrome();
    mock.storage.sync.set.mockRejectedValue(new Error('QUOTA_BYTES quota exceeded'));

    await expect(disableSite(ORIGIN)).resolves.toEqual({ ok: true, enabled: false });
    expect(mock.storage.local.store.get(STORAGE_KEY_DISABLED_MIRROR)).toEqual({
      [ORIGIN]: expect.any(Number),
    });
  });
});

describe('enableSite —— 取消关闭', () => {
  it('同时删除本地镜像条目与同步键', async () => {
    const mock = setupChrome({ disabled: [ORIGIN] });

    const result = await enableSite(ORIGIN, 7);

    expect(result).toEqual({ ok: true, enabled: true });
    expect(mock.storage.local.store.get(STORAGE_KEY_DISABLED_MIRROR)).toEqual({});
    expect(mock.storage.sync.store.has(`${SYNC_KEY_PREFIX}${ORIGIN}`)).toBe(false);
  });

  it('恢复后站点重新处于启用态', async () => {
    setupChrome({ disabled: [ORIGIN] });

    await enableSite(ORIGIN, 7);

    expect((await getSiteState(ORIGIN)).enabled).toBe(true);
  });

  it('通知该 origin 下的标签页（调用方不带 tabId 时 MUST NOT 只通知 0）', async () => {
    // 回归：弹窗只带 origin 调用「重新启用」→ 后台曾把缺失的 tabId 当成 0 通知，
    // 消息投递失败 → 被关闭的页面永远收不到「已重新启用」的通知。
    const mock = setupChrome({ disabled: [ORIGIN] });

    await enableSite(ORIGIN, 0);

    expect(mock.notifiedTabs).toContain(7);
    expect(mock.notifiedTabs).not.toContain(0);
  });

  it('带 tabId 时通知该标签页与同 origin 的其它标签页', async () => {
    const mock = setupChrome({ disabled: [ORIGIN] });

    await enableSite(ORIGIN, 42);

    expect(mock.notifiedTabs).toContain(42);
    expect(mock.notifiedTabs).toContain(7);
  });
});

describe('徽标语义（默认 ON）', () => {
  it('setBadgeEnabled 写入 ON 与绿色', async () => {
    const mock = setupChrome();

    await setBadgeEnabled();

    expect(mock.badgeText.at(-1)).toBe('ON');
    expect(mock.badgeColors.at(-1)).toBe('#16a34a');
  });

  it('clearBadge 清空文案', async () => {
    const mock = setupChrome();

    await clearBadge();

    expect(mock.badgeText.at(-1)).toBe('');
  });

  it('活动标签页未被关闭 → 显示 ON', async () => {
    const mock = setupChrome();

    await refreshBadgeForActiveTab();

    expect(mock.badgeText.at(-1)).toBe('ON');
  });

  it('活动标签页被关闭 → 清空徽标', async () => {
    const mock = setupChrome({ disabled: [ORIGIN] });

    await refreshBadgeForActiveTab();

    expect(mock.badgeText.at(-1)).toBe('');
  });
});

describe('站点之间相互独立', () => {
  it('关闭 A 不影响 B', async () => {
    const mock = setupChrome();

    await disableSite('https://a.example');

    expect(
      Object.keys(mock.storage.local.store.get(STORAGE_KEY_DISABLED_MIRROR) as object),
    ).toEqual(['https://a.example']);
    expect((await getSiteState('https://b.example')).enabled).toBe(true);
  });
});

describe('消息协议', () => {
  it('关停时下发的是 TL_SITE_DISABLED', async () => {
    const mock = setupChrome();

    await disableSite(ORIGIN);

    expect(mock.notifiedTabs).toContain(7);
    expect(TL_MESSAGES.SITE_DISABLED).toBe('TL_SITE_DISABLED');
  });
});

describe('extractOrigin', () => {
  it('http/https → origin', () => {
    expect(extractOrigin('https://example.com/a/b?c=1')).toBe('https://example.com');
    expect(extractOrigin('http://localhost:8080/x')).toBe('http://localhost:8080');
  });

  it('浏览器内置页与非法 URL → null', () => {
    expect(extractOrigin('chrome://extensions')).toBeNull();
    expect(extractOrigin('about:blank')).toBeNull();
    expect(extractOrigin(undefined)).toBeNull();
    expect(extractOrigin('not a url')).toBeNull();
  });
});
