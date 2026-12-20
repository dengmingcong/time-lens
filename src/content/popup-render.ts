/**
 * 弹窗内容渲染与定位。
 *
 * 渲染契约（v0.4.0 / FR-052）：每行 = 「完整格式标签 + 本地时间」，
 * 其中完整格式标签为 `UTC 偏移 + IANA 标识 + 可读地名`
 * （如 `(UTC+08:00) Asia/Shanghai - Beijing, Shanghai`），
 * 且 **UTC 偏移与 IANA 标识用 12px 淡色**，本地时间用 14px 常规色。
 *
 * 定位：使用选区矩形的**视口坐标**（`position: fixed` 的坐标系天然一致）；
 * 下方空间不足时翻转到上方，最后统一夹取到视口内。
 */

/** 弹窗中的一行。 */
export interface ZoneRow {
  /** IANA 时区 ID。 */
  timezoneId: string;
  /** 按格式串渲染后的本地时间。 */
  dateTimeText: string;
  /** UTC 偏移量，形如 `+0800`。 */
  offsetText: string;
  /** UTC 偏移的完整形态，形如 `UTC+08:00`。 */
  utcOffsetLabel: string;
  /** 可读地名，形如 `Beijing, Shanghai`。 */
  placeText: string;
  /** 是否为「主时区」（用户配置中的第一个时区）。 */
  isPrimary?: boolean;
}

/** 弹窗与选区之间的间距（像素）。 */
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
 * 渲染弹窗内容（通用多行）。
 *
 * 内容区会被完全替换 —— 同一时刻只应存在一个弹窗，新识别结果直接覆盖旧内容。
 */
export function renderZoneRows(container: HTMLElement, rows: ZoneRow[]): void {
  container.textContent = '';

  for (const row of rows) {
    const line = document.createElement('div');
    line.className = 'tl-row';

    // 第 1 行：完整格式标签（UTC 偏移 + IANA 标识 + 可读地名）
    const label = document.createElement('div');
    label.className = 'tl-label';

    const offset = document.createElement('span');
    offset.className = 'tl-label-offset';
    offset.textContent = `(${row.utcOffsetLabel}) `;

    const zone = document.createElement('span');
    zone.className = 'tl-label-zone';
    zone.textContent = row.timezoneId;

    const place = document.createElement('span');
    place.className = 'tl-label-place';
    place.textContent = ` - ${row.placeText}`;

    label.append(offset, zone, place);

    // 第 2 行：本地时间 + 偏移量
    const time = document.createElement('div');
    time.className = 'tl-time';
    time.textContent = row.dateTimeText;

    const shift = document.createElement('span');
    shift.className = 'tl-shift';
    shift.textContent = row.offsetText;

    time.append(' ', shift);

    line.append(label, time);
    container.appendChild(line);
  }
}

/**
 * 按选区矩形定位弹窗。
 *
 * 下方空间不足时翻转到选区上方；随后统一夹取到视口内。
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

  // 只移动影子根内的面板，绝不动宿主（宿主带 transform 会毁掉隔离前提）
  panel.style.transform = `translate(${left}px, ${clampedTop}px)`;
}
