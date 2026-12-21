import { RotateCw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription } from '@/components/ui/alert';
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
}

/**
 * 转换器的输入区 —— 输入框 + 刷新按钮。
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
}: ConverterInputProps): React.JSX.Element {
  /*
   * ⚠️ MUST NOT 自动聚焦输入框 ——
   * 弹窗打开时不要选中，**切换方向时也不要选中**（契约约束 50-b）。
   * 用户想「看一眼 / 复制一下」时，整段被选中反而碍事；
   * 需要输入时用户自己点一下即可。
   */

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
      <div className="relative">
        <Input
          value={value}
          spellCheck={false}
          autoComplete="off"
          inputMode={mode === 'timestamp' ? 'numeric' : 'text'}
          placeholder={mode === 'timestamp' ? '1765900000.123' : '2026-12-16 16:13:20'}
          aria-label={mode === 'timestamp' ? 'Unix timestamp' : 'Date and time'}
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

      {error ? (
        <Alert variant="destructive" className="px-2 py-1">
          <AlertDescription className="text-xs">{error}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
