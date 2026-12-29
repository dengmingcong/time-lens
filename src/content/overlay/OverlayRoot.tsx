import * as React from 'react';
import { GripVertical } from 'lucide-react';

import type { ZoneRow } from '../popup-render';
import type { DragController } from '../popup-drag';
import type { OverlayNotice } from '../overlay-manager';
import { OverlayActions } from './OverlayActions';
import { OverlayPanel } from './OverlayPanel';
import { OverlayRow } from './OverlayRow';

/**
 * 浮层的 **React 根组件**（005 FR-033）。
 *
 * 契约：`contracts/overlay-ui.md` §1.1、§4.1。
 *
 * 五条硬性约束：
 *
 * 1. 组合 `OverlayPanel` + `OverlayActions` + N × `OverlayRow`；
 * 2. MUST NOT 在这里读写 `chrome.storage` —— 存储是入口的职责，
 *    React 组件只收 props（这样组件可被独立测试）；
 * 3. MUST NOT 在这里做定位与计时 —— 那些由入口掌握（`positionPopup` /
 *    `auto-dismiss`），组件只负责「长什么样、点了做什么」；
 * 4. **尺寸一律 px**（FR-037 / O6）；
 * 5. 头部 MUST NOT 与某个时区的标签同行 —— 「固定 / 关闭」作用于**整个浮层**，
 *    放在某个时区旁边会误导成「作用于这一行」（Shopify Polaris：
 *    「Actions in the header should represent the content of **the whole card**」）。
 */

/** 可见提示自动消失的时长（毫秒）。 */
const NOTICE_VISIBLE_MS = 6000;

/** 浮层根组件的属性。 */
export interface OverlayRootProps {
  /** 各时区行。 */
  rows: ZoneRow[];
  /** 当前是否已固定。 */
  pinned: boolean;
  /**
   * 可见提示（如「固定数量已达上限，最早固定的那个已被移除」）。
   *
   * MUST 是**英文**（界面语言）；`null` / `undefined` → 不显示。
   *
   * ⚠️ 是**对象**而不是裸字符串 —— 它的 `seq` 让「同一条文案再次出现」
   *   也能重新触发显示（详见 `OverlayNotice.seq`）。
   */
  notice?: OverlayNotice | null;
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
  notice,
  onPin,
  onUnpin,
  onClose,
  onCopy,
  onPanelReady,
}: OverlayRootProps) {
  /*
   * 提示的**自动隐藏**放在组件里做（而不是入口）—— 组件自己知道提示什么时候
   * 出现、什么时候该收起来；入口只管「把提示交给它」。
   */
  const [visibleNotice, setVisibleNotice] = React.useState<string | null>(notice?.text ?? null);

  React.useEffect(() => {
    if (!notice) {
      return;
    }
    setVisibleNotice(notice.text);
    const timer = window.setTimeout(() => setVisibleNotice(null), NOTICE_VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  return (
    <OverlayPanel onPanelReady={onPanelReady}>
      {/*
       * **头部** = 拖拽区（左）+ 浮层级动作（右），底色是**品牌淡蓝**，
       * 下边框是一条**发丝线** —— 改版稿的「轻盈品牌头部」。
       *
       * ⚠️ 头部 MUST **不放品牌图标**（用户拍板）—— 完整品牌 SVG 在 20px 以下
       *   会糊成一团（research.md §16.6），18px 的简化徽章也仍是一块多余的
       *   视觉重量：品牌已经由扩展栏的图标与标题文字承担，头部只留**标题**
       *   就够。→ 浮层不再内嵌任何品牌 SVG（也就没有 CSP 与 `viewBox` 的问题）。
       *
       * ⚠️ 抓手（grip）是**拖拽的视觉提示** —— 浮层整体可拖（`popup-drag.ts`
       *   挂在面板上），抓手告诉用户「这里能拖着走」。
       *
       * ⚠️ 「已固定」标签 MUST 与固定按钮**同时**表达状态 —— 图标从 `Pin`
       *   换成 `PinOff` 只有用过的人才懂；文字标签对所有人一眼可读。
       */}
      <div
        data-slot="overlay-header"
        className="flex items-center justify-between gap-[8px] border-b bg-[hsl(var(--overlay-tint-header))] py-[7px] pl-[11px] pr-[9px] border-[hsl(var(--overlay-tint-hairline))]"
      >
        <span className="flex min-w-0 items-center gap-[7px]">
          {/* 拖拽抓手 —— 纯装饰（`aria-hidden`），MUST NOT 抢走按钮的可访问性。 */}
          <GripVertical
            aria-hidden="true"
            className="size-[12px] shrink-0 text-muted-foreground opacity-75"
          />
          <span
            data-slot="overlay-title"
            className="truncate text-[12px] font-semibold leading-[1.4] text-foreground"
          >
            Time Lens
          </span>
          {pinned && (
            /*
             * 「已固定」标签 —— 底色是品牌淡蓝，但**文字用前景色**而不是主色：
             * 主色（#0A84FF）压在淡蓝底上只有 ~3.3:1，10px 的小字达不到
             * WCAG AA 的 4.5:1。品牌色的反馈由**固定按钮**（图标，非文字，
             * 门槛是 3:1）承担。
             */
            <span
              data-slot="overlay-pin-tag"
              className="shrink-0 rounded-full bg-[hsl(var(--overlay-tint-soft))] px-[6px] py-[1px] text-[10px] font-semibold leading-[1.4] text-foreground"
            >
              Pinned
            </span>
          )}
        </span>
        <OverlayActions pinned={pinned} onPin={onPin} onUnpin={onUnpin} onClose={onClose} />
      </div>
      {visibleNotice && (
        /*
         * **可见提示** —— 固定数量达上限时告诉用户「最早固定的那个被移除了」
         * （FR-047 / O20：MUST NOT 静默移除）。
         *
         * ⚠️ `role="status"` → 读屏软件会念出来（无障碍）。
         */
        <div
          data-slot="overlay-notice"
          role="status"
          className="flex items-start gap-[6px] border-b bg-[hsl(var(--overlay-tint-soft))] px-[14px] py-[7px] text-[11px] leading-[1.4] text-foreground border-[hsl(var(--overlay-tint-hairline))]"
        >
          {visibleNotice}
        </div>
      )}
      <div data-slot="overlay-rows" className="flex flex-col">
        {rows.map((row) => (
          <OverlayRow key={row.timezoneId} row={row} onCopy={onCopy} />
        ))}
      </div>
    </OverlayPanel>
  );
}
