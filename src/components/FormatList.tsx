import { useMemo, useState } from 'react';
import { CornerDownRight, GripVertical, Pencil, Plus, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { formatByPattern, getLocalTimezoneId } from '../lib/format-parser';
import FormatEditor from '@/components/FormatEditor';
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
 * - 每项两行：第 1 行 = 名称 + 编辑 + 删除；第 2 行 = **等宽字体的行内代码样式**
 *   格式串，其下**再起一行**是预览示例，两行左侧用一个**跨两行的转弯箭头**（`↳`）
 *   把「写什么」与「长什么样」连起来。
 * - 删除 MUST 为**行内确认**，MUST NOT 使用弹窗。
 * - 列表**第 1 项 MUST NOT** 渲染删除按钮（保证至少保留 1 条）。
 * - 底部 MUST 有 `+` 按钮 → 在**末尾**新增一项并**直接进入编辑态**。
 * - MUST 支持拖动排序且顺序被持久化。
 */
export default function FormatList({
  formats,
  onSave,
  onDelete,
  onReorder,
}: FormatListProps): React.JSX.Element {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ name: string; pattern: string } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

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
    setEditingId('__new__');
    setDraft({ name: '', pattern: 'YYYY-MM-DD HH:mm:ss' });
  };

  const handleSave = async (id: string | null, name: string, pattern: string): Promise<void> => {
    await onSave({ id, name, pattern });
    setEditingId(null);
    setDraft(null);
  };

  return (
    <div className="flex flex-col gap-1">
      {/*
       * 格式项之间用**分隔线**区分（与时区清单一致：`divide-y`）。
       *
       * 分隔线画在**项的边框盒**上（`divide-y` 给第 2 项起加一条上边框），
       * 因此它跟着项一起被拖动 —— 拖动时分隔线始终贴着它上面那一项。
       */}
      <div className="divide-y divide-border">
        {orderedItems.map((item, index) => (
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
              'relative flex items-start gap-1 px-2 py-2',
              draggingId === item.id
                ? // 「被拿起来」：浮起来（与时区清单一致）
                  'z-10 rounded-lg bg-accent shadow-lg ring-1 ring-inset ring-foreground/20 transition-none'
                : 'transition-[color,background-color,border-color,transform] duration-200 ease-out',
              draggingId !== item.id && draggingId !== null && 'opacity-55',
              draggingId === null && 'hover:bg-accent/40',
            )}
          >
            {editingId === item.id ? (
              <FormatEditor
                initialName={draft?.name ?? item.name}
                initialPattern={draft?.pattern ?? item.pattern}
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

                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-card-foreground">
                      {item.name}
                    </span>

                    <span className="flex shrink-0 items-center gap-0.5">
                      {deletingId === item.id ? (
                        <>
                          <span className="mr-1 text-xs text-muted-foreground">
                            Delete this format?
                          </span>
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
                        </>
                      ) : (
                        <>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            className="h-6 w-6 shrink-0 text-muted-foreground/70"
                            aria-label={`Edit ${item.name}`}
                            onClick={() => {
                              setEditingId(item.id);
                              setDraft(null);
                            }}
                          >
                            <Pencil />
                          </Button>
                          {index === 0 ? null : (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              className="h-6 w-6 shrink-0 text-muted-foreground/70 hover:bg-destructive/10 hover:text-destructive"
                              aria-label={`Delete ${item.name}`}
                              onClick={() => setDeletingId(item.id)}
                            >
                              <X />
                            </Button>
                          )}
                        </>
                      )}
                    </span>
                  </div>

                  {/*
                   * 「格式串 → 示例」占**两行**（契约约束 45-a）：
                   *
                   * - 第 1 行 = 格式串（等宽的行内代码样式）
                   * - 第 2 行 = 实际渲染出来的示例
                   * - 两行**左侧**是一个**跨两行**的 `↳` 转弯箭头 —— 它从第 1 行
                   *   「拐下来」指向第 2 行，把「写什么」和「长什么样」的关系画出来。
                   *
                   * 早先是把两者并排放在一行、用一个 `→` 分隔，格式串一长就把示例
                   * 挤出可视区；而且 `→` 只是「下一个」的意思，看不出「这串会变成那样」。
                   */}
                  <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-1.5 text-xs">
                    <CornerDownRight
                      className="row-span-2 h-3.5 w-3.5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <code className="justify-self-start min-w-0 max-w-full truncate rounded bg-muted px-1 py-0.5 font-mono text-card-foreground">
                      {item.pattern}
                    </code>
                    <span className="min-w-0 truncate font-mono text-muted-foreground">
                      {previews.get(item.id) ?? 'invalid format'}
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      {editingId === '__new__' && draft ? (
        <FormatEditor
          initialName={draft.name}
          initialPattern={draft.pattern}
          onSave={(name, pattern) => handleSave(null, name, pattern)}
          onCancel={() => {
            setEditingId(null);
            setDraft(null);
          }}
        />
      ) : null}

      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8"
          onClick={handleCreate}
          aria-label="Add a date & time format"
        >
          <Plus className="h-4 w-4" />
          Add a format
        </Button>
      </div>
    </div>
  );
}
