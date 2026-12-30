/**
 * JSON 提取页的打开入口 —— popup 与设置视图共用。
 *
 * 契约：specs/005-brand-refresh/contracts/json-page.md §1；research.md D7f。
 *
 * 三条硬性约束：
 *
 * - **MUST 用 `chrome.tabs.create`** —— MUST NOT 用 `window.open`（扩展页中
 *   `window.open` 的行为受 CSP 与 `target` 影响，新标签页的 opener 关系不可控）。
 * - **MUST 用 `active: false`** —— 默认 `active: true` 会激活新标签页 → 弹窗销毁
 *   → JS 上下文销毁 → 回调永不触发（契约约束 64 / J2）。
 * - **MUST 开在当前标签页的右边** —— `chrome.tabs.create` 不传 `index` 时，
 *   Chrome 会把新标签页落在**窗口末尾**（离用户正在看的页面很远）；
 *   传 `index` = 当前活动标签页的下标 + 1，它就落在**紧挨着的右边**
 *   （契约约束 J4）。
 */

/** 提取页在扩展内的路径。 */
export const JSON_PAGE_PATH = 'tabs/json.html';

/**
 * 在新标签页打开 JSON 提取页（**不激活**，且开在**当前标签页的右边**）。
 *
 * 工具栏 popup 会在新标签页打开后销毁 —— 这是**预期行为**：用户的目标界面在新
 * 标签页里，粘贴的输入不会丢（FR-002 / J3）。
 *
 * @returns 打开动作完成后的 Promise（测试用它来等待 `chrome.tabs.create`）。
 */
export async function openJsonPage(): Promise<void> {
  try {
    const index = await nextTabIndex();
    await chrome.tabs.create({
      url: chrome.runtime.getURL(JSON_PAGE_PATH),
      active: false,
      ...(index === null ? {} : { index }),
    });
  } catch (cause) {
    // ⚠️ **静默失败**：打不开页面不该在弹窗里抛错（章程「静默失败」约束）。
    // 只在控制台留一条线索，MUST NOT 影响用户的其它操作。
    console.warn('[TimeLens] Failed to open the JSON extraction page', cause);
  }
}

/**
 * 当前活动标签页的**下一个**下标 —— 新标签页要开在它的右边。
 *
 * ⚠️ `chrome.tabs.query` **不需要** `tabs` 权限就能拿到 `index`
 * （那个权限只管 `url` / `title` / `favIconUrl` 这类敏感字段）→ 权限画像不变。
 *
 * @returns 下一个下标；查不到（查询失败 / 没有活动标签页）时返回 `null`
 *   —— 调用方据此**回退到「窗口末尾」**（MUST NOT 因此打不开页面）。
 */
async function nextTabIndex(): Promise<number | null> {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const current = tabs[0]?.index;
    return typeof current === 'number' ? current + 1 : null;
  } catch {
    return null;
  }
}
