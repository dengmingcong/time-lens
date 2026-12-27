/**
 * `data-text:` 导入在 Vitest 下的替身。
 *
 * Plasmo 用 `data-text:./content.css` 把样式**内联为字符串**（Parcel 的
 * `data-text:` 协议）。Vitest（Vite）不认识该协议，因此在 `vitest.config.ts`
 * 里把它别名到本文件 —— 测试只需要一个空字符串。
 */
const cssText = '';
export default cssText;
