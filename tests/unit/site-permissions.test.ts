import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildMatchPattern,
  deriveRegistrationId,
  hasSitePermission,
  injectContentScript,
  registerSiteContentScript,
  requestSitePermission,
  revokeSitePermission,
  syncEnabledSitesWithPermissions,
  unregisterSiteContentScript,
} from '../../src/background/site-permissions';
import { addEnabledSite, getEnabledSites, removeEnabledSite } from '../../src/shared/storage';
import { STORAGE_KEY_ENABLED_SITES } from '../../src/shared/constants';

/**
 * US4 单测（tasks.md T025）。
 *
 * 覆盖四条主线：
 * 1. origin → 注册 ID 派生 `tl-site-${host[:port]}`
 * 2. origin → matches 模式 `${origin}/*`
 * 3. `enabledSites` 记录 `{ origin, enabledAt }` 形态
 * 4. 撤销时的对称行为
 *
 * 依据：contracts/messaging.md §4.1、contracts/manifest.md §3。
 */

interface RegisteredScript {
  id: string;
  js: string[];
  css?: string[];
  matches: string[];
  runAt?: string;
  persistAcrossSessions?: boolean;
}

interface ChromeMock {
  store: Map<string, unknown>;
  grantedOrigins: Set<string>;
  registeredScripts: Map<string, RegisteredScript>;
  permissions: {
    request: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    contains: ReturnType<typeof vi.fn>;
    getAll: ReturnType<typeof vi.fn>;
  };
  scripting: {
    registerContentScripts: ReturnType<typeof vi.fn>;
    unregisterContentScripts: ReturnType<typeof vi.fn>;
    getRegisteredContentScripts: ReturnType<typeof vi.fn>;
    executeScript: ReturnType<typeof vi.fn>;
    insertCSS: ReturnType<typeof vi.fn>;
  };
}

/** 用内存对象模拟 `chrome.storage` / `chrome.permissions` / `chrome.scripting`。 */
function setupChrome(grantedOrigins: string[] = []): ChromeMock {
  const store = new Map<string, unknown>();
  const granted = new Set<string>(grantedOrigins);
  const registered = new Map<string, RegisteredScript>();

  const permissions = {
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
  };

  const scripting = {
    registerContentScripts: vi.fn(async (scripts: RegisteredScript[]) => {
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
    executeScript: vi.fn(async () => []),
    insertCSS: vi.fn(async () => {}),
  };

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
          for (const [key, value] of Object.entries(items)) {
            store.set(key, value);
          }
        }),
      },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
    permissions,
    scripting,
  });

  return {
    store,
    grantedOrigins: granted,
    registeredScripts: registered,
    permissions,
    scripting,
  };
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('注册 ID 与匹配模式派生', () => {
  it('origin → 注册 ID `tl-site-${host[:port]}`', () => {
    expect(deriveRegistrationId('https://example.com')).toBe('tl-site-example.com');
    expect(deriveRegistrationId('http://localhost:8080')).toBe('tl-site-localhost:8080');
    expect(deriveRegistrationId('https://sub.example.com')).toBe('tl-site-sub.example.com');
  });

  it('origin → matches 模式 `${origin}/*`', () => {
    expect(buildMatchPattern('https://example.com')).toBe('https://example.com/*');
    expect(buildMatchPattern('http://localhost:8080')).toBe('http://localhost:8080/*');
  });
});

describe('主机权限', () => {
  it('请求权限使用 `${origin}/*` 模式', async () => {
    const mock = setupChrome();

    await requestSitePermission('https://example.com');

    expect(mock.permissions.request).toHaveBeenCalledWith({
      origins: ['https://example.com/*'],
    });
    expect(mock.grantedOrigins.has('https://example.com/*')).toBe(true);
  });

  it('撤销权限使用 `${origin}/*` 模式', async () => {
    const mock = setupChrome(['https://example.com/*']);

    await revokeSitePermission('https://example.com');

    expect(mock.permissions.remove).toHaveBeenCalledWith({
      origins: ['https://example.com/*'],
    });
    expect(mock.grantedOrigins.has('https://example.com/*')).toBe(false);
  });

  it('hasSitePermission 反映当前授权状态', async () => {
    const mock = setupChrome(['https://example.com/*']);

    expect(await hasSitePermission('https://example.com')).toBe(true);
    expect(await hasSitePermission('https://other.com')).toBe(false);
    expect(mock.permissions.contains).toHaveBeenCalledWith({
      origins: ['https://example.com/*'],
    });
  });
});

