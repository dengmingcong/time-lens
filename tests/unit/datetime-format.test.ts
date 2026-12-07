import { afterEach, describe, expect, it } from 'vitest';
import {
  FORMAT_PRESETS,
  formatDateTime,
  formatUtcOffset,
  formatZoneLine,
  getFormatPreset,
  isDateTimeFormatId,
} from '../../src/lib/datetime-format';

/** contracts/datetime-format.md §4 的基准瞬时：UTC 2024-01-08T04:00:00Z。 */
const BASE_EPOCH_MS = Date.UTC(2024, 0, 8, 4, 0, 0);
/** 同一年的 7 月瞬时（用于美国夏令时）。 */
const JULY_EPOCH_MS = Date.UTC(2024, 6, 8, 4, 0, 0);
/** 上海时间午夜：UTC 2024-01-07T16:00:00Z。 */
const SHANGHAI_MIDNIGHT_MS = Date.UTC(2024, 0, 7, 16, 0, 0);
/** 上海时间 13:00：UTC 2024-01-08T05:00:00Z。 */
const SHANGHAI_AFTERNOON_MS = Date.UTC(2024, 0, 8, 5, 0, 0);

describe('formatDateTime —— §4 实测基准', () => {
  it('四个预设在 Asia/Shanghai 的输出与基准一致', () => {
    expect(formatDateTime(BASE_EPOCH_MS, 'Asia/Shanghai', 'iso')).toBe('2024-01-08 12:00:00');
    expect(formatDateTime(BASE_EPOCH_MS, 'Asia/Shanghai', 'us')).toBe('01/08/2024 12:00 PM');
    expect(formatDateTime(BASE_EPOCH_MS, 'Asia/Shanghai', 'eu')).toBe('08/01/2024 12:00:00');
    expect(formatDateTime(BASE_EPOCH_MS, 'Asia/Shanghai', 'long')).toBe('2024年01月08日 12:00:00');
  });

  it('四个预设在 America/New_York 的输出与基准一致', () => {
    expect(formatDateTime(BASE_EPOCH_MS, 'America/New_York', 'iso')).toBe('2024-01-07 23:00:00');
    expect(formatDateTime(BASE_EPOCH_MS, 'America/New_York', 'us')).toBe('01/07/2024 11:00 PM');
    expect(formatDateTime(BASE_EPOCH_MS, 'America/New_York', 'eu')).toBe('07/01/2024 23:00:00');
    expect(formatDateTime(BASE_EPOCH_MS, 'America/New_York', 'long')).toBe(
      '2024年01月07日 23:00:00',
    );
  });
});

describe('formatDateTime —— §4 边界表', () => {
  it('午夜 00:xx', () => {
    expect(formatDateTime(SHANGHAI_MIDNIGHT_MS, 'Asia/Shanghai', 'iso')).toBe(
      '2024-01-08 00:00:00',
    );
    expect(formatDateTime(SHANGHAI_MIDNIGHT_MS, 'Asia/Shanghai', 'us')).toBe('01/08/2024 12:00 AM');
  });

  it('正午 12:xx', () => {
    expect(formatDateTime(BASE_EPOCH_MS, 'Asia/Shanghai', 'iso')).toBe('2024-01-08 12:00:00');
    expect(formatDateTime(BASE_EPOCH_MS, 'Asia/Shanghai', 'us')).toBe('01/08/2024 12:00 PM');
  });

  it('下午 13:xx —— 美式格式小时不补零', () => {
    expect(formatDateTime(SHANGHAI_AFTERNOON_MS, 'Asia/Shanghai', 'iso')).toBe(
      '2024-01-08 13:00:00',
    );
    expect(formatDateTime(SHANGHAI_AFTERNOON_MS, 'Asia/Shanghai', 'us')).toBe('01/08/2024 1:00 PM');
  });

  it('半小时时区 Asia/Kolkata', () => {
    expect(formatDateTime(BASE_EPOCH_MS, 'Asia/Kolkata', 'iso')).toBe('2024-01-08 09:30:00');
    expect(formatDateTime(BASE_EPOCH_MS, 'Asia/Kolkata', 'us')).toBe('01/08/2024 9:30 AM');
  });

  it('午夜不会输出 24:00（hourCycle 必须是 h23）', () => {
    expect(formatDateTime(SHANGHAI_MIDNIGHT_MS, 'Asia/Shanghai', 'iso')).not.toContain('24:');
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
          formatDateTime(BASE_EPOCH_MS, 'Asia/Shanghai', 'iso'),
          formatDateTime(BASE_EPOCH_MS, 'America/New_York', 'us'),
          formatDateTime(BASE_EPOCH_MS, 'Asia/Kolkata', 'long'),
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

describe('formatUtcOffset —— §5 偏移量格式契约', () => {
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
    expect(formatZoneLine(BASE_EPOCH_MS, 'Asia/Shanghai', 'iso')).toEqual({
      dateTimeText: '2024-01-08 12:00:00',
      offsetText: '+0800',
    });
  });
});

describe('预设目录 —— §2', () => {
  it('固定 4 个预设，顺序即展示顺序，iso 为首项', () => {
    expect(FORMAT_PRESETS).toHaveLength(4);
    expect(FORMAT_PRESETS.map((preset) => preset.id)).toEqual(['iso', 'us', 'eu', 'long']);
  });

  it('每个预设的 sample 与 §4 基准一致', () => {
    for (const preset of FORMAT_PRESETS) {
      const { dateTimeText, offsetText } = formatZoneLine(
        BASE_EPOCH_MS,
        'Asia/Shanghai',
        preset.id,
      );
      expect(preset.sample).toBe(`${dateTimeText} ${offsetText} Asia/Shanghai`);
    }
  });

  it('每个预设的 pattern 与展示用格式串一致', () => {
    expect(FORMAT_PRESETS.map((preset) => preset.pattern)).toEqual([
      'YYYY-MM-DD HH:mm:ss',
      'MM/DD/YYYY h:mm A',
      'DD/MM/YYYY HH:mm:ss',
      'YYYY年MM月DD日 HH:mm:ss',
    ]);
  });
});

describe('getFormatPreset / isDateTimeFormatId', () => {
  it('按 ID 取预设', () => {
    expect(getFormatPreset('us').pattern).toBe('MM/DD/YYYY h:mm A');
    expect(getFormatPreset('iso').label).toBe('ISO 格式（默认）');
  });

  it('未知 ID 回退到 iso', () => {
    expect(getFormatPreset('unknown' as never).id).toBe('iso');
  });

  it('只接受 4 个受支持的 ID', () => {
    expect(isDateTimeFormatId('iso')).toBe(true);
    expect(isDateTimeFormatId('us')).toBe(true);
    expect(isDateTimeFormatId('eu')).toBe(true);
    expect(isDateTimeFormatId('long')).toBe(true);
    expect(isDateTimeFormatId('custom')).toBe(false);
    expect(isDateTimeFormatId(undefined)).toBe(false);
    expect(isDateTimeFormatId(null)).toBe(false);
    expect(isDateTimeFormatId(42)).toBe(false);
  });
});
