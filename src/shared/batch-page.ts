/**
 * 批量转换页的打开入口 —— popup 与设置页共用。
 *
 * 契约：contracts/manifest-v2.md §6；决策依据：research.md D3。
 *
 * 两条硬性约束：
 * - **MUST 用 `chrome.tabs.create`** —— MUST NOT 用 `window.open`（扩展页中
 *   `window.open` 的行为受 CSP 与 `target` 影响，新标签页的 opener 关系不可控）。
 * - **MUST NOT 引入 `sidePanel` 权限** —— 权限画像必须与 v0.1.0 完全一致
 *   （FR-027）。`chrome.tabs.create` 本身不需要任何权限。
 */

/** 批量转换页在扩展内的路径（与构建产物 `dist/src/batch/index.html` 一致）。 */
export const BATCH_PAGE_PATH = 'src/batch/index.html';

/**
 * 在新标签页打开批量转换页。
 *
 * 工具栏 popup 会在新标签页打开后销毁 —— 这是**预期行为**：用户的目标界面在新
 * 标签页里，粘贴的输入不会丢（FR-002）。
 */
export function openBatchPage(): void {
  void chrome.tabs.create({ url: chrome.runtime.getURL(BATCH_PAGE_PATH) });
}
