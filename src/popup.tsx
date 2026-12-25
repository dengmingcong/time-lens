import './style.css';
import './popup.css';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock, Cog } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { TooltipProvider } from '@/components/ui/tooltip';
import ConverterInput from '@/components/ConverterInput';
import FormatCombobox from '@/components/FormatCombobox';
import ModeToggle from '@/components/ModeToggle';
import SettingsView from '@/components/SettingsView';
import SiteSwitch from '@/components/SiteSwitch';
import TimezoneCombobox from '@/components/TimezoneCombobox';
import TimezoneList from '@/components/TimezoneList';
import { addTimezone, removeTimezone, reorderTimezones } from '@/components/timezone-actions';
import {
  buildDatetimePrefill,
  buildRefreshText,
  buildTimestampPrefill,
  parseDatetimeInput,
  parseTimestampInput,
  resolveTimestampShape,
} from '@/components/converter-actions';
import type { ConverterMode } from '@/components/converter-actions';
import { extractOrigin } from './shared/origin';
import {
  addDateTimeFormat,
  getDateTimeFormats,
  removeDateTimeFormat,
  reorderDateTimeFormats,
  updateDateTimeFormat,
} from './shared/format-storage';
import {
  getInputTimezone,
  setInputTimezone as saveInputTimezone,
} from './shared/input-timezone-storage';
import { addRecentTimezone } from './shared/recent-storage';
import { getSiteFormatId, setSiteFormatId } from './shared/site-format-storage';
import { isSiteEnabled } from './shared/site-storage';
import {
  getAutoDismissMs,
  ensureDefaultTimezone,
  getBrowserTimezoneId,
  getTimezones,
  setAutoDismissMs,
} from './shared/storage';
import { TL_MESSAGES } from './shared/messages';
import type { DateTimeFormatItem, TimezoneConfig } from './shared/types';

/**
 * 弹窗主页 —— Plasmo 文件约定（`src/popup.tsx`）。
 *
 * 布局（契约 §1.3）：
 *
 * ```text
 * ┌────────────────────────────────┐
 * │ 头  · 域名 + 站点开关 + 齿轮   │  flex-shrink: 0
 * ├────────────────────────────────┤
 * │ 输入区 · 模式切换 + 输入框     │  flex-shrink: 0
 * │         （刷新键在输入框**内**）│
 * ├────────────────────────────────┤
 * │ 时区卡片                       │  flex: 1 1 auto; min-height: 0
 * │  ├ 格式工具条（清单用哪种写法）│
 * │  ├ 清单区 · 时区行（可拖动）   │  overflow-y: auto
 * │  │    · 弹性滚动，唯一滚动容器   │  min-height: 0
 * │  └ 搜索（添加时区）            │  展开 → 浮层盖住整个主页
 * └────────────────────────────────┘
 * ```
 */

/**
 * 弹窗打开时**立即**读取当前标签页（契约约束 65）。
 *
 * ⚠️ MUST NOT 等其它慢 Promise 之后再读 —— `tabs.query` 是异步的；弹窗若在回调
 * 前被销毁，回调永不触发。
 */
/**
 * 当前活动标签页 —— **懒加载 + 缓存**。
 *
 * 第一次调用时立刻发起查询（弹窗挂载后马上调用），之后复用同一个 Promise。
 *
 * ⚠️ MUST NOT 写成模块顶层的常量：那会在**模块求值**时就发起查询 ——
 * 那一刻 `chrome` 可能还没就绪（单测里就是这样），查询会永远返回空数组，
 * 于是站点 origin 永远读不出来。
 */
let activeTabPromise: Promise<chrome.tabs.Tab[]> | null = null;

function queryActiveTab(): Promise<chrome.tabs.Tab[]> {
  if (!activeTabPromise) {
    try {
      activeTabPromise = chrome.tabs
        .query({ active: true, currentWindow: true })
        .catch(() => [] as chrome.tabs.Tab[]);
    } catch {
      activeTabPromise = Promise.resolve([]);
    }
  }
  return activeTabPromise;
}

/**
 * 读取站点状态（origin + 启用态）。
 *
 * ⚠️ 它 MUST **独立于**时区 / 格式的存储读取：
 * 头部的开关 MUST **尽快落到真实状态**。若它跟着其它存储读取一起回来，
 * 首帧就会先画一个「猜的状态」（默认「开」），真实状态到达后再动画过去 ——
 * 在**已关闭**的站点上，用户看到的就是「从开到关」的滑动（实测反馈）。
 */
