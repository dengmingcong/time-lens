import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';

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
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { getTimezoneCatalog, searchTimezones } from '../lib/timezone';
import type { TimezoneCatalogItem } from '../lib/timezone';
import { getRecentTimezones } from '../shared/recent-storage';
import { MAX_TIMEZONES } from '../shared/constants';
import type { RecentTimezoneEntry, TimezoneConfig } from '../shared/types';

interface TimezoneComboboxProps {
  /** 当前已配置的时区（用于「满额禁用」与去重）。 */
  timezones: TimezoneConfig[];
  /** 选中一个时区。 */
  onSelect: (timezoneId: string) => void;
}

/** 每个洲在「未搜索」状态下最多展示的条目数（避免一次渲染 400+ 个节点）。 */
const MAX_ITEMS_PER_CONTINENT = 12;

/**
 * 时区组合框 —— **Popover + Command**。
 *
 * ⚠️ MUST NOT 使用 Radix `Select` —— 它**强制**包 `RemoveScroll`，往 `body` 注入
 * `overflow:hidden !important` + `margin-right:15px !important` → 冻结列表滚动、
 * 放大文档 `scrollWidth`（触发 Chromium issue 541684116 的 800px 回归）、
 * 拦截滚动事件；且 Radix `Select` **根本不可搜索**（契约约束 32）。
 *
 * ⚠️ MUST NOT 使用原生 `<select>`（契约约束 33）。
 */
export default function TimezoneCombobox({
  timezones,
  onSelect,
}: TimezoneComboboxProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<RecentTimezoneEntry[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const atLimit = timezones.length >= MAX_TIMEZONES;
  const listedIds = useMemo(() => new Set(timezones.map((item) => item.id)), [timezones]);

  useEffect(() => {
    if (!open) {
      return;
    }
    setQuery('');
    void getRecentTimezones().then(setRecent);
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

  /** 搜索态：扁平结果（隐藏 Recent 分组）。 */
  const flatResults = useMemo(() => {
    if (!query.trim()) {
      return [];
    }
    return searchTimezones(query).filter((item) => !listedIds.has(item.id));
  }, [query, listedIds]);

  /** 浏览态：Recent + 按洲分组。 */
  const groups = useMemo(() => {
    if (query.trim()) {
      return [];
    }
    const byContinent = new Map<string, TimezoneCatalogItem[]>();
    for (const item of getTimezoneCatalog()) {
      if (listedIds.has(item.id)) {
        continue;
      }
      const list = byContinent.get(item.continent);
      if (list) {
        list.push(item);
      } else {
        byContinent.set(item.continent, [item]);
      }
    }
    return [...byContinent.entries()].map(([continent, items]) => ({
      continent,
      items: items.slice(0, MAX_ITEMS_PER_CONTINENT),
    }));
  }, [query, listedIds]);

  const recentItems = useMemo(() => {
    if (query.trim()) {
      return [];
    }
    return recent
      .map((entry) => {
        const catalog = getTimezoneCatalog();
        return catalog.find((item) => item.id === entry.timezoneId);
      })
      .filter((item): item is TimezoneCatalogItem => Boolean(item))
      .filter((item) => !listedIds.has(item.id));
  }, [recent, query, listedIds]);

  const handleSelect = (timezoneId: string): void => {
    onSelect(timezoneId);
    setOpen(false);
  };

  const trigger = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={atLimit}
      className="h-8 w-full justify-between border border-dashed border-input px-2 text-muted-foreground hover:bg-accent hover:text-foreground"
      aria-label="Add a time zone"
    >
      <span className="flex items-center gap-1">
        <Plus className="h-4 w-4" />
        Add a timezone
      </span>
      <ChevronDown className="h-4 w-4 opacity-60" />
    </Button>
  );

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="block w-full">
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>{trigger}</PopoverTrigger>
            <PopoverContent
              side="top"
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
                  placeholder="Search time zones"
                />
                <CommandList className="max-h-[var(--radix-popover-content-available-height)] overflow-y-auto">
                  {query.trim() ? (
                    <>
                      <CommandEmpty>No time zone found.</CommandEmpty>
                      {flatResults.map((item) => (
                        <CommandItem
                          key={item.id}
                          value={item.id}
                          onSelect={() => handleSelect(item.id)}
                        >
                          <span className="truncate">{item.id}</span>
                          <span className="ml-auto truncate text-xs text-muted-foreground">
                            {item.city}
                          </span>
                        </CommandItem>
                      ))}
                    </>
                  ) : (
                    <>
                      {recentItems.length > 0 ? (
                        <CommandGroup heading="Recent">
                          {recentItems.map((item) => (
                            <CommandItem
                              key={item.id}
                              value={item.id}
                              onSelect={() => handleSelect(item.id)}
                            >
                              <span className="truncate">{item.id}</span>
                              <span className="ml-auto truncate text-xs text-muted-foreground">
                                {item.city}
                              </span>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      ) : null}

                      {groups.map((group) => (
                        <CommandGroup key={group.continent} heading={group.continent}>
                          {group.items.map((item) => (
                            <CommandItem
                              key={item.id}
                              value={item.id}
                              onSelect={() => handleSelect(item.id)}
                            >
                              <span className="truncate">{item.id}</span>
                              <span className="ml-auto truncate text-xs text-muted-foreground">
                                {item.city}
                              </span>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      ))}
                    </>
                  )}
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        </span>
      </TooltipTrigger>
      <TooltipContent>
        {atLimit
          ? `You can keep up to ${MAX_TIMEZONES} time zones. Remove one first.`
          : 'Add a time zone'}
      </TooltipContent>
    </Tooltip>
  );
}
