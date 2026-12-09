import { useCallback, useEffect, useState } from 'react';
import { extractTimestamps, normalizeTimestampValues, parseJsonInput } from '../lib/jmespath-batch';
import type { BatchError, BatchOutcome } from '../lib/jmespath-batch';
import { getDateTimeFormat, getTimezones } from '../shared/storage';
import type { DateTimeFormatId } from '../shared/types';
import ErrorNotice from './components/ErrorNotice';
import ExpressionInput from './components/ExpressionInput';
import JsonInput from './components/JsonInput';
import ResultList from './components/ResultList';
import type { BatchTimestamp } from './components/ResultList';

/**
 * 批量转换页。
 *
 * 契约：contracts/batch-conversion.md §8；决策依据：research.md D3–D7。
 *
 * 三条硬性约束：
 *
 * 1. **会话状态仅存于 React 组件内存** —— MUST NOT 写入 `chrome.storage` /
 *    `localStorage` / `sessionStorage`（FR-028）。用户粘贴的 JSON 可能含接口
 *    响应与日志片段，不得落盘。切换标签页时页面不卸载 → 内容自然保留（FR-002）；
 *    关闭标签页即清空 —— 界面 MUST 明确告知这一点。
 * 2. **显示格式与时区列表在执行转换时定格** —— 用户改设置后 MUST NOT 强制刷新
 *    已显示的结果，但下一次执行 MUST 使用最新配置（contracts/batch-conversion.md §8）。
 * 3. **失败 MUST 内联呈现** —— MUST NOT 用 `alert()`。
 */

/** 执行转换时定格的配置快照。 */
interface RenderConfig {
  timezones: { id: string }[];
  formatId: DateTimeFormatId;
}

/** 一次成功转换的结果。 */
interface BatchResult {
  timestamps: BatchTimestamp[];
  /** 因非数字类型被跳过的条目数（FR-011）。 */
  typeSkipped: number;
  /** 因不是合法时间戳而被跳过的条目数。 */
  valueSkipped: number;
  outcome: BatchOutcome;
}

export default function App() {
  const [jsonText, setJsonText] = useState('');
  const [expression, setExpression] = useState('');
  const [result, setResult] = useState<BatchResult | null>(null);
  const [error, setError] = useState<BatchError | null>(null);
  const [busy, setBusy] = useState(false);
  const [config, setConfig] = useState<RenderConfig>({ timezones: [], formatId: 'iso' });

  /**
   * 读取当前配置（时区列表 + 显示格式）。
   *
   * 只在**执行转换前**读取一次 —— 执行后的结果不随后续的设置变更而改变。
   */
  const readConfig = useCallback(async (): Promise<RenderConfig> => {
    const [timezones, formatId] = await Promise.all([getTimezones(), getDateTimeFormat()]);
    return { timezones, formatId };
  }, []);

  useEffect(() => {
    // 首屏就把配置读进来，让「未配置时区」的提示与实际一致
    void (async () => {
      setConfig(await readConfig());
    })();
  }, [readConfig]);

  /**
   * 执行一次批量转换。
   *
   * 管线（contracts/batch-conversion.md §3）：解析 → 提取 → 归一化。
   */
  const run = useCallback(async (): Promise<void> => {
    setBusy(true);
    setError(null);

    try {
      const parsed = parseJsonInput(jsonText);
      if (!parsed.ok) {
        setError(parsed.error);
        setResult(null);
        return;
      }

      const extracted = extractTimestamps(parsed.data, expression);
      if (!extracted.ok) {
        setError(extracted.error);
        setResult(null);
        return;
      }

      const { values, skippedCount, outcome } = extracted.extraction;

      // 逐值归一化：保留「原始值 ↔ 归一化毫秒」的对应关系，
      // 让结果列表能显示用户在 JSON 里看到的那个数（复用同一个判定实现）。
      const timestamps: BatchTimestamp[] = [];
      let valueSkipped = 0;
      for (const rawValue of values) {
        const single = normalizeTimestampValues([rawValue]);
        const epochMs = single.normalized[0];
        if (epochMs === undefined) {
          valueSkipped += 1;
          continue;
        }
        timestamps.push({ rawValue, epochMs });
      }

      const snapshot = await readConfig();
      setConfig(snapshot);
      setResult({ timestamps, typeSkipped: skippedCount, valueSkipped, outcome });
    } finally {
      setBusy(false);
    }
  }, [jsonText, expression, readConfig]);

  const handleRun = (): void => {
    void run();
  };

  return (
    <div className="tl-page">
      <header className="tl-header">
        <h1 className="tl-title">TimeLens 批量转换</h1>
        <p className="tl-subtitle">
          粘贴 JSON，输出一条 JMESPath 表达式，一次性查看全部时间戳在各时区下的本地时间。
        </p>
        <p className="tl-batch-notice">会话仅保留在当前标签页，关闭后清空。</p>
      </header>

      <section className="tl-batch-panel">
        <JsonInput value={jsonText} onChange={setJsonText} />
        <ExpressionInput
          value={expression}
          onChange={setExpression}
          onRun={handleRun}
          busy={busy}
        />

        <ErrorNotice error={error} />

        {result ? (
          <p className="tl-batch-summary">
            {result.outcome === 'not-found'
              ? '表达式未匹配到任何字段'
              : result.outcome === 'empty'
                ? '匹配到字段，但结果为空'
                : `已转换 ${result.timestamps.length} 个时间戳`}
            {result.typeSkipped > 0 ? ` · 跳过 ${result.typeSkipped} 条非数字条目` : ''}
            {result.valueSkipped > 0 ? ` · 跳过 ${result.valueSkipped} 条非时间戳数值` : ''}
          </p>
        ) : null}
      </section>

      {result && result.outcome === 'matched' ? (
        <ResultList
          timestamps={result.timestamps}
          timezones={config.timezones}
          formatId={config.formatId}
        />
      ) : null}
    </div>
  );
}
