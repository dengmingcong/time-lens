import { Globe } from 'lucide-react';

import { Switch } from '@/components/ui/switch';
import { originToHostname } from '@/shared/origin';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

interface SiteSwitchProps {
  /** 当前站点的 origin；`null` 表示该标签页**不支持**站点开关（如 `chrome://`）。 */
  origin: string | null;
  /** 当前站点是否处于启用态。 */
  enabled: boolean;
  /** 切换站点开关。 */
  onToggle: (next: boolean) => void;
}

/**
 * 主页头部的站点开关（FR-007 / FR-008）。
 *
 * - MUST 反映**当前站点（origin）**的启用状态。
 * - 旁 MUST 显示当前站点的**域名**（不含协议、端口与路径）。
 * - MUST 有一段**可见的说明文字**（`Convert dates`）说明这个开关控制的到底是什么 ——
 *   裸开关没有上下文，用户看不懂它是干什么的。
 * - 说明文字**可点击**，点击等同于切换开关。
 * - 开关上 hover MUST 出现提示，且提示内容 MUST 说明**悬停后将执行的动作**
 *   （当前为开启态 → `Enable on this page`；当前为关闭态 → `Disable on this page`）。
 */
export default function SiteSwitch({
  origin,
  enabled,
  onToggle,
}: SiteSwitchProps): React.JSX.Element {
  if (!origin) {
    return (
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <Globe className="h-3.5 w-3.5" aria-hidden="true" />
        Site switch unavailable on this page
      </span>
    );
  }

  const actionLabel = enabled ? 'Enable on this page' : 'Disable on this page';

  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
        <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="max-w-[130px] truncate">{originToHostname(origin)}</span>
      </span>

      {/*
       * 说明文字 —— 点击等同于切换开关。
       *
       * 文案 MUST 说清这个开关到底控制什么：**在页面上选中文字时，
       * 是否在选中文字上方弹出转换日期的浮窗**。
       * 用 `aria-pressed` 表达「当前是否生效」，与开关保持同一个状态源。
       */}
      <button
        type="button"
        aria-pressed={enabled}
        title="Show a popup with the converted date and time above the text you select on this page"
        className="shrink-0 rounded text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        onClick={() => onToggle(!enabled)}
      >
        Convert selected text
      </button>

      <Tooltip>
        {/*
         * ⚠️ MUST NOT 直接把 `Switch` 作为 `TooltipTrigger asChild` 的子元素 ——
         * Radix Tooltip 会把自己的 `data-state="closed"` 合并到子元素上，
         * **覆盖** Switch 自己的 `data-state="checked|unchecked"`，
         * 开关于是既不显示开启色也不显示关闭色。
         * 用一层 `span` 隔开即可。
         */}
        <TooltipTrigger asChild>
          <span className="inline-flex">
            <Switch
              checked={enabled}
              aria-label={actionLabel}
              onCheckedChange={(next) => onToggle(next)}
            />
          </span>
        </TooltipTrigger>
        <TooltipContent>{actionLabel}</TooltipContent>
      </Tooltip>
    </div>
  );
}
