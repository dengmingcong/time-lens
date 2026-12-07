import { useEffect, useMemo, useState } from 'react';
import { formatZoneLine } from '../../lib/datetime-format';
import type { DateTimeFormatId } from '../../shared/types';

/**
 * 批量转换结果列表。
 *
 * 契约：contracts/batch-conversion.md §8（结果渲染契约）与 §9（大结果集的处理）。
 *
 * 五条硬性约束：
 *
 * 1. **MUST 复用 `formatZoneLine`** —— 另建格式化器会让
 *    `Intl.DateTimeFormat` 按 `timezoneId` 缓存的策略失效（research.md 性能实测）。
 * 2. 每行文本 MUST 与页面内弹窗**完全一致**：「日期时间 + 空格 + UTC 偏移量 +
 *    空格 + 时区 ID」，时区 ID 以 12px 淡灰呈现，其余 14px 常规色（FR-012）。
 * 3. 用户未配置任何时区时 MUST 回退显示浏览器本地时区一行 —— 回退**只发生在
 *    渲染层**，MUST NOT 写入存储（FR-013）。
 * 4. 超过 200 条 MUST 分页（每页 200 条）并展示总条数与当前页（SC-002）。
 * 5. 「条」= 用户识别得出的一行结果 = 一个时间戳；分页以**时间戳**为单位，
 *    每个时间戳下再按已配置时区逐行展开（与页面内弹窗的行结构一致）。
 */

/** 一个时间戳及其在各时区下的显示行。 */
export interface BatchTimestamp {
  /** 原始时间戳值（秒级或毫秒级，未归一化）—— 用户在 JSON 里看到的那个数。 */
  rawValue: number;
  /** 归一化后的 Unix 毫秒。 */
  epochMs: number;
}

/** 一行显示结果（一个时间戳 × 一个时区）。 */
export interface BatchResultRow {
  /** 所属时间戳的原始值。 */
  rawValue: number;
  /** 归一化后的 Unix 毫秒。 */
  epochMs: number;
  /** 该行所属时区。 */
  timezoneId: string;
  /** 按预设格式化后的本地时间。 */
  dateTimeText: string;
  /** UTC 偏移量，形如 `+0800`。 */
  offsetText: string;
  /** 是否为该时间戳的首个时区（主时区）。 */
  isPrimary: boolean;
}

/** 每页展示的时间戳条数。 */
const PAGE_SIZE = 200;

interface Props {
  /** 提取出的时间戳（已按执行时的配置归一化）。 */
  timestamps: readonly BatchTimestamp[];
  /** 已配置的时区（可为空 → 回退到浏览器本地时区一行）。 */
  timezones: readonly { id: string }[];
  /** 显示格式（**由调用方在执行转换时定格传入**）。 */
  formatId: DateTimeFormatId;
}

/**
 * 生成结果行。
 *
 * @param epochMsList 归一化后的 Unix 毫秒列表
 * @param timezones   已配置的时区（可为空 → 回退到浏览器本地时区一行）
 * @param formatId    显示格式
 */
export function buildBatchRows(
  epochMsList: readonly number[],
  timezones: readonly { id: string }[],
  formatId: DateTimeFormatId,
): BatchResultRow[] {
  // 回退只发生在渲染层，MUST NOT 写入存储
  const ids =
    timezones.length > 0
      ? timezones.map((timezone) => timezone.id)
      : [Intl.DateTimeFormat().resolvedOptions().timeZone];

  const rows: BatchResultRow[] = [];

  for (const epochMs of epochMsList) {
    ids.forEach((timezoneId, index) => {
      rows.push({
        rawValue: epochMs,
        epochMs,
        timezoneId,
        ...formatZoneLine(epochMs, timezoneId, formatId),
        isPrimary: index === 0,
      });
    });
  }

  return rows;
}

export default function ResultList({ timestamps, timezones, formatId }: Props) {
  const [page, setPage] = useState(1);

  const totalCount = timestamps.length;
  const pageCount = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  // 新的转换结果 → 回到第一页
  useEffect(() => {
    setPage(1);
  }, [totalCount]);

  const currentPage = Math.min(page, pageCount);

  // 只为**当前页**构建显示行 —— 避免为整个结果集创建 DOM
  const visible = useMemo(() => {
    const slice = timestamps.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
    return slice.map((timestamp) => ({
      timestamp,
      rows: buildBatchRows([timestamp.epochMs], timezones, formatId),
    }));
  }, [timestamps, currentPage, timezones, formatId]);

  if (totalCount === 0) {
    return <p className="tl-batch-empty">没有可转换的时间戳。</p>;
  }

  return (
    <section className="tl-batch-results">
      <div className="tl-batch-results-head">
        <h2 className="tl-batch-subtitle">转换结果</h2>
        <span className="tl-batch-count">
          共 {totalCount} 条{pageCount > 1 ? ` · 第 ${currentPage} / ${pageCount} 页` : ''}
        </span>
      </div>

      {pageCount > 1 ? (
        <div className="tl-batch-pager">
          <button
            type="button"
            className="tl-batch-button"
            onClick={() => setPage((value) => Math.max(1, value - 1))}
            disabled={currentPage <= 1}
          >
            上一页
          </button>
          <button
            type="button"
            className="tl-batch-button"
            onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
            disabled={currentPage >= pageCount}
          >
            下一页
          </button>
        </div>
      ) : null}

      <ol className="tl-batch-list">
        {visible.map(({ timestamp, rows }) => (
          <li key={`${timestamp.rawValue}-${timestamp.epochMs}`} className="tl-batch-group">
            <span className="tl-batch-raw">{timestamp.rawValue}</span>
            <div className="tl-batch-rows">
              {rows.map((row) => (
                <div key={row.timezoneId} className="tl-batch-row">
                  <span className="tl-batch-time">
                    {row.dateTimeText} {row.offsetText}
                  </span>
                  <span className="tl-batch-zone">{row.timezoneId}</span>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
