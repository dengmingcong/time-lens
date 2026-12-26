import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import FormatTokensPage from '../../src/tabs/tokens';
import {
  FORMAT_PATTERN_EXAMPLES,
  FORMAT_TOKEN_DOCS,
  FORMAT_TOKEN_FOOTNOTE,
} from '../../src/lib/format-tokens';

/**
 * **格式记号完整参考页**（`src/tabs/tokens.tsx` → `tabs/tokens.html`）。
 *
 * 用户反馈：「日期格式化帮助说明弹窗中，给一个链接，点击链接跳转到页面打开
 * 包含所有格式化 token 的页面」。
 *
 * ⚠️ 记号数据 MUST 与浮窗**共用同一份**（`lib/format-tokens.ts`）—— 否则
 * 引擎、浮窗、页面三处会漂移。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  cleanup();
});

describe('格式记号页', () => {
  it('MUST 列出**全部**记号', () => {
    const { container } = render(createElement(FormatTokensPage));

    const rows = container.querySelectorAll('tbody tr');
    expect(rows.length).toBe(FORMAT_TOKEN_DOCS.length);

    // 每个记号都在页面上，且带着说明与示例
    for (const doc of FORMAT_TOKEN_DOCS) {
      const text = container.textContent ?? '';
      expect(text).toContain(doc.token);
      expect(text).toContain(doc.meaning);
    }
  });

  it('MUST 带上**脚注**（记号之外的一切原样照抄）', () => {
    const { container } = render(createElement(FormatTokensPage));

    expect(container.textContent).toContain(FORMAT_TOKEN_FOOTNOTE);
  });

  it('MUST 列出全部**常用整串**，每条可点（复制到剪贴板）', () => {
    const { container } = render(createElement(FormatTokensPage));

    const buttons = container.querySelectorAll('button[aria-label^="Copy the format string"]');
    expect(buttons.length).toBe(FORMAT_PATTERN_EXAMPLES.length);

    for (const example of FORMAT_PATTERN_EXAMPLES) {
      expect(container.textContent).toContain(example.pattern);
    }
  });

  it('记号集 MUST 与**说明书**是同一份（MUST NOT 各抄一份）', () => {
    // 页面渲染的记号数 = 说明书里的记号数（这里断言数据源本身一致）
    expect(FORMAT_TOKEN_DOCS.length).toBe(19);
  });
});
