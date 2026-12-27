import { vi } from 'vitest';

/**
 * 内容脚本的**测试环境** —— 装出内容脚本需要的那一套 DOM + `chrome.*` 替身。
 *
 * ⚠️ 为什么 MUST 抽出来：内容脚本的入口是一个 **IIFE**（`import` 一次就跑一次），
 * 且它注册的探测器**会一直挂在 `document` 上**。同一个测试文件里若 `import`
 * 两次 → 两个实例的探测器都会响应同一个 `mouseup` → 页面里出现**两个**浮层，
 * 后来的那个未必是断言想看的那一个（`getElementById` 只会拿到第一个）。
 *
 * → **一个测试文件里只 `import` 一次**内容脚本；需要另一套存储场景就另开文件。
 */

/** 存储替身里 local 区的初始内容。 */
export interface ContentScriptStorageSeed {
  timezones?: { id: string; displayName: string; order: number }[];
  formats?: { id: string; name: string; pattern: string; order: number }[];
  /** 全局选中的格式 ID（`settings.selectedFormatId`）。 */
  selectedFormatId?: string;
}

/** 测试环境的句柄。 */
export interface ContentScriptEnvironment {
  /** local 区的存储（测试里可以再塞键）。 */
  localStore: Map<string, unknown>;
  /** sync 区的存储。 */
  syncStore: Map<string, unknown>;
}

/**
 * 装好内容脚本需要的环境（DOM + `chrome.storage` + 可读的影子根）。
 *
 * @param seed 预置的存储内容；不传则用「一个时区 + 内置 ISO 格式」。
 */
export function setupContentScriptEnvironment(
  seed: ContentScriptStorageSeed = {},
): ContentScriptEnvironment {
  document.body.innerHTML = '';
  document.getElementById('timelens-root')?.remove();

  const timezones = seed.timezones ?? [
    { id: 'Asia/Shanghai', displayName: 'China Standard Time', order: 0 },
  ];

  const localStore = new Map<string, unknown>([
    ['settings.timezones', timezones],
    ['settings.dateTimeFormat', 'iso'],
    ['settings.autoDismissMs', 5000],
  ]);
  if (seed.formats) {
    localStore.set('settings.dateTimeFormats', seed.formats);
  }
  if (seed.selectedFormatId) {
    localStore.set('settings.selectedFormatId', seed.selectedFormatId);
  }

  const syncStore = new Map<string, unknown>();

  const area = (store: Map<string, unknown>) => ({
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
  });

  vi.stubGlobal('chrome', {
    storage: {
      local: area(localStore),
      sync: area(syncStore),
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
    runtime: { onMessage: { addListener: vi.fn() }, sendMessage: vi.fn(async () => undefined) },
  });

  // 让影子根可读（仅为测试）
  const original = Element.prototype.attachShadow;
  vi.spyOn(Element.prototype, 'attachShadow').mockImplementation(function (
    this: Element,
    init: ShadowRootInit,
  ): ShadowRoot {
    return original.call(this, { ...init, mode: 'open' });
  });

  // jsdom 没有布局引擎 → Range.getBoundingClientRect 不存在，补一个固定矩形
  if (typeof Range.prototype.getBoundingClientRect !== 'function') {
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
      value: () => new DOMRect(0, 0, 80, 18),
      configurable: true,
    });
  }

  return { localStore, syncStore };
}

/** 选中页面上的文本并触发 `mouseup`（内容脚本的识别入口）。 */
export function selectAndDetect(text: string): void {
  const span = document.createElement('span');
  span.textContent = text;
  document.body.appendChild(span);

  const range = document.createRange();
  range.selectNodeContents(span);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);

  document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, composed: true }));
}
