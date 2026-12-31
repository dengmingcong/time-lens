import { useCallback, useMemo, useRef } from 'react';
import { ArrowRight, Calendar, RotateCw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { TimezoneSelect } from '@/components/TimezonePanel';
import { cn } from '@/lib/utils';
import type { ConverterMode } from '@/components/converter-actions';
import { describeTimestampDigits, TIMESTAMP_DIGIT_HINT } from '@/components/converter-actions';

interface ConverterInputProps {
  /** 当前方向。 */
  mode: ConverterMode;
  /** 输入框原文。 */
  value: string;
  /** 输入变化（**只更新文本**，不提交）。 */
  onChange: (value: string) => void;
  /** 点刷新：以当前形态 / 格式重新回填当前时刻（**并立即生效**）。 */
  onRefresh: () => void;
  /**
   * 点「→」：**把输入框的内容提交**给下面的时区清单。
   *
   * 输入框是**草稿** —— 打字本身不改变清单；只有点这个按钮（或刷新 / 换输入时区）
   * 才把新值推给清单（FR-066）。
   */
  onApply: () => void;
  /**
   * 草稿与已提交值**不一致**（有未应用的改动）。
   *
   * 用来把「→」按钮点亮 —— 否则用户改完输入框却忘了点按钮，清单一直是旧的。
   */
  pending?: boolean;
  /** 英文内联错误提示；`null` 表示无错误。 */
  error: string | null;
  /**
   * Date & Time 方向：**输入时区**（输入的墙上时间属于哪个时区）。
   *
   * Unix Time 方向不使用它。
   */
  inputTimezone?: string;
  /** Date & Time 方向：切换输入时区。 */
  onTimezoneChange?: (timezoneId: string) => void;
}

/**
 * 转换器的输入区 —— 输入框 + 刷新按钮（Date & Time 方向再加一个时区选择框）。
 *
 * ⚠️ MUST NOT 依赖 `blur` / `focusout` 提交任何数据（契约约束 59）：
 * 弹窗在「同一窗口内任何部件被激活，或活动标签页改变」时即销毁，靠失焦提交
 * 必然丢值（v0.3.0 的 D2 教训）。
 */
export default function ConverterInput({
  mode,
  value,
  onChange,
  onRefresh,
  onApply,
  pending = false,
  error,
  inputTimezone,
  onTimezoneChange,
}: ConverterInputProps): React.JSX.Element {
  /*
   * ⚠️ MUST NOT 自动聚焦输入框 ——
   * 弹窗打开时不要选中，**切换方向时也不要选中**（契约约束 50-b）。
   * 用户想「看一眼 / 复制一下」时，整段被选中反而碍事；
   * 需要输入时用户自己点一下即可。
   */

  const isDatetime = mode === 'datetime';

  /**
   * 输入框里按 **Enter** = 点「应用键」（用户反馈第 3 条）。
   *
   * 用户改完输入框，按回车就能提交 —— 不用再去够那个按钮。
   *
   * ⚠️ MUST NOT 在**输入法组字中**触发 —— 那时的 Enter 是「确认候选词」，
   * 不是「应用」（中文用户用拼音输内容时尤其重要）。
   *
   * ⚠️ 解析失败时**照样**触发 —— 行为与点按钮**完全一致**（给英文内联提示，
   * 不清空输入）。
   *
   * ⚠️ 提交后 MUST 让输入框**失焦**（用户反馈：「按 Enter 后，输入框的状态要由
   * 对焦状态改为失焦状态，就是说我一按 Enter，这个时候不要还保持在输入框里面」）
   * —— 提交完了还留着插入符，像是「还没提交完」，人会想再按一次。
   */
  const handleInputKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key !== 'Enter') {
        return;
      }
      if (event.nativeEvent.isComposing) {
        return;
      }
      event.preventDefault();
      onApply();
      event.currentTarget.blur();
    },
    [onApply],
  );

  /**
   * **位数计数器** —— 只在 Unix Time 方向有（Date & Time 方向没有「位数」这回事）。
   *
   * 它读的是**输入框的当前文本**（草稿）→ 用户每敲一个字符都会更新。
   */
  const digitInfo = useMemo(() => describeTimestampDigits(value), [value]);
  const digitCount = digitInfo.digits;
  const digitState = digitInfo.state;
  /** 跟在数字后面的说明 —— 说明这个数字是什么、哪些才算对。 */
  const digitNote = digitInfo.note;

  /** 日期时间输入框的 DOM 节点 —— 日历按钮要用它调 `showPicker()`。 */
  const datetimeInputRef = useRef<HTMLInputElement>(null);

  /**
   * 打开**原生**日期时间选择器。
   *
   * 原生图标被隐藏了（位置随平台变，见下），所以我们自己画一个按钮来调
   * `showPicker()` —— 打开的仍是 Chrome 那个原生选择器，体验不变。
   *
   * ⚠️ `showPicker()` 需要**用户手势**，且在个别环境下会抛错（元素不可见 /
   * 无手势）→ 抛错时退化为「聚焦输入框」，用户仍可逐段键入。
   */
  const openDateTimePicker = useCallback(() => {
    const input = datetimeInputRef.current;
    if (!input) {
      return;
    }
    try {
      input.showPicker();
    } catch {
      input.focus();
    }
  }, []);

  return (
    <div className="flex flex-col gap-1">
      {/*
       * 输入框与刷新按钮**在同一个边框里**。
       *
       * 刷新做的事是「把输入框里的内容换成当前时刻」—— 它作用于**这个输入框**，
       * 所以按钮 MUST 待在输入框**内部**（右端），而不是并排在旁边：
       * 并排时它是个独立的方块，与输入框之间还夹着一道缝，
       * 看着像另一个控件，而不是「输入框的刷新键」。
       *
       * 输入框因此留出 `pr-9`：文字 MUST NOT 跑到按钮底下。
       *
       * ⚠️ 文字 MUST 用 **12px**（`text-xs`）—— 契约 §2.2 的字号契约把
       * 「输入值」归在**正文 12px** 那一档（与时间字符串同一档）。
       * 14px 的时间戳在 32px 高的框里显得过大，抢了清单的戏
       * （用户反馈：「缩小输入框中文字的大小」）。
       */}
      {isDatetime ? (
        /*
         * Date & Time 方向：**日期时间选择控件** + **输入时区选择框**。
         *
         * - 输入框是原生 `<input type="datetime-local">`（FR-032）：左侧分段
         *   可单独键入年/月/日/时/分/秒，右侧自带日历图标点开就是日期时间选择器；
         * - 时区选择框在输入框**左侧**（FR-062）：它决定「输入的墙上时间属于
         *   哪个时区」。
         *
         * ⚠️ 原生选择器图标**固定在输入框最右端**（实测：加 `padding-right`
         * 只会把文字推远，图标不动）—— 所以那个图标 MUST 被隐藏，改由自建的
         * 日历按钮代替（见下）。
         */
        <div className="flex items-center gap-1">
          {/*
           * **时区选择框在输入框的左边**（FR-062）。
           *
           * 它解释的是「输入的墙上时间属于哪个时区」—— 语义上更像是**输入的修饰**，
           * 放在输入框左边，读起来是「用这个时区读右边的时刻」。
           */}
          {inputTimezone && onTimezoneChange ? (
            <TimezoneSelect value={inputTimezone} onSelect={onTimezoneChange} />
          ) : null}

          <div className="relative min-w-0 flex-1">
            <Input
              ref={datetimeInputRef}
              type="datetime-local"
              step="1"
              value={value}
              spellCheck={false}
              autoComplete="off"
              aria-label="Date and time"
              /*
               * ⚠️ 原生的日历图标**必须隐藏**（`data-native-picker-hidden` →
               * `src/style.css` 里的 `::-webkit-calendar-picker-indicator` 规则）。
               *
               * 它是 **UA 自绘**的控件：位置与宽度随 Chrome 版本、操作系统、语言、
               * 显示缩放而变（实测：距输入框右边缘 **23~33px**，而无头 Chrome 里
               * 只有 14~24px）。拿写死的偏移去定位我们的按钮，迟早会在别的机器上
               * 再压一次 —— 这就是「刷新键与日历图标重叠」的根因。
               *
               * 改成：**自己画一个日历图标按钮**（见下），点它调 `showPicker()`
               * 打开**同一个**原生选择器 —— 选择体验不变，位置却完全由我们说了算。
               */
              data-native-picker-hidden="true"
              /*
               * `pr-11` = 44px：给「日历键（20px，right-6）+ 刷新键（20px，right-1）」
               * 留的位置。⚠️ 文字 MUST NOT 跑到按钮底下。
               */
              className="h-8 w-full pl-2.5 pr-11 text-xs"
              onChange={(event) => onChange(event.target.value)}
              onKeyDown={handleInputKeyDown}
            />
            {/*
             * 日历按钮 —— 打开**原生**日期时间选择器（`showPicker()`）。
             *
             * 位置：`right-6`（距输入框右边缘 24px），刷新键在 `right-1`（4px）——
             * 两个按钮各占 20px 的槽位，首尾相接、**永远不会重叠**。
             */}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="absolute right-6 top-1/2 h-5 w-5 -translate-y-1/2 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-3.5"
              aria-label="Open date and time picker"
              title="Open date and time picker"
              onClick={openDateTimePicker}
            >
              <Calendar />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="absolute right-1 top-1/2 h-5 w-5 -translate-y-1/2 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-3.5"
              aria-label="Refresh to the current time"
              title="Refresh to the current time"
              onClick={onRefresh}
            >
              <RotateCw />
            </Button>
          </div>

          {/*
           * **应用键（✓）** —— 把输入框的**草稿**提交给下面的时区清单（FR-066）。
           *
           * 为什么要有它：输入框是**草稿**，打字不该让下面每一行都跟着跳。
           * 用户改完再点一下 ✓，清单才更新。
           *
           * ⚠️ 图标 = **`ArrowRight`（→）**（用户拍板）—— 一个向右的箭头，
           * 读作「把值**往前**交出去」。
           * ⚠️ 图标换过四轮：`→` → `✓` → `↓ 到横线` → `⏎ 回车键` → **`→`**。
           * - `ArrowDownToLine`（↓ 到横线）看着像**下载**图标
           *   （用户反馈：「现在输入框右侧的向下箭头看起来像下载」）；
           * - `CornerDownLeft`（⏎ 回车键）用户嫌不够直白
           *   （用户反馈：「回车箭头换成向右的箭头」）；
           * - `Check`（✓）是「确认 / 勾选」的意思，且与清单里「已添加」的绿勾撞脸。
           *
           * ⚠️ 它在输入框**外面**（右侧），不是输入框里的第三个图标 ——
           * 它的动作作用于**下面的清单**，不是作用于输入框本身。
           *
           * 有未应用的改动（`pending`）时换成实心样式 —— 否则用户改完就忘了点。
           */}
          <Button
            type="button"
            variant={pending ? 'default' : 'ghost'}
            size="icon-sm"
            className={cn(
              'h-6 w-6 shrink-0 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground',
              pending &&
                'bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground',
            )}
            aria-label="Apply to the time zones below"
            title="Apply to the time zones below"
            onClick={onApply}
          >
            <ArrowRight />
          </Button>
        </div>
      ) : (
        <div className="flex items-center gap-1">
          <div className="relative min-w-0 flex-1">
            <Input
              value={value}
              spellCheck={false}
              autoComplete="off"
              inputMode="numeric"
              placeholder="1765900000.123"
              aria-label="Unix timestamp"
              title={TIMESTAMP_DIGIT_HINT}
              /*
               * `pr-[calc(100%_-_113px)]`：右内边距 = 输入框宽度 − 113px
               * → 输入框里的文字**最多写到离左边 112px 的地方**（= 1px 边框 +
               * 10px 左内边距 + 101px 文字，正好放下最宽的合法输入
               * `1765900000.123`）。
               *
               * ⚠️ 这样文字 MUST NOT 滑到下面的**状态列**底下（那截文字会被
               * 状态列的不透明背景挡住，看起来像凭空消失了一截）。
               */
              className="h-8 w-full pl-2.5 pr-[calc(100%_-_113px)] font-mono text-xs tabular-nums"
              onChange={(event) => onChange(event.target.value)}
              onKeyDown={handleInputKeyDown}
            />
            {/*
             * **位数计数徽标 + 说明** —— 常驻显示「现在输入了几位」（用户反馈第 1 条）。
             *
             * ## 位置是**固定**的
             *
             * 用户反馈：「统计数字和说明文字的位置应该是固定的，不要随着输入数字的
             * 改变而左右移动」→ 它待在输入框里一条**固定的状态列**
             * （`left-[126px]` = 离左边 126px）。
             *
             * ⚠️ `inset-y-px`（**不是** `inset-y-0`）—— 状态列的**不透明背景**
             * MUST NOT 盖住输入框的**上下边框**（盖住的那截会变成白的，
             * 输入框看着像断了一截；用户反馈：「原先输入框的边框有一部分变成
             * 白色了」）。缩进 1px = 正好落在边框**内侧**。
             *
             * ## 计数做成**徽标**、说明**缩短**（用户拍板方案 A）
             *
             * 之前那一长句（`digits — 10 or 13 is correct`）**浮在框中间**，
             * 看着「飘」—— 它既没有边界，位置又与数字长度无关（10 位时差 45px、
             * 14 位时差 18px）。
             *
             * 现在：计数是一个**小徽标**（有底色、有边界 → 一眼看出是个读数），
             * 说明**缩短**后跟在徽标后面。
             *
             * ## 它看起来 MUST 是**嵌在**输入框里的
             *
             * 状态列的背景与输入框**同一个色**（`bg-background`）→ 看不见接缝。
             *
             * ⚠️ 早先那版把它做成「跟着文字跑」（用一层透明镜像量出文字宽度）——
             * 用户明确否掉了：位置一动，视线就得重新找。
             *
             * ## 这一层 MUST `pointer-events-none`
             *
             * 它盖在输入框上面，抢走点击就会让用户没法把光标放进输入框。
             *
             * ## 背景 MUST 不透明
             *
             * 状态列盖住输入框的一截 → 用户输入了过长内容时，文字会滑到它下面；
             * 不透明背景把那截文字挡住，状态列看着就是输入框的一部分。
             */}
            <div className="pointer-events-none absolute inset-y-px left-[126px] right-7 flex items-center overflow-hidden bg-background pl-1">
              {/*
               * 计数徽标 —— **宽度固定**（24px）→ 说明文字的起点也随之固定
               * （否则「9」变成「10」时，说明会跳 6px）。
               */}
              <span
                className={cn(
                  'flex h-[18px] w-6 shrink-0 items-center justify-center rounded bg-muted font-mono text-[10px] font-medium leading-none tabular-nums',
                  digitState === 'good' && 'text-emerald-600 dark:text-emerald-400',
                  digitState === 'warn' && 'text-amber-600 dark:text-amber-400',
                  digitState === 'bad' && 'text-destructive',
                  digitState === 'empty' && 'text-muted-foreground/60',
                )}
                data-testid="timestamp-digit-count"
              >
                {digitCount}
              </span>
              {/*
               * ⚠️ 行高 MUST NOT 压到 `leading-none`（2026-12-31 用户反馈：
               * 「输入框后面的 10 digits 中的 g 有一部分被遮挡了」）。
               *
               * 原因：`leading-none` 把行盒压成 **10px**（= 字号），而该字体在 10px 下
               * 需要 **ascent 10px + descent 2px = 12px** → 内容纵向溢出 1px
               * （实测 `clientHeight = 10` / `scrollHeight = 11`），被 `truncate` 自带的
               * `overflow: hidden` 裁掉 → `g` 的下伸部被削平。
               *
               * `leading-[1.3]` = **13px**（≥ 12px，实测 `scrollHeight == clientHeight`，
               * 不再裁剪），且说明文字仍由状态列的 `items-center` 垂直居中，位置不变。
               */}
              <span
                className="ml-1.5 min-w-0 truncate text-[10px] leading-[1.3] text-muted-foreground"
                data-testid="timestamp-digit-note"
              >
                {digitNote}
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="absolute right-1 top-1/2 h-5 w-5 -translate-y-1/2 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-3.5"
              aria-label="Refresh to the current time"
              title="Refresh to the current time"
              onClick={onRefresh}
            >
              <RotateCw />
            </Button>
          </div>

          {/* 应用键（✓）—— 与 Date & Time 方向**同一个**动作（FR-066）。 */}
          <Button
            type="button"
            variant={pending ? 'default' : 'ghost'}
            size="icon-sm"
            className={cn(
              'h-6 w-6 shrink-0 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground',
              pending &&
                'bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground',
            )}
            aria-label="Apply to the time zones below"
            title="Apply to the time zones below"
            onClick={onApply}
          >
            <ArrowRight />
          </Button>
        </div>
      )}

      {error ? (
        <Alert variant="destructive" className="px-2 py-1">
          <AlertDescription className="text-xs">{error}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
