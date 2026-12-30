import { Check, Copy } from 'lucide-react';

import { formatDateTime } from '@/lib/datetime-format';
import type { JsonCard } from '@/lib/json-cards';
import { formatShortUtcOffset } from '@/lib/timezone-format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * **转换结果卡片** —— 一张卡片 = 匹配结果里的一个元素。
 *
 * 契约：specs/005-brand-refresh/contracts/json-page.md §2.3。
 *
 * ## 视觉基准
 *
 * 逐条对齐用户提供的改版稿：卡片的浅蓝头部、`#序号` 徽标、原始值、
 * 单位小标签；行式版式里「时区名 + 短偏移标签」在左、**时间值右对齐**、
 * 复制图标在最右。
 *
 * ## 三条约束
 *
 * 1. **复制的内容 = 屏幕上显示的那段文本**（与浮层、弹窗时区行的复制行为一致）。
 * 2. **卡片里存的是 `epochMs`，不是渲染好的字符串** → 换时区、换格式串
 *    只是重新渲染，**不必**重新提取。
 * 3. 时间用**用户自己的格式串**渲染（记号引擎）—— 不引入第二套记号语义。
 */

/** 组件属性。 */
interface JsonCardListProps {
  /** 卡片数组。 */
  cards: JsonCard[];
  /** 本页显示的时区（IANA ID 列表）。 */
  timezones: string[];
  /** 用户自己的格式串。 */
  pattern: string;
  /** 版式。 */
  layout: 'rows' | 'grid';
  /** 复制回调（文本 + 一句给用户看的说明 + 该项的标识）。 */
  onCopy: (text: string, label: string, key?: string) => void;
  /** 刚复制完的那一项的标识（用来把图标换成对勾）。 */
  copiedKey: string | null;
}

/**
 * 渲染某个时区的时间文本。
 *
 * ⚠️ **毫秒**：原始值带毫秒精度时（13 位毫秒 / 带小数的秒级），在用户自己的
 * 格式串后面**补一段毫秒**（改版稿即如此）—— 用的是记号引擎自己的 `SSS`，
 * 不是第二套渲染。
 */
function renderValue(
  epochMs: number,
  timezoneId: string,
  pattern: string,
  withMilliseconds: boolean,
): string {
  const effective = withMilliseconds && !pattern.includes('SSS') ? `${pattern}.SSS` : pattern;
  return formatDateTime(epochMs, timezoneId, effective);
}

