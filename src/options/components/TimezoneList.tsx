import { useMemo, useState } from 'react';
import { MAX_TIMEZONES } from '../../shared/constants';
import { getTimezoneCatalog } from '../../lib/timezone';
import type { TimezoneConfig } from '../../shared/types';

interface Props {
  /** 已配置的时区列表（`order` 已压紧）。 */
  timezones: TimezoneConfig[];
  /** 添加时的回调（参数为 canonical IANA ID）。 */
  onAdd: (timezoneId: string) => void;
  /** 删除时的回调（参数为 canonical IANA ID）。 */
  onRemove: (timezoneId: string) => void;
  /** 写入进行中：禁用所有交互按钮。 */
  busy?: boolean;
}

/**
 * 已配置时区列表 + 「添加时区」入口。
 *
 * 契约依据：spec.md US2 场景 1/3/4、data-model.md §2.1。
 *
 * 三条硬性规则：
 *
 * 1. **列表达 3 项时 MUST NOT 渲染「添加时区」入口**（US2 场景 3 / FR-004）。
 * 2. 删除后入口**重新出现**，且剩余项的 `order` 由写入链路压紧为 `0..n-1`。
 * 3. 每个时区以 **IANA ID 为主标签**、`displayName` 为辅助说明
 *    （data-model.md §2.1）。
 *
 * ⚠️ 添加入口用的是**下拉选单**（全量 419 条目录）——US3 会用带搜索框的
 * `TimezonePicker` 替换它。已配置的时区不出现在下拉里，避免重复添加。
 */
export default function TimezoneList({ timezones, onAdd, onRemove, busy = false }: Props) {
  const [selected, setSelected] = useState('');

  const catalog = useMemo(() => getTimezoneCatalog(), []);

  /** 候选 = 全量目录 - 已配置的时区。 */
  const candidates = useMemo(() => {
    const configured = new Set(timezones.map((timezone) => timezone.id));
    return catalog.filter((item) => !configured.has(item.id));
  }, [catalog, timezones]);

  const full = timezones.length >= MAX_TIMEZONES;

  const handleAdd = (): void => {
    if (!selected) {
      return;
    }
    onAdd(selected);
    setSelected('');
  };

  return (
    <section className="tl-section">
      <h2 className="tl-section-title">时区配置</h2>
      <p className="tl-section-hint">
        最多可配置 {MAX_TIMEZONES} 个时区。选中时间戳后，弹窗会同时显示所有已配置时区的本地时间。
      </p>

      {timezones.length === 0 ? (
        <p className="tl-empty">尚未配置时区，弹窗将显示浏览器本地时区。</p>
      ) : (
        <ul className="tl-list">
          {timezones.map((timezone) => (
            <li key={timezone.id} className="tl-list-row">
              <div className="tl-list-main">
                <span className="tl-list-label">{timezone.id}</span>
                <span className="tl-list-sub">{timezone.displayName}</span>
              </div>
              <button
                type="button"
                className="tl-button tl-button-danger"
                onClick={() => onRemove(timezone.id)}
                disabled={busy}
              >
                删除
              </button>
            </li>
          ))}
        </ul>
      )}

      {full ? null : (
        <div className="tl-add">
          <select
            className="tl-select"
            value={selected}
            onChange={(event) => setSelected(event.target.value)}
            disabled={busy}
            aria-label="选择要添加的时区"
          >
            <option value="">请选择时区…</option>
            {candidates.map((item) => (
              <option key={item.id} value={item.id}>
                {item.id}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="tl-button tl-button-primary"
            onClick={handleAdd}
            disabled={busy || !selected}
          >
            添加时区
          </button>
        </div>
      )}
    </section>
  );
}
