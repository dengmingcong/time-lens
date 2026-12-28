/**
 * 浮层的**剪贴板**（复制按钮的 UI 已下沉到 React 组件，见 `src/content/overlay/`）。
 *
 * 契约：contracts/popup-actions.md §2.2；决策依据：research.md D8–D10。
 *
 * 五条硬性约束：
 *
 * 1. **MUST NOT 声明 `clipboardWrite` 权限** —— FR-027：权限画像必须与 v0.1.0
 *    完全一致。剪贴板走 `navigator.clipboard` + `execCommand` 双路径。
 * 2. **MUST 在用户手势的同步调用栈内首次调用 `writeText`** —— Clipboard API
 *    需要瞬时用户激活，`await` 之后再调用会丢激活状态。因此点击处理器 MUST
 *    **同步**地一路调到 `navigator.clipboard.writeText(...)`。
 * 3. 回退路径 MUST 开启 ≤ 200ms 的检测器抑制窗口 —— 临时 `<textarea>` 的
 *    `select()` 会创建选区 → 触发宿主页的 `selectionchange` → 误触发识别。
 * 4. MUST NOT 用 `alert()` —— 阻塞页面 + 污染宿主页。
 * 5. 复制内容 MUST 取自**被点的这一行**（FR-031 / O16）—— 传进来的是哪一行，
 *    就复制哪一行。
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
 * MUST 与**该行**在浮层里显示的文本完全一致（FR-031 / O16）：
 * 「日期时间 + 空格 + UTC 偏移量 + 空格 + 时区 ID」。
 *
 * ⚠️ v0.4.0 时复制的是**第一个（主）时区**的行；v0.5.0 起复制按钮在**每一行**，
 *   复制的是**被点的那一行**。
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