async function loadSiteState(): Promise<{ origin: string | null; enabled: boolean }> {
  try {
    const tabs = await queryActiveTab();
    const origin = extractOrigin(tabs[0]?.url);
    if (!origin) {
      // 非 http/https 页面（`chrome://` 等）→ 没有站点开关，视为启用
      return { origin: null, enabled: true };
    }
    try {
      return { origin, enabled: await isSiteEnabled(origin) };
    } catch {
      // 读不出来时按「启用」处理（站点**默认启用**）
      return { origin, enabled: true };
    }
  } catch {
    return { origin: null, enabled: true };
  }
}

export default function Popup(): React.JSX.Element {
  const [view, setView] = useState<'home' | 'settings'>('home');
  const [mode, setMode] = useState<ConverterMode>('timestamp');

  const [timestampText, setTimestampText] = useState(() => buildTimestampPrefill(Date.now()));
  /**
   * Date & Time 方向的输入值 —— 原生日期时间选择控件的值形态
   * （`YYYY-MM-DDTHH:mm:ss`，**墙上时间**，不带时区信息）。
   */
  const [datetimeText, setDatetimeText] = useState(() =>
    buildDatetimePrefill(Date.now(), getBrowserTimezoneId()),
  );
  const [timestampShape, setTimestampShape] = useState<
    'seconds10' | 'millis13' | 'seconds10fraction'
  >('seconds10fraction');

  /**
   * **输入时区** —— Date & Time 方向下「输入的墙上时间属于哪个时区」。
   *
   * 缺省 = 浏览器本地时区；用户改过之后记在本地存储里（FR-062 / FR-064）。
   */
  const [inputTimezone, setInputTimezone] = useState(() => getBrowserTimezoneId());

  const [epochMs, setEpochMs] = useState(() => Date.now());
  const [parseError, setParseError] = useState<string | null>(null);

  const [timezones, setTimezonesState] = useState<TimezoneConfig[]>([]);
  const [formats, setFormats] = useState<DateTimeFormatItem[]>([]);
  const [selectedFormatId, setSelectedFormatId] = useState<string | null>(null);
  const [autoDismissMs, setAutoDismissMsState] = useState(5000);

  const [siteOrigin, setSiteOrigin] = useState<string | null>(null);
  const [siteEnabled, setSiteEnabled] = useState(true);
  /**
   * 站点状态是否已读取完成。
   *
   * ⚠️ 未完成前 MUST NOT 渲染开关 —— 否则会先画一个「猜的状态」，
   * 真实状态到达后再动画过去（在已关闭的站点上就是「从开到关」的滑动）。
   */
  const [sitePending, setSitePending] = useState(true);

  const [deletingId, setDeletingId] = useState<string | null>(null);

  /* ---------------------------------------------------------------- *
   * 启动
   * ---------------------------------------------------------------- */

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      // 站点状态**先到先渲染** —— 头部的开关 MUST 尽快落到真实状态，
      // MUST NOT 等时区 / 格式的存储读取。
      const site = await loadSiteState();
      if (cancelled) {
        return;
      }
      setSiteOrigin(site.origin);
      setSiteEnabled(site.enabled);
      setSitePending(false);

      const [loadedTimezones, loadedFormats, loadedAutoDismiss, loadedInputTimezone] =
        await Promise.all([
          getTimezones(),
          getDateTimeFormats(),
          getAutoDismissMs(),
          getInputTimezone(),
        ]);
      if (cancelled) {
        return;
      }

      // 首次使用 → 把「本地时区」写成默认时区（用户第一次打开就能看到一个时区）
      const timezones =
        loadedTimezones.length > 0 ? loadedTimezones : await ensureDefaultTimezone();
      if (cancelled) {
        return;
      }

      setTimezonesState(timezones);
      setFormats(loadedFormats);
      setAutoDismissMsState(loadedAutoDismiss);

      /*
       * 输入时区 —— 读到用户选过的那个就用它，没选过就用**浏览器本地时区**。
       *
       * 预填的「当前时刻」MUST 保持是**那一刻**（只是改用所选时区呈现）——
       * 否则时区一变，弹窗里的时间就跟着漂了。
       */
      setInputTimezone(loadedInputTimezone);
      setDatetimeText(buildDatetimePrefill(Date.now(), loadedInputTimezone));

      // 「按站点记住的格式」—— 只在有 origin 时才有意义
      const remembered = site.origin
        ? await getSiteFormatId(
            site.origin,
            loadedFormats.map((item) => item.id),
          )
        : null;
      if (cancelled) {
        return;
      }
      setSelectedFormatId(remembered);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  /* ---------------------------------------------------------------- *
   * 派生状态
   * ---------------------------------------------------------------- */

  const activePattern = useMemo(() => {
    const selected = formats.find((item) => item.id === selectedFormatId);
    return selected?.pattern ?? formats[0]?.pattern ?? 'YYYY-MM-DD HH:mm:ss';
  }, [formats, selectedFormatId]);

  const inputText = mode === 'timestamp' ? timestampText : datetimeText;
  const setInputText = mode === 'timestamp' ? setTimestampText : setDatetimeText;

  /* ---------------------------------------------------------------- *
   * 输入与刷新
   * ---------------------------------------------------------------- */

  const handleInputChange = useCallback(
    (next: string) => {
      setInputText(next);

      if (mode === 'timestamp') {
        setTimestampShape(resolveTimestampShape(next, timestampShape));
        const result = parseTimestampInput(next);
        if (result.ok) {
          setEpochMs(result.epochMs);
          setParseError(null);
          return;
        }
        // 解析失败 —— MUST **不清空输入**，只给出英文内联提示（FR-034）
        setParseError(next.trim().length > 0 ? result.error : null);
        return;
      }

      const result = parseDatetimeInput(next, inputTimezone);
      if (result.ok) {
        setEpochMs(result.epochMs);
        setParseError(null);
        return;
      }
      // 空值 = 用户正在输入 / 清空 → **不报错**，也不改动当前时刻
      setParseError(result.error.length > 0 ? result.error : null);
    },
    [mode, setInputText, timestampShape, inputTimezone],
  );

  const handleRefresh = useCallback(() => {
    const now = Date.now();
    const text = buildRefreshText(mode, now, {
      shape: timestampShape,
      timezoneId: inputTimezone,
    });
    setInputText(text);
    setParseError(null);

    if (mode === 'timestamp') {
      const result = parseTimestampInput(text);
      if (result.ok) {
        setEpochMs(result.epochMs);
      }
      return;
    }
    const result = parseDatetimeInput(text, inputTimezone);
    if (result.ok) {
      setEpochMs(result.epochMs);
    }
  }, [mode, setInputText, timestampShape, inputTimezone]);

  /**
   * 切换**输入时区** —— 同一个墙上时间按**新时区**重新解释（FR-033）。
   *
   * 墙上时间本身 MUST NOT 被改写：用户输入的是「16:13」，换时区后仍然是
   * 「16:13」，只是它现在属于另一个时区。
   */
  const handleTimezoneChange = useCallback(
    (timezoneId: string) => {
      setInputTimezone(timezoneId);

      const result = parseDatetimeInput(datetimeText, timezoneId);
      if (result.ok) {
        setEpochMs(result.epochMs);
      }

      void saveInputTimezone(timezoneId).catch((error: unknown) => {
        console.warn('[TimeLens] Failed to persist the input time zone', error);
      });
    },
    [datetimeText],
  );

  const handleModeChange = useCallback((next: ConverterMode) => {
    setMode(next);
    setParseError(null);
    // 两个方向**各自独立维护输入** —— 切换 MUST NOT 把一个方向的内容带入
    // 另一个方向，也 MUST NOT 静默改写对方已输入的内容（FR-035）。
  }, []);

  /* ---------------------------------------------------------------- *
   * 时区清单
   * ---------------------------------------------------------------- */

  const handleAddTimezone = useCallback(async (timezoneId: string) => {
    const result = await addTimezone(timezoneId);
    if (!result.ok) {
      setParseError(result.error ?? null);
      return;
    }
    setTimezonesState(result.timezones);
    try {
      await addRecentTimezone(timezoneId);
    } catch (error) {
      console.warn('[TimeLens] Failed to record the recent time zone', error);
    }
  }, []);

  const handleRemoveTimezone = useCallback(async (timezoneId: string) => {
    const result = await removeTimezone(timezoneId);
    setTimezonesState(result.timezones);
    setDeletingId(null);
  }, []);

  /**
   * 重排时区 —— **乐观更新**（业界通行做法，dnd-kit 的 `OptimisticSortingPlugin`）。
   *
   * 界面 MUST **立刻**换成新顺序，持久化放到后台。否则松手后要等一次存储往返，
   * 中间那一帧列表还是旧顺序 → 行会先「弹回」原位、再跳到新位（用户看到的抖动）。
   */
  const handleReorder = useCallback((orderedIds: string[]) => {
    setTimezonesState((current) => {
      const byId = new Map(current.map((item) => [item.id, item]));
      const next = orderedIds
        .map((id) => byId.get(id))
        .filter((item): item is TimezoneConfig => Boolean(item))
        .map((item, index) => ({ ...item, order: index }));
      return next.length === current.length ? next : current;
    });

    void reorderTimezones(orderedIds)
      .then((result) => {
        setTimezonesState(result.timezones);
      })
      .catch(async (error: unknown) => {
        console.warn('[TimeLens] Failed to persist the time zone order', error);
        // 存失败 → 回滚到存储里的真实顺序（FLIP 会平滑地把行滑回去）
        setTimezonesState(await getTimezones());
      });
  }, []);

  const handleCopy = useCallback((_timezoneId: string, text: string) => {
    void (async () => {
      try {
        await navigator.clipboard.writeText(text);
      } catch (error) {
        console.warn('[TimeLens] Failed to write to the clipboard', error);
      }
    })();
  }, []);

  /* ---------------------------------------------------------------- *
   * 格式列表
   * ---------------------------------------------------------------- */

  const handleSaveFormat = useCallback(
    async (input: { id: string | null; name: string; pattern: string }) => {
      if (input.id === null) {
        const next = await addDateTimeFormat({ name: input.name, pattern: input.pattern });
        setFormats(next);
        return;
      }
      const next = await updateDateTimeFormat(input.id, {
        name: input.name,
        pattern: input.pattern,
      });
      setFormats(next);
    },
    [],
  );

  const handleDeleteFormat = useCallback(
    async (id: string) => {
      try {
        const next = await removeDateTimeFormat(id);
        setFormats(next);
        if (selectedFormatId === id) {
          setSelectedFormatId(null);
        }
      } catch (error) {
        setParseError(error instanceof Error ? error.message : 'Could not delete this format.');
      }
    },
    [selectedFormatId],
  );

  /** 重排格式 —— 同样**乐观更新**（见 `handleReorder`）。 */
  const handleReorderFormats = useCallback((orderedIds: string[]) => {
    setFormats((current) => {
      const byId = new Map(current.map((item) => [item.id, item]));
      const next = orderedIds
        .map((id) => byId.get(id))
        .filter((item): item is DateTimeFormatItem => Boolean(item));
      return next.length === current.length ? next : current;
    });

    void reorderDateTimeFormats(orderedIds)
      .then((next) => {
        setFormats(next);
      })
      .catch(async (error: unknown) => {
        console.warn('[TimeLens] Failed to persist the format order', error);
        setFormats(await getDateTimeFormats());
      });
  }, []);

  const handleSelectFormat = useCallback(
    (formatId: string) => {
      setSelectedFormatId(formatId);
      if (!siteOrigin) {
        return;
      }
      void setSiteFormatId(siteOrigin, formatId).catch((error: unknown) => {
        console.warn('[TimeLens] Failed to remember the site format', error);
      });
    },
    [siteOrigin],
  );

  /* ---------------------------------------------------------------- *
   * 站点开关 / 自动消失时长
   * ---------------------------------------------------------------- */

  const handleSiteToggle = useCallback(
    (next: boolean) => {
      if (!siteOrigin) {
        return;
      }
      setSiteEnabled(next);
      void chrome.runtime
        .sendMessage({
          type: next ? TL_MESSAGES.UNMARK_SITE_DISABLED : TL_MESSAGES.MARK_SITE_DISABLED,
          payload: { origin: siteOrigin },
        })
        .catch((error: unknown) => {
          console.warn('[TimeLens] Failed to update the site state', error);
          setSiteEnabled(!next);
        });
    },
    [siteOrigin],
  );

  const handleAutoDismissChange = useCallback((value: number) => {
    setAutoDismissMsState(value);
    void setAutoDismissMs(value).catch((error: unknown) => {
      console.warn('[TimeLens] Failed to persist the auto-dismiss duration', error);
    });
  }, []);

  /* ---------------------------------------------------------------- *
   * 渲染
   * ---------------------------------------------------------------- */

  return (
    <TooltipProvider delayDuration={200}>
      {/*
       * 弹窗**画布** —— 整块带圆角（契约约束 12-h）。
       *
       * `rounded-2xl` + `overflow-hidden`：画布的四角被裁成圆角，
       * 卡片不会溢出到圆角外面。
       */}
      <div
        data-popup-canvas
        className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden rounded-2xl bg-muted p-3 text-foreground"
      >
        {view === 'settings' ? (
          <SettingsView
            formats={formats}
            onSaveFormat={handleSaveFormat}
            onDeleteFormat={handleDeleteFormat}
            onReorderFormats={handleReorderFormats}
            autoDismissMs={autoDismissMs}
            onAutoDismissChange={handleAutoDismissChange}
            onBack={() => setView('home')}
          />
        ) : (
          <>
            {/* 头：品牌 + 站点开关（含说明文字） */}
            {/*
             * `data-popup-header`：时区搜索浮层用它来量「头部下边缘」——
             * 浮层 MUST 止于头部下方，品牌 / 站点开关 / 齿轮 MUST 仍然看得见。
             */}
            <header data-popup-header className="flex shrink-0 flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <Clock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  Time Lens
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="h-7 w-7"
                  aria-label="Open settings"
                  onClick={() => setView('settings')}
                >
                  <Cog />
                </Button>
              </div>

              <SiteSwitch
                origin={siteOrigin}
                enabled={siteEnabled}
                pending={sitePending}
                onToggle={handleSiteToggle}
              />
            </header>

            {/* 输入区（分组 1：转换） */}
            <section className="flex shrink-0 flex-col gap-2 rounded-xl border border-border bg-card p-2 shadow-sm">
              <ModeToggle value={mode} onValueChange={handleModeChange} />
              <ConverterInput
                mode={mode}
                value={inputText}
                onChange={handleInputChange}
                onRefresh={handleRefresh}
                error={parseError}
                inputTimezone={inputTimezone}
                onTimezoneChange={handleTimezoneChange}
              />
            </section>

            {/*
             * 时区卡片（分组 2：时区）——
             * 卡片里从上到下是：**格式工具条** → **清单** → **搜索（添加时区）**。
             *
             * ⚠️ 格式选择器 MUST 待在**这张卡片里面**、清单**上面**：
             * 格式是「整张清单用哪种写法」的全局设置，做成卡片**头部**的工具条，
             * 它与下面这张清单就是「设置 ↔ 内容」的关系；
             * 放在卡片外面（另起一张卡片）会显得与清单无关，还白占一道边框与间隙。
             *
             * ⚠️ 卡片 MUST NOT 用 `overflow-hidden` —— 时区搜索的**面板是浮层**
             * （绝对定位，盖在**整个主页**上方），清单短的时候它会高过卡片、被裁掉。
             * 圆角由**清单区自己**（`rounded-t-xl` + `overflow-y: auto`）负责。
             */}
            <section className="flex min-h-0 flex-1 flex-col rounded-xl border border-border bg-card shadow-sm">
              {/* 格式工具条 —— 卡片的头部 */}
              <div className="shrink-0 border-b border-border">
                <FormatCombobox
                  formats={formats}
                  selectedId={selectedFormatId}
                  onSelect={handleSelectFormat}
                />
              </div>

              {/*
               * 清单区是弹窗内唯一的滚动容器。
               * `overflow-x-hidden`：拖拽排序时 MUST NOT 冒出横向滚动条
               *（契约约束 10-a）。
               * `rounded-t-xl`：卡片的圆角由这里裁（行悬浮底色不会溢出圆角）。
               * `data-reorder-viewport`：拖拽时用来定位「可视区」，
               * 被拖的行 MUST 始终留在可视区内（use-reorder）。
               */}
              <div
                data-reorder-viewport
                className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto rounded-t-xl"
              >
                <TimezoneList
                  timezones={timezones}
                  epochMs={epochMs}
                  pattern={activePattern}
                  deletingId={deletingId}
                  onReorder={handleReorder}
                  onRequestDelete={setDeletingId}
                  onCancelDelete={() => setDeletingId(null)}
                  onConfirmDelete={(id) => void handleRemoveTimezone(id)}
                  onCopy={handleCopy}
                />
              </div>

              {/* 搜索（添加时区）—— 固定在清单下方 */}
              <div className="shrink-0 border-t border-border p-2">
                <TimezoneCombobox
                  timezones={timezones}
                  onSelect={(id) => void handleAddTimezone(id)}
                />
              </div>
            </section>
          </>
        )}
      </div>
    </TooltipProvider>
  );
}
