import '../style.css';
import './json.css';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Copy, FileJson, Search, Wand2 } from 'lucide-react';

import brandIconUrl from '../../assets/icon.svg';

import { buildJsonCards, countNonTimestampItems, formatCardCsv } from '../lib/json-cards';
import type { JsonCard } from '../lib/json-cards';
import { extractRawResult, parseJsonInput } from '../lib/json-extract';
import { formatDateTime } from '../lib/datetime-format';
import { cn } from '../lib/utils';
import { getDateTimeFormats } from '../shared/format-storage';
import { getBrowserTimezoneId, getTimezones } from '../shared/storage';
import type { TimezoneConfig } from '../shared/types';
import JsonCardList from '../components/json/JsonCardList';
import JsonLivePreview from '../components/json/JsonLivePreview';
import type { JsonLiveState } from '../components/json/JsonLivePreview';
import JsonPathField from '../components/json/JsonPathField';
import JsonTimezoneMenu from '../components/json/JsonTimezoneMenu';
import JsonToast from '../components/json/JsonToast';
import { Button } from '../components/ui/button';
import { Textarea } from '../components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '../components/ui/toggle-group';

/**
 * JSON 时间戳提取页（Plasmo 标签页约定：`src/tabs/json.tsx`）。
 *
 * 契约：specs/005-brand-refresh/contracts/json-page.md §2。
 *
 * ## 页面构成
 *
 * ```text
 * ┌─ 顶栏 ─────────────────────────────────────────────────┐
 * │ [⏱] Time Lens — JSON  {}            [● 3 / 4 Timezones] │
 * ├─ 左栏 ───────────────────┬─ 右栏 ─────────────────────┤
 * │ JSON Payload             │ Converted Timestamps        │
 * │  [Beautify] [Sample]    │  [Rows | 2×2 Grid] [Copy CSV] │
 * │  ┌──────────────────┐   │  ┌────────────────────────┐  │
 * │  │ JSON 编辑区      │   │  │ #1  1798504022  [s]     │  │
 * │  └──────────────────┘   │  │  Asia/Shanghai  +0800   │  │
 * │  ── 可拖拽分隔条 ──     │  │  2026-12-30 09:47:02    │  │
 * │  [JMESPath | …][Convert]│  └────────────────────────┘  │
 * │  ── 可拖拽分隔条 ──     │                              │
 * │  Live Extract Preview   │                              │
 * └─────────────────────────┴──────────────────────────────┘
 * ```
 *
 * ## 五条硬性约束
 *
 * 1. **会话状态仅存于 React 组件内存** —— MUST NOT 写入 `chrome.storage` /
 *    `localStorage` / `sessionStorage`。用户粘贴的 JSON 可能含接口响应与日志片段，
 *    不得落盘。分栏比例也只留在内存里（关掉标签页即回到默认值）。
 * 2. **查询语言恒为 JMESPath** —— 引擎是 `lib/json-extract.ts`（`@jmespath-community/jmespath`）。
 * 3. **失败 MUST 内联呈现** —— MUST NOT 用 `alert()` / `confirm()`，
 *    且 MUST **不清空**已粘贴的 JSON。
 * 4. **显示格式用用户自己的格式串**（记号引擎）—— 不引入第二套记号语义。
 * 5. **时区取自扩展里已配置的那份列表** —— 页内浮层只决定「本页显示哪几列」，
 *    勾选状态仅存于会话。
 */

/** 实时求值的**防抖**时长（毫秒）。 */
const LIVE_DEBOUNCE_MS = 150;

/** 正在输入时的错误提示延迟（毫秒）—— 点 Convert 时立即显示。 */
const ERROR_NOTICE_DELAY_MS = 700;

/** 复制反馈的持续时长（毫秒）。 */
const COPY_ICON_FEEDBACK_MS = 1150;
const TOAST_FEEDBACK_MS = 1500;

/**
 * 左栏宽度的默认值（百分比）与可拖拽范围（像素 / 比例）。
 *
 * 默认 **60%** = 用户 2026-12-31 拍板的「左 6 右 4」（右栏吃掉剩下的 ~40%，
 * 其中含 10px 分隔条 + 2px 间隙）。双击分隔条回到这个值。
 */
