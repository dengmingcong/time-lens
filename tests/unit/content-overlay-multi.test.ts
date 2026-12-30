import { act, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createOverlayManager,
  MAX_PINNED_OVERLAYS,
  PINNED_LIMIT_MESSAGE,
} from '../../src/content/overlay-manager';
import type { OverlayCreateInput, OverlayView } from '../../src/content/overlay-manager';
import {
  getPopupHost,
  selectAndDetect,
  setupContentScriptEnvironment,
} from '../helpers/content-script';
import { TL_MESSAGES } from '../../src/shared/messages';

/**
 * 页面内浮层的**多浮层共存**（005 US4 / FR-040 ~ FR-050）。
 *
 * 分两部分：
 *
 * - **A · 模型层** —— 直接测 `createOverlayManager()`（纯逻辑，不碰 DOM 细节）：
 *   顶替规则、固定上限、取消固定的独立性、销毁全部、刷新全部。
 * - **B · 接线层** —— 装上**真实**内容脚本，验证「多个浮层真的同时存在」，
 *   以及「点第 2 个浮层不会冒出第 6 个」。
 *
 * 覆盖速查表：
 *
 * | 断言 | 依据 |
 * |------|------|
 * | 双击新时间戳**不动**任何已固定的浮层 | FR-040 / V18 / O18 |
 * | 未固定的临时浮层被新浮层顶掉 | FR-041 / V19 / O19 |
 * | 第 6 个固定时移除**最早固定**的那个 + 可见提示 | FR-047 / V20 / O20 |
 * | 取消固定**只影响它自己** | FR-043 / V21 / O21 |
 * | 站点被关停 → **全部**浮层一起消失 | FR-044 / V21 / O22 |
 * | 时区列表变化 → **全部**浮层刷新，格式仍按创建时定格 | FR-045 / V22 / O23 |
 * | 每个浮层独立的宿主 id / 计时器 / 拖动 | FR-042 / FR-043 / O21 |
 * | 观察器 / 样式**共享**，不随浮层数线性膨胀 | FR-046 / V24 / O-共享表 / SC-024 |
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/** 等待若干毫秒（让内容脚本的异步流程跑完）。 */
function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* ------------------------------------------------------------------ *
 * A · 模型层（纯逻辑）
 * ------------------------------------------------------------------ */

/** 假视图的调用记录。 */
interface FakeCalls {
  repaint: number;
  refresh: number;
  /** 每次 `setPinned` 的入参（顺序即调用顺序）。 */
  pinned: boolean[];
  disposed: number;
}

/** 假视图（带调用记录）。 */
interface FakeView extends OverlayView {
  readonly calls: FakeCalls;
}

/** 造一个「记录一切」的假视图工厂。 */
function createFakeManager(maxPinned?: number) {
  const views: FakeView[] = [];

  const manager = createOverlayManager({
    maxPinned,
    create: (input: OverlayCreateInput) => {
      const host = document.createElement('div');
      host.id = `timelens-root-${input.id}`;
      document.body.appendChild(host);

      const calls: FakeCalls = { repaint: 0, refresh: 0, pinned: [], disposed: 0 };

      const view: FakeView = {
        host,
        calls,
        repaint: () => {
          calls.repaint += 1;
        },
        refresh: () => {
          calls.refresh += 1;
        },
        setPinned: (pinned: boolean) => {
          calls.pinned.push(pinned);
        },
        dispose: () => {
          calls.disposed += 1;
          host.remove();
        },
      };

      views.push(view);
      return view;
    },
  });

  return { manager, views };
}

/** 造一个临时浮层（默认参数够用）。 */
function temporary(manager: ReturnType<typeof createFakeManager>['manager'], epochMs: number) {
  return manager.showTemporary({
    epochMs,
    pattern: 'YYYY-MM-DD HH:mm:ss',
    anchor: null,
    rect: new DOMRect(0, 0, 80, 18),
  });
}

