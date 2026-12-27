import { useEffect, useMemo, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import FormatTokenHelp from '@/components/FormatTokenHelp';
import MixedScriptText from '@/components/MixedScriptText';
import { formatByPattern, getLocalTimezoneId } from '../lib/format-parser';

interface FormatEditorProps {
  /** 编辑前的名称。 */
  initialName: string;
  /** 编辑前的格式串。 */
  initialPattern: string;
  /**
   * 打开时**聚焦哪个输入框**（点名称进编辑 → 名称；点格式串进编辑 → 格式串）。
   *
   * 不传 = 不自动聚焦（用户想「看一眼」时不抢焦点）。
   */
  autoFocus?: 'name' | 'pattern';
  /** 保存（校验失败时 MUST 抛错，由本组件转成英文内联提示）。 */
  onSave: (name: string, pattern: string) => Promise<void> | void;
  /** 取消 —— MUST 回到修改前的内容。 */
  onCancel: () => void;
}

/**
 * 格式项的**原地编辑态**（FR-021 / 契约约束 48）。
 *
 * - 名称输入框 + 格式串输入框 + **实时预览** + `Save` + `Cancel`。
 * - 实时预览 MUST 随格式串输入**即时更新**（FR-022）。
 * - 保存前 MUST 校验名称非空且格式串可解析；失败时给出英文内联提示。
 * - MUST NOT 改变该项在列表中的位置（FR-021）。
 * - ⚠️ 编辑带**只有两行**（第 1 行两个输入框，第 2 行预览 + 按钮）——
 *   展开编辑时清单 MUST NOT 「跳」一下（契约约束 48-b）。
 */
export default function FormatEditor({
  initialName,
  initialPattern,
  autoFocus,
  onSave,
  onCancel,
}: FormatEditorProps): React.JSX.Element {
  const [name, setName] = useState(initialName);
  const [pattern, setPattern] = useState(initialPattern);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const patternRef = useRef<HTMLInputElement>(null);

  // 聚焦「点进来的那个字段」—— 点哪改哪
  useEffect(() => {
    const target = autoFocus === 'pattern' ? patternRef.current : nameRef.current;
    if (!autoFocus) {
      return;
    }
    target?.focus();
  }, [autoFocus]);

  const preview = useMemo(() => {
    if (!pattern.trim()) {
      return null;
    }
    try {
      return formatByPattern(Date.now(), getLocalTimezoneId(), pattern.trim());
    } catch {
      return null;
    }
  }, [pattern]);

  /**
   * 从帮助浮窗里挑一个常用整串 → **同时换掉名字与格式串**。
   *
   * 用户反馈：「点击 COMMON FORMATS 下的某一项后，同时替换名字和格式字符串」。
   *
   * ⚠️ 名字**一起换**：那些整串都自带一个现成的名字（`ISO 8601` / `US date` …），
   * 用户点它多半就是想要这一整套 —— 名字留着旧的、只换格式串，反而会得到
   * 「叫 A 的格式其实是 B」这种自相矛盾的一条。
   *
   * 挑完把焦点还回格式串输入框：用户接着就能改（不必再点一次）。
   */
  const handlePickPattern = (next: string, label: string): void => {
    setName(label);
    setPattern(next);
    window.setTimeout(() => patternRef.current?.focus(), 0);
  };

  const handleSave = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await onSave(name, pattern);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this format.');
    } finally {
      setBusy(false);
    }
  };

  return (
    /*
     * 编辑态 = **紧贴卡片边缘的一条带**（不是卡片里再浮一个盒子）。
     *
     * 清单的行是「贴边」的（行自带 `px-2 py-2`，卡片没有内边距），
     * 编辑态若是一个带圆角和边框的面板，就会变成「盒子里再套一个盒子」，
     * 和周围的扁平行完全不像一套东西。
     *
     * 所以这里用一条**满宽的浅色带**：
     * - 上下由清单的分隔线界定；
     * - 左侧 `px-7`（28px）让输入框与**格式名**左对齐（行首手柄 16px + 间距 4px + 行内边距 8px）。
     *
     * ⚠️ 带子**只有两行**（与列表项一样）：
     * 第 1 行 = 名称输入框 + 格式串输入框，第 2 行 = 预览 + `Cancel` / `Save`。
     * 三行的话，这条带比清单的一行高出一大截，展开编辑时清单会「跳」一下。
     */
    <div className="flex flex-col gap-1 bg-muted/30 px-7 py-2">
      <div className="flex items-center gap-2">
        {/*
         * ⚠️ 两个输入框的文字 MUST 用 **12px**（`text-xs`）——
         * 与主页的转换输入框同一档（契约 §2.2 的「正文 12px · 输入值」）。
         * 14px 的名称与格式串在 32px 高的框里偏大，抢了预览的戏
         * （用户反馈：「编辑格式的输入框字体也需要减小」）。
         *
         * ⚠️ **名称框固定 84px**（用户反馈：「名字输入框占用的宽度减小，
         * 增加格式字符串输入框的宽度」）→ 格式串框吃掉剩下的全部宽度。
         * 名称只是个标签（短），格式串才是要盯着改的长串。
         */}
        <Input
          ref={nameRef}
          value={name}
          placeholder="Name"
          aria-label="Format name"
          className="h-8 w-[84px] shrink-0 text-xs"
          onChange={(event) => setName(event.target.value)}
        />
        {/*
         * 格式串输入框 —— 外包一层 `relative`，让「帮助」按钮能**待在框里**
         * （与转换输入框里的刷新键同款：它作用于**这个**输入框，契约约束 50-c）。
         * 输入框留出 `pr-8`：文字 MUST NOT 跑到按钮底下。
         */}
        <div className="relative flex min-w-0 flex-1">
          <Input
            ref={patternRef}
            value={pattern}
            placeholder="YYYY-MM-DD HH:mm:ss"
            aria-label="Format string"
            spellCheck={false}
            autoComplete="off"
            className="h-8 w-full pr-8 font-mono text-xs"
            onChange={(event) => setPattern(event.target.value)}
          />
          <FormatTokenHelp onPick={handlePickPattern} />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        {/*
         * 预览 —— **不写「Preview」这个字**（用户反馈：「编辑日期时间格式串时，去掉
         * preview 这个单词。因为加上它的话，有可能会让预览的这个时间字符串超长，
         * 去掉它可以显示更多的预览」）。
         *
         * ⚠️ 读屏用户仍需要知道这是什么 → 用 `sr-only`（**不占位**）留一个标签；
         * 悬停时也有 `title`（能看全被截断的那一段）。
         */}
        <span className="flex min-w-0 items-baseline gap-1 text-xs text-muted-foreground">
          <span className="sr-only">Preview:</span>
          <span
            className="truncate font-mono text-foreground"
            title={preview === null ? undefined : preview}
          >
            {preview === null ? (
              <span className="italic">invalid format</span>
            ) : (
              <MixedScriptText text={preview} />
            )}
          </span>
        </span>

        <div className="flex shrink-0 items-center gap-1">
          <Button type="button" variant="ghost" size="xs" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" size="xs" disabled={busy} onClick={() => void handleSave()}>
            Save
          </Button>
        </div>
      </div>

      {error ? (
        <Alert variant="destructive" className="px-2 py-1">
          <AlertDescription className="text-xs">{error}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
