/**
 * 静态资源（图像）的模块声明。
 *
 * Plasmo / Parcel 对 `*.svg` 等图像走**默认资产管线**：导入得到的是产物的
 * **URL 字符串**，文件本身被单独产出并由 bundler 带上内容哈希。
 *
 * 用途：弹窗标题旁的品牌图标 MUST **直接引用矢量源**（`assets/icon.svg`），
 * 而不是引用构建期派生的位图 —— 矢量才能在任意尺寸下保持清晰
 * （FR-005 / V9）。见 `src/popup.tsx`。
 *
 * 注：`react:*.svg`（把 SVG 转成 React 组件）由 `plasmo.d.ts` 单独声明，
 * 与此处的「取 URL」是两条不同的导入路径，MUST NOT 混用。
 */
declare module '*.svg' {
  const url: string;
  export default url;
}
