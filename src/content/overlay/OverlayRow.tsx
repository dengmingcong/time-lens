import * as React from 'react';
import { Check, Copy } from 'lucide-react';

import { Button } from '@/components/ui/button';
import type { ZoneRow } from '../popup-render';
import { OVERLAY_ICON_BUTTON_CLASS } from './overlay-classes';

/**
 * 浮层里的**一个时区行** —— 标签 + 本地时间（+ 行内复制，FR-030 / FR-031）。
 *
 * 契约：`contracts/overlay-ui.md` §3、§4.1。
 *
 * 五条硬性约束：
 *
 * 1. 标签 `(UTC+08:00) Asia/Shanghai` 是 **12px 淡色**（`--muted-foreground`）；
 * 2. 本地时间是 **14px 常规色**（`--foreground`）+ 偏移量；
 * 3. 数字 MUST 用 `font-variant-numeric: tabular-nums`（等宽数字，跳动时不抖）；
 * 4. **复制图标 MUST 与日期时间同一行**（紧跟在偏移量后面）——
 *    「所见即所得」：用户一眼能看出复制的是哪一行；
 * 5. 点击复制**该行自己**显示的文本 —— MUST NOT 复制第一行（O16）。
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
  /**
   * 标签行右侧的附加内容。
   *
   * ⚠️ 现已**不再使用** —— 浮层右上角的「固定 / 关闭」改成了**绝对定位在卡片
   *   角落**（业界主流：Radix 官方示例、Growthbook、Atom Learning），
   *   MUST NOT 再放进某一行里（它们作用于**整个浮层**，不是某一行）。
   */
  header?: React.ReactNode;
}

/** 浮层里的一个时区行。 */
export function OverlayRow({ row, onCopy, header }: OverlayRowProps) {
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
    <div data-slot="overlay-row" className="flex flex-col">
      <div className="flex items-center justify-between gap-[8px]">
        <div
          data-slot="overlay-label"
          className="text-[12px] leading-[1.4] text-muted-foreground">
          <span data-slot="overlay-label-offset">({row.utcOffsetLabel}) </span>
          <span data-slot="overlay-label-zone">{row.timezoneId}</span>
        </div>
        {header}
      </div>
      <div
        data-slot="overlay-time"
        className="flex items-center gap-[4px] text-[14px] leading-[1.4] text-foreground tabular-nums">
        {/* ⚠️ 尾随空格：flex 会把 flex 项的尾随空白**裁掉**（视觉上仍是 4px 的
            gap），但 `textContent` MUST 保留它 —— 复制出来的文本与屏幕上看到的
            一致（「所见即所得」，FR-031）。 */}
        <span data-slot="overlay-time-text">{`${row.dateTimeText} `}</span>
        <span data-slot="overlay-shift">{row.offsetText}</span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Copy this row"
          data-state={state}
          className={`${OVERLAY_ICON_BUTTON_CLASS} ${state === 'failed' ? 'text-destructive' : ''}`}
          onClick={() => void handleCopy()}>
          {state === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </Button>
      </div>
    </div>
  );
}
