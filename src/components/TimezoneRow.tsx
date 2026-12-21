import { useEffect, useRef, useState } from 'react';
import { Check, Copy, GripVertical, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ReorderHandleProps } from '@/components/use-reorder';

/** 复制反馈的持续时长（毫秒）。 */
const COPY_FEEDBACK_MS = 2000;

interface TimezoneRowProps {
  /** IANA 时区 ID（React key 与拖拽定位）。 */
  timezoneId: string;
  /** 完整格式标签：`(UTC+08:00) Asia/Shanghai - Beijing, Shanghai`。 */
  label: string;
  /** 按用户格式渲染出的时间字符串。 */
  timeText: string;
  /** 是否为清单的**第 1 行**（第 1 行 MUST NOT 渲染删除按钮）。 */
  isFirst: boolean;
  /** 是否处于「行内删除确认」态。 */
  deleting: boolean;
  /** 正在被拖拽。 */
  dragging: boolean;
  /** 是否处于「有行正在被拖拽」的状态（其余行变暗，让被拖的那行更突出）。 */
  dimmed: boolean;
  /** 拖拽过程中的视觉位移（px）—— 0 表示不动。 */
  offset: number;
  /** 拖拽手柄的 props（仅手柄可发起拖拽）。 */
  dragHandleProps: ReorderHandleProps;
  /** 进入行内删除确认态。 */
  onRequestDelete: () => void;
  /** 取消行内删除确认。 */
  onCancelDelete: () => void;
  /** 确认删除。 */
  onConfirmDelete: () => void;
  /** 复制该行的时间文本。 */
  onCopy: () => void;
}

/**
 * 时区行 —— 两行结构（契约约束 23~30）。
 *
 * - 第 1 行 = 完整格式时区名 + 删除按钮
 * - 第 2 行 = 时间字符串（`muted-foreground`）+ 复制按钮
 * - 删除 MUST 为**行内确认**（原地替换操作区），MUST NOT 使用弹窗。
 * - 拖拽**仅**由左侧手柄发起（避免与文本选择冲突）。
 */
export default function TimezoneRow({
  timezoneId,
  label,
  timeText,
  isFirst,
  deleting,
  dragging,
  dimmed,
  offset,
  dragHandleProps,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
  onCopy,
}: TimezoneRowProps): React.JSX.Element {
  // 复制反馈由本组件自行维护：点击后图标变对勾，约 2 秒后复原（FR-038）
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const handleCopy = (): void => {
    onCopy();
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), COPY_FEEDBACK_MS);
  };

  return (
    <div
      data-reorder-id={timezoneId}
      style={offset !== 0 ? { transform: `translateY(${offset}px)` } : undefined}
      className={cn(
        'relative flex items-start gap-1 px-2 py-2',
        // 位移要有过渡（让位的行「滑开」），但被拖的行 MUST NOT 有过渡
        // —— 否则它会「追着」手指跑，手感发飘。
        dragging
          ? 'transition-none'
          : 'transition-[color,background-color,border-color,transform] duration-200 ease-out',
        !dragging && !dimmed && 'hover:bg-accent/40',
        // ⚠️ MUST NOT 用 `scale` 之类的变换做「拖起来」的效果 ——
        // 变换会让行**比容器宽**，清单区随即冒出横向滚动条（契约约束 10-a）。
        // 「被拿起来」的视觉 MUST 用**不改变尺寸**的手段表达：
        //   ① 阴影 + 圆角 + 实底色（像一张浮起来的卡片）
        //   ② 左侧强调条（`before` 伪元素，不占布局）
        //   ③ 其余行变暗
        dragging &&
          'z-10 rounded-lg bg-accent shadow-lg ring-1 ring-inset ring-foreground/20 before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-primary before:content-[""]',
        !dragging && dimmed && 'opacity-55',
      )}
    >
      <span
        {...dragHandleProps}
        className={cn(
          dragHandleProps.className,
          'mt-0.5 flex h-6 w-4 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground/60 hover:text-muted-foreground',
        )}
      >
        <GripVertical className="h-4 w-4" aria-hidden="true" />
      </span>

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {/* 第 1 行：完整格式时区名 + 删除按钮 */}
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-xs font-semibold text-card-foreground" title={label}>
            {label}
          </span>

          {deleting ? (
            <span className="flex shrink-0 items-center gap-1">
              <span className="text-xs text-muted-foreground">Delete this timezone?</span>
              <Button type="button" variant="destructive" size="xs" onClick={onConfirmDelete}>
                Delete
              </Button>
              <Button type="button" variant="ghost" size="xs" onClick={onCancelDelete}>
                Cancel
              </Button>
            </span>
          ) : isFirst ? null : (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="h-6 w-6 shrink-0 text-muted-foreground/70 hover:bg-destructive/10 hover:text-destructive"
              aria-label="Delete this timezone"
              onClick={onRequestDelete}
            >
              <X />
            </Button>
          )}
        </div>

        {/* 第 2 行：时间字符串 + 复制按钮 */}
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-mono text-xs tabular-nums text-muted-foreground">
            {timeText}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="h-6 w-6 shrink-0"
            aria-label="Copy this time"
            onClick={handleCopy}
          >
            {copied ? <Check className="text-emerald-600 dark:text-emerald-400" /> : <Copy />}
          </Button>
        </div>
      </div>
    </div>
  );
}
