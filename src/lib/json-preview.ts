/**
 * JSON **实时预览**与**字段建议** —— **纯逻辑模块**（无 DOM 依赖、无 `chrome.*` 调用）。
 *
 * 契约：specs/005-brand-refresh/contracts/json-page.md §2.2 / §2.4。
 *
 * ## 两件事
 *
 * 1. **语法高亮** —— 把一个 JSON 值拆成**记号数组**（键 / 字符串 / 数字 /
 *    布尔 / null / 标点 / 普通文本），由 React 渲染成带颜色的片段。
 *
 *    ⚠️ MUST NOT 用 `dangerouslySetInnerHTML` 拼 HTML 字符串 —— 记号数组
 *    天然免除了转义问题（文本以 React 子节点落地），也没有 XSS 面。
 * 2. **字段建议** —— 表达式输入框的自动补全候选：从**已解析的 JSON** 里
 *    找出「当前位置能用的字段名」。
 *
 *    候选的定位方式是**结构化走位**（`resolveBaseNode()`）而不是求值 ——
 *    它只认「点号 + 方括号」这种最朴素的路径形状，认不出来就退回
 *    「整份文档里出现过的全部字段名」。
 */

import { isLikelyTimestamp } from './json-cards';

/** 记号的种类 —— 决定渲染时的颜色。 */
export type JsonTokenType =
  'key' | 'string' | 'number' | 'boolean' | 'null' | 'punctuation' | 'plain';

/** 一个记号。 */
export interface JsonToken {
  type: JsonTokenType;
  text: string;
}

/**
 * 把 JSON 值序列化成带缩进的文本。
 *
 * `undefined` 与**循环引用**都要兜住 —— 预览区绝不能因为一个坏数据就崩掉。
 */
export function stringifyJsonValue(value: unknown): string {
  try {
    const text = JSON.stringify(value, null, 2);
    return text === undefined ? 'undefined' : text;
  } catch {
    return String(value);
  }
}

/**
 * 扫描器：字符串（含键）/ 数字 / 布尔 / null / 标点。
 *
 * 标点组吞掉 `{ } [ ] , :` —— 它们只是排版，不承载语义。
 */
const TOKEN_PATTERN =
  /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|(\btrue\b|\bfalse\b)|(\bnull\b)|([{}[\],:])/g;

/**
 * 把一个 JSON 值拆成**记号数组**（供语法高亮渲染）。
 *
 * @param value 任意 JSON 值
 */
export function tokenizeJson(value: unknown): JsonToken[] {
  const text = stringifyJsonValue(value);
  const tokens: JsonToken[] = [];
  let cursor = 0;

  TOKEN_PATTERN.lastIndex = 0;
  let match = TOKEN_PATTERN.exec(text);

  while (match !== null) {
    if (match.index > cursor) {
      tokens.push({ type: 'plain', text: text.slice(cursor, match.index) });
    }

    if (match[1] !== undefined) {
      if (match[2] !== undefined) {
        // 键：字符串 + 冒号
        tokens.push({ type: 'key', text: match[1] });
        tokens.push({ type: 'plain', text: match[2] });
      } else {
        tokens.push({ type: 'string', text: match[1] });
      }
    } else if (match[3] !== undefined) {
      tokens.push({ type: 'number', text: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ type: 'boolean', text: match[4] });
    } else if (match[5] !== undefined) {
      tokens.push({ type: 'null', text: match[5] });
    } else if (match[6] !== undefined) {
      tokens.push({ type: 'punctuation', text: match[6] });
    }

    cursor = TOKEN_PATTERN.lastIndex;
    match = TOKEN_PATTERN.exec(text);
  }

  if (cursor < text.length) {
    tokens.push({ type: 'plain', text: text.slice(cursor) });
  }

  return tokens;
}

/* ------------------------------------------------------------------ *
 * 字段建议
 * ------------------------------------------------------------------ */

/** 候选字段的**类型标签**（给用户看的）。 */
export type JsonFieldType =
  'string' | 'number' | 'timestamp' | 'boolean' | 'null' | 'array' | 'object';

/** 一条字段建议。 */
export interface JsonFieldSuggestion {
  key: string;
  type: JsonFieldType;
}

/** 是不是「普通对象」。 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 按**点号**切路径 —— 方括号里的点不算分隔符，引号里的点也不算。
 */
