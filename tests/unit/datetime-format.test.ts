import { afterEach, describe, expect, it } from 'vitest';
import { formatDateTime, formatUtcOffset, formatZoneLine } from '../../src/lib/datetime-format';

/**
 * 日期时间渲染的单测。
 *
 * v0.4.0 的变化：输入从「固定预设 ID」变为「用户自维护的格式串」——
 * 但**渲染规则不变**：locale 无关、AM/PM 手算、偏移量格式不变。
 */

/** 基准瞬时：UTC 2024-01-08T04:00:00Z。 */
const BASE_EPOCH_MS = Date.UTC(2024, 0, 8, 4, 0, 0);
/** 同一年的 7 月瞬时（用于美国夏令时）。 */
const JULY_EPOCH_MS = Date.UTC(2024, 6, 8, 4, 0, 0);
/** 上海时间午夜：UTC 2024-01-07T16:00:00Z。 */
const SHANGHAI_MIDNIGHT_MS = Date.UTC(2024, 0, 7, 16, 0, 0);
/** 上海时间 13:00：UTC 2024-01-08T05:00:00Z。 */
const SHANGHAI_AFTERNOON_MS = Date.UTC(2024, 0, 8, 5, 0, 0);

/** v0.3.0 的 4 个固定预设 → v0.4.0 的格式串。 */
const ISO = 'YYYY-MM-DD HH:mm:ss';
const US = 'MM/DD/YYYY h:mm A';
const EU = 'DD/MM/YYYY HH:mm:ss';
const LONG = 'YYYY年MM月DD日 HH:mm:ss';

describe('formatDateTime —— 基准瞬时', () => {
  it('四种格式在 Asia/Shanghai 的输出与基准一致', () => {
    expect(formatDateTime(BASE_EPOCH_MS, 'Asia/Shanghai', ISO)).toBe('2024-01-08 12:00:00');
    expect(formatDateTime(BASE_EPOCH_MS, 'Asia/Shanghai', US)).toBe('01/08/2024 12:00 PM');
    expect(formatDateTime(BASE_EPOCH_MS, 'Asia/Shanghai', EU)).toBe('08/01/2024 12:00:00');
    expect(formatDateTime(BASE_EPOCH_MS, 'Asia/Shanghai', LONG)).toBe('2024年01月08日 12:00:00');
  });

  it('四种格式在 America/New_York 的输出与基准一致', () => {
    expect(formatDateTime(BASE_EPOCH_MS, 'America/New_York', ISO)).toBe('2024-01-07 23:00:00');
    expect(formatDateTime(BASE_EPOCH_MS, 'America/New_York', US)).toBe('01/07/2024 11:00 PM');
    expect(formatDateTime(BASE_EPOCH_MS, 'America/New_York', EU)).toBe('07/01/2024 23:00:00');
    expect(formatDateTime(BASE_EPOCH_MS, 'America/New_York', LONG)).toBe('2024年01月07日 23:00:00');
  });
});

describe('formatDateTime —— 边界表', () => {
  it('午夜 00:xx', () => {
    expect(formatDateTime(SHANGHAI_MIDNIGHT_MS, 'Asia/Shanghai', ISO)).toBe('2024-01-08 00:00:00');
    expect(formatDateTime(SHANGHAI_MIDNIGHT_MS, 'Asia/Shanghai', US)).toBe('01/08/2024 12:00 AM');
  });

  it('正午 12:xx', () => {
    expect(formatDateTime(BASE_EPOCH_MS, 'Asia/Shanghai', ISO)).toBe('2024-01-08 12:00:00');
    expect(formatDateTime(BASE_EPOCH_MS, 'Asia/Shanghai', US)).toBe('01/08/2024 12:00 PM');
  });

  it('下午 13:xx —— 12 小时制小时不补零', () => {
    expect(formatDateTime(SHANGHAI_AFTERNOON_MS, 'Asia/Shanghai', ISO)).toBe('2024-01-08 13:00:00');
    expect(formatDateTime(SHANGHAI_AFTERNOON_MS, 'Asia/Shanghai', US)).toBe('01/08/2024 1:00 PM');
  });

  it('半小时时区 Asia/Kolkata', () => {
    expect(formatDateTime(BASE_EPOCH_MS, 'Asia/Kolkata', ISO)).toBe('2024-01-08 09:30:00');
    expect(formatDateTime(BASE_EPOCH_MS, 'Asia/Kolkata', US)).toBe('01/08/2024 9:30 AM');
  });

  it('午夜不会输出 24:00（hourCycle 必须是 h23）', () => {
    expect(formatDateTime(SHANGHAI_MIDNIGHT_MS, 'Asia/Shanghai', ISO)).not.toContain('24:');
  });

  it('AM/PM 手算 —— 不含 U+202F 窄空格', () => {
    const text = formatDateTime(BASE_EPOCH_MS, 'Asia/Shanghai', US);
    expect(text).toContain(' PM');
    expect(text).not.toContain('\u202F');
  });
});

