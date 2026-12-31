import { Globe } from 'lucide-react';

import { Switch } from '@/components/ui/switch';
import { originToHostname } from '@/shared/origin';

interface SiteSwitchProps {
  /** 当前站点的 origin；`null` 表示该标签页**不支持**站点开关（如 `chrome://`）。 */
  origin: string | null;
  /** 当前站点是否处于启用态。 */
  enabled: boolean;
  /**
   * 站点状态**尚未读取完成**。
   *
   * ⚠️ `true` 时 MUST NOT 渲染开关 —— 真实状态到达后开关会**从猜的状态动画过去**
   * （在已关闭的站点上就是「从开到关」的滑动）。未完成时只渲染一个**同尺寸的占位**。
   */
  pending?: boolean;
  /** 切换站点开关。 */
  onToggle: (next: boolean) => void;
}

/**
 * 主页头部的站点开关（FR-007 / FR-008）。
 *
 * - MUST 反映**当前站点（origin）**的启用状态。
 * - 旁 MUST 显示当前站点的**域名**（不含协议、端口与路径）。
 * - MUST 有一段**可见的说明文字**说明这个开关控制的到底是什么 ——
 *   裸开关没有上下文，用户看不懂它是干什么的。
 * - 说明文字**可点击**，点击等同于切换开关。
 *
 * ## 布局：业界通用的「设置行」
 *
 * 业界（Linear / Vercel / Raycast / macOS 系统设置）里带开关的一行都是
 * **同一套结构**：
 *
 * ```text
 * ┌────────────────────────────────────────┐
 * │ 🌐 example.com                [ ●——— ] │  ← 标题（标签） + 右侧控件
 * │   Show the date & time above …         │  ← 说明（副标题）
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
  pending = false,
  onToggle,
}: SiteSwitchProps): React.JSX.Element {
  /*
   * 状态读取中 —— 只渲染一个**与真实行同尺寸**的占位。
   *
   * ⚠️ 这里 MUST NOT 渲染真的开关：
   * 开关一旦以「猜的状态」挂载，真实状态到达时就会**动画过去**（从开到关）。
   * 占位与真实行几何一致 → 状态到达时页面不跳动，开关也一出现就是最终状态。
   */
  if (pending) {
    return (
      <div
        className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-2.5 py-2 shadow-sm"
        aria-hidden="true"
      >
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
          <span className="h-3 w-20 rounded-full bg-muted" />
          <span className="h-3 w-44 rounded-full bg-muted" />
        </div>
        {/* 开关的占位：尺寸与真开关一致（`h-5 w-9`），状态到达后不跳位 */}
        <span className="h-5 w-9 shrink-0 rounded-full bg-muted" />
      </div>
    );
  }

  if (!origin) {
    return (
      <div className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-2.5 py-2 text-xs text-muted-foreground shadow-sm">
        <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Site switch unavailable on this page
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-2.5 py-2 shadow-sm">
      {/*
       * 左侧「标签区」—— 域名（标题）+ 说明（副标题）。
       *
       * 整块是一个 `<button>`：点击域名或说明都等同于切换开关（契约约束 12-g）。
       * `aria-pressed` 表达「当前是否生效」，与开关保持同一个状态源。
       *
       * ⚠️ 说明文字**只是置灰**（`text-muted-foreground`），MUST NOT 随 hover 变色
       * （2026-12-31 用户反馈：「鼠标悬浮到 Show the date & time above selected text
       * 时不要变色」—— 一句纯说明文字在鼠标划过时变色，看着像「这里能点链接」，
       * 与「这整块是个开关热区」打架）。整块热区与 `onClick` 保持不变。
       */}
      <button
        type="button"
        aria-pressed={enabled}
        className="group flex min-w-0 flex-1 flex-col items-start gap-0.5 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        onClick={() => onToggle(!enabled)}
      >
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground">
          <Globe className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{originToHostname(origin)}</span>
        </span>
        <span className="text-xs text-muted-foreground">
          Show the date &amp; time above selected text
        </span>
      </button>

      {/*
       * 开关本身**不再挂 tooltip** —— 说明文字已经把「开了会怎样」讲清楚了，
       * hover 时再冒一句「Enable on this page」是重复，而且鼠标划过时的
       * 提示气泡会挡住内容。状态语义仍由 `aria-label` 保留给读屏软件。
       */}
      <Switch
        checked={enabled}
        aria-label={enabled ? 'Disable on this page' : 'Enable on this page'}
        onCheckedChange={(next) => onToggle(next)}
      />
    </div>
  );
}
