/**
 * CSS 副作用导入的模块声明。
 *
 * TS 6 的 `noUncheckedSideEffectImports` 要求副作用导入有对应的类型声明，
 * 且 bundler 只做「提取」，不做「运行时注入」——`import './content.css'`
 * 不会往宿主页注入任何 <style>（见 contracts/manifest.md §5）。
 */
declare module '*.css';