describe('A · 多浮层模型（US4）', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    // 让 `pinnedAt` 有区分度（否则同毫秒固定的两个浮层无法判定谁「最早」）
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('双击新时间戳 MUST NOT 顶掉 / 关闭任何**已固定**的浮层（FR-040 / V18 / O18）', () => {
    const { manager, views } = createFakeManager();

    const first = temporary(manager, 1);
    manager.pin(first.id);

    const second = temporary(manager, 2);

    // 两个都在
    expect(manager.instances.map((item) => item.id)).toEqual([first.id, second.id]);
    // 已固定的那个**没被动过**
    expect(first.state.pinned).toBe(true);
    expect(views[0]!.calls.disposed).toBe(0);
    // 新来的那个是未固定的
    expect(second.state.pinned).toBe(false);
  });

  it('未固定的临时浮层 MUST 被新弹窗顶掉（FR-041 / V19 / O19）', () => {
    const { manager, views } = createFakeManager();

    const first = temporary(manager, 1);
    const second = temporary(manager, 2);

    expect(manager.instances).toHaveLength(1);
    expect(manager.instances[0]!.id).toBe(second.id);
    // 第一个被顶掉（销毁）
    expect(views[0]!.calls.disposed).toBe(1);
    expect(manager.instances.map((item) => item.id)).not.toContain(first.id);
  });

  it('固定到第 6 个时 MUST 移除**最早固定**的那个，并给可见提示（FR-047 / V20 / O20）', () => {
    const { manager, views } = createFakeManager();

    const pinned: string[] = [];
    for (let index = 0; index < MAX_PINNED_OVERLAYS; index += 1) {
      const instance = temporary(manager, index + 1);
      manager.pin(instance.id);
      pinned.push(instance.id);
      // 每固定一个就推进 1 秒 → `pinnedAt` 互不相同（淘汰顺序才确定）
      vi.advanceTimersByTime(1000);
    }

    expect(manager.instances.filter((item) => item.state.pinned)).toHaveLength(MAX_PINNED_OVERLAYS);

    // 第 6 个
    const sixth = temporary(manager, 99);
    manager.pin(sixth.id);

    const stillPinned = manager.instances.filter((item) => item.state.pinned);
    expect(stillPinned).toHaveLength(MAX_PINNED_OVERLAYS);
    // 最早固定的那个被移除了
    expect(stillPinned.map((item) => item.id)).not.toContain(pinned[0]);
    expect(manager.instances.map((item) => item.id)).not.toContain(pinned[0]);
    // 其余 5 个都还在
    expect(stillPinned.map((item) => item.id)).toEqual([...pinned.slice(1), sixth.id]);
    // 被移除的那个视图确实被销毁了
    expect(views[0]!.calls.disposed).toBe(1);

    // ⚠️ MUST NOT 静默移除 —— 必须有一句可见提示（英文）
    expect(sixth.state.notice?.text).toBe(PINNED_LIMIT_MESSAGE);
    // 提示带序号 → 同一条文案**再次**出现时也能重新触发显示
    expect(sixth.state.notice?.seq).toBeGreaterThan(0);
  });

  it('第二次溢出 MUST **再次**给出可见提示（同文案也要重新触发）', () => {
    const { manager } = createFakeManager();

    for (let index = 0; index < MAX_PINNED_OVERLAYS; index += 1) {
      const instance = temporary(manager, index + 1);
      manager.pin(instance.id);
      vi.advanceTimersByTime(1000);
    }

    // 第 6 个 → 提示
    const sixth = temporary(manager, 99);
    manager.pin(sixth.id);
    const firstNotice = sixth.state.notice;
    expect(firstNotice?.text).toBe(PINNED_LIMIT_MESSAGE);

    // 第 7 个 → 文案**完全一样**，但 MUST 再次触发显示（新的 seq）
    const seventh = temporary(manager, 100);
    manager.pin(seventh.id);
    expect(seventh.state.notice?.text).toBe(PINNED_LIMIT_MESSAGE);
    expect(seventh.state.notice?.seq).not.toBe(firstNotice?.seq);
  });

  it('取消固定 MUST 只影响它自己（FR-043 / V21 / O21）', () => {
    const { manager, views } = createFakeManager();

    const first = temporary(manager, 1);
    manager.pin(first.id);
    const second = temporary(manager, 2);
    manager.pin(second.id);

    manager.unpin(first.id);

    expect(first.state.pinned).toBe(false);
    expect(second.state.pinned).toBe(true);

    // 第一个：停表 → 再重新计满（true 然后 false）
    expect(views[0]!.calls.pinned).toEqual([true, false]);
    // 第二个：完全没被碰过
    expect(views[1]!.calls.pinned).toEqual([true]);
  });

  it('关闭 MUST 只影响它自己（FR-043 / O21）', () => {
    const { manager, views } = createFakeManager();

    const first = temporary(manager, 1);
    manager.pin(first.id);
    const second = temporary(manager, 2);

    manager.close(first.id);

    expect(manager.instances.map((item) => item.id)).toEqual([second.id]);
    expect(views[0]!.calls.disposed).toBe(1);
    expect(views[1]!.calls.disposed).toBe(0);
  });

  it('销毁**全部**浮层（站点被关停 / 扩展被禁用，FR-044 / V21 / O22）', () => {
    const { manager, views } = createFakeManager();

    temporary(manager, 1);
    temporary(manager, 2);
    manager.pin(manager.instances[0]!.id);

    manager.destroyAll();

    expect(manager.instances).toHaveLength(0);
    expect(manager.hosts).toHaveLength(0);
    for (const view of views) {
      expect(view.calls.disposed).toBe(1);
    }
  });

  it('时区列表变化 → 刷新**全部**浮层，格式仍按**创建时定格**（FR-045 / V22 / O23）', () => {
    const { manager, views } = createFakeManager();

    const first = temporary(manager, 1);
    // 固定第一个 —— 否则第二个临时浮层会把它顶掉（FR-041）
    manager.pin(first.id);

    const second = manager.showTemporary({
      epochMs: 2,
      pattern: 'MM/DD/YYYY',
      anchor: null,
      rect: new DOMRect(0, 0, 80, 18),
    });

    manager.refreshAll();

    expect(views[0]!.calls.refresh).toBe(1);
    expect(views[1]!.calls.refresh).toBe(1);
    // 格式**定格**在创建时 → 刷新不改变它
    expect(first.pattern).toBe('YYYY-MM-DD HH:mm:ss');
    expect(second.pattern).toBe('MM/DD/YYYY');
  });

  it('每个浮层 MUST 拥有**独立**的宿主（FR-042 / O21）', () => {
    const { manager } = createFakeManager();

    const first = temporary(manager, 1);
    manager.pin(first.id);
    temporary(manager, 2);

    const hosts = manager.hosts;
    expect(hosts).toHaveLength(2);
    expect(new Set(hosts).size).toBe(2);
    expect(hosts[0]!.id).not.toBe(hosts[1]!.id);
  });
});

