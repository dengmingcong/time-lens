import { useCallback } from 'react';

import { formatDateTime, formatUtcOffset } from '@/lib/datetime-format';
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
 * 时区清单 —— 弹窗内**唯一**的滚动容器（契约约束 10 / 11）。
 *
 * `flex: 1 1 auto` + `min-height: 0` + `overflow-y: auto` 是 flex 子项能收缩并
 * 承接滚动的前提。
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
      const dateTimeText = formatDateTime(epochMs, timezoneId, pattern);
      const offsetText = formatUtcOffset(epochMs, timezoneId);
      onCopy(timezoneId, `${dateTimeText} ${offsetText}`);
    },
    [epochMs, pattern, onCopy],
  );

  if (orderedItems.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center px-4 py-6 text-center text-xs text-muted-foreground">
        No time zones yet — add one below to start converting.
      </div>
    );
  }

  return (
    <div
      className="flex min-h-0 flex-1 select-none flex-col gap-0.5 overflow-y-auto"
      data-testid="timezone-list"
    >
      {orderedItems.map((timezone, index) => (
        <TimezoneRow
          key={timezone.id}
          timezoneId={timezone.id}
          label={formatTimezoneLabel(epochMs, timezone.id)}
          timeText={formatDateTime(epochMs, timezone.id, pattern)}
          isFirst={index === 0}
          deleting={deletingId === timezone.id}
          dragging={draggingId === timezone.id}
          dragHandleProps={getHandleProps(timezone.id)}
          onRequestDelete={() => onRequestDelete(timezone.id)}
          onCancelDelete={onCancelDelete}
          onConfirmDelete={() => onConfirmDelete(timezone.id)}
          onCopy={() => handleCopy(timezone.id)}
        />
      ))}
    </div>
  );
}
