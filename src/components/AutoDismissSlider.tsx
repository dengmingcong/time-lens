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

/** 把毫秒渲染成秒（保留一位小数）。 */
function formatSeconds(milliseconds: number): string {
  const seconds = milliseconds / 1000;
  return `${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)}s`;
}

/**
 * 页面内浮层的自动消失时长滑块（FR-027 / FR-028）。
 *
 * - MUST 用 shadcn `Slider`；右侧 MUST **显示当前值**（如 `5s`）。
 * - 范围 `[3000, 30000]` 毫秒（**上限 30 秒**）。
 * - 调整 MUST **即时生效**。
 */
export default function AutoDismissSlider({
  value,
  onValueChange,
}: AutoDismissSliderProps): React.JSX.Element {
  return (
    <div className="flex items-center gap-3">
      <Slider
        value={[value]}
        min={MIN_AUTO_DISMISS_MS}
        max={MAX_AUTO_DISMISS_MS}
        step={AUTO_DISMISS_STEP_MS}
        aria-label="Auto-dismiss duration"
        className="flex-1"
        onValueChange={(next) => {
          const candidate = next[0];
          if (typeof candidate === 'number') {
            onValueChange(candidate);
          }
        }}
      />
      <span className="w-10 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">
        {formatSeconds(value)}
      </span>
    </div>
  );
}
