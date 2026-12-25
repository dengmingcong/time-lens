import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TimezoneSelect } from '../../src/components/TimezonePanel';
import { setupChromeStorage } from '../helpers/chrome-storage';

/**
 * **输入时区选择器**的单测（tasks.md T101；FR-062 / FR-063）。
 *
 * 覆盖：
 *
 * 1. 收起态显示**当前选中的时区**（IANA 标识），并有可访问名称；
 * 2. 点开是**自绘浮层 + 搜索**（MUST NOT 是原生 `<select>` / Radix 浮层）；
 * 3. 候选覆盖**全部 IANA 时区**，且支持多维搜索；
 * 4. 选中 → 回调 + 面板收起；
 * 5. 浮层**向下**展开（触发器在输入卡片顶部，向上会盖住头部）；
 * 6. 候选**不**带「已添加」对勾（与时区清单相互独立，FR-065）。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function renderSelect(value = 'Asia/Shanghai'): {
  container: HTMLElement;
  onSelect: ReturnType<typeof vi.fn>;
} {
  const onSelect = vi.fn();
  const { container } = render(createElement(TimezoneSelect, { value, onSelect }));
  return { container, onSelect };
}

/** 收起态的触发按钮。 */
function trigger(container: HTMLElement): HTMLButtonElement | null {
  return container.querySelector<HTMLButtonElement>('[aria-label="Input time zone"]');
}

/** 展开后的搜索输入框。 */
function searchInput(container: HTMLElement): HTMLInputElement | null {
  return container.querySelector<HTMLInputElement>('input[cmdk-input]');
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
  it('显示**当前选中的时区**（IANA 标识）', () => {
    const { container } = renderSelect('Asia/Shanghai');

    const button = trigger(container);
    expect(button).not.toBeNull();
    expect(button?.textContent).toContain('Asia/Shanghai');
    // 完整标识放在 title 上（长标识被截断时也能看到全名）
    expect(button?.getAttribute('title')).toBe('Asia/Shanghai');
  });

  it('收起态 MUST NOT 渲染搜索输入框', () => {
    const { container } = renderSelect();

    expect(searchInput(container)).toBeNull();
  });
});

describe('展开态', () => {
  it('点开是**自绘浮层 + 搜索**，MUST NOT 是原生 select / Radix 浮层', () => {
    const { container } = renderSelect();

    act(() => {
      trigger(container)?.click();
    });

    expect(searchInput(container)).not.toBeNull();
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.querySelector('[data-radix-popper-content-wrapper]')).toBeNull();
  });

  it('候选覆盖**全部 IANA 时区**（按洲分组，可搜索）', () => {
    const { container } = renderSelect();

    act(() => {
      trigger(container)?.click();
    });

    // 浏览态按洲分组
    expect(container.textContent).toContain('Asia');
    expect(container.textContent).toContain('Europe');

    // 多维搜索：城市名
    act(() => {
      fireEvent.change(searchInput(container) as HTMLInputElement, {
        target: { value: 'Beijing' },
      });
    });
    expect(optionTexts(container).some((text) => text.includes('Asia/Shanghai'))).toBe(true);

    // 多维搜索：UTC 偏移
    act(() => {
      fireEvent.change(searchInput(container) as HTMLInputElement, {
        target: { value: '+8' },
      });
    });
    expect(optionTexts(container).some((text) => text.includes('Asia/Shanghai'))).toBe(true);
  });

  it('选中 → 回调 + 面板收起', () => {
    const { container, onSelect } = renderSelect('Asia/Shanghai');

    act(() => {
      trigger(container)?.click();
    });
    act(() => {
      fireEvent.change(searchInput(container) as HTMLInputElement, {
        target: { value: 'Tokyo' },
      });
    });
    act(() => {
      const item = Array.from(container.querySelectorAll('[cmdk-item]')).find((element) =>
        element.textContent?.includes('Asia/Tokyo'),
      );
      item?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(onSelect).toHaveBeenCalledWith('Asia/Tokyo');
    expect(searchInput(container)).toBeNull();
  });

  it('浮层 MUST **向下**展开、**左对齐**于触发器（触发器在输入行左端）', () => {
    const { container } = renderSelect();

    act(() => {
      trigger(container)?.click();
    });

    const panel = searchInput(container)?.closest('div.absolute');
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute('class')).toContain('top-full');
    expect(panel?.getAttribute('class')).not.toContain('bottom-full');
    // 左对齐于触发器（触发器在输入行的左端 → 面板左边缘与它对齐）
    expect(panel?.getAttribute('class')).toContain('left-0');
    expect(panel?.getAttribute('class')).not.toContain('right-0');
  });

  it('候选 MUST NOT 带「已添加」对勾（与时区清单相互独立）', () => {
    const { container } = renderSelect();

    act(() => {
      trigger(container)?.click();
    });

    expect(container.querySelector('[aria-label="Already added"]')).toBeNull();
  });

  it('**当前选中的那个** MUST 置灰 + 打勾（再选一次没有意义）', () => {
    const { container } = renderSelect('Asia/Shanghai');

    act(() => {
      trigger(container)?.click();
    });

    // 浏览态每洲只列前 12 条 → Asia/Shanghai 不在其中，搜出来才看得见
    act(() => {
      fireEvent.change(searchInput(container) as HTMLInputElement, {
        target: { value: 'Shanghai' },
      });
    });

    const item = Array.from(container.querySelectorAll('[cmdk-item]')).find((element) =>
      element.textContent?.includes('Asia/Shanghai'),
    );
    expect(item).toBeDefined();
    // 打勾
    expect(item?.querySelector('[aria-label="Currently selected"]')).not.toBeNull();
    // 置灰 = 不可再选
    expect(item?.getAttribute('aria-disabled')).toBe('true');
  });

  it('**其它**候选 MUST 照常可选（清单里的时区也不影响输入时区）', () => {
    const { container } = renderSelect('Asia/Shanghai');

    act(() => {
      trigger(container)?.click();
    });

    act(() => {
      fireEvent.change(searchInput(container) as HTMLInputElement, {
        target: { value: 'Tokyo' },
      });
    });

    const item = Array.from(container.querySelectorAll('[cmdk-item]')).find((element) =>
      element.textContent?.includes('Asia/Tokyo'),
    );
    expect(item).toBeDefined();
    expect(item?.querySelector('[aria-label="Currently selected"]')).toBeNull();
    expect(item?.getAttribute('aria-disabled')).not.toBe('true');
  });

  it('浮层 MUST 是**整行宽**（与下方「添加时区」的浮层左右对齐）', () => {
    const { container } = renderSelect();

    act(() => {
      trigger(container)?.click();
    });

    const panel = searchInput(container)?.closest('div.absolute');
    // ⚠️ 宽度 MUST NOT 再是写死的 260px —— 它 MUST 跟随**整行宽**
    const style = panel?.getAttribute('style') ?? '';
    expect(style).toContain('width: 358px');
    expect(style).not.toContain('260px');
  });

  it('浮层宽度 MUST 跟随**量到的整行宽**', () => {
    // jsdom 没有布局引擎（`clientWidth` 恒为 0）→ 临时打桩
    const original = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth');
    Object.defineProperty(Element.prototype, 'clientWidth', {
      configurable: true,
      get: () => 400,
    });
    try {
      const { container } = renderSelect();

      act(() => {
        trigger(container)?.click();
      });

      const panel = searchInput(container)?.closest('div.absolute');
      expect(panel?.getAttribute('style') ?? '').toContain('width: 400px');
    } finally {
      if (original) {
        Object.defineProperty(Element.prototype, 'clientWidth', original);
      }
    }
  });
});
