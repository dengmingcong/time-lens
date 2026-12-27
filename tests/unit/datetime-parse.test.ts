import { describe, expect, it } from 'vitest';
import { parseDateTimeInput } from '../../src/lib/format-parser';
import { parseDatetimeInput } from '../../src/components/converter-actions';

/**
 * 右方向（Date & Time）的理解语义单测（tasks.md T101；FR-033 / FR-062）。
 *
 * 覆盖：输入是**墙上时间**（原生日期时间选择控件的值），按**所选输入时区**理解；
 * 非法值给出英文提示；空值不报错。
 *
 * ⚠️ vitest 顶层固定 `TZ=UTC` —— 「浏览器本地时区」即 UTC。
 */

const ISO_PATTERN = 'YYYY-MM-DD HH:mm:ss';

describe('引擎层的组合解析（格式优先、ISO 兜底）仍然可用', () => {
  it('当前格式能解析时走当前格式', () => {
    const result = parseDateTimeInput('2026-12-16 16:13:20', ISO_PATTERN);

    expect(result).not.toBeNull();
    expect(result?.source).toBe('pattern');
    expect(result?.epochMs).toBe(Date.UTC(2026, 11, 16, 16, 13, 20));
  });

  it('当前格式失败时回退 ISO 解析', () => {
    const result = parseDateTimeInput('2026-12-16T16:13:20Z', 'MM/DD/YYYY h:mm A');

    expect(result?.source).toBe('iso');
    expect(result?.epochMs).toBe(Date.UTC(2026, 11, 16, 16, 13, 20));
  });

  it('两种都解析失败时返回 null', () => {
    expect(parseDateTimeInput('not a date', 'MM/DD/YYYY h:mm A')).toBeNull();
    expect(parseDateTimeInput('   ', ISO_PATTERN)).toBeNull();
  });

  it('带 Z 的 ISO 按其自带时区理解，不受本地时区影响', () => {
    const result = parseDateTimeInput('2026-12-16T16:13:20Z', ISO_PATTERN);

    expect(result?.epochMs).toBe(Date.UTC(2026, 11, 16, 16, 13, 20));
  });

  it('不带时区信息的按浏览器本地时区理解', () => {
    const result = parseDateTimeInput('2026-12-16 16:13:20', ISO_PATTERN);

    expect(result?.epochMs).toBe(Date.UTC(2026, 11, 16, 16, 13, 20));
  });
});

describe('Date & Time 方向的输入按所选输入时区理解', () => {
  it('UTC', () => {
    const result = parseDatetimeInput('2026-12-16T16:13:20', 'UTC');

    expect(result).toEqual({ ok: true, epochMs: Date.UTC(2026, 11, 16, 16, 13, 20) });
  });

  it('Asia/Shanghai', () => {
    const result = parseDatetimeInput('2026-12-16T16:13:20', 'Asia/Shanghai');

    expect(result).toEqual({ ok: true, epochMs: Date.UTC(2026, 11, 16, 8, 13, 20) });
  });

  it('换一个时区 → 同一个墙上时间对应另一个瞬时', () => {
    const utc = parseDatetimeInput('2026-12-16T16:13:20', 'UTC');
    const newYork = parseDatetimeInput('2026-12-16T16:13:20', 'America/New_York');

    expect(utc.ok && newYork.ok).toBe(true);
    expect(utc.ok && newYork.ok && newYork.epochMs - utc.epochMs).toBe(5 * 60 * 60 * 1000);
  });

  it('非法值给出英文提示', () => {
    const result = parseDatetimeInput('not a date', 'UTC');

    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toMatch(/^[A-Z]/);
  });

  it('空值不报错（用户正在输入 / 清空）', () => {
    const result = parseDatetimeInput('', 'UTC');

    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toBe('');
  });
});
