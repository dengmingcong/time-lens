import { afterEach, describe, expect, it, vi } from 'vitest';
import { setupChromeStorage } from '../helpers/chrome-storage';
import {
  getDisabledMirror,
  getDisabledSites,
  isSiteEnabled,
  markSiteDisabled,
  unmarkSiteDisabled,
} from '../../src/shared/site-storage';
import { STORAGE_KEY_DISABLED_MIRROR, SYNC_KEY_PREFIX } from '../../src/shared/constants';

/**
 * 拒绝清单的存储层单测（tasks.md T069）。
 *
 * 覆盖：origin 格式校验、幂等、**重新开启即删除键**（MUST NOT 写 `false`）、
 * 本地镜像与 sync 合并时 **sync 优先**、同步写入失败 MUST NOT 抛错中断 UI。
 */

const ORIGIN = 'https://example.com';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('origin 格式校验', () => {
  it('接受 scheme://host[:port]', async () => {
    setupChromeStorage();

    await expect(markSiteDisabled('https://example.com')).resolves.toBeUndefined();
    await expect(markSiteDisabled('http://localhost:8080')).resolves.toBeUndefined();
  });

  it('拒绝非法 origin', async () => {
    setupChromeStorage();

    await expect(markSiteDisabled('not an origin')).rejects.toThrow();
    await expect(markSiteDisabled('https://example.com/path')).rejects.toThrow();
  });
});

describe('标记关闭', () => {
  it('本地镜像先写，且本地效果立即生效', async () => {
    const mock = setupChromeStorage();

    await markSiteDisabled(ORIGIN);

    expect(mock.local.store.get(STORAGE_KEY_DISABLED_MIRROR)).toEqual({
      [ORIGIN]: expect.any(Number),
    });
    expect(await isSiteEnabled(ORIGIN)).toBe(false);
  });

  it('每站点一个 sync 键（MUST NOT 用单个数组项）', async () => {
    const mock = setupChromeStorage();

    await markSiteDisabled(ORIGIN);
    await markSiteDisabled('https://other.example');

    expect(mock.sync.store.get(`${SYNC_KEY_PREFIX}${ORIGIN}`)).toEqual(expect.any(Number));
    expect(mock.sync.store.get(`${SYNC_KEY_PREFIX}https://other.example`)).toEqual(
      expect.any(Number),
    );
    expect(mock.sync.store.size).toBe(2);
  });

  it('幂等：重复关闭同一 origin 不产生重复键', async () => {
    const mock = setupChromeStorage();

    await markSiteDisabled(ORIGIN);
    await markSiteDisabled(ORIGIN);

    expect(Object.keys(mock.local.store.get(STORAGE_KEY_DISABLED_MIRROR) as object)).toEqual([
      ORIGIN,
    ]);
    expect(mock.sync.store.size).toBe(1);
  });
});

describe('重新开启即删除键', () => {
  it('删除本地镜像条目与 sync 键（MUST NOT 写 false）', async () => {
    const mock = setupChromeStorage();

    await markSiteDisabled(ORIGIN);
    await unmarkSiteDisabled(ORIGIN);

    expect(mock.local.store.get(STORAGE_KEY_DISABLED_MIRROR)).toEqual({});
    expect(mock.sync.store.has(`${SYNC_KEY_PREFIX}${ORIGIN}`)).toBe(false);
    expect(await isSiteEnabled(ORIGIN)).toBe(true);
  });

  it('未关闭过的站点取消关闭是幂等空操作', async () => {
    const mock = setupChromeStorage();

    await unmarkSiteDisabled(ORIGIN);

    expect(mock.sync.store.size).toBe(0);
  });
});

describe('本地镜像与 sync 的合并', () => {
  it('sync 优先于本地镜像', async () => {
    setupChromeStorage({
      local: { [STORAGE_KEY_DISABLED_MIRROR]: { [ORIGIN]: 1000 } },
      sync: { [`${SYNC_KEY_PREFIX}${ORIGIN}`]: 2000 },
    });

    const disabled = await getDisabledSites();

    expect(disabled[ORIGIN]).toBe(2000);
  });

  it('只有本地镜像时也能读到（离线兜底）', async () => {
    setupChromeStorage({ local: { [STORAGE_KEY_DISABLED_MIRROR]: { [ORIGIN]: 1000 } } });

    const disabled = await getDisabledSites();

    expect(disabled[ORIGIN]).toBe(1000);
  });

  it('丢弃非法 origin 与非数字时间戳', async () => {
    setupChromeStorage({
      local: {
        [STORAGE_KEY_DISABLED_MIRROR]: {
          [ORIGIN]: 1000,
          'bad origin': 1,
          'https://x.example': 'x',
        },
      },
    });

    expect(await getDisabledMirror()).toEqual({ [ORIGIN]: 1000 });
  });
});

describe('同步失败 MUST NOT 中断 UI', () => {
  it('sync.set 抛错时 markSiteDisabled 仍成功（本地效果生效）', async () => {
    const mock = setupChromeStorage({ failSyncSet: true });

    await expect(markSiteDisabled(ORIGIN)).resolves.toBeUndefined();

    expect(mock.local.store.get(STORAGE_KEY_DISABLED_MIRROR)).toEqual({
      [ORIGIN]: expect.any(Number),
    });
    expect(await isSiteEnabled(ORIGIN)).toBe(false);
  });

  it('sync.remove 抛错时 unmarkSiteDisabled 仍成功', async () => {
    const mock = setupChromeStorage({ failSyncSet: true });

    await markSiteDisabled(ORIGIN);
    await expect(unmarkSiteDisabled(ORIGIN)).resolves.toBeUndefined();

    expect(mock.local.store.get(STORAGE_KEY_DISABLED_MIRROR)).toEqual({});
  });
});
