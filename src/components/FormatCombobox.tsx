import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { DateTimeFormatItem } from '../shared/types';

interface FormatComboboxProps {
  /** 当前格式列表（首项即默认值）。 */
  formats: DateTimeFormatItem[];
  /** 当前选中的格式 ID；`null` 表示未设置（回退到首项）。 */
  selectedId: string | null;
  /** 选中一个格式（由调用方写入「按站点记住的格式」）。 */
  onSelect: (formatId: string) => void;
}

/**
 * 主页底部的「日期时间格式」下拉。
 *
 * - MUST 用 **Popover + Command** 且**支持搜索**（FR-047）。
 * - 默认 MUST 显示列表中的**第一项**。
 * - 新增 / 编辑 / 删除格式后 MUST **立即反映最新列表**，MUST NOT 需要重启扩展
 *   （FR-026）。
 * - 选中后 MUST 为**当前站点**记住该选择（FR-048），不同站点相互独立（FR-049）。
 * - 若记忆的格式已被删除 MUST 回退到第一项（FR-051）。
 */
export default function FormatCombobox({
  formats,
  selectedId,
  onSelect,
}: FormatComboboxProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
    }
  }, [open]);

  // ⌘K / Ctrl+K 聚焦搜索框（契约约束 56）
  useEffect(() => {
    if (!open) {
      return;
    }
    const handler = (event: globalThis.KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open]);

  const effective = useMemo(() => {
    const found = formats.find((item) => item.id === selectedId);
    return found ?? formats[0] ?? null;
  }, [formats, selectedId]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return formats;
    }
    return formats.filter(
      (item) =>
        item.name.toLowerCase().includes(normalized) ||
        item.pattern.toLowerCase().includes(normalized),
    );
  }, [formats, query]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 w-full justify-between gap-2 px-2 text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label="Date and time format"
        >
          <span className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
            <span className="truncate text-xs font-medium text-foreground">
              {effective?.name ?? 'No format'}
            </span>
            <span className="truncate font-mono text-[10px] text-muted-foreground">
              {effective?.pattern ?? ''}
            </span>
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-60" />
        </Button>
      </PopoverTrigger>
      {/*
       * 下拉**向下**展开 —— 格式选择框现在位于时区清单**之上**，
       * 下拉挂在它下面才符合「选择器 → 选项」的阅读顺序；
       * 向上展开会盖住上面的转换输入区。
       */}
      <PopoverContent
        side="bottom"
        align="start"
        avoidCollisions
        collisionPadding={8}
        className="w-[var(--radix-popover-trigger-width)] p-0"
      >
        <Command shouldFilter={false} className="rounded-md">
          <CommandInput
            ref={inputRef}
            value={query}
            onValueChange={setQuery}
            placeholder="Search formats"
          />
          <CommandList className="max-h-[var(--radix-popover-content-available-height)] overflow-y-auto">
            <CommandEmpty>No format found.</CommandEmpty>
            <CommandGroup>
              {filtered.map((item) => (
                <CommandItem
                  key={item.id}
                  value={item.id}
                  onSelect={() => {
                    onSelect(item.id);
                    setOpen(false);
                  }}
                >
                  <span className="truncate text-xs font-medium">{item.name}</span>
                  <span className="ml-auto truncate font-mono text-[10px] text-muted-foreground">
                    {item.pattern}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
