import { describe, expect, it } from 'vitest';
import {
  formatByPattern,
  FormatPatternError,
  isValidPattern,
  parseByPattern,
  parseDateTimeInput,
  parseIsoDateTime,
} from '../../src/lib/format-parser';

/**
 * 记号引擎的单测（tasks.md T035）。
 *
 * 覆盖：格式化、解析、未知记号明确报错、非法时区回退 `UTC`、
 * AM/PM 手算（无 `U+202F`）、无时区信息按**本地时区**解析。
 *
 * ⚠️ MUST NOT 依赖进程 TZ —— 所有断言都显式传 `timeZone`（唯一依赖本地时区的
 * 断言用「本地时区 = UTC」的基准瞬时，因为 vitest 顶层固定了 `TZ=UTC`）。
 */

/** 基准瞬时：UTC 2024-01-08T04:00:00Z。 */
const BASE_EPOCH_MS = Date.UTC(2024, 0, 8, 4, 0, 0);

describe('formatByPattern —— 各记号', () => {
  it('YYYY / YY', () => {
    expect(formatByPattern(BASE_EPOCH_MS, 'UTC', 'YYYY')).toBe('2024');
    expect(formatByPattern(BASE_EPOCH_MS, 'UTC', 'YY')).toBe('24');
  });

  it('MM / M', () => {
    expect(formatByPattern(BASE_EPOCH_MS, 'UTC', 'MM')).toBe('01');
    expect(formatByPattern(BASE_EPOCH_MS, 'UTC', 'M')).toBe('1');
  });

  it('DD / D', () => {
    expect(formatByPattern(BASE_EPOCH_MS, 'UTC', 'DD')).toBe('08');
    expect(formatByPattern(BASE_EPOCH_MS, 'UTC', 'D')).toBe('8');
  });

  it('HH / H', () => {
    expect(formatByPattern(BASE_EPOCH_MS, 'UTC', 'HH')).toBe('04');
    expect(formatByPattern(BASE_EPOCH_MS, 'UTC', 'H')).toBe('4');
  });

  it('mm / m', () => {
    expect(formatByPattern(BASE_EPOCH_MS, 'UTC', 'mm')).toBe('00');
    expect(formatByPattern(BASE_EPOCH_MS, 'UTC', 'm')).toBe('0');
  });

  it('ss / s', () => {
    expect(formatByPattern(BASE_EPOCH_MS, 'UTC', 'ss')).toBe('00');
    expect(formatByPattern(BASE_EPOCH_MS, 'UTC', 's')).toBe('0');
  });

  it('SSS —— 三位毫秒', () => {
    expect(formatByPattern(BASE_EPOCH_MS + 123, 'UTC', 'SSS')).toBe('123');
  });

  it('A / a —— AM/PM 手算', () => {
    const afternoon = Date.UTC(2024, 0, 8, 16, 0, 0);
    expect(formatByPattern(afternoon, 'UTC', 'A')).toBe('PM');
    expect(formatByPattern(afternoon, 'UTC', 'a')).toBe('pm');
    expect(formatByPattern(BASE_EPOCH_MS, 'UTC', 'A')).toBe('AM');
    expect(formatByPattern(BASE_EPOCH_MS, 'UTC', 'a')).toBe('am');
  });

  it('h / hh —— 12 小时制', () => {
    const afternoon = Date.UTC(2024, 0, 8, 16, 30, 0);
    expect(formatByPattern(afternoon, 'UTC', 'h')).toBe('4');
    expect(formatByPattern(afternoon, 'UTC', 'hh')).toBe('04');
    expect(formatByPattern(BASE_EPOCH_MS, 'UTC', 'h')).toBe('4');
  });

  it('Z / ZZ —— UTC 偏移的两种形态', () => {
    expect(formatByPattern(BASE_EPOCH_MS, 'Asia/Shanghai', 'Z')).toBe('+0800');
    expect(formatByPattern(BASE_EPOCH_MS, 'Asia/Shanghai', 'ZZ')).toBe('+08:00');
    expect(formatByPattern(BASE_EPOCH_MS, 'America/New_York', 'Z')).toBe('-0500');
    expect(formatByPattern(BASE_EPOCH_MS, 'America/New_York', 'ZZ')).toBe('-05:00');
  });

  it('非 ASCII 字符当字面量', () => {
    expect(formatByPattern(BASE_EPOCH_MS, 'UTC', 'YYYY年MM月DD日')).toBe('2024年01月08日');
  });

  it('AM/PM 手算 —— 不含 U+202F 窄空格', () => {
    const text = formatByPattern(BASE_EPOCH_MS, 'UTC', 'h:mm A');
    expect(text).toBe('4:00 AM');
    expect(text).not.toContain('\u202F');
  });
});

describe('formatByPattern —— 非法时区回退 UTC', () => {
  it('非法时区 ID 不抛 RangeError，而是按 UTC 渲染', () => {
    expect(() => formatByPattern(BASE_EPOCH_MS, 'Not/AZone', 'YYYY-MM-DD HH:mm:ss')).not.toThrow();
    expect(formatByPattern(BASE_EPOCH_MS, 'Not/AZone', 'YYYY-MM-DD HH:mm:ss')).toBe(
      '2024-01-08 04:00:00',
    );
  });
});

