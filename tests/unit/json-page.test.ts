import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JSON_PAGE_PATH, openJsonPage } from '../../src/shared/json-page';

/**
 * JSON 提取页入口的单测。
 *
 * 覆盖 US6 场景 1 与 FR-051 / FR-052：弹窗内的入口 MUST 在新标签页
 * 打开提取页，且**不激活**新标签页、且开在**当前标签页的右边**。
 *
 * 契约依据：specs/005-brand-refresh/contracts/json-page.md §1（J1 / J2 / J4）。
 */

afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * 装一个 `chrome` 替身。
 *
 * @param currentIndex 当前活动标签页在窗口里的下标；`null` = 查不到
 *   （模拟「查询失败」→ MUST 回退到「窗口末尾打开」）。
 */
function stubChrome(currentIndex: number | null): {
  create: ReturnType<typeof vi.fn>;
  query: ReturnType<typeof vi.fn>;
} {
  const create = vi.fn(async () => ({ id: 1 }));
  const query = vi.fn(async () =>
    currentIndex === null ? [] : [{ id: 1, index: currentIndex, url: 'https://example.com/' }],
  );
  vi.stubGlobal('chrome', {
    tabs: { create, query },
    runtime: { getURL: (path: string) => `chrome-extension://timelens-test/${path}` },
  });
  return { create, query };
}

describe('JSON 提取页入口', () => {
  it('JSON_PAGE_PATH 常量值为 tabs/json.html', () => {
    expect(JSON_PAGE_PATH).toBe('tabs/json.html');
  });

  it('openJsonPage() 调用 chrome.tabs.create 且 URL 为扩展内的提取页', async () => {
    const { create } = stubChrome(4);

    await openJsonPage();

    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'chrome-extension://timelens-test/tabs/json.html',
      }),
    );
  });

  it('MUST 用 chrome.tabs.create —— MUST NOT 用 window.open', async () => {
    const { create } = stubChrome(4);
    const open = vi.fn();
    vi.stubGlobal('window', { open });

    await openJsonPage();

    expect(open).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('MUST NOT 激活新标签页（active: false）—— 激活会把弹窗销毁掉', async () => {
    const { create } = stubChrome(4);

    await openJsonPage();

    expect(create).toHaveBeenCalledWith(expect.objectContaining({ active: false }));
  });

  it('MUST 开在**当前标签页的右边**（index = 当前下标 + 1）', async () => {
    const { create, query } = stubChrome(4);

    await openJsonPage();

    expect(query).toHaveBeenCalledWith({ active: true, currentWindow: true });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ index: 5 }));
  });

  it('查不到当前标签页时 MUST 回退到「窗口末尾打开」（MUST NOT 因此打不开）', async () => {
    const { create } = stubChrome(null);

    await openJsonPage();

    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(expect.not.objectContaining({ index: expect.anything() }));
  });

  it('查询失败时 MUST 回退到「窗口末尾打开」（MUST NOT 抛错）', async () => {
    const create = vi.fn(async () => ({ id: 1 }));
    vi.stubGlobal('chrome', {
      tabs: {
        create,
        query: vi.fn(async () => {
          throw new Error('query failed');
        }),
      },
      runtime: { getURL: (path: string) => `chrome-extension://timelens-test/${path}` },
    });

    await expect(openJsonPage()).resolves.toBeUndefined();
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(expect.not.objectContaining({ index: expect.anything() }));
  });

  it('MUST NOT 触碰 chrome.sidePanel（权限画像与 v0.2.0 完全一致）', async () => {
    const create = vi.fn(async () => ({ id: 1 }));
    const sidePanel = new Proxy(
      {},
      {
        get(_target, prop) {
          throw new Error(`MUST NOT 访问 chrome.sidePanel.${String(prop)}`);
        },
      },
    );
    vi.stubGlobal('chrome', {
      tabs: { create, query: vi.fn(async () => [{ id: 1, index: 0 }]) },
      sidePanel,
      runtime: { getURL: (path: string) => `chrome-extension://timelens-test/${path}` },
    });

    await expect(openJsonPage()).resolves.toBeUndefined();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('MUST NOT 再导出旧的 `BATCH_PAGE_PATH` / `openBatchPage`（措辞与文件名已统一）', async () => {
    const module = await import('../../src/shared/json-page');

    expect('BATCH_PAGE_PATH' in module).toBe(false);
    expect('openBatchPage' in module).toBe(false);
  });
});

/**
 * 提取页的**组件构成**（FR-055 / SC-028 / J4）。
 *
 * 源码级核对 —— 与 quickstart §4.2 第 7 步同一条判据：
 * MUST NOT 残留裸 `<textarea>` / 裸 `<table>`。
 *
 * ⚠️ **2026-12-30 改版后**：结果区不再是 `<Table>`，而是**卡片列表**
 * （契约 §2.3）→ 「MUST 使用哪些 shadcn 组件」这条断言随之改写。
 */
describe('提取页的组件构成', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/tabs/json.tsx'), 'utf8');

  /**
   * 去掉注释再核对 —— 注释里**提到** `<textarea>` / `alert()` 是正常的
   * （那正是约束本身的写法），只有**代码里真的用了**才算违规。
   */
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('MUST NOT 残留裸 `<textarea>` / 裸 `<table>`（SC-028 / J4）', () => {
    // JSX 里的裸标签：`<textarea` / `<table`（排除 `</…>` 与组件名）
    expect(code).not.toMatch(/<textarea[\s/>]/);
    expect(code).not.toMatch(/<table[\s/>]/);
  });

  it('MUST 使用 shadcn 组件：Textarea / Button / ToggleGroup（页面）+ Badge / Popover（子组件）', () => {
    expect(source).toContain("from '../components/ui/textarea'");
    expect(source).toContain("from '../components/ui/button'");
    expect(source).toContain("from '../components/ui/toggle-group'");

    const cardList = readFileSync(
      resolve(process.cwd(), 'src/components/json/JsonCardList.tsx'),
      'utf8',
    );
    expect(cardList).toContain("from '@/components/ui/badge'");
    expect(cardList).toContain("from '@/components/ui/button'");

    const timezoneMenu = readFileSync(
      resolve(process.cwd(), 'src/components/json/JsonTimezoneMenu.tsx'),
      'utf8',
    );
    expect(timezoneMenu).toContain("from '@/components/ui/popover'");
  });

  it('MUST NOT 用 `alert()` / `confirm()`（错误 MUST 内联呈现，J18）', () => {
    expect(code).not.toMatch(/\balert\(/);
    expect(code).not.toMatch(/\bconfirm\(/);
  });

  it('MUST NOT 出现改版稿里的「Popup entry」入口说明（用户 2026-12-30 拍板去掉）', () => {
    expect(source).not.toContain('Popup entry');
    expect(source).not.toContain('entryBanner');
    expect(source).not.toContain('entryToggleBtn');
  });

  it('页面标题 MUST 是 `JSON Timestamp Converter`（与主界面菜单一致）', () => {
    expect(source).toContain('JSON Timestamp Converter');
  });

  it('MUST NOT 把会话状态写进存储（分栏比例 / 输入内容只在内存里）', () => {
    expect(code).not.toMatch(/localStorage/);
    expect(code).not.toMatch(/sessionStorage/);
    expect(code).not.toMatch(/chrome\.storage/);
  });
});