export default function JsonCardList({
  cards,
  timezones,
  pattern,
  layout,
  onCopy,
  copiedKey,
}: JsonCardListProps): React.JSX.Element {
  return (
    <>
      {cards.map((card, index) => {
        const single = card.timestamps.length === 1 ? card.timestamps[0] : null;
        const rawKey = single === null ? `card-${index}` : `raw-${index}-${single.parsed.raw}`;
        const rawCopied = copiedKey === rawKey;

        return (
          <article
            key={`${index}-${single?.parsed.raw ?? 'multi'}`}
            className="ts-card"
            aria-label={`Converted item #${index + 1}`}
          >
            <header className="ts-card-head">
              <div className="ts-head-left">
                <Badge className="idx-badge">#{index + 1}</Badge>
                {single === null ? (
                  <span className="raw-mono">{card.timestamps.length} timestamps</span>
                ) : (
                  <>
                    <span className="raw-mono">{single.parsed.raw}</span>
                    <Badge className={cn('unit-pill', !single.parsed.valid && 'unit-invalid')}>
                      {single.parsed.unit}
                    </Badge>
                  </>
                )}
              </div>

              {single !== null && single.parsed.valid ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={cn('tl-copy-btn', rawCopied && 'copied')}
                  aria-label="Copy raw timestamp"
                  title="Copy raw timestamp"
                  onClick={() => onCopy(single.parsed.raw, single.parsed.raw, rawKey)}
                >
                  {rawCopied ? <Check /> : <Copy />}
                </Button>
              ) : null}
            </header>

            {card.timestamps.map((field, fieldIndex) => {
              const parsed = field.parsed;
              const blockKey = `ts-${index}-${fieldIndex}`;
              const blockCopied = copiedKey === blockKey;
              /**
               * 只有**一张卡里有多个时间戳**时才显示字段小标题 ——
               * 只有一个时，卡片头部已经把原始值与单位说清楚了（不重复）。
               */
              const showSubhead = field.key !== null && card.timestamps.length > 1;
              const withMilliseconds = parsed.unit === 'ms' || parsed.unit === 's.ms';
              const total = timezones.length;

              return (
                <div key={blockKey} className="ts-block">
                  {showSubhead ? (
                    <div className="ts-field-subhead">
                      <div className="ts-field-subhead-left">
                        <span className="ts-field-key">{field.key}</span>
                        <span className="raw-mono">{parsed.raw}</span>
                        <Badge className={cn('unit-pill', !parsed.valid && 'unit-invalid')}>
                          {parsed.unit}
                        </Badge>
                      </div>
                      {parsed.valid ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className={cn('tl-copy-btn', blockCopied && 'copied')}
                          aria-label="Copy raw value"
                          title="Copy raw value"
                          onClick={() => onCopy(parsed.raw, parsed.raw, blockKey)}
                        >
                          {blockCopied ? <Check /> : <Copy />}
                        </Button>
                      ) : null}
                    </div>
                  ) : null}

                  {layout === 'grid' ? (
                    <div className="tz-grid">
                      {timezones.map((timezoneId, tzIndex) => {
                        const isOddLast = total % 2 === 1 && tzIndex === total - 1;
                        const isLastRow =
                          total % 2 === 0 ? tzIndex >= total - 2 : tzIndex === total - 1;
                        const refMs = parsed.valid ? (parsed.epochMs as number) : Date.now();
                        const text = parsed.valid
                          ? renderValue(
                              parsed.epochMs as number,
                              timezoneId,
                              pattern,
                              withMilliseconds,
                            )
                          : 'Invalid timestamp';
                        const offset = formatShortUtcOffset(refMs, timezoneId);
                        const cellKey = `${blockKey}-${timezoneId}`;
                        const cellCopied = copiedKey === cellKey;
                        return (
                          <div
                            key={timezoneId}
                            className={cn(
                              'tz-grid-cell',
                              isOddLast && 'span-full no-right-border',
                              isLastRow && 'no-bottom-border',
                            )}
                          >
                            <div className="tz-grid-left">
                              <div className="tz-grid-label">
                                <span>{timezoneId}</span>
                                <span className="tz-row-offset">{offset}</span>
                              </div>
                              <div
                                className={cn('tz-grid-value', !parsed.valid && 'invalid')}
                                title={text}
                              >
                                {text}
                              </div>
                            </div>
                            {parsed.valid ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                className={cn('tl-copy-btn', cellCopied && 'copied')}
                                aria-label={`Copy ${timezoneId}`}
                                title={`Copy ${timezoneId}`}
                                onClick={() => onCopy(text, text, cellKey)}
                              >
                                {cellCopied ? <Check /> : <Copy />}
                              </Button>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="tz-rows">
                      {timezones.map((timezoneId) => {
                        const refMs = parsed.valid ? (parsed.epochMs as number) : Date.now();
                        const text = parsed.valid
                          ? renderValue(
                              parsed.epochMs as number,
                              timezoneId,
                              pattern,
                              withMilliseconds,
                            )
                          : 'Invalid timestamp';
                        const offset = formatShortUtcOffset(refMs, timezoneId);
                        const cellKey = `${blockKey}-${timezoneId}`;
                        const cellCopied = copiedKey === cellKey;
                        return (
                          <div key={timezoneId} className="tz-row">
                            <div className="tz-row-label" title={timezoneId}>
                              <span>{timezoneId}</span>
                              <span className="tz-row-offset">{offset}</span>
                            </div>
                            <div
                              className={cn('tz-row-value', !parsed.valid && 'invalid')}
                              title={text}
                            >
                              {text}
                            </div>
                            {parsed.valid ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                className={cn('tl-copy-btn', cellCopied && 'copied')}
                                aria-label={`Copy ${timezoneId}`}
                                title={`Copy ${timezoneId}`}
                                onClick={() => onCopy(text, text, cellKey)}
                              >
                                {cellCopied ? <Check /> : <Copy />}
                              </Button>
                            ) : (
                              <span style={{ width: 26, flexShrink: 0 }} />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </article>
        );
      })}
    </>
  );
}
