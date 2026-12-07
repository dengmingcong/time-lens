import { useEffect, useState } from 'react';
import { MAX_AUTO_DISMISS_MS, MIN_AUTO_DISMISS_MS } from '../../shared/constants';

interface Props {
  /** 当前时长（毫秒，已由存储层夹取到合法范围）。 */
  value: number;
  /** 提交新值时的回调（参数为毫秒；越界值由存储层夹取）。 */
  onChange: (value: number) => void;
  /** 写入进行中：禁用交互。 */
  disabled?: boolean;
}

/** 常用时长的快捷按钮（秒）。 */
const QUICK_SECONDS = [3, 5, 10];

/**
 * 弹窗自动消失时长选择器。
 *
 * 契约依据：spec.md FR-014、data-model.md §2.3。
 *
 * - 范围 **3–10 秒**，步长 **500ms**，默认 **5 秒**。
 * - 越界值（如 `0` / `99999`）在**存储层**被夹取到 `[3000, 10000]`
 *   （`src/shared/storage.ts` 的 `setAutoDismissMs`），本组件提交原始值后
 *   由上层回读夹取结果并显示 —— 因此输入越界值是**允许**的，且必然生效。
 * - 输入框在**失焦或回车**时提交（避免逐字符触发写入）。
 */
export default function AutoDismissPicker({ value, onChange, disabled = false }: Props) {
  const [draft, setDraft] = useState(String(value / 1000));

  // 外部值变化（例如存储层夹取后回读）→ 同步回输入框
  useEffect(() => {
    setDraft(String(value / 1000));
  }, [value]);

  const commit = (raw: string): void => {
    const parsed = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(parsed)) {
      // 无效输入 → 还原为当前生效值
      setDraft(String(value / 1000));
      return;
    }
    onChange(Math.round(parsed * 1000));
  };

  return (
    <section className="tl-section">
      <h2 className="tl-section-title">弹窗自动消失时长</h2>
      <p className="tl-section-hint">
        范围 3–10 秒，步长 0.5 秒，默认 5 秒。超出范围的值会被自动夹取到 3–10 秒内。
      </p>

      <div className="tl-duration">
        <input
          type="number"
          className="tl-input tl-input-number"
          min={MIN_AUTO_DISMISS_MS / 1000}
          max={MAX_AUTO_DISMISS_MS / 1000}
          step={0.5}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={(event) => commit(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              commit(event.currentTarget.value);
            }
          }}
          disabled={disabled}
          aria-label="自动消失时长（秒）"
        />
        <span className="tl-unit">秒</span>

        {QUICK_SECONDS.map((seconds) => (
          <button
            key={seconds}
            type="button"
            className="tl-button"
            onClick={() => {
              setDraft(String(seconds));
              onChange(seconds * 1000);
            }}
            disabled={disabled}
          >
            {seconds} 秒
          </button>
        ))}
      </div>

      <p className="tl-section-hint">当前生效：{value / 1000} 秒</p>
    </section>
  );
}
