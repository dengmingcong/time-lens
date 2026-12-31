import { useRef, useState } from 'react';
import { ArrowUpRight, Blocks, Braces, type LucideIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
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
  /**
   * 这一项是否**在新标签页打开** —— 为真时在行尾画一枚淡色 `↗`，
   * 让用户点之前就知道「它不会关掉弹窗，而是另开一页」。
   */
  opensInNewTab?: boolean;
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
    opensInNewTab: true,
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
       *
       * ⚠️ **打开时 MUST 有激活底色**（用户 2026-12-31 反馈「菜单和按钮像飘在
       * 一起的两个元素」）—— 用 React 的 `open` 状态直接给类名，而不是
       * `data-[state=open]:`：这个按钮同时挂着 Tooltip 与 Popover 两层
       * `data-state`，谁赢取决于 Slot 的合并顺序，靠属性选择器不稳。
       */}
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className={cn('h-7 w-7', open && 'rounded-md bg-[#F4F4F5] dark:bg-[#383838]')}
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
       * 往左溢出画布）；`sideOffset={6}` ≡ `mt-1.5`（Radix 用 offset 量间距）。
       *
       * ## 视觉规格（用户 2026-12-31 拍板，推翻 T090 的 macOS 毛玻璃菜单）
       *
       * 菜单 MUST 与弹窗里的卡片**同款**：实心、12px 档圆角、细灰描边、
       * 一层拉开景深的阴影。之前的三处问题与对应修法：
       *
       * | 问题 | 修法 |
       * |------|------|
       * | 底色半透明 → 下面的文字与开关全透出来 | `bg-white`（**绝不透明**，MUST NOT 再加 `backdrop-blur` / alpha） |
       * | 阴影与描边不实、圆角偏大（胶囊感） | `rounded-xl` + `border-[#E5E7EB]` + 两层阴影 |
       * | 触发按钮没有激活态 | 打开时 `bg-[#F4F4F5]`（见上面的触发器） |
       *
       * ⚠️ 宽度 MUST 由内容决定（`w-max`）—— 菜单是「贴着内容收紧」的，
       * 写死宽度会让它在只有一两项时变成一张空荡荡的面板。
       *
       * ⚠️ 深色档（用户 2026-12-31 拍板「浅色照抄 + 深色给等价实心档」）：
       * 面 = 弹窗深色卡片同色 `#272727`、描边 = `--border` 深色档 `#3D3D3D`，
       * **同样实心不透明**。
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
        className="w-max min-w-[12.5rem] max-w-[var(--radix-popover-content-available-width)] rounded-xl border border-[#E5E7EB] bg-white p-1.5 shadow-[0_8px_24px_-4px_rgba(15,23,42,0.12),0_2px_6px_rgba(15,23,42,0.06)] dark:border-[#3D3D3D] dark:bg-[#272727] dark:shadow-[0_8px_24px_-4px_rgba(0,0,0,0.55),0_2px_6px_rgba(0,0,0,0.35)]"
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
             * 菜单项 —— 13px / medium / `#18181B`；`rounded-lg` + `px-2.5 py-2`；
             * 悬停与键盘焦点共用同一个底色 `#F4F4F5`（MUST NOT 只有 hover ——
             * 方向键导航时也要看得见焦点在哪）。
             *
             * ⚠️ 箭头 `↗` MUST `aria-hidden` —— 否则无障碍名称会变成
             * 「JSON Timestamp Converter ↗」，可达性测试按名字取项会失配。
             */
            className="flex w-full cursor-default select-none items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-[#18181B] outline-none transition-colors hover:bg-[#F4F4F5] focus:bg-[#F4F4F5] dark:text-[#FAFAFA] dark:hover:bg-[#383838] dark:focus:bg-[#383838]"
            onClick={() => {
              setOpen(false);
              item.onSelect();
            }}
          >
            <item.icon className="size-4 shrink-0 text-muted-foreground" />
            {item.label}
            {item.opensInNewTab ? (
              <ArrowUpRight
                aria-hidden="true"
                className="ml-auto size-3.5 shrink-0 text-[#9CA3AF] dark:text-[#A6A6A6]"
              />
            ) : null}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
