import { ArrowLeft } from 'lucide-react';

import { Button } from '@/components/ui/button';
import AutoDismissSlider from '@/components/AutoDismissSlider';
import FormatList from '@/components/FormatList';
import type { DateTimeFormatItem } from '../shared/types';

interface SettingsViewProps {
  /** 当前格式列表。 */
  formats: DateTimeFormatItem[];
  /** 新增 / 修改一条格式。 */
  onSaveFormat: (input: { id: string | null; name: string; pattern: string }) => Promise<void>;
  /** 删除一条格式。 */
  onDeleteFormat: (id: string) => Promise<void>;
  /** 重排格式列表（乐观更新：实现方**同步**更新界面，持久化自行处理）。 */
  onReorderFormats: (orderedIds: string[]) => void | Promise<void>;
  /** 浮层自动消失时长（毫秒）。 */
  autoDismissMs: number;
  /** 调整时长（**即时生效**）。 */
  onAutoDismissChange: (value: number) => void;
  /** 返回主页。 */
  onBack: () => void;
}

/**
 * 设置视图 —— 在**同一弹窗内整体覆盖主页**（FR-016 / 契约约束 41）。
 *
 * ⚠️ MUST NOT 新开标签页 —— 弹窗形态下「新开标签页」= 离开当前工作现场。
 *
 * 含两个区块：`Date & time format` 与 `Auto-dismiss duration`；
 * 区块标题 MUST 为**英文**且 14px Bold（契约约束 43）。
 */
export default function SettingsView({
  formats,
  onSaveFormat,
  onDeleteFormat,
  onReorderFormats,
  autoDismissMs,
  onAutoDismissChange,
  onBack,
}: SettingsViewProps): React.JSX.Element {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <header className="flex shrink-0 items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="h-7 w-7"
          aria-label="Back to home"
          onClick={onBack}
        >
          <ArrowLeft />
        </Button>
        <h2 className="text-sm font-medium">Settings</h2>
      </header>

      <div
        data-reorder-viewport
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-0.5"
      >
        {/*
         * 分组标题在**卡片外面**（契约约束 43-a）——
         * iPhone「设置」里的写法：上面一行小号灰色的大写标签，下面才是圆角卡片。
         * 标题待在卡片里时，卡片被内容撑得很挤，标题和第一项挤在一起。
         */}
        <div className="flex flex-col gap-1.5">
          <h3 className="px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Date &amp; time format
          </h3>
          <section className="flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm">
            <FormatList
              formats={formats}
              onSave={onSaveFormat}
              onDelete={onDeleteFormat}
              onReorder={onReorderFormats}
            />
          </section>
        </div>

        <div className="flex flex-col gap-1.5">
          <h3 className="px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Auto-dismiss duration
          </h3>
          <section className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3 shadow-sm">
            <p className="text-xs text-muted-foreground">
              How long the in-page popup stays before it disappears.
            </p>
            <AutoDismissSlider value={autoDismissMs} onValueChange={onAutoDismissChange} />
          </section>
        </div>
      </div>
    </div>
  );
}
