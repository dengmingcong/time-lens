import { act, cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import FormatEditor from '../../src/components/FormatEditor';
import { TooltipProvider } from '../../src/components/ui/tooltip';
import {
  formatByPattern,
  isValidPattern,
  SUPPORTED_FORMAT_TOKENS,
} from '../../src/lib/format-parser';
import {
  FORMAT_QUICK_TOKEN_IDS,
  FORMAT_TOKEN_DOCS,
  FORMAT_TOKEN_FOOTNOTE,
} from '../../src/lib/format-tokens';

/**
 * 「格式串怎么写」帮助浮窗的单测。
 *
 * 覆盖：
 *
 * 1. 入口 = **格式串输入框里面**的问号按钮（同转换输入框的刷新键）；
 * 2. 浮窗里是一张**记号表**（记号 | 作用 | 示例）；
 * 3. 说明书 MUST 与**引擎的记号集同步**（引擎多一个记号，说明书就得跟上）；
 * 4. 常用整串**点一下写进输入框**；
 * 5. 浮层用 portal → MUST 跑出格式列表的卡片（卡片 `overflow-hidden`）；
 * 6. `Esc` 关闭浮窗；
 * 7. 浮窗里 MUST 有一个指向**完整记号页**的链接（用户反馈）。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/**
 * 引擎（`lib/format-parser.ts`）支持的记号集。
 *
 * ⚠️ 直接取**引擎自己导出的**那份（`SUPPORTED_FORMAT_TOKENS`）—— 引擎加了记号，
 * 这里自动跟上；下面的「说明书 = 引擎」断言会抓住**说明书**漏了新记号的情况。
 */
const ENGINE_TOKENS = SUPPORTED_FORMAT_TOKENS;

/** 渲染格式编辑带。 */
function renderEditor(): { container: HTMLElement } {
  const { container } = render(
    createElement(TooltipProvider, {
      delayDuration: 200,
      children: createElement(FormatEditor, {
        initialName: 'ISO 8601',
        initialPattern: 'YYYY-MM-DD HH:mm:ss',
        onSave: async () => undefined,
        onCancel: () => undefined,
      }),
    }),
  );
  return { container };
}

/** 格式串输入框。 */
function patternInput(container: HTMLElement): HTMLInputElement | null {
  return container.querySelector<HTMLInputElement>('input[aria-label="Format string"]');
}

/** 名称输入框。 */
function nameInput(container: HTMLElement): HTMLInputElement | null {
  return container.querySelector<HTMLInputElement>('input[aria-label="Format name"]');
}

/** 帮助按钮。 */
function helpButton(container: HTMLElement): HTMLButtonElement | null {
  return container.querySelector<HTMLButtonElement>(
    'button[aria-label="Show format tokens and examples"]',
  );
}

/** 浮窗（portal 到 `document.body`）。 */
function panel(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-radix-popper-content-wrapper]');
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('帮助入口', () => {
  it('MUST 是**格式串输入框里面**的按钮（同转换输入框的刷新键）', () => {
    const { container } = renderEditor();

    const input = patternInput(container);
    const button = helpButton(container);
    expect(input).not.toBeNull();
    expect(button).not.toBeNull();

    // 两者同在一个 `relative` 包装里 → 按钮**压在输入框右端**
    expect(input?.parentElement).toBe(button?.parentElement);
    // 输入框给按钮留出位置：文字 MUST NOT 跑到按钮底下
    expect(input?.getAttribute('class')).toContain('pr-8');
  });
});

describe('脚注 MUST 简化（用户反馈轮）', () => {
  it('MUST NOT 再写那两句长说明（12 小时制 / 星期与季度是推出来的）', () => {
    // 用户反馈：「点击问号弹出的下拉框中的说明要简化，『Use h or hh with A or a
    // for a 12-hour clock. The weekday tokens (d, ddd, dddd) and the quarter (Q)
    // are derived from the date — they show it, they never define it.』这些都要去掉」
    expect(FORMAT_TOKEN_FOOTNOTE).not.toContain('12-hour clock');
    expect(FORMAT_TOKEN_FOOTNOTE).not.toContain('derived from the date');
    // 只剩「记号之外的一切原样照抄」这一句
    expect(FORMAT_TOKEN_FOOTNOTE).toBe(
      'Everything else is copied as-is, so "-" and "/" stay "-" and "/".',
    );
  });

  it('浮窗里 MUST NOT 出现那两句', () => {
    const { container } = renderEditor();

    act(() => {
      helpButton(container)?.click();
    });

    // ⚠️ 「12-hour clock」在**记号表**里仍然出现（`hh` / `h` 的说明）—— 那是
    // 记号本身的意思，MUST NOT 删；删掉的只是**脚注**里那两句。
    expect(panel()?.textContent).not.toContain('Use h or hh with A or a');
    expect(panel()?.textContent).not.toContain('derived from the date');
    expect(panel()?.textContent).not.toContain('never define it');
  });
});

describe('记号表', () => {
  it('点开后是一张表：记号 | 作用 | 示例', () => {
    const { container } = renderEditor();

    act(() => {
      helpButton(container)?.click();
    });

    const table = panel()?.querySelector('table');
    expect(table).not.toBeNull();

    const headers = Array.from(table?.querySelectorAll('th') ?? []).map((th) =>
      th.textContent?.trim(),
    );
    expect(headers).toEqual(['Token', 'What it does', 'Example']);
  });

  it('表里 MUST 列出**速查子集**里的那些记号', () => {
    const { container } = renderEditor();

    act(() => {
      helpButton(container)?.click();
    });

    const codes = Array.from(panel()?.querySelectorAll('code') ?? [])
      .map((code) => code.textContent?.trim())
      .filter((text): text is string => Boolean(text));

    for (const token of FORMAT_QUICK_TOKEN_IDS) {
      expect(codes).toContain(token);
    }
  });

  it('说明书 MUST 与**引擎的记号集同步**（引擎多一个记号，说明书就得跟上）', () => {
    expect([...FORMAT_TOKEN_DOCS.map((doc) => doc.token)].sort()).toEqual(
      [...ENGINE_TOKENS].sort(),
    );
  });

  it('浮窗里 MUST 只列**速查**子集（完整清单在「View all tokens」页）', () => {
    // 用户反馈：「view all tokens 页展示的内容和下拉框的内容一致」→ 两处分工
    expect(FORMAT_QUICK_TOKEN_IDS.length).toBeLessThan(FORMAT_TOKEN_DOCS.length);
    for (const token of FORMAT_QUICK_TOKEN_IDS) {
      expect(FORMAT_TOKEN_DOCS.some((doc) => doc.token === token)).toBe(true);
    }
  });

  it('每个记号 MUST **引擎认得**，且渲染得出东西', () => {
    for (const doc of FORMAT_TOKEN_DOCS) {
      expect(isValidPattern(doc.token)).toBe(true);
      expect(formatByPattern(Date.now(), 'UTC', doc.token).length).toBeGreaterThan(0);
    }
  });

  it('浮层 MUST 跑出格式列表的卡片（卡片 `overflow-hidden`，否则会被裁掉）', () => {
    const { container } = renderEditor();

    act(() => {
      helpButton(container)?.click();
    });

    const content = panel();
    expect(content).not.toBeNull();
    // portal → 浮层**不在**编辑带的 DOM 子树里
    expect(container.contains(content as Node)).toBe(false);
  });
});

describe('常用整串', () => {
  it('点一下 MUST **同时写进名称与格式串输入框**', () => {
    const { container } = renderEditor();

    act(() => {
      helpButton(container)?.click();
    });

    const example = Array.from(panel()?.querySelectorAll('button') ?? []).find((button) =>
      button.textContent?.includes('US date'),
    );
    expect(example).toBeDefined();

    act(() => {
      (example as HTMLElement).click();
    });

    expect(patternInput(container)?.value).toBe('MM/DD/YYYY hh:mm A');
    // ⚠️ 名字**一起换**（用户反馈：「同时替换名字和格式字符串」）
    expect(nameInput(container)?.value).toBe('US date');
  });

  it('挑完 MUST 收起浮窗', () => {
    const { container } = renderEditor();

    act(() => {
      helpButton(container)?.click();
    });
    expect(panel()).not.toBeNull();

    const example = Array.from(panel()?.querySelectorAll('button') ?? []).find((button) =>
      button.textContent?.includes('ISO 8601'),
    );
    act(() => {
      (example as HTMLElement).click();
    });

    expect(panel()).toBeNull();
  });

  it('每条示例 MUST 带**实时预览**（用户看得到它长什么样）', () => {
    const { container } = renderEditor();

    act(() => {
      helpButton(container)?.click();
    });

    const example = Array.from(panel()?.querySelectorAll('button') ?? []).find((button) =>
      button.textContent?.includes('ISO 8601'),
    );
    // 预览形如 `2026-12-21 22:28:04`
    expect(example?.textContent).toMatch(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);
  });
});

describe('关闭', () => {
  it('Esc 关闭浮窗（弹窗本身不受影响）', () => {
    const { container } = renderEditor();

    act(() => {
      helpButton(container)?.click();
    });
    expect(panel()).not.toBeNull();

    act(() => {
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });

    expect(panel()).toBeNull();
  });

  it('再点一次按钮 MUST 收起浮窗（切换）', () => {
    const { container } = renderEditor();

    act(() => {
      helpButton(container)?.click();
    });
    expect(panel()).not.toBeNull();

    act(() => {
      helpButton(container)?.click();
    });

    expect(panel()).toBeNull();
  });

  it('浮窗里 MUST 有一个指向**完整记号页**的链接（新标签页打开）', () => {
    const { container } = renderEditor();

    act(() => {
      helpButton(container)?.click();
    });
    expect(panel()).not.toBeNull();

    const link = document.querySelector<HTMLAnchorElement>('a[href="tabs/tokens.html"]');
    expect(link).not.toBeNull();
    // MUST 在**新标签页**打开（弹窗是临时的 → 原标签页会跟着关掉）
    expect(link?.getAttribute('target')).toBe('_blank');
  });

  it('「View all tokens」MUST **一眼看得见**（用户反馈：要更明显一点）', () => {
    const { container } = renderEditor();

    act(() => {
      helpButton(container)?.click();
    });

    const link = document.querySelector<HTMLAnchorElement>('a[href="tabs/tokens.html"]');
    expect(link).not.toBeNull();

    const className = link?.getAttribute('class') ?? '';
    // MUST NOT 是「夹在标题旁边的一行小灰字」→ 要有边框、粗体、前景色
    expect(className).toContain('border');
    expect(className).toContain('font-medium');
    expect(className).not.toContain('text-muted-foreground');
    // MUST 带一个外链图标 → 一眼看出「会开新标签页」
    expect(link?.querySelector('svg')).not.toBeNull();
  });
});
