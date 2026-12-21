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
import { cn } from '@/lib/utils';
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

/** 浮层与入口之间的间隙（px）。 */
const PANEL_GAP = 8;

/** 浮层的兜底高度（px）—— 量不出来时（首帧 / 无布局环境）用。 */
const MIN_PANEL_HEIGHT = 120;

/**
 * 时区组合框 —— 入口在卡片里，**搜索面板浮在入口的上方**。
 *
 * 收起态是一个「看起来像搜索框」的虚线按钮；点开后，一张**浮在主页上面**的
 * 搜索面板从入口**往上**长出来（面板里是搜索框 + 结果列表）。
 *
 * ## 为什么要「浮」着，而不是「内嵌」
 *
 * 内嵌（面板挤在清单卡片里）有两个死结：
 *
 * 1. 面板只能长在清单**旁边**的那点空间里 —— 想高就得在清单下面留一大片空白；
 * 2. 面板与清单**挤在同一张卡片**里，看着像清单的一部分，而不是一次独立的搜索。
 *
 * 浮着就没有这两个死结：面板可以很高，主页的高度也**完全不变**
 * （浮层是绝对定位，不占版面）。
 *
 * ## 但也不能「盖住整个主页」
 *
 * 面板 MUST 锚在**入口的上方**（`bottom-full`）、**与入口同宽**、高度止于
 * **头部下方** —— 头部（品牌 + 站点开关 + 齿轮）MUST 仍然看得见。
 *
 * 宽度上，业界默认都是「**下拉宽度 = 触发器宽度**」（Radix 的
 * `--radix-popover-trigger-width`、AntD 的 `dropdownMatchSelectWidth`、
 * MUI 的 `popperWidth: 'same'`）：浮层比触发器还宽、还顶满整个弹窗时，
 * 看着就不像「挂在按钮下面的下拉」，而是「主页整个变成了搜索页」。
 *
 * ⚠️ MUST NOT 使用 Radix `Popover` / `Dialog` —— `Dialog` 强制包 `RemoveScroll`，
 * 往 `body` 注入 `overflow:hidden !important` + `margin-right:15px !important` →
 * 冻结列表滚动、放大文档 `scrollWidth`（触发 Chromium issue 541684116 的 800px
 * 回归）、拦截滚动事件；且 Radix `Select` **根本不可搜索**（契约约束 32）。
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
  /**
   * 浮层的高度（px）—— **头部下方 → 入口上方**的那段空间。
   *
   * `null` = 还没量（首帧）→ 用类名里的兜底高度。
   *
   * 宽度**不用量**：浮层用 `inset-x-0`，宽度 = 触发器（入口）的宽度 ——
   * 业界默认就是「下拉宽度 = 触发器宽度」（Radix `--radix-popover-trigger-width`、
   * AntD `dropdownMatchSelectWidth`、MUI `popperWidth: 'same'`）。
   */
  const [panelHeight, setPanelHeight] = useState<number | null>(null);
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
   * 浮层的高度 —— **头部下方 → 入口上方**的那段空间。
   *
   * 两个边界：
   *
   * - 上边界 = **头部**（品牌 + 站点开关 + 齿轮）的下边缘 + 间隙 ——
   *   头部 MUST 仍然看得见。浮层一旦比触发器窄、又盖到主页顶端，
   *   就会把品牌与齿轮切掉一半（齿轮按钮被盖掉右半边 → 看着像坏了）。
   * - 下边界 = 入口的上边缘 - 间隙（`mb-2` 已经留了这 8px）。
   *
   * 弹窗的高度是**内容驱动**的（清单越长弹窗越高），所以这段空间是浮动的：
   * 写死一个值要么留白、要么盖过头部。
   */
  useLayoutEffect(() => {
    if (!open) {
      return;
    }
    const root = rootRef.current;
    const canvas = root?.closest<HTMLElement>('[data-popup-canvas]');
    if (!root || !canvas) {
      return;
    }
    const rootRect = root.getBoundingClientRect();
    const header = canvas.querySelector<HTMLElement>('[data-popup-header]');
    const top = header ? header.getBoundingClientRect().bottom : canvas.getBoundingClientRect().top;
    const available = rootRect.top - top - PANEL_GAP * 2;
    // 量不出来（首帧 / 无布局环境）→ 用兜底高度
    setPanelHeight(available > 0 ? Math.floor(available) : MIN_PANEL_HEIGHT);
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
       * 入口 —— **始终在位**（浮层浮在它**上面**，不占它的位置）：
       * 主页的高度 MUST NOT 因为浮层打开而变一下。
       */}
      {/*
       * 已达上限时：**常驻**一行说明（不 hover 也能看见）。
       *
       * ⚠️ 入口按钮早先用的是**原生 `disabled`** → 浏览器**不派发指针事件**
       * → tooltip 根本弹不出来 → 用户只看到一个突然变灰的按钮，
       * 完全不知道为什么点不了（用户反馈：「已经添加到最多个数时区后，
       * 下面的按钮不可按时，需要在合适的地方说明最多只能添加 5 个」）。
       *
       * 所以：① 按钮改用 `aria-disabled`（同删除按钮的做法，tooltip 才弹得出来）；
       *      ② 再加这一行**看得见**的原因 —— 提示不该藏在 hover 里。
       */}
      {atLimit ? (
        <p className="pb-1.5 text-xs leading-tight text-muted-foreground">
          {timezones.length} of {MAX_TIMEZONES} time zones used — remove one to add another.
        </p>
      ) : null}

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-disabled={atLimit ? true : undefined}
            className={cn(
              'h-8 w-full justify-start gap-2 border border-dashed border-input px-2 text-muted-foreground hover:bg-accent hover:text-foreground',
              atLimit &&
                'cursor-not-allowed opacity-60 hover:bg-transparent hover:text-muted-foreground',
            )}
            onClick={() => {
              // 已满额 → 不展开面板（入口**留在原位**，只是不能用了）
              if (atLimit) {
                return;
              }
              setOpen((current) => !current);
            }}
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

      {/*
       * 浮层 —— **锚在入口上方**的搜索面板（契约约束 34-e / 34-f）。
       *
       * 搜索 UI 与主页**不在同一层**：它是一张浮在主页上面的卡片，
       * 但它**从入口往上长**，高度止于**头部下方**。
       *
       * - `bottom-full` + `mb-2`：面板的下边缘贴着入口的上边缘（往上长）；
       * - `inset-x-0`：与**触发器（入口）同宽** —— 业界默认（Radix /
       *   AntD / MUI 都是「下拉宽度 = 触发器宽度」）；
       * - 定位基准是**入口自己**（根节点 `relative`）；
       * - 高度按「头部下方 → 入口上方」量出来（写死会留白或盖过头部）。
       */}
      {open ? (
        <div
          className="absolute inset-x-0 bottom-full z-30 mb-2 h-[200px] overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-lg"
          style={panelHeight ? { height: `${panelHeight}px` } : undefined}
        >
          <Command
            shouldFilter={false}
            className="flex h-full w-full min-h-0 flex-col overflow-hidden"
          >
            {/*
             * 搜索框 —— 浮层自己的第一行。
             * 高度与收起态的入口按钮一致（32px），两处的手感一样。
             */}
            <div className="shrink-0 border-b border-border p-3">
              <CommandInput
                ref={inputRef}
                value={query}
                onValueChange={setQuery}
                placeholder="Search time zone or UTC offset…"
                wrapperClassName="rounded-md border border-border bg-background px-2 shadow-sm"
                className="h-8 py-1"
                // `Esc` MUST 关闭浮层，MUST NOT 关闭弹窗（契约约束 55）
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    setOpen(false);
                  }
                }}
              />
            </div>

            {/* 结果列表 —— 自己滚动，面板的高度是固定的 */}
            <CommandList className="max-h-none min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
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
          </Command>
        </div>
      ) : null}
    </div>
  );
}
