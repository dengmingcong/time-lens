/**
 * 站点权限与动态 content script 注册。
 *
 * 契约依据：contracts/messaging.md §4、contracts/manifest.md §3。
 *
 * 分工：
 * - 本模块只提供**原语**（派生、授权、注册/注销、注入、同步）。
 * - 启用/停用的**编排**（写存储 → 注册 → 注入 → 徽标 → 失败回滚）在 `src/background/actions.ts`。
 *
 * ⚠️ `chrome.permissions.request` **必须在用户手势上下文**中调用，因此由 popup
 * （React 扩展页）在点击处理器里直接调用本模块的 `requestSitePermission`；
 * service worker 无法代替发起。
 *
 * ⚠️ `executeScript` **没有 CSS 通道**：`registerContentScripts` 的 `css` 字段只对
 * **后续加载**的页面生效，首次启用必须额外补一次 `insertCSS`，否则当前标签页的
 * 弹窗无样式。
 */

import { addEnabledSite, getEnabledSites, removeEnabledSite } from '../shared/storage';

/** 内容脚本产物（相对扩展根，由 contracts/manifest.md §5 约定）。 */
const CONTENT_SCRIPT_FILE = 'content.js';
const CONTENT_STYLE_FILE = 'content.css';

/** 动态注册脚本的 ID 前缀。 */
const REGISTRATION_ID_PREFIX = 'tl-site-';

/** 去掉 origin 的协议头，得到 `host[:port]`。 */
function stripScheme(origin: string): string {
  return origin.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
}

/**
 * 由 origin 派生动态注册脚本的 ID：`tl-site-${host[:port]}`。
 *
 * 例：`https://example.com` → `tl-site-example.com`；
 * `http://localhost:8080` → `tl-site-localhost:8080`。
 */
export function deriveRegistrationId(origin: string): string {
  return `${REGISTRATION_ID_PREFIX}${stripScheme(origin)}`;
}

/** 由 origin 派生 content script 的 matches 模式：`${origin}/*`。 */
export function buildMatchPattern(origin: string): string {
  return `${origin}/*`;
}

/* ------------------------------------------------------------------ *
 * 主机权限
 * ------------------------------------------------------------------ */

/**
 * 申请某个站点的主机权限（`origins: ['${origin}/*']`）。
 *
 * MUST 在用户手势上下文（popup 的点击处理器）中调用。
 *
 * @returns 用户是否授予了权限
 */
export async function requestSitePermission(origin: string): Promise<boolean> {
  return chrome.permissions.request({ origins: [buildMatchPattern(origin)] });
}

/**
 * 撤销某个站点的主机权限（`origins: ['${origin}/*']`）。
 *
 * @returns 权限是否已被移除
 */
export async function revokeSitePermission(origin: string): Promise<boolean> {
  return chrome.permissions.remove({ origins: [buildMatchPattern(origin)] });
}

/** 某个站点当前是否仍持有主机权限。 */
export async function hasSitePermission(origin: string): Promise<boolean> {
  return chrome.permissions.contains({ origins: [buildMatchPattern(origin)] });
}

/* ------------------------------------------------------------------ *
 * 动态 content script
 * ------------------------------------------------------------------ */

/**
 * 为某个站点注册动态 content script。
 *
 * 同一 origin 重复启用是**幂等**的：`registerContentScripts` 对已存在的 ID 会抛错，
 * 因此先查询既有注册，命中则直接返回 ID，不产生重复注册。
 *
 * @returns 注册 ID
 */
export async function registerSiteContentScript(origin: string): Promise<string> {
  const id = deriveRegistrationId(origin);

  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
  if (existing.length > 0) {
    return id;
  }

  await chrome.scripting.registerContentScripts([
    {
      id,
      js: [CONTENT_SCRIPT_FILE],
      css: [CONTENT_STYLE_FILE],
      matches: [buildMatchPattern(origin)],
      runAt: 'document_idle',
      persistAcrossSessions: true,
    },
  ]);

  return id;
}

/**
 * 注销某个站点的动态 content script。
 *
 * 未注册时是幂等空操作；失败只记录警告，不抛出（存储才是唯一真相来源）。
 */
export async function unregisterSiteContentScript(origin: string): Promise<void> {
  const id = deriveRegistrationId(origin);
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [id] });
  } catch (error) {
    console.warn(`[TimeLens] 注销站点 ${origin} 的内容脚本失败`, error);
  }
}

/**
 * 立即向指定标签页注入内容脚本与样式。
 *
 * 动态注册只对**后续加载**的页面生效，当前标签页必须立即注入一次；
 * `executeScript` 无 CSS 通道，样式需另用 `insertCSS` 补投。
 */
export async function injectContentScript(tabId: number): Promise<void> {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: [CONTENT_SCRIPT_FILE],
  });
  await chrome.scripting.insertCSS({
    target: { tabId },
    files: [CONTENT_STYLE_FILE],
  });
}

/* ------------------------------------------------------------------ *
 * 与 enabledSites 的双向同步
 * ------------------------------------------------------------------ */

/** 从匹配模式还原 origin：`https://example.com/*` → `https://example.com`。 */
function matchPatternToOrigin(pattern: string): string | null {
  const matched = /^(https?):\/\/([^/*]+)\/\*$/.exec(pattern);
  return matched ? `${matched[1]}://${matched[2]}` : null;
}

/**
 * 同步 `enabledSites` 与浏览器实际授予的主机权限。
 *
 * - 方向①（存储 → 权限）：记录在、但授权已被用户撤销 → 移除记录并注销脚本。
 * - 方向②（权限 → 存储）：授权在、但记录缺失 → 补齐记录。
 *   通配授权（host 部分为 `*` 的「所有网站」授权）不对应具体站点，一律跳过。
 */
export async function syncEnabledSitesWithPermissions(): Promise<void> {
  const sites = await getEnabledSites();

  for (const site of sites) {
    if (await hasSitePermission(site.origin)) {
      continue;
    }
    await removeEnabledSite(site.origin);
    await unregisterSiteContentScript(site.origin);
  }

  const granted = await chrome.permissions.getAll();
  for (const pattern of granted.origins ?? []) {
    const origin = matchPatternToOrigin(pattern);
    if (!origin || sites.some((site) => site.origin === origin)) {
      continue;
    }
    await addEnabledSite(origin);
  }
}
