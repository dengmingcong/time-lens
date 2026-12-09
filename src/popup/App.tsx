import { useCallback, useEffect, useState } from 'react';
import { TL_MESSAGES } from '../shared/messages';
import { openBatchPage } from '../shared/batch-page';
import QuickPreview from './components/QuickPreview';
import SiteToggle from './components/SiteToggle';

/** 当前站点的启用状态（响应 `TL_GET_SITE_STATE`）。 */
interface SiteState {
  enabled: boolean;
  origin: string;
}

/** 当前标签页信息。 */
interface CurrentTab {
  tabId: number;
  origin: string;
}

/**
 * 工具栏弹窗的编排层。
 *
 * 布局为**三区纵向 flex**（contracts/popup-layout.md §1.3）：
 *
 * ```text
 * ┌────────────────────────────────┐
 * │ 头 tl-popup-header             │  flex-shrink: 0 + position: sticky
 * │  · 标题「TimeLens」+ 当前站点   │
 * │  · 「在本页启用 / 停用」按钮    │
 * ├────────────────────────────────┤
 * │ 中 tl-popup-body               │  flex: 1 1 auto; overflow-y: auto
 * │  · 全部设置区块（见下）        │
 * ├────────────────────────────────┤
 * │ 尾 tl-popup-footer             │  flex-shrink: 0 + position: sticky
 * │  · 「批量转换」按钮             │
 * └────────────────────────────────┘
 * ```
 *
 * ⚠️ 弹窗失焦即销毁 JS 上下文 → 任何 MUST 持久化的状态 MUST 立即写入
 * `chrome.storage`，MUST NOT 依赖 `blur` / `beforeunload` / 定时器
 * （data-model.md §3.3 不变量 I-1）。
 */
export default function App() {
  const [tab, setTab] = useState<CurrentTab | null>(null);
  const [site, setSite] = useState<SiteState | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** 当前页面是否根本不支持启用（chrome:// 等）—— 此时不显示开关。 */
  const [blocked, setBlocked] = useState(false);

  /** 读取当前标签页并查询其站点状态。 */
  const load = useCallback(async () => {
    setError(null);
    setBlocked(false);

    let current: CurrentTab;
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const tab = tabs[0];

      if (!tab || typeof tab.id !== 'number' || typeof tab.url !== 'string') {
        setError('无法读取当前页面地址');
        return;
      }

      const url = new URL(tab.url);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        setError('当前页面不支持启用（仅支持 http/https 页面）');
        setBlocked(true);
        return;
      }

      current = { tabId: tab.id, origin: url.origin };
      setTab(current);
    } catch (cause) {
      console.error('[TimeLens] 读取当前标签页失败', cause);
      setError('无法读取当前页面地址');
      return;
    }

    try {
      const response = (await chrome.runtime.sendMessage({
        type: TL_MESSAGES.GET_SITE_STATE,
        payload: { origin: current.origin },
      })) as SiteState | undefined;

      if (!response) {
        // service worker 不可达 → 回退为「未启用」并提示重试
        setSite({ enabled: false, origin: current.origin });
        setError('无法连接后台服务，请重试');
        return;
      }
      setSite(response);
    } catch (cause) {
      console.error('[TimeLens] 读取站点状态失败', cause);
      setSite({ enabled: false, origin: current.origin });
      setError('无法连接后台服务，请重试');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="tl-popup">
      <header className="tl-popup-header">
        <div className="tl-popup-titlebar">
          <h1 className="tl-popup-title">TimeLens</h1>
          <span className="tl-popup-origin">{tab?.origin ?? '—'}</span>
        </div>

        {error ? <p className="tl-error">{error}</p> : null}

        {tab && !blocked ? (
          <SiteToggle
            origin={tab.origin}
            tabId={tab.tabId}
            enabled={site?.enabled ?? false}
            onChanged={(enabled) => {
              setSite({ enabled, origin: tab.origin });
              setError(null);
            }}
            onError={setError}
          />
        ) : null}
      </header>

      <div className="tl-popup-body">
        <QuickPreview />
      </div>

      <footer className="tl-popup-footer">
        <button type="button" className="tl-button tl-footer-button" onClick={openBatchPage}>
          批量转换
        </button>
      </footer>
    </div>
  );
}
