/**
 * 弹窗宿主与 Shadow DOM 隔离。
 *
 * 决策依据：research.md D8（Chrome 158 + CDP 实测）。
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
 */

/** 弹窗宿主。 */
export interface PopupHost {
  /** 宿主元素（挂在 `document.documentElement` 上）。 */
  host: HTMLDivElement;
  /** 影子根（closed 模式）。 */
  shadow: ShadowRoot;
  /** 弹窗面板（位于影子根内，可拖动）。 */
  panel: HTMLDivElement;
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
 * 创建弹窗宿主（宿主 + 影子根 + 面板）并挂载到 `document.documentElement`。
 */
export function createPopupHost(): PopupHost {
  const host = document.createElement('div');
  host.id = 'timelens-root';

  for (const [property, value] of HOST_STYLES) {
    host.style.setProperty(property, value, 'important');
  }

  const shadow = host.attachShadow({ mode: 'closed' });

  const panel = document.createElement('div');
  panel.className = 'tl-panel';
  shadow.appendChild(panel);

  document.documentElement.appendChild(host);

  return { host, shadow, panel };
}

/** 移除弹窗宿主（幂等）。 */
export function removePopupHost(host: HTMLDivElement): void {
  host.remove();
}
