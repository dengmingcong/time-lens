import { useRef, useState } from 'react';
import { Blocks, Braces, type LucideIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { openJsonPage } from '../shared/json-page';

/**
 * 「扩展」下拉菜单 —— 弹窗**头部**的入口按钮（品牌名右侧、齿轮旁）。
 *
 * ## 它是什么
 *
 * 一个**代表扩展本身**的按钮（lucide `Blocks` = 一组可插拔的模块），
 * 点开是一张**下拉菜单**，菜单里列的是这个扩展**单独打开的功能页**。
 * 目前只有一项（JSON 时间戳转换器）；**后续加新功能 = 往 `MENU_ITEMS`
 * 里加一行**，界面代码不用动。
 *
 * ## 为什么用 `Popover` 而不是 Radix `DropdownMenu`
 *
 * - Radix 的 `DropdownMenu` 与 `Dialog` / `Select` 一样**强制包
 *   `RemoveScroll`** → 往 `body` 注入 `overflow:hidden !important` →
 *   冻结滚动、改写文档宽度（契约约束 31 / 32 记录过的真实故障）。
 * - `Popover` 默认 `modal={false}` → **不改 `body`**；仓库里**已有**
 *   `@radix-ui/react-popover`（格式下拉、记号帮助都用它）→ **零新依赖**。
 * - 菜单语义（`role="menu"` / `role="menuitem"`）与方向键导航在本组件里
 *   自己实现 —— Radix `Popover` 不提供，但也不需要第二套键盘逻辑。
 */

/** 菜单项 —— 新增一项就是往这个数组里加一行。 */
interface ExtensionsMenuItem {
  /** 稳定的标识（React key + 未来做「记住上次选中」时的键）。 */
  id: string;
  /** 菜单项的可见文字。 */
  label: string;
  /** 菜单项的图标。 */
  icon: LucideIcon;
  /** 被选中时的动作。 */
  onSelect: () => void;
}

/** 菜单项清单 —— 目前只有 JSON 提取页一项。 */
const MENU_ITEMS: ExtensionsMenuItem[] = [
  {
    id: 'json-timestamp-converter',
    label: 'JSON Timestamp Converter',
    icon: Braces,
    onSelect: () => {
      void openJsonPage();
    },
  },
];

export default function ExtensionsMenu(): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  /**
   * 方向键在菜单项之间移动焦点（`ArrowDown` / `ArrowUp` / `Home` / `End`）。
   *
   * Radix `Popover` 只负责「打开 / 关闭 / Esc」，**不**提供菜单级的键盘导航
   * → 这里自己实现一份「焦点在这几项之间轮转」的最小逻辑。
   */
  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const items = Array.from(
      contentRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    if (items.length === 0) {
      return;
    }

    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
    let nextIndex: number | null = null;
    if (event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % items.length;
    } else if (event.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + items.length) % items.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = items.length - 1;
    }

    if (nextIndex === null) {
      return;
    }
    event.preventDefault();
    items[nextIndex]?.focus();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {/*
       * ⚠️ 触发器同时是 **Tooltip** 与 **Popover** 的触发器 ——
       * 两层 `asChild` 套同一个 `Button`（Radix 的 Slot 会把两边的
       * 事件与属性合并到同一个 DOM 节点上）。
       *
       * ⚠️ MUST NOT 做成「只有图标、悬停也不说是什么」的按钮（FR-052）——
       * tooltip 与无障碍名称都叫 `Extensions`。
       */}
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="h-7 w-7"
              aria-label="Extensions"
              aria-haspopup="menu"
            >
              <Blocks />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Extensions</TooltipContent>
      </Tooltip>

      {/*
       * 菜单挂在按钮**下方**、**右对齐**（触发器在头部最右边，右对齐才不会
       * 往左溢出画布）。
       *
       * ⚠️ **整体按 macOS 系统菜单的规格做**（Apple HIG / AppKit）：
       *
       * | macOS 菜单 | 本实现 |
       * |-----------|--------|
       * | 13px 菜单文字 | `text-[13px]`（面板的 `font-family` 已经是 `-apple-system` → SF Pro） |
       * | 22px 行高 | `py-[2px]` + `leading-[17px]` ≈ 21px |
       * | 高亮是**内缩的圆角胶囊** | 面板 `p-[5px]` + 项 `rounded-[4px]` → 高亮离面板边 5px |
       * | 半透明毛玻璃 + 发丝描边 + 深投影 | `backdrop-blur-xl` + `border` + `shadow-[var(--menu-shadow)]` |
       * | 面板最小宽 200px | `min-w-[12.5rem]` |
       * | 文字紧跟图标 | `gap-2` + 16px 图标 |
       *
       * ⚠️ 宽度 MUST 由内容决定（`w-max`）—— 菜单是「贴着内容收紧」的，
       * 写死宽度会让它在只有一两项时变成一张空荡荡的面板。
       *
       * ⚠️ `role="menu"` **覆盖** Radix `Popover` 默认的 `role="dialog"`
       * （它的 props 排在默认 role 之后）→ 面板本身就是那张菜单，
       * 菜单项直接是它的子元素（与 Radix `DropdownMenu` 的结构一致）。
       */}
      <PopoverContent
        ref={contentRef}
        role="menu"
        aria-label="Extensions"
        side="bottom"
        align="end"
        sideOffset={6}
        collisionPadding={8}
        className="w-max min-w-[12.5rem] max-w-[var(--radix-popover-content-available-width)] rounded-[10px] border border-[hsl(var(--menu-border))] bg-[hsl(var(--menu-surface))] p-[5px] text-[hsl(var(--menu-foreground))] shadow-[var(--menu-shadow)] backdrop-blur-xl"
        onKeyDown={handleMenuKeyDown}
        /*
         * Radix `Popover` 默认把焦点落在**面板本身**（面板 `tabindex="-1"`）
         * → 这里改成落在**第一项**上：菜单一打开就能直接用方向键 / 回车操作。
         */
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          contentRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
        }}
      >
        {MENU_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            /*
             * 菜单项 —— macOS 菜单的行：**13px 文字**、紧凑行高、
             * 高亮是**内缩的圆角胶囊**（`rounded-[4px]` + 面板 `p-[5px]`）。
             * 高亮底色用 `--menu-highlight`（浅色：黑 8% / 深色：白 14%）。
             */
            className="relative flex cursor-default select-none items-center gap-2 rounded-[4px] px-[6px] py-[2px] text-[13px] leading-[17px] outline-none transition-colors hover:bg-[hsl(var(--menu-highlight))] hover:text-[hsl(var(--menu-foreground))] focus:bg-[hsl(var(--menu-highlight))] focus:text-[hsl(var(--menu-foreground))] [&>svg]:size-4 [&>svg]:shrink-0"
            onClick={() => {
              setOpen(false);
              item.onSelect();
            }}
          >
            <item.icon className="text-muted-foreground" />
            {item.label}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
