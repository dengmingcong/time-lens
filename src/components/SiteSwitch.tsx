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
 * - MUST 有一段**可见的说明文字**（`Convert selected text`）说明这个开关控制的到底是什么 ——
 *   裸开关没有上下文，用户看不懂它是干什么的。
 * - 说明文字**可点击**，点击等同于切换开关。
 * - 开关上 hover MUST 出现提示，且提示内容 MUST 说明**悬停后将执行的动作**
 *   （当前为开启态 → `Enable on this page`；当前为关闭态 → `Disable on this page`）。
 *
 * ## 布局：业界通用的「设置行」
 *
 * 业界（Linear / Vercel / Raycast / macOS 系统设置）里带开关的一行都是
 * **同一套结构**：
 *
 * ```text
 * ┌────────────────────────────────────────┐
 * │ 🌐 example.com                [ ●——— ] │  ← 标题（标签） + 右侧控件
 * │   Convert selected text                │  ← 说明（副标题）
 * └────────────────────────────────────────┘
 * ```
 *
 * **标题与说明上下叠放**，控件**右对齐**；左侧整块都是开关的「标签区」，
 * 点它等同于点开关。
 *
 * ⚠️ 早期版本把「域名 + 说明 + 开关」硬塞进**一行**，三个元素互相挤：
 * 域名被压到只剩 130px、说明文字紧贴开关、开关也没有贴到右边缘 ——
 * 看上去像三样不相干的东西，而不是「一个开关的两半」。
 */
export default function SiteSwitch({
  origin,
  enabled,
  onToggle,
}: SiteSwitchProps): React.JSX.Element {
  if (!origin) {
    return (
      <div className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-2.5 py-2 text-xs text-muted-foreground shadow-sm">
        <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Site switch unavailable on this page
      </div>
    );
  }

  const actionLabel = enabled ? 'Enable on this page' : 'Disable on this page';

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-2.5 py-2 shadow-sm">
      {/*
       * 左侧「标签区」—— 域名（标题）+ 说明（副标题）。
       *
       * 整块是一个 `<button>`：点击域名或说明都等同于切换开关（契约约束 12-g）。
       * `aria-pressed` 表达「当前是否生效」，与开关保持同一个状态源。
       */}
      <button
        type="button"
        aria-pressed={enabled}
        title="Show a popup with the converted date and time above the text you select on this page"
        className="group flex min-w-0 flex-1 flex-col items-start gap-0.5 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        onClick={() => onToggle(!enabled)}
      >
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground">
          <Globe className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{originToHostname(origin)}</span>
        </span>
        <span className="text-xs text-muted-foreground underline-offset-2 group-hover:text-foreground group-hover:underline">
          Convert selected text
        </span>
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
          <span className="inline-flex shrink-0">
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
