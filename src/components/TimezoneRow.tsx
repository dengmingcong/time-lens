import { useEffect, useRef, useState } from 'react';
import { Check, Copy, GripVertical, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import MixedScriptText from '@/components/MixedScriptText';
import { cn } from '@/lib/utils';
import type { ReorderHandleProps } from '@/components/use-reorder';

/** 复制反馈的持续时长（毫秒）。 */
const COPY_FEEDBACK_MS = 2000;

interface TimezoneRowProps {
  /** IANA 时区 ID（React key 与拖拽定位）。 */
  timezoneId: string;
  /** 完整格式标签：`(UTC+08:00) Asia/Shanghai`。 */
  label: string;
  /** 按用户格式渲染出的时间字符串。 */
  timeText: string;
  /** 是否**可以**删除（只剩 1 条时不可删 —— 清单至少要留 1 条）。 */
  canDelete: boolean;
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
 * - 第 1 行 = 时区名
 * - 第 2 行 = 时间字符串 + **操作区**（复制 / 删除）
 * - 删除 MUST 为**行内确认**（原地替换操作区），MUST NOT 使用弹窗。
 * - 拖拽**仅**由左侧手柄发起（避免与文本选择冲突）。
 *
 * ## 操作区为什么在第 2 行
 *
 * 复制按钮复制的是**第 2 行的时间串** —— 把它放在时间串旁边，
 * 用户一眼就知道「复制的是这个」；删除按钮跟在它**后面**（最右），
 * 破坏性动作排在最后。
 *
 * 两个按钮之间留 **8px**（`gap-2`）：NN/g《Dangerous UX: Consequential
 * Options Close to Benign Options》要求破坏性动作与无害动作**拉开距离**
 * —— 贴着排容易误点。
 *
 * ## 删除按钮为什么一直都在
 *
 * 按钮**永远渲染**（只剩 1 条时**禁用 + tooltip 说明**）：
 * - 布局永远稳定（MUST NOT 靠「少一个按钮」来对齐，MUST NOT 留空位）；
 * - 「为什么不让我删」有解释，而不是让用户猜。
 *
 * ⚠️ 用 `aria-disabled` 而不是 `disabled`：原生 `disabled` 的按钮
 * **不派发指针事件** → tooltip 弹不出来，用户永远看不到原因。
 */
export default function TimezoneRow({
  timezoneId,
  label,
  timeText,
  canDelete,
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
        //   ② 其余行变暗
        dragging && 'z-10 rounded-lg bg-accent shadow-lg ring-1 ring-inset ring-foreground/20',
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
        {/* 第 1 行：时区名 */}
        <div className="flex items-center gap-2">
          <span className="truncate text-xs font-semibold text-card-foreground" title={label}>
            {label}
          </span>
        </div>

        {/* 第 2 行：时间字符串 + 操作区（复制 / 删除） */}
        <div className="flex items-center justify-between gap-2">
          {/*
           * 时间字符串用 `MixedScriptText` 渲染 —— 用户的格式里可能带汉字
           * （如 `YYYY年MM月DD日 HH:mm:ss`），汉字是全角、两侧零留白，
           * 跟数字贴在一起看着很挤（用户反馈：「英文和中文显得特别挤」）。
           */}
          <span className="truncate font-mono text-xs tabular-nums text-muted-foreground">
            <MixedScriptText text={timeText} />
          </span>

          {deleting ? (
            /*
             * 删除确认 —— **原地替换操作区**（契约约束 28：行内确认，MUST NOT 用弹窗）。
             */
            <span className="flex shrink-0 items-center gap-1">
              <span className="text-xs text-muted-foreground">Delete this timezone?</span>
              <Button type="button" variant="destructive" size="xs" onClick={onConfirmDelete}>
                Delete
              </Button>
              <Button type="button" variant="ghost" size="xs" onClick={onCancelDelete}>
                Cancel
              </Button>
            </span>
          ) : (
            <span className="flex shrink-0 items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="h-6 w-6 shrink-0 text-muted-foreground hover:bg-accent hover:text-foreground"
                aria-label="Copy this time"
                onClick={handleCopy}
              >
                {copied ? <Check className="text-emerald-600 dark:text-emerald-400" /> : <Copy />}
              </Button>

              {/*
               * 删除 —— 垃圾桶图标（业界通用的「删除」符号），**排在最后**（最右），
               * 与复制之间留 8px。破坏性动作 MUST 离无害动作远一点。
               */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className={cn(
                      'h-6 w-6 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive',
                      // 不可删时**变淡**（不是隐藏）—— 原因由 tooltip 说明
                      !canDelete && 'opacity-60 hover:bg-transparent hover:text-muted-foreground',
                    )}
                    aria-disabled={canDelete ? undefined : true}
                    aria-label="Delete this timezone"
                    onClick={() => {
                      if (!canDelete) {
                        return;
                      }
                      onRequestDelete();
                    }}
                  >
                    <Trash2 />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  {canDelete ? 'Remove this time zone' : 'At least one time zone is kept'}
                </TooltipContent>
              </Tooltip>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
