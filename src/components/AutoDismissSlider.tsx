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

/** 把滑块给出的值夹到**真实**值域。 */
function clampAutoDismissMs(milliseconds: number): number {
  return Math.min(MAX_AUTO_DISMISS_MS, Math.max(MIN_AUTO_DISMISS_MS, milliseconds));
}

/**
 * 页面内浮层的自动消失时长滑块（FR-027 / FR-028）。
 *
 * - MUST 用 shadcn `Slider`（**shadcn/ui 当前默认样式**：轨道 `h-1.5`、
 *   填充条 `bg-primary`、拇指 `size-4`）；右侧 MUST **显示当前值**（如 `5s`）。
 * - 范围 `[1000, 10000]` 毫秒（**下限 1 秒**、上限 10 秒），步长 1 秒。
 * - 调整 MUST **即时生效**。
 * - ⚠️ **整条轨道都能拖** —— 不再有「固定区 / 反斜杠」（用户反馈：
 *   「去掉左侧固定时固定那一小段的反斜杠，让滑块整个都可以滑动，不需要再固定
 *   那一块，只是说滑块滑到最左侧的时候，值是 1 而不是 3」）。
 *
 * ## 为什么下限从 3 秒改成 1 秒
 *
 * 早先为了让「最小值不看起来像 0」，轨道是从 **0 秒**起画、3 秒画成「固定区」，
 * 于是 3 秒以下选不了。用户反馈：「可以设置自动消失的时间，**最小可以设置为 1**」
 * → 直接把**真实下限**放到 1 秒，轨道从 **1 秒**起画、每格 1 秒、共 10 格
 * （1–10 秒），**整条都是可拖的**。
 *
 * ⚠️ 下限变了 → 章程「附加约束 · 弹窗行为」里的「可配置 3–10 秒」也同步改成
 * 「1–10 秒」（constitution.md v1.8.0）。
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
