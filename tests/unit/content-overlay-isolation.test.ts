import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { twMerge } from 'tailwind-merge';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { selectAndDetect, setupContentScriptEnvironment } from '../helpers/content-script';
import { buttonVariants } from '../../src/components/ui/button';
import { OVERLAY_ICON_BUTTON_CLASS } from '../../src/content/overlay/overlay-classes';
import { createPopupHost } from '../../src/content/popup-host';
import { TL_MESSAGES } from '../../src/shared/messages';

/**
 * 页面内浮层的**隔离性**（005 US3 / 契约 `overlay-ui.md` §1、§2）。
 *
 * 覆盖六条：
 *
 * 1. 影子根是 **closed**（O2）—— MUST NOT 改成 open；
 * 2. 宿主用 `all: initial` 阻断宿主页的继承（O3 / FR-038）；
 * 3. 宿主 `id` **唯一化**（`timelens-root-<n>`）—— MUST NOT 复用同一个 id（O4 / FR-042）；
 * 4. 浮层的样式 **MUST NOT 出现 `rem` 单位**（一律 px，FR-037 / O6）；
 * 5. 设计令牌定义在 **`:host`** 上而非 `:root`（FR-036 / O10）；
 * 6. 浮层销毁时调用 `root.unmount()` —— MUST NOT 留下孤儿节点（V15 / O5）。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/**
 * `react-dom/client` 的替身 —— 用来观测入口是否在销毁时调用了 `unmount()`。
 *
 * ⚠️ 用 `vi.hoisted` 把 spy 提到模块顶层：`vi.mock` 的工厂会被**提升**到
 *    文件最上方，普通 `const` 此刻还未初始化。
 */
const reactDomSpy = vi.hoisted(() => ({
  createRoot: vi.fn(),
  render: vi.fn(),
  unmount: vi.fn(),
}));

vi.mock('react-dom/client', () => ({
  createRoot: (...args: unknown[]) => {
    reactDomSpy.createRoot(...args);
    return { render: reactDomSpy.render, unmount: reactDomSpy.unmount };
  },
}));

/** 读仓库里的源文件（相对本测试文件）。 */
function readSource(relativePath: string): string {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf-8');
}

/** 去掉 CSS / JS 注释 —— 注释里的字样不算「样式」。 */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/**
 * Tailwind 里**按 rem 缩放**的工具类 —— 浮层 MUST NOT 用（FR-037 / O6）。
 *
 * 覆盖：间距（`p*` / `m*` / `gap-*` / `space-*`）、盒尺寸（`w-*` / `h-*` / `size-*` /
 * `min-*` / `max-*`）、定位（`inset-*` / `top-*` …）、位移（`translate-*`）、
 * 字号（`text-xs` … `text-9xl`）、行高（`leading-*`）、字距（`tracking-*`）。
 *
 * ⚠️ **不包含** `rounded-*` —— 圆角走 `var(--radius)`，而浮层的 `--radius`
 *    是 **px**，属令牌驱动。
 */
const REM_SCALED_UTILITY =
  /^(?:p[xytrblse]?|m[xytrblse]?|gap(?:-[xy])?|space-[xy]|w|h|size|min-[wh]|max-[wh]|inset(?:-[xy])?|top|right|bottom|left|translate-[xy]|leading|tracking|text-(?:xs|sm|base|lg|xl|2xl|3xl|4xl|5xl|6xl|7xl|8xl|9xl))-(.+)$/;

/**
 * 允许出现的**非任意值**尺寸档 —— 它们本身是 px / 百分比 / 无单位。
 *
 * Tailwind 里 `p-0` = `0px`、`w-full` = `100%`、`leading-none` = `1`。
 * 其余（`p-2` = `0.5rem`、`text-sm` = `0.875rem` …）都是 rem 档 → MUST NOT 用。
 */
const PX_SAFE_VALUES = new Set([
  '0',
  'px',
  'auto',
  'full',
  'screen',
  'none',
  'min',
  'max',
  'fit',
  'min-content',
  'max-content',
]);

/** 剥掉任意变体前缀（`[&_svg]:`）—— 变体里的工具类同样受约束。 */
function stripVariant(token: string): string {
  const index = token.indexOf(':');
  return index === -1 ? token : token.slice(index + 1);
}

/** 断言一个类名列表里没有「rem 档」的尺寸工具类。 */
function expectNoRemUtility(tokens: string[], where: string): void {
  for (const raw of tokens) {
    const token = stripVariant(raw);
    const risky = REM_SCALED_UTILITY.exec(token);
    if (!risky) {
      continue;
    }
    // 唯一被允许的形态是**任意值**（`h-[24px]`）或明确安全的档位
    expect(
      risky[1]!.startsWith('[') || PX_SAFE_VALUES.has(risky[1]!),
      `${where} 的「${raw}」是 rem 档工具类，浮层 MUST 一律用 px 任意值`,
    ).toBe(true);
  }
}

