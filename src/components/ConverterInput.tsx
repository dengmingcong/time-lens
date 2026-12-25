import { useCallback, useRef } from 'react';
import { Calendar, RotateCw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { TimezoneSelect } from '@/components/TimezonePanel';
import type { ConverterMode } from '@/components/converter-actions';

interface ConverterInputProps {
  /** 当前方向。 */
  mode: ConverterMode;
  /** 输入框原文。 */
  value: string;
  /** 输入变化（**只更新文本**，不提交）。 */
  onChange: (value: string) => void;
  /** 点刷新：以当前形态 / 格式重新回填当前时刻。 */
  onRefresh: () => void;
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
         * - 时区选择框在输入框**右侧**（FR-062）：它决定「输入的墙上时间属于
         *   哪个时区」。
         *
         * ⚠️ 原生选择器图标**固定在输入框最右端**（实测：加 `padding-right`
         * 只会把文字推远，图标不动）—— 所以刷新键 MUST 排在图标**左边**：
         * 输入框留 `pr-16`（64px），刷新键置于 `right-8`（32px），
         * 两者之间留 4px 的缝，谁也不压谁。
         */
        <div className="flex items-start gap-1.5">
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
              className="h-8 w-full pl-2.5 pr-14 text-xs"
              onChange={(event) => onChange(event.target.value)}
            />
            {/*
             * 日历按钮 —— 打开**原生**日期时间选择器（`showPicker()`）。
             *
             * 位置：`right-7`（距输入框右边缘 28px），刷新键在 `right-1`（4px）——
             * 两个按钮各占 24px 的槽位，中间留 2px，**永远不可能重叠**。
             * 输入框留 `pr-14`（56px），文字 MUST NOT 跑到按钮底下。
             */}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="absolute right-7 top-1/2 h-6 w-6 -translate-y-1/2 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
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
              className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
              aria-label="Refresh to the current time"
              title="Refresh to the current time"
              onClick={onRefresh}
            >
              <RotateCw />
            </Button>
          </div>
        </div>
      ) : (
        <div className="relative">
          <Input
            value={value}
            spellCheck={false}
            autoComplete="off"
            inputMode="numeric"
            placeholder="1765900000.123"
            aria-label="Unix timestamp"
            className="h-8 w-full pl-2.5 pr-9 font-mono text-xs tabular-nums"
            onChange={(event) => onChange(event.target.value)}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label="Refresh to the current time"
            title="Refresh to the current time"
            onClick={onRefresh}
          >
            <RotateCw />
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
