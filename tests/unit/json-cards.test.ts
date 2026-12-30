import { describe, expect, it } from 'vitest';

import {
  buildJsonCards,
  countNonTimestampItems,
  formatCardCsv,
  isLikelyTimestamp,
  parseJsonTimestamp,
} from '../../src/lib/json-cards';

/**
 * JSON 提取结果**卡片化**的单测。
 *
 * 契约：specs/005-brand-refresh/contracts/json-page.md §2.3。
 *
 * ⚠️ 时间戳识别的判据 MUST 与扩展其它地方一致（章程「时间戳识别」：
 *    10 位秒级 / 13 位毫秒级 / 10 位 + 小数秒）—— `parseJsonTimestamp()`
 *    复用 `lib/timestamp.ts` 的 `parseTimestamp()`。
 */

describe('parseJsonTimestamp —— 时间戳识别', () => {
  it('10 位整数 → 秒级', () => {
    const parsed = parseJsonTimestamp(1798504022);
    expect(parsed.valid).toBe(true);
    expect(parsed.unit).toBe('s');
    expect(parsed.epochMs).toBe(1798504022000);
    expect(parsed.raw).toBe('1798504022');
  });

  it('13 位整数 → 毫秒级', () => {
    const parsed = parseJsonTimestamp(1798518422350);
    expect(parsed.valid).toBe(true);
    expect(parsed.unit).toBe('ms');
    expect(parsed.epochMs).toBe(1798518422350);
  });

  it('10 位 + 小数 → 秒级带毫秒（小数部分截断，不四舍五入）', () => {
    const parsed = parseJsonTimestamp(1798532822.482);
    expect(parsed.valid).toBe(true);
    expect(parsed.unit).toBe('s.ms');
    expect(parsed.epochMs).toBe(1798532822482);
  });

  it('数字字符串也能识别（JSON 里写成字符串时）', () => {
    const parsed = parseJsonTimestamp('1767051600');
    expect(parsed.valid).toBe(true);
    expect(parsed.unit).toBe('s');
  });

  it('位数不对的值 → 非法', () => {
    expect(parseJsonTimestamp(42).valid).toBe(false);
    expect(parseJsonTimestamp('invoice.created').valid).toBe(false);
    expect(parseJsonTimestamp(null).valid).toBe(false);
    expect(parseJsonTimestamp(undefined).valid).toBe(false);
  });

  it('超出有效取值区间的值 → 非法', () => {
    // 99999999999999（14 位）不在 13 位毫秒区间内
    expect(parseJsonTimestamp(99999999999999).valid).toBe(false);
  });
});

describe('isLikelyTimestamp —— 键名启发式', () => {
  it('时间戳区间内的数值 + 像时间的键名 → 是时间戳', () => {
    expect(isLikelyTimestamp(1798504022, 'time')).toBe(true);
    expect(isLikelyTimestamp(1798504022, 'created_at')).toBe(true);
    expect(isLikelyTimestamp(1798504022, 'ts')).toBe(true);
  });

  it('时间戳区间内的数值 + 明确不是时间的键名 → 不是时间戳', () => {
    expect(isLikelyTimestamp(1798504022, 'id')).toBe(false);
    expect(isLikelyTimestamp(1798504022, 'order_id')).toBe(false);
    expect(isLikelyTimestamp(1798504022, 'price')).toBe(false);
    expect(isLikelyTimestamp(1798504022, 'count')).toBe(false);
  });

  it('数值本身不合法 → 一律不是时间戳', () => {
    expect(isLikelyTimestamp(42, 'time')).toBe(false);
    expect(isLikelyTimestamp('INFO', 'level')).toBe(false);
  });

  it('没有键名（顶层标量）→ 只看数值', () => {
    expect(isLikelyTimestamp(1798504022)).toBe(true);
    expect(isLikelyTimestamp(42)).toBe(false);
  });
});

describe('buildJsonCards —— 卡片化', () => {
  it('标量结果 → 每张卡片一个时间戳字段（字段名为 null）', () => {
    const cards = buildJsonCards([1798504022, 1798518422350]);
    expect(cards).toHaveLength(2);
    expect(cards[0].kind).toBe('scalar');
    expect(cards[0].context).toHaveLength(0);
    expect(cards[0].timestamps).toHaveLength(1);
    expect(cards[0].timestamps[0].key).toBeNull();
    expect(cards[0].timestamps[0].parsed.epochMs).toBe(1798504022000);
  });

  it('单个标量 → 也算一张卡片', () => {
    const cards = buildJsonCards(1798504022);
    expect(cards).toHaveLength(1);
    expect(cards[0].kind).toBe('scalar');
  });

  it('投影对象 → 上下文字段与时间戳字段分开', () => {
    const cards = buildJsonCards([{ type: 'invoice.created', time: 1798504022, price: 1299 }]);
    expect(cards).toHaveLength(1);
    expect(cards[0].kind).toBe('object');
    expect(cards[0].timestamps.map((item) => item.key)).toEqual(['time']);
    expect(cards[0].context.map((item) => item.key)).toEqual(['type', 'price']);
    expect(cards[0].context[0].value).toBe('invoice.created');
  });

  it('投影对象里一个时间戳都没有 → 给一个「非法」占位（卡片不消失）', () => {
    const cards = buildJsonCards([{ level: 'INFO', msg: 'Batch started' }]);
    expect(cards).toHaveLength(1);
    expect(cards[0].timestamps).toHaveLength(1);
    expect(cards[0].timestamps[0].parsed.valid).toBe(false);
    expect(cards[0].context).toHaveLength(2);
  });

  it('null / undefined → 没有卡片', () => {
    expect(buildJsonCards(null)).toHaveLength(0);
    expect(buildJsonCards(undefined)).toHaveLength(0);
  });
});

describe('countNonTimestampItems —— 非时间戳条目计数', () => {
  it('全部是时间戳 → 0', () => {
    expect(countNonTimestampItems([1798504022, 1798518422350])).toBe(0);
  });

  it('标量里混着非时间戳 → 只数后者', () => {
    expect(countNonTimestampItems([1798504022, 'INFO', 42])).toBe(2);
  });

  it('对象里没有时间戳字段 → 算 1', () => {
    expect(countNonTimestampItems([{ level: 'INFO' }])).toBe(1);
  });
});

describe('formatCardCsv —— CSV 导出', () => {
  it('表头含上下文列、字段、原始值、单位与各时区列', () => {
    const cards = buildJsonCards([{ type: 'invoice.created', time: 1798504022 }]);
    const { csv, rowCount } = formatCardCsv(cards, ['UTC', 'Asia/Shanghai'], () => 'X');

    const [header] = csv.split('\n');
    expect(header).toBe('#,type,Field,Raw,Unit,UTC,Asia/Shanghai');
    expect(rowCount).toBe(1);
    expect(csv).toContain('1798504022');
  });

  it('含逗号 / 引号的上下文值 MUST 被转义', () => {
    const cards = buildJsonCards([{ type: 'a,b', time: 1798504022 }]);
    const { csv } = formatCardCsv(cards, ['UTC'], () => 'X');
    expect(csv).toContain('"a,b"');
  });

  it('没有卡片 → 只有表头', () => {
    const { csv, rowCount } = formatCardCsv([], ['UTC'], () => 'X');
    expect(rowCount).toBe(0);
    expect(csv).toBe('#,Field,Raw,Unit,UTC');
  });
});
