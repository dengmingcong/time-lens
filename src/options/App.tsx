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
} from '../shared/storage';
import { getFormatPreset } from '../lib/format-catalog';
import { MAX_TIMEZONES } from '../shared/constants';
import type {
  DateTimeFormatId,
  EnabledSite,
  SearchHistoryEntry,
  TimezoneConfig,
} from '../shared/types';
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
   * **不重写**历史条目（不改 `searchedAt`）——历史记录的是「搜索」行为，
   * 重写会让列表在用户点击时跳位。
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

  const preset = getFormatPreset(formatId);
  /** 列表达 3 项时 MUST NOT 渲染「添加时区」入口（spec.md US2 场景 3 / FR-004）。 */
  const full = timezones.length >= MAX_TIMEZONES;

  return (
    <div className="tl-page">
      <header className="tl-header">
        <h1 className="tl-title">TimeLens 设置</h1>
        <p className="tl-subtitle">
          双击或选中网页中的时间戳，即刻转换为下列时区的本地时间。所有配置仅保存在本机浏览器。
        </p>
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

          <section className="tl-section">
            <h2 className="tl-section-title">显示格式与自动消失时长</h2>
            <p className="tl-section-hint">当前生效的设置（可在后续版本中调整）。</p>
            <ul className="tl-plain-list">
              <li>
                <span className="tl-list-label">显示格式</span>
                <span className="tl-list-sub">
                  {preset.label} · {preset.pattern} · 示例 {preset.sample}
                </span>
              </li>
              <li>
                <span className="tl-list-label">自动消失时长</span>
                <span className="tl-list-sub">{autoDismissMs / 1000} 秒</span>
              </li>
            </ul>
          </section>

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
