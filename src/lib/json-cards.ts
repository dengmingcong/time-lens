/**
 * JSON 提取结果的**卡片化** —— **纯逻辑模块**（无 DOM 依赖、无 `chrome.*` 调用）。
 *
 * 契约：specs/005-brand-refresh/contracts/json-page.md §2.3。
 *
 * ## 它解决什么
 *
 * 一条 JMESPath 表达式匹配出来的**形状**不止一种：
 *
 * | 表达式 | 匹配结果 | 卡片长什么样 |
 * |--------|---------|-------------|
 * | `events[*].time` | `[{…}, {…}]`（标量数组） | 每张卡片一个时间戳 |
 * | `events[*].{type: type, time: time}` | `[{type, time}, …]`（**投影对象**） | 每张卡片：**上下文字段** + **时间戳字段** |
 * | `meta.synced_at` | `{…}`（单个对象） | 同上（单个元素也算一张卡片） |
 *
 * 「哪些字段算时间戳、哪些算上下文」由**键名启发式 + 数值区间**共同判定
 * （`isLikelyTimestamp()`）—— 只有数字的投影没法区分 `time` 与 `price`。
 *
 * ## 四条关键约束
 *
 * 1. **时间戳识别只有一处实现** —— `parseJsonTimestamp()` 复用
 *    `lib/timestamp.ts` 的 `parseTimestamp()`（章程「时间戳识别」：
 *    10 位秒级 / 13 位毫秒级 / 10 位 + 小数秒）。MUST NOT 另写一份位数判定。
 * 2. **JSON 数值已丢失原始字面量形态** —— `1798504022` 与 `"1798504022"`
 *    在 JSON 里都可能是数字 → 先转成**字符串**再交给 `parseTimestamp()`，
 *    识别规则与扩展其它地方完全一致。
 * 3. **零依赖** —— CSV 导出的**时间格式化由调用方注入**（`formatValue` 回调），
 *    本模块因此不依赖记号引擎，可在 Vitest 里独立单测。
 * 4. **永不抛异常** —— 非法值一律降级为「非时间戳」，MUST NOT 中断整批渲染。
 */

import { parseTimestamp } from './timestamp';

/**
 * 键名里**像时间**的词 —— 命中即**倾向**当作时间戳（即使数值区间不明确）。
 *
 * ⚠️ 这是**启发式**，只用来在「数值恰好落在时间戳区间」时**排除**误判，
 *   不是唯一的判定依据（`isLikelyTimestamp()` 仍然要求数值本身合法）。
 */
const TIME_KEY_PATTERN =
  /(time|timestamp|ts|date|_at|created|updated|synced|seen|start|end|expire|occurred|sent|received)/i;

/**
 * 键名里**明确不是时间**的词 —— 命中即**排除**（除非它同时命中上面的时间词）。
 *
 * 典型场景：`{"id": 1798504022, "time": 1798504022}` —— 两者数值区间都合法，
 * 只有键名能把 `id` 摘出去。
 */
const EXCLUDE_KEY_PATTERN =
  /^(id|.*_id|.*Id|phone|tel|mobile|zip|postal|price|amount|cost|fee|count|total|qty|quantity|size|bytes|port|code|status|version|index|num|order|no)$/;

/** 时间戳的**书写形态** —— 卡片头部的那个小标签。 */
export type JsonTimestampUnit = 's' | 's.ms' | 'ms' | 'invalid';

/** 一个被识别出来的时间戳。 */
export interface JsonParsedTimestamp {
  /** 原始文本（用户在 JSON 里看到的那一份）。 */
  raw: string;
  /** 书写形态。 */
  unit: JsonTimestampUnit;
  /** 归一化后的 Unix 毫秒；非法时为 `null`。 */
  epochMs: number | null;
  /** 是否是合法时间戳。 */
  valid: boolean;
}

