import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupChromeStorage } from '../helpers/chrome-storage';
import {
  addSearchHistory,
  clearSearchHistory,
  ensureDefaultTimezone,
  getAutoDismissMs,
  getBrowserTimezoneId,
  getSearchHistory,
  getTimezones,
  isValidOrigin,
  onStorageChanged,
  readArea,
  readAreaAll,
  removeArea,
  setAutoDismissMs,
  setTimezones,
  writeArea,
} from '../../src/shared/storage';
import { isValidTimezoneId } from '../../src/lib/timezone';
import {
  LEGACY_STORAGE_KEY_ENABLED_SITES,
  LEGACY_STORAGE_KEY_FORMAT,
  STORAGE_KEY_AUTO_DISMISS,
  STORAGE_KEY_DATE_TIME_FORMATS,
  STORAGE_KEY_SEARCH_HISTORY,
  STORAGE_KEY_TIMEZONES,
} from '../../src/shared/constants';

/**
 * 存储层的单测。
 *
 * 覆盖 v0.4.0 的三条新增能力：**区域感知**、**迁移**、**跨区域变更订阅**；
 * 以及既有「读取永不抛异常 / 写入失败抛错 / 字段级规范化」契约。
 */

beforeEach(() => {
  // 损坏数据会触发 console.warn，测试期间静音以保持输出干净
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('读取默认值', () => {
  it('存储为空时返回各键的默认值', async () => {
    setupChromeStorage();

    expect(await getTimezones()).toEqual([]);
    expect(await getAutoDismissMs()).toBe(5000);
    expect(await getSearchHistory()).toEqual([]);
  });

  it('存储读取抛错时不向上抛出，回退默认值', async () => {
    setupChromeStorage({ failLocalGet: true });

    expect(await getTimezones()).toEqual([]);
    expect(await getAutoDismissMs()).toBe(5000);
    expect(await getSearchHistory()).toEqual([]);
  });
});

describe('写入失败 MUST 抛错', () => {
  it('setTimezones 失败时抛出', async () => {
    setupChromeStorage({ failLocalSet: true });

    await expect(setTimezones([])).rejects.toThrow();
  });

  it('setAutoDismissMs 失败时抛出', async () => {
    setupChromeStorage({ failLocalSet: true });

    await expect(setAutoDismissMs(5000)).rejects.toThrow();
  });
});

describe('时区列表的规范化', () => {
  it('丢弃非法 ID、丢弃重复（保留首条）、截断到 5 条、压紧 order', async () => {
    setupChromeStorage({
      local: {
        [STORAGE_KEY_TIMEZONES]: [
          { id: 'Asia/Shanghai', displayName: 'x', order: 7 },
          { id: 'Not/AZone', displayName: 'y', order: 1 },
          { id: 'Asia/Shanghai', displayName: 'z', order: 2 },
          { id: 'Europe/London', displayName: 'l', order: 3 },
          { id: 'America/New_York', displayName: 'n', order: 4 },
          { id: 'Europe/Paris', displayName: 'p', order: 5 },
          { id: 'Asia/Tokyo', displayName: 't', order: 6 },
          { id: 'Australia/Sydney', displayName: 's', order: 7 },
        ],
      },
    });

    const timezones = await getTimezones();

    // 6 条合法且互不重复 → 截断到**上限 5 条**
    expect(timezones.map((item) => item.id)).toEqual([
      'Asia/Shanghai',
      'Europe/London',
      'America/New_York',
      'Europe/Paris',
      'Asia/Tokyo',
    ]);
    expect(timezones.map((item) => item.order)).toEqual([0, 1, 2, 3, 4]);
  });

  it('缺失 displayName 时回填 CLDR 显示名', async () => {
    setupChromeStorage({
      local: { [STORAGE_KEY_TIMEZONES]: [{ id: 'Asia/Shanghai' }] },
    });

    const timezones = await getTimezones();

    expect(timezones[0]?.displayName).toBe('China Standard Time');
  });
});

describe('默认时区（本地时区）', () => {
  it('本地时区 ID 是目录里的 canonical 名', () => {
    expect(isValidTimezoneId(getBrowserTimezoneId())).toBe(true);
  });

  it('列表为空时把本地时区写成默认时区', async () => {
    const mock = setupChromeStorage();

    const timezones = await ensureDefaultTimezone();

    expect(timezones).toHaveLength(1);
    expect(timezones[0]?.id).toBe(getBrowserTimezoneId());
    expect(timezones[0]?.order).toBe(0);
    expect(mock.local.store.get(STORAGE_KEY_TIMEZONES)).toEqual([
      { id: getBrowserTimezoneId(), displayName: expect.any(String), order: 0 },
    ]);
  });

  it('已有条目时原样返回且不写存储（幂等）', async () => {
    const mock = setupChromeStorage({
      local: {
        [STORAGE_KEY_TIMEZONES]: [{ id: 'Europe/London', displayName: 'London', order: 0 }],
      },
    });

    const timezones = await ensureDefaultTimezone();

    expect(timezones.map((item) => item.id)).toEqual(['Europe/London']);
    expect(mock.local.set).not.toHaveBeenCalled();
  });
});

describe('自动消失时长的规范化（上限 30 秒）', () => {
  it('越界值被夹取到 [3000, 30000]', async () => {
    setupChromeStorage({ local: { [STORAGE_KEY_AUTO_DISMISS]: 1000 } });
    expect(await getAutoDismissMs()).toBe(3000);

    setupChromeStorage({ local: { [STORAGE_KEY_AUTO_DISMISS]: 999999 } });
    expect(await getAutoDismissMs()).toBe(30000);
  });

  it('非 500 的整数倍向下取整（且不低于 3000）', async () => {
    setupChromeStorage({ local: { [STORAGE_KEY_AUTO_DISMISS]: 7250 } });
    expect(await getAutoDismissMs()).toBe(7000);

    setupChromeStorage({ local: { [STORAGE_KEY_AUTO_DISMISS]: 3200 } });
    expect(await getAutoDismissMs()).toBe(3000);
  });

  it('非数字回退默认值', async () => {
    setupChromeStorage({ local: { [STORAGE_KEY_AUTO_DISMISS]: 'abc' } });
    expect(await getAutoDismissMs()).toBe(5000);
  });

  it('写入时同样套用规范化', async () => {
    const mock = setupChromeStorage();

    await setAutoDismissMs(999999);

    expect(mock.local.store.get(STORAGE_KEY_AUTO_DISMISS)).toBe(30000);
  });
});

describe('搜索历史', () => {
  it('useCount 缺失视为 1，且条目不被丢弃', async () => {
    setupChromeStorage({
      local: {
        [STORAGE_KEY_SEARCH_HISTORY]: [{ timezoneId: 'Asia/Shanghai', searchedAt: 10 }],
      },
    });

    const history = await getSearchHistory();

    expect(history).toHaveLength(1);
    expect(history[0]?.useCount).toBe(1);
  });

  it('按 useCount 降序 → searchedAt 降序排序', async () => {
    setupChromeStorage({
      local: {
        [STORAGE_KEY_SEARCH_HISTORY]: [
          { timezoneId: 'Asia/Shanghai', searchedAt: 30, useCount: 1 },
          { timezoneId: 'Europe/London', searchedAt: 10, useCount: 5 },
          { timezoneId: 'America/New_York', searchedAt: 20, useCount: 5 },
        ],
      },
    });

    const history = await getSearchHistory();

    expect(history.map((item) => item.timezoneId)).toEqual([
      'America/New_York',
      'Europe/London',
      'Asia/Shanghai',
    ]);
  });

  it('上限 10 条', async () => {
    setupChromeStorage();

    for (let index = 0; index < 12; index += 1) {
      await addSearchHistory('Asia/Shanghai');
    }

    expect((await getSearchHistory()).length).toBeLessThanOrEqual(10);
  });

  it('clearSearchHistory 清空', async () => {
    const mock = setupChromeStorage();

    await addSearchHistory('Asia/Shanghai');
    await clearSearchHistory();

    expect(mock.local.store.get(STORAGE_KEY_SEARCH_HISTORY)).toEqual([]);
  });
});

describe('区域感知', () => {
  it('readArea 读的是对应区域的键', async () => {
    setupChromeStorage({
      local: { 'settings.timezones': ['local'] },
      sync: { 'settings.timezones': ['sync'] },
    });

    expect(await readArea('local', 'settings.timezones')).toEqual(['local']);
    expect(await readArea('sync', 'settings.timezones')).toEqual(['sync']);
  });

  it('writeArea 写的是对应区域的键', async () => {
    const mock = setupChromeStorage();

    await writeArea('sync', 'disabledSite:https://example.com', 123);

    expect(mock.sync.store.get('disabledSite:https://example.com')).toBe(123);
    expect(mock.local.store.has('disabledSite:https://example.com')).toBe(false);
  });

  it('removeArea 删除对应区域的键', async () => {
    const mock = setupChromeStorage({ sync: { 'disabledSite:https://example.com': 123 } });

    await removeArea('sync', 'disabledSite:https://example.com');

    expect(mock.sync.store.has('disabledSite:https://example.com')).toBe(false);
  });

  it('readAreaAll 读出整个区域', async () => {
    setupChromeStorage({ sync: { a: 1, b: 2 } });

    expect(await readAreaAll('sync')).toEqual({ a: 1, b: 2 });
  });

  it('读取永不抛异常', async () => {
    setupChromeStorage({ failLocalGet: true });

    await expect(readArea('local', 'whatever')).resolves.toBeUndefined();
  });
});

describe('变更订阅', () => {
  it('同时监听 local 与 sync 两个区域（契约 §3.3 约束 13）', () => {
    const mock = setupChromeStorage();

    const handler = vi.fn();
    const unsubscribe = onStorageChanged(handler);

    const changes = { 'settings.timezones': { oldValue: undefined, newValue: [] } };
    mock.emit('local', changes);
    mock.emit('sync', changes);
    unsubscribe();

    expect(handler).toHaveBeenCalledTimes(2);
    expect(handler.mock.calls[0]?.[1]).toBe('local');
    expect(handler.mock.calls[1]?.[1]).toBe('sync');
  });

  it('取消订阅后不再回调', () => {
    const mock = setupChromeStorage();

    const handler = vi.fn();
    const unsubscribe = onStorageChanged(handler);
    unsubscribe();

    mock.emit('local', { a: { oldValue: undefined, newValue: 1 } });

    expect(handler).not.toHaveBeenCalled();
  });
});

describe('origin 校验', () => {
  it('接受 scheme://host[:port]', () => {
    expect(isValidOrigin('https://example.com')).toBe(true);
    expect(isValidOrigin('http://localhost:8080')).toBe(true);
  });

  it('拒绝带路径 / 查询串 / 片段的 origin', () => {
    expect(isValidOrigin('https://example.com/path')).toBe(false);
    expect(isValidOrigin('https://example.com?a=1')).toBe(false);
    expect(isValidOrigin('https://example.com#x')).toBe(false);
    expect(isValidOrigin('not a url')).toBe(false);
    expect(isValidOrigin(undefined)).toBe(false);
  });
});

describe('迁移（v0.3.0 → v0.4.0）', () => {
  it('settings.dateTimeFormat → settings.dateTimeFormats 的唯一一项，并删除旧键', async () => {
    const mock = setupChromeStorage({ local: { [LEGACY_STORAGE_KEY_FORMAT]: 'us' } });
    vi.resetModules();

    const storage = await import('../../src/shared/storage');
    await storage.ensureMigrations();

    expect(mock.local.store.get(STORAGE_KEY_DATE_TIME_FORMATS)).toEqual([
      { id: 'builtin-us', name: 'US Style', pattern: 'MM/DD/YYYY h:mm A', order: 0 },
    ]);
    expect(mock.local.store.has(LEGACY_STORAGE_KEY_FORMAT)).toBe(false);
  });

  it('enabledSites 不做值迁移，直接删除（拒绝清单初始为空）', async () => {
    const mock = setupChromeStorage({
      local: { [LEGACY_STORAGE_KEY_ENABLED_SITES]: [{ origin: 'https://example.com' }] },
    });
    vi.resetModules();

    const storage = await import('../../src/shared/storage');
    await storage.ensureMigrations();

    expect(mock.local.store.has(LEGACY_STORAGE_KEY_ENABLED_SITES)).toBe(false);
    expect(mock.local.store.has('disabledSites.mirror')).toBe(false);
  });

  it('迁移幂等：重复执行不产生重复项', async () => {
    const mock = setupChromeStorage({ local: { [LEGACY_STORAGE_KEY_FORMAT]: 'iso' } });
    vi.resetModules();

    const storage = await import('../../src/shared/storage');
    await storage.ensureMigrations();
    await storage.ensureMigrations();

    expect(mock.local.store.get(STORAGE_KEY_DATE_TIME_FORMATS)).toHaveLength(1);
  });

  it('迁移失败 MUST NOT 阻塞启动', async () => {
    setupChromeStorage({ failLocalGet: true, failLocalSet: true });
    vi.resetModules();

    const storage = await import('../../src/shared/storage');
    await expect(storage.ensureMigrations()).resolves.toBeUndefined();
  });
});
