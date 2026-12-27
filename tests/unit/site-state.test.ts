import { afterEach, describe, expect, it, vi } from 'vitest';
import { setupChromeStorage } from '../helpers/chrome-storage';
import { isSiteEnabled } from '../../src/shared/site-storage';
import { getSiteState } from '../../src/background/actions';
import { STORAGE_KEY_DISABLED_MIRROR, SYNC_KEY_PREFIX } from '../../src/shared/constants';

/**
 * 站点启用判定的单测（tasks.md T070）。
 *
 * 覆盖：「不在拒绝清单里 = 已启用」「在拒绝清单里 = 已关闭」；
 * MUST NOT 依赖 `chrome.permissions`。
 */

const ORIGIN = 'https://example.com';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('isSiteEnabled', () => {
  it('不在拒绝清单里 → 已启用', async () => {
    setupChromeStorage();

    expect(await isSiteEnabled(ORIGIN)).toBe(true);
  });

  it('在本地镜像里 → 已关闭', async () => {
    setupChromeStorage({ local: { [STORAGE_KEY_DISABLED_MIRROR]: { [ORIGIN]: 1000 } } });

    expect(await isSiteEnabled(ORIGIN)).toBe(false);
  });

  it('在 sync 里 → 已关闭', async () => {
    setupChromeStorage({ sync: { [`${SYNC_KEY_PREFIX}${ORIGIN}`]: 1000 } });

    expect(await isSiteEnabled(ORIGIN)).toBe(false);
  });

  it('另一个站点被关闭不影响当前站点', async () => {
    setupChromeStorage({
      local: { [STORAGE_KEY_DISABLED_MIRROR]: { 'https://other.example': 1000 } },
    });

    expect(await isSiteEnabled(ORIGIN)).toBe(true);
  });
});

describe('getSiteState —— 判定只看拒绝清单', () => {
  it('不在拒绝清单里 → enabled: true', async () => {
    setupChromeStorage();

    expect(await getSiteState(ORIGIN)).toEqual({ enabled: true, origin: ORIGIN });
  });

  it('在拒绝清单里 → enabled: false', async () => {
    setupChromeStorage({ local: { [STORAGE_KEY_DISABLED_MIRROR]: { [ORIGIN]: 1000 } } });

    expect(await getSiteState(ORIGIN)).toEqual({ enabled: false, origin: ORIGIN });
  });

  it('MUST NOT 依赖 chrome.permissions', async () => {
    const permissions = vi.fn(() => {
      throw new Error('MUST NOT call chrome.permissions');
    });
    setupChromeStorage({
      extra: {
        permissions: {
          contains: permissions,
          request: permissions,
          remove: permissions,
          getAll: permissions,
        },
      },
    });

    await getSiteState(ORIGIN);

    expect(permissions).not.toHaveBeenCalled();
  });
});
