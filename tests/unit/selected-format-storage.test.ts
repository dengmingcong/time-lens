import { afterEach, describe, expect, it, vi } from 'vitest';
import { setupChromeStorage } from '../helpers/chrome-storage';
import {
  clearSelectedFormatId,
  getSelectedFormatId,
  setSelectedFormatId,
} from '../../src/shared/selected-format-storage';
import {
  LEGACY_STORAGE_KEY_SITE_FORMAT,
  STORAGE_KEY_SELECTED_FORMAT,
} from '../../src/shared/constants';

/**
 * `settings.selectedFormatId`（**全局**选中的格式）的单测（tasks.md T119）。
 *
 * 用户反馈：「时区列表顶部选择了格式化样式后，不管切换到哪个网站，都使用相同的选择，
 * 不用为每一个网站记录选择。」
 *
 * 覆盖：
 *
 * 1. 写入后可读回；
 * 2. 没选过 = 未设置（`null`）；
 * 3. 指向**已删除**的格式 = 未设置（FR-051）；
 * 4. 存的是**一个 ID**，MUST NOT 是「站点 → ID」的映射；
 * 5. 旧键 `settings.siteFormat` 被**一次性删除**（迁移）。
 */

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('读写', () => {
  it('写入后可读回', async () => {
    setupChromeStorage();

    await setSelectedFormatId('fmt-1');

    expect(await getSelectedFormatId(['fmt-1', 'fmt-2'])).toBe('fmt-1');
  });

  it('没选过 = 未设置（`null`）', async () => {
    setupChromeStorage();

    expect(await getSelectedFormatId(['fmt-1'])).toBeNull();
  });

  it('非法值（空串 / 非字符串）= 未设置', async () => {
    setupChromeStorage({ local: { [STORAGE_KEY_SELECTED_FORMAT]: '' } });

    expect(await getSelectedFormatId(['fmt-1'])).toBeNull();

    setupChromeStorage({ local: { [STORAGE_KEY_SELECTED_FORMAT]: { a: 'fmt-1' } } });

    expect(await getSelectedFormatId(['fmt-1'])).toBeNull();
  });

  it('空 ID MUST 被拒绝', async () => {
    setupChromeStorage();

    await expect(setSelectedFormatId('')).rejects.toThrow();
  });

  it('clearSelectedFormatId 清掉选择（回到「列表首项即默认」）', async () => {
    const mock = setupChromeStorage();

    await setSelectedFormatId('fmt-1');
    await clearSelectedFormatId();

    expect(mock.local.store.get(STORAGE_KEY_SELECTED_FORMAT)).toBe('');
    expect(await getSelectedFormatId(['fmt-1'])).toBeNull();
  });
});

describe('全局生效（不再按站点记）', () => {
  it('存的是**一个 ID**，MUST NOT 是「站点 → ID」的映射', async () => {
    const mock = setupChromeStorage();

    await setSelectedFormatId('fmt-1');

    const stored = mock.local.store.get(STORAGE_KEY_SELECTED_FORMAT);
    expect(typeof stored).toBe('string');
    expect(stored).toBe('fmt-1');
  });

  it('换一次选择就是**覆盖**（不会越攒越多）', async () => {
    const mock = setupChromeStorage();

    await setSelectedFormatId('fmt-1');
    await setSelectedFormatId('fmt-2');

    expect(mock.local.store.get(STORAGE_KEY_SELECTED_FORMAT)).toBe('fmt-2');
    // MUST NOT 冒出任何按站点的键
    expect([...mock.local.store.keys()]).toEqual([STORAGE_KEY_SELECTED_FORMAT]);
  });
});

describe('失效的选择', () => {
  it('指向**已删除**的格式时 MUST 视为未设置（FR-051）', async () => {
    setupChromeStorage();

    await setSelectedFormatId('fmt-gone');

    expect(await getSelectedFormatId(['fmt-1'])).toBeNull();
  });
});

describe('迁移', () => {
  it('旧的「按站点记」键 MUST 被**一次性删除**', async () => {
    const mock = setupChromeStorage({
      local: { [LEGACY_STORAGE_KEY_SITE_FORMAT]: { 'https://a.example': 'fmt-1' } },
    });
    vi.resetModules();

    // 任意一次读取都会先跑迁移
    const selected = await import('../../src/shared/selected-format-storage');
    expect(await selected.getSelectedFormatId(['fmt-1'])).toBeNull();
    expect(mock.local.store.has(LEGACY_STORAGE_KEY_SITE_FORMAT)).toBe(false);
  });

  it('迁移 MUST **幂等**（重复读取不报错、不重复处理）', async () => {
    const mock = setupChromeStorage({
      local: { [LEGACY_STORAGE_KEY_SITE_FORMAT]: { 'https://a.example': 'fmt-1' } },
    });
    vi.resetModules();

    const selected = await import('../../src/shared/selected-format-storage');
    await selected.getSelectedFormatId(['fmt-1']);
    await selected.getSelectedFormatId(['fmt-1']);
    await selected.getSelectedFormatId(['fmt-1']);

    expect(mock.local.store.has(LEGACY_STORAGE_KEY_SITE_FORMAT)).toBe(false);
  });
});

describe('只存本地', () => {
  it('MUST NOT 写入 sync 区域', async () => {
    const mock = setupChromeStorage();

    await setSelectedFormatId('fmt-1');

    expect(mock.sync.store.size).toBe(0);
  });
});
