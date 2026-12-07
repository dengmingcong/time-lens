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

const styles = {
  title: {
    margin: '0 0 6px',
    fontSize: '12px',
    fontWeight: '600',
    color: '#374151',
  },
  row: {
    margin: '0 0 4px',
    fontSize: '12px',
    color: '#111827',
  },
  zone: {
    fontSize: '11px',
    color: '#9ca3af',
  },
  empty: {
    margin: '0 0 8px',
    fontSize: '12px',
    color: '#6b7280',
  },
  link: {
    margin: '6px 0 0',
    padding: 0,
    border: 'none',
    background: 'none',
    color: '#2563eb',
    font: '12px system-ui, -apple-system, "Segoe UI", sans-serif',
    cursor: 'pointer',
    textDecoration: 'underline',
  },
};

/**
 * 各时区当前时间预览。
 *
 * 按用户配置的时区列表渲染；**未配置任何时区**时回退显示浏览器本地时区一行
 * （回退只发生在渲染层，不写入存储）。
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
    <div>
      <p style={styles.title}>当前时间</p>

      {!loaded ? null : rows.length === 0 ? (
        <p style={styles.empty}>暂无可预览的时区</p>
      ) : (
        rows.map((row) => (
          <p key={row.timezoneId} style={styles.row}>
            {row.dateTimeText} {row.offsetText} <span style={styles.zone}>{row.timezoneId}</span>
          </p>
        ))
      )}

      <button
        type="button"
        style={styles.link}
        onClick={() => {
          void chrome.runtime.openOptionsPage();
        }}
      >
        打开设置
      </button>
    </div>
  );
}