const DEFAULT_LEFT_PCT = 60;
const MIN_LEFT_PX = 280;
const MAX_LEFT_RATIO = 0.65;

/** 上半区（JSON 编辑区）的默认占比（百分比）。 */
const DEFAULT_JSON_FLEX = 50;

/** 判断表达式是否明显「还没写完」（减少输入过程中的报错闪烁）。 */
function isIncompleteExpression(expr: string): boolean {
  const trimmed = expr.trim();
  if (trimmed.length === 0) {
    return true;
  }
  let brace = 0;
  let bracket = 0;
  let paren = 0;
  let quote: string | null = null;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (quote !== null) {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '{') brace += 1;
    else if (ch === '}') brace -= 1;
    else if (ch === '[') bracket += 1;
    else if (ch === ']') bracket -= 1;
    else if (ch === '(') paren += 1;
    else if (ch === ')') paren -= 1;
  }
  if (quote !== null || brace > 0 || bracket > 0 || paren > 0) {
    return true;
  }
  return /(\.|:|,|\||\[\?|&&|\|\|)$/.test(trimmed);
}

/** 按原型边界钳制左栏宽度。 */
function clampLeftPanePct(pct: number, containerWidth: number): { pct: number; px: number } {
  const width = containerWidth > 0 ? containerWidth : 1200;
  const maxPx = Math.max(MIN_LEFT_PX, width * MAX_LEFT_RATIO);
  const clampedPx = Math.min(Math.max((pct / 100) * width, MIN_LEFT_PX), maxPx);
  return { pct: (clampedPx / width) * 100, px: clampedPx };
}

/** 样例载荷 —— 「Load Sample」按钮填进去的内容。 */
const SAMPLE_PAYLOAD = {
  meta: {
    source: 'billing-pipeline',
    synced_at: 1798590422,
  },
  events: [
    { id: 1001, type: 'invoice.created', time: 1798504022, price: 1299 },
    { id: 1002, type: 'webhook.dispatched', time: 1798518422350, price: 0 },
    { id: 1003, type: 'payment.settled', time: 1798532822.482, price: 4990 },
    { id: 1004, type: 'ledger.closed', time: 1798590110, price: 850 },
    { id: 1005, type: 'receipt.emailed', time: 1798591205910, price: 0 },
  ],
  logs: [
    { level: 'INFO', msg: 'Batch started', ts: 1767051600 },
    { level: 'INFO', msg: 'Shard 2 synced', ts: 1767055200125 },
    { level: 'WARN', msg: 'Retry backoff', ts: 1767058804.75 },
  ],
  items: [
    { sku: 'pro-monthly', created_at: 1735689600, count: 42 },
    { sku: 'team-annual', created_at: 1751328000500, count: 7 },
  ],
} as const;

/** 样例载荷对应的表达式。 */
const SAMPLE_EXPRESSION = 'events[*].{type: type, time: time}';

/** 实时求值的结果描述。 */
interface LiveDescriptor {
  /** 五种状态之一。 */
  state: JsonLiveState;
  /** 状态文字。 */
  statusText: string;
  /** 路径回显。 */
  pathEcho: string;
  /** 提示行。 */
  notice: string;
  /** 提示行语气。 */
  noticeTone: 'info' | 'warn';
  /** 匹配到的原始值。 */
  preview: unknown;
  /** **已解析**的 JSON 载荷 —— 字段自动补全的候选来源；解析失败时为 `undefined`。 */
  payload: unknown;
  /** 匹配结果的签名 —— 用来判断「有未转换的改动」。 */
  signature: string;
  /** 最近一次**有效**的表达式（出错时回显它）。 */
  lastValidPath: string;
}

/**
 * 算一次实时求值 —— **纯函数**（不碰 React 状态）。
 *
 * @param jsonText      粘贴的 JSON
 * @param expression    JMESPath 表达式
 * @param lastValidPath 上一次**有效**的表达式（出错时回显它）
 */
