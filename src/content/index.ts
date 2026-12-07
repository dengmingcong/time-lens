/**
 * 占位内容脚本 —— US1（基础时间戳转换）将整体替换为
 * 「检测 → 解析 → 渲染 → 自动消失 → 拖拽」的完整实现。
 *
 * 当前仅导入样式并做一个隔离世界内的标记，保证：
 * - `dist/content.js` 与 `dist/content.css` 两个产物从第一天起就存在且非空
 *   （US4 的动态 content script 注册依赖它们）
 * - 构建产物是**单个 IIFE 文件**，不含任何 import / export 语句
 *
 * 标记写在内容脚本的隔离世界全局上：不触碰宿主页 DOM、不输出任何日志、
 * 宿主页脚本不可见。
 */
import './content.css';

Object.defineProperty(globalThis, '__timelensContentLoaded', {
  value: true,
  configurable: true,
});
