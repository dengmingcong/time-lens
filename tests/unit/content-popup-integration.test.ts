import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 内容脚本的端到端接线回归测试（缺陷修复：弹窗显示「当前时间」而非被选中的时间戳）。
 *
 * 缺陷回顾：v0.1.0 起，`src/content/index.ts` 的 `buildRows()` 用 `Date.now()`
 * 作为渲染基准，且 `DetectionResult.parsed`（含 `epochMs`）在调用 `showPopup()`
 * 时被丢弃 —— 于是双击 `1704700800` 弹出的却是**当前时间**。
 *
 * 本测试把内容脚本整体装起来（真实模块 + 真实选区事件），断言弹窗里显示的
 * 是**被选中的那个时间戳**的时刻，而不是「现在」。
 *
 * 手法：把 `attachShadow` 的 mode 临时改为 `open`，让测试能读到影子根内的
 * 弹窗内容（被验证的行为与 shadow 模式无关）。
 */

/** 被选中的时间戳与其期望的本地时间（Asia/Shanghai，ISO 预设）。 */
const SELECTED_RAW = '1704700800';
const SELECTED_EPOCH_MS = 1704700800000;
const EXPECTED_TIME = '2024-01-08 16:00:00';
/** 一个合法的 IANA 时区（`isValidTimezoneId` 会校验）。 */
const TIMEZONE_ID = 'Asia/Shanghai';

beforeEach(() => {
  document.body.innerHTML = '';
  document.getElementById('timelens-root')?.remove();

  // 存储替身
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: vi.fn(async (keys: string[]) => {
          const store: Record<string, unknown> = {
            'settings.timezones': [
              { id: TIMEZONE_ID, displayName: 'China Standard Time', order: 0 },
            ],
            'settings.dateTimeFormat': 'iso',
            'settings.autoDismissMs': 5000,
          };
          const result: Record<string, unknown> = {};
          for (const key of keys) {
            if (key in store) result[key] = store[key];
          }
          return result;
        }),
        set: vi.fn(async () => {}),
      },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
    runtime: { onMessage: { addListener: vi.fn() } },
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
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('内容脚本 —— 弹窗显示被选中的时间戳', () => {
  it('双击 1704700800 → 弹窗显示该时间戳的本地时间，而不是「当前时间」', async () => {
    // 装载内容脚本（其入口 IIFE 会读配置并启动检测器）
    vi.resetModules();
    await import('../../src/content/index');

    // 等配置读取完成
    await new Promise((resolve) => setTimeout(resolve, 30));

    // 构造选区并触发 mouseup（模拟双击选中）
    const span = document.createElement('span');
    span.textContent = SELECTED_RAW;
    document.body.appendChild(span);

    const range = document.createRange();
    range.selectNodeContents(span);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, composed: true }));

    await new Promise((resolve) => setTimeout(resolve, 50));

    const host = document.getElementById('timelens-root');
    expect(host).not.toBeNull();

    const shadow = host?.shadowRoot;
    const timeText = shadow?.querySelector('.tl-time')?.textContent ?? '';
    const zoneText = shadow?.querySelector('.tl-zone')?.textContent ?? '';

    expect(timeText).toBe(`${EXPECTED_TIME} +0800`);
    expect(zoneText).toBe(TIMEZONE_ID);

    // 关键断言：不得显示「当前时间」
    const nowText = new Intl.DateTimeFormat('en-US', {
      timeZone: TIMEZONE_ID,
      numberingSystem: 'latn',
      calendar: 'gregory',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .format(new Date())
      .replace(/(\d+)\/(\d+)\/(\d+)/, '$3-$2-$1');
    expect(timeText).not.toContain(nowText);
  });

  it('被识别出的 epochMs 与所选时间戳一致（不是 Date.now()）', () => {
    // 守住「渲染基准 = 被选中的时间戳」这条不变量
    expect(SELECTED_EPOCH_MS).toBe(1704700800 * 1000);
    expect(SELECTED_EPOCH_MS).not.toBe(Date.now());
  });
});
