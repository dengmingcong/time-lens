import { useCallback } from 'react';

import { formatZoneLine } from '@/lib/datetime-format';
import { formatTimezoneLabel } from '@/lib/timezone-format';
import TimezoneRow from '@/components/TimezoneRow';
import { useReorder } from '@/components/use-reorder';
import type { TimezoneConfig } from '@/shared/types';

interface TimezoneListProps {
  /** 已配置的时区（顺序即展示顺序）。 */
  timezones: TimezoneConfig[];
  /** 当前时刻（Unix 毫秒）。 */
  epochMs: number;
  /** 用户当前所选的格式串。 */
  pattern: string;
  /** 处于「行内删除确认」态的行 ID。 */
  deletingId: string | null;
  /** 拖拽结束后写回新顺序。 */
  onReorder: (orderedIds: string[]) => void;
  /** 进入行内删除确认态。 */
  onRequestDelete: (timezoneId: string) => void;
  /** 取消行内删除确认。 */
  onCancelDelete: () => void;
  /** 确认删除。 */
  onConfirmDelete: (timezoneId: string) => void;
  /** 复制某一行的时间文本。 */
  onCopy: (timezoneId: string, text: string) => void;
}

/**
 * 时区清单 —— 弹窗内**唯一**的滚动容器由外层卡片承担（契约约束 10 / 11）。
 *
 * 本组件只渲染**行**（外层卡片负责 `flex: 1 1 auto` + `min-height: 0` +
 * `overflow-y: auto`）；行之间用分隔线区分，不再各自带边框。
 *
 * ⚠️ 第 2 行显示的内容 MUST 与「复制」写入剪贴板的内容**逐字一致**
 * （`日期时间 + ' ' + UTC 偏移`）—— 偏移量按**当前时刻**计算，
 * 因此夏令时切换时会自动变化（契约约束 23-b）。
 */
export default function TimezoneList({
  timezones,
  epochMs,
  pattern,
  deletingId,
  onReorder,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
  onCopy,
}: TimezoneListProps): React.JSX.Element {
  const { orderedItems, draggingId, getHandleProps } = useReorder(timezones, onReorder);

  const handleCopy = useCallback(
    (timezoneId: string) => {
      const { dateTimeText, offsetText } = formatZoneLine(epochMs, timezoneId, pattern);
      onCopy(timezoneId, `${dateTimeText} ${offsetText}`);
    },
    [epochMs, pattern, onCopy],
  );

  if (orderedItems.length === 0) {
    return (
      <div className="px-3 py-6 text-center text-xs text-muted-foreground">
        No time zones yet — add one below to start converting.
      </div>
    );
  }

  return (
    <div className="divide-y divide-border" data-testid="timezone-list">
      {orderedItems.map((timezone, index) => {
        const { dateTimeText, offsetText } = formatZoneLine(epochMs, timezone.id, pattern);
        return (
          <TimezoneRow
            key={timezone.id}
            timezoneId={timezone.id}
            label={formatTimezoneLabel(epochMs, timezone.id)}
            timeText={`${dateTimeText} ${offsetText}`}
            isFirst={index === 0}
            deleting={deletingId === timezone.id}
            dragging={draggingId === timezone.id}
            dragHandleProps={getHandleProps(timezone.id)}
            onRequestDelete={() => onRequestDelete(timezone.id)}
            onCancelDelete={onCancelDelete}
            onConfirmDelete={() => onConfirmDelete(timezone.id)}
            onCopy={() => handleCopy(timezone.id)}
          />
        );
      })}
    </div>
  );
}
