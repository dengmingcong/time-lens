import * as React from 'react';
import { Pin, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { OVERLAY_HEADER_BUTTON_CLASS, OVERLAY_SOFT_BG_CLASS } from './overlay-classes';

/**
 * 浮层**右上角**的动作按钮 —— 「固定 / 取消固定」与「关闭」。
 *
 * 契约：`contracts/overlay-ui.md` §4.1；FR-027 / FR-028。
 *
 * 六条硬性约束：
 *
 * 1. MUST 是**图标**按钮，MUST NOT 是文字按钮（O13）；
 * 2. 每个图标 MUST 带**可读的无障碍名称**（O14）——
 *    `Pin overlay` / `Unpin overlay` 与 `Close overlay`；
 * 3. MUST **NOT** 在此处放复制按钮 —— 复制已下沉到**每个时区行**（FR-030 / O15）；
 * 4. MUST NOT 新增「关闭全部」类批量入口（FR-050 / O17）；
 * 5. 固定按钮 MUST 体现**当前状态** —— **未固定时是空心**（描边）、
 *    **已固定时是实心**（填充），像飞书云文档的置顶图标；
 *    底色换成品牌淡蓝、颜色换成主色，并加 `aria-pressed`；
 * 6. MUST NOT 在这里 `stopPropagation()` 阻止 pointerdown ——
 *    React 的事件是**委托**的（监听器挂在 React 根容器上 = 面板的**祖先**），
 *    React 的处理器**跑得比面板的原生监听器更晚** → 拦不住拖拽处理器里的
 *    `setPointerCapture()`。改由**拖拽那一侧**排除可交互元素
 *    （见 `src/content/popup-drag.ts` 的 `INTERACTIVE_SELECTOR`）。
 *
 * ⚠️ **形状从「圆形」改成「圆角矩形」**（改版稿）：图标按钮在 shadcn /
 *   Radix Themes / Carbon 里都是圆角矩形；圆形是头像与状态点的形状。
 *   固定 / 关闭与行内复制因此统一成同一套语言。
 *
 * ## 多浮层（005 US4）
 *
 * 三个动作 MUST **只作用于这个浮层**（FR-043 / O21）——
 * 一个浮层的「取消固定」MUST NOT 影响其它浮层。
 *
 * 实现上它们是**实例绑定**的回调（`onPin` / `onUnpin` / `onClose` 由入口按
 * 浮层 id 注入）→ 组件本身**不知道**页面上还有别的浮层，也就无从影响它们。
 *
 * ## 「空心 → 实心」的置顶图标（2026-12-30 · 用户拍板）
 *
 * ⚠️ **同一个 `Pin` 字形**，靠**填充**表达状态（飞书云文档的置顶图标）：
 * 未固定 = **空心**（`fill="none"`，只有描边）/ 已固定 = **实心**
 * （`fill="currentColor"`，形状被填满）。
 *
 * ⚠️ 之前用的是 `PinOff`（一个**带斜杠**的图钉）—— 那是「**动作**」
 *   的隐喻（点了会取消固定），不是「**状态**」的隐喻。
 *   而「已固定 / 未固定」是**状态** → 用填充表达更准：
 *   用户的原话是「**不固定时空心，固定时实心**」。
 *   斜杠图标还带来一个副作用：它画的是「去掉斜杠的图钉」，
 *   在 14px 下那根斜杠会盖住图钉本体，读起来是「一个歪掉的图钉」。
 *
 * ⚠️ **实心时描边 MUST 收窄**（`strokeWidth` 2 → 1.5）—— 描边是**居中**画在
 *   轮廓上的：填充 + 2px 描边 = 形状比轮廓**外扩 1px** → 14px 下会糊成一坨
 *   （已实测比对）。1.5 让实心图钉的轮廓与空心时的视觉粗细大致相当。
 *
 * ⚠️ **`fill` MUST 用 `currentColor`** —— 图标颜色 MUST 跟着按钮的文字色走
 *   （未固定 = 淡灰 / 已固定 = 主色），MUST NOT 写死颜色。
 */

/** 浮层右上角动作按钮的属性。 */
export interface OverlayActionsProps {
  /** 当前是否已固定 —— 决定图标与无障碍名称。 */
  pinned: boolean;
  /** 固定这个浮层。 */
  onPin: () => void;
  /** 取消固定。 */
  onUnpin: () => void;
  /** 关闭这个浮层。 */
  onClose: () => void;
}

/** 浮层右上角的动作按钮组。 */
export function OverlayActions({ pinned, onPin, onUnpin, onClose }: OverlayActionsProps) {
  return (
    <div data-slot="overlay-actions" className="flex shrink-0 items-center gap-[2px]">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={pinned ? 'Unpin overlay' : 'Pin overlay'}
        aria-pressed={pinned}
        className={cn(
          OVERLAY_HEADER_BUTTON_CLASS,
          'text-muted-foreground hover:text-primary',
          // 悬停 / 已固定 —— 品牌淡蓝底 + 主色（改版稿的「固定状态轻量品牌色反馈」）
          'hover:bg-[hsl(var(--overlay-tint-soft))]',
          pinned && `${OVERLAY_SOFT_BG_CLASS} text-primary`,
        )}
        onClick={pinned ? onUnpin : onPin}
      >
        {/*
         * 同一个 `Pin` 字形 —— **空心 → 实心**表达「未固定 / 已固定」。
         *
         * ⚠️ 描边宽度随填充状态收窄（2 → 1.5）：描边居中于轮廓，
         *   填充 + 粗描边会让 14px 下的形状糊成一坨（见文件头说明）。
         */}
        <Pin
          aria-hidden="true"
          fill={pinned ? 'currentColor' : 'none'}
          strokeWidth={pinned ? 1.5 : 2}
        />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Close overlay"
        className={cn(
          OVERLAY_HEADER_BUTTON_CLASS,
          'text-muted-foreground hover:bg-destructive/10 hover:text-destructive',
        )}
        onClick={onClose}
      >
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}
