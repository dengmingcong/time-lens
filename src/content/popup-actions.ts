/**
 * 弹窗操作按钮行：「复制」/「固定」/「关闭」。
 *
 * 契约：contracts/popup-actions.md §1–§4；决策依据：research.md D8–D10。
 *
 * 六条硬性约束：
 *
 * 1. **MUST NOT 声明 `clipboardWrite` 权限** —— FR-027：权限画像必须与 v0.1.0
 *    完全一致。剪贴板走 `navigator.clipboard` + `execCommand` 双路径。
 * 2. **MUST 在用户手势的同步调用栈内首次调用 `writeText`** —— Clipboard API
 *    需要瞬时用户激活，`await` 之后再调用会丢激活状态。因此点击处理器 MUST
 *    **同步**地一路调到 `navigator.clipboard.writeText(...)`。
 * 3. **回退路径 MUST 开启 ≤ 200ms 的检测器抑制窗口** —— 临时 `<textarea>` 的
 *    `select()` 会创建选区 → 触发宿主页的 `selectionchange` → 误触发识别。
 * 4. **按钮的 `pointerdown` MUST `stopPropagation()`** —— 否则会冒泡到面板的
 *    拖拽处理器，被 `setPointerCapture` 吞掉 click（Pointer Events 规范原文：
 *    取消 pointerdown 不影响 click 的派发，但捕获会重定向事件）。
 * 5. **反馈 MUST 在按钮内就地变更文案**，MUST NOT 新增 DOM 节点 —— 新增节点会
 *    造成布局跳动，也会让 DOM 变更观察误判（见契约 §2.4）。
 * 6. **MUST NOT 用 `alert()`** —— 阻塞页面 + 污染宿主页。
 */

/** 一行已渲染的显示数据（复制内容的来源）。 */
export interface CopyableRow {
  /** 按预设格式化后的本地时间。 */
  dateTimeText: string;
  /** UTC 偏移量，形如 `+0800`。 */
  offsetText: string;
  /** IANA 时区 ID。 */
  timezoneId: string;
}

/** 复制成功后按钮文案的复原时长（毫秒）。 */
const COPY_FEEDBACK_MS = 1500;
/** 复制失败后按钮文案的复原时长（毫秒）。 */
const COPY_FAILURE_FEEDBACK_MS = 2000;

/**
 * 检测器抑制窗口的长度（毫秒）。
 *
 * 只需覆盖 `execCommand('copy')` 触发的同步选区变更 + 其异步派发。
 * MUST NOT 过长 —— 窗口内用户**主动**双击时间戳也会被吞掉。
 */
export const DETECTOR_SUPPRESSION_MS = 200;

/**
 * 组合复制内容。
 *
 * MUST 与弹窗中**第一个（主）时区**的显示文本完全一致（FR-016）：
 * 「日期时间 + 空格 + UTC 偏移量 + 空格 + 时区 ID」。
 */
export function buildCopyText(row: CopyableRow): string {
  return `${row.dateTimeText} ${row.offsetText} ${row.timezoneId}`;
}

/** 剪贴板写入的附加钩子。 */
export interface WriteClipboardOptions {
  /**
   * 进入**回退路径**时调用（用于开启检测器抑制窗口）。
   *
   * MUST 在创建临时选区**之前**调用 —— 否则抑制窗口来不及覆盖选区变更。
   */
  onFallback?: () => void;
}

/**
 * 写入剪贴板。
 *
 * 主路径：`navigator.clipboard.writeText`（需安全上下文 + 用户手势）。
 * 回退路径：`document.execCommand('copy')` + 临时 `<textarea>`（HTTP 页面下
 * `navigator.clipboard` 为 `undefined`）。
 *
 * @returns 是否写入成功（**永不抛异常**）
 */
export async function writeToClipboard(
  text: string,
  options: WriteClipboardOptions = {},
): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      // ⚠️ MUST 在用户手势的同步调用栈内调用 —— 这里的 `await` 发生在调用之后
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 落到回退路径
    }
  }

  // 回退路径：先开启抑制窗口，再创建临时选区
  options.onFallback?.();

  let textarea: HTMLTextAreaElement | null = null;
  try {
    textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(textarea);
    textarea.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    // MUST 立即移除 —— MUST NOT 残留在第三方页面上
    textarea?.remove();
  }
}