function computeLive(jsonText: string, expression: string, lastValidPath: string): LiveDescriptor {
  const holding = lastValidPath.length > 0 ? `holding ${lastValidPath}` : '';

  const parsed = parseJsonInput(jsonText);
  if (!parsed.ok) {
    return {
      state: 'invalid-json',
      statusText: 'waiting for valid JSON…',
      pathEcho: holding,
      notice: parsed.error.message,
      noticeTone: 'warn',
      preview: undefined,
      payload: undefined,
      signature: '',
      lastValidPath,
    };
  }

  const trimmed = expression.trim();
  if (isIncompleteExpression(trimmed)) {
    return {
      state: 'incomplete',
      statusText: 'typing…',
      pathEcho: holding,
      notice: trimmed.length > 0 ? `Expression "${trimmed}" is incomplete.` : 'Enter a JMESPath expression.',
      noticeTone: 'warn',
      preview: undefined,
      payload: parsed.data,
      signature: '',
      lastValidPath,
    };
  }

  const raw = extractRawResult(parsed.data, expression);
  if (!raw.ok) {
    return {
      state: 'error',
      statusText: 'syntax error',
      pathEcho: holding,
      notice: raw.error.message,
      noticeTone: 'warn',
      preview: undefined,
      payload: parsed.data,
      signature: '',
      lastValidPath,
    };
  }

  const value = raw.value;
  const list = value === null || value === undefined ? [] : Array.isArray(value) ? value : [value];
  const signature = JSON.stringify(value ?? null);

  if (list.length === 0) {
    return {
      state: 'empty',
      statusText: 'No matches',
      pathEcho: trimmed,
      notice: '',
      noticeTone: 'info',
      preview: value,
      payload: parsed.data,
      signature,
      lastValidPath: trimmed,
    };
  }

  const nonTimestamp = countNonTimestampItems(value);

  return {
    state: 'valid',
    statusText: `${list.length} ${list.length === 1 ? 'item' : 'items'} matched`,
    pathEcho: trimmed,
    notice:
      nonTimestamp > 0
        ? `Contains ${nonTimestamp} non-timestamp ${nonTimestamp === 1 ? 'item' : 'items'} — valid values still convert cleanly.`
        : '',
    noticeTone: 'info',
    preview: value,
    payload: parsed.data,
    signature,
    lastValidPath: trimmed,
  };
}

