import { describe, expect, it } from 'vitest';
import { extractCandidateText, parseTimestamp } from '../../src/lib/timestamp';

/**
 * 时间戳识别单测（tasks.md T035）。
 *
 * 覆盖 contracts/timestamp-parsing.md §3 输入输出矩阵的**每一行**。
 * 断言 MUST 基于 `epochMs` 绝对值与 `unit`，不依赖 `Date` 的本地时区渲染。
 */

const VALID_CASES: ReadonlyArray<{
  raw: string;
  unit: 'seconds' | 'milliseconds';
  epochMs: number;
}> = [
  { raw: '1704700800', unit: 'seconds', epochMs: 1704700800000 },
  { raw: '1704700800000', unit: 'milliseconds', epochMs: 1704700800000 },
  { raw: '1704700800.123', unit: 'seconds', epochMs: 1704700800123 },
  { raw: '1704700800.1', unit: 'seconds', epochMs: 1704700800100 },
  { raw: '1704700800.12', unit: 'seconds', epochMs: 1704700800120 },
  { raw: '1704700800.0009', unit: 'seconds', epochMs: 1704700800000 },
  { raw: ' 1704700800 ', unit: 'seconds', epochMs: 1704700800000 },
];

const INVALID_CASES: ReadonlyArray<string> = [
  '123',
  '170470080',
  '17047008000',
  '170470080000',
  '17047008000000',
  '123 456',
  '1704700800 1704700900',
  'hello',
  '1704700800ms',
  '1704700800,123',
  '+1704700800',
  '-1704700800',
  '1704700800.',
  '.1704700800',
  '1704700800.12.3',
  '',
  '   ',
];

describe('parseTimestamp —— 合法输入', () => {
  it.each(VALID_CASES)('$raw → $unit / $epochMs', ({ raw, unit, epochMs }) => {
    const parsed = parseTimestamp(raw);

    expect(parsed).not.toBeNull();
    expect(parsed?.unit).toBe(unit);
    expect(parsed?.epochMs).toBe(epochMs);
  });

  it('raw 字段为 trim 后的原文', () => {
    expect(parseTimestamp(' 1704700800 ')?.raw).toBe('1704700800');
  });
});

describe('parseTimestamp —— 非法输入静默失败', () => {
  it.each(INVALID_CASES)('%j → null', (raw) => {
    expect(parseTimestamp(raw)).toBeNull();
  });
});

describe('parseTimestamp —— 判定规则', () => {
  it('按字符串长度判定位数，不看数值大小', () => {
    // 数值更小的 13 位串仍是毫秒级
    expect(parseTimestamp('0000000000001')?.unit).toBe('milliseconds');
    expect(parseTimestamp('0000000000001')?.epochMs).toBe(1);
  });

  it('小数部分截断到毫秒，不四舍五入', () => {
    expect(parseTimestamp('1704700800.9999')?.epochMs).toBe(1704700800999);
    expect(parseTimestamp('1704700800.0009')?.epochMs).toBe(1704700800000);
  });

  it('同一瞬时的秒级与毫秒级写法结果一致', () => {
    expect(parseTimestamp('1704700800')?.epochMs).toBe(parseTimestamp('1704700800000')?.epochMs);
  });
});

/** 构造一个最小可用的 Selection 替身。 */
function createSelection(
  text: string,
  options: { collapsed?: boolean; rangeCount?: number } = {},
): Selection {
  const { collapsed = false, rangeCount = 1 } = options;
  return {
    toString: () => text,
    isCollapsed: collapsed,
    rangeCount,
  } as unknown as Selection;
}

