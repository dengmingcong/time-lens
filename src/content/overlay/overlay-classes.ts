/**
 * 浮层共用的类名 —— **尺寸一律 px**（FR-037 / O6）。
 *
 * ⚠️ 为什么需要这一层覆盖：shadcn 的 `Button` 默认尺寸是 **rem 档**
 *   （`h-9 w-9` / `text-sm` / `gap-2` / `[&_svg]:size-4`）→ 在**宿主页**里
 *   `rem` 会随宿主页的根字号漂移（`rem` 按**文档根元素**解析，影子根改不了）。
 *   → 浮层里的每一个尺寸档 MUST 覆盖成**任意值**（px）。
 *
 * ⚠️ 覆盖用**任意值**（`h-[24px]`）而不是新增主题档：那是 Tailwind 官方
 *   覆盖任意工具类的方式；`tailwind-merge`（`cn()` 内部）会把被覆盖的默认档
 *   **从最终类名里删掉** —— 实测 `h-9` / `w-9` / `text-sm` / `gap-2` /
 *   `[&_svg]:size-4` 都不会残留。
 *
 * ⚠️ `rounded-md`（shadcn 默认）走 `var(--radius)` → 浮层的 `--radius` 是
 *   **10px**（见 `overlay-tokens.css`）→ 同样是 px，MUST NOT 覆盖。
 */

/**
 * 浮层**图标按钮**的基础尺寸（覆盖 shadcn `Button` 的 rem 档）。
 *
 * ⚠️ `gap-[2px]` 与 `[&_svg]:size-[14px]` MUST NOT 漏 —— shadcn 默认是
 *   `gap-2`（0.5rem）与 `[&_svg]:size-4`（1rem），两者都会随宿主页根字号漂移。
 */
export const OVERLAY_ICON_BUTTON_CLASS =
  'h-[24px] w-[24px] gap-[2px] text-[12px] [&_svg]:size-[14px]';

/**
 * 浮层**头部动作按钮**（固定 / 关闭）的类名。
 *
 * 改版稿的取值：**24×24**、圆角 **6px**、透明底。
 *
 * ⚠️ 与上一轮「圆形（`rounded-full`）」不同 —— 改版稿统一改成**圆角矩形**
 *   （与行内的复制按钮同一套语言：图标按钮 = 圆角矩形，不是圆形）。
 *   行业依据：shadcn / Radix Themes / Carbon 的 icon button 档位都是
 *   圆角矩形（`rounded-md`），圆形只用于**头像**与**状态点**。
 */
export const OVERLAY_HEADER_BUTTON_CLASS = `${OVERLAY_ICON_BUTTON_CLASS} rounded-[6px]`;

/**
 * 浮层**行内复制按钮**的类名 —— **右侧固定操作轨道**。
 *
 * 改版稿的取值：**28×28**、圆角 **7px**、透明底。
 *
 * ⚠️ 为什么是 28px 而不是上一轮的 24px：
 *   复制按钮是这条轨道上的**唯一点击目标**（浮层停在页面里时，用户是用鼠标
 *   去「够」它的）→ 点击热区 SHOULD 明显大于旁边的小图标按钮
 *   （Apple HIG 的最小命中区 44×44pt 是移动端下限，桌面端工具条按钮的
 *   通行做法是 28~32px）。同时 28px 让它在一列里形成一条**看得见的竖直轨道**。
 */
export const OVERLAY_COPY_BUTTON_CLASS =
  'h-[28px] w-[28px] shrink-0 gap-[2px] text-[12px] [&_svg]:size-[14px] rounded-[7px]';

/**
 * 浮层的**品牌淡色底**（悬停 / 强调态）—— `hsl(var(--overlay-tint-soft))`。
 *
 * ⚠️ 用**任意值**而不是新增 Tailwind 主题色：`tailwind.config.js` 是**共享**的
 *   （弹窗与浮层共用一份）→ 在那里加主题色会同时撑大弹窗的 CSS 体积
 *   （research.md §16.8 已记过这个代价）。浮层专用的颜色 MUST 留在浮层自己的
 *   令牌里。
 */
export const OVERLAY_SOFT_BG_CLASS = 'bg-[hsl(var(--overlay-tint-soft))]';

/** 浮层的**品牌淡色发丝线**（行间分割线 / 头部下边框）。 */
export const OVERLAY_HAIRLINE_CLASS = 'border-[hsl(var(--overlay-tint-hairline))]';

/** 浮层的**品牌淡色边框**（卡片外框）。 */
export const OVERLAY_BORDER_CLASS = 'border-[hsl(var(--overlay-tint-border))]';

/** 浮层的**品牌淡色头部底**。 */
export const OVERLAY_HEADER_BG_CLASS = 'bg-[hsl(var(--overlay-tint-header))]';
