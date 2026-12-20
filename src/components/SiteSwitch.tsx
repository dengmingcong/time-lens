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
 * - hover MUST 出现提示，且提示内容 MUST 说明**悬停后将执行的动作**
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
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="flex items-center gap-1.5">
          <span className="max-w-[140px] truncate text-xs text-muted-foreground">
            {originToHostname(origin)}
          </span>
          <Switch
            checked={enabled}
            aria-label={actionLabel}
            onCheckedChange={(next) => onToggle(next)}
          />
        </span>
      </TooltipTrigger>
      <TooltipContent>{actionLabel}</TooltipContent>
    </Tooltip>
  );
}
