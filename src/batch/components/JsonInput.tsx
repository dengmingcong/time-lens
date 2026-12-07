import { MAX_PASTE_LENGTH } from '../../lib/jmespath-batch';

/**
 * JSON 粘贴区。
 *
 * 契约：contracts/batch-conversion.md §8（D7 的体积上限保护）。
 *
 * 两条硬性约束：
 * - **MUST NOT 用 `alert()`** —— 体积超限提示 MUST 内联呈现（阻塞 + 污染宿主）。
 * - 上限常量 MUST 复用 `src/lib/jmespath-batch.ts` 的 `MAX_PASTE_LENGTH`
 *   —— 界面与纯逻辑层共用同一个判据，避免两处漂移。
 */

interface Props {
  /** 当前的 JSON 文本。 */
  value: string;
  /** 文本变化时的回调。 */
  onChange: (value: string) => void;
}

/** 把码元数量格式化为易读的体积文本。 */
function formatSize(length: number): string {
  if (length < 1024) {
    return `${length} 字节`;
  }
  if (length < 1024 * 1024) {
    return `${(length / 1024).toFixed(1)} KB`;
  }
  return `${(length / (1024 * 1024)).toFixed(2)} MB`;
}

export default function JsonInput({ value, onChange }: Props) {
  const tooLarge = value.length > MAX_PASTE_LENGTH;

  return (
    <div className="tl-batch-field">
      <label className="tl-batch-label" htmlFor="tl-batch-json">
        JSON 内容
      </label>
      <textarea
        id="tl-batch-json"
        className="tl-batch-textarea"
        value={value}
        spellCheck={false}
        placeholder='粘贴 JSON 文本，例如 {"events":[{"time":1704700800}]}'
        onChange={(event) => onChange(event.target.value)}
      />
      <p className="tl-batch-hint">上限 5 MB，当前 {formatSize(value.length)}。</p>
      {tooLarge ? (
        <p className="tl-batch-inline-error" role="alert">
          粘贴内容过大（上限 5 MB），请精简后再试
        </p>
      ) : null}
    </div>
  );
}
