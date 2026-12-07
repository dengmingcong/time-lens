/**
 * CSS 导入的模块声明。
 *
 * TS 6 的 `noUncheckedSideEffectImports` 要求副作用导入有对应的类型声明，
 * 且 bundler 只做「提取」，不做「运行时注入」——`import './content.css'`
 * 不会往宿主页注入任何 <style>（见 contracts/manifest.md §5）。
 */
declare module '*.css';

/**
 * `?inline` 导入：把 CSS **文本**作为字符串内联进产物。
 *
 * 用途：Shadow DOM 内外样式互不可见，弹窗内容位于 closed 模式的影子根内，
 * 因此必须把样式注入影子根 —— 构建期用 `?inline` 取到同一份 CSS 的文本，
 * 避免维护两份样式源文件。
 */
declare module '*.css?inline' {
  const cssText: string;
  export default cssText;
}
