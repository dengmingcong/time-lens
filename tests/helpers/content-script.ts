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

/** 测试环境的选项。 */
export interface ContentScriptEnvironmentOptions {
  /**
   * 是否把影子根强制改成 `open`（仅为了让测试能读到影子根的内容）。
   *
   * 默认 `true`；**隔离性**相关的用例 MUST 传 `false` —— 那样才能断言
   * 生产代码用的是 `mode: 'closed'`（契约 O2）。
   */
  openShadow?: boolean;
}

/**
 * 装好内容脚本需要的环境（DOM + `chrome.storage` + 可读的影子根）。
 *
 * @param seed 预置的存储内容；不传则用「一个时区 + 内置 ISO 格式」。
 * @param options 环境选项（见 {@link ContentScriptEnvironmentOptions}）。
 */
export function setupContentScriptEnvironment(
  seed: ContentScriptStorageSeed = {},
  options: ContentScriptEnvironmentOptions = {},
): ContentScriptEnvironment {
  document.body.innerHTML = '';
  // 宿主 id 已唯一化（`timelens-root-<n>`）→ 按前缀清掉全部
  for (const host of document.querySelectorAll('[id^="timelens-root"]')) {
    host.remove();
  }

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
  if (options.openShadow !== false) {
    const original = Element.prototype.attachShadow;
    vi.spyOn(Element.prototype, 'attachShadow').mockImplementation(function (
      this: Element,
      init: ShadowRootInit,
    ): ShadowRoot {
      return original.call(this, { ...init, mode: 'open' });
    });
  }

  // jsdom 没有布局引擎 → Range.getBoundingClientRect 不存在，补一个固定矩形
  if (typeof Range.prototype.getBoundingClientRect !== 'function') {
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
      value: () => new DOMRect(0, 0, 80, 18),
      configurable: true,
    });
  }

  return { localStore, syncStore };
}

/**
 * 取当前页面上的浮层宿主。
 *
 * ⚠️ 宿主 id 已唯一化（`timelens-root-<n>`，FR-042）→ MUST NOT 再按固定 id 查。
 *
 * @returns 宿主元素；页面上没有浮层时返回 `null`。
 */
export function getPopupHost(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[id^="timelens-root-"]');
}

/** 移除页面上的**全部**浮层宿主。 */
export function removePopupHosts(): void {
  for (const host of document.querySelectorAll('[id^="timelens-root-"]')) {
    host.remove();
  }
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
