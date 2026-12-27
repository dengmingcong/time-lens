import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { TimezonePanel } from '@/components/TimezonePanel';
import { cn } from '@/lib/utils';
import { MAX_TIMEZONES } from '../shared/constants';
import type { TimezoneConfig } from '../shared/types';

interface TimezoneComboboxProps {
  /** 当前已配置的时区（用于「满额禁用」与去重）。 */
  timezones: TimezoneConfig[];
  /** 选中一个时区。 */
  onSelect: (timezoneId: string) => void;
}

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
 *
 * 面板内容（搜索 + 分组 + 多维搜索）由 `TimezonePanel` 提供 ——
 * 与「输入时区选择器」共用同一份实现（契约约束 70）。
 */
export default function TimezoneCombobox({
  timezones,
  onSelect,
}: TimezoneComboboxProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const atLimit = timezones.length >= MAX_TIMEZONES;
  const listedIds = useMemo(() => new Set(timezones.map((item) => item.id)), [timezones]);
  /** 计算 UTC 偏移量的基准时刻 —— 选面板打开时取一次即可。 */
  const now = useMemo(() => Date.now(), [open]);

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
  const [panelHeight, setPanelHeight] = useState<number | null>(null);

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

  const handleSelect = (timezoneId: string): void => {
    // 已添加的时区带对勾且**不可再选** —— 但仍要收起面板。
    if (!listedIds.has(timezoneId)) {
      onSelect(timezoneId);
    }
    setOpen(false);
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
          <TimezonePanel
            listedIds={listedIds}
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