/* ------------------------------------------------------------------ *
 * B · 接线层（真实内容脚本）
 * ------------------------------------------------------------------ */

/** 页面上的**全部**浮层宿主。 */
function overlayHosts(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[id^="timelens-root-"]'));
}

/** 点某个浮层上的「固定 / 取消固定」按钮。 */
function clickPin(host: HTMLElement): void {
  const button = host.shadowRoot?.querySelector<HTMLButtonElement>(
    '[aria-label="Pin overlay"], [aria-label="Unpin overlay"]',
  );
  expect(button).not.toBeNull();
  fireEvent.click(button as HTMLButtonElement);
}

/** 某个浮层里的时区行数。 */
function rowCount(host: HTMLElement): number {
  return host.shadowRoot?.querySelectorAll('[data-slot="overlay-row"]').length ?? 0;
}

/**
 * 某个浮层是否已固定。
 *
 * ⚠️ 判据 = 固定按钮的 `aria-pressed`（按钮自己的状态属性）——
 *   头部**不再有**「Pinned」文字标签（2026-12-30 用户拍板），
 *   固定状态由按钮自己表达。
 */
function isPinned(host: HTMLElement): boolean {
  const button = host.shadowRoot?.querySelector('[aria-pressed="true"]');
  return button !== null && button !== undefined;
}

