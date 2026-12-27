import { useMemo, useState } from 'react';
import { CircleHelp, ExternalLink } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import MixedScriptText from '@/components/MixedScriptText';
import { formatByPattern, getLocalTimezoneId } from '../lib/format-parser';
import {
  FORMAT_PATTERN_EXAMPLES,
  FORMAT_QUICK_TOKEN_IDS,
  FORMAT_TOKEN_DOCS,
  FORMAT_TOKEN_FOOTNOTE,
} from '../lib/format-tokens';

interface FormatTokenHelpProps {
  /**
   * 选一个常用整串 → **同时**写进名称输入框与格式串输入框。
   *
   * @param pattern 常用整串（格式串）
   * @param label 这条整串的现成名字（一起写进名称输入框）
   */
  onPick: (pattern: string, label: string) => void;
}

/**
 * 「格式串怎么写」帮助 —— 入口是**格式串输入框内部**的一个问号图标，
 * 点开是一张**浮窗**：上半部分**记号表**（记号 | 作用 | 示例），
 * 下半部分**常用整串**（点一下**同时**换掉名字与格式串）。
 *
 * ## 为什么入口放在输入框**里面**
 *
 * 它作用于**这一个输入框**（记的是这个输入框能写什么）—— 与转换输入框里的
 * 刷新键同款（契约约束 50-c）：并排着放，它就成了另一个控件。
 *
 * ## 为什么用 Popover 而不是自绘浮层
 *
 * - 这张面板要**跑出格式列表的卡片**（卡片 `overflow-hidden`，面板会被裁掉）；
 *   Radix 的 `Popover` 用 portal 挂在 `document.body` → 卡片裁不到它。
 * - 面板**很高**（19 个记号 + 7 条常用整串）→ 必须**有界滚动**：
 *   `--radix-popover-content-available-height` 就是「按当前朝向还剩多少空间」，
 *   面板高度封顶在这个值内、内容自己滚；空间不够时 Radix 自动**向上翻**。
 * - 面板 MUST NOT 撑高文档（契约约束 5）：画布 `overflow-hidden` → 它是
 *   Radix 的**裁剪祖先** → 面板永远落在画布之内。
 *
 * ⚠️ 与「时区选择面板」不同 —— 那张面板 MUST 与触发器**同宽**、MUST NOT 超出
 * 画布，所以它自绘（契约约束 31 / 34-f）；这里是**说明书**，宽度自由。
 */
