import { act, cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FormatList from '../../src/components/FormatList';
import type { DateTimeFormatItem } from '../../src/shared/types';

/**
 * 格式列表的结构单测（契约约束 45 / 45-a）。
 *
 * 覆盖：格式串与示例 MUST 排在**两行**，两行左侧 MUST 有**跨两行**的转弯箭头
 * （`↳`），MUST NOT 再用并排的 `→` 右箭头。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const FORMATS: DateTimeFormatItem[] = [
  { id: 'f1', name: 'ISO 8601', pattern: 'YYYY-MM-DD HH:mm:ss', order: 0 },
  // 第 2 项才会渲染删除按钮（第 1 项 MUST NOT 有删除按钮）
  { id: 'f2', name: 'US Date', pattern: 'MM/DD/YYYY hh:mm a', order: 1 },
];

/** 渲染格式列表。 */
function renderList(): { container: HTMLElement } {
  const { container } = render(
    createElement(FormatList, {
      formats: FORMATS,
      onSave: async () => undefined,
      onDelete: async () => undefined,
      onReorder: () => undefined,
    }),
  );
  return { container };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('格式列表项：格式串与示例', () => {
  it('格式串与示例 MUST 是**两个独立元素**，示例排在格式串之后', () => {
    const { container } = renderList();

    const code = container.querySelector('code');
    expect(code).not.toBeNull();
    expect(code?.textContent).toContain('YYYY-MM-DD HH:mm:ss');

    // 示例（预览）是**另一个元素**
    const preview = Array.from(container.querySelectorAll('span')).find((span) =>
      /\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(span.textContent ?? ''),
    );
    expect(preview).toBeDefined();

    // 示例 MUST NOT 塞在格式串里（那就是并排一行）
    expect(code?.contains(preview as Node)).toBe(false);

    // 两者 MUST 同属一个网格容器 —— 各占一格
    const grid = code?.parentElement;
    expect(grid).toBe(preview?.parentElement);

    // 示例 MUST 排在格式串**之后**（网格的第 2 行）
    const cells = Array.from(grid?.children ?? []);
    expect(cells.indexOf(preview as Element)).toBeGreaterThan(cells.indexOf(code as Element));
  });

  it('两行左侧 MUST 有**跨两行**的转弯箭头（`↳`）', () => {
    const { container } = renderList();

    const arrow = container.querySelector('.lucide-corner-down-right');
    expect(arrow).not.toBeNull();

    // MUST 跨两行 → 在网格里 `row-span-2`
    expect(arrow?.getAttribute('class')).toContain('row-span-2');

    // 箭头 MUST 与格式串、示例同属一个网格容器
    const grid = arrow?.parentElement;
    expect(grid).not.toBeNull();
    expect(grid?.querySelector('code')).not.toBeNull();
  });

  it('MUST NOT 再用并排的 `→` 右箭头', () => {
    const { container } = renderList();

    expect(container.querySelector('.lucide-arrow-right')).toBeNull();
  });

  it('格式项之间 MUST 有**分隔线**', () => {
    const { container } = renderList();

    // 所有格式项 MUST 共用一个带 `divide-y` 的容器（与时区清单一致）
    const items = container.querySelectorAll('[data-reorder-id]');
    expect(items.length).toBeGreaterThan(0);

    const list = items[0]?.parentElement;
    expect(list?.className).toContain('divide-y');
    expect(list?.className).toContain('divide-border');
  });

  it('格式项的**行样式 MUST 与时区行一致**（悬浮底色 / 手柄 / 删除按钮）', () => {
    const { container } = renderList();

    const row = container.querySelector('[data-reorder-id]');
    expect(row).not.toBeNull();

    // 行容器：与 `TimezoneRow` 同款 —— 悬浮时一层淡底色
    const className = row?.getAttribute('class') ?? '';
    expect(className).toContain('flex items-start gap-1');
    expect(className).toContain('px-2 py-2');
    expect(className).toContain('hover:bg-accent/40');

    // 拖拽手柄：行首独立的一个手柄（不是塞在名称行里）
    const handle = row?.querySelector('[aria-label="Reorder format"]');
    expect(handle).not.toBeNull();
    expect(handle?.parentElement).toBe(row);

    // 删除按钮：中性色 + 悬浮转红（与时区行一致）
    const remove = container.querySelector('[aria-label^="Delete "]');
    expect(remove?.className).toContain('text-muted-foreground/70');
    expect(remove?.className).toContain('hover:text-destructive');
  });

  it('「添加格式」按钮 MUST **横跨整行**，且与时区清单的入口同款', () => {
    const { container } = renderList();

    const add = container.querySelector('[aria-label="Add a date & time format"]');
    expect(add).not.toBeNull();

    const className = add?.getAttribute('class') ?? '';
    // 横跨整行
    expect(className).toContain('w-full');
    // 与「添加时区」入口同款：虚线 ghost 按钮
    expect(className).toContain('border-dashed');
    expect(className).toContain('justify-start');
  });

  it('跨两行的 `↳` 箭头 MUST 在**右侧**，与最右侧的图标对齐', () => {
    const { container } = renderList();

    const row = container.querySelector('[data-reorder-id]');
    const arrow = row?.querySelector('.lucide-corner-down-right');
    expect(arrow).not.toBeNull();

    const className = arrow?.getAttribute('class') ?? '';
    // 在**第二列**（最右侧），且**跨两行**
    expect(className).toContain('col-start-2');
    expect(className).toContain('row-span-2');
    // MUST NOT 再在左侧
    expect(className).not.toContain('col-start-1');

    // 网格的列定义：左边是可伸缩的内容列，右边是箭头列
    const grid = arrow?.parentElement;
    expect(grid?.getAttribute('class')).toContain('grid-cols-[minmax(0,1fr)_auto]');

    // 箭头 MUST 与**最右侧的图标**（删除 / 编辑）在同一条竖线上
    // —— 两者都是各自那一行的**最后一个元素**（右对齐）
    const icons = Array.from(row?.querySelectorAll('button') ?? []).filter((button) =>
      (button.getAttribute('aria-label') ?? '').match(/^(Edit|Delete) /),
    );
    expect(icons.length).toBeGreaterThan(0);
    const iconRow = icons[icons.length - 1]?.parentElement;
    expect(iconRow?.lastElementChild?.contains(icons[icons.length - 1] as HTMLElement)).toBe(true);
    // 名称行是 `justify-between` —— 图标靠右（与箭头同一列）
    const nameRow = iconRow?.parentElement;
    expect(nameRow?.getAttribute('class')).toContain('justify-between');
  });

  it('编辑态 MUST 是**贴边的一条带**，输入框与格式名左对齐', () => {
    const { container } = renderList();

    // 点第 2 项的编辑按钮（第 1 项没有删除按钮，但有编辑按钮）
    const rows = container.querySelectorAll('[data-reorder-id]');
    const edit = rows[1]?.querySelector('[aria-label^="Edit "]');
    act(() => {
      (edit as HTMLElement | undefined)?.click();
    });

    const nameInput = container.querySelector('input[aria-label="Format name"]');
    expect(nameInput).not.toBeNull();

    const band = nameInput?.closest('div');
    const bandClass = band?.getAttribute('class') ?? '';

    // 编辑态**不是**「卡片里再浮一个盒子」
    expect(bandClass).not.toContain('rounded');
    expect(bandClass).not.toContain('border');

    // 输入框与**格式名**左对齐：
    // 行首手柄 16px + 间距 4px + 行内边距 8px = 28px = `px-7`
    expect(bandClass).toContain('px-7');

    // 被编辑的行 MUST NOT 再带 `px-2` —— 否则整条编辑带会被缩进 8px、铺不满整行
    const editingRow = nameInput?.closest('[data-reorder-id]');
    expect(editingRow?.getAttribute('class')).not.toContain('px-2');
  });
});
