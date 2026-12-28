import * as React from 'react';

import { Card } from '@/components/ui/card';
import { enableDrag } from '../popup-drag';
import type { DragController } from '../popup-drag';

/**
 * 浮层的**面板** —— 卡片外观 + 拖拽挂载点。
 *
 * 契约：`contracts/overlay-ui.md` §1.1、§3；FR-029 / FR-037。
 *
 * 四条硬性约束：
 *
 * 1. 卡片外观：圆角 `--radius`、边框 `--border`、`bg-card`、阴影（与工具栏弹窗同款）；
 * 2. 是**拖拽挂载点** —— 复用 `popup-drag.ts` 的 pointer events + **4px** 阈值；
 * 3. MUST NOT 对面板宿主加 `transform` 之外的、会破坏隔离的样式
 *    （宿主带 `all: initial`，面板在影子根内）；
 * 4. **尺寸一律 px** —— 面板的所有长度档都是任意值（FR-037 / O6）。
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
      className="fixed left-0 top-0 min-w-[200px] max-w-[min(420px,calc(100vw_-_16px))] cursor-move select-none whitespace-nowrap rounded-lg border bg-card p-[10px] text-card-foreground shadow">
      {children}
    </Card>
  );
}
