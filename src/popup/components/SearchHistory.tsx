import { getTimezoneCatalogItem } from '../../lib/timezone';
import type { SearchHistoryEntry } from '../../shared/types';

interface Props {
  /** 搜索历史条目（已按 `searchedAt` 倒序）。 */
  entries: SearchHistoryEntry[];
  /** 点击某条历史时的回调（快速加入配置列表）。 */
  onSelect: (timezoneId: string) => void;
  /** 清空历史时的回调。 */
  onClear: () => void;
  /** 写入进行中：禁用交互。 */
  disabled?: boolean;
}

/** 把搜索时间格式化为本地日期时间文本。 */
function formatSearchedAt(searchedAt: number): string {
  if (!Number.isFinite(searchedAt) || searchedAt <= 0) {
    return '—';
  }
  return new Date(searchedAt).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * 搜索历史 —— 最近 10 条，按 `useCount` **降序** → `searchedAt` **降序**展示。
 *
 * 契约依据：spec.md US3 场景 2/3/4、data-model.md §2.4、
 * contracts/search-history-sorting.md §4。
 *
 * - 点击条目 → 快速把该时区加入配置列表（已满 3 个时由调用方给出中文提示）。
 * - 「清空历史」入口 → 清空 `settings.searchHistory`。
 * - 条目辅助信息里追加**使用次数**（如「用过 3 次」）—— 让「智能排序」对用户
 *   可见（否则用户看不到排序依据）。主标签（IANA ID）与点击行为保持不变。
 */
export default function SearchHistory({ entries, onSelect, onClear, disabled = false }: Props) {
  return (
    <section className="tl-section">
      <div className="tl-section-head">
        <h2 className="tl-section-title">搜索历史</h2>
        {entries.length > 0 ? (
          <button
            type="button"
            className="tl-button tl-button-ghost"
            onClick={onClear}
            disabled={disabled}
          >
            清空历史
          </button>
        ) : null}
      </div>
      <p className="tl-section-hint">
        最近搜索过的时区，点击可快速加入配置列表（最多保留 10 条，按使用次数排序）。
      </p>

      {entries.length === 0 ? (
        <p className="tl-empty">暂无搜索历史。</p>
      ) : (
        <ul className="tl-list">
          {entries.map((entry) => {
            const item = getTimezoneCatalogItem(entry.timezoneId);
            return (
              <li key={entry.timezoneId} className="tl-list-row">
                <button
                  type="button"
                  className="tl-result tl-result-flat"
                  onClick={() => onSelect(entry.timezoneId)}
                  disabled={disabled}
                >
                  <span className="tl-result-main">
                    <span className="tl-list-label">{entry.timezoneId}</span>
                    <span className="tl-list-sub">
                      {item?.displayName ?? '—'} · 用过 {entry.useCount} 次
                    </span>
                  </span>
                </button>
                <span className="tl-time">{formatSearchedAt(entry.searchedAt)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
