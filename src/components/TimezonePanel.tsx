import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandList,
  CommandItem,
} from '@/components/ui/command';
import { cn } from '@/lib/utils';
import { getTimezoneCatalog, searchTimezones } from '../lib/timezone';
import type { TimezoneCatalogItem } from '../lib/timezone';
import { formatUtcOffsetLabel } from '../lib/timezone-format';
import { getRecentTimezones } from '../shared/recent-storage';
import { onStorageChanged } from '../shared/storage';
import { STORAGE_KEY_RECENT_TIMEZONES } from '../shared/constants';
import type { RecentTimezoneEntry } from '../shared/types';

export interface TimezonePanelProps {
  /**
   * **已加入清单**的时区（带对勾、不可再选）。
   *
   * 「添加时区」的面板传清单里的 ID；**输入时区选择器传空集合** ——
   * 它指定的是「输入的墙上时间属于哪个时区」，与清单无关（FR-065）。
   */
  listedIds: ReadonlySet<string>;
  /**
   * **当前选中**的那一个（输入时区选择器传当前值）。
   *
   * 它在面板里 MUST **置灰 + 打勾**（再选一次没有意义）—— 与「已加入清单」的
   * 标记同一套外观，让两个浮层看起来一致。
   */
  currentId?: string;
  /** 计算 UTC 偏移量的基准时刻 —— 选面板打开时取一次即可。 */
  now: number;
  /** 选中一个时区（面板**不**自行收起，收起由调用方决定）。 */
  onSelect: (timezoneId: string) => void;
  /** 搜索框的 ref —— 展开后聚焦它（⌘K / Ctrl+K，契约约束 56）。 */
  inputRef: React.RefObject<HTMLInputElement | null>;
  /** 搜索框提示语。 */
  placeholder?: string;
  /** 搜不到时的文案。 */
  emptyText?: string;
  /** 展开后是否自动聚焦搜索框（默认聚焦）。 */
  autoFocus?: boolean;
  /** `Esc` 时收起面板（契约约束 55：MUST 关闭浮层，MUST NOT 关闭弹窗）。 */
  onClose?: () => void;
}

/**
 * 时区**搜索面板** —— 「添加时区」与「输入时区选择器」共用的一张浮层内容。
 *
 * ## 为什么共用
 *
 * 候选集、搜索规则（多维关键词）、分组方式、UTC 偏移量的展示全都一样 ——
 * 两处各写一份必然漂移（FR-043 / FR-044 的行为 MUST 一致）。
 * 差别只在**触发器**与**展开方向**：
 *
 * - 「添加时区」：虚线按钮，浮层**向上**展开（贴着清单上沿）；
 * - 「输入时区选择器`：紧凑按钮，浮层**向下**展开（浮在时区卡片上方）。
 *
 * ## 面板内部
 *
 * - 上半部分：搜索框（cmdk，`shouldFilter={false}` —— 过滤由我们自己做，
 *   因为要支持「国家 / 城市 / 缩写 / UTC 偏移」的多维匹配）；
 * - 下半部分：结果列表。**未搜索**时按「Recent + 洲分组」展示；
 *   **搜索时**返回扁平结果（同一时区 MUST NOT 出现两次，约束 37）。
 *
 * ⚠️ MUST NOT 使用 Radix `Popover` / `Dialog` / `Select`（契约约束 31 / 32 / 33）：
 * `Dialog` 强制包 `RemoveScroll`（改写 `body`），`Popover` 的 portal 会跑到画布
 * **外面**（画布是圆角的，浮层会露在圆角之外），`Select` 根本不可搜索。
 */
