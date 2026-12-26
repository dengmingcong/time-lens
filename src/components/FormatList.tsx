import { useMemo, useState } from 'react';
import { GripVertical, Plus, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { formatByPattern, getLocalTimezoneId } from '../lib/format-parser';
import FormatEditor from '@/components/FormatEditor';
import MixedScriptText from '@/components/MixedScriptText';
import { useReorder } from '@/components/use-reorder';
import type { DateTimeFormatItem } from '../shared/types';

interface FormatListProps {
  /** 格式列表（顺序即展示顺序）。 */
  formats: DateTimeFormatItem[];
  /** 保存（新增 / 修改）一条格式。 */
  onSave: (input: { id: string | null; name: string; pattern: string }) => Promise<void>;
  /** 删除一条格式。 */
  onDelete: (id: string) => Promise<void>;
  /** 重排后的新顺序（乐观更新：实现方**同步**更新界面，持久化自行处理）。 */
  onReorder: (orderedIds: string[]) => void | Promise<void>;
}

/**
 * 格式列表（设置视图内）。
 *
 * 契约约束 44~52：
 *
 * - 每项**两行**：第 1 行 = 名称 + **格式串**（等宽字体的行内代码样式）+
 *   删除；第 2 行 = **预览示例**（这一串渲染出来长什么样）。
 * - **编辑入口 = 名称 / 格式串本身**（点一下就进编辑态），MUST NOT 再摆一支
 *   铅笔图标（业界做法：单击即可编辑的值不需要单独的编辑图标）。
 * - 删除 MUST 为**行内确认**，MUST NOT 使用弹窗。
 * - 删除按钮**一直渲染**；只剩 1 条时禁用 + tooltip（保证至少保留 1 条）。
 * - 底部 MUST 有 `+` 按钮 → 在**末尾**新增一项并**直接进入编辑态**。
 * - MUST 支持拖动排序且顺序被持久化。
 */
export default function FormatList({
  formats,
  onSave,
  onDelete,
  onReorder,
}: FormatListProps): React.JSX.Element {
  /** 只剩 1 条时不可删 —— 列表至少要留 1 条（FR-019）。 */
  const canDelete = formats.length > 1;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ name: string; pattern: string } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  /**
   * 进入编辑态时**聚焦哪个输入框**。
   *
   * 点**名称**进编辑 → 聚焦名称；点**格式串**进编辑 → 聚焦格式串
   * （点哪改哪，省得进去再挪光标）。
   */
  const [editingFocus, setEditingFocus] = useState<'name' | 'pattern'>('name');

  const { orderedItems, draggingId, getHandleProps, getItemOffset } = useReorder(formats, (ids) => {
    void onReorder(ids);
  });

  const previews = useMemo(() => {
    const localZone = getLocalTimezoneId();
    const now = Date.now();
    const map = new Map<string, string | null>();
    for (const item of formats) {
      try {
        map.set(item.id, formatByPattern(now, localZone, item.pattern));
      } catch {
        map.set(item.id, null);
      }
    }
    return map;
  }, [formats]);

  const handleCreate = (): void => {
    setEditingFocus('name');
    setEditingId('__new__');
    setDraft({ name: '', pattern: 'YYYY-MM-DD HH:mm:ss' });
  };

  /** 进入编辑态（并记住要聚焦哪个输入框）。 */
  const openEditor = (id: string, focus: 'name' | 'pattern'): void => {
    setEditingFocus(focus);
    setEditingId(id);
    setDraft(null);
  };

  const handleSave = async (id: string | null, name: string, pattern: string): Promise<void> => {
    await onSave({ id, name, pattern });
    setEditingId(null);
    setDraft(null);
  };

  return (
    /*
     * 结构与主页的**时区卡片**完全一致：
     *
     * ```text
     * ┌──────────────────────────────┐
     * │ ⠿ ISO 8601  YYYY-MM-DD…  [✎] │  ← 行（divide-y 分隔 + 悬浮淡底色）
     * │   2026-12-21 19:19:36         │  ← 预览
     * │ ──────────────────────────── │
     * │ ⠿ US Date  MM/DD/YYYY…  [✎][×]│
     * │   2026-12-21 19:19:36         │
     * ├──────────────────────────────┤  ← border-t
     * │ [+ Add a format             ] │  ← 横跨整行的入口（虚线框）
     * └──────────────────────────────┘
     * ```
     *
     * 「添加」区与时区卡片里的「添加时区」入口是**同一个样式**
     * （`border-t` + `p-2` + 虚线 ghost 按钮 + `w-full`）。
     */
    <div className="flex flex-col">
      <div className="divide-y divide-border">
        {orderedItems.map((item) => (
          <div
            key={item.id}
            data-reorder-id={item.id}
            style={
              getItemOffset(item.id) !== 0
                ? { transform: `translateY(${getItemOffset(item.id)}px)` }
                : undefined
            }
            className={cn(
              // 行容器 —— 与**时区行**完全一致（`TimezoneRow`）：
              // `flex items-start gap-1 px-2 py-2` + 悬浮时一层淡背景。
              'relative',
              // ⚠️ **编辑态整行让位给编辑器**：行不再带 `px-2 py-2`，
              // 否则编辑带会被行缩进 8px、既铺不满整行，输入框也对不齐格式名。
              // 编辑器自带 `px-7 py-2`（对齐格式名的左边缘）。
              editingId !== item.id && 'flex items-start gap-1 px-2 py-2',
              draggingId === item.id
                ? // 「被拿起来」：浮起来（与时区清单一致）
                  'z-10 rounded-lg bg-accent shadow-lg ring-1 ring-inset ring-foreground/20 transition-none'
                : 'transition-[color,background-color,border-color,transform] duration-200 ease-out',
              draggingId !== item.id && draggingId !== null && 'opacity-55',
              draggingId === null && editingId !== item.id && 'hover:bg-accent/40',
            )}
          >
            {editingId === item.id ? (
              <FormatEditor
                initialName={draft?.name ?? item.name}
                initialPattern={draft?.pattern ?? item.pattern}
                autoFocus={editingFocus}
                onSave={(name, pattern) => handleSave(item.id, name, pattern)}
                onCancel={() => {
                  setEditingId(null);
                  setDraft(null);
                }}
              />
            ) : (
              <>
                <span
                  {...getHandleProps(item.id)}
                  className={cn(
                    getHandleProps(item.id).className,
                    'mt-0.5 flex h-6 w-4 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground/60 hover:text-muted-foreground',
                  )}
                  aria-label="Reorder format"
                >
                  <GripVertical className="h-4 w-4" aria-hidden="true" />
                </span>

                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  {/*
                   * 第 1 行 = **名称 + 格式串** + 操作按钮。
                   * 第 2 行 = **预览**（这一串渲染出来长什么样）。
                   *
                   * ⚠️ 早先这里是**三行**（名称 / 格式串 / 预览）+ 一个转弯箭头
                   * （`↳`）：格式串一长就把预览挤出可视区，箭头又要单独占一列。
                   * 现在**格式串并到名称那一行**、**预览独占第 2 行** ——
                   * 两行说完「这是什么格式」与「它长什么样」，箭头就多余了。
                   */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
                      {/*
                       * **名称 = 编辑入口**（点一下就进编辑态）。
                       *
                       * 业界做法：单击即可编辑的值**不需要单独的编辑图标**
                       * （Invoca inline editing 规范）—— 名字本身就是用户
                       * 想改的东西，让它可点，比在行尾放一支离得很远的铅笔
                       * 更直接（用户反馈：「设置页格式列表的编辑按钮感觉怪怪的」）。
                       *
                       * 悬停时加下划线 + tooltip「Click to edit」，
                       * 并且是真正的 `<button>` → 可 Tab 聚焦、Enter 可触发。
                       */}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            className="min-w-0 truncate text-left text-xs font-semibold text-card-foreground underline-offset-2 hover:underline focus-visible:underline"
                            onClick={() => openEditor(item.id, 'name')}
                          >
                            {item.name}
                          </button>
                        </TooltipTrigger>
                        <TooltipContent>Click to edit</TooltipContent>
                      </Tooltip>

                      {/*
                       * 格式串（行内代码样式）**也是编辑入口** —— 点它进编辑态
                       * 并聚焦格式串那一栏（点哪改哪）。
                       *
                       * ⚠️ 在**确认态**下 MUST NOT 渲染 —— 确认条比一整行还宽，
                       * 格式串会把**格式名**挤成「US…」。名字才是「删的是哪一条」
                       * 的关键信息。
                       */}
                      {deletingId === item.id ? null : (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              className="min-w-0 shrink truncate rounded bg-muted px-1 py-0.5 text-left font-mono text-[10px] text-card-foreground hover:bg-accent focus-visible:underline"
                              onClick={() => openEditor(item.id, 'pattern')}
                            >
                              <code className="font-mono">
                                <MixedScriptText text={item.pattern} />
                              </code>
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>Click to edit the format string</TooltipContent>
                        </Tooltip>
                      )}
                    </div>

                    {/*
                     * 操作区 —— 正常态是「[编辑][删除]」，确认态**原地替换**成
                     * 「Delete this format? + Delete + Cancel」。
                     *
                     * ⚠️ 确认态 MUST 与首页的**时区行一致**：确认条出现在**被点的
                     * 那一行**、**按钮原来的位置**，而不是掉到下一行 ——
                     * 同一个弹窗里两套确认方式，看着像两个产品（用户反馈：
                     * 「设置页的删除确认显示在下一行，与首页不一致，改为同一行」）。
                     */}
                    {deletingId === item.id ? (
                      <span className="flex shrink-0 items-center gap-1">
                        <span className="text-xs text-muted-foreground">Delete this format?</span>
                        <Button
                          type="button"
                          variant="destructive"
                          size="xs"
                          onClick={() => {
                            void onDelete(item.id);
                            setDeletingId(null);
                          }}
                        >
                          Delete
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => setDeletingId(null)}
                        >
                          Cancel
                        </Button>
                      </span>
                    ) : (
                      <span className="flex shrink-0 items-center gap-2">
                        {/*
                         * 删除 —— 垃圾桶图标，**排在最后**（最右），
                         * 与编辑之间留 8px：破坏性动作 MUST 离无害动作远一点
                         * （NN/g《Dangerous UX: Consequential Options Close to
                         * Benign Options》）。
                         *
                         * 按钮**一直渲染**；只剩 1 条时**禁用 + tooltip 说明**
                         * —— 布局永远稳定，也不留空位。
                         */}
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              className={cn(
                                'h-6 w-6 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive',
                                !canDelete &&
                                  'opacity-60 hover:bg-transparent hover:text-muted-foreground',
                              )}
                              aria-disabled={canDelete ? undefined : true}
                              aria-label={`Delete ${item.name}`}
                              onClick={() => {
                                if (!canDelete) {
                                  return;
                                }
                                setDeletingId(item.id);
                              }}
                            >
                              <Trash2 />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            {canDelete ? `Delete ${item.name}` : 'At least one format is kept'}
                          </TooltipContent>
                        </Tooltip>
                      </span>
                    )}
                  </div>

                  {/* 第 2 行 = 预览（两行结构不变） */}
                  <span className="truncate font-mono text-xs text-muted-foreground">
                    <MixedScriptText text={previews.get(item.id) ?? 'invalid format'} />
                  </span>
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      {editingId === '__new__' && draft ? (
        <div className="border-t border-border">
          <FormatEditor
            initialName={draft.name}
            initialPattern={draft.pattern}
            autoFocus="name"
            onSave={(name, pattern) => handleSave(null, name, pattern)}
            onCancel={() => {
              setEditingId(null);
              setDraft(null);
            }}
          />
        </div>
      ) : null}

      {/*
       * 「添加」入口 —— 与主页「添加时区」入口**完全同款**：
       * 虚线 ghost 按钮 + `w-full`（横跨整行）。
       */}
      <div className="border-t border-border p-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 w-full justify-start gap-2 border border-dashed border-input px-2 text-muted-foreground hover:bg-accent hover:text-foreground"
          onClick={handleCreate}
          aria-label="Add a date & time format"
        >
          <Plus className="h-4 w-4 shrink-0" />
          Add a format
        </Button>
      </div>
    </div>
  );
}
