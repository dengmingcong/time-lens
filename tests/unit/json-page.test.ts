import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JSON_PAGE_PATH, openJsonPage } from '../../src/shared/json-page';

/**
 * JSON 提取页入口的单测。
 *
 * 覆盖 US6 场景 1 与 FR-051 / FR-052：弹窗内的「JSON」入口 MUST 在新标签页
 * 打开提取页，且**不激活**新标签页。
 *
 * 契约依据：specs/005-brand-refresh/contracts/json-page.md §1（J1 / J2）。
 */

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('JSON 提取页入口', () => {
  it('JSON_PAGE_PATH 常量值为 tabs/json.html', () => {
    expect(JSON_PAGE_PATH).toBe('tabs/json.html');
  });

  it('openJsonPage() 调用 chrome.tabs.create 且 URL 为扩展内的提取页', () => {
    const create = vi.fn(async () => ({ id: 1 }));
    vi.stubGlobal('chrome', {
      tabs: { create },
      runtime: { getURL: (path: string) => `chrome-extension://timelens-test/${path}` },
    });

    openJsonPage();

    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({
      url: 'chrome-extension://timelens-test/tabs/json.html',
      active: false,
    });
  });

  it('MUST 用 chrome.tabs.create —— MUST NOT 用 window.open', () => {
    const create = vi.fn(async () => ({ id: 1 }));
    const open = vi.fn();
    vi.stubGlobal('chrome', {
      tabs: { create },
      runtime: { getURL: (path: string) => `chrome-extension://timelens-test/${path}` },
    });
    vi.stubGlobal('window', { open });

    openJsonPage();

    expect(open).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('MUST NOT 激活新标签页（active: false）—— 激活会把弹窗销毁掉', () => {
    const create = vi.fn(async () => ({ id: 1 }));
    vi.stubGlobal('chrome', {
      tabs: { create },
      runtime: { getURL: (path: string) => `chrome-extension://timelens-test/${path}` },
    });

    openJsonPage();

    expect(create).toHaveBeenCalledWith(expect.objectContaining({ active: false }));
  });

  it('MUST NOT 触碰 chrome.sidePanel（权限画像与 v0.2.0 完全一致）', () => {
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
      tabs: { create },
      sidePanel,
      runtime: { getURL: (path: string) => `chrome-extension://timelens-test/${path}` },
    });

    expect(() => openJsonPage()).not.toThrow();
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

  it('MUST 使用 shadcn 组件：Textarea / Table / InputGroup / Badge / Separator', () => {
    expect(source).toContain("from '../components/ui/textarea'");
    expect(source).toContain("from '../components/ui/table'");
    expect(source).toContain("from '../components/ui/input-group'");
    expect(source).toContain("from '../components/ui/badge'");
    expect(source).toContain("from '../components/ui/separator'");
  });

  it('MUST NOT 用 `alert()` / `confirm()`（错误 MUST 内联呈现，J18）', () => {
    expect(code).not.toMatch(/\balert\(/);
    expect(code).not.toMatch(/\bconfirm\(/);
  });

  it('页面标题 MUST 是 `Time Lens — JSON`', () => {
    expect(source).toContain('Time Lens — JSON');
  });
});
