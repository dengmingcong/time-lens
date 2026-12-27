import { useCallback } from 'react';

import { formatDateTime } from '@/lib/datetime-format';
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
 * ⚠️ 第 2 行 MUST **严格按用户选中的格式**渲染（契约约束 23-b）——
 * 不得额外拼接 UTC 偏移量。需要偏移量时，用户可以在自己的格式串里
 * 写 `Z`（`-0500`）或 `ZZ`（`-05:00`）。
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
  const { orderedItems, draggingId, getHandleProps, getItemOffset } = useReorder(
    timezones,
    onReorder,
  );

  const handleCopy = useCallback(
    (timezoneId: string) => {
      // 复制的内容 = 列表里显示的内容（所见即所得）
      onCopy(timezoneId, formatDateTime(epochMs, timezoneId, pattern));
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
      {orderedItems.map((timezone) => (
        <TimezoneRow
          key={timezone.id}
          timezoneId={timezone.id}
          label={formatTimezoneLabel(epochMs, timezone.id)}
          timeText={formatDateTime(epochMs, timezone.id, pattern)}
          /*
           * 只剩 1 条时**不可删** —— 清单至少要留 1 条（FR-039）。
           *
           * ⚠️ 早先的规则是「**第 1 行**不能删」，那既不是 FR-039 的本意，
           * 也让「为什么这一行不能删」说不清；现在按**「删掉就没了」**判断，
           * 按钮**一直渲染**，不可删时禁用 + tooltip 说明原因。
           */
          canDelete={orderedItems.length > 1}
          deleting={deletingId === timezone.id}
          dragging={draggingId === timezone.id}
          dimmed={draggingId !== null && draggingId !== timezone.id}
          offset={getItemOffset(timezone.id)}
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
