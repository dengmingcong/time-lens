import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addEnabledSite,
  addSearchHistory,
  clearSearchHistory,
  getAutoDismissMs,
  getDateTimeFormat,
  getEnabledSites,
  getSearchHistory,
  getTimezones,
  isValidOrigin,
  onStorageChanged,
  removeEnabledSite,
  setAutoDismissMs,
  setDateTimeFormat,
  setTimezones,
} from '../../src/shared/storage';
import {
  STORAGE_KEY_AUTO_DISMISS,
  STORAGE_KEY_ENABLED_SITES,
  STORAGE_KEY_FORMAT,
  STORAGE_KEY_SEARCH_HISTORY,
  STORAGE_KEY_TIMEZONES,
} from '../../src/shared/constants';

type ChangeListener = (
  changes: Record<string, chrome.storage.StorageChange>,
  areaName: string,
) => void;

interface StorageMock {
  store: Map<string, unknown>;
  listeners: ChangeListener[];
  emit: (areaName: string, changes: Record<string, chrome.storage.StorageChange>) => void;
}

/** 用一个内存 Map 模拟 `chrome.storage.local`。 */
function setupChrome(initial: Record<string, unknown> = {}): StorageMock {
  const store = new Map<string, unknown>(Object.entries(initial));
  const listeners: ChangeListener[] = [];

  const local = {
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
      const changes: Record<string, chrome.storage.StorageChange> = {};
      for (const [key, newValue] of Object.entries(items)) {
        changes[key] = { oldValue: store.get(key), newValue };
        store.set(key, newValue);
      }
      for (const listener of [...listeners]) {
        listener(changes, 'local');
      }
    }),
  };

  const onChanged = {
    addListener: vi.fn((listener: ChangeListener) => {
      listeners.push(listener);
    }),
    removeListener: vi.fn((listener: ChangeListener) => {
      const index = listeners.indexOf(listener);
      if (index >= 0) {
        listeners.splice(index, 1);
      }
    }),
  };

  vi.stubGlobal('chrome', { storage: { local, onChanged } });

  return {
    store,
    listeners,
    emit: (areaName, changes) => {
      for (const listener of [...listeners]) {
        listener(changes, areaName);
      }
    },
  };
}

beforeEach(() => {
  // 损坏数据会触发 console.warn，测试期间静音以保持输出干净
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('读取默认值', () => {
  it('存储为空时返回各键的默认值', async () => {
    setupChrome();

    expect(await getTimezones()).toEqual([]);
    expect(await getDateTimeFormat()).toBe('iso');
    expect(await getAutoDismissMs()).toBe(5000);
    expect(await getSearchHistory()).toEqual([]);
    expect(await getEnabledSites()).toEqual([]);
  });

  it('存储读取抛错时不向上抛出，回退默认值', async () => {
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: vi.fn(async () => {
            throw new Error('上下文失效');
          }),
          set: vi.fn(async () => {}),
        },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    });

    expect(await getTimezones()).toEqual([]);
    expect(await getDateTimeFormat()).toBe('iso');
    expect(await getAutoDismissMs()).toBe(5000);
  });
});

describe('时区列表的字段级校验', () => {
  it('丢弃非法 ID、丢弃重复 ID（保留第一条）、截断到前 3 项', async () => {
    setupChrome({
      [STORAGE_KEY_TIMEZONES]: [
        { id: 'Asia/Shanghai', displayName: 'China Standard Time', order: 5 },
        { id: 'Not/AZone', displayName: '无效', order: 1 },
        { id: 'Asia/Shanghai', displayName: '重复项', order: 2 },
        { id: 'America/New_York', displayName: 'Eastern Standard Time', order: 3 },
        { id: 'Europe/London', displayName: 'Greenwich Mean Time', order: 4 },
        { id: 'Asia/Tokyo', displayName: 'Japan Standard Time', order: 5 },
      ],
    });

    const timezones = await getTimezones();

    expect(timezones.map((zone) => zone.id)).toEqual([
      'Asia/Shanghai',
      'America/New_York',
      'Europe/London',
    ]);
    expect(timezones[0]?.displayName).toBe('China Standard Time');
  });

  it('order 压紧为 0..n-1', async () => {
    setupChrome({
      [STORAGE_KEY_TIMEZONES]: [
        { id: 'Europe/London', displayName: 'Greenwich Mean Time', order: 9 },
        { id: 'Asia/Tokyo', displayName: 'Japan Standard Time', order: 4 },
      ],
    });

    const timezones = await getTimezones();

    expect(timezones.map((zone) => zone.order)).toEqual([0, 1]);
  });

  it('displayName 缺失时用目录中的显示名补齐', async () => {
    setupChrome({
      [STORAGE_KEY_TIMEZONES]: [{ id: 'Asia/Shanghai', order: 0 }],
    });

    const timezones = await getTimezones();

    expect(timezones[0]?.displayName).toBe('China Standard Time');
  });

  it('结构非法时回退默认值', async () => {
    setupChrome({ [STORAGE_KEY_TIMEZONES]: 'not-an-array' });

    expect(await getTimezones()).toEqual([]);
  });
});

