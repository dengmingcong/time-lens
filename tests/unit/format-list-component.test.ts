import { act, cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '../../src/components/ui/tooltip';
import FormatEditor from '../../src/components/FormatEditor';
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

/**
 * 找出**直接**含有这段文字的元素（不看子孙的文字）。
 *
 * ⚠️ `textContent` 会把子孙的文字也算进来 → 找「看得见的标签」时必须用这个，
 * 否则会先撞上外层那个包着整行的 `span`。
 */
function hasDirectText(element: HTMLElement, text: string): boolean {
  return Array.from(element.childNodes).some(
    (node) => node.nodeType === 3 && (node.textContent ?? '').includes(text),
  );
}

/** 找出第一个**直接**含有这段文字的元素。 */
function findDirectLabel(root: HTMLElement, text: string): HTMLElement | undefined {
  return Array.from(root.querySelectorAll('span')).find((span) => hasDirectText(span, text));
}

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
    expect(code?.parentElement?.parentElement).not.toBe(preview?.parentElement);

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

  it('编辑入口 MUST 是**名称本身**（MUST NOT 再摆一支铅笔图标）', () => {
    const { container } = renderList();

    // 铅笔图标 gone —— 单击即可编辑的值不需要单独的编辑图标
    expect(container.querySelector('.lucide-pencil')).toBeNull();
    expect(container.querySelector('[aria-label^="Edit "]')).toBeNull();

    // 名称是一个真正的按钮 → 可 Tab 聚焦、Enter 可触发
    const name = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('ISO 8601'),
    );
    expect(name).toBeDefined();
    expect(name?.tagName.toLowerCase()).toBe('button');

    // 格式串**也是**编辑入口（点它进编辑态并聚焦格式串那一栏）
    const chip = container.querySelector('code')?.parentElement;
    expect(chip?.tagName.toLowerCase()).toBe('button');
  });

  it('删除按钮 MUST **一直渲染**（所有行落在同一条竖线上）', () => {
    const { container } = renderList();

    const rows = [...container.querySelectorAll('[data-reorder-id]')];
    expect(rows.length).toBe(2);

    // 靠「少一个按钮」来对齐会让按钮单独右移 26px；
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

  it('行尾 MUST 只有**删除**一个按钮（编辑入口 = 名称）', () => {
    const { container } = renderList();

    const row = container.querySelector('[data-reorder-id]');
    const actions = row?.querySelector('[aria-label^="Delete "]')?.parentElement;
    expect(actions?.children.length).toBe(1);
    expect(actions?.firstElementChild?.getAttribute('aria-label')).toMatch(/^Delete /);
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
    const name = Array.from(row?.querySelectorAll('button') ?? []).find((button) =>
      button.textContent?.includes('ISO 8601'),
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
    const name = Array.from(row?.querySelectorAll('button') ?? []).find((button) =>
      button.textContent?.includes('ISO 8601'),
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
    const name = Array.from(row?.querySelectorAll('button') ?? []).find((button) =>
      button.textContent?.includes('ISO 8601'),
    );
    const code = row?.querySelector('code');
    expect(name).toBeDefined();
    expect(code).not.toBeNull();

    // 名称与格式串共用一行 → 同一个父容器
    // （格式串包在可点的按钮里，所以要比一层）
    expect(name?.parentElement).toBe(code?.parentElement?.parentElement);
    // 那一行是「名称 + 格式串 + 操作」的横排
    expect(name?.parentElement?.parentElement?.getAttribute('class')).toContain('justify-between');

    // 删除按钮在名称行的**最右端**
    const remove = row?.querySelector('[aria-label^="Delete "]');
    expect(remove).not.toBeNull();
    const nameRow = name?.parentElement?.parentElement;
    expect(nameRow?.lastElementChild?.contains(remove as HTMLElement)).toBe(true);
  });

  it('编辑态 MUST 是**贴边的一条带**，输入框与格式名左对齐', () => {
    const { container } = renderList();

    // 点第 2 项的编辑按钮（第 1 项没有删除按钮，但有编辑按钮）
    const rows = container.querySelectorAll('[data-reorder-id]');
    // 进编辑态 = 点**名称**（编辑入口就是名称本身）
    const edit = Array.from(rows[1]?.querySelectorAll('button') ?? []).find((button) =>
      button.textContent?.includes('US Date'),
    );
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

  it('名称框 MUST **更窄**、格式串框 MUST **更宽**（用户反馈）', () => {
    const { container } = renderList();

    const rows = container.querySelectorAll('[data-reorder-id]');
    const edit = Array.from(rows[1]?.querySelectorAll('button') ?? []).find((button) =>
      button.textContent?.includes('US Date'),
    );
    act(() => {
      (edit as HTMLElement | undefined)?.click();
    });

    const nameInput = container.querySelector('input[aria-label="Format name"]');
    const patternInput = container.querySelector('input[aria-label="Format string"]');
    expect(nameInput).not.toBeNull();
    expect(patternInput).not.toBeNull();

    // 名称框：**固定宽度** + 不许被压扁 → 格式串框就能占更多地方
    const nameClass = (nameInput?.getAttribute('class') ?? '').split(/\s+/);
    expect(nameClass).toContain('shrink-0');
    expect(nameClass.some((token) => token.startsWith('w-['))).toBe(true);

    // 格式串框吃掉**剩下的全部**宽度
    const patternWrapperClass = (patternInput?.parentElement?.getAttribute('class') ?? '').split(
      /\s+/,
    );
    expect(patternWrapperClass).toContain('flex-1');
  });

  it('编辑带 MUST 只有**两行**（两个输入框一行、预览 + 按钮一行）', () => {
    const { container } = renderList();

    const rows = container.querySelectorAll('[data-reorder-id]');
    // 进编辑态 = 点**名称**（编辑入口就是名称本身）
    const edit = Array.from(rows[1]?.querySelectorAll('button') ?? []).find((button) =>
      button.textContent?.includes('US Date'),
    );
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
    // （格式串输入框多包了一层 —— 里面躺着「帮助」按钮）
    expect(nameInput?.parentElement).toBe(patternInput?.parentElement?.parentElement);

    // 预览与 Save / Cancel MUST 在**同一行**（第 2 行）
    // ⚠️ 「Preview:」现在只活在 `sr-only` 里（不占位）→ 找**直接**含这个词的元素
    const previewLabel = findDirectLabel(container, 'Preview:');
    expect(previewLabel).toBeDefined();
    const preview = previewLabel?.parentElement;
    const save = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === 'Save',
    );
    expect(save).not.toBeUndefined();
    expect(preview?.parentElement).toBe(save?.parentElement?.parentElement);
  });

  it('MUST NOT 显示「Preview」字样（用户反馈：去掉它才能显示更多预览）', () => {
    const { container } = render(
      createElement(FormatEditor, {
        initialName: 'ISO 8601',
        initialPattern: 'YYYY-MM-DD HH:mm:ss',
        onSave: () => undefined,
        onCancel: () => undefined,
      }),
    );

    // 「Preview:」MUST NOT 是**看得见**的文字 → 它只能活在 `sr-only` 里
    const labels = Array.from(container.querySelectorAll('span')).filter((span) =>
      hasDirectText(span, 'Preview:'),
    );
    expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) {
      expect(label.className).toContain('sr-only');
    }

    // 预览**值**本身 MUST 还在（只是没了那个词）
    expect(container.textContent).toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});
