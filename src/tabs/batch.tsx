import '../style.css';

import { useEffect, useMemo, useState } from 'react';

import { extractTimestamps, normalizeTimestampValues, parseJsonInput } from '../lib/jmespath-batch';
import type { BatchError, BatchOutcome } from '../lib/jmespath-batch';
import { formatDateTime, formatUtcOffset } from '../lib/datetime-format';
import { formatTimezoneLabel } from '../lib/timezone-format';
import { getDateTimeFormats } from '../shared/format-storage';
import { getTimezones } from '../shared/storage';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';

/**
 * 批量转换页 —— Plasmo 标签页约定（`src/tabs/batch.tsx`）。
 *
 * 四条硬性约束：
 *
 * 1. **会话状态仅存于 React 组件内存** —— MUST NOT 写入 `chrome.storage` /
 *    `localStorage` / `sessionStorage`。用户粘贴的 JSON 可能含接口响应与日志片段，
 *    不得落盘。切换标签页时页面不卸载 → 内容自然保留（FR-002）；关闭标签页即清空。
 * 2. **显示格式与时区列表在执行转换时定格** —— 用户改设置后 MUST NOT 强制刷新
 *    已显示的结果，但下一次执行 MUST 使用最新配置。
 * 3. **失败 MUST 内联呈现** —— MUST NOT 用 `alert()` / `confirm()`。
 * 4. `src/lib/jmespath-batch.ts` 的解析与提取规则 MUST NOT 变化。
 */

/** 每页展示的时间戳条数。 */
const PAGE_SIZE = 200;

/** 执行转换时定格的配置快照。 */
interface RenderConfig {
  timezones: { id: string }[];
  pattern: string;
}

/** 一个时间戳及其归一化后的毫秒值。 */
interface BatchTimestamp {
  /** 原始时间戳值（用户在 JSON 里看到的那个数）。 */
  rawValue: number;
  /** 归一化后的 Unix 毫秒。 */
  epochMs: number;
}

/** 一次成功转换的结果。 */
interface BatchResult {
  timestamps: BatchTimestamp[];
  /** 因非数字类型被跳过的条目数。 */
  typeSkipped: number;
  /** 因不是合法时间戳而被跳过的条目数。 */
  valueSkipped: number;
  outcome: BatchOutcome;
}

export default function BatchPage(): React.JSX.Element {
  const [jsonText, setJsonText] = useState('');
  const [expression, setExpression] = useState('');
  const [result, setResult] = useState<BatchResult | null>(null);
  const [error, setError] = useState<BatchError | null>(null);
  const [busy, setBusy] = useState(false);
  const [config, setConfig] = useState<RenderConfig>({
    timezones: [],
    pattern: 'YYYY-MM-DD HH:mm:ss',
  });
  const [page, setPage] = useState(0);

  /** 读取当前配置（时区列表 + 显示格式）。 */
  const readConfig = async (): Promise<RenderConfig> => {
    const [timezones, formats] = await Promise.all([getTimezones(), getDateTimeFormats()]);
    return { timezones, pattern: formats[0]?.pattern ?? 'YYYY-MM-DD HH:mm:ss' };
  };

  useEffect(() => {
    // 首屏就把配置读进来，让「未配置时区」的提示与实际一致
    void (async () => {
      setConfig(await readConfig());
    })();
  }, []);

  /** 执行一次批量转换（管线：解析 → 提取 → 归一化）。 */
  const run = async (): Promise<void> => {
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
      setPage(0);
    } finally {
      setBusy(false);
    }
  };

  const timezones = useMemo(
    () =>
      config.timezones.length > 0
        ? config.timezones.map((item) => item.id)
        : [Intl.DateTimeFormat().resolvedOptions().timeZone],
    [config.timezones],
  );

  const totalPages = result ? Math.max(1, Math.ceil(result.timestamps.length / PAGE_SIZE)) : 1;
  const visible = result ? result.timestamps.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE) : [];

  return (
    <div className="mx-auto flex min-h-screen max-w-4xl flex-col gap-4 bg-muted p-6 text-foreground">
      <header className="flex flex-col gap-1">
        <h1 className="text-lg font-semibold">Time Lens — Batch conversion</h1>
        <p className="text-sm text-muted-foreground">
          Paste JSON, provide one JMESPath expression, and see every timestamp converted to the
          local time of each time zone you follow.
        </p>
        <p className="text-xs text-muted-foreground">
          The session is kept in this tab only and is cleared when you close it.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Input</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <textarea
            value={jsonText}
            spellCheck={false}
            placeholder='{"events":[{"time":1704700800}]}'
            aria-label="JSON input"
            className="min-h-[160px] w-full resize-y rounded-lg border border-input bg-background p-3 font-mono text-sm shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onChange={(event) => setJsonText(event.target.value)}
          />

          <div className="flex items-center gap-2">
            <Input
              value={expression}
              spellCheck={false}
              placeholder="events[*].time"
              aria-label="JMESPath expression"
              className="h-8 flex-1 font-mono"
              onChange={(event) => setExpression(event.target.value)}
            />
            <Button
              type="button"
              size="sm"
              className="h-8"
              disabled={busy}
              onClick={() => void run()}
            >
              Convert
            </Button>
          </div>

          {error ? (
            <Alert variant="destructive">
              <AlertDescription className="text-xs">{error.message}</AlertDescription>
            </Alert>
          ) : null}

          {result ? (
            <p className="text-xs text-muted-foreground">
              {result.outcome === 'not-found'
                ? 'The expression did not match any field.'
                : result.outcome === 'empty'
                  ? 'The expression matched a field, but the result was empty.'
                  : `Converted ${result.timestamps.length} timestamp${result.timestamps.length === 1 ? '' : 's'}.`}
              {result.typeSkipped > 0
                ? ` · Skipped ${result.typeSkipped} non-numeric entries.`
                : ''}
              {result.valueSkipped > 0
                ? ` · Skipped ${result.valueSkipped} non-timestamp values.`
                : ''}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {result && result.outcome === 'matched' ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">
              Results
              {totalPages > 1 ? (
                <span className="ml-2 font-normal text-muted-foreground">
                  Page {page + 1} / {totalPages} · {result.timestamps.length} timestamps
                </span>
              ) : null}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    <th className="px-3 py-2 font-medium">Timestamp</th>
                    {timezones.map((timezoneId) => (
                      <th key={timezoneId} className="px-3 py-2 font-medium">
                        {formatTimezoneLabel(
                          result.timestamps[0]?.epochMs ?? Date.now(),
                          timezoneId,
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((item) => (
                    <tr key={`${item.rawValue}`} className="border-b border-border last:border-0">
                      <td className="px-3 py-2 font-mono tabular-nums">{item.rawValue}</td>
                      {timezones.map((timezoneId) => (
                        <td
                          key={timezoneId}
                          className="px-3 py-2 font-mono tabular-nums text-muted-foreground"
                        >
                          {formatDateTime(item.epochMs, timezoneId, config.pattern)}{' '}
                          {formatUtcOffset(item.epochMs, timezoneId)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 ? (
              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8"
                  disabled={page === 0}
                  onClick={() => setPage((current) => Math.max(0, current - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8"
                  disabled={page >= totalPages - 1}
                  onClick={() => setPage((current) => Math.min(totalPages - 1, current + 1))}
                >
                  Next
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
