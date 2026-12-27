import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TL_MESSAGES } from '../../src/shared/messages';

/**
 * 内容脚本的「站点被关闭 → 被重新启用」接线回归测试。
 *
 * 缺陷回顾：内容脚本入口在**站点被关闭**时会提前 `return`（静默不激活），
 * 而 `chrome.runtime.onMessage` 的监听器注册在那个 `return` **之后** ——
 * 于是被关闭的页面永远收不到「站点已重新启用」的消息：用户在弹窗里把站点
 * 重新打开后，**当前页面仍不会恢复**，直到手动刷新页面。
 *
 * 修复：消息监听器 MUST 在任何提前 `return` **之前**注册。
 *
 * 手法：与 `content-popup-integration.test.ts` 相同 —— 真实模块 + 真实选区事件，
 * 并把 `attachShadow` 的 mode 临时改为 `open` 以便断言浮层是否出现。
 */

/** 当前页面的 origin（jsdom 默认 `http://localhost:3000`）。 */
const ORIGIN = window.location.origin;
/** 一个合法的 IANA 时区。 */
const TIMEZONE_ID = 'Asia/Shanghai';

const localStore = new Map<string, unknown>();
const syncStore = new Map<string, unknown>();

/**
 * 全部已注册的监听器（**跨用例累积**）。
 *
 * ⚠️ 每个用例都会 `vi.resetModules()` 后重新导入内容脚本 → 得到**新的模块实例**，
 * 而旧实例的探测器仍挂在 `document` 上（内容脚本没有对外的 stop 接口）。
 * 因此 `afterEach` MUST 给**所有**监听器发一条「站点已关闭」消息，把旧实例的
 * 探测器停掉 —— 否则旧实例会抢在新实例之前创建浮层，造成跨用例串扰。
 */
const allListeners: Array<(message: unknown) => void> = [];
/** 本用例内注册的监听器（`allListeners` 的尾部切片）。 */
let currentListeners: Array<(message: unknown) => void> = [];

function createArea(store: Map<string, unknown>) {
  return {
    get: vi.fn(async (keys: string[] | null) => {
      const result: Record<string, unknown> = {};
      if (keys === null) {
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
    }),
    set: vi.fn(async (items: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(items)) {
        store.set(key, value);
      }
    }),
    remove: vi.fn(async (keys: string[]) => {
      for (const key of keys) {
        store.delete(key);
      }
    }),
  };
}

beforeEach(() => {
  document.body.innerHTML = '';
  document.getElementById('timelens-root')?.remove();
  localStore.clear();
  syncStore.clear();

  localStore.set('settings.timezones', [
    { id: TIMEZONE_ID, displayName: 'China Standard Time', order: 0 },
  ]);
  localStore.set('settings.autoDismissMs', 5000);

  vi.stubGlobal('chrome', {
    storage: {
      local: createArea(localStore),
      sync: createArea(syncStore),
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
    runtime: {
      onMessage: {
        addListener: vi.fn((listener: (message: unknown) => void) => {
          allListeners.push(listener);
          currentListeners.push(listener);
        }),
        removeListener: vi.fn(),
      },
      sendMessage: vi.fn(async () => undefined),
    },
  });

  const original = Element.prototype.attachShadow;
  vi.spyOn(Element.prototype, 'attachShadow').mockImplementation(function (
    this: Element,
    init: ShadowRootInit,
  ): ShadowRoot {
    return original.call(this, { ...init, mode: 'open' });
  });

  if (typeof Range.prototype.getBoundingClientRect !== 'function') {
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
      value: () => new DOMRect(0, 0, 80, 18),
      configurable: true,
    });
  }
});

afterEach(async () => {
  // 停掉**所有**模块实例的探测器（含上一个用例遗留的），避免跨用例串扰
  for (const listener of allListeners) {
    listener({ type: TL_MESSAGES.SITE_DISABLED, payload: {} });
  }
  await new Promise((resolve) => setTimeout(resolve, 10));
  document.getElementById('timelens-root')?.remove();
  currentListeners = [];
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** 触发一次「双击选中时间戳」。 */
async function detectTimestamp(): Promise<void> {
  const span = document.createElement('span');
  span.textContent = '1704700800';
  document.body.appendChild(span);

  const range = document.createRange();
  range.selectNodeContents(span);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);

  document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, composed: true }));
  await new Promise((resolve) => setTimeout(resolve, 50));
}

describe('内容脚本 —— 站点被关闭后仍能被消息唤醒', () => {
  it('站点在加载时已被关闭：仍然注册消息监听器', async () => {
    // 拒绝清单里已经有当前站点 → 脚本会「静默不激活」
    localStore.set('disabledSites.mirror', { [ORIGIN]: Date.now() });

    vi.resetModules();
    await import('../../src/contents/timelens');
    await new Promise((resolve) => setTimeout(resolve, 30));

    // ⚠️ 关键断言：监听器 MUST 已注册（否则被关闭的页面永远无法被重新唤醒）
    expect(currentListeners.length).toBeGreaterThan(0);
  });

  it('站点在加载时已被关闭：浮层不出现', async () => {
    localStore.set('disabledSites.mirror', { [ORIGIN]: Date.now() });

    vi.resetModules();
    await import('../../src/contents/timelens');
    await new Promise((resolve) => setTimeout(resolve, 30));

    await detectTimestamp();

    expect(document.getElementById('timelens-root')).toBeNull();
  });

  it('站点被重新启用后：无需刷新页面，浮层恢复工作', async () => {
    localStore.set('disabledSites.mirror', { [ORIGIN]: Date.now() });

    vi.resetModules();
    await import('../../src/contents/timelens');
    await new Promise((resolve) => setTimeout(resolve, 30));

    // 用户在弹窗里重新启用了该站点 → 后台把站点移出拒绝清单并发来通知
    localStore.set('disabledSites.mirror', {});
    for (const listener of currentListeners) {
      listener({ type: TL_MESSAGES.SETTINGS_UPDATED, payload: {} });
    }
    await new Promise((resolve) => setTimeout(resolve, 50));

    await detectTimestamp();

    expect(document.getElementById('timelens-root')).not.toBeNull();
  });

  it('站点被关闭的通知会立即移除浮层', async () => {
    vi.resetModules();
    await import('../../src/contents/timelens');
    await new Promise((resolve) => setTimeout(resolve, 30));

    await detectTimestamp();
    expect(document.getElementById('timelens-root')).not.toBeNull();

    for (const listener of currentListeners) {
      listener({ type: TL_MESSAGES.SITE_DISABLED, payload: {} });
    }
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(document.getElementById('timelens-root')).toBeNull();
  });
});
