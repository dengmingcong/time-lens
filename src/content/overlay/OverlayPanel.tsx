import * as React from 'react';

import { Card } from '@/components/ui/card';
import { enableDrag } from '../popup-drag';
import type { DragController } from '../popup-drag';
import { OVERLAY_BORDER_CLASS } from './overlay-classes';

/**
 * 浮层的**面板** —— 卡片外观 + 拖拽挂载点。
 *
 * 契约：`contracts/overlay-ui.md` §1.1、§3；FR-029 / FR-037。
 *
 * 六条硬性约束：
 *
 * 1. 卡片外观：圆角 **12px**、品牌淡色边框、`bg-card`、双层阴影
 *    （与工具栏弹窗同族，但**更"浮"**——它停在别人的页面里）；
 * 2. `overflow-hidden` —— 头部的淡蓝底 MUST 被卡片的圆角裁住
 *    （否则头部底色会溢出圆角，卡片看起来像「贴了个方块」）；
 * 3. 是**拖拽挂载点** —— 复用 `popup-drag.ts` 的 pointer events + **4px** 阈值；
 * 4. MUST NOT 对面板宿主加 `transform` 之外的、会破坏隔离的样式
 *    （宿主带 `all: initial`，面板在影子根内）；
 * 5. **尺寸一律 px** —— 面板的所有长度档都是任意值（FR-037 / O6）；
 * 6. 宽度 **MUST NOT 写死** —— `min-w` 给一个舒适下限，`max-w` 兜住窄屏，
 *    中间由内容决定（时间格式是用户可配的，长度不可控）。
 *
 * ## 多浮层（005 US4）
 *
 * 每个浮层有**自己**的面板 → 拖拽控制器也是**自己**的
 * （`enableDrag(panel)` 在本组件的挂载 effect 里创建）→
 * **拖动其中一个浮层时只有它移动**，其它浮层一动不动（FR-043 / O21）。
 *
 * 面板的位置由 `popup-render.ts` 按**这个浮层自己的**选区矩形决定
 * （FR-049）—— MUST NOT 为「避免互相遮挡」自动挪位或错开。
 */

/** 面板的属性。 */
export interface OverlayPanelProps {
  /** 面板内容。 */
  children: React.ReactNode;
  /**
   * 面板就绪回调 —— 拿到面板元素（用于定位）与拖拽控制器（用于判定「用户拖过」）。
   *
   * MUST NOT 在这里读 `chrome.storage`（MUST NOT 让 React 组件碰存储）。
   */
  onPanelReady?: (panel: HTMLDivElement, drag: DragController) => void;
}

/** 浮层面板。 */
export function OverlayPanel({ children, onPanelReady }: OverlayPanelProps) {
  const panelRef = React.useRef<HTMLDivElement | null>(null);

  // 用 ref 持有最新的回调 —— 拖拽只在挂载时接管一次，不随重渲染重复绑定
  const readyRef = React.useRef(onPanelReady);
  readyRef.current = onPanelReady;

  React.useEffect(() => {
    const panel = panelRef.current;
    if (!panel) {
      return;
    }

    const drag = enableDrag(panel);
    readyRef.current?.(panel, drag);

    return () => {
      drag.destroy();
    };
  }, []);

  return (
    <Card
      ref={panelRef}
      data-slot="overlay-panel"
      className={`fixed left-0 top-0 min-w-[292px] max-w-[min(420px,calc(100vw_-_16px))] cursor-grab select-none overflow-hidden rounded-[12px] border bg-card p-0 text-card-foreground shadow-[var(--overlay-shadow)] active:cursor-grabbing ${OVERLAY_BORDER_CLASS}`}
    >
      {children}
    </Card>
  );
}