function splitPathSegments(path: string): string[] {
  const segments: string[] = [];
  let current = '';
  let depth = 0;
  let quote: string | null = null;

  for (const char of path) {
    if (quote !== null) {
      current += char;
      if (char === quote) {
        quote = null;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }
    if (char === '[') {
      depth += 1;
    } else if (char === ']') {
      depth -= 1;
    }
    if (char === '.' && depth === 0) {
      segments.push(current);
      current = '';
      continue;
    }
    current += char;
  }

  if (current.length > 0) {
    segments.push(current);
  }

  return segments;
}

/**
 * 走**一段**路径（`name` / `name[0]` / `[*]` / `[0]`）。
 *
 * 数组遇到「没有下标的属性名」时取**第一个元素** —— 数组的字段都在元素上。
 */
function step(node: unknown, segment: string): unknown {
  if (node === null || node === undefined) {
    return undefined;
  }

  const parsed = /^([^[\]]*)((\[.*\])?)$/.exec(segment);
  if (parsed === null) {
    return undefined;
  }

  const name = parsed[1] ?? '';
  const suffix = parsed[2] ?? '';
  // ⚠️ 用一个**独立**的游标变量 —— `current` 若被 TS 收窄成对象类型，
  //    往回赋 `unknown` 会报错。
  let cursor: unknown = node;

  if (name.length > 0) {
    if (Array.isArray(cursor)) {
      cursor = cursor.find((item) => item !== null && item !== undefined);
    }
    if (!isPlainObject(cursor)) {
      return undefined;
    }
    cursor = cursor[name];
  }

  if (suffix.length === 0) {
    return cursor;
  }

  const inner = suffix.slice(1, -1).trim();
  if (inner === '*') {
    if (!Array.isArray(cursor)) {
      return undefined;
    }
    return cursor.find((item) => item !== null && item !== undefined);
  }

  const index = Number(inner);
  if (Number.isInteger(index) && Array.isArray(cursor)) {
    return cursor[index];
  }

  return undefined;
}

/**
 * 按一条**朴素路径**（点号 + 方括号）定位到 JSON 里的一个节点。
 *
 * 走不通就返回 `undefined` —— 调用方据此退回「整份文档的字段名」。
 */
export function resolveBaseNode(data: unknown, basePath: string): unknown {
  const trimmed = basePath.trim();
  if (trimmed.length === 0) {
    return data;
  }

  let current: unknown = data;
  for (const segment of splitPathSegments(trimmed)) {
    current = step(current, segment);
    if (current === undefined) {
      return undefined;
    }
  }

  return current;
}

/** 给一个值安一个类型标签。 */
function describeFieldType(value: unknown, key?: string): JsonFieldType {
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'array';
  }
  if (typeof value === 'object') {
    return 'object';
  }
  if (typeof value === 'boolean') {
    return 'boolean';
  }
  if (typeof value === 'number') {
    // 「像不像时间戳」由 `json-cards.ts` 判定（区间判定 MUST 只有一处实现）
    return isLikelyTimestamp(value, key) ? 'timestamp' : 'number';
  }
  return 'string';
}

/**
 * 列出一个节点的**字段名**（它得是对象才有字段）。
 *
 * 数组 → 取第一个元素的字段。
 */
export function collectFieldSuggestions(node: unknown): JsonFieldSuggestion[] {
  let target = node;

  if (Array.isArray(target)) {
    target = target.find((item) => item !== null && item !== undefined);
  }
  if (!isPlainObject(target)) {
    return [];
  }

  return Object.entries(target).map(([key, value]) => ({
    key,
    type: describeFieldType(value, key),
  }));
}

/**
 * 列出**整份文档**里出现过的字段名（去重，按首次出现顺序）。
 *
 * 深度上限 6 层 —— 防止深到没边的 JSON 把建议列表撑爆。
 */
export function collectAllFieldSuggestions(data: unknown): JsonFieldSuggestion[] {
  const seen = new Set<string>();
  const suggestions: JsonFieldSuggestion[] = [];

  const walk = (node: unknown, depth: number): void => {
    if (depth > 6) {
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        walk(item, depth + 1);
      }
      return;
    }
    if (!isPlainObject(node)) {
      return;
    }
    for (const [key, value] of Object.entries(node)) {
      if (!seen.has(key)) {
        seen.add(key);
        suggestions.push({ key, type: describeFieldType(value, key) });
      }
      walk(value, depth + 1);
    }
  };

  walk(data, 0);
  return suggestions;
}
