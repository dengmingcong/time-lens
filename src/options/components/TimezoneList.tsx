import type { TimezoneConfig } from '../../shared/types';

interface Props {
  /** 已配置的时区列表（`order` 已压紧）。 */
  timezones: TimezoneConfig[];
  /** 删除时的回调（参数为 canonical IANA ID）。 */
  onRemove: (timezoneId: string) => void;
  /** 写入进行中：禁用所有交互按钮。 */
  busy?: boolean;
}

/**
 * 已配置时区列表。
 *
 * 契约依据：spec.md US2 场景 1/3/4、data-model.md §2.1。
 *
 * - 每个时区以 **IANA ID 为主标签**、`displayName` 为辅助说明。
 * - 删除后剩余项的 `order` 由写入链路压紧为 `0..n-1`（见 `timezone-actions.ts`）。
 *
 * ⚠️ 本组件**不含**「添加时区」入口 —— 该入口是 `TimezonePicker`（US3），
 * 由 `App.tsx` 在「列表达 3 项时 MUST NOT 渲染」的条件下挂载
 * （spec.md US2 场景 3 / FR-004）。
 */
export default function TimezoneList({ timezones, onRemove, busy = false }: Props) {
  if (timezones.length === 0) {
    return <p className="tl-empty">尚未配置时区，弹窗将显示浏览器本地时区。</p>;
  }

  return (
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
  );
}
