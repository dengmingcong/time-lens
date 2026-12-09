import { useCallback, useEffect, useState } from 'react';
import { TL_MESSAGES } from '../shared/messages';
import {
  addSearchHistory,
  clearSearchHistory,
  getAutoDismissMs,
  getDateTimeFormat,
  getEnabledSites,
  getSearchHistory,
  getTimezones,
  setAutoDismissMs as saveAutoDismissMs,
  setDateTimeFormat as saveDateTimeFormat,
} from '../shared/storage';
import { MAX_TIMEZONES } from '../shared/constants';
import { openBatchPage } from '../shared/batch-page';
import type {
  DateTimeFormatId,
  EnabledSite,
  SearchHistoryEntry,
  TimezoneConfig,
} from '../shared/types';
import DurationStepper from './components/DurationStepper';
import FormatPicker from './components/FormatPicker';
import QuickPreview from './components/QuickPreview';
import SearchHistory from './components/SearchHistory';
import SitePermissions from './components/SitePermissions';
import SiteToggle from './components/SiteToggle';
import TimezoneList from './components/TimezoneList';
import TimezonePicker from './components/TimezonePicker';
import { addTimezone, removeTimezone } from './timezone-actions';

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
 * 工具栏弹窗的编排层 —— 唯一的设置入口（v0.3.0 起独立设置页已移除）。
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
 * │  · 当前时间预览                │
 * │  · 时区配置（列表）            │
 * │  · 添加时区（搜索）            │
 * │  · 搜索历史                    │
 * │  · 日期时间格式                │
 * │  · 自动消失时长（步进器）       │
 * │  · 站点权限                    │
 * ├────────────────────────────────┤
 * │ 尾 tl-popup-footer             │  flex-shrink: 0 + position: sticky
 * │  · 「批量转换」按钮             │
 * └────────────────────────────────┘
 * ```
 *
 * 中区 MUST 按 §1.3 的顺序自上而下排列 **7 个区块**，MUST NOT 使用标签切换
 * 或折叠隐藏任何区块（FR-008）—— 每一个原先只在独立设置页可达的设置能力
 * 都 MUST 在弹窗内可达（FR-012）。
 *
 * 数据来源：`settings.timezones` / `settings.dateTimeFormat` /
 * `settings.autoDismissMs` / `settings.searchHistory` / `enabledSites`
 * 五个键（contracts/storage.md §1），全部只存本地。
 *
 * ⚠️ 弹窗失焦即销毁 JS 上下文 → 任何 MUST 持久化的状态 MUST 立即写入
 * `chrome.storage`，MUST NOT 依赖 `blur` / `beforeunload` / 定时器
 * （data-model.md §3.3 不变量 I-1）。
 */
export default function App() {
  const [tab, setTab] = useState<CurrentTab | null>(null);
  const [site, setSite] = useState<SiteState | null>(null);
  /** 站点相关的提示（头区）。 */
  const [siteError, setSiteError] = useState<string | null>(null);
  /** 当前页面是否根本不支持启用（chrome:// 等）—— 此时不显示开关。 */
  const [blocked, setBlocked] = useState(false);

  const [timezones, setTimezones] = useState<TimezoneConfig[]>([]);
  const [sites, setSites] = useState<EnabledSite[]>([]);
  const [history, setHistory] = useState<SearchHistoryEntry[]>([]);
  const [formatId, setFormatId] = useState<DateTimeFormatId>('iso');
  const [autoDismissMs, setAutoDismissMs] = useState(5000);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  /** 设置相关的提示（中区，内联呈现）。 */
  const [error, setError] = useState<string | null>(null);

  /** 读取全部配置（5 个存储键并行读取）。 */
  const loadSettings = useCallback(async () => {
    const [timezoneList, format, dismissMs, searchHistory, enabledSites] = await Promise.all([
      getTimezones(),
      getDateTimeFormat(),
      getAutoDismissMs(),
      getSearchHistory(),
      getEnabledSites(),
    ]);

    setTimezones(timezoneList);
    setFormatId(format);
    setAutoDismissMs(dismissMs);
    setHistory(searchHistory);
    setSites(enabledSites);
    setLoaded(true);
  }, []);

  /** 读取当前标签页并查询其站点状态（v0.2.0 的既有逻辑，行为不变）。 */
  const loadSite = useCallback(async () => {
    setSiteError(null);
    setBlocked(false);

    let current: CurrentTab;
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const tab = tabs[0];

      if (!tab || typeof tab.id !== 'number' || typeof tab.url !== 'string') {
        setSiteError('无法读取当前页面地址');
        return;
      }

      const url = new URL(tab.url);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        setSiteError('当前页面不支持启用（仅支持 http/https 页面）');
        setBlocked(true);
        return;
      }

      current = { tabId: tab.id, origin: url.origin };
      setTab(current);
    } catch (cause) {
      console.error('[TimeLens] 读取当前标签页失败', cause);
      setSiteError('无法读取当前页面地址');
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
        setSiteError('无法连接后台服务，请重试');
        return;
      }
      setSite(response);
    } catch (cause) {
      console.error('[TimeLens] 读取站点状态失败', cause);
      setSite({ enabled: false, origin: current.origin });
      setSiteError('无法连接后台服务，请重试');
    }
  }, []);

  const load = useCallback(async () => {
    await Promise.all([loadSettings(), loadSite()]);
  }, [loadSettings, loadSite]);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * 把一个时区加入配置列表，并处理失败的中文提示。
   *
   * @returns 是否加入成功
   */
  const applyAdd = useCallback(async (timezoneId: string): Promise<boolean> => {
    const result = await addTimezone(timezoneId);
    if (!result.ok) {
      setError(result.error ?? '添加时区失败，请重试');
      // 回读存储（I-3）：界面显示真实生效值
      setTimezones(await getTimezones());
      return false;
    }
    setTimezones(await getTimezones());
    return true;
  }, []);

  /** 删除时区。 */
  const handleRemove = async (timezoneId: string): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const result = await removeTimezone(timezoneId);
      setTimezones(await getTimezones());
      if (!result.ok) {
        setError(result.error ?? '删除时区失败，请重试');
      }
    } catch (cause) {
      console.error('[TimeLens] 删除时区失败', cause);
      setError('删除时区失败：无法保存配置，请重试');
    } finally {
      setBusy(false);
    }
  };

  /**
   * 从搜索结果中选中一个时区：写入搜索历史 + 加入配置列表。
   *
   * 写入历史在**加入配置之前**——用户确实搜索并选中了它（US3 场景 2），
   * 即便后续加入失败，这条搜索记录也应保留。
   *
   * ⚠️ 这是 `useCount`（累计使用次数）递增的**唯一**入口 ——
   * 「搜索并选中」才是「使用」的语义来源（contracts/search-history-sorting.md §3.1）。
   */
  const handlePick = async (timezoneId: string): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await addSearchHistory(timezoneId);
      setHistory(await getSearchHistory());

      const added = await applyAdd(timezoneId);
      if (!added) {
        return;
      }
    } catch (cause) {
      console.error('[TimeLens] 选择时区失败', cause);
      setError('添加时区失败：无法保存配置，请重试');
    } finally {
      setBusy(false);
    }
  };

  /**
   * 点击搜索历史条目：快速加入配置列表。
   *
   * **不重写**历史条目（不改 `searchedAt`，**也不递增 `useCount`**）——
   * 历史记录的是「搜索」行为，重写会让列表在用户点击时跳位；
   * 递增计数会改变排序依据，同样会让列表跳位。
   * （contracts/search-history-sorting.md §3.1：计数递增只发生在 `handlePick`）
   */
  const handleHistoryPick = async (timezoneId: string): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await applyAdd(timezoneId);
    } catch (cause) {
      console.error('[TimeLens] 从历史添加时区失败', cause);
      setError('添加时区失败：无法保存配置，请重试');
    } finally {
      setBusy(false);
    }
  };

  /** 清空搜索历史。 */
  const handleClearHistory = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await clearSearchHistory();
      setHistory(await getSearchHistory());
    } catch (cause) {
      console.error('[TimeLens] 清空搜索历史失败', cause);
      setError('清空搜索历史失败：无法保存配置，请重试');
    } finally {
      setBusy(false);
    }
  };

  /**
   * 切换日期时间格式预设。
   *
   * 写入后由 `chrome.storage.onChanged` 通知内容脚本 —— 但**已打开的弹窗不受影响**
   * （格式在弹窗创建时定格），新弹窗一律使用新格式。
   */
  const handleFormatChange = async (value: DateTimeFormatId): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await saveDateTimeFormat(value);
      // 回读存储（I-3）
      setFormatId(await getDateTimeFormat());
    } catch (cause) {
      console.error('[TimeLens] 保存显示格式失败', cause);
      setError('保存显示格式失败：无法保存配置，请重试');
    } finally {
      setBusy(false);
    }
  };

  /**
   * 修改弹窗自动消失时长（步进器）。
   *
   * 步进器只产生合法值，但存储层仍会做夹取（防御性兜底）→ 这里**回读**
   * 存储中的实际值再更新界面（I-3）。
   */
  const handleAutoDismissChange = async (value: number): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await saveAutoDismissMs(value);
      // 回读存储（I-3）：显示真实生效值
      setAutoDismissMs(await getAutoDismissMs());
    } catch (cause) {
      console.error('[TimeLens] 保存自动消失时长失败', cause);
      setError('保存自动消失时长失败：无法保存配置，请重试');
    } finally {
      setBusy(false);
    }
  };

  /**
   * 撤销某个站点的主机权限。
   *
   * 走既有的 `TL_DISABLE_SITE` 消息 → service worker 的 `disableSite()`，
   * 复用「移除记录 → 注销动态脚本 → 撤销主机权限 → 通知标签页 → 复位徽标」
   * 这一整套撤销能力（contracts/messaging.md §4.2）。
   */
  const handleRevoke = async (origin: string): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const result = (await chrome.runtime.sendMessage({
        type: TL_MESSAGES.DISABLE_SITE,
        payload: { origin },
      })) as { ok: boolean; error?: string } | undefined;

      if (!result?.ok) {
        setError(result?.error ?? '撤销失败，请重试');
        return;
      }
      await load();
    } catch (cause) {
      console.error('[TimeLens] 撤销站点权限失败', cause);
      setError('撤销失败：无法连接后台服务，请重试');
    } finally {
      setBusy(false);
    }
  };

  /** 列表达 3 项时 MUST NOT 渲染「添加时区」入口（spec.md US2 场景 3 / FR-004）。 */
  const full = timezones.length >= MAX_TIMEZONES;

  return (
    <div className="tl-popup">
      <header className="tl-popup-header">
        <div className="tl-popup-titlebar">
          <h1 className="tl-popup-title">TimeLens</h1>
          <span className="tl-popup-origin">{tab?.origin ?? '—'}</span>
        </div>

        {siteError ? <p className="tl-error">{siteError}</p> : null}

        {tab && !blocked ? (
          <SiteToggle
            origin={tab.origin}
            tabId={tab.tabId}
            enabled={site?.enabled ?? false}
            onChanged={(enabled) => {
              setSite({ enabled, origin: tab.origin });
              setSiteError(null);
            }}
            onError={setSiteError}
          />
        ) : null}
      </header>

      <div className="tl-popup-body">
        {error ? <p className="tl-error">{error}</p> : null}

        <QuickPreview />

        {!loaded ? (
          <p className="tl-empty">正在读取配置…</p>
        ) : (
          <>
            <section className="tl-section">
              <h2 className="tl-section-title">时区配置</h2>
              <p className="tl-section-hint">
                最多 {MAX_TIMEZONES} 个；选中时间戳后同时显示本地时间
              </p>

              <TimezoneList
                timezones={timezones}
                onRemove={(timezoneId) => void handleRemove(timezoneId)}
                busy={busy}
              />
            </section>

            {full ? null : (
              <section className="tl-section">
                <h2 className="tl-section-title">添加时区</h2>
                <TimezonePicker
                  configured={timezones.map((timezone) => timezone.id)}
                  onSelect={(timezoneId) => void handlePick(timezoneId)}
                  disabled={busy}
                />
              </section>
            )}

            <SearchHistory
              entries={history}
              onSelect={(timezoneId) => void handleHistoryPick(timezoneId)}
              onClear={() => void handleClearHistory()}
              disabled={busy}
            />

            <FormatPicker
              value={formatId}
              onChange={(value) => void handleFormatChange(value)}
              disabled={busy}
            />

            <DurationStepper
              value={autoDismissMs}
              onChange={(value) => void handleAutoDismissChange(value)}
              disabled={busy}
            />

            <SitePermissions
              sites={sites}
              onRevoke={(origin) => void handleRevoke(origin)}
              busy={busy}
            />
          </>
        )}
      </div>

      <footer className="tl-popup-footer">
        <button type="button" className="tl-button tl-footer-button" onClick={openBatchPage}>
          批量转换
        </button>
      </footer>
    </div>
  );
}
