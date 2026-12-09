import { useState } from 'react';
import { TL_MESSAGES } from '../../shared/messages';

interface Props {
  /** 当前站点 origin。 */
  origin: string;
  /** 当前活动标签页 ID。 */
  tabId: number;
  /** 当前是否已启用。 */
  enabled: boolean;
  /** 启用状态变化后的回调。 */
  onChanged: (enabled: boolean) => void;
  /** 出错时的回调（展示中文提示）。 */
  onError: (message: string | null) => void;
}

/**
 * 「在本页启用 / 停用」开关。
 *
 * ⚠️ `chrome.permissions.request` **必须在用户手势上下文**中调用，service worker 无法
 * 代发起 —— 因此这里在按钮的点击处理器里**直接**发起授权请求，用户拒绝即终止
 * （不注册脚本、不写存储），用户同意后才通知 service worker 执行启用流程。
 *
 * 样式一律走 `src/popup/popup.css` 的 class（contracts/popup-layout.md §5.1
 * 约束 32~33）—— 紧凑化需要集中调整尺寸，内联样式无法集中调整。
 */
export default function SiteToggle({ origin, tabId, enabled, onChanged, onError }: Props) {
  const [busy, setBusy] = useState(false);

  const handleEnable = async (): Promise<void> => {
    setBusy(true);
    onError(null);
    try {
      // 必须在此处直接调用（用户手势上下文），中间不得有 await
      const granted = await chrome.permissions.request({ origins: [`${origin}/*`] });
      if (!granted) {
        // 用户拒绝 → 终止，不注册脚本、不写存储
        return;
      }

      const result = (await chrome.runtime.sendMessage({
        type: TL_MESSAGES.ENABLE_SITE,
        payload: { origin, tabId },
      })) as { ok: boolean; enabled?: boolean; error?: string } | undefined;

      if (result?.ok) {
        onChanged(true);
      } else {
        onError(result?.error ?? '启用失败，请重试');
      }
    } catch (cause) {
      console.error('[TimeLens] 启用站点失败', cause);
      onError('启用失败：无法连接后台服务，请重试');
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async (): Promise<void> => {
    setBusy(true);
    onError(null);
    try {
      const result = (await chrome.runtime.sendMessage({
        type: TL_MESSAGES.DISABLE_SITE,
        payload: { origin },
      })) as { ok: boolean; enabled?: boolean; error?: string } | undefined;

      if (result?.ok) {
        onChanged(false);
      } else {
        onError(result?.error ?? '停用失败，请重试');
      }
    } catch (cause) {
      console.error('[TimeLens] 停用站点失败', cause);
      onError('停用失败：无法连接后台服务，请重试');
    } finally {
      setBusy(false);
    }
  };

  if (enabled) {
    return (
      <div className="tl-site-toggle">
        <button
          type="button"
          className="tl-site-toggle-btn"
          onClick={() => void handleDisable()}
          disabled={busy}
        >
          {busy ? '处理中…' : '停用'}
        </button>
        <p className="tl-site-toggle-hint">已在此站点启用 TimeLens，徽标显示 ON。</p>
      </div>
    );
  }

  return (
    <div className="tl-site-toggle">
      <button
        type="button"
        className="tl-site-toggle-btn tl-site-toggle-btn-primary"
        onClick={() => void handleEnable()}
        disabled={busy}
      >
        {busy ? '处理中…' : '在本页启用'}
      </button>
      <p className="tl-site-toggle-hint">启用后仅对本站点生效，TimeLens 不会访问其他网站。</p>
    </div>
  );
}