describe('格式与自动消失时长的字段级校验', () => {
  it('未知格式 ID 回退 iso', async () => {
    setupChrome({ [STORAGE_KEY_FORMAT]: 'custom' });

    expect(await getDateTimeFormat()).toBe('iso');
  });

  it('autoDismissMs 越界夹取到 [3000, 10000]', async () => {
    setupChrome({ [STORAGE_KEY_AUTO_DISMISS]: 0 });
    expect(await getAutoDismissMs()).toBe(3000);

    setupChrome({ [STORAGE_KEY_AUTO_DISMISS]: 99999 });
    expect(await getAutoDismissMs()).toBe(10000);
  });

  it('autoDismissMs 非 500 整数倍时向下对齐', async () => {
    setupChrome({ [STORAGE_KEY_AUTO_DISMISS]: 3700 });
    expect(await getAutoDismissMs()).toBe(3500);

    setupChrome({ [STORAGE_KEY_AUTO_DISMISS]: 3200 });
    expect(await getAutoDismissMs()).toBe(3000);

    setupChrome({ [STORAGE_KEY_AUTO_DISMISS]: 9999 });
    expect(await getAutoDismissMs()).toBe(9500);
  });

  it('autoDismissMs 非数字时回退默认值', async () => {
    setupChrome({ [STORAGE_KEY_AUTO_DISMISS]: 'abc' });

    expect(await getAutoDismissMs()).toBe(5000);
  });
});

describe('搜索历史的字段级校验', () => {
  /** 12 个真实 IANA ID（用于构造超过 10 条上限的历史）。 */
  const VALID_IDS = [
    'Asia/Tokyo',
    'Europe/London',
    'America/New_York',
    'Asia/Shanghai',
    'Europe/Paris',
    'Asia/Kolkata',
    'America/Los_Angeles',
    'Europe/Berlin',
    'Asia/Singapore',
    'Australia/Sydney',
    'America/Sao_Paulo',
    'Africa/Cairo',
  ];

  it('丢弃非法条目、同 ID 保留最新一条、按时间倒序、截断到 10 条', async () => {
    const entries: Array<{ timezoneId: string; searchedAt: unknown }> = VALID_IDS.map(
      (timezoneId, index) => ({
        timezoneId,
        searchedAt: 1000 + index,
      }),
    );
    entries.push({ timezoneId: 'Not/AZone', searchedAt: 9999 });
    entries.push({ timezoneId: 'Asia/Tokyo', searchedAt: 'bad' });

    setupChrome({
      [STORAGE_KEY_SEARCH_HISTORY]: [
        ...entries,
        { timezoneId: 'Asia/Shanghai', searchedAt: 5000 },
        { timezoneId: 'Asia/Shanghai', searchedAt: 6000 },
      ],
    });

    const history = await getSearchHistory();

    expect(history).toHaveLength(10);
    // 同 ID 保留最新一条（6000 > 5000），且排在按时间倒序后的正确位置
    const shanghai = history.find((entry) => entry.timezoneId === 'Asia/Shanghai');
    expect(shanghai?.searchedAt).toBe(6000);
    expect(history.map((entry) => entry.searchedAt)).toEqual(
      [...history.map((entry) => entry.searchedAt)].sort((a, b) => b - a),
    );
  });

  it('结构非法时回退默认值', async () => {
    setupChrome({ [STORAGE_KEY_SEARCH_HISTORY]: 42 });

    expect(await getSearchHistory()).toEqual([]);
  });
});

