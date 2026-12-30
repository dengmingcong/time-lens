/**
 * 从 JSON 中提取时间戳 —— **纯逻辑模块**（无 DOM 依赖、无 `chrome.*` 调用）。
 *
 * 契约：specs/005-brand-refresh/contracts/json-page.md §3；决策依据：research.md D7。
 *
 * 分层约束（plan.md「关键分层约束」）：
 * - 本文件 MUST NOT 依赖 `chrome.*` 或 DOM —— 它落在 `src/lib/**` 纯逻辑层，
 *   可在 Vitest 中独立单测。
 * - JMESPath 库 MUST NOT 进入 `dist/content.js` —— 由「独立 HTML 入口」的构建
 *   隔离天然保证（contracts/manifest-v2.md §3）。
 *
 * ⚠️ **本模块的查询引擎是 JMESPath，MUST NOT 换成别的查询语言**
 * （章程「附加约束 · 功能边界」/ FR-057 / J10）。
 *
 * 五条关键约束：
 *
 * 1. **永不抛异常**：所有失败路径都以 `{ ok: false, error }` 返回 —— 库返回的是
 *    英文错误消息，MUST NOT 直接暴露给用户，必须映射为可读的英文提示。
 * 2. **`null` 与 `[]` 必须可区分**（FR-006）：前者是「路径不存在」（not-found），
 *    后者是「路径存在但无元素」（empty）。
 * 3. **数值区间判定 ≠ 字符串长度判定**：从 JSON 里提取拿到的是 JSON **数值**（已丢失
 *    原始字面量形态），MUST 按数值区间判定位数，MUST NOT 复用 `parseTimestamp`。
 * 4. **区间判定单点定义**：复用 `isWithinTimestampRange`，MUST NOT 复制比较逻辑。
 * 5. **标量与数组走同一条管线**（FR-010）：标量包成单元素数组，不写两套分支。
 */

import { search, validate } from '@jmespath-community/jmespath';
import { isWithinTimestampRange } from './timestamp';

/** 表达式求值的结果形态。 */
export type ExtractOutcome = 'matched' | 'empty' | 'not-found';

/** 提取结果。 */
export interface ExtractResult {
  /** 提取出的数字（仅保留 number 类型）。 */
  values: number[];
  /** 被跳过的条目数量（非数字类型）。 */
  skippedCount: number;
  /** 结果形态。 */
  outcome: ExtractOutcome;
}

/** 提取过程的错误分类。 */
export type ExtractErrorKind =
  'json-invalid' | 'expression-invalid' | 'expression-failed' | 'input-too-large';

/** 提取过程的错误。 */
export interface ExtractError {
  kind: ExtractErrorKind;
  /** 面向用户的英文提示。 */
  message: string;
  /** 出错位置（JSON 解析错误时为字符位置，其余为 undefined）。 */
  position?: number;
}

/** 粘贴内容的体积上限（UTF-16 码元）。 */
export const MAX_PASTE_LENGTH = 5 * 1024 * 1024;

/**
 * 表达式求值的资源限制（contracts/json-page.md §3）。
 *
 * - `maxNodes`：限制**表达式 AST 节点数**，防复杂表达式。
 * - `maxOutputSize`：限制**投影输出的元素个数**，防超大结果集。
 * - `timeoutMs`：限制求值耗时。
 * - `maxDepth`：非负整数即可（负值会让库抛 `RangeError`）。
 */
const SEARCH_LIMITS = {
  maxDepth: 32,
  maxNodes: 512,
  maxOutputSize: 5000,
  timeoutMs: 500,
} as const;

/** 10 位秒级数值的下界（`1e9`）。 */
const SECONDS_LOWER = 1e9;
/** 10 位秒级数值的上界（`1e10`，不含）。 */
const SECONDS_UPPER = 1e10;
/** 13 位毫秒级数值的下界（`1e12`）。 */
const MILLIS_LOWER = 1e12;
/** 13 位毫秒级数值的上界（`1e13`，不含）。 */
const MILLIS_UPPER = 1e13;

/* ------------------------------------------------------------------ *
 * 错误文案映射
 * ------------------------------------------------------------------ */

