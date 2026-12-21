import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addTimezone, removeTimezone } from '../../src/components/timezone-actions';
import { STORAGE_KEY_TIMEZONES } from '../../src/shared/constants';
import type { TimezoneConfig } from '../../src/shared/types';

/**
 * 弹窗时区写入链路的单测。
 *
 * 覆盖 spec.md US2 场景 1/3/4 与 data-model.md §2.1 的验证规则：
 * 上限 5 项、同 id 幂等、删除后 order 压紧、非法 id 被拒绝。
 */

type ChangeListener = (
  changes: Record<string, chrome.storage.StorageChange>,
  areaName: string,
) => void;

/** 用一个内存 Map 模拟 `chrome.storage.local`。 */
function setupChrome(initial: Record<string, unknown> = {}): Map<string, unknown> {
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
  return store;
}

/** 读取存储里的原始值（未经规范化）。 */
function readStored(store: Map<string, unknown>): unknown {
  return store.get(STORAGE_KEY_TIMEZONES);
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('addTimezone', () => {
  it('空列表时添加第一个时区，order 为 0', async () => {
    const store = setupChrome();

    const result = await addTimezone('Asia/Shanghai');

    expect(result.ok).toBe(true);
    expect(result.timezones).toHaveLength(1);
    expect(result.timezones[0]).toMatchObject({ id: 'Asia/Shanghai', order: 0 });
    expect(result.timezones[0]?.displayName).toBeTruthy();
    expect(readStored(store)).toHaveLength(1);
  });

  it('连续添加 3 个时区，顺序即添加顺序', async () => {
    setupChrome();

    await addTimezone('Asia/Shanghai');
    await addTimezone('America/New_York');
    const result = await addTimezone('Europe/London');

    expect(result.ok).toBe(true);
    expect(result.timezones.map((timezone) => timezone.id)).toEqual([
      'Asia/Shanghai',
      'America/New_York',
      'Europe/London',
    ]);
    expect(result.timezones.map((timezone) => timezone.order)).toEqual([0, 1, 2]);
  });

  it('第 6 个时区被拒绝，并给出英文提示（上限 5 条）', async () => {
    setupChrome({
      [STORAGE_KEY_TIMEZONES]: [
        { id: 'Asia/Shanghai', displayName: 'China Standard Time', order: 0 },
        { id: 'America/New_York', displayName: 'Eastern Standard Time', order: 1 },
        { id: 'Europe/London', displayName: 'Greenwich Mean Time', order: 2 },
        { id: 'Europe/Paris', displayName: 'Central European Time', order: 3 },
        { id: 'Asia/Tokyo', displayName: 'Japan Standard Time', order: 4 },
      ],
    });

    const result = await addTimezone('Australia/Sydney');

    expect(result.ok).toBe(false);
    expect(result.error).toBe('You can keep up to 5 time zones. Remove one first.');
    expect(result.timezones).toHaveLength(5);
  });

  it('第 5 个时区仍可添加（上限是 5，不是 3）', async () => {
    setupChrome({
      [STORAGE_KEY_TIMEZONES]: [
        { id: 'Asia/Shanghai', displayName: 'China Standard Time', order: 0 },
        { id: 'America/New_York', displayName: 'Eastern Standard Time', order: 1 },
        { id: 'Europe/London', displayName: 'Greenwich Mean Time', order: 2 },
        { id: 'Europe/Paris', displayName: 'Central European Time', order: 3 },
      ],
    });

    const result = await addTimezone('Asia/Tokyo');

    expect(result.ok).toBe(true);
    expect(result.timezones).toHaveLength(5);
  });

  it('同 id 重复添加是幂等的：不新增、不改顺序', async () => {
    setupChrome({
      [STORAGE_KEY_TIMEZONES]: [
        { id: 'Asia/Shanghai', displayName: 'China Standard Time', order: 0 },
        { id: 'America/New_York', displayName: 'Eastern Standard Time', order: 1 },
      ],
    });

    const result = await addTimezone('Asia/Shanghai');

    expect(result.ok).toBe(true);
    expect(result.timezones).toHaveLength(2);
    expect(result.timezones.map((timezone) => timezone.id)).toEqual([
      'Asia/Shanghai',
      'America/New_York',
    ]);
    expect(result.timezones.map((timezone) => timezone.order)).toEqual([0, 1]);
  });

  it('非法 id 被拒绝，并给出中文提示', async () => {
    setupChrome();

    const result = await addTimezone('Not/AZone');

    expect(result.ok).toBe(false);
    expect(result.error).toBe('Invalid timezone.');
    expect(result.timezones).toEqual([]);
  });
});

describe('removeTimezone', () => {
  it('删除后剩余项的 order 重新压紧为 0..n-1', async () => {
    setupChrome({
      [STORAGE_KEY_TIMEZONES]: [
        { id: 'Asia/Shanghai', displayName: 'China Standard Time', order: 0 },
        { id: 'America/New_York', displayName: 'Eastern Standard Time', order: 1 },
        { id: 'Europe/London', displayName: 'Greenwich Mean Time', order: 2 },
      ],
    });

    const result = await removeTimezone('Europe/London');

    expect(result.ok).toBe(true);
    expect(result.timezones.map((timezone) => timezone.id)).toEqual([
      'Asia/Shanghai',
      'America/New_York',
    ]);
    expect(result.timezones.map((timezone) => timezone.order)).toEqual([0, 1]);
  });

  it('删除中间项后，后续项前移且 order 连续', async () => {
    setupChrome({
      [STORAGE_KEY_TIMEZONES]: [
        { id: 'Asia/Shanghai', displayName: 'China Standard Time', order: 0 },
        { id: 'America/New_York', displayName: 'Eastern Standard Time', order: 1 },
        { id: 'Europe/London', displayName: 'Greenwich Mean Time', order: 2 },
      ],
    });

    const result = await removeTimezone('America/New_York');

    expect(result.timezones.map((timezone) => timezone.id)).toEqual([
      'Asia/Shanghai',
      'Europe/London',
    ]);
    expect(result.timezones.map((timezone) => timezone.order)).toEqual([0, 1]);
  });

  it('删除不存在的时区为幂等空操作', async () => {
    const store = setupChrome({
      [STORAGE_KEY_TIMEZONES]: [
        { id: 'Asia/Shanghai', displayName: 'China Standard Time', order: 0 },
      ],
    });

    const result = await removeTimezone('Asia/Tokyo');

    expect(result.ok).toBe(true);
    expect(result.timezones).toHaveLength(1);
    expect(readStored(store)).toHaveLength(1);
  });

  it('删除最后一项后列表为空（弹窗回退到浏览器本地时区由渲染层负责）', async () => {
    setupChrome({
      [STORAGE_KEY_TIMEZONES]: [
        { id: 'Asia/Shanghai', displayName: 'China Standard Time', order: 0 },
      ],
    });

    const result = await removeTimezone('Asia/Shanghai');

    expect(result.timezones).toEqual([]);
  });
});

describe('写入后的存储内容', () => {
  it('添加 3 个时区后落盘的是完整列表（整体覆盖单个键）', async () => {
    const store = setupChrome();

    await addTimezone('Asia/Shanghai');
    await addTimezone('America/New_York');
    await addTimezone('Europe/London');

    const stored = readStored(store) as TimezoneConfig[];
    expect(stored).toHaveLength(3);
    expect(stored.map((timezone) => timezone.id)).toEqual([
      'Asia/Shanghai',
      'America/New_York',
      'Europe/London',
    ]);
    expect(stored.map((timezone) => timezone.order)).toEqual([0, 1, 2]);
  });

  it('存储中已存在非法时区时，读取层先丢弃再写入', async () => {
    setupChrome({
      [STORAGE_KEY_TIMEZONES]: [
        { id: 'Not/AZone', displayName: '坏的', order: 0 },
        { id: 'Asia/Shanghai', displayName: 'China Standard Time', order: 1 },
      ],
    });

    const result = await addTimezone('America/New_York');

    // 非法项在读取时被丢弃，剩 1 项；添加后为 2 项
    expect(result.timezones.map((timezone) => timezone.id)).toEqual([
      'Asia/Shanghai',
      'America/New_York',
    ]);
  });
});
