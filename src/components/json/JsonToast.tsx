import { Check } from 'lucide-react';

import { cn } from '@/lib/utils';

/**
 * 轻量**提示条**（Toast）—— 复制成功的反馈。
 *
 * 契约：specs/005-brand-refresh/contracts/json-page.md §2.6。
 *
 * ⚠️ MUST NOT 用 `alert()`（契约 J18：失败与反馈一律**内联**呈现）。
 */

/** 组件属性。 */
interface JsonToastProps {
  /** 提示文字；`null` = 不显示。 */
  message: string | null;
}

export default function JsonToast({ message }: JsonToastProps): React.JSX.Element {
  return (
    <div className={cn('toast', message !== null && 'show')} role="status" aria-live="polite">
      <span className="toast-check" aria-hidden="true">
        <Check />
      </span>
      <span>{message ?? ''}</span>
    </div>
  );
}
