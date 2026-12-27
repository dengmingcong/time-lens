import * as React from 'react';
import * as SliderPrimitive from '@radix-ui/react-slider';

import { cn } from '@/lib/utils';

const Slider = React.forwardRef<
  React.ElementRef<typeof SliderPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root> & {
    /**
     * 滑块**拇指**（`role="slider"`）的额外属性。
     *
     * ⚠️ Radix 把 `thumbProps` 展开在**它自己**的 `aria-valuemin` / `aria-valuemax`
     * **之后** → 这里传的值会**覆盖** Radix 的（用来把「可选取的最小值」与
     * 「轨道画出来的起点」区分开，见 `AutoDismissSlider`）。
     */
    thumbProps?: React.ComponentPropsWithoutRef<typeof SliderPrimitive.Thumb>;
    /**
     * 轨道**内部**的附加内容 —— 画在填充条**之上**（如「格线」与「最小值区」）。
     *
     * ⚠️ 轨道是 `overflow-hidden` 的圆角条 → 附加内容 MUST 是**绝对定位**的，
     * 且 MUST NOT 超出轨道。
     */
    trackChildren?: React.ReactNode;
  }
>(({ className, thumbProps, trackChildren, ...props }, ref) => (
  <SliderPrimitive.Root
    ref={ref}
    className={cn('relative flex w-full touch-none select-none items-center', className)}
    {...props}
  >
    <SliderPrimitive.Track className="relative h-2 w-full grow overflow-hidden rounded-full bg-secondary">
      <SliderPrimitive.Range className="absolute h-full bg-primary" />
      {trackChildren}
    </SliderPrimitive.Track>
    <SliderPrimitive.Thumb
      {...thumbProps}
      className={cn(
        'block h-4 w-4 rounded-full border border-primary/50 bg-background shadow transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50',
        thumbProps?.className,
      )}
    />
  </SliderPrimitive.Root>
));
Slider.displayName = SliderPrimitive.Root.displayName;

export { Slider };
