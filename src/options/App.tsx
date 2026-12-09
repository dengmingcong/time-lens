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
import AutoDismissPicker from './components/AutoDismissPicker';
import FormatPicker from './components/FormatPicker';
import SearchHistory from './components/SearchHistory';
import SitePermissions from './components/SitePermissions';
import TimezoneList from './components/TimezoneList';
import TimezonePicker from './components/TimezonePicker';
import { addTimezone, removeTimezone } from './timezone-actions';

/**
 * 设置页。
 *
 * 数据来源：`settings.timezones` / `settings.dateTimeFormat` /
 * `settings.autoDismissMs` / `settings.searchHistory` / `enabledSites`
 * 五个键（contracts/storage.md §1），全部只存本地。
 *
 * 已实现区块：**时区配置**（US2 + US3）、**搜索历史**（US3）、**站点权限**（US2）。
 * 「显示格式与自动消失时长」为 US5 的挂载点，当前以只读文本呈现现值。
 */
export default function App() {
  const [timezones, setTimezones] = useState<TimezoneConfig[]>([]);
  const [sites, setSites] = useState<EnabledSite[]>([]);
  const [history, setHistory] = useState<SearchHistoryEntry[]>([]);
  const [formatId, setFormatId] = useState<DateTimeFormatId>('iso');
  const [autoDismissMs, setAutoDismissMs] = useState(5000);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** 读取全部配置。 */
  const load = useCallback(async () => {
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
    setTimezones(result.timezones);
    if (!result.ok) {
      setError(result.error ?? '添加时区失败，请重试');
      return false;
    }
    return true;
  }, []);

  /** 删除时区。 */
  const handleRemove = async (timezoneId: string): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const result = await removeTimezone(timezoneId);
      setTimezones(result.timezones);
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
      setHistory([]);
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
   * （格式在弹窗创建时定格，spec.md US5 场景 4），新弹窗一律使用新格式。
   */
  const handleFormatChange = async (value: DateTimeFormatId): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await saveDateTimeFormat(value);
      setFormatId(value);
    } catch (cause) {
      console.error('[TimeLens] 保存显示格式失败', cause);
      setError('保存显示格式失败：无法保存配置，请重试');
    } finally {
      setBusy(false);
    }
  };

  /**
   * 修改弹窗自动消失时长。
   *
   * 越界值由存储层夹取到 `[3000, 10000]`（并对齐 500ms 步长），因此这里
   * **回读**存储中的实际值再更新界面 —— 用户输入 `0` 或 `99999` 也会立刻看到
   * 夹取后的结果。
   */
  const handleAutoDismissChange = async (value: number): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await saveAutoDismissMs(value);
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
    <div className="tl-page">
      <header className="tl-header">
        <h1 className="tl-title">TimeLens 设置</h1>
        <p className="tl-subtitle">
          双击或选中网页中的时间戳，即刻转换为下列时区的本地时间。所有配置仅保存在本机浏览器。
        </p>
        <button
          type="button"
          className="tl-button"
          style={{ marginTop: 12 }}
          onClick={openBatchPage}
        >
          批量转换
        </button>
      </header>

      {error ? <p className="tl-error">{error}</p> : null}

      {!loaded ? (
        <p className="tl-empty">正在读取配置…</p>
      ) : (
        <>
          <section className="tl-section">
            <h2 className="tl-section-title">时区配置</h2>
            <p className="tl-section-hint">
              最多可配置 {MAX_TIMEZONES}{' '}
              个时区。选中时间戳后，弹窗会同时显示所有已配置时区的本地时间。
            </p>

            <TimezoneList
              timezones={timezones}
              onRemove={(timezoneId) => void handleRemove(timezoneId)}
              busy={busy}
            />

            {full ? null : (
              <TimezonePicker
                configured={timezones.map((timezone) => timezone.id)}
                onSelect={(timezoneId) => void handlePick(timezoneId)}
                disabled={busy}
              />
            )}
          </section>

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

          <AutoDismissPicker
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
  );
}
