import { FORMAT_PRESETS } from '../../lib/format-catalog';
import type { DateTimeFormatId } from '../../shared/types';

interface Props {
  /** 当前选中的格式预设 ID。 */
  value: DateTimeFormatId;
  /** 选中时的回调。 */
  onChange: (value: DateTimeFormatId) => void;
  /** 写入进行中：禁用交互。 */
  disabled?: boolean;
}

/**
 * 日期时间格式预设选择器。
 *
 * 契约依据：spec.md US5 场景 1/2、FR-003-1、FR-003-3、data-model.md §2.2。
 *
 * - 渲染 `FORMAT_PRESETS` 的 **4 个固定预设**，每项显示中文标签、格式串
 *   （`pattern`）与**完整显示示例**（`sample`，含偏移量与时区 ID）。
 * - **MUST NOT 提供自定义格式串输入框**（章程附加约束 + spec 排除范围）。
 * - 默认值为 `iso`（`YYYY-MM-DD HH:mm:ss`），未配置过的新用户即用此格式。
 */
export default function FormatPicker({ value, onChange, disabled = false }: Props) {
  return (
    <section className="tl-section">
      <h2 className="tl-section-title">日期时间格式</h2>
      <p className="tl-section-hint">均附带 UTC 偏移量与时区 ID</p>

      <ul className="tl-format-list">
        {FORMAT_PRESETS.map((preset) => {
          const checked = preset.id === value;
          return (
            <li key={preset.id}>
              <label className={`tl-format-option${checked ? ' tl-format-on' : ''}`}>
                <input
                  type="radio"
                  name="tl-date-time-format"
                  value={preset.id}
                  checked={checked}
                  onChange={() => onChange(preset.id)}
                  disabled={disabled}
                />
                <span className="tl-format-body">
                  <span className="tl-format-head">
                    <span className="tl-format-label">{preset.label}</span>
                    <span className="tl-format-pattern">{preset.pattern}</span>
                  </span>
                  <span className="tl-format-sample">{preset.sample}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
