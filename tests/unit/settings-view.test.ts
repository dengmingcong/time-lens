import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SettingsView from '../../src/components/SettingsView';
import type { DateTimeFormatItem } from '../../src/shared/types';

/**
 * 设置视图的结构单测（契约约束 43 / 43-a）。
 *
 * 覆盖：两个分组都有标题、标题 MUST 在**圆角卡片外面**（iPhone「设置」写法）、
 * 标题 MUST 是小号灰色大写的**分组标签**。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const FORMATS: DateTimeFormatItem[] = [
  { id: 'f1', name: 'ISO 8601', pattern: 'YYYY-MM-DD HH:mm:ss', order: 0 },
];

/** 渲染设置视图。 */
function renderSettings(): { container: HTMLElement } {
  const { container } = render(
    createElement(SettingsView, {
      formats: FORMATS,
      onSaveFormat: async () => undefined,
      onDeleteFormat: async () => undefined,
      onReorderFormats: () => undefined,
      autoDismissMs: 5000,
      onAutoDismissChange: () => undefined,
      onBack: () => undefined,
    }),
  );
  return { container };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('设置视图：分组标题', () => {
  it('两个分组 MUST 各有一个标题', () => {
    const { container } = renderSettings();

    const headings = [...container.querySelectorAll('h3')];
    expect(headings.map((h) => h.textContent?.trim())).toEqual([
      'Date & time format',
      'Auto-dismiss duration',
    ]);
  });

  it('标题 MUST 在**圆角卡片外面**（iPhone「设置」的分组标签）', () => {
    const { container } = renderSettings();

    const headings = [...container.querySelectorAll('h3')];
    expect(headings.length).toBe(2);

    for (const heading of headings) {
      // 标题 MUST NOT 是圆角卡片的**后代**
      const card = heading.parentElement?.querySelector('section');
      expect(card).not.toBeNull();
      expect(heading.closest('section')).toBeNull();

      // 卡片与标题是**兄弟**（标题在上、卡片在下）
      expect(card?.parentElement).toBe(heading.parentElement);
      const children = Array.from(heading.parentElement?.children ?? []);
      expect(children.indexOf(heading)).toBeLessThan(children.indexOf(card as Element));
    }
  });

  it('标题 MUST 是小号灰色大写的分组标签', () => {
    const { container } = renderSettings();

    for (const heading of container.querySelectorAll('h3')) {
      const className = heading.getAttribute('class') ?? '';
      expect(className).toContain('uppercase');
      expect(className).toContain('text-xs');
      expect(className).toContain('text-muted-foreground');
    }
  });
});
