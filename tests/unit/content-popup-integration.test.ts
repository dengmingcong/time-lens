import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getPopupHost,
  selectAndDetect,
  setupContentScriptEnvironment,
} from '../helpers/content-script';

/**
 * 内容脚本的端到端接线回归测试（缺陷修复：弹窗显示「当前时间」而非被选中的时间戳）。
 *
 * 缺陷回顾：v0.1.0 起，内容脚本入口的 `buildRows()` 用 `Date.now()`
 * 作为渲染基准，且 `DetectionResult.parsed`（含 `epochMs`）在调用 `showPopup()`
 * 时被丢弃 —— 于是双击 `1704700800` 弹出的却是**当前时间**。
 *
 * 本测试把内容脚本整体装起来（真实模块 + 真实选区事件），断言弹窗里显示的
 * 是**被选中的那个时间戳**的时刻，而不是「现在」。
 *
 * 手法：把 `attachShadow` 的 mode 临时改为 `open`，让测试能读到影子根内的
 * 弹窗内容（被验证的行为与 shadow 模式无关）。
 */

/** 被选中的时间戳与其期望的本地时间（Asia/Shanghai，ISO 格式）。 */
const SELECTED_RAW = '1704700800';
const SELECTED_EPOCH_MS = 1704700800000;
const EXPECTED_TIME = '2024-01-08 16:00:00';
/** 一个合法的 IANA 时区（`isValidTimezoneId` 会校验）。 */
const TIMEZONE_ID = 'Asia/Shanghai';

beforeEach(() => {
  setupContentScriptEnvironment({
    timezones: [{ id: TIMEZONE_ID, displayName: 'China Standard Time', order: 0 }],
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('内容脚本 —— 弹窗显示被选中的时间戳', () => {
  it('双击 1704700800 → 弹窗显示该时间戳的本地时间，而不是「当前时间」', async () => {
    // 装载内容脚本（其入口 IIFE 会读配置并启动检测器）
    vi.resetModules();
    await import('../../src/contents/timelens');

    // 等配置读取完成
    await new Promise((resolve) => setTimeout(resolve, 30));

    // 构造选区并触发 mouseup（模拟双击选中）
    selectAndDetect(SELECTED_RAW);

    await new Promise((resolve) => setTimeout(resolve, 50));

    const host = getPopupHost();
    expect(host).not.toBeNull();

    const shadow = host?.shadowRoot;
    const timeText = shadow?.querySelector('[data-slot="overlay-time"]')?.textContent ?? '';
    const labelText = shadow?.querySelector('[data-slot="overlay-label"]')?.textContent ?? '';

    expect(timeText).toBe(`${EXPECTED_TIME} +0800`);
    // FR-052：页面内浮层使用与主页一致的**完整格式**
    expect(labelText).toContain('Asia/Shanghai');
    expect(labelText).toContain('UTC+08:00');

    // 关键断言：不得显示「当前时间」
    const nowText = new Date().toISOString().slice(0, 10);
    expect(timeText).not.toContain(nowText);
    expect(SELECTED_EPOCH_MS).toBe(1704700800000);
  });
});
