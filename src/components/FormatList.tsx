import { useMemo, useState } from 'react';
import { ArrowRight, GripVertical, Pencil, Plus, X } from 'lucide-react';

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
  /** 重排后的新顺序。 */
  onReorder: (orderedIds: string[]) => Promise<void>;
}

/**
 * 格式列表（设置视图内）。
 *
 * 契约约束 44~52：
 *
 * - 每项两行：第 1 行 = 名称 + 编辑 + 删除；第 2 行 = **等宽字体的行内代码样式**
 *   格式串 →（**右箭头**）→ 预览。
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
            'relative',
            draggingId === item.id
              ? // 「被拿起来」：浮起来 + 左侧强调条（与时区清单一致）
                'z-10 rounded-lg bg-accent shadow-lg ring-1 ring-inset ring-foreground/20 before:absolute before:inset-y-1 before:left-0 before:w-0.5 before:rounded-full before:bg-primary before:content-[""] transition-none'
              : 'transition-[color,background-color,border-color,transform] duration-200 ease-out',
            draggingId !== null && draggingId !== item.id && 'opacity-55',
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
            <div className="flex flex-col gap-0.5 rounded-lg border border-transparent px-1 py-1 hover:border-border">
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1">
                  <span
                    {...getHandleProps(item.id)}
                    className={`${getHandleProps(item.id).className} flex h-6 w-4 shrink-0 items-center justify-center rounded text-muted-foreground/60`}
                    aria-label="Reorder format"
                  >
                    <GripVertical className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="truncate text-xs font-semibold">{item.name}</span>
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
                        className="h-6 w-6"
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
                          className="h-6 w-6"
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

              <div className="flex items-center gap-1 pl-5 text-xs text-muted-foreground">
                <code className="rounded bg-muted px-1 py-0.5 font-mono text-card-foreground">
                  {item.pattern}
                </code>
                <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate font-mono">
                  {previews.get(item.id) ?? 'invalid format'}
                </span>
              </div>
            </div>
          )}
        </div>
      ))}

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