export function TimezonePanel({
  listedIds,
  currentId,
  now,
  onSelect,
  inputRef,
  placeholder = 'Search time zone or UTC offset…',
  emptyText = 'No time zone found.',
  autoFocus = true,
  onClose,
}: TimezonePanelProps): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<RecentTimezoneEntry[]>([]);

  /**
   * 「最近使用」的读取 —— **两个时区选择框共用同一份数据**（FR-068）。
   *
   * 「添加时区」与「输入时区选择器」写的是同一个存储键
   * （`settings.recentTimezones`）→ 一个改了，另一个 MUST 跟着变。
   *
   * 订阅 `chrome.storage.onChanged`（`shared/storage.ts` 里既有的机制）而不是
   * 各读各的：面板是**常驻挂载**的（展开时才渲染内容，但组件一直在树上），
   * 只在挂载时读一次的话，另一边改完它不会更新。
   */
  useEffect(() => {
    let cancelled = false;
    const load = (): void => {
      void getRecentTimezones().then((entries) => {
        if (!cancelled) {
          setRecent(entries);
        }
      });
    };
    load();
    const unsubscribe = onStorageChanged((changes, areaName) => {
      if (areaName !== 'local' || !(STORAGE_KEY_RECENT_TIMEZONES in changes)) {
        return;
      }
      load();
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  // 展开后聚焦搜索框（⌘K / Ctrl+K 也走这条路）
  useEffect(() => {
    if (!autoFocus) {
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [autoFocus, inputRef]);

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
   * ⚠️ `Recent` 组显示的是**两个时区选择框共用的同一份**数据 —— 包括**已经在清单里**
   * 的那些（带对勾、不可再选）。
   *
   * 早先这里把「已在清单里」的 Recent **藏掉**了（避免与洲分组重复）→ 用户反馈
   * 「两个时区选择框的 recent 没有共用」：在上面选了 `Asia/Shanghai`（清单里本来
   * 就有），下面的浮层里 Recent 是空的 —— 看着就像两边的数据不是一份。
   *
   * 用户拍板：**允许重复** —— Recent 里也显示它（带对勾），洲分组里照旧也有它。
   *
   * ⚠️ 浏览态 MUST 列出**全部**时区（419 条），MUST NOT 按洲截断 ——
   * 用户反馈：「时区下拉列表显示所有时区，不要隐藏」。
   *
   * 性能实测（有头 Chrome 159）：一次性渲染 419 个条目 **≈ 33ms**，
   * 面板仍是 280px 的**有界滚动区**（多出来的只是滚动范围，不是布局变化），
   * 检索仍走 419 条的线性扫描（每键 < 5ms，结果上限 50 条）。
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
      items,
    }));
  }, [query]);

  const recentItems = useMemo(() => {
    if (query.trim()) {
      return [];
    }
    const catalog = getTimezoneCatalog();
    return recent
      .map((entry) => catalog.find((item) => item.id === entry.timezoneId))
      .filter((item): item is TimezoneCatalogItem => Boolean(item));
  }, [recent, query]);

  /**
   * 渲染一条候选。
   *
   * @param valuePrefix cmdk 的 `value` 前缀 —— Recent 组用它把**同名**条目与洲分组
   *   里的那一条**区分开**。
   *
   * ⚠️ cmdk 是按 `value` 追踪「当前选中项」的：同一个 `value` 出现两次时，悬停其中
   * 一条会**两条一起高亮**（实测）。Recent 组与洲分组可能包含同一个时区
   * （用户拍板：允许重复）→ 给 Recent 的条目一个带前缀的 `value`，
   * 高亮就只落在被悬停的那一条上。显示的文本与 `onSelect` 传出的时区 ID 不变。
   */
  const renderItem = (item: TimezoneCatalogItem, valuePrefix = ''): React.JSX.Element => {
    const added = listedIds.has(item.id);
    /** 当前选中项（输入时区）—— 再选一次没有意义 → 与「已加入清单」同样置灰 + 打勾。 */
    const current = currentId === item.id;
    const marked = added || current;
    return (
      <CommandItem
        key={`${valuePrefix}${item.id}`}
        value={`${valuePrefix}${item.id}`}
        // 已添加 / 已选中的时区**不可再选**（添加是幂等的、选中即当前值），
        // 但 MUST 继续显示并带对勾。
        disabled={marked}
        onSelect={() => onSelect(item.id)}
        className={marked ? 'text-muted-foreground' : undefined}
      >
        <span className="truncate">{item.id}</span>
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          {/* UTC 偏移量 —— 按**当前时刻**计算，夏令时切换时自动变化 */}
          <span className="font-mono text-xs tabular-nums text-muted-foreground/80">
            {formatUtcOffsetLabel(now, item.id)}
          </span>
          {marked ? (
            <Check
              className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-label={current ? 'Currently selected' : 'Already added'}
            />
          ) : null}
        </span>
      </CommandItem>
    );
  };

  return (
    <Command shouldFilter={false} className="flex h-full w-full min-h-0 flex-col overflow-hidden">
      {/*
       * 搜索框 —— 浮层自己的第一行。
       * 高度与收起态的入口按钮一致（32px），两处的手感一样。
       */}
      <div className="shrink-0 border-b border-border p-3">
        <CommandInput
          ref={inputRef}
          value={query}
          onValueChange={setQuery}
          placeholder={placeholder}
          wrapperClassName="rounded-md border border-border bg-background px-2 shadow-sm"
          className="h-8 py-1"
          // `Esc` MUST 关闭浮层，MUST NOT 关闭弹窗（契约约束 55）
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              onClose?.();
            }
          }}
        />
      </div>

      {/* 结果列表 —— 自己滚动，面板的高度是固定的 */}
      <CommandList className="max-h-none min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        {query.trim() ? (
          <>
            <CommandEmpty>{emptyText}</CommandEmpty>
            {flatResults.map((item) => renderItem(item))}
          </>
        ) : (
          <>
            {recentItems.length > 0 ? (
              <CommandGroup heading="Recent">
                {recentItems.map((item) => renderItem(item, 'recent:'))}
              </CommandGroup>
            ) : null}

            {groups.map((group) => (
              <CommandGroup key={group.continent} heading={group.continent}>
                {group.items.map((item) => renderItem(item))}
              </CommandGroup>
            ))}
          </>
        )}
      </CommandList>
    </Command>
  );
}

