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
import MixedScriptText from '@/components/MixedScriptText';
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
 * 主页「日期时间格式」下拉 —— **时区卡片的头部工具条**（契约约束 12-i）。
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
        {/*
         * 触发器 = **时区卡片的头部工具条**（契约约束 12-i）。
         *
         * 格式是「整张清单用哪种写法」的**全局**设置，所以它 MUST 待在
         * 清单卡片**里面**、清单**上面**：
         *
         * - 放在清单**外面**（自成一张卡片）→ 与清单看着是两张不相干的东西，
         *   还白占一道边框与间隙；
         * - 放在清单**下面** → 离清单太远，更看不出关系；
         * - 放进卡片**头部** → 它就是这张清单的「工具条」，一眼就知道
         *   「下面这些时间都按这个格式写」。
         *
         * 工具条上写着 `Format` —— 光看一个格式名，用户未必反应过来它是干嘛的。
         */}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-9 w-full justify-start gap-2 rounded-none px-3 hover:bg-accent/60 hover:text-foreground"
          aria-label="Date and time format"
        >
          <span className="shrink-0 text-xs font-medium text-muted-foreground">Format</span>
          <span className="min-w-0 truncate text-xs font-medium text-foreground">
            {effective?.name ?? 'No format'}
          </span>
          <span className="ml-auto min-w-0 truncate font-mono text-[10px] text-muted-foreground">
            <MixedScriptText text={effective?.pattern ?? ''} />
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-60" />
        </Button>
      </PopoverTrigger>
      {/*
       * 下拉**向下**展开 —— 触发器是清单卡片的头部工具条，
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
                    <MixedScriptText text={item.pattern} />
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
