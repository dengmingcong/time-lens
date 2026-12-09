import { useMemo, useState } from 'react';
import { searchTimezones } from '../../lib/timezone';

interface Props {
  /** 选中某个时区时的回调（参数为 canonical IANA ID）。 */
  onSelect: (timezoneId: string) => void;
  /** 已配置的时区 ID（用于标记「已添加」，避免重复添加）。 */
  configured: readonly string[];
  /** 写入进行中：禁用交互。 */
  disabled?: boolean;
}

/**
 * 时区搜索选择器。
 *
 * 行为：
 * 1. 输入即检索（`searchTimezones`，空格分隔的多词为 AND 语义）。
 * 2. 结果最多 50 条（由 `searchTimezones` 截断）。
 * 3. 命中项以 **IANA ID 为主标签**、CLDR 显示名为辅助说明（与列表一致）。
 * 4. 已配置的时区标记「已添加」且不可点击（写入链路本身也是幂等的）。
 *
 * ⚠️ 检索是**纯内存线性扫描**（419 条目录逐条做 `String.includes`）：
 * 不引入倒排索引等加速结构，也不把检索结果写入任何持久化存储。
 *
 * ⚠️ **MUST NOT 在挂载时预热时区目录**（contracts/popup-layout.md §4.1
 * 约束 27）：419 个时区的显示名各需构造一个 `Intl.DateTimeFormat`，实测
 * 约 65ms —— 占弹窗 100ms 预算的三分之二，而弹窗高频打开、搜索低频。
 * 目录改为按需构建（`src/lib/timezone.ts` 的懒构建逻辑已实现），
 * 首次检索实测 ≈66ms，仍在 100ms 内（约束 29）。
 */
export default function TimezonePicker({ onSelect, configured, disabled = false }: Props) {
  const [query, setQuery] = useState('');

  const trimmed = query.trim();

  const results = useMemo(() => (trimmed ? searchTimezones(trimmed) : []), [trimmed]);

  const configuredSet = useMemo(() => new Set(configured), [configured]);

  const handleSelect = (timezoneId: string): void => {
    onSelect(timezoneId);
    setQuery('');
  };

  return (
    <div className="tl-picker">
      <input
        type="search"
        className="tl-input"
        value={query}
        placeholder="搜索时区名称、城市名或 IANA ID，如 New York、Tokyo、Asia/Tokyo"
        onChange={(event) => setQuery(event.target.value)}
        disabled={disabled}
        aria-label="搜索时区"
      />

      {results.length > 0 ? (
        <ul className="tl-results">
          {results.map((item) => {
            const already = configuredSet.has(item.id);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className="tl-result"
                  onClick={() => handleSelect(item.id)}
                  disabled={disabled || already}
                >
                  <span className="tl-result-main">
                    <span className="tl-list-label">{item.id}</span>
                    <span className="tl-list-sub">{item.displayName}</span>
                  </span>
                  {already ? <span className="tl-tag">已添加</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : trimmed ? (
        <p className="tl-empty">未找到匹配的时区</p>
      ) : (
        <p className="tl-empty">输入关键词以搜索时区，最多显示 50 条结果。</p>
      )}
    </div>
  );
}
