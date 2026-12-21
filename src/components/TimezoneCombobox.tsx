import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, Plus } from 'lucide-react';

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
import { formatUtcOffsetLabel } from '../lib/timezone-format';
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
 * 结果面板的最大高度（px）—— **上限**。
 *
 * 实际高度由「输入框下方还剩多少空间」决定（见 `panelMaxHeight`），
 * 这个上限只是防止面板高过弹窗本身。
 */
const MAX_RESULTS_HEIGHT = 260;

/**
 * 结果面板的最小高度（px）。
 *
 * 空间实在不够时（清单只有一行、弹窗被压到最短），
 * 面板至少留这么高 —— 否则它会缩成一条缝，看不见任何结果。
 */
const MIN_RESULTS_HEIGHT = 96;

/**
 * 时区组合框 —— **卡片内嵌的搜索面板**（不是浮层）。
 *
 * 收起态是一个「看起来像搜索框」的虚线按钮；点开后就地变成一个真正的
 * `<input>`，结果列表以**浮层**的形式**向下**铺在输入框的下面。
 *
 * ⚠️ 为什么**不用 Popover**：
 *
 * 1. 弹窗视口只有 400×600，向上弹出的浮层有 381px 高 —— 底部会被裁掉；
 * 2. 搜索框藏在浮层里，用户看不见「添加时区时能搜」这件事；
 * 3. 内嵌后结果面板被卡片**自己**的高度约束住，MUST NOT 溢出视口。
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
  /** 结果面板的最大高度（px）—— 按「输入框下方还剩多少空间」算出来。 */
  const [panelMaxHeight, setPanelMaxHeight] = useState(MAX_RESULTS_HEIGHT);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const atLimit = timezones.length >= MAX_TIMEZONES;
  const listedIds = useMemo(() => new Set(timezones.map((item) => item.id)), [timezones]);
  /** 计算 UTC 偏移量的基准时刻 —— 选面板打开时取一次即可。 */
  const now = useMemo(() => Date.now(), [open]);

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

  /**
   * 面板高度 —— **能有多高就多高**。
   *
   * 面板是**向下**展开的（`top-full`），它的高度取决于「输入框下边缘到
   * 弹窗底部」还剩多少空间。而弹窗的高度是**内容驱动**的（清单长 → 弹窗高），
   * 所以这个空间是浮动的：写死一个高度，要么在清单长时被裁掉一截，
   * 要么在清单短时下方留一大片空白。
   *
   * 这里在面板展开的那一刻量一次，把剩下的空间**全部**用上。
   */
  useLayoutEffect(() => {
    if (!open) {
      return;
    }
    const input = inputRef.current;
    if (!input) {
      return;
    }
    const inputBottom = input.getBoundingClientRect().bottom;
    // 画布底部 = body 底部（body 里只有画布这一个子元素）
    const canvasBottom = document.body.getBoundingClientRect().bottom;
    // 画布底部还留着 12px 内边距（`p-3`）—— 面板 MUST NOT 压到那一圈留白上
    const space = canvasBottom - 12 - inputBottom - 4;
    setPanelMaxHeight(
      Math.max(MIN_RESULTS_HEIGHT, Math.min(MAX_RESULTS_HEIGHT, Math.floor(space))),
    );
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

  /**
   * 浏览态：Recent + 按洲分组。
   *
   * ⚠️ **已添加的时区 MUST 留在它本来的洲分组里**（MUST NOT 单独开一个「Added」组，
   * 也 MUST NOT 把它提到洲分组的最前面）—— 它们在清单里已经有了，
   * 选择面板里只需要标出「已添加」，不该被搬走、也不该打乱浏览顺序。
   *
   * `Recent` 组 MUST NOT 与洲分组重复 → 只收**不在清单里**的最近使用项。
   */
  const groups = useMemo(() => {
    if (query.trim()) {
      return [];
    }
    const byContinent = new Map<string, TimezoneCatalogItem[]>();
    for (const item of getTimezoneCatalog()) {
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
  }, [query]);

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
            <Plus className="h-4 w-4 shrink-0" />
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
   * 展开态：搜索输入框（在上） + 结果面板（向下展开的浮层）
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
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          {/* UTC 偏移量 —— 按**当前时刻**计算，夏令时切换时自动变化 */}
          <span className="font-mono text-xs tabular-nums text-muted-foreground/80">
            {formatUtcOffsetLabel(now, item.id)}
          </span>
          <span className="max-w-[72px] truncate text-xs text-muted-foreground">{item.city}</span>
          {added ? (
            <Check
              className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-label="Already added"
            />
          ) : null}
        </span>
      </CommandItem>
    );
  };

  return (
    <div ref={rootRef} className="relative flex flex-col">
      {/*
       * ⚠️ `relative` 是**结果面板的定位基准** —— 面板是绝对定位的浮层，
       * MUST NOT 回到文档流里（否则卡片被撑高、主页跟着变长）。
       */}
      <Command shouldFilter={false} className="relative h-auto overflow-visible">
        {/*
         * 结果面板 —— **绝对定位的浮层**，**向下**展开。
         *
         * - `top-full`：面板的**上边缘**正好贴住搜索框的下边缘（往下长）；
         * - `inset-x-0`：与搜索框同宽（两者都在卡片的 `p-2` 里）；
         * - `z-20`：浮在时区清单**之上**（清单仍在下面，只是被盖住）。
         *
         * 面板**不占版面**：卡片的高度在展开前后完全一致，主页不会被顶长。
         *
         * ⚠️ 高度 MUST 按「下方还剩多少空间」算（见 `panelMaxHeight`）——
         * 写死高度要么被裁、要么留白。
         */}
        <CommandList
          style={{ maxHeight: panelMaxHeight }}
          className="absolute inset-x-0 top-full z-20 overflow-y-auto overflow-x-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-md"
        >
          {query.trim() ? (
            <>
              <CommandEmpty>No time zone found.</CommandEmpty>
              {flatResults.map(renderItem)}
            </>
          ) : (
            <>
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

        {/*
         * 搜索框 —— 自己带边框与底色（面板已经是浮层了，不再需要外框）。
         *
         * ⚠️ 高度 MUST 与收起态的入口按钮**完全一致**（32px）：
         * 外层包裹有 1px 边框，所以输入框本身是 30px（30 + 2 = 32）——
         * 展开时卡片高度不变，主页不会「跳」一下。
         */}
        <CommandInput
          ref={inputRef}
          value={query}
          onValueChange={setQuery}
          placeholder="Search city, region or UTC offset…"
          wrapperClassName="rounded-md border border-border bg-popover px-2 shadow-sm"
          className="h-[30px] py-1"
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
