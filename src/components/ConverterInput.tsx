import { useEffect, useRef } from 'react';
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
  const inputRef = useRef<HTMLInputElement>(null);
  const isFirstRender = useRef(true);

  // 弹窗打开时 MUST NOT 自动聚焦输入框 —— 用户自己点击后再选中。
  // 但**切换方向**时 SHOULD 聚焦（那是用户的明确操作，输入内容也换了）。
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    inputRef.current?.focus();
  }, [mode]);

  return (
    <div className="flex flex-col gap-1">
      {/* 输入框与刷新按钮之间留够间距 —— 否则输入框聚焦时
          （focus ring + offset）会紧贴按钮，显得很挤。 */}
      <div className="flex items-center gap-2">
        <Input
          ref={inputRef}
          value={value}
          spellCheck={false}
          autoComplete="off"
          inputMode={mode === 'timestamp' ? 'numeric' : 'text'}
          placeholder={mode === 'timestamp' ? '1765900000.123' : '2026-12-16 16:13:20'}
          aria-label={mode === 'timestamp' ? 'Unix timestamp' : 'Date and time'}
          className="h-8 flex-1 font-mono tabular-nums"
          onChange={(event) => onChange(event.target.value)}
        />
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          className="h-8 w-8 shrink-0"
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
