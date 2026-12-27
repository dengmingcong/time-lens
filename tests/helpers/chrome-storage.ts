import { vi } from 'vitest';

/**
 * `chrome.storage` 的内存替身 —— 同时支持 `local` 与 `sync` 两个区域。
 *
 * v0.4.0 起存储层是**区域感知**的（contracts/storage-sync.md §3），
 * 因此测试替身也 MUST 支持两个区域。
 */

export type ChangeListener = (
  changes: Record<string, chrome.storage.StorageChange>,
  areaName: string,
) => void;

export interface StorageAreaMock {
  store: Map<string, unknown>;
  get: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
}

export interface ChromeStorageMock {
  local: StorageAreaMock;
  sync: StorageAreaMock;
  listeners: ChangeListener[];
  /** 主动派发一次变更。 */
  emit: (areaName: string, changes: Record<string, chrome.storage.StorageChange>) => void;
  /** 设置某个区域的某个键（不触发变更事件）。 */
  seed: (area: 'local' | 'sync', key: string, value: unknown) => void;
}

export interface SetupChromeStorageOptions {
  local?: Record<string, unknown>;
  sync?: Record<string, unknown>;
  /** 让 `set` 抛错（用于验证「写入失败 MUST 抛错」）。 */
  failLocalSet?: boolean;
  /** 让 `sync.set` 抛错（用于验证「同步失败 MUST NOT 抛错」）。 */
  failSyncSet?: boolean;
  /** 让 `get` 抛错（用于验证「读取 MUST 永不抛异常」）。 */
  failLocalGet?: boolean;
  /** 额外的 `chrome.*` API（`action` / `tabs` / `permissions` …）。 */
  extra?: Record<string, unknown>;
}

function createArea(
  initial: Record<string, unknown>,
  listeners: ChangeListener[],
  areaName: string,
  options: { failSet?: boolean; failGet?: boolean },
): StorageAreaMock {
  const store = new Map<string, unknown>(Object.entries(initial));

  const get = vi.fn(async (keys?: string[] | null) => {
    if (options.failGet) {
      throw new Error('storage read failed');
    }
    const result: Record<string, unknown> = {};
    if (keys === null || keys === undefined) {
      for (const [key, value] of store.entries()) {
        result[key] = value;
      }
      return result;
    }
    for (const key of keys) {
      if (store.has(key)) {
        result[key] = store.get(key);
      }
    }
    return result;
  });

  const set = vi.fn(async (items: Record<string, unknown>) => {
    if (options.failSet) {
      throw new Error('storage write failed');
    }
    const changes: Record<string, chrome.storage.StorageChange> = {};
    for (const [key, newValue] of Object.entries(items)) {
      changes[key] = { oldValue: store.get(key), newValue };
      store.set(key, newValue);
    }
    for (const listener of [...listeners]) {
      listener(changes, areaName);
    }
  });

  const remove = vi.fn(async (keys: string[]) => {
    if (options.failSet) {
      throw new Error('storage write failed');
    }
    const changes: Record<string, chrome.storage.StorageChange> = {};
    for (const key of keys) {
      changes[key] = { oldValue: store.get(key), newValue: undefined };
      store.delete(key);
    }
    for (const listener of [...listeners]) {
      listener(changes, areaName);
    }
  });

  return { store, get, set, remove };
}

/** 安装一个 `chrome.storage` 替身（并返回控制句柄）。 */
export function setupChromeStorage(options: SetupChromeStorageOptions = {}): ChromeStorageMock {
  const listeners: ChangeListener[] = [];

  const local = createArea(options.local ?? {}, listeners, 'local', {
    failSet: options.failLocalSet,
    failGet: options.failLocalGet,
  });
  const sync = createArea(options.sync ?? {}, listeners, 'sync', {
    failSet: options.failSyncSet,
  });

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

  vi.stubGlobal('chrome', {
    ...(options.extra ?? {}),
    storage: { local, sync, onChanged },
  });

  return {
    local,
    sync,
    listeners,
    emit: (areaName, changes) => {
      for (const listener of [...listeners]) {
        listener(changes, areaName);
      }
    },
    seed: (area, key, value) => {
      (area === 'sync' ? sync : local).store.set(key, value);
    },
  };
}
