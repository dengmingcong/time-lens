import * as React from 'react';

import { cn } from '@/lib/utils';

/**
 * Textarea —— **shadcn registry 直取**（`new-york` 变体）。
 *
 * 来源：`https://ui.shadcn.com/r/styles/new-york/textarea.json`（2026-12-29 取）
 *
 * - MUST NOT 自行发明第二套组件（契约 §2.1 J5 / 原则十一）；
 * - MUST NOT 装 shadcn CLI —— 会带一整棵依赖树 + 网络（J6 / 原则四、八）；
 * - ✅ **零第三方依赖**（只有 `react` + `@/lib/utils`）。
 *
 * 用途：JSON 提取页的 JSON 输入框（替代裸 `<textarea>`，FR-055 / J4）。
 */
const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<'textarea'>>(
  ({ className, ...props }, ref) => (
    <textarea
      className={cn(
        'flex min-h-[60px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
        className,
      )}
      ref={ref}
      {...props}
    />
  ),
);
Textarea.displayName = 'Textarea';

export { Textarea };
