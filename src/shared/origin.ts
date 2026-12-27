/**
 * origin / 域名的纯函数工具 —— 无 DOM 依赖、无 `chrome.*` 调用。
 *
 * 抽出来的原因：service worker、popup、内容脚本都要用同一套 origin 解析规则；
 * 把它们放在 `shared` 层可以避免 popup 反向依赖 `background/`。
 */

/**
 * 从 URL 反解 origin：`https://example.com/a/b?c=1` → `https://example.com`。
 *
 * 非 http/https 的 URL（`chrome://` 等）返回 `null`。
 */
export function extractOrigin(url: string | undefined): string | null {
  if (!url) {
    return null;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/** 取 origin 的域名（不含协议、端口与路径）。 */
export function originToHostname(origin: string): string {
  try {
    return new URL(origin).hostname;
  } catch {
    return origin;
  }
}
