import { describe, expect, it } from 'vitest';
import {
  formatDateTimeLocalValue,
  parseDateTimeLocalInput,
  wallTimeToEpochMsInZone,
} from '../../src/lib/format-parser';

/**
 * 原生日期时间选择控件（`<input type="datetime-local">`）的纯逻辑单测
 * （tasks.md T101；FR-032 / FR-033 / FR-062）。
 *
 * 覆盖：值形态、墙上时间按**所选输入时区**理解、夏令时边界与浏览器一致。
 */

describe('parseDateTimeLocalInput —— 值形态', () => {
  it('接受 YYYY-MM-DDTHH:mm:ss 与 YYYY-MM-DDTHH:mm', () => {
    expect(parseDateTimeLocalInput('2026-12-16T16:13:20', 'UTC')).toBe(
      Date.UTC(2026, 11, 16, 16, 13, 20),
    );
    expect(parseDateTimeLocalInput('2026-12-16T16:13', 'UTC')).toBe(
      Date.UTC(2026, 11, 16, 16, 13, 0),
    );
  });

  it('拒绝非该形态的文本', () => {
    expect(parseDateTimeLocalInput('2026-12-16 16:13:20', 'UTC')).toBeNull();
    expect(parseDateTimeLocalInput('2026-12-16T16:13:20Z', 'UTC')).toBeNull();
    expect(parseDateTimeLocalInput('not a date', 'UTC')).toBeNull();
    expect(parseDateTimeLocalInput('', 'UTC')).toBeNull();
  });

  it('拒绝越界的日期与时间', () => {
    expect(parseDateTimeLocalInput('2026-13-01T00:00:00', 'UTC')).toBeNull();
    expect(parseDateTimeLocalInput('2026-02-30T00:00:00', 'UTC')).toBeNull();
    expect(parseDateTimeLocalInput('2026-12-16T24:00:00', 'UTC')).toBeNull();
    expect(parseDateTimeLocalInput('2026-12-16T00:60:00', 'UTC')).toBeNull();
  });
});

describe('墙上时间按所选输入时区理解', () => {
  it('同一个墙上时间在不同时区对应不同的瞬时', () => {
    const utc = parseDateTimeLocalInput('2026-12-16T16:13:20', 'UTC');
    const shanghai = parseDateTimeLocalInput('2026-12-16T16:13:20', 'Asia/Shanghai');
    const newYork = parseDateTimeLocalInput('2026-12-16T16:13:20', 'America/New_York');

    expect(utc).toBe(Date.UTC(2026, 11, 16, 16, 13, 20));
    expect(shanghai).toBe(Date.UTC(2026, 11, 16, 8, 13, 20));
    expect(newYork).toBe(Date.UTC(2026, 11, 16, 21, 13, 20));
  });

  it('不依赖浏览器本地时区（vitest 里本地时区是 UTC）', () => {
    // 本地时区 = UTC，若实现偷偷用了本地时区，Asia/Shanghai 这条就会失败
    expect(parseDateTimeLocalInput('2026-12-16T16:13:20', 'Asia/Shanghai')).not.toBe(
      Date.UTC(2026, 11, 16, 16, 13, 20),
    );
  });

  it('半小时偏移的时区也正确', () => {
    // Asia/Kathmandu = UTC+05:45
    expect(parseDateTimeLocalInput('2026-12-16T16:13:20', 'Asia/Kathmandu')).toBe(
      Date.UTC(2026, 11, 16, 10, 28, 20),
    );
  });
});

describe('夏令时边界 —— 与浏览器一致', () => {
  it('重复的小时（回拨）取**较早**的那一个', () => {
    // America/New_York 2024-11-03 01:30 出现两次 → 浏览器取较早（EDT）
    expect(parseDateTimeLocalInput('2024-11-03T01:30:00', 'America/New_York')).toBe(
      Date.UTC(2024, 10, 3, 5, 30, 0),
    );
  });

  it('不存在的小时（前跳）按「切换前」的偏移顺延', () => {
    // America/New_York 2024-03-10 02:30 不存在 → 浏览器给 03:30 EDT
    expect(parseDateTimeLocalInput('2024-03-10T02:30:00', 'America/New_York')).toBe(
      Date.UTC(2024, 2, 10, 7, 30, 0),
    );
  });

  it('南半球的重复小时同样取较早的那个', () => {
    // Australia/Sydney 2024-04-07 02:00 出现两次 → 较早（AEDT）
    expect(parseDateTimeLocalInput('2024-04-07T02:00:00', 'Australia/Sydney')).toBe(
      Date.UTC(2024, 3, 6, 15, 0, 0),
    );
  });

  it('普通时刻不受影响', () => {
    expect(parseDateTimeLocalInput('2024-06-15T12:00:00', 'America/New_York')).toBe(
      Date.UTC(2024, 5, 15, 16, 0, 0),
    );
  });
});

describe('formatDateTimeLocalValue —— 生成控件的值', () => {
  it('输出目标时区下的墙上时间', () => {
    const epochMs = Date.UTC(2026, 11, 16, 8, 13, 20);

    expect(formatDateTimeLocalValue(epochMs, 'UTC')).toBe('2026-12-16T08:13:20');
    expect(formatDateTimeLocalValue(epochMs, 'Asia/Shanghai')).toBe('2026-12-16T16:13:20');
    expect(formatDateTimeLocalValue(epochMs, 'America/New_York')).toBe('2026-12-16T03:13:20');
  });

  it('形态固定为 YYYY-MM-DDTHH:mm:ss', () => {
    expect(formatDateTimeLocalValue(Date.now(), 'UTC')).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/,
    );
  });

  it('与解析互为逆运算', () => {
    const epochMs = Date.UTC(2026, 11, 16, 8, 13, 20);

    for (const zone of ['UTC', 'Asia/Shanghai', 'America/New_York', 'Asia/Kathmandu']) {
      const text = formatDateTimeLocalValue(epochMs, zone);
      expect(parseDateTimeLocalInput(text, zone)).toBe(epochMs);
    }
  });
});

describe('wallTimeToEpochMsInZone —— 底层换算', () => {
  it('非法时区回退 UTC（不抛错）', () => {
    const parts = {
      year: 2026,
      month: 12,
      day: 16,
      hour: 16,
      minute: 13,
      second: 20,
      millisecond: 0,
    };

    expect(wallTimeToEpochMsInZone(parts, 'Not/AZone')).toBe(Date.UTC(2026, 11, 16, 16, 13, 20));
  });
});
