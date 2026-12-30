# 「扩展」下拉菜单的视觉规格（macOS 菜单）

> 弹窗头部那个**方块图标**按钮点开后展开的那张菜单。
> 用途：把扩展**单独打开的功能页**收在一处（当前只有 `JSON Timestamp Converter`，
> 后续加功能 = 往菜单里加一项）。
>
> **整体按 macOS 系统菜单的规格做**（Apple HIG / AppKit；用户 2026-12-30 拍板）。

| 文件 | 内容 |
|------|------|
| `preview.html` | 浏览器**直接打开**即可（浅色 + 深色两帧，菜单处于展开态） |
| `menu.css` | **真实构建产物**（`plasmo build` 的 popup 样式表），非手写 |
| `shot.png` | 浅色 + 深色的截图（2×） |

## macOS 菜单的度量（逐条对齐）

| # | macOS 系统菜单 | 本实现 | 令牌 / 类名 |
|---|--------------|--------|------------|
| 1 | 菜单文字 **13px**（SF Pro） | `text-[13px]`；字体栈本就是 `-apple-system` → macOS 上即 SF | — |
| 2 | 行高 **22px** | `py-[2px]` + `leading-[17px]` ≈ 21px | — |
| 3 | 高亮是**内缩的圆角胶囊**（不是通栏色块） | 面板 `p-[5px]` + 项 `rounded-[4px]` → 高亮离面板边 **5px** | `--menu-highlight` |
| 4 | 半透明**毛玻璃**面板 | `backdrop-blur-xl` + 半透明面（浅色白 78% / 深色 `#262626` 78%） | `--menu-surface` |
| 5 | **10px 圆角** + 1px 发丝描边 | `rounded-[10px]` + `border`（浅色黑 12% / 深色白 14%） | `--menu-border` |
| 6 | **深投影**（菜单是浮层） | `0 12px 32px -8px rgba(0,0,0,.28)` + 0.5px 描边阴影 | `--menu-shadow` |
| 7 | 面板最小宽 **200px** | `min-w-[12.5rem]`，其余由内容撑开（`w-max`） | — |
| 8 | 文字紧跟图标 | `gap-2` + 16px 图标（次要色） | — |
| 9 | 高亮底色**中性** | 浅色：黑 8% / 深色：白 14%（**MUST NOT** 用品牌蓝 —— 那是 macOS 右键菜单的样式，用户拍板选中性） | `--menu-highlight` |

## 结构与交互（与 Radix `DropdownMenu` 同构）

| # | 项 | 值 |
|---|----|----|
| 10 | 承载 | Radix **`Popover`** —— MUST NOT 用 `DropdownMenu` / `Dialog` / `Select`（这三个**强制包 `RemoveScroll`** → 往 `body` 注入 `overflow:hidden !important` → 冻结滚动、改写文档宽度，契约约束 31 / 32 记录过的真实故障）；`Popover` 默认 `modal={false}` → **不改 `body`**，且仓库**已有**这个依赖 → **零新依赖** |
| 11 | 语义 | 面板 `role="menu"`（覆盖 Radix `Popover` 默认的 `dialog`）+ 项 `role="menuitem"`，项是面板的**直接子元素** |
| 12 | 键盘 | 打开即聚焦**第一项**；`ArrowUp` / `ArrowDown` / `Home` / `End` 在菜单项间移动；`Esc` 关闭 |

## 复现这张图

```bash
pnpm build
cat build/chrome-mv3-prod/tabs/*.css build/chrome-mv3-prod/popup.*.css \
   > specs/005-brand-refresh/preview/menu/menu.css
open specs/005-brand-refresh/preview/menu/preview.html
```
