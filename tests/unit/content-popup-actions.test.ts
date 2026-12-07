import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startAutoDismiss } from '../../src/content/auto-dismiss';
import {
  buildCopyText,
  createPopupActions,
  writeToClipboard,
} from '../../src/content/popup-actions';
import type { CopyableRow } from '../../src/content/popup-actions';

/**
 * 页面内弹窗的「复制 / 固定」单测（tasks.md T021）。
 *
 * 覆盖 contracts/popup-actions.md §6 的**全部 7 条**（用例 1–7）。
 *
 * ⚠️ MUST NOT 依赖宿主环境的时区 —— 所有断言基于绝对毫秒值与字面文本。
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

/** 构造一个最小可用的 auto-dismiss 参数集。 */
function makeAutoDismissOptions(overrides: Partial<Parameters<typeof startAutoDismiss>[0]> = {}) {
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
  it('暴露 setPinned / pinned / stop', () => {
    const controller = startAutoDismiss(makeAutoDismissOptions());

    expect(typeof controller.setPinned).toBe('function');
    expect(typeof controller.stop).toBe('function');
    expect(controller.pinned).toBe(false);

    controller.setPinned(true);
    expect(controller.pinned).toBe(true);

    controller.setPinned(false);
    expect(controller.pinned).toBe(false);

    controller.stop();
  });
});

describe('2. 固定后计时器到期不关闭', () => {
  it('setPinned(true) 后计时器到期不触发 onDismiss', () => {
    const onDismiss = vi.fn();
    const controller = startAutoDismiss(makeAutoDismissOptions({ onDismiss }));

    controller.setPinned(true);
    vi.advanceTimersByTime(10000);

    expect(onDismiss).not.toHaveBeenCalled();

    controller.stop();
  });

  it('对照组：未固定时计时器到期照常关闭', () => {
    const onDismiss = vi.fn();
    const controller = startAutoDismiss(makeAutoDismissOptions({ onDismiss }));

    vi.advanceTimersByTime(5000);

    expect(onDismiss).toHaveBeenCalledTimes(1);

    controller.stop();
  });
});

describe('3. 固定后锚点失效不关闭', () => {
  it('setPinned(true) 后锚点被移除不触发 onDismiss', async () => {
    const onDismiss = vi.fn();
    const anchor = document.createTextNode('1704700800');
    document.body.appendChild(anchor);

    const controller = startAutoDismiss(makeAutoDismissOptions({ anchor, onDismiss }));

    controller.setPinned(true);
    anchor.remove();

    // 等待 MutationObserver 的微任务交付 + rAF 跑一轮
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(50);

    expect(onDismiss).not.toHaveBeenCalled();

    controller.stop();
  });

  it('对照组：未固定时锚点被移除照常关闭', async () => {
    const onDismiss = vi.fn();
    const anchor = document.createTextNode('1704700800');
    document.body.appendChild(anchor);

    const controller = startAutoDismiss(makeAutoDismissOptions({ anchor, onDismiss }));

    anchor.remove();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(50);

    expect(onDismiss).toHaveBeenCalledTimes(1);

    controller.stop();
  });
});

describe('4. 固定后宿主被摘除仍关闭', () => {
  it('setPinned(true) 后宿主被页面摘除仍触发 onDismiss', async () => {
    const onDismiss = vi.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);

    const controller = startAutoDismiss(makeAutoDismissOptions({ host, onDismiss }));

    controller.setPinned(true);
    host.remove();

    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(50);

    expect(onDismiss).toHaveBeenCalledTimes(1);

    controller.stop();
  });
});

describe('5. 取消固定后重新启动完整计时器', () => {
  it('setPinned(false) 后重新计时完整 autoDismissMs', () => {
    const onDismiss = vi.fn();
    const controller = startAutoDismiss(makeAutoDismissOptions({ onDismiss, autoDismissMs: 5000 }));

    vi.advanceTimersByTime(3000);
    controller.setPinned(true);
    vi.advanceTimersByTime(10000);
    expect(onDismiss).not.toHaveBeenCalled();

    // 取消固定 → 从此刻起重新计满 5 秒（不恢复剩余时间）
    controller.setPinned(false);
    vi.advanceTimersByTime(4999);
    expect(onDismiss).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);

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

  it('点击「复制」按钮写入的内容与首行完全一致', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);

    const container = document.createElement('div');
    document.body.appendChild(container);

    const controller = createPopupActions({
      container,
      getPrimaryRow: () => PRIMARY_ROW,
      isPinned: () => false,
      onPinnedChange: () => {},
      onClose: () => {},
    });

    const copyButton = container.querySelector<HTMLButtonElement>('[data-action="copy"]');
    expect(copyButton).not.toBeNull();
    copyButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText).toHaveBeenCalledWith('2024-01-08 12:00:00 +0800 Asia/Shanghai');

    controller.destroy();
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