/** 卡片里的**上下文字段**（不是时间戳的那些字段）。 */
export interface JsonContextField {
  key: string;
  /** 渲染用的文本（对象 / 数组会被压成 `String(value)`）。 */
  value: string;
}

/** 卡片里的**时间戳字段**（字段名可能为空 —— 标量结果没有字段名）。 */
export interface JsonTimestampField {
  /** 字段名；标量结果为 `null`。 */
  key: string | null;
  parsed: JsonParsedTimestamp;
}

/** 一张卡片 = 匹配结果里的**一个元素**。 */
export interface JsonCard {
  /** 标量（直接是一个时间戳）还是投影对象。 */
  kind: 'scalar' | 'object';
  /** 上下文字段（仅对象卡片有）。 */
  context: JsonContextField[];
  /** 时间戳字段（至少一个 —— 没有合法时间戳的对象也会给一个「非法」占位）。 */
  timestamps: JsonTimestampField[];
}

/* ------------------------------------------------------------------ *
 * 基础判定
 * ------------------------------------------------------------------ */

/** 是不是「普通对象」（不是数组、不是 `null`）。 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 把匹配结果摊平成「元素数组」—— 标量包成单元素数组（与引擎同一条管线）。 */
function normalizeResultList(result: unknown): unknown[] {
  if (result === null || result === undefined) {
    return [];
  }
  if (Array.isArray(result)) {
    return result;
  }
  return [result];
}

/**
 * 把一个 JSON 值转成**可识别的原始文本**。
 *
 * - 数字 → `String(value)`（`1798504022` → `"1798504022"`；
 *   `1798532822.482` → `"1798532822.482"` —— 小数部分保住了）。
 * - 数字字符串 → 原样（去空白）。
 * - 其余 → `null`（不是时间戳候选）。
 */
function toRawNumberText(value: unknown): string | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

/**
 * 解析一个值是不是时间戳 —— **时间戳识别的唯一入口**（复用 `parseTimestamp`）。
 *
 * @param value JSON 里的原始值（数字 / 数字字符串）
 */
export function parseJsonTimestamp(value: unknown): JsonParsedTimestamp {
  const raw = toRawNumberText(value);
  if (raw === null) {
    return {
      raw: value === null ? 'null' : String(value),
      unit: 'invalid',
      epochMs: null,
      valid: false,
    };
  }

  const parsed = parseTimestamp(raw);
  if (parsed === null) {
    return { raw, unit: 'invalid', epochMs: null, valid: false };
  }

  // `parseTimestamp` 只区分秒级 / 毫秒级；「带小数的秒级」由原始文本自己说明
  const hasFraction = raw.includes('.');
  const unit: JsonTimestampUnit = hasFraction
    ? 's.ms'
    : parsed.unit === 'milliseconds'
      ? 'ms'
      : 's';

  return { raw, unit, epochMs: parsed.epochMs, valid: true };
}

/**
 * 判断某个值「像不像时间戳」—— 数值合法 **且** 键名不排除它。
 *
 * @param value 候选值
 * @param key   字段名（顶层标量没有字段名 → 传 `undefined`）
 */
export function isLikelyTimestamp(value: unknown, key?: string): boolean {
  const parsed = parseJsonTimestamp(value);
  if (!parsed.valid) {
    return false;
  }
  if (key === undefined) {
    return true;
  }
  if (EXCLUDE_KEY_PATTERN.test(key) && !TIME_KEY_PATTERN.test(key)) {
    return false;
  }
  return true;
}