/**
 * 从 V8 的 `SyntaxError` 消息中取出字符位置。
 *
 * 实测 V8 的消息形如 `... in JSON at position 7 (line 1 column 8)`；
 * 但 `Unexpected token 'o', "not json" is not valid JSON` 这类消息**不带**位置。
 * 此时按「出错 token 在原文中的首次出现位置」兜底估算 —— 定位到的是解析失败
 * 处的那个字符附近，足以定位问题；实在取不到则返回 `undefined`。
 */
function extractJsonErrorPosition(message: string, text: string): number | undefined {
  const explicit = /position (\d+)/.exec(message);
  if (explicit) {
    return Number(explicit[1]);
  }

  const token = /Unexpected token '(.)'/.exec(message);
  if (token) {
    const index = text.indexOf(token[1] ?? '');
    if (index >= 0) {
      return index;
    }
  }

  return undefined;
}

/** 把库的英文执行错误映射为可读的英文原因（contracts/json-page.md §3）。 */
function describeSearchFailure(message: string): string {
  if (/node count/i.test(message)) {
    return 'The expression is too complex. Simplify it and try again.';
  }
  if (/output size/i.test(message)) {
    return 'Too many results (up to 5000). Narrow down the match.';
  }
  if (/timed out/i.test(message)) {
    return 'The expression timed out. Simplify it and try again.';
  }
  return 'Check the expression and try again.';
}

/* ------------------------------------------------------------------ *
 * 公开 API
 * ------------------------------------------------------------------ */

/**
 * 解析粘贴的 JSON 文本。
 *
 * 失败时返回错误（**不抛异常**）。
 */
export function parseJsonInput(
  text: string,
): { ok: true; data: unknown } | { ok: false; error: ExtractError } {
  if (text.length > MAX_PASTE_LENGTH) {
    return {
      ok: false,
      error: {
        kind: 'input-too-large',
        message: 'The pasted content is too large (limit 5 MB). Trim it and try again.',
      },
    };
  }

  try {
    return { ok: true, data: JSON.parse(text) as unknown };
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    const position = extractJsonErrorPosition(reason, text);
    const positionText = position === undefined ? '' : ` (position ${position})`;

    return {
      ok: false,
      error: {
        kind: 'json-invalid',
        message: `JSON parse failed: ${reason}${positionText}`,
        ...(position === undefined ? {} : { position }),
      },
    };
  }
}

/**
 * 把表达式的求值结果归一化为「值数组 + 形态」。
 *
 * - `null` → not-found（路径不存在）
 * - `[]` → empty（路径存在但无元素）
 * - 标量 → matched（包成单元素数组）
 * - 数组 → matched（逐项处理，非数字类型跳过并计数）
 */
function normalizeSearchResult(result: unknown): ExtractResult {
  if (result === null) {
    return { values: [], skippedCount: 0, outcome: 'not-found' };
  }

  if (Array.isArray(result)) {
    if (result.length === 0) {
      return { values: [], skippedCount: 0, outcome: 'empty' };
    }

    const values: number[] = [];
    let skippedCount = 0;
    for (const item of result) {
      if (typeof item === 'number') {
        values.push(item);
      } else {
        skippedCount += 1;
      }
    }
    return { values, skippedCount, outcome: 'matched' };
  }

  // 标量：数字保留，其余（对象 / 字符串 / 布尔）跳过并计数
  if (typeof result === 'number') {
    return { values: [result], skippedCount: 0, outcome: 'matched' };
  }
  return { values: [], skippedCount: 1, outcome: 'matched' };
}

/**
 * 用 JMESPath 表达式求出**原始**匹配结果（**不做**任何数字过滤）。
 *
 * ## 为什么要有它
 *
 * 提取页的**卡片化**需要知道「匹配到的到底是什么形状」：
 *
 * - `events[*].time` → `[{…}, {…}]`（标量数组）—— 每个元素是一个时间戳；
 * - `events[*].{type: type, time: time}` → `[{type, time}, …]`（**投影对象**）——
 *   每个元素里既有**上下文字段**（`type`）也有**时间戳字段**（`time`）。
 *
 * `extractTimestamps()` 只保留**数字**，投影对象会被整条丢掉 → 卡片化拿不到它。
 *
 * ## 硬性约束
 *
 * 1. **查询语法、错误分类、资源限制一字不动** —— 它与 `extractTimestamps()`
 *    共用同一段校验 / 求值 / 错误映射（下面的 `extractTimestamps()` 委托给它），
 *    因此**只有一处** `search()` 调用点、一套限额、一套错误文案。
 * 2. **永不抛异常** —— 与同文件的其它入口一致。
 */
