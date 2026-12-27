import * as React from 'react';

import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';

/**
 * InputGroup —— **手写**组件。
 *
 * ⚠️ legacy `new-york` 风格**未收录**该组件（research.md D8 关键发现 5），
 * MUST NOT 从 shadcn registry 拉取（会带入额外依赖与另一套语义）。
 *
 * 结构：普通 `div` + `Input`，**零第三方依赖**。
 */

/** 输入组容器 —— 负责把输入框与两侧的附加块排成一行。 */
const InputGroup = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'flex w-full items-stretch rounded-lg border border-input bg-background shadow-sm focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1 focus-within:ring-offset-background',
        className,
      )}
      {...props}
    />
  ),
);
InputGroup.displayName = 'InputGroup';

/** 组内的输入框 —— 去掉自身边框，让容器统一绘制边框。 */
const InputGroupInput = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <Input
    ref={ref}
    className={cn(
      'h-8 flex-1 rounded-none border-0 bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0',
      className,
    )}
    {...props}
  />
));
InputGroupInput.displayName = 'InputGroupInput';

/** 附加块 —— 输入框左侧或右侧的静态内容。 */
const InputGroupAddon = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn('flex shrink-0 items-center px-2 text-muted-foreground', className)}
      {...props}
    />
  ),
);
InputGroupAddon.displayName = 'InputGroupAddon';

/** 附加块里的按钮。 */
const InputGroupButton = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement>
>(({ className, type = 'button', ...props }, ref) => (
  <button
    ref={ref}
    type={type}
    className={cn(
      'inline-flex shrink-0 items-center justify-center gap-1 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50',
      className,
    )}
    {...props}
  />
));
InputGroupButton.displayName = 'InputGroupButton';

/** 附加块里的文本。 */
const InputGroupText = React.forwardRef<HTMLSpanElement, React.HTMLAttributes<HTMLSpanElement>>(
  ({ className, ...props }, ref) => (
    <span ref={ref} className={cn('text-xs text-muted-foreground', className)} {...props} />
  ),
);
InputGroupText.displayName = 'InputGroupText';

/** 组内的多行文本框。 */
const InputGroupTextarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'flex min-h-[64px] w-full flex-1 resize-none rounded-none border-0 bg-transparent px-2.5 py-1.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-0 focus-visible:ring-offset-0 disabled:cursor-not-allowed disabled:opacity-50',
      className,
    )}
    {...props}
  />
));
InputGroupTextarea.displayName = 'InputGroupTextarea';

export {
  InputGroup,
  InputGroupInput,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupTextarea,
};
