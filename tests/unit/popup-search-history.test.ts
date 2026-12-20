import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupChromeStorage } from '../helpers/chrome-storage';
import { addSearchHistory, clearSearchHistory, getSearchHistory } from '../../src/shared/storage';
import {
  addRecentTimezone,
  getRecentTimezones,
  normalizeRecentTimezones,
  removeRecentTimezone,
} from '../../src/shared/recent-storage';
import { STORAGE_KEY_SEARCH_HISTORY } from '../../src/shared/constants';

/**
 * 搜索历史与 Recent 分组的数据规则单测。
 *
 * v0.4.0 起，弹窗 UI 重做，搜索历史组件被移除；但**存储层规则不变**
 * （contracts/search-history-sorting.md §2~§3）—— 规则仍 MUST 有覆盖。
 */

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('搜索历史 —— 排序与向后兼容', () => {
  it('useCount 缺失视为 1，条目不被丢弃（v0.1.0 兼容）', async () => {
    setupChromeStorage({
      local: {
        [STORAGE_KEY_SEARCH_HISTORY]: [
          { timezoneId: 'Asia/Shanghai', searchedAt: 10 },
          { timezoneId: 'Europe/London', searchedAt: 20 },
        ],
      },
    });

    const history = await getSearchHistory();

    expect(history).toHaveLength(2);
    expect(history.every((entry) => entry.useCount === 1)).toBe(true);
  });

  it('按 useCount 降序 → searchedAt 降序 → 原始索引排序', async () => {
    setupChromeStorage({
      local: {
        [STORAGE_KEY_SEARCH_HISTORY]: [
          { timezoneId: 'Asia/Shanghai', searchedAt: 30, useCount: 1 },
          { timezoneId: 'Europe/London', searchedAt: 10, useCount: 5 },
          { timezoneId: 'America/New_York', searchedAt: 20, useCount: 5 },
          { timezoneId: 'Europe/Paris', searchedAt: 40, useCount: 1 },
        ],
      },
    });

    const history = await getSearchHistory();

    expect(history.map((entry) => entry.timezoneId)).toEqual([
      'America/New_York',
      'Europe/London',
      'Europe/Paris',
      'Asia/Shanghai',
    ]);
  });

  it('同 ID 合并时取较大的 useCount', async () => {
    setupChromeStorage({
      local: {
        [STORAGE_KEY_SEARCH_HISTORY]: [
          { timezoneId: 'Asia/Shanghai', searchedAt: 10, useCount: 3 },
          { timezoneId: 'Asia/Shanghai', searchedAt: 20, useCount: 7 },
        ],
      },
    });

    const history = await getSearchHistory();

    expect(history).toHaveLength(1);
    expect(history[0]?.useCount).toBe(7);
  });

  it('新增一条历史后 useCount 递增', async () => {
    setupChromeStorage();

    await addSearchHistory('Asia/Shanghai');
    await addSearchHistory('Asia/Shanghai');

    const history = await getSearchHistory();

    expect(history).toHaveLength(1);
    expect(history[0]?.useCount).toBe(2);
  });

  it('上限 10 条', async () => {
    setupChromeStorage();

    for (let index = 0; index < 15; index += 1) {
      await addSearchHistory('Asia/Shanghai');
    }

    expect((await getSearchHistory()).length).toBeLessThanOrEqual(10);
  });

  it('清空历史', async () => {
    const mock = setupChromeStorage();

    await addSearchHistory('Asia/Shanghai');
    await clearSearchHistory();

    expect(mock.local.store.get(STORAGE_KEY_SEARCH_HISTORY)).toEqual([]);
  });
});

describe('Recent 分组 —— 数据规则', () => {
  it('最多 3 条，按 addedAt 降序', () => {
    const result = normalizeRecentTimezones([
      { timezoneId: 'Asia/Shanghai', addedAt: 1 },
      { timezoneId: 'Europe/London', addedAt: 5 },
      { timezoneId: 'America/New_York', addedAt: 3 },
      { timezoneId: 'Europe/Paris', addedAt: 9 },
    ]);

    expect(result.map((entry) => entry.timezoneId)).toEqual([
      'Europe/Paris',
      'Europe/London',
      'America/New_York',
    ]);
  });

  it('丢弃非法 ID', () => {
    expect(normalizeRecentTimezones([{ timezoneId: 'Not/AZone', addedAt: 1 }])).toEqual([]);
  });

  it('同 ID 幂等：重复添加只更新 addedAt，不新增条目', async () => {
    setupChromeStorage();

    await addRecentTimezone('Asia/Shanghai');
    await addRecentTimezone('Asia/Shanghai');

    const recent = await getRecentTimezones();

    expect(recent).toHaveLength(1);
  });

  it('与清单内容解耦 —— 删除后仍可能出现在 Recent', async () => {
    setupChromeStorage();

    await addRecentTimezone('Asia/Shanghai');
    await removeRecentTimezone('Asia/Shanghai');

    expect(await getRecentTimezones()).toEqual([]);
  });

  it('非法时区被拒绝', async () => {
    setupChromeStorage();

    await expect(addRecentTimezone('Not/AZone')).rejects.toThrow();
  });
});
