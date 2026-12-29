import './style.css';
import './popup.css';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Braces, Cog } from 'lucide-react';

import brandIconUrl from '../assets/icon.svg';

import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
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
import {
  getSelectedFormatId,
  setSelectedFormatId as saveSelectedFormatId,
} from './shared/selected-format-storage';
import { isSiteEnabled } from './shared/site-storage';
import { openJsonPage } from './shared/json-page';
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

  /**
   * 初始输入 —— 三个初值（时刻 / 时区 / 两个方向的预填）MUST 来自**同一刻**。
   *
   * 否则「已应用」快照（`applied`）与实际草稿对不上 → 「→」按钮一开弹窗就误亮。
   */
  const [initial] = useState(() => {
    const now = Date.now();
    const zone = getBrowserTimezoneId();
    return {
      now,
      zone,
      timestamp: buildTimestampPrefill(now),
      datetime: buildDatetimePrefill(now, zone),
    };
  });

  const [timestampText, setTimestampText] = useState(initial.timestamp);
  /**
   * Date & Time 方向的输入值 —— 原生日期时间选择控件的值形态
   * （`YYYY-MM-DDTHH:mm:ss`，**墙上时间**，不带时区信息）。
   */
  const [datetimeText, setDatetimeText] = useState(initial.datetime);

  /**
   * **输入时区** —— Date & Time 方向下「输入的墙上时间属于哪个时区」。
   *
   * 缺省 = 浏览器本地时区；用户改过之后记在本地存储里（FR-062 / FR-064）。
   */
  const [inputTimezone, setInputTimezone] = useState(initial.zone);

  const [epochMs, setEpochMs] = useState(initial.now);
  const [parseError, setParseError] = useState<string | null>(null);

  /**
   * **已应用**的输入快照 —— 清单当前显示的每个时区的时间，就是由它算出来的。
   *
   * 按方向各存一份（两个方向的输入互不相干，FR-035）：切换方向时另一份不动
   * → 切换方向**不会**让「→」按钮误亮。
   *
   * 「→」按钮的**待应用**状态 = 「当前方向的草稿 ≠ 这一份快照」。
   */
  const [applied, setApplied] = useState({
    timestamp: initial.timestamp,
    datetime: initial.datetime,
    timezoneId: initial.zone,
  });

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

  /**
   * 用户是否**动过**输入区（打字 / 换时区 / 刷新）。
   *
   * ⚠️ 启动时读到的存储可能比用户的操作**更晚**回来 —— 首次使用要初始化扩展的
   * 存储（读一次可能上百毫秒），而用户在这期间已经选好了时区、填好了时刻。
   * 那时若无脑回填预填值，用户刚选好的时区与刚输入的墙上时间会被**静默改写**。
   *
   * 用它当闸门：用户动过 → 启动阶段**不回填**（用户的选择优先）。
   */
  const inputTouchedRef = useRef(false);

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
       *
       * ⚠️ 用户若已经动过输入区（选了时区 / 填了时刻），这里 MUST **不回填** ——
       * 存储读取可能比用户操作更晚回来，回填会把用户的选择改写掉。
       */
      if (!inputTouchedRef.current) {
        setInputTimezone(loadedInputTimezone);
        const datetimePrefill = buildDatetimePrefill(Date.now(), loadedInputTimezone);
        setDatetimeText(datetimePrefill);
        // 预填值换了 → 「已应用」快照 MUST 跟着换（否则「→」按钮会误亮）
        setApplied((current) => ({
          ...current,
          datetime: datetimePrefill,
          timezoneId: loadedInputTimezone,
        }));
      }

      // 当前选中的格式 —— **全局一份**（不管在哪个网站，选的都是同一个）
      const selectedId = await getSelectedFormatId(loadedFormats.map((item) => item.id));
      if (cancelled) {
        return;
      }
      setSelectedFormatId(selectedId);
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

  /**
   * **有未应用的改动** —— 当前方向的草稿与「已应用」快照不一致。
   *
   * 用来把「→」按钮点亮：用户改完输入框却忘了点按钮，清单会一直是旧的。
   */
  const pending =
    mode === 'timestamp'
      ? timestampText !== applied.timestamp
      : datetimeText !== applied.datetime || inputTimezone !== applied.timezoneId;

  /* ---------------------------------------------------------------- *
   * 输入与刷新
   * ---------------------------------------------------------------- */

  /**
   * 输入变化 —— **只改草稿**，MUST NOT 立刻改清单（FR-066）。
   *
   * 输入框是**草稿**：用户还在打字的时候，下面每一行都跟着跳，既吵又晃。
   * 新值要等用户点「→」（应用）才推给清单。
   *
   * ⚠️ 报错也只在「应用」时判定 —— 打字过程中不打扰用户。
   */
  const handleInputChange = useCallback(
    (next: string) => {
      inputTouchedRef.current = true;
      setInputText(next);

      // 上一次的报错已经过时（用户又改了）→ 清掉
      setParseError(null);
    },
    [mode, setInputText],
  );

  /**
   * 点「→」应用 —— 把草稿**提交**给下面的时区清单（FR-066）。
   *
   * 解析失败 → 给英文内联提示，MUST NOT 清空输入（FR-034）。
   */
  const handleApply = useCallback(() => {
    if (mode === 'timestamp') {
      const result = parseTimestampInput(timestampText);
      if (!result.ok) {
        setParseError(result.error);
        return;
      }
      setEpochMs(result.epochMs);
      setParseError(null);
      setApplied((current) => ({ ...current, timestamp: timestampText }));
      return;
    }

    const result = parseDatetimeInput(datetimeText, inputTimezone);
    if (!result.ok) {
      // 空值 = 用户清空 / 正在输入 → **不报错**，也不改动当前时刻
      setParseError(result.error.length > 0 ? result.error : null);
      return;
    }
    setEpochMs(result.epochMs);
    setParseError(null);
    setApplied((current) => ({
      ...current,
      datetime: datetimeText,
      timezoneId: inputTimezone,
    }));
  }, [mode, timestampText, datetimeText, inputTimezone]);

  /**
   * 点刷新 —— 回填当前时刻，并**立即生效**（FR-066）。
   *
   * 刷新是一个**明确动作**（「给我现在」），不是打字 → 不必再点一次应用。
   */
  const handleRefresh = useCallback(() => {
    inputTouchedRef.current = true;
    const now = Date.now();
    const text = buildRefreshText(mode, now, { timezoneId: inputTimezone });
    setInputText(text);
    setParseError(null);

    if (mode === 'timestamp') {
      const result = parseTimestampInput(text);
      if (result.ok) {
        setEpochMs(result.epochMs);
        setApplied((current) => ({ ...current, timestamp: text }));
      }
      return;
    }
    const result = parseDatetimeInput(text, inputTimezone);
    if (result.ok) {
      setEpochMs(result.epochMs);
      setApplied((current) => ({ ...current, datetime: text }));
    }
  }, [mode, setInputText, inputTimezone]);

  /**
   * 切换**输入时区** —— 同一个墙上时间按**新时区**重新解释（FR-033）。
   *
   * 墙上时间本身 MUST NOT 被改写：用户输入的是「16:13」，换时区后仍然是
   * 「16:13」，只是它现在属于另一个时区。
   *
   * 换时区是一个**明确动作** → 立即生效（FR-066），并把该时区记进
   * **共用的** Recent 列表（FR-068）。
   */
  const handleTimezoneChange = useCallback(
    (timezoneId: string) => {
      inputTouchedRef.current = true;
      setInputTimezone(timezoneId);

      const result = parseDatetimeInput(datetimeText, timezoneId);
      if (result.ok) {
        setEpochMs(result.epochMs);
        setApplied((current) => ({
          ...current,
          datetime: datetimeText,
          timezoneId,
        }));
      }

      void saveInputTimezone(timezoneId).catch((error: unknown) => {
        console.warn('[TimeLens] Failed to persist the input time zone', error);
      });

      // 两个时区选择框**共用** Recent —— 这里选过的时区也会出现在「添加时区」的
      // Recent 分组里（反之亦然）
      void addRecentTimezone(timezoneId).catch((error: unknown) => {
        console.warn('[TimeLens] Failed to record the recent time zone', error);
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

  /**
   * 选中一个格式 —— **全局生效**（不管在哪个网站都是同一个选择）。
   *
   * ⚠️ 早先是「按站点记」（`settings.siteFormat`）；用户反馈「不用为每一个网站
   * 记录选择」→ 改为单一全局键 `settings.selectedFormatId`。
   */
  const handleSelectFormat = useCallback((formatId: string) => {
    setSelectedFormatId(formatId);
    void saveSelectedFormatId(formatId).catch((error: unknown) => {
      console.warn('[TimeLens] Failed to persist the selected format', error);
    });
  }, []);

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
                  {/*
                   * 品牌图标 —— **直接引用矢量源**（`assets/icon.svg`），不是构建期
                   * 派生的位图：矢量才能在任意尺寸下清晰（FR-005 / V9）。
                   * 20px —— 16px 下放大镜环与时针会糊成一团。
                   * MUST NOT 加任何滤镜：深浅滤镜会破坏蓝青渐变（FR-019）。
                   */}
                  <img
                    src={brandIconUrl}
                    width={20}
                    height={20}
                    alt=""
                    aria-hidden="true"
                    className="h-5 w-5 shrink-0"
                  />
                  Time Lens
                </span>
                {/*
                 * **JSON 入口**（FR-051 / FR-052）——
                 *
                 * ⚠️ 位置：品牌名**右侧**、齿轮按钮**旁**（契约 §1.1）。
                 * ⚠️ 形态：图标按钮 + tooltip 文本 `JSON` + `aria-label="JSON"`
                 *   —— MUST NOT 做成「只有图标、悬停也不说是什么」的按钮。
                 * ⚠️ v0.4.0 的教训：这个入口**根本没渲染**（`openBatchPage()`
                 *   函数还活着，但没人调用）→ 可达性由
                 *   `tests/unit/json-entry-reachable.test.ts` 守着。
                 */}
                <div className="flex items-center gap-1">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="h-7 w-7"
                        aria-label="JSON"
                        onClick={() => openJsonPage()}
                      >
                        <Braces />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>JSON</TooltipContent>
                  </Tooltip>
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
                onApply={handleApply}
                pending={pending}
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
