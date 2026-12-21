import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { ConverterMode } from '@/components/converter-actions';

interface ModeToggleProps {
  /** 当前方向。 */
  value: ConverterMode;
  /** 方向切换（只换输入类型，不换输出）。 */
  onValueChange: (value: ConverterMode) => void;
}

/**
 * 输入类型切换（分段控件）。
 *
 * ⚠️ 这**不是**转换方向 —— 两个方向的输出完全相同（FR-029 / FR-035）。
 * 切换时 MUST NOT 把一个方向的输入带入另一个方向（由父组件分别维护两套状态）。
 */
export default function ModeToggle({ value, onValueChange }: ModeToggleProps): React.JSX.Element {
  return (
    <ToggleGroup
      type="single"
      value={value}
      onValueChange={(next) => {
        if (next === 'timestamp' || next === 'datetime') {
          onValueChange(next);
        }
      }}
      className="grid h-8 w-full grid-cols-2 gap-0.5 rounded-lg bg-muted p-0.5"
      aria-label="Input type"
    >
      <ToggleGroupItem
        value="timestamp"
        aria-label="Timestamp"
        className="h-7 w-full rounded-md px-3 text-xs data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-sm"
      >
        Timestamp
      </ToggleGroupItem>
      <ToggleGroupItem
        value="datetime"
        aria-label="Datetime"
        className="h-7 w-full rounded-md px-3 text-xs data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-sm"
      >
        Datetime
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
