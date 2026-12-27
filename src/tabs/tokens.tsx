import '../style.css';

import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';

import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { formatByPattern, getLocalTimezoneId } from '../lib/format-parser';
import {
  FORMAT_PATTERN_EXAMPLES,
  FORMAT_TOKEN_DOCS,
  FORMAT_TOKEN_FOOTNOTE,
  FORMAT_TOKEN_GROUPS,
} from '../lib/format-tokens';

/**
 * 格式记号**完整参考**页（Plasmo 标签页约定：`src/tabs/tokens.tsx` →
 * `tabs/tokens.html`）。
 *
 * ## 为什么要有这一页
 *
 * 帮助浮窗里也有记号表，但它只有 **340px 宽**、字号 11px，而且只列**最常用**的
 * 那些 —— 它是**速查表**。用户反馈：「view all tokens 页展示的内容和下拉框的
 * 内容一致，那就没有必要做 view all tokens 了，view all tokens 应该展示语言支持的
 * **所有的** token，现在还不全。」
 *
 * → 两处**分工**：浮窗 = 速查（常用）；本页 = **全量**（引擎认得的**每一个**记号，
 * 按用途分组）。
 *
 * ## 与浮窗的关系
 *
 * - 记号数据**只有一份**（`lib/format-tokens.ts`）—— 浮窗与本页共用，
 *   MUST NOT 各抄一份（否则引擎与说明书会漂移）。
 * - 本页列的是**全部**记号（`FORMAT_TOKEN_DOCS`），浮窗列的是其中的**速查子集**
 *   （`FORMAT_QUICK_TOKEN_IDS`）。
 */

/** 复制反馈的持续时长（毫秒）。 */
const COPY_FEEDBACK_MS = 1500;

export default function FormatTokensPage(): React.JSX.Element {
  /**
   * 常用整串的**预览** —— 与浮窗里同一套（本地时区 + 当前时刻）。
   *
   * 打开页面时算一次即可（页面是静态的参考页，不需要跟着秒走）。
   */
  const examples = useMemo(() => {
    const now = Date.now();
    const timezoneId = getLocalTimezoneId();
    return FORMAT_PATTERN_EXAMPLES.map((example) => ({
      ...example,
      preview: formatByPattern(now, timezoneId, example.pattern),
    }));
  }, []);

  /** 刚复制完的整串（用于「Copied」反馈）。 */
  const [copied, setCopied] = useState<string | null>(null);

  /**
   * 点一条常用整串 → **复制**格式串。
   *
   * ⚠️ 页面上没法「填进输入框」（弹窗早就关了）→ 复制到剪贴板，用户再粘回去。
   *
   * ⚠️ 用 `navigator.clipboard`（不需要 `clipboardWrite` 权限 —— 那是**内容脚本**
   * 才需要的；扩展页面里它本来就可用）。
   */
  const copyPattern = async (pattern: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(pattern);
      setCopied(pattern);
      window.setTimeout(
        () => setCopied((current) => (current === pattern ? null : current)),
        COPY_FEEDBACK_MS,
      );
    } catch {
      // 复制失败（例如页面不在前台）→ 静默忽略，用户还能手动选中复制
      setCopied(null);
    }
  };

  return (
    /*
     * 整页铺满：**外层**负责底色与高度（`min-h-screen` + `bg-muted`），
     * **内层**才限宽居中。
     *
     * ⚠️ 早先是一层 `mx-auto max-w-4xl bg-muted` → 限宽的那层**同时**负责底色
     * → 视口比它宽的地方露出 `body` 的白底 → 看着像「页面只占了左边一部分」
     * （用户反馈）。拆成两层后，底色铺满整个视口。
     *
     * ⚠️ 页面能滚了 —— 早先 `body { max-height: 560px; overflow: hidden }`
     * 是**弹窗专属**规则却被标签页继承（那两条规则已移进 `src/popup.css`），
     * 超出 560px 的内容被裁掉且滚不动（用户反馈：「并且无法滚动」）。
     */
    <div className="min-h-screen bg-muted text-foreground">
      <div className="mx-auto flex max-w-4xl flex-col gap-4 p-6">
        <header className="flex flex-col gap-1">
          <h1 className="text-lg font-semibold">Time Lens — Format tokens</h1>
          <p className="text-sm text-muted-foreground">
            Every token a date &amp; time format string understands — all {FORMAT_TOKEN_DOCS.length}{' '}
            of them, grouped by what they show. Write them in the format string box in Settings.
          </p>
          <p className="text-xs text-muted-foreground">
            Click a common format below to copy it — then paste it into the format string box.
          </p>
        </header>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Tokens</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            {FORMAT_TOKEN_GROUPS.map((group) => {
              const docs = FORMAT_TOKEN_DOCS.filter((doc) => doc.group === group.id);
              if (docs.length === 0) {
                return null;
              }
              return (
                <section key={group.id} className="flex flex-col gap-1">
                  <div className="flex flex-col gap-0.5">
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-foreground">
                      {group.title}
                    </h2>
                    <p className="text-xs text-muted-foreground/80">{group.note}</p>
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="text-muted-foreground">
                        <th scope="col" className="w-[80px] pb-1 pr-3 font-medium">
                          Token
                        </th>
                        <th scope="col" className="pb-1 font-medium">
                          What it does
                        </th>
                        <th scope="col" className="w-[90px] pb-1 text-right font-medium">
                          Example
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {docs.map((doc) => (
                        <tr key={doc.token} className="border-t border-border/60">
                          <td className="py-1.5 pr-3 align-top">
                            <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground">
                              {doc.token}
                            </code>
                          </td>
                          <td className="py-1.5 align-top text-muted-foreground">{doc.meaning}</td>
                          <td className="py-1.5 align-top text-right font-mono text-muted-foreground/80">
                            {doc.example}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              );
            })}
            <p className="text-xs leading-relaxed text-muted-foreground/80">
              {FORMAT_TOKEN_FOOTNOTE}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Common formats</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-0.5">
              {examples.map((example) => (
                <button
                  key={example.pattern}
                  type="button"
                  className="flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={`Copy the format string ${example.pattern}`}
                  onClick={() => void copyPattern(example.pattern)}
                >
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-foreground">
                      {example.label}
                    </span>
                    <code className="block truncate font-mono text-[11px] text-muted-foreground">
                      {example.pattern}
                    </code>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-[11px] tabular-nums text-muted-foreground/80">
                      {example.preview}
                    </span>
                    {copied === example.pattern ? (
                      <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="h-4 w-4 text-muted-foreground/60" />
                    )}
                  </span>
                </button>
              ))}
            </div>
            {copied ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Copied — paste it into the format string.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
