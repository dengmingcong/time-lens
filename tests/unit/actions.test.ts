import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { disableSite, enableSite, getSiteState } from '../../src/background/actions';
import { STORAGE_KEY_ENABLED_SITES } from '../../src/shared/constants';
import { TL_MESSAGES } from '../../src/shared/messages';

/**
 * US4 编排层单测（对应 tasks.md T033「验证 US4 独立可测」中可在机器上验证的部分）。
 *
 * 覆盖：启用流程顺序、失败回滚、停用的对称行为、跨站点独立、未启用站点零注入。
 */

interface ChromeMock {
  store: Map<string, unknown>;
  grantedOrigins: Set<string>;
  registeredScripts: Map<string, { id: string }>;
  badgeText: string[];
  badgeColors: string[];
  injectedTabs: number[];
  injectedCssTabs: number[];
  notifiedTabs: number[];
  sendMessage: ReturnType<typeof vi.fn>;
  failOn: {
    executeScript?: boolean;
    register?: boolean;
    set?: boolean;
  };
}

function setupChrome(options: { grantedOrigins?: string[] } = {}): ChromeMock {
  const store = new Map<string, unknown>();
  const granted = new Set<string>(options.grantedOrigins ?? []);
  const registered = new Map<string, { id: string }>();
  const badgeText: string[] = [];
  const badgeColors: string[] = [];
  const injectedTabs: number[] = [];
  const injectedCssTabs: number[] = [];
  const notifiedTabs: number[] = [];
  const sendMessage = vi.fn(async (_tabId: number, _message: unknown) => {
    notifiedTabs.push(_tabId);
  });
  const failOn: ChromeMock['failOn'] = {};

  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: vi.fn(async (keys: string[]) => {
          const result: Record<string, unknown> = {};
          for (const key of keys) {
            if (store.has(key)) {
              result[key] = store.get(key);
            }
          }
          return result;
        }),
        set: vi.fn(async (items: Record<string, unknown>) => {
          if (failOn.set) {
            throw new Error('QUOTA_BYTES quota exceeded');
          }
          for (const [key, value] of Object.entries(items)) {
            store.set(key, value);
          }
        }),
      },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
    permissions: {
      request: vi.fn(async ({ origins }: { origins: string[] }) => {
        for (const origin of origins) {
          granted.add(origin);
        }
        return true;
      }),
      remove: vi.fn(async ({ origins }: { origins: string[] }) => {
        for (const origin of origins) {
          granted.delete(origin);
        }
        return true;
      }),
      contains: vi.fn(async ({ origins }: { origins: string[] }) =>
        origins.every((origin) => granted.has(origin)),
      ),
      getAll: vi.fn(async () => ({ permissions: [], origins: [...granted] })),
    },
    scripting: {
      registerContentScripts: vi.fn(async (scripts: Array<{ id: string }>) => {
        if (failOn.register) {
          throw new Error('Cannot register content script');
        }
        for (const script of scripts) {
          registered.set(script.id, script);
        }
      }),
      unregisterContentScripts: vi.fn(async ({ ids }: { ids: string[] }) => {
        for (const id of ids) {
          registered.delete(id);
        }
      }),
      getRegisteredContentScripts: vi.fn(async ({ ids }: { ids?: string[] }) =>
        (ids ?? [...registered.keys()])
          .filter((id) => registered.has(id))
          .map((id) => registered.get(id)),
      ),
      executeScript: vi.fn(async ({ target }: { target: { tabId: number } }) => {
        if (failOn.executeScript) {
          throw new Error('Cannot access contents of the page');
        }
        injectedTabs.push(target.tabId);
        return [];
      }),
      insertCSS: vi.fn(async ({ target }: { target: { tabId: number } }) => {
        injectedCssTabs.push(target.tabId);
      }),
    },
    action: {
      setBadgeText: vi.fn(async ({ text }: { text: string }) => {
        badgeText.push(text);
      }),
      setBadgeBackgroundColor: vi.fn(async ({ color }: { color: string }) => {
        badgeColors.push(color);
      }),
    },
    tabs: {
      query: vi.fn(async ({ url }: { url?: string } = {}) => {
        if (!url) {
          return [];
        }
        return [{ id: 7, url: 'https://example.com/page' }];
      }),
      sendMessage,
    },
  });

  return {
    store,
    grantedOrigins: granted,
    registeredScripts: registered,
    badgeText,
    badgeColors,
    injectedTabs,
    injectedCssTabs,
    notifiedTabs,
    sendMessage,
    failOn,
  };
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('enableSite', () => {
  it('按顺序写存储 → 注册脚本 → 注入 → 置徽标', async () => {
    const mock = setupChrome();

    const result = await enableSite('https://example.com', 7);

    expect(result).toEqual({ ok: true, enabled: true });
    expect(mock.store.get(STORAGE_KEY_ENABLED_SITES)).toEqual([
      { origin: 'https://example.com', enabledAt: expect.any(Number) },
    ]);
    expect(mock.registeredScripts.has('tl-site-example.com')).toBe(true);
    expect(mock.injectedTabs).toEqual([7]);
    expect(mock.injectedCssTabs).toEqual([7]);
    expect(mock.badgeText.at(-1)).toBe('ON');
    expect(mock.badgeColors.at(-1)).toBe('#16a34a');
  });

  it('注入失败时整笔回滚并返回中文提示', async () => {
    const mock = setupChrome();
    mock.failOn.executeScript = true;

    const result = await enableSite('https://example.com', 7);

    expect(result.ok).toBe(false);
    expect(result.error).toContain('启用失败');
    expect(mock.store.get(STORAGE_KEY_ENABLED_SITES)).toEqual([]);
    expect(mock.registeredScripts.has('tl-site-example.com')).toBe(false);
  });

  it('写存储失败时不注册脚本、不注入', async () => {
    const mock = setupChrome();
    mock.failOn.set = true;

    const result = await enableSite('https://example.com', 7);

    expect(result.ok).toBe(false);
    expect(mock.registeredScripts.size).toBe(0);
    expect(mock.injectedTabs).toEqual([]);
  });
});

