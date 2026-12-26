import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import TimezoneCombobox from '../../src/components/TimezoneCombobox';
import { TooltipProvider } from '../../src/components/ui/tooltip';
import { setupChromeStorage } from '../helpers/chrome-storage';
import { getTimezoneCatalog } from '../../src/lib/timezone';
import type { TimezoneConfig } from '../../src/shared/types';

/**
 * 「添加时区」内嵌搜索面板的单测（research.md D15-b）。
 *
 * 覆盖：
 *
 * 1. 收起态就是**一个长得像搜索框的入口**（看得见「这里能搜」）；
 * 2. 点开后是**真正的输入框**，MUST NOT 是浮层（无 dialog / 无 portal 浮层）；
 * 3. 输入即筛选（城市 / 缩写 / 偏移都能命中）；
 * 4. 选中结果 → 回调 + 面板收起；
 * 5. `Esc` 关闭面板，MUST NOT 关闭弹窗；
 * 6. 满 4 条时入口**保留在原位但禁用**，且有**看得见**的上限说明；
 * 7. 浏览态 MUST 列出**全部**时区（早先每洲只列前 12 条 → 用户反馈
 *    「时区下拉列表显示所有时区，不要隐藏」）。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/** 已配置时区（用于去重与「满额禁用」）。 */
function zone(id: string, order = 0): TimezoneConfig {
  return { id, displayName: id, order };
}

/** 渲染组合框。 */
function renderCombobox(timezones: TimezoneConfig[] = []): {
  container: HTMLElement;
  onSelect: ReturnType<typeof vi.fn>;
} {
  const onSelect = vi.fn();

  const { container } = render(
    createElement(TooltipProvider, {
      delayDuration: 200,
      children: createElement(TimezoneCombobox, {
        timezones,
        onSelect,
      }),
    }),
  );

  return { container, onSelect };
}

/** 收起态的入口按钮。 */
function trigger(container: HTMLElement): HTMLButtonElement | null {
  return (
    Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Search a time zone'),
    ) ?? null
  );
}

/** 展开后的搜索输入框。 */
function searchInput(container: HTMLElement): HTMLInputElement | null {
  return container.querySelector<HTMLInputElement>('input[cmdk-input]');
}

/**
 * 把组合框渲染进一段**假的**主页结构里（画布 + 头部）——
 * 浮层要靠 `[data-popup-header]` 量出「头部下边缘」。
 */
function renderComboboxInCanvas(): { container: HTMLElement } {
  const onSelect = vi.fn();

  const { container } = render(
    createElement(
      'div',
      { 'data-popup-canvas': true },
      createElement('header', { 'data-popup-header': true }),
      createElement(TooltipProvider, {
        delayDuration: 200,
        children: createElement(TimezoneCombobox, { timezones: [], onSelect }),
      }),
    ),
  );

  return { container };
}

/**
 * 伪造布局 —— jsdom 没有布局引擎，`getBoundingClientRect()` 恒为 0。
 *
 * 这里按**真实弹窗**的实测值给几个关键元素配上矩形：
 * 画布 0~366、头部 0~98、入口 313~345。
 */
function stubGeometry(container: HTMLElement): void {
  const canvas = container.querySelector('[data-popup-canvas]');
  const header = container.querySelector('[data-popup-header]');
  const root = trigger(container)?.closest('div.relative');

  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this === header) return new DOMRect(12, 0, 376, 98);
    if (this === canvas) return new DOMRect(0, 0, 400, 366);
    if (this === root) return new DOMRect(21, 313, 358, 32);
    return new DOMRect(0, 0, 0, 0);
  });
}

/** 面板里的候选条目文本。 */
function optionTexts(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('[cmdk-item]')).map(
    (item) => item.textContent ?? '',
  );
}

