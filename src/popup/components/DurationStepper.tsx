import { AUTO_DISMISS_STEP_MS, MAX_AUTO_DISMISS_MS, MIN_AUTO_DISMISS_MS } from '../../shared/constants';

interface Props {
  /** 当前时长（毫秒，已由存储层夹取到合法范围）。 */
  value: number;
  /** 提交新值时的回调（参数为毫秒）。 */
  onChange: (value: number) => void;
  /** 写入进行中：禁用交互。 */
  disabled?: boolean;
}

/** 毫秒 → 「N 秒」文本（整数秒不带小数，一位小数保留）。 */
function formatSeconds(ms: number): string {
  const seconds = ms / 1000;
  const text = Number.isInteger(seconds) ? String(seconds) : seconds.toFixed(1);
  return `${text} 秒`;
}

/**
 * 弹窗自动消失时长步进器 —— `[-] 5 秒 [+]`。
 *
 * 契约依据：contracts/popup-layout.md §3、spec.md FR-006、FR-014。
 *
 * - 范围 **3–10 秒**，步长 **500ms**，默认 **5 秒**。
 * - DOM 结构 MUST 为
 *   `.tl-stepper` > `button.tl-stepper-btn[aria-label="减少 0.5 秒"]`
 *   + `span.tl-stepper-value` + `button.tl-stepper-btn[aria-label="增加 0.5 秒"]`。
 * - 两个按钮 MUST 为 `type="button"`、MUST 带 `aria-label`（符号按钮对读屏器不可读）。
 * - 到达边界 MUST **禁用**对应按钮（**MUST NOT 隐藏** —— 隐藏会让布局跳动）。
 * - 每次点击 MUST **立即**写入（I-1：弹窗失焦即销毁，MUST NOT 依赖 `blur`），
 *   由上层回读存储后重新传入 `value`（I-3：显示真实生效值）。
 * - MUST NOT 保留数字输入框 —— 数字输入框在弹窗内会「失焦静默丢值」（research.md D2）。
 *
 * ⚠️ 步进器只产生合法值，因此 MUST NOT 依赖存储层的夹取逻辑；
 * 存储层的 `normalizeAutoDismissMs()` 作为防御性兜底仍然保留。
 */
export default function DurationStepper({ value, onChange, disabled = false }: Props) {
  const canDecrease = value > MIN_AUTO_DISMISS_MS;
  const canIncrease = value < MAX_AUTO_DISMISS_MS;

  const step = (delta: number): void => {
    const next = value + delta;
    // 双保险：即使上游传入越界值也不产生非法写入
    if (next < MIN_AUTO_DISMISS_MS || next > MAX_AUTO_DISMISS_MS) {
      return;
    }
    onChange(next);
  };

  return (
    <section className="tl-section">
      <h2 className="tl-section-title">自动消失时长</h2>
      <p className="tl-section-hint">范围 3–10 秒，步长 0.5 秒，默认 5 秒。</p>

      <div className="tl-stepper">
        <button
          type="button"
          className="tl-stepper-btn"
          aria-label="减少 0.5 秒"
          onClick={() => step(-AUTO_DISMISS_STEP_MS)}
          disabled={disabled || !canDecrease}
        >
          −
        </button>
        <span className="tl-stepper-value">{formatSeconds(value)}</span>
        <button
          type="button"
          className="tl-stepper-btn"
          aria-label="增加 0.5 秒"
          onClick={() => step(AUTO_DISMISS_STEP_MS)}
          disabled={disabled || !canIncrease}
        >
          +
        </button>
      </div>
    </section>
  );
}