describe('动态注册 content script', () => {
  it('按契约注册：id / js / css / matches / runAt / persistAcrossSessions', async () => {
    const mock = setupChrome();

    const id = await registerSiteContentScript('https://example.com');

    expect(id).toBe('tl-site-example.com');
    expect(mock.scripting.registerContentScripts).toHaveBeenCalledWith([
      {
        id: 'tl-site-example.com',
        js: ['content.js'],
        css: ['content.css'],
        matches: ['https://example.com/*'],
        runAt: 'document_idle',
        persistAcrossSessions: true,
      },
    ]);
  });

  it('同一 origin 重复启用幂等：不产生重复注册', async () => {
    const mock = setupChrome();

    await registerSiteContentScript('https://example.com');
    await registerSiteContentScript('https://example.com');

    expect(mock.scripting.registerContentScripts).toHaveBeenCalledTimes(1);
    expect(mock.registeredScripts.size).toBe(1);
  });
});

describe('注销动态 content script', () => {
  it('用同一个派生 ID 注销', async () => {
    const mock = setupChrome();
    await registerSiteContentScript('http://localhost:8080');

    await unregisterSiteContentScript('http://localhost:8080');

    expect(mock.scripting.unregisterContentScripts).toHaveBeenCalledWith({
      ids: ['tl-site-localhost:8080'],
    });
    expect(mock.registeredScripts.has('tl-site-localhost:8080')).toBe(false);
  });

  it('未注册时注销也不抛错（幂等空操作）', async () => {
    setupChrome();

    await expect(unregisterSiteContentScript('https://example.com')).resolves.toBeUndefined();
  });
});

describe('立即注入当前标签页', () => {
  it('executeScript 注入 content.js，insertCSS 补投 content.css', async () => {
    const mock = setupChrome();

    await injectContentScript(42);

    expect(mock.scripting.executeScript).toHaveBeenCalledWith({
      target: { tabId: 42 },
      files: ['content.js'],
    });
    expect(mock.scripting.insertCSS).toHaveBeenCalledWith({
      target: { tabId: 42 },
      files: ['content.css'],
    });
  });
});

describe('enabledSites 记录形态', () => {
  it('记录为 `{ origin, enabledAt }`，enabledAt 为数字', async () => {
    const mock = setupChrome();

    await addEnabledSite('https://example.com');

    const sites = mock.store.get(STORAGE_KEY_ENABLED_SITES) as Array<{
      origin: string;
      enabledAt: number;
    }>;
    expect(sites).toHaveLength(1);
    expect(sites[0]?.origin).toBe('https://example.com');
    expect(typeof sites[0]?.enabledAt).toBe('number');
    expect(sites[0]?.enabledAt).toBeGreaterThan(0);
  });

  it('同一 origin 只保留一条记录', async () => {
    const mock = setupChrome();

    await addEnabledSite('https://example.com');
    await addEnabledSite('https://example.com');

    const sites = mock.store.get(STORAGE_KEY_ENABLED_SITES) as unknown[];
    expect(sites).toHaveLength(1);
  });
});

describe('撤销时的对称行为', () => {
  it('启用与撤销的调用完全对称', async () => {
    const mock = setupChrome();
    const origin = 'https://example.com';

    // 启用：申请权限 → 注册脚本 → 写存储
    await requestSitePermission(origin);
    await registerSiteContentScript(origin);
    await addEnabledSite(origin);

    expect(mock.grantedOrigins.has('https://example.com/*')).toBe(true);
    expect(mock.registeredScripts.has('tl-site-example.com')).toBe(true);
    expect(await getEnabledSites()).toHaveLength(1);

    // 撤销：注销脚本 → 撤销权限 → 移除存储记录
    await unregisterSiteContentScript(origin);
    await revokeSitePermission(origin);
    await removeEnabledSite(origin);

    expect(mock.grantedOrigins.has('https://example.com/*')).toBe(false);
    expect(mock.registeredScripts.has('tl-site-example.com')).toBe(false);
    expect(await getEnabledSites()).toHaveLength(0);
  });

  it('授权被撤销时移除 enabledSites 记录并注销脚本', async () => {
    const mock = setupChrome(['https://example.com/*']);
    await addEnabledSite('https://example.com');
    await registerSiteContentScript('https://example.com');

    // 用户在 Chrome 扩展设置里撤销了站点访问权限
    mock.grantedOrigins.delete('https://example.com/*');

    await syncEnabledSitesWithPermissions();

    expect(await getEnabledSites()).toHaveLength(0);
    expect(mock.registeredScripts.has('tl-site-example.com')).toBe(false);
  });

  it('权限仍有效时保留 enabledSites 记录', async () => {
    setupChrome(['https://example.com/*']);
    await addEnabledSite('https://example.com');

    await syncEnabledSitesWithPermissions();

    expect(await getEnabledSites()).toHaveLength(1);
  });

  it('权限存在但记录缺失时补齐记录', async () => {
    setupChrome(['https://example.com/*']);

    await syncEnabledSitesWithPermissions();

    const sites = await getEnabledSites();
    expect(sites.map((site) => site.origin)).toEqual(['https://example.com']);
  });
});
