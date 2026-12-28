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

/** 浮层图标按钮的类名（覆盖 shadcn `Button` 的 rem 档）。 */
export const OVERLAY_ICON_BUTTON_CLASS =
  'h-[24px] w-[24px] gap-[2px] text-[12px] [&_svg]:size-[14px]';

/**
 * 浮层**角落动作按钮**（固定 / 关闭）的类名。
 *
 * ⚠️ **圆形**是业界的做法，不是随手选的：
 *   - Radix UI 官方示例的 CSS：`.PopoverClose { border-radius: 100%; height/width: 25px; }`
 *   - Growthbook 的生产代码：`variant="ghost" radius="full"`（圆形）
 *   → 角落的关闭/动作按钮在业界**一律是圆的**；而**行内**的图标按钮
 *     （复制）走的是圆角矩形（Maersk / Zendesk / PatternFly 的 inline icon button）。
 *
 * → 所以：角落动作按钮**圆**，行内复制按钮**圆角矩形**。
 */
export const OVERLAY_CORNER_BUTTON_CLASS = `${OVERLAY_ICON_BUTTON_CLASS} rounded-full`;