/** 操作按钮行的配置。 */
export interface PopupActionsOptions {
  /** 按钮行的挂载容器（影子根内的 `.tl-panel`）。 */
  container: HTMLElement;
  /** 当前**已渲染**的首行（复制内容的来源）—— MUST NOT 重新计算。 */
  getPrimaryRow: () => CopyableRow | null;
  /** 当前固定状态（用于「固定」按钮的文案与高亮）。 */
  isPinned: () => boolean;
  /** 固定状态变化时的回调。 */
  onPinnedChange: (pinned: boolean) => void;
  /** 「关闭」按钮的回调。 */
  onClose: () => void;
  /** 开启检测器抑制窗口（回退路径专用）。 */
  onSuppressDetection?: (durationMs: number) => void;
}

/** 操作按钮行的控制器。 */
export interface PopupActionsController {
  /** 按钮行元素（`.tl-actions`）—— 重新渲染时 MUST 保持在各时区行之后。 */
  readonly element: HTMLElement;
  /** 执行一次复制（供测试与复用）。 */
  copy(): Promise<boolean>;
  /** 解绑全部监听。 */
  destroy(): void;
}

/** 创建一个操作按钮。 */
function createActionButton(action: string, label: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'tl-action';
  button.setAttribute('data-action', action);
  button.textContent = label;
  button.dataset.defaultLabel = label;
  return button;
}

/**
 * 渲染操作按钮行并接管交互。
 */
export function createPopupActions(options: PopupActionsOptions): PopupActionsController {
  const element = document.createElement('div');
  element.className = 'tl-actions';

  const copyButton = createActionButton('copy', 'Copy');
  // 失败反馈 MUST 用 `aria-live` 播报 —— 复用现有节点，MUST NOT 新增 DOM 节点
  copyButton.setAttribute('aria-live', 'polite');
  const pinButton = createActionButton('pin', 'Pin');
  const closeButton = createActionButton('close', 'Close');

  element.append(copyButton, pinButton, closeButton);
  options.container.appendChild(element);

  /** 「固定」按钮的文案与高亮跟随实际固定状态。 */
  const syncPinButton = (): void => {
    const pinned = options.isPinned();
    pinButton.textContent = pinned ? 'Unpin' : 'Pin';
    pinButton.dataset.defaultLabel = pinButton.textContent;
    pinButton.setAttribute('data-active', pinned ? 'true' : 'false');
  };
  syncPinButton();

  // 拖拽冲突：按钮的 pointerdown MUST 阻止冒泡到面板的拖拽处理器
  for (const button of element.querySelectorAll('button')) {
    button.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
    });
  }

  let feedbackTimer = 0;

  /** 在按钮内就地变更文案（不新增 DOM 节点），到期复原。 */
  const setFeedback = (button: HTMLButtonElement, text: string, durationMs: number): void => {
    const original = button.dataset.defaultLabel ?? button.textContent ?? '';
    button.textContent = text;
    window.clearTimeout(feedbackTimer);
    feedbackTimer = window.setTimeout(() => {
      button.textContent = original;
    }, durationMs);
  };

  /** 复制当前弹窗的首行内容。 */
  const copy = async (): Promise<boolean> => {
    const row = options.getPrimaryRow();
    if (!row) {
      setFeedback(copyButton, 'Copy failed', COPY_FAILURE_FEEDBACK_MS);
      return false;
    }

    const ok = await writeToClipboard(buildCopyText(row), {
      onFallback: () => options.onSuppressDetection?.(DETECTOR_SUPPRESSION_MS),
    });

    setFeedback(
      copyButton,
      ok ? 'Copied' : 'Copy failed',
      ok ? COPY_FEEDBACK_MS : COPY_FAILURE_FEEDBACK_MS,
    );
    return ok;
  };

  /** 事件委托：按 `data-action` 分发。 */
  const onClick = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    const action = target.closest('[data-action]')?.getAttribute('data-action');
    switch (action) {
      case 'copy':
        void copy();
        break;
      case 'pin': {
        const next = !options.isPinned();
        options.onPinnedChange(next);
        syncPinButton();
        break;
      }
      case 'close':
        options.onClose();
        break;
      default:
        break;
    }
  };

  element.addEventListener('click', onClick);

  return {
    element,
    copy,
    destroy(): void {
      window.clearTimeout(feedbackTimer);
      element.removeEventListener('click', onClick);
    },
  };
}
