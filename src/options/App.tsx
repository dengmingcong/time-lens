import { useCallback, useEffect, useState } from 'react';
import { TL_MESSAGES } from '../shared/messages';
import {
  getAutoDismissMs,
  getDateTimeFormat,
  getEnabledSites,
  getSearchHistory,
  getTimezones,
} from '../shared/storage';
import { getFormatPreset } from '../lib/format-catalog';
import type { DateTimeFormatId, EnabledSite, TimezoneConfig } from '../shared/types';
import SitePermissions from './components/SitePermissions';
import TimezoneList from './components/TimezoneList';
import { addTimezone, removeTimezone } from './timezone-actions';

/**
 * 设置页骨架。
 *
 * 数据来源：`settings.timezones` / `settings.dateTimeFormat` /
 * `settings.autoDismissMs` / `settings.searchHistory` / `enabledSites`
 * 五个键（contracts/storage.md §1），全部只存本地。
 *
 * 本阶段（US2）已实现：**时区配置**区与**站点权限**区。
 * 「显示格式与自动消失时长」为 US5 的挂载点、「搜索历史」为 US3 的挂载点，
 * 当前以只读文本呈现现值（配置本身已生效，只是还不能改）。
 */
export default function App() {
  const [timezones, setTimezones] = useState<TimezoneConfig[]>([]);
  const [sites, setSites] = useState<EnabledSite[]>([]);
  const [formatId, setFormatId] = useState<DateTimeFormatId>('iso');
  const [autoDismissMs, setAutoDismissMs] = useState(5000);
  const [historyCount, setHistoryCount] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** 读取全部配置。 */
  const load = useCallback(async () => {
    const [timezoneList, format, dismissMs, history, enabledSites] = await Promise.all([
      getTimezones(),
      getDateTimeFormat(),
      getAutoDismissMs(),
      getSearchHistory(),
      getEnabledSites(),
    ]);

    setTimezones(timezoneList);
    setFormatId(format);
    setAutoDismissMs(dismissMs);
    setHistoryCount(history.length);
    setSites(enabledSites);
    setLoaded(true);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** 添加时区。 */
  const handleAdd = async (timezoneId: string): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const result = await addTimezone(timezoneId);
      setTimezones(result.timezones);
      if (!result.ok) {
        setError(result.error ?? '添加时区失败，请重试');
      }
    } catch (cause) {
      console.error('[TimeLens] 添加时区失败', cause);
      setError('添加时区失败：无法保存配置，请重试');
    } finally {
      setBusy(false);
    }
  };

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
          <TimezoneList
            timezones={timezones}
            onAdd={(timezoneId) => void handleAdd(timezoneId)}
            onRemove={(timezoneId) => void handleRemove(timezoneId)}
            busy={busy}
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

          <section className="tl-section">
            <h2 className="tl-section-title">搜索历史</h2>
            <p className="tl-section-hint">当前已记录 {historyCount} 条时区搜索历史。</p>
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
