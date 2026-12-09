import { useEffect, useState } from 'react';
import { getDateTimeFormat, getTimezones } from '../../shared/storage';
import { formatZoneLine } from '../../lib/datetime-format';
import type { DateTimeFormatId } from '../../shared/types';

/** 一行预览。 */
interface PreviewRow {
  timezoneId: string;
  dateTimeText: string;
  offsetText: string;
}

/**
 * 各时区当前时间预览。
 *
 * 按用户配置的时区列表渲染；**未配置任何时区**时回退显示浏览器本地时区一行
 * （回退只发生在渲染层，不写入存储）。
 *
 * 样式一律走 `src/popup/popup.css` 的 class（contracts/popup-layout.md §5.1
 * 约束 32~33）。
 *
 * ⚠️ v0.3.0 起本组件**不再有「打开设置」链接** —— 独立设置页已彻底移除
 * （FR-011），扩展内 MUST NOT 存在任何指向已删除页面的链接（约束 37）。
 */
export default function QuickPreview() {
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const [timezones, formatId] = await Promise.all([getTimezones(), getDateTimeFormat()]);
      if (cancelled) {
        return;
      }

      const now = Date.now();
      const ids =
        timezones.length > 0
          ? timezones.map((timezone) => timezone.id)
          : [Intl.DateTimeFormat().resolvedOptions().timeZone];

      setRows(
        ids.map((timezoneId) => ({
          timezoneId,
          ...formatZoneLine(now, timezoneId, formatId as DateTimeFormatId),
        })),
      );
      setLoaded(true);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="tl-preview">
      <p className="tl-preview-title">当前时间</p>

      {!loaded ? null : rows.length === 0 ? (
        <p className="tl-empty">暂无可预览的时区</p>
      ) : (
        rows.map((row) => (
          <p key={row.timezoneId} className="tl-preview-row">
            {row.dateTimeText} {row.offsetText}{' '}
            <span className="tl-preview-zone">{row.timezoneId}</span>
          </p>
        ))
      )}
    </div>
  );
}
