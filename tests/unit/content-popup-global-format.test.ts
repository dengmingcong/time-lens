import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getPopupHost,
  selectAndDetect,
  setupContentScriptEnvironment,
} from '../helpers/content-script';

/**
 * 内容脚本 —— 页面内浮层用**全局选中的那个**格式（不再按站点记）。
 *
 * 用户反馈（tasks.md T119）：「时区列表顶部选择了格式化样式后，不管切换到哪个网站，
 * 都使用相同的选择，不用为每一个网站记录选择。」
 *
 * ⚠️ **本文件只 `import` 内容脚本一次** —— 它的入口是 IIFE，且探测器会一直挂在
 * `document` 上；同一文件里 import 两次 → 两个探测器都响应 → 页面里出现两个浮层。
 * 需要另一套存储场景就另开文件（见 `content-popup-integration.test.ts`）。
 */

/** 被选中的时间戳（Asia/Shanghai → 2024-01-08 16:00:00）。 */
const SELECTED_RAW = '1704700800';

/** 两条格式：第一条是默认的 ISO，第二条是用户选的「美式」。 */
const FORMATS = [
  { id: 'fmt-iso', name: 'ISO 8601', pattern: 'YYYY-MM-DD HH:mm:ss', order: 0 },
  { id: 'fmt-us', name: 'US date', pattern: 'MM/DD/YYYY hh:mm A', order: 1 },
];

beforeEach(() => {
  setupContentScriptEnvironment({ formats: FORMATS, selectedFormatId: 'fmt-us' });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('内容脚本 —— 用**全局选中的那个**格式', () => {
  it('浮层 MUST 用 `settings.selectedFormatId` 指向的格式，MUST NOT 用列表首项', async () => {
    vi.resetModules();
    await import('../../src/contents/timelens');

    // 等配置读取完成
    await new Promise((resolve) => setTimeout(resolve, 30));

    selectAndDetect(SELECTED_RAW);
    await new Promise((resolve) => setTimeout(resolve, 50));

    const host = getPopupHost();
    expect(host).not.toBeNull();

    const timeText = host?.shadowRoot?.querySelector('[data-slot="overlay-time"]')?.textContent ?? '';

    // 1704700800 → Asia/Shanghai = 2024-01-08 16:00:00 → 美式格式 = 01/08/2024 04:00 PM
    expect(timeText).toContain('01/08/2024 04:00 PM');
    // MUST NOT 用列表首项（ISO）
    expect(timeText).not.toContain('2024-01-08 16:00:00');
  });
});
