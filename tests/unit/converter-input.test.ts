import { describe, expect, it } from 'vitest';
import {
  buildDatetimePrefill,
  buildRefreshText,
  buildTimestampPrefill,
  DATETIME_ERROR,
  parseDatetimeInput,
  parseTimestampInput,
  resolveTimestampShape,
  TIMESTAMP_ERROR,
} from '../../src/components/converter-actions';

/**
 * 双向转换器的纯逻辑单测（tasks.md T037 / FR-029~FR-035）。
 *
 * 覆盖：左模式预填形态、刷新后形态保持、非法输入给出**英文**提示且不清空输入。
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

describe('刷新后保持用户粘贴的形态', () => {
  it('10 位 → 仍为 10 位', () => {
    const shape = resolveTimestampShape('1765900000', 'seconds10fraction');
    const text = buildRefreshText('timestamp', BASE_EPOCH_MS, {
      shape,
      pattern: 'YYYY-MM-DD HH:mm:ss',
      source: null,
    });

    expect(shape).toBe('seconds10');
    expect(text).toBe('1704686400');
  });

  it('13 位 → 仍为 13 位', () => {
    const shape = resolveTimestampShape('1765900000000', 'seconds10fraction');
    const text = buildRefreshText('timestamp', BASE_EPOCH_MS, {
      shape,
      pattern: 'YYYY-MM-DD HH:mm:ss',
      source: null,
    });

    expect(shape).toBe('millis13');
    expect(text).toBe('1704686400123');
  });

  it('带小数 → 仍带三位小数', () => {
    const shape = resolveTimestampShape('1765900000.123', 'seconds10');
    const text = buildRefreshText('timestamp', BASE_EPOCH_MS, {
      shape,
      pattern: 'YYYY-MM-DD HH:mm:ss',
      source: null,
    });

    expect(shape).toBe('seconds10fraction');
    expect(text).toBe('1704686400.123');
  });

  it('非法输入时保持原有形态', () => {
    expect(resolveTimestampShape('abc', 'millis13')).toBe('millis13');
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

describe('右模式（Datetime）预填与解析', () => {
  it('预填 = 当前 UTC 时刻的 ISO 表示', () => {
    expect(buildDatetimePrefill(BASE_EPOCH_MS)).toBe('2024-01-08T04:00:00.123Z');
  });

  it('当前格式优先', () => {
    const result = parseDatetimeInput('2024-01-08 04:00:00', 'YYYY-MM-DD HH:mm:ss');

    expect(result).toEqual({ ok: true, epochMs: Date.UTC(2024, 0, 8, 4, 0, 0), source: 'pattern' });
  });

  it('当前格式失败时回退 ISO', () => {
    const result = parseDatetimeInput('2024-01-08T04:00:00Z', 'MM/DD/YYYY h:mm A');

    expect(result).toEqual({ ok: true, epochMs: Date.UTC(2024, 0, 8, 4, 0, 0), source: 'iso' });
  });

  it('两种都失败时给出英文提示', () => {
    const result = parseDatetimeInput('not a date', 'MM/DD/YYYY h:mm A');

    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toBe(DATETIME_ERROR);
  });

  it('刷新时保持 ISO 形态', () => {
    const text = buildRefreshText('datetime', BASE_EPOCH_MS, {
      shape: 'seconds10fraction',
      pattern: 'YYYY-MM-DD HH:mm:ss',
      source: 'iso',
    });

    expect(text).toBe('2024-01-08T04:00:00.123Z');
  });

  it('刷新时保持自定义格式形态', () => {
    const text = buildRefreshText('datetime', BASE_EPOCH_MS, {
      shape: 'seconds10fraction',
      pattern: 'YYYY-MM-DD HH:mm:ss',
      source: 'pattern',
    });

    expect(text).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  });
});