describe('extractCandidateText', () => {
  it('selection 为 null → null', () => {
    expect(extractCandidateText(null)).toBeNull();
  });

  it('rangeCount === 0 → null', () => {
    expect(extractCandidateText(createSelection('1704700800', { rangeCount: 0 }))).toBeNull();
  });

  it('isCollapsed（单击只放光标）→ null', () => {
    expect(extractCandidateText(createSelection('', { collapsed: true }))).toBeNull();
  });

  it('单一数字序列 → trim 后的文本', () => {
    expect(extractCandidateText(createSelection('1704700800'))).toBe('1704700800');
    expect(extractCandidateText(createSelection('  1704700800  '))).toBe('1704700800');
  });

  it('含小数的时间戳算一个数字序列，不得被误判为多个序列', () => {
    expect(extractCandidateText(createSelection('1704700800.123'))).toBe('1704700800.123');
    expect(extractCandidateText(createSelection('1704700800.12'))).toBe('1704700800.12');
    expect(extractCandidateText(createSelection('1704700800.1'))).toBe('1704700800.1');
  });

  it('含小数的时间戳：提取 → 解析 端到端', () => {
    const candidate = extractCandidateText(createSelection('1704700800.123'));
    expect(candidate).not.toBeNull();

    const parsed = parseTimestamp(candidate ?? '');
    expect(parsed?.unit).toBe('seconds');
    expect(parsed?.epochMs).toBe(1704700800123);
  });

  it('含多于一个数字序列 → null', () => {
    expect(extractCandidateText(createSelection('123 456'))).toBeNull();
    expect(extractCandidateText(createSelection('1704700800 1704700900'))).toBeNull();
  });

  it('日期串仍不被当作时间戳', () => {
    expect(extractCandidateText(createSelection('2024-01-08'))).toBeNull();
  });

  it('无数字序列时交由 parseTimestamp 判定（严格模式）', () => {
    expect(extractCandidateText(createSelection('hello'))).toBe('hello');
    expect(parseTimestamp('hello')).toBeNull();
    expect(extractCandidateText(createSelection('1704700800ms'))).toBe('1704700800ms');
    expect(parseTimestamp('1704700800ms')).toBeNull();
  });

  it('跨节点的选区以 selection.toString() 为准', () => {
    const selection = {
      toString: () => '1704067200000',
      isCollapsed: false,
      rangeCount: 1,
      getRangeAt: () => ({
        toString: () => '4067200000',
        startContainer: { nodeType: 1 },
      }),
    } as unknown as Selection;

    expect(extractCandidateText(selection)).toBe('1704067200000');
  });
});

/* ------------------------------------------------------------------ *
 * 取值区间校验（contracts/timestamp-range.md §6 用例 1–12）
 * ------------------------------------------------------------------ */

describe('parseTimestamp —— 取值区间校验', () => {
  it('用例 1：4102444800000 → 毫秒级、恰好等于上界（闭区间）', () => {
    expect(parseTimestamp('4102444800000')).toEqual({
      raw: '4102444800000',
      unit: 'milliseconds',
      epochMs: 4102444800000,
    });
  });

  it('用例 2：4102444800 → 秒级、恰好等于上界', () => {
    expect(parseTimestamp('4102444800')).toEqual({
      raw: '4102444800',
      unit: 'seconds',
      epochMs: 4102444800000,
    });
  });

  it('用例 3：4102444800001 → null（超过上界 1 毫秒）', () => {
    expect(parseTimestamp('4102444800001')).toBeNull();
  });

  it('用例 4：4102444801 → null（归一化后超过上界）', () => {
    expect(parseTimestamp('4102444801')).toBeNull();
  });

  it('用例 5：4102444800.000 → 秒级、小数截断后恰好等于上界', () => {
    expect(parseTimestamp('4102444800.000')).toEqual({
      raw: '4102444800.000',
      unit: 'seconds',
      epochMs: 4102444800000,
    });
  });

  it('用例 6：4102444800.001 → null（归一化后超过上界，FR-024）', () => {
    expect(parseTimestamp('4102444800.001')).toBeNull();
  });

  it('用例 7：9999999999 → null（2286 年，超过上界）', () => {
    expect(parseTimestamp('9999999999')).toBeNull();
  });

  it('用例 8：9999999999999 → null（2286 年，超过上界）', () => {
    expect(parseTimestamp('9999999999999')).toBeNull();
  });

  it('用例 9：1704700800 → 保持通过（区间内）', () => {
    expect(parseTimestamp('1704700800')?.epochMs).toBe(1704700800000);
  });

  it('用例 10：1704700800000 → 保持通过（区间内）', () => {
    expect(parseTimestamp('1704700800000')?.epochMs).toBe(1704700800000);
  });

  it('用例 11：0000000000001 → 保持通过（epochMs 1，下界由位数规则隐含）', () => {
    expect(parseTimestamp('0000000000001')?.epochMs).toBe(1);
  });

  it('用例 12：0000000000 → 保持通过（epochMs 0）', () => {
    expect(parseTimestamp('0000000000')?.epochMs).toBe(0);
  });
});