export default function JsonPage(): React.JSX.Element {
  const [jsonText, setJsonText] = useState(() => JSON.stringify(SAMPLE_PAYLOAD, null, 2));
  const [expression, setExpression] = useState(SAMPLE_EXPRESSION);
  const [live, setLive] = useState<LiveDescriptor>(() =>
    computeLive(JSON.stringify(SAMPLE_PAYLOAD, null, 2), SAMPLE_EXPRESSION, ''),
  );
  const [cards, setCards] = useState<JsonCard[]>([]);
  const [convertedSignature, setConvertedSignature] = useState('');
  const [layout, setLayout] = useState<'rows' | 'grid'>('rows');
  const [timezones, setTimezones] = useState<TimezoneConfig[]>([]);
  const [activeTimezoneIds, setActiveTimezoneIds] = useState<string[]>([]);
  const [pattern, setPattern] = useState('YYYY-MM-DD HH:mm:ss');
  const [toast, setToast] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [leftPct, setLeftPct] = useState(DEFAULT_LEFT_PCT);
  const [jsonFlex, setJsonFlex] = useState(DEFAULT_JSON_FLEX);

  /** 上一次**有效**的求值结果 —— 出错时预览区继续显示它。 */
  const lastValidRef = useRef<LiveDescriptor | null>(null);
  /** 实时防抖定时器。 */
  const liveTimerRef = useRef<number | null>(null);
  /** 输入中错误提示的延迟定时器。 */
  const errorNoticeTimerRef = useRef<number | null>(null);
  /** 复制反馈的定时器。 */
  const toastTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  /** 分栏容器，用于按像素边界钳制宽度。 */
  const splitGridRef = useRef<HTMLDivElement>(null);

  /* ---------------------------------------------------------------- *
   * 配置读取
   * ---------------------------------------------------------------- */

  useEffect(() => {
    document.title = 'Time Lens — JSON Timestamp Converter';
    void (async () => {
      const [configured, formats] = await Promise.all([getTimezones(), getDateTimeFormats()]);
      const list =
        configured.length > 0
          ? configured
          : [
              {
                id: getBrowserTimezoneId(),
                displayName: getBrowserTimezoneId(),
                order: 0,
              },
            ];
      setTimezones(list);
      setActiveTimezoneIds(list.map((item) => item.id));
      setPattern(formats[0]?.pattern ?? 'YYYY-MM-DD HH:mm:ss');
    })();
  }, []);

  /** 卸载时清理定时器。 */
  useEffect(() => {
    return () => {
      if (liveTimerRef.current !== null) window.clearTimeout(liveTimerRef.current);
      if (errorNoticeTimerRef.current !== null) window.clearTimeout(errorNoticeTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  /* ---------------------------------------------------------------- *
   * 实时求值
   * ---------------------------------------------------------------- */

  /** 重算一次实时结果（写入状态）。 */
  const evaluate = useCallback((json: string, expr: string, forceShowError = false): LiveDescriptor => {
    if (errorNoticeTimerRef.current !== null) {
      window.clearTimeout(errorNoticeTimerRef.current);
      errorNoticeTimerRef.current = null;
    }

    const previous = lastValidRef.current;
    const descriptor = computeLive(json, expr, previous?.lastValidPath ?? '');

    if (descriptor.state === 'valid' || descriptor.state === 'empty') {
      lastValidRef.current = descriptor;
      setLive(descriptor);
      return descriptor;
    }

    // 出错 / 没写完 → 预览区保留上一次的有效结果
    if (previous !== null) {
      descriptor.preview = previous.preview;
    }

    if (forceShowError) {
      if (descriptor.state === 'incomplete') {
        descriptor.statusText = 'incomplete';
      }
      setLive(descriptor);
      return descriptor;
    }

    // 输入中：先静默显示 typing…，700ms 后再亮出警告提示
    const rawNotice = descriptor.notice;
    const pendingDescriptor: LiveDescriptor = {
      ...descriptor,
      statusText: descriptor.state === 'invalid-json' ? 'waiting for valid JSON…' : 'typing…',
      notice: '',
    };
    setLive(pendingDescriptor);

    if (descriptor.state !== 'incomplete' || expr.trim().length > 0) {
      errorNoticeTimerRef.current = window.setTimeout(() => {
        setLive((current) => {
          if (current.state !== descriptor.state) {
            return current;
          }
          if (descriptor.state === 'incomplete') {
            return {
              ...current,
              statusText: 'incomplete path',
              notice: `Holding last valid result — ${rawNotice}`,
            };
          }
          if (descriptor.state === 'error') {
            return {
              ...current,
              statusText: 'syntax error',
              notice: `Holding last valid result — ${rawNotice}`,
            };
          }
          return {
            ...current,
            notice: rawNotice,
          };
        });
      }, ERROR_NOTICE_DELAY_MS);
    }

    return descriptor;
  }, []);

  /** 输入变化 → 防抖后重算。 */
  const skipFirstEffectRef = useRef(true);
  useEffect(() => {
    if (skipFirstEffectRef.current) {
      skipFirstEffectRef.current = false;
      return;
    }
    if (liveTimerRef.current !== null) {
      window.clearTimeout(liveTimerRef.current);
    }
    liveTimerRef.current = window.setTimeout(() => {
      evaluate(jsonText, expression, false);
    }, LIVE_DEBOUNCE_MS);

    return () => {
      if (liveTimerRef.current !== null) {
        window.clearTimeout(liveTimerRef.current);
      }
    };
  }, [evaluate, expression, jsonText]);

  /**
   * **首屏自动转换一次** —— 页面打开就带着样例载荷与样例表达式，
   * 用户一眼就能看到「这一页是干什么的」，不必先点一次按钮。
   *
   * ⚠️ 只在**挂载后**跑一次；之后一律由用户点「Convert」驱动。
   */
  const bootstrappedRef = useRef(false);
  useEffect(() => {
    if (bootstrappedRef.current) {
      return;
    }
    bootstrappedRef.current = true;

    const descriptor = computeLive(jsonText, expression, '');
    lastValidRef.current = descriptor;
    setLive(descriptor);
    setCards(buildJsonCards(descriptor.preview));
    setConvertedSignature(descriptor.signature);
  }, [expression, jsonText]);

  /* ---------------------------------------------------------------- *
   * 动作
   * ---------------------------------------------------------------- */

  /** 弹一句提示。 */
  const notify = useCallback((message: string): void => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, TOAST_FEEDBACK_MS);
  }, []);

  /** 执行转换。 */
  const runConvert = useCallback((): void => {
    if (liveTimerRef.current !== null) {
      window.clearTimeout(liveTimerRef.current);
      liveTimerRef.current = null;
    }
    const descriptor = evaluate(jsonText, expression, true);

    if (descriptor.state !== 'valid' && descriptor.state !== 'empty') {
      notify(descriptor.notice || 'Complete the expression before converting.');
      return;
    }

    const nextCards = buildJsonCards(descriptor.preview);
    setCards(nextCards);
    setConvertedSignature(descriptor.signature);
  }, [evaluate, expression, jsonText, notify]);

  /** 复制一段文本。 */
  const copyText = useCallback(
    (text: string, label: string, key?: string): void => {
      void (async () => {
        try {
          await navigator.clipboard.writeText(text);
          if (key !== undefined) {
            setCopiedKey(key);
            if (copiedTimerRef.current !== null) {
              window.clearTimeout(copiedTimerRef.current);
            }
            copiedTimerRef.current = window.setTimeout(() => {
              setCopiedKey(null);
              copiedTimerRef.current = null;
            }, COPY_ICON_FEEDBACK_MS);
            return;
          }
          notify(`Copied: ${label}`);
        } catch (cause) {
          console.warn('[TimeLens] Failed to write to the clipboard', cause);
          notify('Could not copy to the clipboard.');
        }
      })();
    },
    [notify],
  );

  /** 「Beautify JSON」—— 把 JSON 重新排版。 */
  const beautify = useCallback((): void => {
    const parsed = parseJsonInput(jsonText);
    if (!parsed.ok) {
      evaluate(jsonText, expression, true);
      notify(parsed.error.message);
      return;
    }
    const formatted = JSON.stringify(parsed.data, null, 2);
    setJsonText(formatted);
    evaluate(formatted, expression, false);
  }, [evaluate, expression, jsonText, notify]);

  /** 「Load Sample」—— 填入样例载荷与样例表达式。 */
  const loadSample = useCallback((): void => {
    const formatted = JSON.stringify(SAMPLE_PAYLOAD, null, 2);
    setJsonText(formatted);
    setExpression(SAMPLE_EXPRESSION);
    evaluate(formatted, SAMPLE_EXPRESSION, false);
  }, [evaluate]);

  /** 「Copy CSV」—— 导出结果。 */
  const copyCsv = useCallback((): void => {
    if (cards.length === 0) {
      return;
    }
    const { csv, rowCount } = formatCardCsv(cards, activeTimezoneIds, (epochMs, timezoneId) =>
      formatDateTime(epochMs, timezoneId, pattern),
    );
    copyText(csv, `${rowCount} rows as CSV`);
  }, [activeTimezoneIds, cards, copyText, pattern]);

  /** 勾选 / 取消勾选某个时区（仅本页生效）。 */
  const toggleTimezone = useCallback((timezoneId: string): void => {
    setActiveTimezoneIds((current) =>
      current.includes(timezoneId)
        ? current.filter((id) => id !== timezoneId)
        : [...current, timezoneId],
    );
  }, []);

  /* ---------------------------------------------------------------- *
   * 渲染
   * ---------------------------------------------------------------- */

  /** 本页显示的时区（按扩展里的配置顺序）。 */
  const activeTimezones = useMemo(
    () => timezones.filter((item) => activeTimezoneIds.includes(item.id)),
    [activeTimezoneIds, timezones],
  );

  /** 「Convert」按钮上的计数。 */
  const matchedCount = useMemo(() => {
    if (live.state !== 'valid') {
      return 0;
    }
    const value = live.preview;
    if (value === null || value === undefined) {
      return 0;
    }
    return Array.isArray(value) ? value.length : 1;
  }, [live.preview, live.state]);

  /** 是否有「已改但还没转换」的改动。 */
  const hasPending = convertedSignature !== '' && convertedSignature !== live.signature;

  /** JSON 区的统计（行数 / 字符数）。 */
  const jsonStats = useMemo(() => {
    const lines = jsonText.length > 0 ? jsonText.split(/\r?\n/).length : 0;
    return { lines, chars: jsonText.length };
  }, [jsonText]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-group">
            <img
              src={brandIconUrl}
              width={24}
              height={24}
              alt=""
              aria-hidden="true"
              className="tl-brand-icon"
            />
            <div className="brand-title-wrap">
              <h1 className="brand-title">JSON Timestamp Converter</h1>
              <p className="brand-subtitle">
                Extract timestamps with JMESPath and convert across time zones
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="container">
        <div
          ref={splitGridRef}
          className="split-grid"
          style={{ '--left-pane-pct': `${leftPct}%` } as React.CSSProperties}
        >
          {/* ------------------------------ 左栏 ------------------------------ */}
          <section className="pane-card" aria-label="JSON payload and live preview">
            <div className="pane-header">
              <div className="pane-title-group">
                <h2 className="pane-title">JSON Payload</h2>
                <span className="pane-meta">
                  {live.state === 'invalid-json'
                    ? `Incomplete JSON · ${jsonStats.lines} lines`
                    : `${jsonStats.lines} lines · ${jsonStats.chars.toLocaleString()} chars`}
                </span>
              </div>
              <div className="pane-actions">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="ghost-btn"
                  onClick={beautify}
                >
                  <Wand2 />
                  Beautify JSON
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="ghost-btn"
                  onClick={loadSample}
                >
                  <FileJson />
                  Load Sample
                </Button>
              </div>
            </div>

            <div
              className="left-body"
              style={
                {
                  /*
                   * ⚠️ 这两个值 MUST 是**无单位数字** —— 它们落在 `flex` 简写里的
                   * **grow** 槽位（`flex: var(--json-flex) 1 0%`）。写成 `52%`
                   * 会让整条 `flex` 声明失效（grow 只接受数字）→ 两块区域退回
                   * `flex: 0 1 auto` → JSON 编辑区被内容挤扁。
                   */
                  '--json-flex': jsonFlex,
                  '--preview-flex': 100 - jsonFlex,
                } as React.CSSProperties
              }
            >
              <div className="json-section">
                <Textarea
                  value={jsonText}
                  spellCheck={false}
                  placeholder="Paste any JSON payload here…"
                  aria-label="JSON payload input"
                  className="json-textarea"
                  onChange={(event) => setJsonText(event.target.value)}
                />
              </div>

              <JsonHResizer
                onResize={(ratio) => setJsonFlex(ratio)}
                onReset={() => setJsonFlex(DEFAULT_JSON_FLEX)}
              />

              <div className="query-bar-wrap">
                <div className="path-bar">
                  <JsonPathField
                    value={expression}
                    onValueChange={setExpression}
                    onSubmit={runConvert}
                    data={live.payload}
                    placeholder="e.g. events[*].{name: name, ts: time}"
                  />
                  <Button
                    type="button"
                    size="sm"
                    className={cn('convert-btn', hasPending && 'has-pending')}
                    data-pending={hasPending ? 'true' : 'false'}
                    onClick={runConvert}
                  >
                    {matchedCount > 0 ? `Convert (${matchedCount})` : 'Convert'}
                  </Button>
                </div>
              </div>

              <JsonLivePreview
                state={live.state}
                statusText={live.statusText}
                pathEcho={live.pathEcho}
                notice={live.notice}
                noticeTone={live.noticeTone}
                preview={live.preview}
              />
            </div>
          </section>

          {/* ------------------------- 左右分隔条 ------------------------- */}
          <JsonVResizer
            value={leftPct}
            getContainerWidth={() => splitGridRef.current?.getBoundingClientRect().width ?? 1200}
            onResize={setLeftPct}
            onReset={() => setLeftPct(DEFAULT_LEFT_PCT)}
          />

          {/* ------------------------------ 右栏 ------------------------------ */}
          <section className="pane-card" aria-label="Converted timestamps">
            <div className="pane-header">
              <div className="pane-title-group">
                <h2 className="pane-title">Converted Timestamps</h2>
                <span className="pane-meta">
                  {cards.length} {cards.length === 1 ? 'item' : 'items'}
                </span>
                {hasPending ? (
                  <span
                    className="pending-pill visible"
                    title="Pending changes — click Convert to update"
                  >
                    <span className="pending-dot" aria-hidden="true" />
                    Pending
                  </span>
                ) : null}
              </div>

              <div className="pane-actions">
                <ToggleGroup
                  type="single"
                  value={layout}
                  onValueChange={(value) => {
                    if (value === 'rows' || value === 'grid') {
                      setLayout(value);
                    }
                  }}
                  className="seg-group"
                >
                  <ToggleGroupItem
                    value="rows"
                    size="sm"
                    className={cn('seg-btn', layout === 'rows' && 'active')}
                  >
                    Rows
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="grid"
                    size="sm"
                    className={cn('seg-btn', layout === 'grid' && 'active')}
                  >
                    2×2 Grid
                  </ToggleGroupItem>
                </ToggleGroup>

                <JsonTimezoneMenu
                  timezones={timezones}
                  activeIds={activeTimezoneIds}
                  onToggle={toggleTimezone}
                  onNotice={notify}
                />

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="ghost-btn"
                  disabled={cards.length === 0}
                  onClick={copyCsv}
                >
                  <Copy />
                  Copy CSV
                </Button>
              </div>
            </div>

            {cards.length > 0 ? (
              <div className="cards-container">
                <JsonCardList
                  cards={cards}
                  timezones={activeTimezones.map((item) => item.id)}
                  pattern={pattern}
                  layout={layout}
                  onCopy={(text, label, key) => copyText(text, label, key)}
                  copiedKey={copiedKey}
                />
              </div>
            ) : (
              <div className="state-panel visible">
                <span className="state-icon" aria-hidden="true">
                  <Search />
                </span>
                <h3 className="state-title">No converted timestamps yet</h3>
                <p className="state-desc">
                  Enter a JMESPath expression on the left, then click Convert.
                </p>
              </div>
            )}
          </section>
        </div>
      </main>

      <JsonToast message={toast} />
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * 两条可拖拽分隔条
 * ------------------------------------------------------------------ */

/** 左右分隔条的属性。 */
interface JsonVResizerProps {
  /** 当前占比（百分比）。 */
  value: number;
  /** 读取分栏容器当前宽度（px）。 */
  getContainerWidth: () => number;
  /** 拖动 / 键盘调整。 */
  onResize: (percent: number) => void;
  /** 双击复位。 */
  onReset: () => void;
}

/**
 * 左右分隔条 —— 拖动调整左栏宽度；双击复位；方向键也能调（键盘可达）。
 */
function JsonVResizer({
  value,
  getContainerWidth,
  onResize,
  onReset,
}: JsonVResizerProps): React.JSX.Element {
  const draggingRef = useRef(false);
  const tipTimerRef = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [showTip, setShowTip] = useState(false);

  useEffect(() => {
    return () => {
      document.body.classList.remove('is-resizing-col');
      if (tipTimerRef.current !== null) window.clearTimeout(tipTimerRef.current);
    };
  }, []);

  const flashTip = useCallback(() => {
    setShowTip(true);
    if (tipTimerRef.current !== null) window.clearTimeout(tipTimerRef.current);
    tipTimerRef.current = window.setTimeout(() => {
      setShowTip(false);
      tipTimerRef.current = null;
    }, 850);
  }, []);

  const clamped = clampLeftPanePct(value, getContainerWidth());

  return (
    <div
      className={cn('split-resizer', dragging && 'dragging', showTip && 'show-tip')}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize input and results panes"
      aria-valuenow={Math.round(clamped.pct)}
      tabIndex={0}
      title="Drag to resize panes · Double-click to reset"
      onPointerDown={(event) => {
        if (window.innerWidth <= 1024) return;
        event.preventDefault();
        draggingRef.current = true;
        setDragging(true);
        document.body.classList.add('is-resizing-col');
        event.currentTarget.setPointerCapture(event.pointerId);
        const host = event.currentTarget.parentElement;
        if (host !== null) {
          const rect = host.getBoundingClientRect();
          const next = clampLeftPanePct(((event.clientX - rect.left) / rect.width) * 100, rect.width);
          onResize(next.pct);
        }
      }}
      onPointerMove={(event) => {
        if (!draggingRef.current) {
          return;
        }
        const host = event.currentTarget.parentElement;
        if (host === null) {
          return;
        }
        const rect = host.getBoundingClientRect();
        const next = clampLeftPanePct(((event.clientX - rect.left) / rect.width) * 100, rect.width);
        onResize(next.pct);
      }}
      onPointerUp={(event) => {
        draggingRef.current = false;
        setDragging(false);
        document.body.classList.remove('is-resizing-col');
        try {
          event.currentTarget.releasePointerCapture(event.pointerId);
        } catch {
          // 忽略未捕获的指针
        }
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
        setDragging(false);
        document.body.classList.remove('is-resizing-col');
      }}
      onDoubleClick={() => {
        onReset();
        flashTip();
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          onResize(clampLeftPanePct(value - 2, getContainerWidth()).pct);
          flashTip();
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          onResize(clampLeftPanePct(value + 2, getContainerWidth()).pct);
          flashTip();
        } else if (event.key === 'Home') {
          event.preventDefault();
          onReset();
          flashTip();
        }
      }}
    >
      <span className="split-resizer-bar" aria-hidden="true" />
      <span className="resize-tooltip" aria-hidden="true">
        {`${Math.round(clamped.pct)}% · ${Math.round(clamped.px)}px`}
      </span>
    </div>
  );
}

/** 上下分隔条的属性。 */
interface JsonHResizerProps {
  /** 拖动。 */
  onResize: (percent: number) => void;
  /** 双击复位。 */
  onReset: () => void;
}

/**
 * 上下分隔条 —— 拖动调整「JSON 编辑区」与「实时预览」的高度比。
 */
function JsonHResizer({ onResize, onReset }: JsonHResizerProps): React.JSX.Element {
  const draggingRef = useRef(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    return () => {
      document.body.classList.remove('is-resizing-row');
    };
  }, []);

  return (
    <div
      className={cn('h-resizer', dragging && 'dragging')}
      role="separator"
      aria-orientation="horizontal"
      aria-label="Resize JSON editor and live preview"
      title="Drag to resize JSON editor vs preview"
      onPointerDown={(event) => {
        if (window.innerWidth <= 1024) return;
        event.preventDefault();
        draggingRef.current = true;
        setDragging(true);
        document.body.classList.add('is-resizing-row');
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (!draggingRef.current) {
          return;
        }
        const body = event.currentTarget.parentElement;
        if (body === null) {
          return;
        }
        const rect = body.getBoundingClientRect();
        const queryBar = body.querySelector('.query-bar-wrap');
        const fixedH = (queryBar?.getBoundingClientRect().height ?? 80) + 10;
        const availH = Math.max(260, rect.height - fixedH);
        const rawTop = event.clientY - rect.top;
        const clampedTop = Math.min(Math.max(rawTop, 120), availH - 140);
        onResize(Math.round((clampedTop / availH) * 100));
      }}
      onPointerUp={(event) => {
        draggingRef.current = false;
        setDragging(false);
        document.body.classList.remove('is-resizing-row');
        try {
          event.currentTarget.releasePointerCapture(event.pointerId);
        } catch {
          // 忽略未捕获的指针
        }
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
        setDragging(false);
        document.body.classList.remove('is-resizing-row');
      }}
      onDoubleClick={onReset}
    >
      <span className="h-resizer-bar" aria-hidden="true" />
    </div>
  );
}