beforeEach(() => {
  // ⚠️ `openShadow: false` —— 隔离性用例 MUST 看到真实的 `mode: 'closed'`
  setupContentScriptEnvironment({}, { openShadow: false });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

describe('页面内浮层 —— 隔离性（US3）', () => {
  it('影子根是 closed 模式（MUST NOT 改成 open，O2）', () => {
    const spy = vi.spyOn(Element.prototype, 'attachShadow');

    createPopupHost();

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith({ mode: 'closed' });
  });

  it('宿主用 all: initial 阻断宿主页的继承（O3 / FR-038）', () => {
    const { host } = createPopupHost();

    // ⚠️ jsdom 的 cssstyle 会把 `all`  shorthend **展开成长写属性**
    //   （`all: initial` → `color: initial !important` 等）→ 用长写属性断言。
    for (const property of ['color', 'background-color', 'text-align', 'letter-spacing']) {
      expect(host.style.getPropertyValue(property)).toBe('initial');
      expect(host.style.getPropertyPriority(property)).toBe('important');
    }

    // 关键属性同样带 !important —— 宿主页的 `!important` MUST NOT 覆盖它们
    for (const property of ['position', 'z-index', 'display']) {
      expect(host.style.getPropertyPriority(property)).toBe('important');
    }
    expect(host.style.getPropertyValue('position')).toBe('fixed');
  });

  it('宿主 id 唯一化：timelens-root-<n>，MUST NOT 复用同一个 id（O4 / FR-042）', () => {
    const first = createPopupHost();
    const second = createPopupHost();
    const third = createPopupHost();

    expect(first.host.id).toMatch(/^timelens-root-\d+$/);
    expect(second.host.id).toMatch(/^timelens-root-\d+$/);

    const ids = [first.host.id, second.host.id, third.host.id];
    expect(new Set(ids).size).toBe(3);

    // 页面里 MUST NOT 有两个同 id 的宿主
    expect(document.querySelectorAll('[id^="timelens-root-"]').length).toBe(3);
  });

  it('浮层的样式 MUST NOT 出现 rem 单位（一律 px，FR-037 / O6）', () => {
    // ① 令牌表：MUST NOT 有 rem
    const tokens = stripComments(readSource('../../src/content/overlay/overlay-tokens.css'));
    expect(tokens).not.toMatch(/\brem\b/);

    // ② 组件类名：MUST NOT 用「按 rem 缩放」的 Tailwind 工具类
    const files = [
      '../../src/content/overlay/OverlayActions.tsx',
      '../../src/content/overlay/OverlayRow.tsx',
      '../../src/content/overlay/OverlayPanel.tsx',
      '../../src/content/overlay/overlay-classes.ts',
      '../../src/content/overlay/OverlayRoot.tsx',
    ];

    for (const file of files) {
      const source = stripComments(readSource(file));
      for (const match of source.matchAll(/'([^']*)'/g)) {
        expectNoRemUtility(
          match[1]!.split(/\s+/).filter(Boolean),
          `${file} 的「${match[1]!.trim()}」`,
        );
      }
    }

    // ③ **最终落到 DOM 的类名**：shadcn `Button` 的默认档是 rem 档
    //   （`h-9 w-9` / `text-sm` / `gap-2` / `[&_svg]:size-4`）→
    //   浮层 MUST 把它们**全部覆盖成 px**（`tailwind-merge` 会把被覆盖的删掉）。
    const merged = twMerge(
      buttonVariants({ variant: 'ghost', size: 'icon' }),
      OVERLAY_ICON_BUTTON_CLASS,
    );
    expectNoRemUtility(merged.split(/\s+/).filter(Boolean), 'shadcn Button 的合并结果');
  });

  it('设计令牌定义在 :host 上而非 :root（FR-036 / O10）', () => {
    const tokens = stripComments(readSource('../../src/content/overlay/overlay-tokens.css'));

    expect(tokens).toContain(':host');
    // 影子根里 :root 不生效 → MUST NOT 用它承载令牌
    expect(tokens).not.toMatch(/:root\s*\{/);
    // MUST NOT 依赖宿主页定义的同名自定义属性 → 令牌 MUST 是显式声明
    expect(tokens).toMatch(/--primary:\s*210\.1\s+100%\s+52%/);
    expect(tokens).toMatch(/--primary-foreground:\s*0\s+0%\s+100%/);

    // 边框颜色 MUST 跟着 `--border` 走 —— 否则深色模式会留下一条
    // Tailwind 默认的亮线（#e5e7eb）（实测发现的缺陷）
    expect(tokens).toContain('@apply border-border');
  });

  it('浮层销毁时调用 root.unmount()，MUST NOT 留下孤儿节点（V15 / O5）', async () => {
    vi.resetModules();
    await import('../../src/contents/timelens');
    await new Promise((resolve) => setTimeout(resolve, 30));

    selectAndDetect('1704700800');
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(reactDomSpy.createRoot).toHaveBeenCalled();
    expect(reactDomSpy.render).toHaveBeenCalled();

    const host = document.querySelector('[id^="timelens-root-"]');
    expect(host).not.toBeNull();

    // 触发销毁路径（站点被关停）
    const listener = vi.mocked(chrome.runtime.onMessage.addListener).mock.calls[0]?.[0];
    expect(listener).toBeTypeOf('function');
    listener?.({ type: TL_MESSAGES.SITE_DISABLED }, {} as never, () => undefined);

    expect(reactDomSpy.unmount).toHaveBeenCalled();
    // MUST NOT 留下孤儿宿主节点
    expect(document.querySelector('[id^="timelens-root-"]')).toBeNull();
  });
});