beforeEach(() => {
  setupChromeStorage();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('收起态', () => {
  it('入口长得像搜索框：「+ Search a time zone to add…」', () => {
    const { container } = renderCombobox();

    const button = trigger(container);
    expect(button).not.toBeNull();
    expect(button?.textContent).toContain('Search a time zone to add');
    // 加号图标 —— 这一步的语义是「**添加**」，不是「搜索」
    expect(container.querySelector('.lucide-plus')).not.toBeNull();
    expect(container.querySelector('.lucide-search')).toBeNull();
  });

  it('收起态 MUST NOT 渲染输入框（避免两个搜索框）', () => {
    const { container } = renderCombobox();

    expect(searchInput(container)).toBeNull();
  });

  it('满 4 条时入口保留在原位但禁用（`aria-disabled`，不是原生 `disabled`）', () => {
    const { container } = renderCombobox([
      zone('Asia/Shanghai'),
      zone('Europe/London'),
      zone('UTC'),
      zone('Europe/Paris'),
    ]);

    const button = trigger(container);
    expect(button).not.toBeNull();
    // ⚠️ MUST 用 `aria-disabled` —— 原生 `disabled` 的按钮**不派发指针事件**
    // → tooltip 弹不出来 → 用户永远看不到原因（契约约束 39）
    expect(button?.disabled).toBe(false);
    expect(button?.getAttribute('aria-disabled')).toBe('true');
  });

  it('满 4 条时 MUST 有**看得见**的上限说明（不 hover 也要知道为什么点不了）', () => {
    const { container } = renderCombobox([
      zone('Asia/Shanghai'),
      zone('Europe/London'),
      zone('UTC'),
      zone('Europe/Paris'),
    ]);

    const hint = Array.from(container.querySelectorAll('p')).find((paragraph) =>
      paragraph.textContent?.includes('time zones used'),
    );
    expect(hint).toBeDefined();
    expect(hint?.textContent).toContain('4 of 4');
    expect(hint?.textContent).toContain('remove one to add another');
  });

  it('未满额时 MUST NOT 出现上限说明', () => {
    const { container } = renderCombobox([zone('Asia/Shanghai')]);

    const hint = Array.from(container.querySelectorAll('p')).find((paragraph) =>
      paragraph.textContent?.includes('time zones used'),
    );
    expect(hint).toBeUndefined();
  });

  it('满额时点入口 MUST NOT 展开搜索面板（入口留在原位，只是不能用了）', () => {
    const { container } = renderCombobox([
      zone('Asia/Shanghai'),
      zone('Europe/London'),
      zone('UTC'),
      zone('Europe/Paris'),
    ]);

    act(() => {
      trigger(container)?.click();
    });

    expect(searchInput(container)).toBeNull();
    expect(trigger(container)).not.toBeNull();
  });
});

describe('展开态：悬浮在主页上方的搜索面板', () => {
  it('浏览态 MUST 列出**全部**时区（不按洲截断）', () => {
    const { container } = renderCombobox();

    act(() => {
      trigger(container)?.click();
    });

    // 早先每洲只列前 12 条（≈105 条）→ 用户反馈「显示所有时区，不要隐藏」
    const items = container.querySelectorAll('[cmdk-item]');
    expect(items.length).toBe(getTimezoneCatalog().length);
    expect(items.length).toBeGreaterThan(400);
  });

  it('点开后出现真正的输入框，且不是 Radix 浮层', () => {
    const { container } = renderCombobox();

    act(() => {
      trigger(container)?.click();
    });

    const input = searchInput(container);
    expect(input).not.toBeNull();
    expect(input?.placeholder).toContain('Search');

    // MUST NOT 用 Radix 的 Popover / Dialog 承载（契约约束 31：
    // `Dialog` 强制包 `RemoveScroll`，会改写 `body`）
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.querySelector('[data-radix-popper-content-wrapper]')).toBeNull();
  });

  it('搜索面板 MUST 是**浮在主页上方**的浮层，且**不超出主页**', () => {
    const { container } = renderCombobox();

    act(() => {
      trigger(container)?.click();
    });

    // 浮层 = 绝对定位 + **锚在入口上方**（`bottom-full`）+ 在最上层
    const overlay = Array.from(container.querySelectorAll('div')).find(
      (div) =>
        (div.getAttribute('class') ?? '').includes('absolute') &&
        (div.getAttribute('class') ?? '').includes('bottom-full'),
    );
    expect(overlay).toBeDefined();
    expect(overlay?.getAttribute('class')).toContain('z-30');
    // MUST NOT 再盖住整个主页（那样看着像「弹出了弹窗」）
    expect(overlay?.getAttribute('class')).not.toContain('inset-0');

    // 输入框与结果列表都在这张浮层**里面**
    const list = container.querySelector('[cmdk-list]');
    expect(list).not.toBeNull();
    expect(overlay?.contains(list as Node)).toBe(true);
    expect(overlay?.contains(searchInput(container) as Node)).toBe(true);
  });

  it('浮层 MUST NOT 撑高主页（绝对定位，不占版面）', () => {
    const { container } = renderCombobox();

    act(() => {
      trigger(container)?.click();
    });

    // 入口**始终在位**（浮层浮在它上面，不占它的位置）
    // → 主页的行高不变，MUST NOT「跳」一下
    expect(trigger(container)).not.toBeNull();
  });

  it('结果列表 MUST 自己滚动（面板高度固定）', () => {
    const { container } = renderCombobox();

    act(() => {
      trigger(container)?.click();
    });

    const list = container.querySelector('[cmdk-list]') as HTMLElement | null;
    expect(list).not.toBeNull();

    const className = list?.getAttribute('class') ?? '';
    expect(className).toContain('overflow-y-auto');
    expect(className).toContain('flex-1');

    // 面板有**兜底高度**（量出来之前用它），并且会按「头部下方 → 入口上方」调整
    const panel = list?.parentElement?.parentElement;
    expect(panel?.getAttribute('class')).toContain('h-[200px]');
    // 面板内部铺满（`h-full`）
    expect(list?.parentElement?.getAttribute('class')).toContain('h-full');
  });

  it('浮层 MUST 与**触发器同宽**（业界默认：下拉宽度 = 触发器宽度）', () => {
    const { container } = renderCombobox();

    act(() => {
      trigger(container)?.click();
    });

    const panel = container.querySelector('[cmdk-list]')?.parentElement?.parentElement;
    const className = panel?.getAttribute('class') ?? '';
    // `inset-x-0` = 与锚点（入口）同宽
    expect(className).toContain('inset-x-0');
    // MUST NOT 用内联 `left` / `right` 把它拉得比触发器宽
    const style = panel?.getAttribute('style') ?? '';
    expect(style).not.toContain('left');
    expect(style).not.toContain('right');
  });

  it('浮层 MUST 止于**头部下方**（品牌 / 站点开关 / 齿轮仍然看得见）', () => {
    const { container } = renderComboboxInCanvas();
    stubGeometry(container);

    act(() => {
      trigger(container)?.click();
    });

    const panel = container.querySelector('[cmdk-list]')?.parentElement?.parentElement;
    const height = Number.parseFloat(
      /height:\s*([\d.]+)px/.exec(panel?.getAttribute('style') ?? '')?.[1] ?? '0',
    );

    // 「入口上边缘 (313) - 头部下边缘 (98) - 两个间隙 (8 + 8)」
    expect(height).toBe(199);

    // 浮层的上边缘 = 下边缘 - 高度 = 305 - 199 = 106 > 头部下边缘 98
    // → 头部**没有被盖住**
    expect(313 - 8 - height).toBeGreaterThan(98);
  });

  it('再点一次入口 MUST 收起浮层（切换）', () => {
    const { container } = renderCombobox();

    act(() => {
      trigger(container)?.click();
    });
    expect(searchInput(container)).not.toBeNull();

    act(() => {
      trigger(container)?.click();
    });
    expect(searchInput(container)).toBeNull();
  });

  it('展开后的搜索框 MUST 与收起态入口**同高**（展开不改变卡片高度）', () => {
    const { container } = renderCombobox();

    act(() => {
      trigger(container)?.click();
    });

    const input = searchInput(container);
    // 输入框 32px（= 收起态入口按钮的高度），两处的手感一样
    expect(input?.getAttribute('class')).toContain('h-8');
  });

  it('输入框本身 MUST 仍是放大镜 —— 那里才是真的「搜索」', () => {
    const { container } = renderCombobox();

    act(() => {
      trigger(container)?.click();
    });

    // 收起态的入口是「添加」（加号），展开后的输入框才是「搜索」（放大镜）
    expect(container.querySelector('.lucide-search')).not.toBeNull();
  });

  it('输入搜索词即筛选（城市命中）', () => {
    const { container } = renderCombobox();

    act(() => {
      trigger(container)?.click();
    });

    const input = searchInput(container);
    act(() => {
      fireEvent.change(input as HTMLInputElement, { target: { value: 'tokyo' } });
    });

    const texts = optionTexts(container);
    expect(texts.some((text) => text.includes('Asia/Tokyo'))).toBe(true);
  });

  it('输入搜索词即筛选（UTC 偏移命中）', () => {
    const { container } = renderCombobox();

    act(() => {
      trigger(container)?.click();
    });

    const input = searchInput(container);
    act(() => {
      fireEvent.change(input as HTMLInputElement, { target: { value: 'UTC+08:00' } });
    });

    const texts = optionTexts(container);
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.some((text) => text.includes('Asia/Hong_Kong'))).toBe(true);
  });

  it('已配置的时区 MUST 继续出现在候选里，并带对勾（不可再选）', () => {
    const { container } = renderCombobox([zone('Asia/Tokyo')]);

    act(() => {
      trigger(container)?.click();
    });

    const input = searchInput(container);
    act(() => {
      fireEvent.change(input as HTMLInputElement, { target: { value: 'tokyo' } });
    });

    const option = Array.from(container.querySelectorAll('[cmdk-item]')).find((item) =>
      item.textContent?.includes('Asia/Tokyo'),
    );
    expect(option).not.toBeUndefined();
    // 对勾
    expect(option?.querySelector('.lucide-check')).not.toBeNull();
    // 不可再选（添加是幂等的）
    expect(option?.getAttribute('aria-disabled')).toBe('true');
  });

  it('搜索框的提示 MUST 与「不再显示城市名」一致', () => {
    const { container } = renderCombobox();

    act(() => {
      trigger(container)?.click();
    });

    const input = searchInput(container);
    expect(input?.getAttribute('placeholder')).toBe('Search time zone or UTC offset…');
  });

  it('时区行 MUST NOT 再重复城市名（id 里已经带了城市）', () => {
    const { container } = renderCombobox();

    act(() => {
      trigger(container)?.click();
    });

    const item = Array.from(container.querySelectorAll('[cmdk-item]')).find((element) =>
      element.textContent?.includes('Africa/Abidjan'),
    );
    expect(item).toBeDefined();

    // 窄面板下 id 要留得住 → 右侧只放 **UTC 偏移**（+ 已添加时的对勾）
    expect(item?.textContent).toBe('Africa/AbidjanUTC+00:00');
  });

  it('浏览态 MUST NOT 出现「Added」组', () => {
    const { container } = renderCombobox([zone('Asia/Aden')]);

    act(() => {
      trigger(container)?.click();
    });

    const headings = Array.from(container.querySelectorAll('[cmdk-group-heading]')).map(
      (heading) => heading.textContent,
    );
    expect(headings).not.toContain('Added');
  });

  it('已添加的时区 MUST 留在洲分组的**自然位置**，MUST NOT 提到最前', () => {
    const { container } = renderCombobox([zone('Asia/Tokyo')]);

    act(() => {
      trigger(container)?.click();
    });

    const asiaGroup = Array.from(container.querySelectorAll('[cmdk-group]')).find(
      (group) => group.querySelector('[cmdk-group-heading]')?.textContent === 'Asia',
    );
    // 自然顺序的第一条仍是 Asia/Aden（目录里的第一条），MUST NOT 变成 Asia/Tokyo
    expect(asiaGroup?.querySelector('[cmdk-item]')?.textContent).toContain('Asia/Aden');
  });

  it('自然位置落在洲分组可见范围内时，带对勾', () => {
    const { container } = renderCombobox([zone('Asia/Aden')]);

    act(() => {
      trigger(container)?.click();
    });

    const asiaGroup = Array.from(container.querySelectorAll('[cmdk-group]')).find(
      (group) => group.querySelector('[cmdk-group-heading]')?.textContent === 'Asia',
    );
    expect(asiaGroup?.textContent).toContain('Asia/Aden');
    expect(asiaGroup?.querySelector('.lucide-check')).not.toBeNull();
  });

  it('同一时区 MUST NOT 出现两次', () => {
    const { container } = renderCombobox([zone('Asia/Aden')]);

    act(() => {
      trigger(container)?.click();
    });

    const adenCount = Array.from(container.querySelectorAll('[cmdk-item]')).filter((item) =>
      item.textContent?.includes('Asia/Aden'),
    ).length;
    expect(adenCount).toBe(1);
  });

  it('候选项 MUST 显示 UTC 偏移量（按当前时刻，夏令时动态）', () => {
    const { container } = renderCombobox();

    act(() => {
      trigger(container)?.click();
    });

    const input = searchInput(container);
    act(() => {
      fireEvent.change(input as HTMLInputElement, { target: { value: 'tokyo' } });
    });

    const option = Array.from(container.querySelectorAll('[cmdk-item]')).find((item) =>
      item.textContent?.includes('Asia/Tokyo'),
    );
    // 东京常年 +09:00
    expect(option?.textContent).toContain('UTC+09:00');
  });

  it('选中候选 → 回调 + 面板收起', () => {
    const { container, onSelect } = renderCombobox();

    act(() => {
      trigger(container)?.click();
    });

    const input = searchInput(container);
    act(() => {
      fireEvent.change(input as HTMLInputElement, { target: { value: 'tokyo' } });
    });

    const option = Array.from(container.querySelectorAll('[cmdk-item]')).find((item) =>
      item.textContent?.includes('Asia/Tokyo'),
    );
    act(() => {
      option?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(onSelect).toHaveBeenCalledWith('Asia/Tokyo');
    expect(searchInput(container)).toBeNull();
  });

  it('Esc 关闭面板（弹窗本身不受影响）', () => {
    const { container } = renderCombobox();

    act(() => {
      trigger(container)?.click();
    });
    expect(searchInput(container)).not.toBeNull();

    const input = searchInput(container);
    act(() => {
      fireEvent.keyDown(input as HTMLInputElement, { key: 'Escape' });
    });

    expect(searchInput(container)).toBeNull();
    // 入口仍在原位
    expect(trigger(container)).not.toBeNull();
  });

  it('点击面板外部 → 收起', () => {
    const { container } = renderCombobox();

    act(() => {
      trigger(container)?.click();
    });
    expect(searchInput(container)).not.toBeNull();

    act(() => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });

    expect(searchInput(container)).toBeNull();
  });
});
