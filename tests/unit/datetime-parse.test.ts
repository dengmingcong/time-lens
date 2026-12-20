import { describe, expect, it } from 'vitest';
import { parseDateTimeInput } from '../../src/lib/format-parser';
import { parseDatetimeInput } from '../../src/components/converter-actions';

/**
 * 右方向（Datetime）的解析语义单测（tasks.md T045 / FR-033）。
 *
 * 覆盖：先按当前所选格式解析、失败后再按 ISO 解析、两种都能解析时当前格式优先、
 * 带 `Z` 或 UTC 偏移的 ISO 按其自带时区理解、不带时区信息的按**浏览器本地时区**
 * 理解、两种都解析失败返回 null。
 *
 * ⚠️ vitest 顶层固定 `TZ=UTC` —— 「本地时区」即 UTC。
 */

const ISO_PATTERN = 'YYYY-MM-DD HH:mm:ss';

describe('解析顺序', () => {
  it('当前格式能解析时走当前格式', () => {
    const result = parseDateTimeInput('2026-12-16 16:13:20', ISO_PATTERN);

    expect(result).not.toBeNull();
    expect(result?.source).toBe('pattern');
    expect(result?.epochMs).toBe(Date.UTC(2026, 11, 16, 16, 13, 20));
  });

  it('当前格式失败时回退 ISO 解析', () => {
    const result = parseDatetimeInput('2026-12-16T16:13:20Z', 'MM/DD/YYYY h:mm A');

    expect(result.ok).toBe(true);
    expect(result.ok === true && result.source).toBe('iso');
    expect(result.ok === true && result.epochMs).toBe(Date.UTC(2026, 11, 16, 16, 13, 20));
  });

  it('两种都能解析时当前格式优先', () => {
    // "2026-12-16" 既能被 ISO 解析，也能被 YYYY-MM-DD 解析
    const result = parseDateTimeInput('2026-12-16', 'YYYY-MM-DD');

    expect(result?.source).toBe('pattern');
  });

  it('两种都解析失败时返回 null', () => {
    expect(parseDatetimeInput('not a date', 'MM/DD/YYYY h:mm A').ok).toBe(false);
    expect(parseDatetimeInput('2026-13-45 99:99:99', ISO_PATTERN).ok).toBe(false);
  });
});

describe('时区信息的处理', () => {
  it('带 Z 的 ISO 按其自带时区理解，不受本地时区影响', () => {
    const result = parseDatetimeInput('2026-12-16T16:13:20Z', ISO_PATTERN);

    expect(result.ok && result.epochMs).toBe(Date.UTC(2026, 11, 16, 16, 13, 20));
  });

  it('带 UTC 偏移的 ISO 按其自带时区理解', () => {
    const result = parseDatetimeInput('2026-12-16T16:13:20+08:00', ISO_PATTERN);

    expect(result.ok && result.epochMs).toBe(Date.UTC(2026, 11, 16, 8, 13, 20));
  });

  it('不带时区信息的按浏览器本地时区理解', () => {
    const result = parseDatetimeInput('2026-12-16 16:13:20', ISO_PATTERN);

    expect(result.ok && result.epochMs).toBe(Date.UTC(2026, 11, 16, 16, 13, 20));
  });

  it('本地时区解析与 Date.parse 的本地语义一致', () => {
    const text = '2026-12-16T16:13:20';
    const parsed = parseDateTimeInput(text, ISO_PATTERN);

    expect(parsed?.epochMs).toBe(Date.parse(text));
  });
});

describe('parseDateTimeInput —— 引擎层的组合解析', () => {
  it('返回命中的来源', () => {
    expect(parseDateTimeInput('2026-12-16 16:13:20', ISO_PATTERN)).toEqual({
      epochMs: Date.UTC(2026, 11, 16, 16, 13, 20),
      source: 'pattern',
    });
    expect(parseDateTimeInput('2026-12-16T16:13:20Z', 'MM/DD/YYYY')).toEqual({
      epochMs: Date.UTC(2026, 11, 16, 16, 13, 20),
      source: 'iso',
    });
  });

  it('空串返回 null', () => {
    expect(parseDateTimeInput('   ', ISO_PATTERN)).toBeNull();
  });
});