describe('已启用站点的字段级校验', () => {
  it('丢弃非法 origin 并去重', async () => {
    setupChrome({
      [STORAGE_KEY_ENABLED_SITES]: [
        { origin: 'https://example.com', enabledAt: 1000 },
        { origin: 'not-a-url', enabledAt: 2000 },
        { origin: 'https://example.com', enabledAt: 3000 },
        { origin: 'http://localhost:8080', enabledAt: 4000 },
        { origin: 'https://example.com/path?query=1', enabledAt: 5000 },
      ],
    });

    const sites = await getEnabledSites();

    expect(sites.map((site) => site.origin)).toEqual([
      'https://example.com',
      'http://localhost:8080',
    ]);
  });

  it('origin 必须是 scheme://host[:port] 形态', () => {
    expect(isValidOrigin('https://example.com')).toBe(true);
    expect(isValidOrigin('http://localhost:8080')).toBe(true);
    expect(isValidOrigin('https://example.com/path')).toBe(false);
    expect(isValidOrigin('example.com')).toBe(false);
    expect(isValidOrigin('')).toBe(false);
  });
});

describe('写入', () => {
  it('setTimezones 覆盖写入并在写入前规范化', async () => {
    const { store } = setupChrome();

    await setTimezones([
      { id: 'Asia/Shanghai', displayName: 'China Standard Time', order: 7 },
      { id: 'Not/AZone', displayName: '无效', order: 1 },
      { id: 'America/New_York', displayName: 'Eastern Standard Time', order: 2 },
    ]);

    expect(store.get(STORAGE_KEY_TIMEZONES)).toEqual([
      { id: 'Asia/Shanghai', displayName: 'China Standard Time', order: 0 },
      { id: 'America/New_York', displayName: 'Eastern Standard Time', order: 1 },
    ]);
  });

  it('setTimezones 拒绝非数组输入', async () => {
    setupChrome();

    await expect(setTimezones('nope' as never)).rejects.toThrow();
  });

  it('setDateTimeFormat 拒绝未知格式 ID', async () => {
    setupChrome();

    await expect(setDateTimeFormat('custom' as never)).rejects.toThrow();
  });

  it('setDateTimeFormat 写入合法格式 ID', async () => {
    const { store } = setupChrome();

    await setDateTimeFormat('eu');

    expect(store.get(STORAGE_KEY_FORMAT)).toBe('eu');
  });

  it('setAutoDismissMs 夹取越界值后写入', async () => {
    const { store } = setupChrome();

    await setAutoDismissMs(99999);
    expect(store.get(STORAGE_KEY_AUTO_DISMISS)).toBe(10000);

    await setAutoDismissMs(3200);
    expect(store.get(STORAGE_KEY_AUTO_DISMISS)).toBe(3000);
  });

  it('setAutoDismissMs 拒绝非数字', async () => {
    setupChrome();

    await expect(setAutoDismissMs('abc' as never)).rejects.toThrow();
  });

  it('addSearchHistory 同 ID 去重并置顶', async () => {
    const { store } = setupChrome({
      [STORAGE_KEY_SEARCH_HISTORY]: [
        { timezoneId: 'Asia/Tokyo', searchedAt: 1000 },
        { timezoneId: 'Europe/London', searchedAt: 2000 },
      ],
    });

    await addSearchHistory('Asia/Tokyo');

    const history = store.get(STORAGE_KEY_SEARCH_HISTORY) as Array<{
      timezoneId: string;
      searchedAt: number;
    }>;
    expect(history).toHaveLength(2);
    expect(history[0]?.timezoneId).toBe('Asia/Tokyo');
    expect(history[0]?.searchedAt).toBeGreaterThan(1000);
  });

  it('addSearchHistory 超过 10 条时截断最早的记录', async () => {
    const existing = [
      'Asia/Tokyo',
      'Europe/London',
      'America/New_York',
      'Asia/Shanghai',
      'Europe/Paris',
      'Asia/Kolkata',
      'America/Los_Angeles',
      'Europe/Berlin',
      'Asia/Singapore',
      'Australia/Sydney',
    ].map((timezoneId, index) => ({ timezoneId, searchedAt: 1000 + index }));

    const { store } = setupChrome({
      [STORAGE_KEY_SEARCH_HISTORY]: existing,
    });

    await addSearchHistory('Africa/Cairo');

    const history = store.get(STORAGE_KEY_SEARCH_HISTORY) as Array<{
      timezoneId: string;
      searchedAt: number;
    }>;
    expect(history).toHaveLength(10);
    expect(history[0]?.timezoneId).toBe('Africa/Cairo');
  });

  it('addSearchHistory 同一时区重复 5 次仍只占 1 条（US3 独立测试）', async () => {
    const { store } = setupChrome();

    for (let index = 0; index < 5; index += 1) {
      await addSearchHistory('Asia/Tokyo');
    }

    const history = store.get(STORAGE_KEY_SEARCH_HISTORY) as Array<{
      timezoneId: string;
      searchedAt: number;
    }>;
    expect(history).toHaveLength(1);
    expect(history[0]?.timezoneId).toBe('Asia/Tokyo');
  });

  it('clearSearchHistory 清空历史', async () => {
    const { store } = setupChrome({
      [STORAGE_KEY_SEARCH_HISTORY]: [{ timezoneId: 'Asia/Tokyo', searchedAt: 1000 }],
    });

    await clearSearchHistory();

    expect(store.get(STORAGE_KEY_SEARCH_HISTORY)).toEqual([]);
  });

  it('addEnabledSite 同一 origin 幂等', async () => {
    const { store } = setupChrome();

    await addEnabledSite('https://example.com');
    await addEnabledSite('https://example.com');

    const sites = store.get(STORAGE_KEY_ENABLED_SITES) as Array<{ origin: string }>;
    expect(sites).toHaveLength(1);
    expect(sites[0]?.origin).toBe('https://example.com');
  });

  it('addEnabledSite 拒绝非法 origin', async () => {
    setupChrome();

    await expect(addEnabledSite('example.com')).rejects.toThrow();
  });

  it('removeEnabledSite 移除记录，不存在时为空操作', async () => {
    const { store } = setupChrome({
      [STORAGE_KEY_ENABLED_SITES]: [{ origin: 'https://example.com', enabledAt: 1000 }],
    });

    await removeEnabledSite('https://example.com');
    expect(store.get(STORAGE_KEY_ENABLED_SITES)).toEqual([]);

    await removeEnabledSite('https://not-there.com');
    expect(store.get(STORAGE_KEY_ENABLED_SITES)).toEqual([]);
  });

  it('写入失败时抛出错误（由 UI 转中文提示）', async () => {
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: vi.fn(async () => ({})),
          set: vi.fn(async () => {
            throw new Error('QUOTA_BYTES quota exceeded');
          }),
        },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    });

    await expect(setDateTimeFormat('iso')).rejects.toThrow();
  });
});