/** 全部已注册的消息监听器（**跨用例累积**）。 */
const allMessageListeners: Array<(message: unknown) => void> = [];
/** 已注册的存储变更监听器。 */
const storageListeners: Array<
  (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void
> = [];

describe('B · 内容脚本接线（US4）', () => {
  let localStore: Map<string, unknown>;

  beforeEach(async () => {
    const env = setupContentScriptEnvironment({
      timezones: [{ id: 'Asia/Shanghai', displayName: 'China Standard Time', order: 0 }],
    });
    localStore = env.localStore;

    // 上下文「有效」—— 扩展被禁用时 id 会变成 undefined（FR-044）
    (chrome.runtime as { id?: string }).id = 'test-extension-id';

    // 捕获监听器 —— 便于手动触发「站点被关停」与「时区列表变化」
    vi.mocked(chrome.runtime.onMessage.addListener).mockImplementation((listener) => {
      allMessageListeners.push(listener as (message: unknown) => void);
    });
    vi.mocked(chrome.storage.onChanged.addListener).mockImplementation((listener) => {
      storageListeners.push(
        listener as (
          changes: Record<string, chrome.storage.StorageChange>,
          areaName: string,
        ) => void,
      );
    });

    vi.resetModules();
    await import('../../src/contents/timelens');
    await wait(30);
  });

  afterEach(async () => {
    // 停掉**所有**模块实例的探测器（上一个用例遗留的）→ 避免跨用例串扰
    for (const listener of allMessageListeners) {
      listener({ type: TL_MESSAGES.SITE_DISABLED, payload: {} });
    }
    await wait(10);
    for (const host of overlayHosts()) {
      host.remove();
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('多个浮层可以共存；双击新时间戳**不动**已固定的那个（FR-040 / SC-021）', async () => {
    selectAndDetect('1704700800');
    await wait(50);

    expect(overlayHosts()).toHaveLength(1);
    const first = overlayHosts()[0]!;
    expect(isPinned(first)).toBe(false);

    // 固定它
    clickPin(first);
    await wait(10);
    expect(isPinned(first)).toBe(true);

    // 双击**另一个**时间戳 → 新浮层出现，已固定的那个原封不动
    selectAndDetect('1704800800');
    await wait(50);

    const hosts = overlayHosts();
    expect(hosts).toHaveLength(2);
    // 第一个仍在、仍已固定
    expect(hosts[0]).toBe(first);
    expect(isPinned(hosts[0]!)).toBe(true);
    // 第二个是新的、未固定的
    expect(isPinned(hosts[1]!)).toBe(false);
    // 两个宿主的 id 不重复
    expect(hosts[0]!.id).not.toBe(hosts[1]!.id);
  });

  it('点第 2 个浮层 MUST NOT 被误判为「一次新选择」（SC-025）', async () => {
    selectAndDetect('1704700800');
    await wait(50);
    clickPin(overlayHosts()[0]!);
    await wait(10);

    selectAndDetect('1704800800');
    await wait(50);
    expect(overlayHosts()).toHaveLength(2);

    // 点第 2 个浮层里的按钮 → MUST NOT 冒出第 3 个浮层
    const second = overlayHosts()[1]!;
    const copyButton = second.shadowRoot?.querySelector<HTMLButtonElement>(
      '[aria-label="Copy this row"]',
    );
    expect(copyButton).not.toBeNull();
    fireEvent.click(copyButton as HTMLButtonElement);
    await wait(50);

    expect(overlayHosts()).toHaveLength(2);
  });

  it('固定到第 6 个时最早固定的那个被移除，并有**可见提示**（FR-047 / SC-022）', async () => {
    for (let index = 0; index < MAX_PINNED_OVERLAYS; index += 1) {
      selectAndDetect(`170470080${index}`);
      await wait(40);
      clickPin(overlayHosts()[overlayHosts().length - 1]!);
      await wait(10);
    }
    expect(overlayHosts()).toHaveLength(MAX_PINNED_OVERLAYS);

    // 第 6 个
    selectAndDetect('1704700999');
    await wait(40);
    const sixth = overlayHosts()[overlayHosts().length - 1]!;
    clickPin(sixth);
    await wait(20);

    const hosts = overlayHosts();
    expect(hosts).toHaveLength(MAX_PINNED_OVERLAYS);
    // 可见提示 MUST 存在，且是英文
    const notice = sixth.shadowRoot?.querySelector('[data-slot="overlay-notice"]');
    expect(notice).not.toBeNull();
    expect(notice?.textContent).toContain('Pinned limit reached');
  });

  it('站点被关停 → **全部**浮层一起消失（FR-044 / SC-023）', async () => {
    selectAndDetect('1704700800');
    await wait(50);
    clickPin(overlayHosts()[0]!);
    await wait(10);
    selectAndDetect('1704800800');
    await wait(50);

    expect(overlayHosts()).toHaveLength(2);

    const listener = allMessageListeners[allMessageListeners.length - 1];
    listener?.({ type: TL_MESSAGES.SITE_DISABLED, payload: {} });
    await wait(30);

    expect(overlayHosts()).toHaveLength(0);
    expect(getPopupHost()).toBeNull();
  });

  it('时区列表变化 → **全部**浮层都刷新（FR-045 / SC-023）', async () => {
    selectAndDetect('1704700800');
    await wait(50);
    clickPin(overlayHosts()[0]!);
    await wait(10);
    selectAndDetect('1704800800');
    await wait(50);

    expect(overlayHosts()).toHaveLength(2);
    for (const host of overlayHosts()) {
      expect(rowCount(host)).toBe(1);
    }

    // 时区列表从 1 条变成 2 条
    const next = [
      { id: 'Asia/Shanghai', displayName: 'China Standard Time', order: 0 },
      { id: 'America/New_York', displayName: 'Eastern Standard Time', order: 1 },
    ];
    localStore.set('settings.timezones', next);
    const listener = storageListeners[storageListeners.length - 1];
    listener?.({ 'settings.timezones': { newValue: next } }, 'local');
    await wait(50);

    for (const host of overlayHosts()) {
      expect(rowCount(host)).toBe(2);
    }
  });

  it('扩展被禁用 / 重载（上下文失效）→ **全部**浮层一起消失（FR-044 / O22）', async () => {
    selectAndDetect('1704700800');
    await wait(50);
    clickPin(overlayHosts()[0]!);
    await wait(10);
    selectAndDetect('1704800800');
    await wait(50);

    expect(overlayHosts()).toHaveLength(2);

    // Chrome 让内容脚本的上下文失效 → `chrome.runtime.id` 变成 undefined
    delete (chrome.runtime as { id?: string }).id;

    // 共享的 rAF 循环（只在有浮层存活时跑）会发现它并销毁全部浮层
    await wait(200);

    expect(overlayHosts()).toHaveLength(0);
  });

  it('在其中一个浮层上拖动 → **只有它**移动（FR-043 / O21）', async () => {
    selectAndDetect('1704700800');
    await wait(50);
    clickPin(overlayHosts()[0]!);
    await wait(10);
    selectAndDetect('1704800800');
    await wait(50);

    const hosts = overlayHosts();
    expect(hosts).toHaveLength(2);

    const first = hosts[0]!.shadowRoot?.querySelector('[data-slot="overlay-panel"]');
    const second = hosts[1]!.shadowRoot?.querySelector('[data-slot="overlay-panel"]');
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();

    // 初始位置（各自按**自己**的选区矩形定位）
    const secondBefore = (second as HTMLElement).style.transform;
    expect(secondBefore).not.toBe('');

    // 在第一个浮层的面板空白处按下并移动（超过 4px 阈值）
    act(() => {
      const down = new Event('pointerdown', { bubbles: true }) as PointerEvent;
      Object.assign(down, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
      first?.dispatchEvent(down);

      const move = new Event('pointermove', { bubbles: true }) as PointerEvent;
      Object.assign(move, { clientX: 60, clientY: 60, pointerId: 1 });
      first?.dispatchEvent(move);
    });

    // 第一个动了
    expect((first as HTMLElement).style.transform).not.toBe('');
    // 第二个一动不动（仍是它自己的初始位置）
    expect((second as HTMLElement).style.transform).toBe(secondBefore);
  });

  it('观察器与样式 MUST **共享**，不随浮层数量线性膨胀（FR-046 / SC-024）', async () => {
    // 「活着的」观察器数 = observe 次数 − disconnect 次数
    const observeSpy = vi.spyOn(MutationObserver.prototype, 'observe');
    const disconnectSpy = vi.spyOn(MutationObserver.prototype, 'disconnect');

    // 三个浮层共存 → 前两个必须**固定**（否则临时浮层会被顶掉，FR-041）
    selectAndDetect('1704700800');
    await wait(50);
    clickPin(overlayHosts()[0]!);
    await wait(10);

    selectAndDetect('1704800800');
    await wait(50);
    clickPin(overlayHosts()[overlayHosts().length - 1]!);
    await wait(10);

    selectAndDetect('1704900800');
    await wait(50);

    expect(overlayHosts()).toHaveLength(3);

    // ⚠️ 共享实现 → 活着的观察器只有 **2** 个（body + documentElement），
    //   而不是「每个浮层 2 个」
    const live = observeSpy.mock.calls.length - disconnectSpy.mock.calls.length;
    expect(live).toBeLessThanOrEqual(2);

    // 样式表也是**同一份** —— 多个影子根采用同一个 CSSStyleSheet
    const sheets = overlayHosts().map((host) => host.shadowRoot?.adoptedStyleSheets?.[0]);
    expect(sheets[0]).toBeDefined();
    expect(new Set(sheets).size).toBe(1);
  });
});
