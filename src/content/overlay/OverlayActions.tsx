import * as React from 'react';
import { Pin, PinOff, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { OVERLAY_CORNER_BUTTON_CLASS } from './overlay-classes';

/**
 * 浮层**右上角**的动作按钮 —— 「固定 / 取消固定」与「关闭」。
 *
 * 契约：`contracts/overlay-ui.md` §4.1；FR-027 / FR-028。
 *
 * 五条硬性约束：
 *
 * 1. MUST 是**图标**按钮，MUST NOT 是文字按钮（O13）；
 * 2. 每个图标 MUST 带**可读的无障碍名称**（O14）——
 *    `Pin overlay` / `Unpin overlay` / `Close overlay`；
 * 3. MUST **NOT** 在此处放复制按钮 —— 复制已下沉到**每个时区行**（FR-030 / O15）；
 * 4. MUST NOT 新增「关闭全部」类批量入口（FR-050 / O17）；
 * 5. 按钮 MUST 是**圆形**（`rounded-full`）—— 业界惯例：Radix 官方示例的
 *    `.PopoverClose { border-radius: 100% }`、Growthbook 的 `radius="full"`；
 *    而**行内**的图标按钮（复制）走圆角矩形（Maersk / Zendesk / PatternFly）。
 * 6. MUST 待在**卡片的头部行**（与标题同一行，右对齐），MUST NOT 与某个时区的
 *    标签同行 ——
 *    「固定 / 关闭」作用于**整个浮层**，放在某个时区旁边会误导成「作用于这一行」。
 *
 *    ⚠️ 业界有**两种**做法，本轮选了「工具条行」这一种：
 *    - **工具条行**（本轮采用，ServiceNow「把它包进 `PopoverHeader`」）：
 *      按钮在顶部一行右对齐，**与内容紧贴**（2px），无死白带。
 *    - **角落绝对定位**（Radix 官方示例 `.PopoverClose { position:absolute;
 *      top:5px; right:5px }`、Growthbook `top:8/right:8`、Atom Learning
 *      「距右上角 2px」+「容器右侧留 40px」）：更紧凑，但按钮会与**第一行标签
 *      同高** → 视觉上仍像「那一行的控件」（用户实测反馈：「固定和关闭按钮和
 *      时区在一行不好吧」）。
 *
 *    → 本浮层的第一行是**时区数据**（不是标题），所以选「工具条行」。
 * 7. ⚠️ **MUST NOT 在这里 `stopPropagation()` 阻止 pointerdown** ——
 *    React 的事件是**委托**的（监听器挂在 React 根容器上 = 面板的**祖先**），
 *    React 的处理器**跑得比面板的原生监听器更晚** → 拦不住拖拽处理器里的
 *    `setPointerCapture()`。改由**拖拽那一侧**排除可交互元素
 *    （见 `src/content/popup-drag.ts` 的 `INTERACTIVE_SELECTOR`）。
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
        className={OVERLAY_CORNER_BUTTON_CLASS}
        onClick={pinned ? onUnpin : onPin}>
        {pinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Close overlay"
        className={OVERLAY_CORNER_BUTTON_CLASS}
        onClick={onClose}>
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}
