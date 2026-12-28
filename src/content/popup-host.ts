/**
 * 浮层宿主与 Shadow DOM 隔离。
 *
 * 决策依据：research.md D8（Chrome 158 + CDP 实测）；契约：contracts/overlay-ui.md §1.1。
 *
 * 关键点：
 * 1. `all: initial` 阻断宿主页的样式继承（页面 `body{font:16px Arial}` 不会渗入）。
 * 2. `all: initial` 会把 `display` 置为 `inline` → 必须显式写 `display: block`。
 * 3. `all: initial` **不保护**宿主自身不被页面的 `!important` 覆盖
 *    → 宿主的关键属性一律加 `!important`。
 * 4. 宿主挂在 `document.documentElement` 而非 `body`：`body` 常被页面加
 *    `transform`/`filter` 形成 stacking context，会把 `position: fixed` 的后代困住。
 * 5. 宿主**绝不可**加 `transform` —— 那会创建 stacking context，毁掉隔离前提。
 * 6. 影子根用 `mode: 'closed'`，宿主页拿不到 `host.shadowRoot`。
 * 7. 宿主的 `id` **唯一化**（`timelens-root-<n>`）—— 多个浮层共存时，
 *    重复的 id 是非法 HTML，且按 id 查询只会命中第一个（FR-042 / O4）。
 * 8. `all: initial` **不重置自定义属性** → 影子根里 `:host` 上的令牌
 *    依然生效，两者不冲突（research.md D4 实测）。
 */

/** 浮层宿主。 */
export interface PopupHost {
  /** 宿主元素（挂在 `document.documentElement` 上）。 */
  host: HTMLDivElement;
  /** 影子根（closed 模式）—— React 的挂载点在这里面。 */
  shadow: ShadowRoot;
}

/** 宿主的关键样式：一律 `!important`，逐条用 `setProperty` 写入以确保优先级。 */
const HOST_STYLES: ReadonlyArray<[string, string]> = [
  // 先重置一切继承，再逐条覆盖关键属性（同块内后者胜）
  ['all', 'initial'],
  ['position', 'fixed'],
  ['left', '0'],
  ['top', '0'],
  ['z-index', '2147483647'],
  ['display', 'block'],
  ['margin', '0'],
  ['padding', '0'],
  ['border', '0'],
  ['font', '14px/1.4 system-ui, sans-serif'],
];

/**
 * 宿主 id 的递增序号 —— 保证同一个页面里的多个宿主 id 各不相同（FR-042 / O4）。
 */
let hostSequence = 0;

/**
 * 创建浮层宿主（宿主 + closed 影子根）并挂载到 `document.documentElement`。
 *
 * ⚠️ 面板由 **React** 渲染（`OverlayPanel`），MUST NOT 在这里再手写一个面板 ——
 *   那样影子根里会有两份面板。
 */
export function createPopupHost(): PopupHost {
  const host = document.createElement('div');
  hostSequence += 1;
  host.id = `timelens-root-${hostSequence}`;

  for (const [property, value] of HOST_STYLES) {
    host.style.setProperty(property, value, 'important');
  }

  const shadow = host.attachShadow({ mode: 'closed' });

  document.documentElement.appendChild(host);

  return { host, shadow };
}

/** 移除浮层宿主（幂等）。 */
export function removePopupHost(host: HTMLDivElement): void {
  host.remove();
}