/** 把上下文字段的值压成一行文本。 */
function stringifyContextValue(value: unknown): string {
  if (value === null || value === undefined) {
    return 'null';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

/* ------------------------------------------------------------------ *
 * 卡片化
 * ------------------------------------------------------------------ */

/**
 * 把 JMESPath 的匹配结果拆成**卡片**。
 *
 * - 标量 → 一张卡片，一个时间戳字段（字段名为 `null`）。
 * - 投影对象 → 一张卡片：像时间戳的字段进 `timestamps`，其余进 `context`。
 * - 对象里**一个**时间戳都认不出 → 给一个「非法」占位（让用户看见「这个元素
 *   匹配上了，但里面没有时间戳」，而不是卡片凭空消失）。
 */
export function buildJsonCards(result: unknown): JsonCard[] {
  return normalizeResultList(result).map((entry) => {
    if (!isPlainObject(entry)) {
      return {
        kind: 'scalar',
        context: [],
        timestamps: [{ key: null, parsed: parseJsonTimestamp(entry) }],
      };
    }

    const context: JsonContextField[] = [];
    const timestamps: JsonTimestampField[] = [];

    for (const [key, value] of Object.entries(entry)) {
      if (isLikelyTimestamp(value, key)) {
        timestamps.push({ key, parsed: parseJsonTimestamp(value) });
      } else {
        context.push({ key, value: stringifyContextValue(value) });
      }
    }

    if (timestamps.length === 0) {
      timestamps.push({ key: null, parsed: parseJsonTimestamp(null) });
    }

    return { kind: 'object', context, timestamps };
  });
}

/**
 * 统计「匹配到了、但里面没有时间戳」的元素个数。
 *
 * 用于实时预览下方的那句提示（`Contains N non-timestamp items`）。
 */
export function countNonTimestampItems(result: unknown): number {
  let invalid = 0;

  for (const item of normalizeResultList(result)) {
    if (isPlainObject(item)) {
      const hasTimestamp = Object.entries(item).some(([key, value]) =>
        isLikelyTimestamp(value, key),
      );
      if (!hasTimestamp) {
        invalid += 1;
      }
      continue;
    }
    if (!parseJsonTimestamp(item).valid) {
      invalid += 1;
    }
  }

  return invalid;
}

/* ------------------------------------------------------------------ *
 * CSV 导出
 * ------------------------------------------------------------------ */

/** CSV 字段转义 —— 含逗号 / 引号 / 换行时用双引号包起来。 */
function csvEscape(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * 把卡片导成 **CSV**。
 *
 * 列的构成：`#` + **上下文字段**（所有卡片里出现过的键，去重、保持首次出现顺序）
 * + `Field` / `Raw` / `Unit` + 每个时区一列。
 *
 * @param cards       卡片数组
 * @param timezones   时区 ID 列表（列的顺序）
 * @param formatValue 时间格式化回调（`epochMs` + 时区 → 文本）——
 *   **由调用方注入** → 本模块不依赖记号引擎（约束 3）
 */
export function formatCardCsv(
  cards: JsonCard[],
  timezones: string[],
  formatValue: (epochMs: number, timezoneId: string) => string,
): { csv: string; rowCount: number } {
  const contextKeys: string[] = [];
  const seenKeys = new Set<string>();
  for (const card of cards) {
    for (const field of card.context) {
      if (!seenKeys.has(field.key)) {
        seenKeys.add(field.key);
        contextKeys.push(field.key);
      }
    }
  }

  const header = ['#', ...contextKeys, 'Field', 'Raw', 'Unit', ...timezones];
  const rows: string[][] = [];

  cards.forEach((card, index) => {
    const contextMap = new Map(card.context.map((field) => [field.key, field.value]));

    for (const field of card.timestamps) {
      const formatted = field.parsed.valid
        ? timezones.map((timezoneId) => formatValue(field.parsed.epochMs as number, timezoneId))
        : timezones.map(() => '');

      rows.push([
        String(index + 1),
        ...contextKeys.map((key) => contextMap.get(key) ?? ''),
        field.key ?? '',
        field.parsed.raw,
        field.parsed.unit,
        ...formatted,
      ]);
    }
  });

  const csv = [header, ...rows].map((row) => row.map(csvEscape).join(',')).join('\n');
  return { csv, rowCount: rows.length };
}
