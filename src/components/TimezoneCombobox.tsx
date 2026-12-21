import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Search } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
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
 * 结果面板的最大高度（px）。
 *
 * 弹窗总高只有 ~470px：结果面板 MUST 留得下，同时清单区 MUST NOT 被挤没。
 */
const MAX_RESULTS_HEIGHT = 168;

/**
 * 时区组合框 —— **卡片内嵌的搜索面板**（不是浮层）。
 *
 * 收起态是一个「看起来像搜索框」的虚线按钮；点开后就地变成一个真正的
 * `<input>`，结果列表直接铺在卡片里、输入框之上。
 *
 * ⚠️ 为什么**不用 Popover**：
 *
 * 1. 弹窗视口只有 400×600，向上弹出的浮层有 381px 高 —— 底部会被裁掉；
 * 2. 搜索框藏在浮层里，用户看不见「添加时区时能搜」这件事；
 * 3. 内嵌后结果面板被卡片的 `overflow: hidden` 裁剪，MUST NOT 溢出视口。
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
  const rootRef = useRef<HTMLDivElement>(null);

  const atLimit = timezones.length >= MAX_TIMEZONES;
  const listedIds = useMemo(() => new Set(timezones.map((item) => item.id)), [timezones]);

  // 展开时：清空搜索词、读「最近使用」、聚焦输入框
  useEffect(() => {
    if (!open) {
      return;
    }
    setQuery('');
    void getRecentTimezones().then(setRecent);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  // ⌘K / Ctrl+K 聚焦搜索框（契约约束 56）
  useEffect(() => {
    const handler = (event: globalThis.KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(true);
        window.setTimeout(() => inputRef.current?.focus(), 0);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);

  // 点击面板外部 → 收起
  useEffect(() => {
    if (!open) {
      return;
    }
    const handler = (event: MouseEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  /** 搜索态：扁平结果（**包含**已添加的时区 —— 它们带对勾）。 */
  const flatResults = useMemo(() => {
    if (!query.trim()) {
      return [];
    }
    return searchTimezones(query);
  }, [query]);

  /** 浏览态：已添加（Added）+ 按洲分组（洲分组 MUST NOT 与 Added 重复）。 */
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

  /** 已添加的时区（按清单顺序）—— 单独成组，带对勾。 */
  const addedItems = useMemo(() => {
    if (query.trim()) {
      return [];
    }
    const catalog = getTimezoneCatalog();
    return timezones
      .map((timezone) => catalog.find((item) => item.id === timezone.id))
      .filter((item): item is TimezoneCatalogItem => Boolean(item));
  }, [query, timezones]);

  const recentItems = useMemo(() => {
    if (query.trim()) {
      return [];
    }
    const catalog = getTimezoneCatalog();
    return recent
      .map((entry) => catalog.find((item) => item.id === entry.timezoneId))
      .filter((item): item is TimezoneCatalogItem => Boolean(item))
      .filter((item) => !listedIds.has(item.id));
  }, [recent, query, listedIds]);

  const handleSelect = (timezoneId: string): void => {
    // 已添加的时区带对勾且**不可再选** —— 但仍要收起面板。
    if (!listedIds.has(timezoneId)) {
      onSelect(timezoneId);
    }
    setOpen(false);
    setQuery('');
  };

  /* ------------------------------------------------------------------ *
   * 收起态：一个「长得像搜索框」的按钮
   * ------------------------------------------------------------------ */

  if (!open) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={atLimit}
            className="h-8 w-full justify-start gap-2 border border-dashed border-input px-2 text-muted-foreground hover:bg-accent hover:text-foreground"
            onClick={() => setOpen(true)}
          >
            <Search className="h-4 w-4 shrink-0" />
            Search a time zone to add…
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          {atLimit
            ? `You can keep up to ${MAX_TIMEZONES} time zones. Remove one first.`
            : 'Search and add a time zone'}
        </TooltipContent>
      </Tooltip>
    );
  }

  /* ------------------------------------------------------------------ *
   * 展开态：结果面板（在上） + 搜索输入框（在下），全部在卡片内
   * ------------------------------------------------------------------ */

  const renderItem = (item: TimezoneCatalogItem): React.JSX.Element => {
    const added = listedIds.has(item.id);
    return (
      <CommandItem
        key={item.id}
        value={item.id}
        // 已添加的时区**不可再选**（添加是幂等的），但 MUST 继续显示并带对勾。
        disabled={added}
        onSelect={() => handleSelect(item.id)}
        className={added ? 'text-muted-foreground' : undefined}
      >
        <span className="truncate">{item.id}</span>
        <span className="ml-auto truncate text-xs text-muted-foreground">{item.city}</span>
        {added ? (
          <Check
            className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
            aria-label="Already added"
          />
        ) : null}
      </CommandItem>
    );
  };

  return (
    <div ref={rootRef} className="flex flex-col">
      <Command
        shouldFilter={false}
        className="h-auto overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-sm"
      >
        <CommandList style={{ maxHeight: MAX_RESULTS_HEIGHT }}>
          {query.trim() ? (
            <>
              <CommandEmpty>No time zone found.</CommandEmpty>
              {flatResults.map(renderItem)}
            </>
          ) : (
            <>
              {addedItems.length > 0 ? (
                <CommandGroup heading="Added">{addedItems.map(renderItem)}</CommandGroup>
              ) : null}

              {recentItems.length > 0 ? (
                <CommandGroup heading="Recent">{recentItems.map(renderItem)}</CommandGroup>
              ) : null}

              {groups.map((group) => (
                <CommandGroup key={group.continent} heading={group.continent}>
                  {group.items.map(renderItem)}
                </CommandGroup>
              ))}
            </>
          )}
        </CommandList>

        <CommandInput
          ref={inputRef}
          value={query}
          onValueChange={setQuery}
          placeholder="Search city, region or UTC offset…"
          wrapperClassName="border-t border-b-0"
          // `Esc` MUST 关闭面板，MUST NOT 关闭弹窗（契约约束 55）
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            }
          }}
        />
      </Command>
    </div>
  );
}
