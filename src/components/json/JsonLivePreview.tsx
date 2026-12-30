import { useMemo } from 'react';

import { tokenizeJson } from '@/lib/json-preview';
import type { JsonTokenType } from '@/lib/json-preview';
import { cn } from '@/lib/utils';

/**
 * **实时提取预览** —— 边输入边显示表达式匹配到了什么。
 *
 * 契约：specs/005-brand-refresh/contracts/json-page.md §2.2。
 *
 * ## 五种状态
 *
 * | 状态 | 含义 | 观感 |
 * |------|------|------|
 * | `valid` | 匹配到了 | 绿色状态点 + 「N items matched」+ 高亮预览 |
 * | `empty` | 表达式合法但没匹配到 | 灰色状态点 + 「No matches」+ 空态说明 |
 * | `incomplete` | 表达式还没写完 | 黄点 + 「typing…」+ 保留上一次的有效路径 |
 * | `error` | 表达式有语法错误 | 红点 + 错误说明 + 保留上一次的有效结果 |
 * | `invalid-json` | JSON 还没写完 / 写错了 | 黄点 + 「waiting for valid JSON…」 |
 *
 * ⚠️ **语法高亮用记号数组渲染**（`lib/json-preview.ts` 的 `tokenizeJson`），
 * MUST NOT 用 `dangerouslySetInnerHTML` 拼 HTML 字符串。
 */

/** 预览区的五种状态。 */
export type JsonLiveState = 'valid' | 'empty' | 'incomplete' | 'error' | 'invalid-json';

/**
 * 状态 → 改版稿的状态点类名。
 *
 * 改版稿只有三种点：`empty`（灰）/ `typing`（灰）/ `error`（黄），
 * 其余情况都是默认的绿色「成功」点。
 */
const STATUS_CLASS: Record<JsonLiveState, string> = {
  valid: '',
  empty: 'empty',
  incomplete: 'typing',
  error: 'error',
  'invalid-json': 'typing',
};

/** 记号类型 → 改版稿的语法高亮类名（`syn-*`）。 */
const SYN_CLASS: Record<JsonTokenType, string> = {
  key: 'key',
  string: 'str',
  number: 'num',
  boolean: 'bool',
  null: 'null',
  punctuation: 'punct',
  plain: 'punct',
};

/** 组件属性。 */
interface JsonLivePreviewProps {
  /** 当前状态。 */
  state: JsonLiveState;
  /** 状态文字（如 `5 items matched`）。 */
  statusText: string;
  /** 路径回显（表达式或「holding …」）。 */
  pathEcho: string;
  /** 提示行（可为空）。 */
  notice: string;
  /** 提示行的语气。 */
  noticeTone: 'info' | 'warn';
  /** 匹配到的原始值 —— `null` / `undefined` 表示「没有匹配」。 */
  preview: unknown;
}

export default function JsonLivePreview({
  state,
  statusText,
  pathEcho,
  notice,
  noticeTone,
  preview,
}: JsonLivePreviewProps): React.JSX.Element {
  const tokens = useMemo(() => tokenizeJson(preview), [preview]);
  const isEmpty = state === 'empty';

  return (
    <div className="live-preview-section">
      <div className="live-preview-head">
        <div className="live-head-left">
          <span className="live-title">Live Extract Preview</span>
          <span className="live-status">
            <span className={cn('status-dot', STATUS_CLASS[state])} aria-hidden="true" />
            <span>{statusText}</span>
          </span>
        </div>
        {pathEcho.length > 0 ? <span className="live-path-echo">{pathEcho}</span> : null}
      </div>

      {notice.length > 0 ? (
        <div
          className={cn('live-notice', 'visible', noticeTone === 'warn' && 'warn')}
          role="status"
        >
          {notice}
        </div>
      ) : null}

      <pre className={cn('live-preview-body', isEmpty && 'is-empty')}>
        {isEmpty
          ? preview === null
            ? 'null — Valid expression, no matches in current JSON.'
            : '[] — Valid expression, no matches in current JSON.'
          : tokens.map((token, index) => (
              <span key={`${index}-${token.text}`} className={`syn-${SYN_CLASS[token.type]}`}>
                {token.text}
              </span>
            ))}
      </pre>
    </div>
  );
}
