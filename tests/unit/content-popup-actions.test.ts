import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startAutoDismiss } from '../../src/content/auto-dismiss';
import type { AutoDismissTarget } from '../../src/content/auto-dismiss';
import { buildCopyText, writeToClipboard } from '../../src/content/popup-actions';
import type { CopyableRow } from '../../src/content/popup-actions';

/**
 * 页面内浮层的「固定 / 复制」单测（tasks.md T021）。
 *
 * 覆盖 contracts/popup-actions.md §6 的**全部 7 条**（用例 1–7）。
 *
 * ⚠️ MUST NOT 依赖宿主环境的时区 —— 所有断言基于绝对毫秒值与字面文本。
 *
 * ⚠️ v0.5.0 起浮层改用 React（005 US3）：「复制」按钮的**接线**
 *   （点哪一行复制哪一行）由 `tests/unit/content-overlay-react.test.ts` 覆盖；
 *   本文件覆盖的是**与 React 无关**的固定状态机与剪贴板写入。
 *
 * ⚠️ 005 US4 起自动消失改成**共享**控制器（1 份 observer / 1 个 rAF），
 *   每个浮层通过 `add()` 拿到自己的句柄 —— 见 `src/content/auto-dismiss.ts`。
 */

/** jsdom 不实现 Clipboard API 与 execCommand —— 用替身注入。 */
function stubClipboard(writeText: unknown): void {
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
}

const PRIMARY_ROW: CopyableRow = {
  dateTimeText: '2024-01-08 12:00:00',
  offsetText: '+0800',
  timezoneId: 'Asia/Shanghai',
};

/** 构造一个最小可用的 auto-dismiss 目标集。 */
function makeAutoDismissTarget(overrides: Partial<AutoDismissTarget> = {}): AutoDismissTarget {
  // 宿主 MUST 挂在文档上 —— 否则 `host.isConnected` 恒为 false，会直接走
  // 「宿主被摘除」的关闭路径，掩盖住待验证的判定分支。
  const host = document.createElement('div');
  document.body.appendChild(host);

  return {
    host,
    anchor: null,
    initialRect: new DOMRect(0, 0, 0, 0),
    autoDismissMs: 5000,
    hasDragged: () => false,
    onDismiss: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  document.body.innerHTML = '';
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'],
  });
});

afterEach(() => {
  vi.useRealTimers();
});

/* ------------------------------------------------------------------ *
 * 用例 1–5：固定状态机
 * ------------------------------------------------------------------ */

describe('1. 控制器接口', () => {
  it('注册后拿到句柄，句柄暴露 setPinned / pinned / dispose', () => {
    const controller = startAutoDismiss();
    const handle = controller.add(makeAutoDismissTarget());

    expect(typeof handle.setPinned).toBe('function');
    expect(typeof handle.dispose).toBe('function');
    expect(handle.pinned).toBe(false);

    handle.setPinned(true);
    expect(handle.pinned).toBe(true);

    handle.setPinned(false);
    expect(handle.pinned).toBe(false);

    handle.dispose();
    controller.stop();
  });
});

describe('2. 固定后计时器到期不关闭', () => {
  it('setPinned(true) 后计时器到期不触发 onDismiss', () => {
    const onDismiss = vi.fn();
    const controller = startAutoDismiss();
    const handle = controller.add(makeAutoDismissTarget({ onDismiss }));

    handle.setPinned(true);
    vi.advanceTimersByTime(10000);

    expect(onDismiss).not.toHaveBeenCalled();

    handle.dispose();
    controller.stop();
  });

  it('对照组：未固定时计时器到期照常关闭', () => {
    const onDismiss = vi.fn();
    const controller = startAutoDismiss();
    const handle = controller.add(makeAutoDismissTarget({ onDismiss }));

    vi.advanceTimersByTime(5000);

    expect(onDismiss).toHaveBeenCalledTimes(1);

    handle.dispose();
    controller.stop();
  });
});

describe('3. 固定后锚点失效不关闭', () => {
  it('setPinned(true) 后锚点被移除不触发 onDismiss', async () => {
    const onDismiss = vi.fn();
    const anchor = document.createTextNode('1704700800');
    document.body.appendChild(anchor);

    const controller = startAutoDismiss();
    const handle = controller.add(makeAutoDismissTarget({ anchor, onDismiss }));

    handle.setPinned(true);
    anchor.remove();

    // 等待 MutationObserver 的微任务交付 + rAF 跑一轮
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(50);

    expect(onDismiss).not.toHaveBeenCalled();

    handle.dispose();
    controller.stop();
  });

  it('对照组：未固定时锚点被移除照常关闭', async () => {
    const onDismiss = vi.fn();
    const anchor = document.createTextNode('1704700800');
    document.body.appendChild(anchor);

    const controller = startAutoDismiss();
    const handle = controller.add(makeAutoDismissTarget({ anchor, onDismiss }));

    anchor.remove();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(50);

    expect(onDismiss).toHaveBeenCalledTimes(1);

    handle.dispose();
    controller.stop();
  });
});

