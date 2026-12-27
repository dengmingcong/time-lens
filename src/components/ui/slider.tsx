import * as React from 'react';
import * as SliderPrimitive from '@radix-ui/react-slider';

import { cn } from '@/lib/utils';

/**
 * shadcn/ui 的 `Slider`（**当前默认样式**）。
 *
 * - 轨道：`h-1.5`（6px）、`bg-muted`
 * - 填充条：`bg-primary`
 * - 拇指：`size-4`（16px）
 *
 * 来源：shadcn/ui 注册表 `new-york-v4`
 * （`https://ui.shadcn.com/r/styles/new-york-v4/slider.json`）。
 *
 * ⚠️ 早先这里为了「自动消失时长」那一处用法加过三个出口
 * （`thumbProps` / `trackChildren` / `rangeClassName`）—— 那三个需求
 * （无障碍最小值覆盖、轨道里的固定区、填充条换色）随着**下限改成 1 秒**、
 * **固定区取消**、**样式回归 shadcn 默认**已经全部不存在 → 出口一并撤掉，
 * 让这个组件回到「原样的 shadcn 组件」。
 */
const Slider = React.forwardRef<
  React.ElementRef<typeof SliderPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root>
>(({ className, ...props }, ref) => (
  <SliderPrimitive.Root
    ref={ref}
    className={cn(
      'relative flex w-full touch-none select-none items-center data-[disabled]:opacity-50',
      className,
    )}
    {...props}
  >
    <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-muted">
      <SliderPrimitive.Range className="absolute h-full bg-primary" />
    </SliderPrimitive.Track>
    <SliderPrimitive.Thumb className="block h-4 w-4 rounded-full border border-primary bg-background shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50" />
  </SliderPrimitive.Root>
));
Slider.displayName = SliderPrimitive.Root.displayName;

export { Slider };
