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
 * 分隔线的颜色：**不透明**中灰。
 *
 * ⚠️ MUST 用**不透明**色 —— 半透明的灰压在近黑的填充条上会变成「浅灰线」，
 * 压在浅色的空轨道上会变成「深灰线」→ 同样粗细的线看起来却不是一个颜色
 * （用户反馈：「当滑块滑动的时候，有些分隔线显示在滑块的左侧，有些在中间，
 * 有些在右侧」）。不透明的中灰在**两种底色**上都是同一根灰线。
 */
const DIVIDER_COLOR = 'hsl(0 0% 50%)';

/**
 * 「到头了」那几格的**斜纹**颜色：浅灰。
 *
 * ⚠️ 早先那版是半透明中灰（`hsl(0 0% 50% / 0.55)`）压在近黑的填充条上 →
 * 几乎看不出与右边有什么不同（用户反馈：「滑块左侧 3 秒的固定格样式和右侧可滑动的
 * 滑块样式区分还是不够明显，可以让它的灰度更大一些」）。改成**不透明的浅灰**，
 * 固定区就成了一块明显发白的「锁住」的区域。
 */
const FLOOR_HATCH_COLOR = 'hsl(0 0% 78%)';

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
  /** 「到头了」那几格占轨道的百分比。 */
  const floorPercent = (FLOOR_CELLS / CELL_COUNT) * 100;

  return (
    <div className="flex items-center gap-3">
      <Slider
        value={[value]}
        min={AUTO_DISMISS_VISUAL_MIN_MS}
        max={MAX_AUTO_DISMISS_MS}
        step={AUTO_DISMISS_STEP_MS}
        /*
         * ⚠️ **`thumbAlignment="center"`** —— MUST NOT 用 Radix 的默认值。
         *
         * Radix 1.3.6 默认是 `edge-proportional`：圆点**中心**在
         * `W - 拇指宽` 之间移动（两端各内缩半个拇指），而**填充条**的末端却是
         * 按**整个轨道**的百分比算的 → 两者对不上（实测 3 秒时差 3.2px、
         * 10 秒时差 8px）。于是圆点一边滑一边从分隔线的**右边**漂到**左边**
         * （用户反馈：「当滑块滑动的时候，有些分隔线显示在滑块的左侧，有些在中间，
         * 有些在右侧」）。
         *
         * `center` 让**圆点中心 = 填充条末端 = 分隔线**都用同一个百分比 →
         * 每一格都严丝合缝（业界做法：Base UI 的 `Mark` 按 `valueToPercent`
         * 摆刻度、配合 `step` 吸附；Pure CSS 的分段滑块同理）。
         */
        thumbAlignment="center"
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
             * 最前面的 3 格 = 「**到头了**」的区域 → 画上**浅灰斜纹**。
             *
             * 位置：轨道的 0% ~ 30%（= 第 3 条分隔线）—— 与圆点的停靠点
             * 用的是**同一套百分比**，所以圆点停在 3 秒时正好压在这块斜纹的右边缘。
             */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 z-10"
              style={{
                width: `${floorPercent}%`,
                backgroundImage: `repeating-linear-gradient(45deg, ${FLOOR_HATCH_COLOR} 0 2px, transparent 2px 4px)`,
              }}
            />
            {/*
             * 10 格的**分隔线**（9 条内部分界线）。
             *
             * 每条线都是**独立的元素**（业界做法：Base UI 的 `Mark` 就是一个个
             * 按百分比摆好的刻度），不是一条盖在轨道上的渐变 → 每条线都**恰好**
             * 落在圆点的停靠点上（`thumbAlignment="center"` 下圆点中心 = 百分比）。
             *
             * ⚠️ 用 `-translate-x-1/2` 把 1px 的线**居中**到那个百分比上，
             * 否则线会整体偏右半像素。
             */}
            {Array.from({ length: CELL_COUNT - 1 }, (_, index) => index + 1).map((cell) => (
              <span
                key={cell}
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 z-20 w-px -translate-x-1/2"
                style={{
                  left: `${(cell / CELL_COUNT) * 100}%`,
                  backgroundColor: DIVIDER_COLOR,
                }}
              />
            ))}
          </>
        }
      />
      <span className="w-10 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">
        {formatSeconds(value)}
      </span>
    </div>
  );
}
