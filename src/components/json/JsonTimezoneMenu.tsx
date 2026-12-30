import { useState } from 'react';
import { ChevronDown, Globe } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { formatUtcOffsetLabel } from '@/lib/timezone-format';
import type { TimezoneConfig } from '@/shared/types';

/**
 * **时区浮层** —— 决定「这一页显示哪几个时区」。
 *
 * 契约：specs/005-brand-refresh/contracts/json-page.md §2.5。
 *
 * ## 三条约束
 *
 * 1. **候选来自扩展里已配置的那份时区列表**（`settings.timezones`）——
 *    本页**不新增**第二份时区配置，也**不写**存储。
 * 2. **勾选只影响本页的列**（会话内状态）—— 关掉标签页即清空。
 * 3. **至少留一个时区** —— 取消最后一个勾选时弹回提示，不让它变成空列。
 */

/** 组件属性。 */
interface JsonTimezoneMenuProps {
  /** 扩展里配置的时区列表。 */
  timezones: TimezoneConfig[];
  /** 本页当前显示的时区 ID。 */
  activeIds: string[];
  /** 勾选变化。 */
  onToggle: (timezoneId: string) => void;
  /** 提示（例：不能取消最后一个时区）。 */
  onNotice: (message: string) => void;
}

export default function JsonTimezoneMenu({
  timezones,
  activeIds,
  onToggle,
  onNotice,
}: JsonTimezoneMenuProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const now = Date.now();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn('pill-btn', open && 'active')}
          aria-label="Choose the time zone columns"
        >
          <Globe className="tz-globe" aria-hidden="true" />
          <span>
            {activeIds.length} / {timezones.length} Timezones
          </span>
          <ChevronDown className="pill-chevron" />
        </Button>
      </PopoverTrigger>

      {/*
       * ⚠️ `data-[state=open]:animate-none` —— 改版稿的浮层**没有**入场动画；
       *    shadcn `PopoverContent` 自带的 `animate-in` + `fade-in-0` 会让面板
       *    停在 `opacity: 0`（截图里看得见）。
       */}
      <PopoverContent
        align="end"
        sideOffset={6}
        className="tz-popover-panel data-[state=open]:animate-none"
      >
        <div className="popover-head">
          <span className="popover-title">Timezones</span>
          <span className="popover-hint">
            {activeIds.length} of {timezones.length} shown on this page
          </span>
        </div>

        <div>
          {timezones.map((timezone) => {
            const checked = activeIds.includes(timezone.id);
            return (
              <label key={timezone.id} className="tz-option">
                <span className="tz-opt-left">
                  <input
                    type="checkbox"
                    className="tz-check"
                    checked={checked}
                    onChange={() => {
                      if (checked && activeIds.length <= 1) {
                        onNotice('Keep at least 1 timezone active.');
                        return;
                      }
                      onToggle(timezone.id);
                    }}
                  />
                  <span>
                    {/*
                     * ⚠️ 用 `<div>` 而不是 `<span>` —— 改版稿的 `.tz-name` /
                     * `.tz-iana` 是**块级**排布（名称一行、IANA 一行）；
                     * `<span>` 是行内元素，两个会挤在同一行。
                     */}
                    <div className="tz-name">{timezone.displayName}</div>
                    <div className="tz-iana">{timezone.id}</div>
                  </span>
                </span>
                <span className="tz-offset-pill">{formatUtcOffsetLabel(now, timezone.id)}</span>
              </label>
            );
          })}
        </div>

        <div className="tz-footer-note">
          Changes apply to this page only — your saved list stays untouched.
        </div>
      </PopoverContent>
    </Popover>
  );
}
