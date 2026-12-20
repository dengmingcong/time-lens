import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * shadcn/ui 的类名合并助手。
 *
 * ⚠️ MUST NOT 改用 v4 时代的 `cn` npm 包（research.md D8 / 决策 D16）——
 * legacy `new-york` 风格用的是 `twMerge(clsx(...))` 组合。
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
