import { afterEach, describe, expect, it, vi } from 'vitest';
import { setupChromeStorage } from '../helpers/chrome-storage';
import {
  clearSiteFormat,
  getSiteFormatId,
  getSiteFormatMap,
  pruneSiteFormats,
  setSiteFormatId,
} from '../../src/shared/site-format-storage';
import { STORAGE_KEY_SITE_FORMAT } from '../../src/shared/constants';

/**
 * `settings.siteFormat`（按站点记住格式选择）的单测（tasks.md T060）。
 *
 * 覆盖：目标格式不存在时视为未设置并**删除该记录**、空对象即未设置、
 * 不同站点的选择相互独立。
 */

const ORIGIN_A = 'https://a.example';
const ORIGIN_B = 'https://b.example';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('读写', () => {
  it('写入后可读回', async () => {
    setupChromeStorage();

    await setSiteFormatId(ORIGIN_A, 'fmt-1');

    expect(await getSiteFormatId(ORIGIN_A, ['fmt-1'])).toBe('fmt-1');
  });

  it('空对象即未设置', async () => {
    setupChromeStorage();

    expect(await getSiteFormatMap()).toEqual({});
    expect(await getSiteFormatId(ORIGIN_A, ['fmt-1'])).toBeNull();
  });

  it('不同站点的选择相互独立', async () => {
    setupChromeStorage();

    await setSiteFormatId(ORIGIN_A, 'fmt-1');
    await setSiteFormatId(ORIGIN_B, 'fmt-2');

    expect(await getSiteFormatId(ORIGIN_A, ['fmt-1', 'fmt-2'])).toBe('fmt-1');
    expect(await getSiteFormatId(ORIGIN_B, ['fmt-1', 'fmt-2'])).toBe('fmt-2');
  });

  it('非法 origin 被拒绝', async () => {
    setupChromeStorage();

    await expect(setSiteFormatId('not an origin', 'fmt-1')).rejects.toThrow();
    expect(await getSiteFormatMap()).toEqual({});
  });

  it('非法 origin 不参与读取', async () => {
    setupChromeStorage({ local: { [STORAGE_KEY_SITE_FORMAT]: { 'bad origin': 'fmt-1' } } });

    expect(await getSiteFormatMap()).toEqual({});
  });
});

describe('失效记录 MUST 被清理', () => {
  it('目标格式不存在时视为未设置，并删除该记录', async () => {
    const mock = setupChromeStorage();

    await setSiteFormatId(ORIGIN_A, 'fmt-gone');

    expect(await getSiteFormatId(ORIGIN_A, ['fmt-1'])).toBeNull();
    expect(mock.local.store.get(STORAGE_KEY_SITE_FORMAT)).toEqual({});
  });

  it('clearSiteFormat 清除单条记录', async () => {
    const mock = setupChromeStorage();

    await setSiteFormatId(ORIGIN_A, 'fmt-1');
    await clearSiteFormat(ORIGIN_A);

    expect(mock.local.store.get(STORAGE_KEY_SITE_FORMAT)).toEqual({});
  });

  it('pruneSiteFormats 批量清理指向已删除格式的记录', async () => {
    const mock = setupChromeStorage();

    await setSiteFormatId(ORIGIN_A, 'fmt-1');
    await setSiteFormatId(ORIGIN_B, 'fmt-2');

    await pruneSiteFormats(['fmt-1']);

    expect(mock.local.store.get(STORAGE_KEY_SITE_FORMAT)).toEqual({ [ORIGIN_A]: 'fmt-1' });
  });
});

describe('只存本地', () => {
  it('MUST NOT 写入 sync 区域', async () => {
    const mock = setupChromeStorage();

    await setSiteFormatId(ORIGIN_A, 'fmt-1');

    expect(mock.sync.store.size).toBe(0);
  });
});
