/**
 * 批量转换页的打开入口 —— popup 与设置视图共用。
 *
 * 契约：contracts/storage-sync.md（沿用 v0.1.0 的既有约定）；research.md D7f。
 *
 * 两条硬性约束：
 *
 * - **MUST 用 `chrome.tabs.create`** —— MUST NOT 用 `window.open`（扩展页中
 *   `window.open` 的行为受 CSP 与 `target` 影响，新标签页的 opener 关系不可控）。
 * - **MUST 用 `active: false`** —— 默认 `active: true` 会激活新标签页 → 弹窗销毁
 *   → JS 上下文销毁 → 回调永不触发（契约约束 64）。
 */
export const BATCH_PAGE_PATH = 'tabs/batch.html';

/**
 * 在新标签页打开批量转换页（**不激活**）。
 *
 * 工具栏 popup 会在新标签页打开后销毁 —— 这是**预期行为**：用户的目标界面在新
 * 标签页里，粘贴的输入不会丢（FR-002）。
 */
export function openBatchPage(): void {
  void chrome.tabs.create({
    url: chrome.runtime.getURL(BATCH_PAGE_PATH),
    active: false,
  });
}
