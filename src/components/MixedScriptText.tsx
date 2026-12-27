import { useMemo } from 'react';

import { splitByScript } from '@/lib/mixed-script';

/**
 * **中英混排**的文本 —— 给汉字两侧留出余量。
 *
 * ## 为什么
 *
 * 汉字是**全角**的，字形**填满**字宽 → 两侧几乎没有留白；等宽字体里的
 * 英文则宽松得多。混排时汉字就像**贴着**英文记号，看着特别挤
 * （用户反馈：「写日期时间格式化字符串的时候，英文和中文显得特别挤」）。
 *
 * 实测（macOS / PingFang SC / 10px）：汉字两侧的视觉间隙只有 **0.07em**
 * （≈ 0.7px），英文记号之间却有整整 0.6em。
 *
 * ## 怎么解决
 *
 * 把文本按文字体系切开，汉字段**单独渲染**，给它们**两侧**加余量
 * （`padding-inline`）与**字内**间距（`letter-spacing`）。
 *
 * ⚠️ 只有**显示**的地方能这么干 —— `<input>` 里没法给单个字符加样式
 * （用户接受了这个限制）：格式串**输入框**里仍然是挤的。
 *
 * ⚠️ 用 `padding-inline`（而不是 `margin`）—— 内边距不改变行盒高度，
 * 不会把所在行撑高。
 */
interface MixedScriptTextProps {
  /** 要显示的文本。 */
  text: string;
  /** 外层元素的类名（字体、字号、颜色等照旧传给这里）。 */
  className?: string;
}

export default function MixedScriptText({
  text,
  className,
}: MixedScriptTextProps): React.JSX.Element {
  const runs = useMemo(() => splitByScript(text), [text]);

  return (
    <span className={className}>
      {runs.map((run, index) =>
        run.cjk ? (
          <span
            key={index}
            className="[letter-spacing:0.06em] [padding-inline:0.26em]"
            data-cjk="true"
          >
            {run.text}
          </span>
        ) : (
          <span key={index}>{run.text}</span>
        ),
      )}
    </span>
  );
}
