import * as React from 'react';
import BrandIcon from 'react:../../../assets/icon.svg';

import type { ZoneRow } from '../popup-render';
import type { DragController } from '../popup-drag';
import { OverlayActions } from './OverlayActions';
import { OverlayPanel } from './OverlayPanel';
import { OverlayRow } from './OverlayRow';

/**
 * 浮层的 **React 根组件**（005 FR-033）。
 *
 * 契约：`contracts/overlay-ui.md` §1.1、§4.1。
 *
 * 四条硬性约束：
 *
 * 1. 组合 `OverlayPanel` + `OverlayActions` + N × `OverlayRow`；
 * 2. MUST NOT 在这里读写 `chrome.storage` —— 存储是入口的职责，
 *    React 组件只收 props（这样组件可被独立测试）；
 * 3. MUST NOT 在这里做定位与计时 —— 那些由入口掌握（`positionPopup` /
 *    `auto-dismiss`），组件只负责「长什么样、点了做什么」；
 * 4. **尺寸一律 px**（FR-037 / O6）。
 */

/** 浮层根组件的属性。 */
export interface OverlayRootProps {
  /** 各时区行。 */
  rows: ZoneRow[];
  /** 当前是否已固定。 */
  pinned: boolean;
  /** 固定这个浮层。 */
  onPin: () => void;
  /** 取消固定。 */
  onUnpin: () => void;
  /** 关闭这个浮层。 */
  onClose: () => void;
  /** 复制某一行 —— 返回是否成功。 */
  onCopy: (row: ZoneRow) => void | Promise<boolean>;
  /** 面板就绪回调（定位 + 拖拽控制器）。 */
  onPanelReady?: (panel: HTMLDivElement, drag: DragController) => void;
}

/** 浮层的 React 根组件。 */
export function OverlayRoot({
  rows,
  pinned,
  onPin,
  onUnpin,
  onClose,
  onCopy,
  onPanelReady,
}: OverlayRootProps) {
  return (
    <OverlayPanel onPanelReady={onPanelReady}>
      {/*
       * **头部行** = 标题（左）+ 浮层级动作（右）+ 一条 1px 内缩细线。
       *
       * ⚠️ 头部**必须有标题** —— 没有标题的头部行只剩右边的图标 →
       *   卡片顶部左侧空着一块，图标与下面的正文脱节（用户实测反馈：
       *   「右上角的图标和下面部分不协调」/「加了横线也不够协调」）。
       *   业界的头部模型（PatternFly / Carbon / SAP / ServiceNow）也都带标题。
       *
       * ⚠️ MUST NOT 与某个时区的标签同行 —— 「固定 / 关闭」作用于**整个浮层**，
       *   放在某个时区旁边会误导成「作用于这一行」（用户实测反馈）。
       *   Shopify Polaris：「Actions in the header should represent the content of
       *   **the whole card**」。
       *
       * ⚠️ 标题用品牌名「Time Lens」—— 与工具栏弹窗的头部**同款**（FR-029），
       *   且宽度固定（用原始时间戳当标题的话，选中 `2024-01-08 16:00:00`
       *   这种长文本会把卡片撑宽）。
       */}
      <div
        data-slot="overlay-header"
        className="flex items-center justify-between gap-[8px] pb-[4px]">
        <span
          data-slot="overlay-title"
          className="flex items-center gap-[6px] text-[16px] font-semibold leading-[1.4] text-foreground">
          {/*
           * 品牌图标 —— 与工具栏弹窗的头部**同款**（20px 图标 + 6px 间距，FR-029）。
           *
           * ⚠️ 标题 MUST 用 **16px / 600**（不是 14px）—— 正文的本地时间是
           *   **14px / 400 / `--foreground`**（规格硬性规定，FR-052），标题若也是
           *   14px 就只差一档字重，在 14px 上几乎看不出层级（用户实测反馈：
           *   「标题和内容对比不是特别明显」）。
           *   → 层级靠「**尺寸 + 字重**」两层拉开（Prisma 的 shadcn 层级表：
           *     Dialog 标题 18px/600 vs 描述 14px/400；Keystone：Title 16px vs
           *     Body 14px；飞书气泡卡片：「内容复杂时用 16px Medium」）。
           *   → 图标 20px 正好合规（BlendIcons：「16px 文字配 20px 图标」）。
           *
           * ⚠️ MUST 用 `react:` 管线（把 SVG 转成 React 组件），MUST NOT 用
           *   「取 URL」那条路径 —— 浮层活在**页面**里，页面的 CSP 会管到它：
           *   - `<img src="chrome-extension://…">` 需要 `web_accessible_resources`
           *     （清单改动），且仍可能被页面的 `img-src` 挡掉；
           *   - `data:` URI 同样被 `img-src` 挡掉；
           *   - **内联的 SVG 标记不是资源** → 不受页面 CSP 约束 ✅
           *
           * ⚠️ `viewBox` MUST 显式补上 —— Parcel 的 SVGO 会把它剥掉
           *   （`research.md` §16.6），而**内联**的 SVG 没有 `viewBox` 就
           *   不会缩放（只会被裁剪）。画布尺寸取自组件自身的 `width`/`height`
           *   （1024×1024）→ `viewBox="0 0 1024 1024"`。
           */}
          <BrandIcon
            viewBox="0 0 1024 1024"
            aria-hidden="true"
            className="h-5 w-5 shrink-0"
          />
          Time Lens
        </span>
        <OverlayActions pinned={pinned} onPin={onPin} onUnpin={onUnpin} onClose={onClose} />
      </div>
      <div data-slot="overlay-rows" className="flex flex-col gap-[6px]">
        {rows.map((row) => (
          <OverlayRow key={row.timezoneId} row={row} onCopy={onCopy} />
        ))}
      </div>
    </OverlayPanel>
  );
}
