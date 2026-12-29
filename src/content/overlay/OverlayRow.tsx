import * as React from 'react';
import { Check, Copy } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ZoneRow } from '../popup-render';
import { OVERLAY_COPY_BUTTON_CLASS, OVERLAY_HAIRLINE_CLASS } from './overlay-classes';

/**
 * 浮层里的**一个时区行** —— 标签 + 本地时间（+ 行内复制，FR-030 / FR-031）。
 *
 * 契约：`contracts/overlay-ui.md` §3、§4.1。
 *
 * 六条硬性约束：
 *
 * 1. 标签 `(UTC+08:00) Asia/Shanghai` 是 **11px / 500 / 淡色**（`--muted-foreground`）；
 * 2. 本地时间是 **13.5px / 常规字重**（`--foreground`）+ 偏移量 —— **MUST NOT
 *    加粗**（用户拍板）：加粗让整行读起来「很重」，也把字重这一层差异吃掉了
 *    —— 层级靠**字号 + 颜色**拉开即可（标签 11px 淡色 vs 数值 13.5px 常规色）；
 * 3. 数字 MUST 用 `font-variant-numeric: tabular-nums`（等宽数字，跳动时不抖）；
 * 4. **复制图标 MUST 靠右成一条固定的操作轨道**（28×28，所有行严格对齐）——
 *    「所见即所得」：用户一眼能看出复制的是哪一行；
 * 5. 行之间 MUST 有一条**品牌淡色发丝线**（末行没有）—— 否则多行会糊成一段；
 * 6. 点击复制**该行自己**显示的文本 —— MUST NOT 复制第一行（O16）。
 *
 * ⚠️ 复制成功/失败的反馈沿用 v0.2.0 的语义（就地反馈、不新增 DOM 节点），
 *    只是载体从「按钮文案」换成了「图标」—— 图标按钮没有文案可改。
 */

/** 复制成功后图标复原的时长（毫秒）。 */
const COPY_FEEDBACK_MS = 1500;
/** 复制失败后图标复原的时长（毫秒）。 */
const COPY_FAILURE_FEEDBACK_MS = 2000;

/** 行内复制按钮的状态。 */
type CopyState = 'idle' | 'copied' | 'failed';

/** 一个时区行的属性。 */
export interface OverlayRowProps {
  /** 这一行的数据。 */
  row: ZoneRow;
  /**
   * 复制回调 —— 返回是否成功。
   *
   * MUST NOT 在这里直接写剪贴板：剪贴板策略（主路径 + 回退 + 抑制窗口）
   * 由入口统一掌握（`popup-actions.ts` 的 `writeToClipboard`）。
   */
  onCopy: (row: ZoneRow) => void | Promise<boolean>;
}

/** 浮层里的一个时区行。 */
export function OverlayRow({ row, onCopy }: OverlayRowProps) {
  const [state, setState] = React.useState<CopyState>('idle');
  const timerRef = React.useRef(0);

  React.useEffect(
    () => () => {
      window.clearTimeout(timerRef.current);
    },
    [],
  );

  const handleCopy = async (): Promise<void> => {
    const ok = await onCopy(row);
    setState(ok ? 'copied' : 'failed');

    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(
      () => setState('idle'),
      ok ? COPY_FEEDBACK_MS : COPY_FAILURE_FEEDBACK_MS,
    );
  };

  return (
    <div
      data-slot="overlay-row"
      className={cn(
        'flex items-center justify-between gap-[12px] border-b px-[14px] py-[10px] transition-colors last:border-b-0',
        OVERLAY_HAIRLINE_CLASS,
        // 悬停底色 —— 品牌淡蓝；顺带告诉用户「这一行是可交互的」
        // ⚠️ MUST 写成**字面量** —— Tailwind 扫的是源码里的完整类名字符串，
        //   模板插值出来的类名它扫不到（`hover:${OVERLAY_SOFT_BG_CLASS}` 是无效的）。
        'hover:bg-[hsl(var(--overlay-tint-soft))]',
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
        <div
          data-slot="overlay-label"
          className="truncate text-[11px] font-medium leading-[1.3] text-muted-foreground"
        >
          <span data-slot="overlay-label-offset">({row.utcOffsetLabel}) </span>
          <span data-slot="overlay-label-zone">{row.timezoneId}</span>
        </div>
        <div
          data-slot="overlay-time"
          className="truncate text-[13.5px] leading-[1.35] tracking-[-0.01em] text-foreground tabular-nums"
        >
          {/* ⚠️ 尾随空格：flex 会把 flex 项的尾随空白**裁掉**（视觉上仍是 4px 的
              gap），但 `textContent` MUST 保留它 —— 复制出来的文本与屏幕上看到的
              一致（「所见即所得」，FR-031）。 */}
          <span data-slot="overlay-time-text">{`${row.dateTimeText} `}</span>
          <span data-slot="overlay-shift">{row.offsetText}</span>
        </div>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Copy this row"
        data-state={state}
        className={cn(
          OVERLAY_COPY_BUTTON_CLASS,
          'text-muted-foreground hover:text-primary',
          'hover:bg-[hsl(var(--overlay-tint-soft))]',
          state === 'copied' &&
            'bg-[hsl(var(--overlay-success-soft))] text-[hsl(var(--overlay-success))]',
          state === 'failed' && 'bg-destructive/10 text-destructive',
        )}
        onClick={() => void handleCopy()}
      >
        {state === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      </Button>
    </div>
  );
}