describe('disableSite', () => {
  it('移除记录 → 注销脚本 → 撤销权限 → 通知标签页 → 清空徽标', async () => {
    const mock = setupChrome({ grantedOrigins: ['https://example.com/*'] });
    await enableSite('https://example.com', 7);

    const result = await disableSite('https://example.com');

    expect(result).toEqual({ ok: true, enabled: false });
    expect(mock.store.get(STORAGE_KEY_ENABLED_SITES)).toEqual([]);
    expect(mock.registeredScripts.has('tl-site-example.com')).toBe(false);
    expect(mock.grantedOrigins.has('https://example.com/*')).toBe(false);
    expect(mock.notifiedTabs).toContain(7);
    expect(mock.badgeText.at(-1)).toBe('');
  });
});

describe('getSiteState', () => {
  it('记录与权限都在时为已启用', async () => {
    setupChrome({ grantedOrigins: ['https://example.com/*'] });
    await enableSite('https://example.com', 7);

    expect(await getSiteState('https://example.com')).toEqual({
      enabled: true,
      origin: 'https://example.com',
    });
  });

  it('权限被撤销后不再视为已启用', async () => {
    const mock = setupChrome({ grantedOrigins: ['https://example.com/*'] });
    await enableSite('https://example.com', 7);
    mock.grantedOrigins.delete('https://example.com/*');

    expect((await getSiteState('https://example.com')).enabled).toBe(false);
  });

  it('无记录时为未启用', async () => {
    setupChrome();

    expect(await getSiteState('https://example.com')).toEqual({
      enabled: false,
      origin: 'https://example.com',
    });
  });
});

describe('站点之间相互独立', () => {
  it('启用 A 不影响 B', async () => {
    const mock = setupChrome({ grantedOrigins: ['https://example.com/*'] });
    await enableSite('https://example.com', 7);

    const sites = mock.store.get(STORAGE_KEY_ENABLED_SITES) as Array<{ origin: string }>;
    expect(sites.map((site) => site.origin)).toEqual(['https://example.com']);
    expect((await getSiteState('https://other.com')).enabled).toBe(false);
  });
});

describe('未启用站点零注入', () => {
  it('只查询状态时不触发任何注入', async () => {
    const mock = setupChrome();

    await getSiteState('https://example.com');

    expect(mock.injectedTabs).toEqual([]);
    expect(mock.injectedCssTabs).toEqual([]);
    expect(mock.registeredScripts.size).toBe(0);
  });
});

describe('消息协议', () => {
  it('停用时下发的是 TL_SITE_DISABLED', async () => {
    const mock = setupChrome({ grantedOrigins: ['https://example.com/*'] });
    await enableSite('https://example.com', 7);

    await disableSite('https://example.com');

    expect(mock.sendMessage).toHaveBeenCalledWith(7, {
      type: TL_MESSAGES.SITE_DISABLED,
      payload: {},
    });
    expect(mock.notifiedTabs).toContain(7);
  });
});
