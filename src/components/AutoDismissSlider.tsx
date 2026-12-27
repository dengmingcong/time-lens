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
 * 轨道被分成**几格**（每格 1 秒）—— 用户反馈：「将滑块分成 10 格（视觉上能看出来
 * 分割点），默认占 3 格且不能减小」。
 */
const CELL_COUNT = 10;

/**
 * 轨道**画出来**的起点 —— **0 秒**（比真实下限小 3 格）。
 *
 * ⚠️ 目的：最小值（3 秒）MUST NOT 停在**最左端** —— 那样一眼看去像「设置值是 0」
 * （用户反馈：「最小值是 3 的时候，不能像现在这样显示在最左端，因为这样让人感觉
 * 设置值是 0。最小值是 3，不能减小，但是要显示已拖动过一段距离。」）。
 *
 * 做法：轨道从 **0 秒**起画、每格 1 秒 → 3 秒正好停在**第 3 格的右边界**（30%），
 * 左边那 3 格是「**到头了**」的区域（画上斜纹）。
 *
 * ⚠️ 3 秒仍然**不能减小**：`onValueChange` 会把值夹回真实下限（`MIN_AUTO_DISMISS_MS`）。
 */
export const AUTO_DISMISS_VISUAL_MIN_MS = 0;

/** 最小的几格是「到头了」的区域（3 秒 → 前 3 格）。 */
const FLOOR_CELLS = MIN_AUTO_DISMISS_MS / AUTO_DISMISS_STEP_MS;

/** 把毫秒渲染成秒（保留一位小数）。 */
function formatSeconds(milliseconds: number): string {
  const seconds = milliseconds / 1000;
  return `${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)}s`;
}

/** 把滑块给出的值夹到**真实**值域（轨道起点那几格选不到）。 */
function clampAutoDismissMs(milliseconds: number): number {
  return Math.min(MAX_AUTO_DISMISS_MS, Math.max(MIN_AUTO_DISMISS_MS, milliseconds));
}

/**
 * 页面内浮层的自动消失时长滑块（FR-027 / FR-028）。
 *
 * - MUST 用 shadcn `Slider`；右侧 MUST **显示当前值**（如 `5s`）。
 * - 范围 `[3000, 10000]` 毫秒（**上限 10 秒**）。
 * - 调整 MUST **即时生效**。
 * - 轨道分成 **10 格**（每格 1 秒，**分割点可见**）；最前面的 **3 格**是
 *   「**到头了**」的区域（斜纹）—— 最小值 MUST NOT 停在最左端（FR-028）。
 */
export default function AutoDismissSlider({
  value,
  onValueChange,
}: AutoDismissSliderProps): React.JSX.Element {
  /** 每格占轨道的百分比。 */
  const cellPercent = 100 / CELL_COUNT;
  /** 「到头了」那几格占轨道的百分比。 */
  const floorPercent = (FLOOR_CELLS / CELL_COUNT) * 100;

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
        trackChildren={
          <>
            {/*
             * 10 格的**分割点** —— 画在填充条**之上**。
             *
             * 颜色取**中性灰**（50% 灰）：填充条在浅色模式下是近黑、在深色模式下是
             * 近白 —— 只有中灰能在**两种**背景上都看得见。
             */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-10"
              style={{
                backgroundImage: `repeating-linear-gradient(to right, transparent 0, transparent calc(${cellPercent}% - 1px), hsl(0 0% 50% / 0.45) calc(${cellPercent}% - 1px), hsl(0 0% 50% / 0.45) ${cellPercent}%)`,
              }}
            />
            {/*
             * 最前面的 3 格 = 「**到头了**」的区域 → 画上**斜纹**。
             *
             * 同样用中性灰：斜纹盖在填充条上（浅色模式：黑底灰纹；深色模式：白底灰纹）
             * → 两种主题都看得见，且一眼看出「这几格不一样」。
             */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 z-20"
              style={{
                width: `${floorPercent}%`,
                backgroundImage:
                  'repeating-linear-gradient(45deg, hsl(0 0% 50% / 0.55) 0 2px, transparent 2px 5px)',
              }}
            />
          </>
        }
      />
      <span className="w-10 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">
        {formatSeconds(value)}
      </span>
    </div>
  );
}