describe('未知记号 MUST 明确报错', () => {
  it('格式化时抛出 FormatPatternError', () => {
    expect(() => formatByPattern(BASE_EPOCH_MS, 'UTC', 'YYYY-QQ-QQ')).toThrow(FormatPatternError);
  });

  it('解析时同样抛出（那是配置错误，不是解析失败）', () => {
    expect(() => parseByPattern('2024-01-08', 'YYYY-QQ-QQ')).toThrow(FormatPatternError);
  });

  it('isValidPattern 返回 false 而不是抛错', () => {
    expect(isValidPattern('YYYY-QQ-QQ')).toBe(false);
    expect(isValidPattern('YYYY-MM-DD')).toBe(true);
    expect(isValidPattern('')).toBe(false);
  });
});

describe('parseByPattern —— 各记号', () => {
  it('按 ISO 格式解析', () => {
    expect(parseByPattern('2024-01-08 04:00:00', 'YYYY-MM-DD HH:mm:ss')).toBe(BASE_EPOCH_MS);
  });

  it('按 12 小时制 + AM/PM 解析', () => {
    const afternoon = Date.UTC(2024, 0, 8, 16, 30, 0);
    expect(parseByPattern('01/08/2024 4:30 PM', 'MM/DD/YYYY h:mm A')).toBe(afternoon);
    expect(parseByPattern('01/08/2024 12:00 AM', 'MM/DD/YYYY h:mm A')).toBe(
      Date.UTC(2024, 0, 8, 0, 0, 0),
    );
  });

  it('按带偏移的格式解析（按其自带时区理解）', () => {
    expect(parseByPattern('2024-01-08 12:00:00 +0800', 'YYYY-MM-DD HH:mm:ss Z')).toBe(
      BASE_EPOCH_MS,
    );
    expect(parseByPattern('2024-01-08 12:00:00 +08:00', 'YYYY-MM-DD HH:mm:ss ZZ')).toBe(
      BASE_EPOCH_MS,
    );
  });

  it('两位年份按 20xx 理解', () => {
    expect(parseByPattern('24-01-08', 'YY-MM-DD')).toBe(Date.UTC(2024, 0, 8));
  });

  it('文本不匹配时返回 null（不抛错）', () => {
    expect(parseByPattern('2026-12-16 16:13:20', 'MM/DD/YYYY h:mm A')).toBeNull();
  });

  it('非法日期返回 null', () => {
    expect(parseByPattern('2024-02-30 04:00:00', 'YYYY-MM-DD HH:mm:ss')).toBeNull();
    expect(parseByPattern('2024-13-08 04:00:00', 'YYYY-MM-DD HH:mm:ss')).toBeNull();
    expect(parseByPattern('2024-01-08 25:00:00', 'YYYY-MM-DD HH:mm:ss')).toBeNull();
  });
});

describe('无时区信息按本地时区解析', () => {
  it('与本地时区的墙上时间一致（vitest 顶层固定 TZ=UTC）', () => {
    const parsed = parseByPattern('2026-12-16 16:13:20', 'YYYY-MM-DD HH:mm:ss');

    expect(parsed).toBe(Date.UTC(2026, 11, 16, 16, 13, 20));
  });
});

describe('parseIsoDateTime —— 严格校验', () => {
  it('接受带 Z 的 ISO', () => {
    expect(parseIsoDateTime('2024-01-08T04:00:00Z')).toBe(BASE_EPOCH_MS);
    expect(parseIsoDateTime('2024-01-08T04:00:00.123Z')).toBe(BASE_EPOCH_MS + 123);
  });

  it('接受带 UTC 偏移的 ISO（按其自带时区理解）', () => {
    expect(parseIsoDateTime('2024-01-08T12:00:00+08:00')).toBe(BASE_EPOCH_MS);
    expect(parseIsoDateTime('2024-01-08T12:00:00+0800')).toBe(BASE_EPOCH_MS);
  });

  it('MUST NOT 使用 Date.parse 的宽松回退', () => {
    expect(parseIsoDateTime('Dec 8, 2024')).toBeNull();
    expect(parseIsoDateTime('2024/01/08')).toBeNull();
    expect(parseIsoDateTime('2024-01-08T04:00:00 UTC')).toBeNull();
    expect(parseIsoDateTime('not a date')).toBeNull();
  });

  it('非法值返回 null', () => {
    expect(parseIsoDateTime('2024-02-30')).toBeNull();
    expect(parseIsoDateTime('2024-13-08')).toBeNull();
    expect(parseIsoDateTime('2024-01-08T25:00:00Z')).toBeNull();
  });

  it('不带时区信息的 ISO 按本地时区理解', () => {
    expect(parseIsoDateTime('2026-12-16T16:13:20')).toBe(Date.UTC(2026, 11, 16, 16, 13, 20));
  });
});

describe('parseDateTimeInput —— 当前格式优先、ISO 兜底', () => {
  it('当前格式能解析时走当前格式', () => {
    expect(parseDateTimeInput('2024-01-08 04:00:00', 'YYYY-MM-DD HH:mm:ss')).toEqual({
      epochMs: BASE_EPOCH_MS,
      source: 'pattern',
    });
  });

  it('当前格式失败时回退 ISO', () => {
    expect(parseDateTimeInput('2024-01-08T04:00:00Z', 'MM/DD/YYYY h:mm A')).toEqual({
      epochMs: BASE_EPOCH_MS,
      source: 'iso',
    });
  });

  it('两种都失败时返回 null', () => {
    expect(parseDateTimeInput('not a date', 'MM/DD/YYYY h:mm A')).toBeNull();
    expect(parseDateTimeInput('', 'MM/DD/YYYY h:mm A')).toBeNull();
  });
});