describe('4. 固定后宿主被摘除仍关闭', () => {
  it('setPinned(true) 后宿主被页面摘除仍触发 onDismiss', async () => {
    const onDismiss = vi.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);

    const controller = startAutoDismiss();
    const handle = controller.add(makeAutoDismissTarget({ host, onDismiss }));

    handle.setPinned(true);
    host.remove();

    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(50);

    expect(onDismiss).toHaveBeenCalledTimes(1);

    handle.dispose();
    controller.stop();
  });
});

describe('5. 取消固定后重新启动完整计时器', () => {
  it('setPinned(false) 后重新计时完整 autoDismissMs', () => {
    const onDismiss = vi.fn();
    const controller = startAutoDismiss();
    const handle = controller.add(makeAutoDismissTarget({ onDismiss, autoDismissMs: 5000 }));

    vi.advanceTimersByTime(3000);
    handle.setPinned(true);
    vi.advanceTimersByTime(10000);
    expect(onDismiss).not.toHaveBeenCalled();

    // 取消固定 → 从此刻起重新计满 5 秒（不恢复剩余时间）
    handle.setPinned(false);
    vi.advanceTimersByTime(4999);
    expect(onDismiss).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);

    handle.dispose();
    controller.stop();
  });
});

describe('5b. 多浮层共享同一个控制器', () => {
  it('每个浮层有**自己的**计时器，互不影响（FR-043）', () => {
    const onDismissA = vi.fn();
    const onDismissB = vi.fn();
    const controller = startAutoDismiss();

    const handleA = controller.add(makeAutoDismissTarget({ onDismiss: onDismissA }));
    const handleB = controller.add(
      makeAutoDismissTarget({ onDismiss: onDismissB, autoDismissMs: 10000 }),
    );

    expect(controller.size).toBe(2);

    // 固定 A → A 的计时器停摆；B 不受影响
    handleA.setPinned(true);
    vi.advanceTimersByTime(5000);

    expect(onDismissA).not.toHaveBeenCalled();
    expect(onDismissB).not.toHaveBeenCalled();

    // B 到期 → 只有 B 关闭
    vi.advanceTimersByTime(5000);
    expect(onDismissA).not.toHaveBeenCalled();
    expect(onDismissB).toHaveBeenCalledTimes(1);

    handleA.dispose();
    handleB.dispose();
    controller.stop();
  });

  it('注销最后一个浮层后控制器归零（观察器 / rAF 随之释放）', () => {
    const controller = startAutoDismiss();
    const handle = controller.add(makeAutoDismissTarget());

    expect(controller.size).toBe(1);
    handle.dispose();
    expect(controller.size).toBe(0);

    controller.stop();
  });
});

/* ------------------------------------------------------------------ *
 * 用例 6–7：复制
 * ------------------------------------------------------------------ */

describe('6. 复制内容', () => {
  it('= 第一行的 dateTimeText + 空格 + offsetText + 空格 + timezoneId', () => {
    expect(buildCopyText(PRIMARY_ROW)).toBe('2024-01-08 12:00:00 +0800 Asia/Shanghai');
  });

  it('写入剪贴板的内容与该行完全一致', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);

    await writeToClipboard(buildCopyText(PRIMARY_ROW));

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('2024-01-08 12:00:00 +0800 Asia/Shanghai');
  });
});

describe('7. 剪贴板写入失败', () => {
  it('返回 false 且不抛异常', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('NotAllowedError'));
    stubClipboard(writeText);
    document.execCommand = vi.fn().mockReturnValue(false);

    await expect(writeToClipboard('任意文本')).resolves.toBe(false);
  });

  it('回退路径成功时返回 true，且临时 textarea 不残留于页面', async () => {
    stubClipboard(undefined);
    document.execCommand = vi.fn().mockReturnValue(true);

    await expect(writeToClipboard('任意文本')).resolves.toBe(true);
    expect(document.querySelectorAll('textarea')).toHaveLength(0);
  });
});