describe('formatDateTime —— 与运行环境无关', () => {
  const originalTz = process.env.TZ;

  afterEach(() => {
    if (originalTz === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = originalTz;
    }
  });

  it('在 TZ=Asia/Tokyo / America/New_York / UTC 下输出完全相同', () => {
    const snapshots: string[] = [];

    for (const tz of ['Asia/Tokyo', 'America/New_York', 'UTC']) {
      process.env.TZ = tz;
      snapshots.push(
        [
          formatDateTime(BASE_EPOCH_MS, 'Asia/Shanghai', ISO),
          formatDateTime(BASE_EPOCH_MS, 'America/New_York', US),
          formatDateTime(BASE_EPOCH_MS, 'Asia/Kolkata', LONG),
          formatUtcOffset(BASE_EPOCH_MS, 'America/New_York'),
        ].join(' | '),
      );
    }

    expect(new Set(snapshots).size).toBe(1);
    expect(snapshots[0]).toBe(
      '2024-01-08 12:00:00 | 01/07/2024 11:00 PM | 2024年01月08日 09:30:00 | -0500',
    );
  });

  it('进程时区确实生效（保证上一条断言不是空转）', () => {
    process.env.TZ = 'Asia/Tokyo';
    const tokyoHour = new Date(BASE_EPOCH_MS).getHours();
    process.env.TZ = 'America/New_York';
    const newYorkHour = new Date(BASE_EPOCH_MS).getHours();

    expect(tokyoHour).not.toBe(newYorkHour);
  });
});

describe('formatUtcOffset —— 偏移量格式契约', () => {
  it('7 个基准', () => {
    expect(formatUtcOffset(BASE_EPOCH_MS, 'Asia/Shanghai')).toBe('+0800');
    expect(formatUtcOffset(BASE_EPOCH_MS, 'Asia/Kolkata')).toBe('+0530');
    expect(formatUtcOffset(BASE_EPOCH_MS, 'America/New_York')).toBe('-0500');
    expect(formatUtcOffset(JULY_EPOCH_MS, 'America/New_York')).toBe('-0400');
    expect(formatUtcOffset(BASE_EPOCH_MS, 'America/St_Johns')).toBe('-0330');
    expect(formatUtcOffset(BASE_EPOCH_MS, 'Pacific/Chatham')).toBe('+1345');
    expect(formatUtcOffset(BASE_EPOCH_MS, 'UTC')).toBe('+0000');
  });

  it('零偏移用 +0000，不用 Z 也不用 -0000', () => {
    expect(formatUtcOffset(BASE_EPOCH_MS, 'UTC')).toBe('+0000');
    expect(formatUtcOffset(BASE_EPOCH_MS, 'UTC')).not.toBe('-0000');
  });

  it('小时与分钟均补零到 2 位', () => {
    expect(formatUtcOffset(BASE_EPOCH_MS, 'Asia/Kathmandu')).toBe('+0545');
    expect(formatUtcOffset(BASE_EPOCH_MS, 'Asia/Kathmandu')).toMatch(/^[+-]\d{4}$/);
  });
});

describe('formatZoneLine', () => {
  it('组合日期时间与偏移量', () => {
    expect(formatZoneLine(BASE_EPOCH_MS, 'Asia/Shanghai', ISO)).toEqual({
      dateTimeText: '2024-01-08 12:00:00',
      offsetText: '+0800',
    });
  });
});