export function extractRawResult(
  data: unknown,
  expression: string,
): { ok: true; value: unknown } | { ok: false; error: ExtractError } {
  // 1) 语法预检（不抛异常）—— 语法错误 MUST NOT 与执行错误混淆
  const validation = validate(expression);
  if (!validation.valid) {
    return {
      ok: false,
      error: {
        kind: 'expression-invalid',
        message: `JMESPath syntax error: ${validation.error ?? 'the expression could not be parsed'}`,
      },
    };
  }

  // 2) 求值（带资源限制）
  let result: unknown;
  try {
    result = search(data, expression, { ...SEARCH_LIMITS });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    return {
      ok: false,
      error: {
        kind: 'expression-failed',
        message: `Expression failed: ${describeSearchFailure(reason)}`,
      },
    };
  }

  return { ok: true, value: result };
}

/**
 * 用 JMESPath 表达式从 JSON 数据中提取时间戳候选值。
 *
 * 失败时返回错误（**不抛异常**）。
 */
export function extractTimestamps(
  data: unknown,
  expression: string,
): { ok: true; extraction: ExtractResult } | { ok: false; error: ExtractError } {
  const raw = extractRawResult(data, expression);
  if (!raw.ok) {
    return raw;
  }

  return { ok: true, extraction: normalizeSearchResult(raw.value) };
}

/**
 * 把提取出的数值归一化为 Unix 毫秒。
 *
 * 判定**按数值区间**（JSON 数值已丢失原始字面量形态）：
 *
 * | 数值范围 | 判定 |
 * |---------|------|
 * | `1e9 ≤ v < 1e10` | 秒级 → `epochMs = v * 1000` |
 * | `1e12 ≤ v < 1e13` | 毫秒级 → `epochMs = v` |
 * | 其余 | 非时间戳 → 跳过并计数 |
 *
 * 归一化后**还须**落在有效取值区间内（复用 `isWithinTimestampRange`）——
 * 例如 10 位的 `9999999999`（2286 年）虽位数正确，但超出上界，同样被跳过。
 *
 * 非时间戳的数值被跳过并计入 `skipped`。
 */
export function normalizeTimestampValues(values: number[]): {
  normalized: number[];
  skipped: number;
} {
  const normalized: number[] = [];
  let skipped = 0;

  for (const value of values) {
    // 非整数、负数、0、NaN / Infinity 一律跳过
    if (!Number.isInteger(value) || value <= 0) {
      skipped += 1;
      continue;
    }

    let epochMs: number;
    if (value >= SECONDS_LOWER && value < SECONDS_UPPER) {
      epochMs = value * 1000;
    } else if (value >= MILLIS_LOWER && value < MILLIS_UPPER) {
      epochMs = value;
    } else {
      skipped += 1;
      continue;
    }

    if (!isWithinTimestampRange(epochMs)) {
      skipped += 1;
      continue;
    }

    normalized.push(epochMs);
  }

  return { normalized, skipped };
}

/**
 * 端到端：解析 → 提取 → 归一化。
 *
 * `skipped` 为**被跳过的条目总数**（非数字类型 + 非时间戳数值），
 * 因此 `normalized.length + skipped` 等于提取到的条目总数。
 */
export function runJsonExtraction(
  jsonText: string,
  expression: string,
):
  | { ok: true; normalized: number[]; skipped: number; outcome: ExtractOutcome }
  | { ok: false; error: ExtractError } {
  const parsed = parseJsonInput(jsonText);
  if (!parsed.ok) {
    return parsed;
  }

  const extracted = extractTimestamps(parsed.data, expression);
  if (!extracted.ok) {
    return extracted;
  }

  const { values, skippedCount, outcome } = extracted.extraction;
  const { normalized, skipped } = normalizeTimestampValues(values);

  return { ok: true, normalized, skipped: skippedCount + skipped, outcome };
}