/* ------------------------------------------------------------------ *
 * 输入时区选择器
 * ------------------------------------------------------------------ */

export interface TimezoneSelectProps {
  /** 当前选中的时区（canonical IANA ID）。 */
  value: string;
  /** 选中一个时区。 */
  onSelect: (timezoneId: string) => void;
}

/**
 * 触发器宽度（px）—— 400px 弹窗里与日期时间输入框同一行。
 *
 * ⚠️ 148 → 136：Date & Time 那一行还要塞下「应用键（→）」，
 * 而原生日期时间输入框的文字宽度**随语言而变**（最宽的英文格式
 * `12/25/2026, 09:55:42 PM` 约 152px）→ 挤掉的是**文字**，不是空白。
 * 136px 让输入框的可用文字宽度维持在 136px，与加按钮之前**一模一样**。
 */
const TRIGGER_WIDTH = 136;

/**
 * 浮层宽度（px）的**兜底值** —— 量不出来时（首帧 / 无布局环境）用。
 *
 * = 弹窗画布 400px − 画布内边距 24px − 卡片边框 2px − 卡片内边距 16px。
 */
const FALLBACK_PANEL_WIDTH = 358;

/** 浮层高度（px）—— 有界滚动区，内容自己滚（契约约束 71）。 */
const PANEL_HEIGHT = 280;

/** 浮层与画布下边缘之间至少留出的间隙（px）。 */
const CANVAS_GAP = 8;

/** 「没有任何时区已加入清单」的空集合（输入时区选择器用，避免每次渲染新建）。 */
const NO_LISTED_IDS: ReadonlySet<string> = new Set<string>();

/**
 * **输入时区选择器** —— Date & Time 方向下「输入的墙上时间属于哪个时区」。
 *
 * 契约：contracts/popup-ui.md §3.4 约束 70 / 71；FR-062 / FR-063。
 *
 * ## 与「添加时区」的区别
 *
 * | | 添加时区 | 输入时区选择器 |
 * |---|---|---|
 * | 触发器 | 虚线「+ Search a time zone to add…」 | 紧凑按钮（显示当前 IANA 标识） |
 * | 展开方向 | **向上**（贴着清单上沿） | **向下**（浮在时区卡片上方） |
 * | 候选 | 清单里已有的带对勾、不可再选 | **全部可选**（与清单无关，FR-065） |
 * | 置灰 + 打勾 | 清单里**已有**的那些 | **当前选中的那个**（再选一次没意义） |
 *
 * ## 为什么面板比触发器宽
 *
 * 契约约束 34-f 写的是「下拉宽度 = 触发器宽度」（业界默认）。但这里的触发器只有
 * ~136px，而候选行带 IANA 标识（最长 30 字符，如 `America/Argentina/Buenos_Aires`）
 * → 同宽必然截断，与约束 34-g「不截断」的目标冲突。
 *
 * 故取**整行宽**（触发器所在那一行的宽度）：与下方「添加时区」的浮层
 * （`inset-x-0`，同样是整行宽）**左右边缘完全对齐**，两个时区选择框看起来一致。
 */
