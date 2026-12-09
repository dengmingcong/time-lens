/**
 * JMESPath 表达式输入框 + 执行按钮。
 *
 * 契约：contracts/batch-conversion.md §8。
 *
 * 说明：
 * - 语法提示用 `placeholder` 呈现，**MUST NOT** 用 `alert()`。
 * - 「执行」按钮为 `type="button"`，MUST NOT 触发表单提交。
 * - 表达式为空时禁用执行按钮（空表达式不是合法 JMESPath）。
 */

interface Props {
  /** 当前的表达式。 */
  value: string;
  /** 表达式变化时的回调。 */
  onChange: (value: string) => void;
  /** 点击「执行」时的回调。 */
  onRun: () => void;
  /** 执行中：禁用交互。 */
  busy?: boolean;
}

export default function ExpressionInput({ value, onChange, onRun, busy = false }: Props) {
  const trimmed = value.trim();

  return (
    <div className="tl-batch-field">
      <label className="tl-batch-label" htmlFor="tl-batch-expression">
        JMESPath 表达式
      </label>
      <div className="tl-batch-expression-row">
        <input
          id="tl-batch-expression"
          className="tl-batch-input"
          type="text"
          value={value}
          spellCheck={false}
          autoComplete="off"
          placeholder="例如 events[*].time"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && trimmed.length > 0 && !busy) {
              event.preventDefault();
              onRun();
            }
          }}
        />
        <button
          type="button"
          className="tl-batch-button tl-batch-button-primary"
          onClick={onRun}
          disabled={busy || trimmed.length === 0}
        >
          {busy ? '执行中…' : '执行'}
        </button>
      </div>
      <p className="tl-batch-hint">
        使用 JMESPath 语法（如 events[*].time），不支持 JSONPath（如 $.events[*].time）。
      </p>
    </div>
  );
}
