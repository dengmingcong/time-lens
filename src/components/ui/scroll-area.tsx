import * as React from 'react';

import { cn } from '@/lib/utils';

/**
 * 滚动区 —— **纯 DOM 实现**。
 *
 * ⚠️ 与 shadcn 上游的差异：上游版本包 `@radix-ui/react-scroll-area`，而本项目的依赖
 * 清单（tasks.md T002）**未包含**该包。MUST NOT 为一个未被规划的能力引入新依赖
 * （章程原则八）；且弹窗要求「**唯一**的滚动容器」（契约约束 11），用原生
 * `overflow-y: auto` 更可控 —— Radix 的 ScrollArea 会自建视口与滚动条 DOM，
 * 可能与「清单区是唯一滚动容器」的判定冲突。
 */
const ScrollArea = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, children, ...props }, ref) => (
    <div ref={ref} className={cn('relative overflow-y-auto', className)} {...props}>
      {children}
    </div>
  ),
);
ScrollArea.displayName = 'ScrollArea';

export { ScrollArea };
