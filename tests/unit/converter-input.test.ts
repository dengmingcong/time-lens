import { describe, expect, it } from 'vitest';
import {
  buildDatetimePrefill,
  buildRefreshText,
  buildTimestampPrefill,
  DATETIME_ERROR,
  parseDatetimeInput,
  parseTimestampInput,
  TIMESTAMP_ERROR,
} from '../../src/components/converter-actions';

/**
 * 双向转换器的纯逻辑单测（tasks.md T037 / T101；FR-029~FR-035、FR-062）。
 *
 * 覆盖：左模式预填形态、刷新后形态保持、非法输入给出**英文**提示且不清空输入；
 * 右模式（Date & Time）= 墙上时间按**所选输入时区**理解。
 */

/** 基准瞬时：UTC 2024-01-08T04:00:00.123Z。 */
const BASE_EPOCH_MS = Date.UTC(2024, 0, 8, 4, 0, 0, 123);

describe('左模式（Timestamp）预填形态', () => {
  it('预填 = 10 位整数 + 三位小数', () => {
    const text = buildTimestampPrefill(BASE_EPOCH_MS);

    expect(text).toBe('1704686400.123');
    expect(text).toMatch(/^\d{10}\.\d{3}$/);
  });
});

describe('刷新后一律回到默认形态（10 位 + 三位小数）', () => {
  it('输入框里是 10 位 → 刷新后仍是 10 位 + 小数', () => {
    const text = buildRefreshText('timestamp', BASE_EPOCH_MS, { timezoneId: 'UTC' });

    expect(text).toBe('1704686400.123');
  });

  it('输入框里是 13 位 → 刷新后**变回** 10 位 + 小数', () => {
    const text = buildRefreshText('timestamp', BASE_EPOCH_MS, { timezoneId: 'UTC' });

    expect(text).toBe('1704686400.123');
    expect(text).not.toBe('1704686400123');
  });

  it('输入框里是带小数的 → 刷新后仍是 10 位 + 三位小数', () => {
    const text = buildRefreshText('timestamp', BASE_EPOCH_MS, { timezoneId: 'UTC' });

    expect(text).toBe('1704686400.123');
  });

  it('刷新结果的形态 MUST 与预填**一致**（都是默认形态）', () => {
    expect(buildRefreshText('timestamp', BASE_EPOCH_MS, { timezoneId: 'UTC' })).toBe(
      buildTimestampPrefill(BASE_EPOCH_MS),
    );
  });
});

describe('时间戳方向的解析失败', () => {
  it('给出英文提示', () => {
    const result = parseTimestampInput('abc');

    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toBe(TIMESTAMP_ERROR);
    expect(TIMESTAMP_ERROR).toMatch(/^[A-Z]/);
  });

  it('多段数字同样视为非法', () => {
    expect(parseTimestampInput('1 2 3').ok).toBe(false);
  });

  it('合法输入解析出正确的毫秒值', () => {
    const result = parseTimestampInput('1765900000');

    expect(result).toEqual({ ok: true, epochMs: 1765900000000, source: 'timestamp' });
  });
});

describe('右模式（Date & Time）预填与解析', () => {
  it('预填 = 所选输入时区下的当前时刻（墙上时间，不带时区）', () => {
    expect(buildDatetimePrefill(BASE_EPOCH_MS, 'UTC')).toBe('2024-01-08T04:00:00');
    expect(buildDatetimePrefill(BASE_EPOCH_MS, 'Asia/Shanghai')).toBe('2024-01-08T12:00:00');
    expect(buildDatetimePrefill(BASE_EPOCH_MS, 'America/New_York')).toBe('2024-01-07T23:00:00');
  });

  it('预填形态是原生日期时间选择控件的值（YYYY-MM-DDTHH:mm:ss）', () => {
    expect(buildDatetimePrefill(BASE_EPOCH_MS, 'UTC')).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/,
    );
  });

  it('墙上时间按所选输入时区理解', () => {
    const utc = parseDatetimeInput('2024-01-08T04:00:00', 'UTC');
    const shanghai = parseDatetimeInput('2024-01-08T04:00:00', 'Asia/Shanghai');

    expect(utc).toEqual({ ok: true, epochMs: Date.UTC(2024, 0, 8, 4, 0, 0) });
    expect(shanghai).toEqual({ ok: true, epochMs: Date.UTC(2024, 0, 7, 20, 0, 0) });
  });

  it('秒可省略', () => {
    const result = parseDatetimeInput('2024-01-08T04:00', 'UTC');

    expect(result).toEqual({ ok: true, epochMs: Date.UTC(2024, 0, 8, 4, 0, 0) });
  });

  it('非法值给出英文提示', () => {
    const result = parseDatetimeInput('not a date', 'UTC');

    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toBe(DATETIME_ERROR);
    expect(DATETIME_ERROR).toMatch(/^[A-Z]/);
  });

  it('空值不报错（用户正在输入 / 清空）', () => {
    const result = parseDatetimeInput('', 'UTC');

    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toBe('');
  });

  it('非法日期 / 时间被拒绝', () => {
    expect(parseDatetimeInput('2024-02-30T04:00:00', 'UTC').ok).toBe(false);
    expect(parseDatetimeInput('2024-13-01T04:00:00', 'UTC').ok).toBe(false);
    expect(parseDatetimeInput('2024-01-08T25:00:00', 'UTC').ok).toBe(false);
  });

  it('刷新时回填所选输入时区下的当前时刻', () => {
    const text = buildRefreshText('datetime', BASE_EPOCH_MS, {
      timezoneId: 'Asia/Shanghai',
    });

    expect(text).toBe('2024-01-08T12:00:00');
  });
});
