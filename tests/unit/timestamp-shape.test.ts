import { describe, expect, it } from 'vitest';
import { detectTimestampShape, formatTimestampByShape } from '../../src/lib/timestamp';

/**
 * 时间戳**形态**识别与按形态格式化的单测（tasks.md T036）。
 *
 * 覆盖：10 位 / 13 位 / 10 位+三位小数 / 非法 四种输入，以及
 * 「按形态格式化当前时刻」。
 *
 * ⚠️ 既有 `timestamp.test.ts` 与 `timestamp-range.test.ts` **一字不改**，
 * 识别规则 MUST NOT 变化 —— 本文件只测新增的形态能力。
 */

/** 基准瞬时：UTC 2024-01-08T04:00:00.123Z。 */
const BASE_EPOCH_MS = Date.UTC(2024, 0, 8, 4, 0, 0, 123);

describe('detectTimestampShape', () => {
  it('10 位整数 → seconds10', () => {
    expect(detectTimestampShape('1765900000')).toBe('seconds10');
  });

  it('13 位整数 → millis13', () => {
    expect(detectTimestampShape('1765900000000')).toBe('millis13');
  });

  it('10 位 + 小数 → seconds10fraction', () => {
    expect(detectTimestampShape('1765900000.123')).toBe('seconds10fraction');
    expect(detectTimestampShape('1765900000.1')).toBe('seconds10fraction');
  });

  it('非法输入 → null', () => {
    expect(detectTimestampShape('abc')).toBeNull();
    expect(detectTimestampShape('1 2 3')).toBeNull();
    expect(detectTimestampShape('')).toBeNull();
    expect(detectTimestampShape('123')).toBeNull();
    expect(detectTimestampShape('17659000001')).toBeNull();
  });

  it('前后空白被忽略', () => {
    expect(detectTimestampShape('  1765900000  ')).toBe('seconds10');
  });
});

describe('formatTimestampByShape', () => {
  it('seconds10 → 10 位整数', () => {
    expect(formatTimestampByShape('seconds10', BASE_EPOCH_MS)).toBe('1704686400');
  });

  it('millis13 → 13 位整数', () => {
    expect(formatTimestampByShape('millis13', BASE_EPOCH_MS)).toBe('1704686400123');
  });

  it('seconds10fraction → 10 位 + 三位小数', () => {
    expect(formatTimestampByShape('seconds10fraction', BASE_EPOCH_MS)).toBe('1704686400.123');
  });

  it('毫秒不足三位时补零', () => {
    expect(formatTimestampByShape('seconds10fraction', Date.UTC(2024, 0, 8, 4, 0, 0, 7))).toBe(
      '1704686400.007',
    );
  });

  it('往返一致：形态 → 文本 → 形态', () => {
    for (const shape of ['seconds10', 'millis13', 'seconds10fraction'] as const) {
      const text = formatTimestampByShape(shape, BASE_EPOCH_MS);
      expect(detectTimestampShape(text)).toBe(shape);
    }
  });
});
