import { describe, expect, it } from 'vitest';
import { isWithinTimestampRange, MAX_TIMESTAMP_EPOCH_MS } from '../../src/lib/timestamp';

/**
 * 取值区间原语单测（tasks.md T008）。
 *
 * 覆盖 contracts/timestamp-range.md §6「新增 `isWithinTimestampRange` 的直接用例」
 * 的全部 5 条（13–17）。
 *
 * ⚠️ MUST NOT 依赖运行环境时区 —— 所有断言基于 `epochMs` 绝对值。
 */

describe('MAX_TIMESTAMP_EPOCH_MS', () => {
  it('上界为 2100-01-01T00:00:00Z 对应的 Unix 毫秒', () => {
    expect(MAX_TIMESTAMP_EPOCH_MS).toBe(4102444800000);
    // 与秒级写法互相印证：4102444800 秒 === 4102444800000 毫秒
    expect(4102444800 * 1000).toBe(MAX_TIMESTAMP_EPOCH_MS);
  });
});

describe('isWithinTimestampRange', () => {
  it('恰好等于上界 → true（闭区间）', () => {
    expect(isWithinTimestampRange(4102444800000)).toBe(true);
  });

  it('超过上界 1 毫秒 → false', () => {
    expect(isWithinTimestampRange(4102444800001)).toBe(false);
  });

  it('0 → true（早于上界；下界由位数规则隐含）', () => {
    expect(isWithinTimestampRange(0)).toBe(true);
  });

  it('负数 → false', () => {
    expect(isWithinTimestampRange(-1)).toBe(false);
  });

  it('NaN / Infinity → false', () => {
    expect(isWithinTimestampRange(Number.NaN)).toBe(false);
    expect(isWithinTimestampRange(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isWithinTimestampRange(Number.NEGATIVE_INFINITY)).toBe(false);
  });

  it('区间内的常规时刻 → true', () => {
    expect(isWithinTimestampRange(1704700800000)).toBe(true);
    expect(isWithinTimestampRange(1704700800001)).toBe(true);
  });
});