export default function FormatTokenHelp({ onPick }: FormatTokenHelpProps): React.JSX.Element {
  const [open, setOpen] = useState(false);

  /**
   * 常用整串的**预览** —— 与编辑带的实时预览同一套（本地时区 + 当前时刻）。
   *
   * 每次打开时重算：面板开着的时候时间也该是「打开那一刻」的。
   */
  const examples = useMemo(() => {
    const now = Date.now();
    const timezoneId = getLocalTimezoneId();
    return FORMAT_PATTERN_EXAMPLES.map((example) => ({
      ...example,
      preview: formatByPattern(now, timezoneId, example.pattern),
    }));
  }, [open]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label="Show format tokens and examples"
          title="Show format tokens and examples"
        >
          <CircleHelp />
        </Button>
      </PopoverTrigger>

      {/*
       * 面板**右对齐到卡片右边缘**（`alignOffset` 32 = 编辑带的 `px-7` 28px
       * + 按钮的 `right-1` 4px）—— 否则面板会从输入框右端缩进 32px，
       * 右边留出一条空档，看着没贴住卡片。
       *
       * 面板高度由 Radix 按「画布下边缘」算出（画布是裁剪祖先）→ 永远落在
       * 画布之内，MUST NOT 撑高文档（契约约束 5）。
       */}
      <PopoverContent
        side="bottom"
        align="end"
        alignOffset={-32}
        collisionPadding={8}
        className="w-[340px] p-0"
      >
        {/*
         * 高度封顶在「按当前朝向还剩多少空间」——
         * Radix 算出的 `--radix-popover-content-available-height`
         * （参考元素到**裁剪祖先**画布下边缘之间的空间），内容自己滚；
         * 空间不够时 Radix 自动**向上翻**。
         */}
        <div className="max-h-[var(--radix-popover-content-available-height)] overflow-y-auto">
          {/* 记号表 —— 「这个记号是干什么的」 */}
          <div className="p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Tokens
              </p>
              {/*
               * **完整参考页**的链接（用户反馈：「给一个链接，点击链接跳转到页面
               * 打开包含所有格式化 token 的页面」）。
               *
               * ⚠️ 用 `<a target="_blank">` —— 不需要任何权限，也不需要
               * `chrome.tabs`（那是**读**标签页才要的）。新标签页会拿走焦点 →
               * 弹窗随之关闭（这正是契约里的弹窗销毁模型）。
               *
               * ⚠️ 相对路径 `tabs/tokens.html` —— 弹窗在
               * `chrome-extension://<id>/popup.html`，相对路径正好落在
               * `chrome-extension://<id>/tabs/tokens.html`（Plasmo 的标签页
               * 约定：`src/tabs/tokens.tsx` → `tabs/tokens.html`）。
               *
               * ⚠️ 它 MUST **一眼看得见**（用户反馈：「『View all tokens』要更明显
               * 一点」）—— 早先那版是 11px 的灰色文字链接，夹在标题旁边几乎注意不到。
               * 现在它是一个**带边框的胶囊按钮**：12px 粗体 + 外链图标 + 反色底。
               */}
              <a
                href="tabs/tokens.html"
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs font-medium text-foreground shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                View all tokens
              </a>
            </div>
            <table className="mt-1.5 w-full text-left text-[11px]">
              <thead>
                <tr className="text-muted-foreground">
                  <th scope="col" className="w-[54px] pb-1 pr-2 font-medium">
                    Token
                  </th>
                  <th scope="col" className="pb-1 font-medium">
                    What it does
                  </th>
                  <th scope="col" className="w-[58px] pb-1 text-right font-medium">
                    Example
                  </th>
                </tr>
              </thead>
              <tbody>
                {/*
                 * ⚠️ 这里只列**速查**（最常用的那些）—— 浮窗只有 340px 宽，列全 30 条
                 * 会让人一路滚。**完整清单**在「View all tokens」页（用户反馈：
                 * 「view all tokens 页展示的内容和下拉框的内容一致」→ 两处分工）。
                 */}
                {FORMAT_TOKEN_DOCS.filter((doc) => FORMAT_QUICK_TOKEN_IDS.includes(doc.token)).map(
                  (doc) => (
                    <tr key={doc.token} className="border-t border-border/60">
                      <td className="py-1 pr-2 align-top">
                        <code className="rounded bg-muted px-1 font-mono text-[10px] text-foreground">
                          {doc.token}
                        </code>
                      </td>
                      <td className="py-1 align-top text-muted-foreground">{doc.meaning}</td>
                      <td className="py-1 align-top text-right font-mono text-muted-foreground/80">
                        {doc.example}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
            <p className="mt-2 text-[11px] leading-snug text-muted-foreground/80">
              {FORMAT_TOKEN_FOOTNOTE}
            </p>
          </div>

          {/* 常用整串 —— 点一下**同时**换掉名字与格式串 */}
          <div className="border-t border-border p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Common formats
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground/80">
              Click one to replace the name and the format string.
            </p>
            <div className="mt-1.5 flex flex-col gap-0.5">
              {examples.map((example) => (
                <button
                  key={example.pattern}
                  type="button"
                  className="flex items-center justify-between gap-2 rounded-md px-1.5 py-1 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => {
                    onPick(example.pattern, example.label);
                    setOpen(false);
                  }}
                >
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-foreground">
                      {example.label}
                    </span>
                    <code className="block truncate font-mono text-[10px] text-muted-foreground">
                      <MixedScriptText text={example.pattern} />
                    </code>
                  </span>
                  <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground/80">
                    {example.preview}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
