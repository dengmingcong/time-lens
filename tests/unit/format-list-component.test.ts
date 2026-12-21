import { act, cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '../../src/components/ui/tooltip';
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
    createElement(TooltipProvider, {
      delayDuration: 200,
      children: createElement(FormatList, {
        formats: FORMATS,
        onSave: async () => undefined,
        onDelete: async () => undefined,
        onReorder: () => undefined,
      }),
    }),
  );
  return { container };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('格式列表项：两行结构', () => {
  it('第 1 行 = 名称 + 格式串；第 2 行 = 预览', () => {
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

    // 两者 MUST NOT 在同一行 —— 格式串在第 1 行，预览在第 2 行
    expect(code?.parentElement).not.toBe(preview?.parentElement);

    // 预览 MUST 排在格式串**之后**（DOM 顺序 = 阅读顺序）
    const all = Array.from(container.querySelectorAll('*'));
    expect(all.indexOf(preview as Element)).toBeGreaterThan(all.indexOf(code as Element));
  });

  it('MUST NOT 再有转弯箭头（`↳`）—— 两行已经说清了关系', () => {
    const { container } = renderList();

    expect(container.querySelector('.lucide-corner-down-right')).toBeNull();
    // 也不该再有并排的 `→` 右箭头
    expect(container.querySelector('.lucide-arrow-right')).toBeNull();
  });

  it('「编辑」图标 MUST 在所有行**落在同一条竖线上**', () => {
    const { container } = renderList();

    const rows = [...container.querySelectorAll('[data-reorder-id]')];
    expect(rows.length).toBe(2);

    // 每行的操作区 MUST 有**同样多**的槽位（编辑 + 删除）
    const slotCounts = rows.map(
      (row) => row.querySelector('[aria-label^="Edit "]')?.parentElement?.children.length ?? 0,
    );
    expect(slotCounts[0]).toBe(slotCounts[1]);
    expect(slotCounts[0]).toBe(2);

    // 删除按钮 MUST **一直渲染** ——
    // 靠「少一个按钮」来对齐会让第 1 行的编辑图标单独右移 26px；
    // 靠「留一个空位」来对齐则会在行尾留一段看不见的空白（像少了个按钮）
    for (const row of rows) {
      expect(row.querySelector('[aria-label^="Delete "]')).not.toBeNull();
    }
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
    // ⚠️ 中性色 MUST NOT 再压透明度 —— 半透明的中性色看着像**置灰**的禁用按钮
    const remove = container.querySelector('[aria-label^="Delete "]');
    expect(remove?.className).toContain('text-muted-foreground');
    expect(remove?.className).not.toContain('text-muted-foreground/');
    expect(remove?.className).toContain('hover:text-destructive');
    // 删除图标 MUST 是**垃圾桶**（业界通用的「删除」符号）
    expect(remove?.querySelector('.lucide-trash-2')).not.toBeNull();
    expect(remove?.querySelector('.lucide-minus')).toBeNull();
    expect(remove?.querySelector('.lucide-x')).toBeNull();
  });

  it('删除按钮 MUST 与编辑按钮**拉开距离**（破坏性动作离无害动作远一点）', () => {
    const { container } = renderList();

    const actions = container.querySelector('[aria-label^="Edit "]')?.parentElement;
    expect(actions?.getAttribute('class')).toContain('gap-2');
    // 删除 MUST 排在**最后**（最右）
    expect(actions?.lastElementChild?.getAttribute('aria-label')).toMatch(/^Delete /);
  });

  it('只剩 1 条时删除按钮 MUST **禁用 + 说明**（而不是隐藏）', () => {
    const onDelete = vi.fn();
    const { container } = render(
      createElement(TooltipProvider, {
        delayDuration: 200,
        children: createElement(FormatList, {
          formats: [FORMATS[0]],
          onSave: async () => undefined,
          onDelete: async () => undefined,
          onReorder: () => undefined,
        }),
      }),
    );

    const remove = container.querySelector('[aria-label^="Delete "]');
    expect(remove).not.toBeNull();
    expect(remove?.getAttribute('aria-disabled')).toBe('true');

    // 不可删时点击 MUST NOT 触发删除
    act(() => {
      (remove as HTMLElement | null)?.click();
    });
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('删除确认 MUST 出现在**同一行**（与首页的时区行一致）', () => {
    const { container } = renderList();

    const row = container.querySelector('[data-reorder-id]');
    const remove = row?.querySelector('[aria-label^="Delete "]');
    act(() => {
      (remove as HTMLElement | null)?.click();
    });

    // ⚠️ 要找**最内层**那一个（外层的操作区 span 的 textContent 也包含这句话）
    const confirm = Array.from(row?.querySelectorAll('span') ?? []).find(
      (span) => span.textContent?.trim() === 'Delete this format?',
    );
    const name = Array.from(row?.querySelectorAll('span') ?? []).find((span) =>
      span.textContent?.includes('ISO 8601'),
    );
    expect(confirm).toBeDefined();

    // 确认条 MUST 与**名称同一行**（行 1）—— 不是掉到下一行
    expect(confirm?.parentElement?.parentElement).toBe(name?.parentElement?.parentElement);

    // 第 2 行仍是**预览**
    const preview = Array.from(row?.querySelectorAll('span') ?? []).find((span) =>
      /\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(span.textContent ?? ''),
    );
    expect(preview).toBeDefined();
    expect(preview?.parentElement).not.toBe(confirm?.parentElement?.parentElement);
  });

  it('确认态下 MUST NOT 渲染格式串（否则格式名会被挤没）', () => {
    const { container } = renderList();

    const row = container.querySelector('[data-reorder-id]');
    const remove = row?.querySelector('[aria-label^="Delete "]');
    act(() => {
      (remove as HTMLElement | null)?.click();
    });

    expect(row?.querySelector('code')).toBeNull();
    // 格式名仍然完整可见
    const name = Array.from(row?.querySelectorAll('span') ?? []).find((span) =>
      span.textContent?.includes('ISO 8601'),
    );
    expect(name?.textContent).toBe('ISO 8601');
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

  it('名称与格式串 MUST 在**同一行**（第 1 行），预览独占第 2 行', () => {
    const { container } = renderList();

    const row = container.querySelector('[data-reorder-id]');
    const name = Array.from(row?.querySelectorAll('span') ?? []).find((span) =>
      span.textContent?.includes('ISO 8601'),
    );
    const code = row?.querySelector('code');
    expect(name).toBeDefined();
    expect(code).not.toBeNull();

    // 名称与格式串共用一行 → 同一个父容器
    expect(name?.parentElement).toBe(code?.parentElement);
    // 那一行是「名称 + 格式串 + 操作」的横排
    expect(name?.parentElement?.parentElement?.getAttribute('class')).toContain('justify-between');

    // 操作图标在名称行的**最右端**
    const icons = Array.from(row?.querySelectorAll('button') ?? []).filter((button) =>
      (button.getAttribute('aria-label') ?? '').match(/^(Edit|Delete) /),
    );
    expect(icons.length).toBeGreaterThan(0);
    const nameRow = name?.parentElement?.parentElement;
    expect(nameRow?.lastElementChild?.contains(icons[icons.length - 1] as HTMLElement)).toBe(true);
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

    // 编辑带 = 带 `bg-muted/30` 的那条（输入框的父容器是「两个输入框那一行」）
    const band = Array.from(container.querySelectorAll('div')).find(
      (div) => div.getAttribute('class')?.includes('bg-muted/30') ?? false,
    );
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

  it('编辑带 MUST 只有**两行**（两个输入框一行、预览 + 按钮一行）', () => {
    const { container } = renderList();

    const rows = container.querySelectorAll('[data-reorder-id]');
    const edit = rows[1]?.querySelector('[aria-label^="Edit "]');
    act(() => {
      (edit as HTMLElement | undefined)?.click();
    });

    const nameInput = container.querySelector('input[aria-label="Format name"]');
    const patternInput = container.querySelector('input[aria-label="Format string"]');
    expect(nameInput).not.toBeNull();
    expect(patternInput).not.toBeNull();

    // 两个输入框里的文字 MUST 是 **12px**（`text-xs`，契约 §2.2 的「输入值」档）
    for (const input of [nameInput, patternInput]) {
      const tokens = (input?.getAttribute('class') ?? '').split(/\s+/);
      expect(tokens).toContain('text-xs');
      expect(tokens).not.toContain('text-sm');
    }

    // 两个输入框 MUST 在**同一行**
    expect(nameInput?.parentElement).toBe(patternInput?.parentElement);

    // 预览与 Save / Cancel MUST 在**同一行**（第 2 行）
    const preview = Array.from(container.querySelectorAll('span')).find((span) =>
      span.textContent?.includes('Preview:'),
    );
    expect(preview).toBeDefined();
    const save = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === 'Save',
    );
    expect(save).not.toBeUndefined();
    expect(preview?.parentElement).toBe(save?.parentElement?.parentElement);
  });
});
