import { describe, expect, it } from 'vitest';
import { formatTimestampByShape, parseTimestamp } from '../../src/lib/timestamp';

/**
 * 时间戳**按形态格式化**的单测（tasks.md T036）。
 *
 * 覆盖：10 位 / 13 位 / 10 位+三位小数，以及「按形态格式化当前时刻」。
 *
 * ⚠️ 形态**识别**（`detectTimestampShape`）已随「刷新保持形态」一起移除 ——
 * 主页的刷新键现在一律回填默认形态，识别出来的形态没有去处（用户反馈：
 * 「不管输入框里面的时间戳是几位、有没有小数，点击刷新后都变成默认的
 * 10 位数字加小数的样式」）。
 *
 * ⚠️ 既有 `timestamp.test.ts` 与 `timestamp-range.test.ts` **一字不改**，
 * 识别规则 MUST NOT 变化 —— 本文件只测按形态格式化。
 */

/** 基准瞬时：UTC 2024-01-08T04:00:00.123Z。 */
const BASE_EPOCH_MS = Date.UTC(2024, 0, 8, 4, 0, 0, 123);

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

  it('往返一致：形态 → 文本 → 解析回同一时刻', () => {
    // 秒级形态不带小数 → 解析回来是**整秒**
    expect(parseTimestamp(formatTimestampByShape('seconds10', BASE_EPOCH_MS))?.epochMs).toBe(
      Math.floor(BASE_EPOCH_MS / 1000) * 1000,
    );
    // 另两种形态保留毫秒
    expect(parseTimestamp(formatTimestampByShape('millis13', BASE_EPOCH_MS))?.epochMs).toBe(
      BASE_EPOCH_MS,
    );
    expect(
      parseTimestamp(formatTimestampByShape('seconds10fraction', BASE_EPOCH_MS))?.epochMs,
    ).toBe(BASE_EPOCH_MS);
  });
});