describe('onStorageChanged', () => {
  it('只派发 local 区域的变更', async () => {
    const mock = setupChrome();
    const handler = vi.fn();

    const unsubscribe = onStorageChanged(handler);

    mock.emit('local', { [STORAGE_KEY_TIMEZONES]: { newValue: [] } });
    expect(handler).toHaveBeenCalledTimes(1);

    mock.emit('sync', { [STORAGE_KEY_TIMEZONES]: { newValue: [] } });
    expect(handler).toHaveBeenCalledTimes(1);

    unsubscribe();
    mock.emit('local', { [STORAGE_KEY_TIMEZONES]: { newValue: [] } });
    expect(handler).toHaveBeenCalledTimes(1);
  });
});

/* ------------------------------------------------------------------ *
 * 搜索历史智能排序（contracts/search-history-sorting.md §6 用例 1–9）
 * ------------------------------------------------------------------ */

describe('搜索历史 —— useCount 归一化与智能排序', () => {
  it('用例 1：存量条目（无 useCount）读取后 useCount === 1 且条目未被丢弃', async () => {
    setupChrome({
      [STORAGE_KEY_SEARCH_HISTORY]: [
        { timezoneId: 'Asia/Tokyo', searchedAt: 1000 },
        { timezoneId: 'Europe/London', searchedAt: 2000 },
      ],
    });

    const history = await getSearchHistory();

    expect(history).toHaveLength(2);
    expect(history.every((entry) => entry.useCount === 1)).toBe(true);
  });

  it('用例 2：useCount 非法（负数 / NaN / 字符串）夹取到 1', async () => {
    setupChrome({
      [STORAGE_KEY_SEARCH_HISTORY]: [
        { timezoneId: 'Asia/Tokyo', searchedAt: 1000, useCount: -5 },
        { timezoneId: 'Europe/London', searchedAt: 2000, useCount: Number.NaN },
        { timezoneId: 'America/New_York', searchedAt: 3000, useCount: 'many' },
      ],
    });

    const history = await getSearchHistory();

    expect(history).toHaveLength(3);
    expect(history.every((entry) => entry.useCount === 1)).toBe(true);
  });

  it('用例 3：同一时区重复搜索 5 次后只占 1 条且 useCount === 5', async () => {
    const { store } = setupChrome();

    for (let index = 0; index < 5; index += 1) {
      await addSearchHistory('Asia/Tokyo');
    }

    const history = store.get(STORAGE_KEY_SEARCH_HISTORY) as Array<{
      timezoneId: string;
      useCount: number;
    }>;
    expect(history).toHaveLength(1);
    expect(history[0]?.timezoneId).toBe('Asia/Tokyo');
    expect(history[0]?.useCount).toBe(5);
  });

  it('用例 4：两个时区 useCount 不同 → 高者排前', async () => {
    setupChrome({
      [STORAGE_KEY_SEARCH_HISTORY]: [
        { timezoneId: 'Asia/Tokyo', searchedAt: 1000, useCount: 1 },
        { timezoneId: 'America/New_York', searchedAt: 2000, useCount: 5 },
      ],
    });

    const history = await getSearchHistory();

    expect(history.map((entry) => entry.timezoneId)).toEqual(['America/New_York', 'Asia/Tokyo']);
  });

  it('用例 5：useCount 相同 → searchedAt 较新者排前', async () => {
    setupChrome({
      [STORAGE_KEY_SEARCH_HISTORY]: [
        { timezoneId: 'Asia/Tokyo', searchedAt: 1000, useCount: 3 },
        { timezoneId: 'America/New_York', searchedAt: 2000, useCount: 3 },
      ],
    });

    const history = await getSearchHistory();

    expect(history.map((entry) => entry.timezoneId)).toEqual(['America/New_York', 'Asia/Tokyo']);
  });

  it('用例 6：useCount 与 searchedAt 全相同 → 保持原序（稳定）', async () => {
    setupChrome({
      [STORAGE_KEY_SEARCH_HISTORY]: [
        { timezoneId: 'Asia/Tokyo', searchedAt: 1000, useCount: 2 },
        { timezoneId: 'Europe/London', searchedAt: 1000, useCount: 2 },
        { timezoneId: 'America/New_York', searchedAt: 1000, useCount: 2 },
      ],
    });

    const history = await getSearchHistory();

    expect(history.map((entry) => entry.timezoneId)).toEqual([
      'Asia/Tokyo',
      'Europe/London',
      'America/New_York',
    ]);
  });

  it('用例 7：超过 10 个不同时区 → 仍只保留 10 条', async () => {
    const ids = [
      'Asia/Tokyo',
      'Europe/London',
      'America/New_York',
      'Asia/Shanghai',
      'Europe/Paris',
      'Asia/Kolkata',
      'America/Los_Angeles',
      'Europe/Berlin',
      'Asia/Singapore',
      'Australia/Sydney',
      'America/Sao_Paulo',
      'Africa/Cairo',
    ];
    setupChrome({
      [STORAGE_KEY_SEARCH_HISTORY]: ids.map((timezoneId, index) => ({
        timezoneId,
        searchedAt: 1000 + index,
        useCount: index + 1,
      })),
    });

    const history = await getSearchHistory();

    expect(history).toHaveLength(10);
  });

  it('用例 8：同 ID 多条存量条目 → 保留 useCount 较大者', async () => {
    setupChrome({
      [STORAGE_KEY_SEARCH_HISTORY]: [
        { timezoneId: 'Asia/Tokyo', searchedAt: 1000, useCount: 2 },
        { timezoneId: 'Asia/Tokyo', searchedAt: 5000, useCount: 7 },
      ],
    });

    const history = await getSearchHistory();

    expect(history).toHaveLength(1);
    expect(history[0]?.useCount).toBe(7);
  });

  it('用例 9：clearSearchHistory 后列表为空', async () => {
    const { store } = setupChrome({
      [STORAGE_KEY_SEARCH_HISTORY]: [{ timezoneId: 'Asia/Tokyo', searchedAt: 1000, useCount: 3 }],
    });

    await clearSearchHistory();

    expect(store.get(STORAGE_KEY_SEARCH_HISTORY)).toEqual([]);
    expect(await getSearchHistory()).toEqual([]);
  });

  it('用例 8 补充：useCount 相同时保留 searchedAt 较新者', async () => {
    setupChrome({
      [STORAGE_KEY_SEARCH_HISTORY]: [
        { timezoneId: 'Asia/Tokyo', searchedAt: 9000, useCount: 4 },
        { timezoneId: 'Asia/Tokyo', searchedAt: 1000, useCount: 4 },
      ],
    });

    const history = await getSearchHistory();

    expect(history).toHaveLength(1);
    expect(history[0]?.searchedAt).toBe(9000);
  });
});
