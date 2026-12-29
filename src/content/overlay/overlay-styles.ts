/**
 * 浮层样式的注入 —— **用构造样式表**（`adoptedStyleSheets`），不用 `<style>` 元素。
 *
 * ## ⚠️ 为什么不用 `<style>` 元素（实测，2026-12-28）
 *
 * 浮层活在**别人的页面**里 → 页面自己的 CSP 会管到浮层。
 * 实测一个带 `Content-Security-Policy: default-src 'self'; style-src 'self'`
 * 的页面（GitHub / X / 银行等都有这种严格 CSP）：
 *
 * | 注入方式 | 面板背景 | 圆角 | 阴影 |
 * |---------|---------|------|------|
 * | `<style>` 元素 | `rgba(0,0,0,0)`（透明） | `0px` | `none` |
 * | `adoptedStyleSheets` | `rgb(255,255,255)` | `10px` | 有 ✅ |
 *
 * → `<style>` 元素**被页面 CSP 挡掉了**（样式文本确实注入了 26 KB，但浏览器
 *   不应用）→ 浮层在严格 CSP 的站点上**完全没有样式**。
 *   而 `new CSSStyleSheet()` + `replaceSync()` 构造出来的样式表**不是资源**，
 *   **不受页面 CSP 约束** → 同样的页面下样式照常生效。
 *
 * 这也是 `contracts/overlay-ui.md` §5.2 已经写明的那条要求（样式 MUST 走
 * `adoptedStyleSheets`）—— 提前落地，好让浮层在真实站点上可用。
 */

/**
 * **共享**的样式表 —— 所有浮层的影子根都采用**同一个**对象（FR-046 / SC-024）。
 *
 * ⚠️ 影子根之间不共享样式表 → 每个浮层各建一份就是 N 份完整副本。
 */
let sharedSheet: CSSStyleSheet | null = null;

/** 共享样式表对应的 CSS 文本（变了就重建 —— 例如热更新换了样式）。 */
let sharedCssText: string | null = null;

/**
 * 把样式注入影子根。
 *
 * ## ⚠️ 为什么样式表是**共享**的（005 US4 / FR-046 / SC-024）
 *
 * 影子根之间**不共享**样式表 → 每个浮层各建一份 `<style>` / `CSSStyleSheet`
 * 就等于 5 个浮层 = 5 份完整副本（≈26 KB × 5）。
 *
 * → 现在：**同一个 `CSSStyleSheet` 对象**被**所有**影子根 `adopted`。
 *   构造式样式表可以被多个影子根同时采用 → 内存里只有一份。
 *
 * @param shadow 浮层的影子根（closed 模式 —— 调用方持有引用）。
 * @param cssText 编译后的 CSS（经 `data-text:` 内联的字符串）。
 */
export function applyOverlayStyles(shadow: ShadowRoot, cssText: string): void {
  try {
    if (!sharedSheet || sharedCssText !== cssText) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(cssText);
      sharedSheet = sheet;
      sharedCssText = cssText;
    }
    shadow.adoptedStyleSheets = [sharedSheet];
    return;
  } catch {
    // 老浏览器 / 构造失败 → 退回 `<style>` 元素
    // （页面 CSP 严格时它会被挡掉，但总比完全没样式强）
  }

  const style = document.createElement('style');
  style.textContent = cssText;
  shadow.appendChild(style);
}

/**
 * 取当前共享的样式表（抽查用 —— FR-046：多个影子根 MUST 共享同一份）。
 *
 * @returns 共享的 `CSSStyleSheet`；尚未成功构造时返回 `null`。
 */
export function getSharedOverlaySheet(): CSSStyleSheet | null {
  return sharedSheet;
}
