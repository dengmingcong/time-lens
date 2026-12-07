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

const styles = {
  root: {
    width: '280px',
    padding: '12px 14px',
    boxSizing: 'border-box' as const,
    font: '13px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif',
    color: '#1f2937',
  },
  title: {
    margin: '0 0 2px',
    fontSize: '14px',
    fontWeight: '600',
  },
  origin: {
    margin: '0 0 10px',
    fontSize: '12px',
    color: '#6b7280',
    wordBreak: 'break-all' as const,
  },
  error: {
    margin: '0 0 8px',
    padding: '6px 8px',
    borderRadius: '6px',
    background: '#fef2f2',
    color: '#b91c1c',
    fontSize: '12px',
  },
  notice: {
    margin: '0 0 8px',
    padding: '6px 8px',
    borderRadius: '6px',
    background: '#f3f4f6',
    color: '#4b5563',
    fontSize: '12px',
  },
  divider: {
    margin: '12px 0 10px',
    border: 'none',
    borderTop: '1px solid #e5e7eb',
  },
  batchButton: {
    display: 'block',
    width: '100%',
    marginTop: '10px',
    padding: '7px 10px',
    border: '1px solid #e5e7eb',
    borderRadius: '6px',
    background: 'none',
    color: '#1f2937',
    font: '12.5px system-ui, -apple-system, "Segoe UI", sans-serif',
    cursor: 'pointer',
  },
};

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
    <div style={styles.root}>
      <h1 style={styles.title}>TimeLens</h1>
      <p style={styles.origin}>{tab?.origin ?? '—'}</p>

      {error ? <p style={styles.error}>{error}</p> : null}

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

      <hr style={styles.divider} />

      <QuickPreview />

      <button type="button" style={styles.batchButton} onClick={openBatchPage}>
        批量转换
      </button>
    </div>
  );
}