export function TimezoneSelect({ value, onSelect }: TimezoneSelectProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  /** 计算 UTC 偏移量的基准时刻 —— 面板打开时取一次即可。 */
  const now = useMemo(() => Date.now(), [open]);
  /**
   * 浮层的高度 —— **画布下边缘 → 触发器下边缘**之间可用的空间。
   *
   * ⚠️ MUST 按可用空间限高：画布是**内容驱动**的（清单短时画布只有 ~350px），
   * 固定 280px 的浮层会**超出画布下边缘** → 被画布的圆角裁掉（实测）。
   */
  const [panelHeight, setPanelHeight] = useState(PANEL_HEIGHT);
  /**
   * 浮层的宽度 —— **整行宽**（与下方「添加时区」的浮层一致）。
   *
   * 量的是**触发器所在那一行**（flex 容器）的宽度：浮层从触发器的左边缘展开，
   * 宽度取整行 → 右边缘正好落在卡片的内容右缘上。
   */
  const [panelWidth, setPanelWidth] = useState(FALLBACK_PANEL_WIDTH);

  // 展开时量一次可用空间
  useLayoutEffect(() => {
    if (!open) {
      return;
    }
    const root = rootRef.current;
    if (!root) {
      return;
    }

    /*
     * 宽度 —— **整行宽**（与画布无关，先量它）。
     *
     * 量的是**触发器所在那一行**（flex 容器）的宽度：浮层从触发器的左边缘展开，
     * 宽度取整行 → 右边缘正好落在卡片的内容右缘上，与下方「添加时区」的浮层
     * （同样是整行宽）左右对齐。
     */
    const rowWidth = root.parentElement?.clientWidth ?? 0;
    setPanelWidth(rowWidth > 0 ? rowWidth : FALLBACK_PANEL_WIDTH);

    // 高度 —— 画布下边缘 → 触发器下边缘之间可用的空间
    const canvas = root.closest<HTMLElement>('[data-popup-canvas]');
    if (!canvas) {
      return;
    }
    const rootRect = root.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const available = canvasRect.bottom - rootRect.bottom - CANVAS_GAP;
    setPanelHeight(available > 0 ? Math.min(PANEL_HEIGHT, Math.floor(available)) : PANEL_HEIGHT);
  }, [open]);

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

  // ⌘K / Ctrl+K → 聚焦搜索框（面板已展开时）
  useEffect(() => {
    if (!open) {
      return;
    }
    const handler = (event: globalThis.KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        window.setTimeout(() => inputRef.current?.focus(), 0);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open]);

  const handleSelect = (timezoneId: string): void => {
    onSelect(timezoneId);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-label="Input time zone"
        title={value}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={cn(
          'flex h-8 items-center justify-between gap-1 rounded-lg border border-input bg-background px-2 text-xs shadow-sm',
          'transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
        )}
        style={{ width: TRIGGER_WIDTH }}
      >
        <span className="truncate font-mono">{value}</span>
        <svg
          className="h-3.5 w-3.5 shrink-0 opacity-60"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {/*
       * 浮层 —— **向下**展开、**左对齐**于触发器、**整行宽**。
       *
       * 触发器在输入卡片（弹窗顶部）的**左端**，向上展开会盖住头部（品牌 / 站点开关 /
       * 齿轮）—— 契约约束 34-f 要求头部 MUST 仍然看得见。向下展开则浮在时区卡片**上方**，
       * 与「添加时区」的面板是同一种「浮在主页上方」的层。
       */}
      {open ? (
        <div
          className="absolute left-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-lg"
          style={{ width: panelWidth, height: panelHeight }}
        >
          <TimezonePanel
            listedIds={NO_LISTED_IDS}
            currentId={value}
            now={now}
            onSelect={handleSelect}
            onClose={() => setOpen(false)}
            inputRef={inputRef}
          />
        </div>
      ) : null}
    </div>
  );
}
