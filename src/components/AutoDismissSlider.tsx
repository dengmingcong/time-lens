import { Slider } from '@/components/ui/slider';
import {
  AUTO_DISMISS_STEP_MS,
  MAX_AUTO_DISMISS_MS,
  MIN_AUTO_DISMISS_MS,
} from '../shared/constants';

interface AutoDismissSliderProps {
  /** 当前时长（毫秒）。 */
  value: number;
  /** 调整后**立即生效**（MUST NOT 需要额外的保存动作）。 */
  onValueChange: (value: number) => void;
}

/**
 * 轨道**画出来**的起点 —— 比真实的最小值小**一格**。
 *
 * ⚠️ 目的：最小值（3 秒）MUST NOT 显示在**最左端** —— 那样一眼看去像
 * 「设置值是 0」（用户反馈：「最小值是 3 的时候，不能像现在这样显示在最左端，
 * 因为这样让人感觉设置值是 0。最小值是 3，不能减小，但是要显示已拖动过一段距离。」）。
 *
 * 做法：轨道从 **2 秒**起画 —— 那一格**永远选不到**（拖过去会被夹回 3 秒）——
 * 于是 3 秒时滑块停在 **12.5%** 的位置，左边留下一小段**已填充**的短条，
 * 一眼能看出「已经拖过一段」，而不是「归零」。
 *
 * ⚠️ 3 秒仍然**不能减小**：`onValueChange` 会把值夹回真实下限（`MIN_AUTO_DISMISS_MS`）。
 */
export const AUTO_DISMISS_VISUAL_MIN_MS = MIN_AUTO_DISMISS_MS - AUTO_DISMISS_STEP_MS;

/** 把毫秒渲染成秒（保留一位小数）。 */
function formatSeconds(milliseconds: number): string {
  const seconds = milliseconds / 1000;
  return `${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)}s`;
}

/** 把滑块给出的值夹到**真实**值域（视觉下限那一格选不到）。 */
function clampAutoDismissMs(milliseconds: number): number {
  return Math.min(MAX_AUTO_DISMISS_MS, Math.max(MIN_AUTO_DISMISS_MS, milliseconds));
}

/**
 * 页面内浮层的自动消失时长滑块（FR-027 / FR-028）。
 *
 * - MUST 用 shadcn `Slider`；右侧 MUST **显示当前值**（如 `5s`）。
 * - 范围 `[3000, 10000]` 毫秒（**上限 10 秒**）。
 * - 调整 MUST **即时生效**。
 * - ⚠️ 轨道从 **2 秒**起画（见 `VISUAL_MIN_MS`）—— 最小值 3 秒 MUST NOT 停在
 *   **最左端**（那看着像「设置值是 0」）。
 */
export default function AutoDismissSlider({
  value,
  onValueChange,
}: AutoDismissSliderProps): React.JSX.Element {
  return (
    <div className="flex items-center gap-3">
      <Slider
        value={[value]}
        min={AUTO_DISMISS_VISUAL_MIN_MS}
        max={MAX_AUTO_DISMISS_MS}
        step={AUTO_DISMISS_STEP_MS}
        // 无障碍上报的最小值 MUST 是**能选到的那个**（3 秒），不是轨道画出来的起点
        thumbProps={{ 'aria-valuemin': MIN_AUTO_DISMISS_MS }}
        aria-label="Auto-dismiss duration"
        className="flex-1"
        onValueChange={(next) => {
          const candidate = next[0];
          if (typeof candidate === 'number') {
            onValueChange(clampAutoDismissMs(candidate));
          }
        }}
      />
      <span className="w-10 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">
        {formatSeconds(value)}
      </span>
    </div>
  );
}
