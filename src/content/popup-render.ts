/**
 * 浮层的**定位**（内容渲染已交给 React，见 `src/content/overlay/`）。
 *
 * 渲染契约（v0.4.0 / FR-052）：每行 = 「完整格式标签 + 本地时间」，
 * 其中完整格式标签为 `UTC 偏移 + IANA 标识`
 * （如 `(UTC+08:00) Asia/Shanghai`），
 * 且 **UTC 偏移与 IANA 标识用 12px 淡色**，本地时间用 14px 常规色。
 *
 * 定位：使用选区矩形的**视口坐标**（`position: fixed` 的坐标系天然一致）；
 * 下方空间不足时翻转到上方，最后统一夹取到视口内。
 */

/** 浮层中的一行。 */
export interface ZoneRow {
  /** IANA 时区 ID。 */
  timezoneId: string;
  /** 按格式串渲染后的本地时间。 */
  dateTimeText: string;
  /** UTC 偏移量，形如 `+0800`。 */
  offsetText: string;
  /** UTC 偏移的完整形态，形如 `UTC+08:00`。 */
  utcOffsetLabel: string;
  /** 是否为「主时区」（用户配置中的第一个时区）。 */
  isPrimary?: boolean;
}

/** 浮层与选区之间的间距（像素）。 */
const VIEWPORT_MARGIN = 8;

/**
 * 视口夹取 —— **唯一实现**，初始定位与拖拽共用。
 *
 * 当上界小于下界（面板比视口还大）时返回下界，保证结果始终合法。
 */
export function clampToViewport(value: number, min: number, max: number): number {
  const upper = Math.max(min, max);
  return Math.min(Math.max(value, min), upper);
}

/**
 * 按选区矩形定位浮层面板。
 *
 * 下方空间不足时翻转到选区上方；随后统一夹取到视口内。
 *
 * ⚠️ 只移动影子根内的面板，绝不动宿主（宿主带 transform 会毁掉隔离前提）。
 *
 * ⚠️ **每个浮层 MUST 用**它自己**的选区矩形定位**（FR-049 / O24）——
 *   浮层紧贴它对应的文本是一份**空间线索**（「这个浮层在说哪一行」）。
 *   → MUST NOT 为「避免互相遮挡」把已固定的浮层挪到别处，MUST NOT 自动错开；
 *   多个浮层重叠时由用户自己拖开（拖拽也是**每个浮层独立**的，FR-043）。
 */
export function positionPopup(panel: HTMLElement, rect: DOMRect): void {
  const width = panel.offsetWidth;
  const height = panel.offsetHeight;

  let top = rect.bottom + VIEWPORT_MARGIN;
  if (top + height > window.innerHeight - VIEWPORT_MARGIN) {
    const above = rect.top - height - VIEWPORT_MARGIN;
    if (above >= VIEWPORT_MARGIN) {
      top = above;
    }
  }

  const left = clampToViewport(
    rect.left,
    VIEWPORT_MARGIN,
    window.innerWidth - width - VIEWPORT_MARGIN,
  );
  const clampedTop = clampToViewport(
    top,
    VIEWPORT_MARGIN,
    window.innerHeight - height - VIEWPORT_MARGIN,
  );

  panel.style.transform = `translate(${left}px, ${clampedTop}px)`;
}
