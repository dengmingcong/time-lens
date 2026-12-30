import '../style.css';

import { useEffect, useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';

import { extractTimestamps, normalizeTimestampValues, parseJsonInput } from '../lib/json-extract';
import type { ExtractError, ExtractOutcome } from '../lib/json-extract';
import { formatDateTime, formatUtcOffset } from '../lib/datetime-format';
import { formatTimezoneLabel } from '../lib/timezone-format';
import { getDateTimeFormats } from '../shared/format-storage';
import { getTimezones } from '../shared/storage';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { InputGroup, InputGroupAddon, InputGroupInput } from '../components/ui/input-group';
import { Separator } from '../components/ui/separator';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui/table';
import { Textarea } from '../components/ui/textarea';

/**
 * JSON 提取页 —— Plasmo 标签页约定（`src/tabs/json.tsx`）。
 *
 * 契约：specs/005-brand-refresh/contracts/json-page.md §2。
 *
 * 四条硬性约束：
 *
 * 1. **会话状态仅存于 React 组件内存** —— MUST NOT 写入 `chrome.storage` /
 *    `localStorage` / `sessionStorage`。用户粘贴的 JSON 可能含接口响应与日志片段，
 *    不得落盘。切换标签页时页面不卸载 → 内容自然保留（FR-002）；关闭标签页即清空。
 * 2. **显示格式与时区列表在执行转换时定格** —— 用户改设置后 MUST NOT 强制刷新
 *    已显示的结果，但下一次执行 MUST 使用最新配置。
 * 3. **失败 MUST 内联呈现** —— MUST NOT 用 `alert()` / `confirm()`，
 *    且 MUST **不清空**已粘贴的 JSON。
 * 4. `src/lib/json-extract.ts` 的解析与提取规则 MUST NOT 变化（引擎是 JMESPath）。
 *
 * 组件（FR-055 / J4）：`Textarea` / `InputGroup` / `Alert` / `Badge` /
 * `Separator` / `Table` —— MUST NOT 出现裸 `<textarea>` / 裸 `<table>`。
 */

/** 每页展示的时间戳条数。 */
const PAGE_SIZE = 200;

/** 复制成功后的反馈时长（与弹窗时区行一致）。 */
const COPY_FEEDBACK_MS = 2000;

/** 执行转换时定格的配置快照。 */
interface RenderConfig {
  timezones: { id: string }[];
  pattern: string;
}

/** 一个时间戳及其归一化后的毫秒值。 */
interface ExtractedTimestamp {
  /** 原始时间戳值（用户在 JSON 里看到的那个数）。 */
  rawValue: number;
  /** 归一化后的 Unix 毫秒。 */
  epochMs: number;
}

/** 一次成功提取的结果。 */
interface ExtractResult {
  timestamps: ExtractedTimestamp[];
  /** 因非数字类型被跳过的条目数。 */
  typeSkipped: number;
  /** 因不是合法时间戳而被跳过的条目数。 */
  valueSkipped: number;
  outcome: ExtractOutcome;
}

/**
 * 结果表一行的**复制文本**（FR-056 / J8）。
 *
 * MUST 等于**该行显示的文本** —— 原始时间戳 + 每个时区单元格里显示的内容，
 * 用制表符分隔（粘进表格软件时正好一列一个时区）。
 */
function buildRowCopyText(item: ExtractedTimestamp, timezones: string[], pattern: string): string {
  const cells = timezones.map((timezoneId) => {
    const dateTimeText = formatDateTime(item.epochMs, timezoneId, pattern);
    const offsetText = formatUtcOffset(item.epochMs, timezoneId);
    return `${dateTimeText} ${offsetText}`;
  });

  return [String(item.rawValue), ...cells].join('\t');
}

export default function JsonPage(): React.JSX.Element {
  const [jsonText, setJsonText] = useState('');
  const [expression, setExpression] = useState('');
  const [result, setResult] = useState<ExtractResult | null>(null);
  const [error, setError] = useState<ExtractError | null>(null);
  const [busy, setBusy] = useState(false);
  const [config, setConfig] = useState<RenderConfig>({
    timezones: [],
    pattern: 'YYYY-MM-DD HH:mm:ss',
  });
  const [page, setPage] = useState(0);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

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

  /** 执行一次提取（管线：解析 → 提取 → 归一化）。 */
  const run = async (): Promise<void> => {
    setBusy(true);
    setError(null);

    try {
      const parsed = parseJsonInput(jsonText);
      if (!parsed.ok) {
        // ⚠️ 失败时 MUST NOT 清空已粘贴的 JSON（契约 J19）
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

      const timestamps: ExtractedTimestamp[] = [];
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

  /** 复制某一行 —— 复制的是**该行显示的文本**（FR-056 / J8）。 */
  const handleCopy = (item: ExtractedTimestamp): void => {
    const text = buildRowCopyText(item, timezones, config.pattern);
    void (async () => {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedKey(String(item.rawValue));
        window.setTimeout(() => setCopiedKey(null), COPY_FEEDBACK_MS);
      } catch (cause) {
        console.warn('[TimeLens] Failed to write to the clipboard', cause);
      }
    })();
  };

  const skippedTotal = result ? result.typeSkipped + result.valueSkipped : 0;

  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col gap-4 bg-muted p-6 text-foreground">
      <header className="flex flex-col gap-1">
        <h1 className="text-lg font-semibold">Time Lens — JSON Timestamp Converter</h1>
        <p className="text-sm text-muted-foreground">
          Paste JSON, point at the timestamps with one JMESPath expression, and convert each of them
          through the time-zone list you configured.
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
          <Textarea
            value={jsonText}
            spellCheck={false}
            placeholder='{"events":[{"time":1704700800}]}'
            aria-label="JSON input"
            className="min-h-[160px] resize-y font-mono"
            onChange={(event) => setJsonText(event.target.value)}
          />

          {/*
           * 表达式 + 执行（FR-055 / J4）——
           *
           * 执行按钮用 shadcn `Button`（默认变体 = **主色** `#0A84FF`，
           * FR-009 / SC-003 的主色落点之一），装在 `InputGroupAddon` 里。
           */}
          <InputGroup>
            <InputGroupInput
              value={expression}
              spellCheck={false}
              placeholder="events[*].time"
              aria-label="JMESPath expression"
              className="font-mono"
              onChange={(event) => setExpression(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void run();
                }
              }}
            />
            <InputGroupAddon className="p-0">
              <Button
                type="button"
                size="sm"
                className="h-8 rounded-r-lg"
                disabled={busy}
                onClick={() => void run()}
              >
                Extract
              </Button>
            </InputGroupAddon>
          </InputGroup>

          {error ? (
            <Alert variant="destructive">
              <AlertDescription className="text-xs">{error.message}</AlertDescription>
            </Alert>
          ) : null}

          {result ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{result.timestamps.length} timestamps</Badge>
              {skippedTotal > 0 ? (
                <Badge variant="outline">
                  {skippedTotal} skipped
                  {result.typeSkipped > 0 && result.valueSkipped > 0
                    ? ` (${result.typeSkipped} non-numeric · ${result.valueSkipped} non-timestamp)`
                    : result.typeSkipped > 0
                      ? ` (${result.typeSkipped} non-numeric)`
                      : ` (${result.valueSkipped} non-timestamp)`}
                </Badge>
              ) : null}
              <span className="text-xs text-muted-foreground">
                {result.outcome === 'not-found'
                  ? 'The expression did not match any field.'
                  : result.outcome === 'empty'
                    ? 'The expression matched a field, but the result was empty.'
                    : 'Every matched timestamp was converted.'}
              </span>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Separator />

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
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Timestamp</TableHead>
                  {timezones.map((timezoneId) => (
                    <TableHead key={timezoneId}>
                      {formatTimezoneLabel(result.timestamps[0]?.epochMs ?? Date.now(), timezoneId)}
                    </TableHead>
                  ))}
                  <TableHead className="w-10">
                    <span className="sr-only">Copy</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((item) => (
                  <TableRow key={`${item.rawValue}`}>
                    <TableCell className="font-mono tabular-nums">{item.rawValue}</TableCell>
                    {timezones.map((timezoneId) => (
                      <TableCell
                        key={timezoneId}
                        className="font-mono tabular-nums text-muted-foreground"
                      >
                        {formatDateTime(item.epochMs, timezoneId, config.pattern)}{' '}
                        {formatUtcOffset(item.epochMs, timezoneId)}
                      </TableCell>
                    ))}
                    <TableCell>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Copy this row"
                        onClick={() => handleCopy(item)}
                      >
                        {copiedKey === String(item.rawValue) ? (
                          <Check className="text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy />
                        )}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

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
