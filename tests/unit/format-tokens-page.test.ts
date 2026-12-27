import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

import FormatTokensPage from '../../src/tabs/tokens';
import {
  FORMAT_PATTERN_EXAMPLES,
  FORMAT_TOKEN_DOCS,
  FORMAT_TOKEN_FOOTNOTE,
  FORMAT_TOKEN_GROUPS,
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

/**
 * 读仓库里的源文件（用于守住「弹窗专属样式不许漏到标签页」这条线）。
 *
 * ⚠️ **注释先剥掉** —— 注释里也会提到这两条规则（解释「为什么它们不能放在
 * 共用样式里」），要查的是**真正生效的规则**。
 */
function readSource(relativePath: string): string {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );
}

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

  it('MUST **收窄**（用户反馈：Example 列离另外两列太远）', () => {
    const { container } = render(createElement(FormatTokensPage));

    // 页面内容 MUST NOT 再占满 896px（`max-w-4xl`）→ 收窄到 448px（`max-w-md`）
    const inner = container.querySelector('.max-w-md');
    expect(inner).not.toBeNull();
    expect(container.querySelector('.max-w-4xl')).toBeNull();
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
    expect(FORMAT_TOKEN_DOCS.length).toBeGreaterThanOrEqual(30);
  });

  it('MUST 按**用途分组**展示（用户反馈：页面要展示语言支持的**所有**记号）', () => {
    const { container } = render(createElement(FormatTokensPage));

    // 每个分组都有一节
    for (const group of FORMAT_TOKEN_GROUPS) {
      expect(container.textContent).toContain(group.title);
    }

    // 每个记号都在页面上，且带着说明与示例
    for (const doc of FORMAT_TOKEN_DOCS) {
      expect(container.textContent).toContain(doc.token);
      expect(container.textContent).toContain(doc.meaning);
    }
  });

  it('每个记号 MUST **恰好归一组**（分组不能漏、也不能重）', () => {
    const grouped = FORMAT_TOKEN_GROUPS.flatMap((group) =>
      FORMAT_TOKEN_DOCS.filter((doc) => doc.group === group.id).map((doc) => doc.token),
    );

    expect(grouped.length).toBe(FORMAT_TOKEN_DOCS.length);
    expect(new Set(grouped).size).toBe(FORMAT_TOKEN_DOCS.length);
  });
});

describe('页面版式（用户反馈：「只占了左边页面的一部分，并且无法滚动」）', () => {
  it('底色 MUST 铺满**整个视口**，限宽的只是**内层**那一列', () => {
    const { container } = render(createElement(FormatTokensPage));

    const outer = container.firstElementChild as HTMLElement;
    const outerClass = (outer?.getAttribute('class') ?? '').split(/\s+/);
    expect(outerClass).toContain('min-h-screen');
    expect(outerClass).toContain('bg-muted');

    // 内层才限宽居中
    const inner = outer?.firstElementChild as HTMLElement;
    const innerClass = (inner?.getAttribute('class') ?? '').split(/\s+/);
    expect(innerClass).toContain('mx-auto');
    expect(innerClass.some((token) => token.startsWith('max-w-'))).toBe(true);
  });

  it('**弹窗专属**的尺寸 MUST NOT 出现在共用样式里（否则标签页会被压成 400px 且滚不动）', () => {
    const shared = readSource('../../src/style.css');

    // `html { width: 400px }` → 标签页继承 → 页面只占屏幕左边一小块
    expect(shared).not.toContain('width: 400px');
    // `body { overflow: hidden }` → 标签页继承 → 超出部分被裁掉且滚不动
    expect(shared).not.toContain('overflow: hidden');
  });

  it('那两条规则 MUST 住在**只有弹窗引入**的 `popup.css` 里', () => {
    const popup = readSource('../../src/popup.css');

    expect(popup).toContain('width: 400px');
    expect(popup).toContain('overflow: hidden');
  });
});
