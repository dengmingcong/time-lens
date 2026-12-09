import type { EnabledSite } from '../../shared/types';

interface Props {
  /** 已启用的站点列表。 */
  sites: EnabledSite[];
  /** 撤销某个站点的回调。 */
  onRevoke: (origin: string) => void;
  /** 撤销进行中：禁用所有按钮。 */
  busy?: boolean;
}

/** 把启用时间格式化为本地日期时间文本。 */
function formatEnabledAt(enabledAt: number): string {
  if (!Number.isFinite(enabledAt) || enabledAt <= 0) {
    return '—';
  }
  return new Date(enabledAt).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * 「站点权限」区 —— 列出已启用站点并提供撤销入口。
 *
 * 为什么需要它：扩展只在用户**主动**为某个站点启用时才获得该站点的主机权限。
 * 用户必须能在弹窗内**收回**这个权限（章程附加约束「权限」：最小权限 +
 * 在扩展设置中解释权限用途）。
 *
 * 撤销链路复用既有的 `TL_DISABLE_SITE` 消息 → service worker 的 `disableSite()`，
 * 后者会依次：移除 `enabledSites` 记录 → 注销动态 content script →
 * 撤销主机权限 → 通知已注入的标签页停机 → 复位徽标。
 */
export default function SitePermissions({ sites, onRevoke, busy = false }: Props) {
  return (
    <section className="tl-section">
      <h2 className="tl-section-title">站点权限</h2>
      <p className="tl-section-hint">
        TimeLens 只在你主动启用的站点上运行。撤销后将移除该站点的主机访问权限，
        扩展不再在该站点生效。
      </p>

      {sites.length === 0 ? (
        <p className="tl-empty">尚未在任何站点启用 TimeLens。</p>
      ) : (
        <ul className="tl-list">
          {sites.map((site) => (
            <li key={site.origin} className="tl-list-row">
              <div className="tl-list-main">
                <span className="tl-list-label">{site.origin}</span>
                <span className="tl-list-sub">启用时间：{formatEnabledAt(site.enabledAt)}</span>
              </div>
              <button
                type="button"
                className="tl-button tl-button-danger"
                onClick={() => onRevoke(site.origin)}
                disabled={busy}
              >
                撤销
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
