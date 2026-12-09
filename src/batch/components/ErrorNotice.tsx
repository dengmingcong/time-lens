import type { BatchError, BatchErrorKind } from '../../lib/jmespath-batch';

/**
 * 错误提示区。
 *
 * 契约：contracts/batch-conversion.md §7（错误提示文案契约）。
 *
 * 硬性约束：**MUST 内联呈现，MUST NOT 用 `alert()`** —— `alert()` 会阻塞页面
 * 并污染宿主页。
 *
 * 文案分两层：
 * - **标题**由本组件按 `BatchError.kind` 映射（短标签，指明问题类别）。
 * - **详情**是 `BatchError.message` —— 由纯逻辑层按同一套文案模板生成，
 *   MUST NOT 在此重复实现（避免两处文案漂移）。
 */

/** 按错误分类给出的中文短标签。 */
const ERROR_TITLES: Record<BatchErrorKind, string> = {
  'json-invalid': 'JSON 格式错误',
  'expression-invalid': '表达式语法错误',
  'expression-failed': '表达式执行失败',
  'input-too-large': '内容过大',
};

interface Props {
  /** 当前错误；为 `null` 时不渲染。 */
  error: BatchError | null;
}

export default function ErrorNotice({ error }: Props) {
  if (!error) {
    return null;
  }

  return (
    <div className="tl-batch-error-box" role="alert">
      <p className="tl-batch-error-title">{ERROR_TITLES[error.kind]}</p>
      <p className="tl-batch-error-detail">{error.message}</p>
    </div>
  );
}
