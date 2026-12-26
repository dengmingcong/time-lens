/**
 * **中英混排**的切分 —— 纯逻辑，无 React 依赖，可直接单测。
 *
 * ## 为什么需要它
 *
 * 汉字是**全角**的：一个汉字占一个字宽，而且字形**填满**这个字宽 →
 * 两侧**几乎没有留白**。等宽字体里的英文（Menlo 12px：每个字符 0.6em）
 * 则宽松得多。
 *
 * 实测（macOS，PingFang SC）：`YYYY年MM月DD日 HH:mm:ss` 里，
 * 「年月日」两侧的**视觉间隙只有 0.07em**（10px 字号下 ≈ 0.7px），
 * 而英文记号之间是整整一个字符宽 —— 混排时汉字就像**贴着**英文记号，
 * 看着特别挤（用户反馈：「写日期时间格式化字符串的时候，英文和中文显得
 * 特别挤」）。
 *
 * ## 怎么解决
 *
 * 把文本按**文字体系**切成若干段，汉字段**单独渲染**并给两侧留出余量
 * （见 `components/MixedScriptText.tsx`）。
 *
 * ⚠️ 只有**显示**的地方能这么干 —— `<input>` 里没法给单个字符加样式
 * （用户接受了这个限制）。
 */

/** 一段文字：连续的同一文字体系。 */
export interface ScriptRun {
  /** 这段的文字。 */
  text: string;
  /** 是不是**汉字**段。 */
  cjk: boolean;
}

/**
 * 汉字（含中文标点与全角符号）的判定。
 *
 * - `U+3000–U+303F` —— CJK 符号与标点（、。《》「」……）
 * - `U+3400–U+4DBF` —— 扩展 A
 * - `U+4E00–U+9FFF` —— 基本区（常用汉字）
 * - `U+F900–U+FAFF` —— 兼容表意文字
 * - `U+FF01–U+FF60` / `U+FFE0–U+FFE6` —— 全角形式（！？（）等）
 *
 * ⚠️ 不含**半角**假名（`U+FF61–U+FF9F`）—— 那是日文的，不该按汉字处理。
 *
 * ⚠️ 用**转义序列**写，不用字面量 —— 字面量里含表意空格（`U+3000`），
 * ESLint 的 `no-irregular-whitespace` 会报错。
 */
const CJK_PATTERN =
  /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF01-\uFF60\uFFE0-\uFFE6]/;

/** 这一段是不是汉字。 */
export function isCjkCharacter(character: string): boolean {
  return CJK_PATTERN.test(character);
}

/**
 * 把文本切成「汉字段 / 非汉字段」的序列。
 *
 * 相邻的同类字符会合成一段（`年月日` 是一段，不是三段）——
 * 渲染时整段一起加余量，段与段之间的接缝才不会露出来。
 *
 * @returns 至少一段（空文本返回一段空串）
 */
export function splitByScript(text: string): ScriptRun[] {
  if (text === '') {
    return [{ text: '', cjk: false }];
  }

  const runs: ScriptRun[] = [];
  for (const character of text) {
    const cjk = isCjkCharacter(character);
    const last = runs[runs.length - 1];
    if (last && last.cjk === cjk) {
      last.text += character;
      continue;
    }
    runs.push({ text: character, cjk });
  }
  return runs;
}
