import { describe, expect, it } from 'vitest';

import {
  formatByPattern,
  parseByPattern,
  SUPPORTED_FORMAT_TOKENS,
} from '../../src/lib/format-parser';
import { FORMAT_TOKEN_DOCS } from '../../src/lib/format-tokens';

/**
 * 记号引擎 —— **扩展后的记号集**（2026-12-27 用户反馈轮）。
 *
 * 用户反馈：「view all tokens 应该展示语言支持的**所有的** token，现在还不全。」
 *
 * 覆盖：
 *
 * 1. 每个记号都能**渲染**出东西（且不抛错）；
 * 2. 新增的记号（月份名 / 星期 / 序数 / 年内日 / 季度 / Unix）渲染正确；
 * 3. 名字类记号可以**解析**回来；
 * 4. 星期与季度是**推出来的**（不由输入决定）。
 */

/** 用来验算的时刻：2026-12-27 09:03:05.123 UTC（星期日）。 */
const EPOCH = Date.UTC(2026, 11, 27, 9, 3, 5, 123);

describe('全部记号都能渲染', () => {
  it('每一个记号 MUST 渲染得出东西（MUST NOT 抛错）', () => {
    for (const token of SUPPORTED_FORMAT_TOKENS) {
      const output = formatByPattern(EPOCH, 'UTC', token);
      expect({ token, output }).toEqual({ token, output: expect.any(String) });
      expect(output.length).toBeGreaterThan(0);
    }
  });

  it('记号集 MUST 与**说明书**一一对应（MUST NOT 各抄一份）', () => {
    expect([...FORMAT_TOKEN_DOCS.map((doc) => doc.token)].sort()).toEqual(
      [...SUPPORTED_FORMAT_TOKENS].sort(),
    );
  });
});

describe('新增记号的渲染', () => {
  const cases: [string, string][] = [
    ['MMMM', 'December'],
    ['MMM', 'Dec'],
    ['Do', '27th'],
    ['DDDD', '361'],
    ['DDD', '361'],
    ['dddd', 'Sunday'],
    ['ddd', 'Sun'],
    ['d', '0'],
    ['Q', '4'],
    ['X', String(Math.floor(EPOCH / 1000))],
    ['x', String(EPOCH)],
    ['YYYY MMMM Do dddd', '2026 December 27th Sunday'],
    ['ddd, MMM D YYYY', 'Sun, Dec 27 2026'],
  ];

  it.each(cases)('%s → %s', (pattern, expected) => {
    expect(formatByPattern(EPOCH, 'UTC', pattern)).toBe(expected);
  });
});

describe('新增记号的解析', () => {
  it('月份**名字** MUST 能解析回来', () => {
    expect(parseByPattern('2026 December 27', 'YYYY MMMM DD')).toBe(Date.UTC(2026, 11, 27));
    expect(parseByPattern('2026 Dec 27', 'YYYY MMM DD')).toBe(Date.UTC(2026, 11, 27));
  });

  it('序数日 MUST 能解析回来', () => {
    expect(parseByPattern('2026-12-27th', 'YYYY-MM-Do')).toBe(Date.UTC(2026, 11, 27));
    expect(parseByPattern('2026-12-1st', 'YYYY-MM-Do')).toBe(Date.UTC(2026, 11, 1));
    expect(parseByPattern('2026-12-2nd', 'YYYY-MM-Do')).toBe(Date.UTC(2026, 11, 2));
    expect(parseByPattern('2026-12-3rd', 'YYYY-MM-Do')).toBe(Date.UTC(2026, 11, 3));
  });

  it('年内日 MUST 能解析回来', () => {
    expect(parseByPattern('2026 361', 'YYYY DDD')).toBe(Date.UTC(2026, 11, 27));
  });

  it('Unix 记号 MUST **直接就是那个时刻**', () => {
    expect(parseByPattern(String(EPOCH), 'x')).toBe(EPOCH);
    expect(parseByPattern(String(Math.floor(EPOCH / 1000)), 'X')).toBe(
      Math.floor(EPOCH / 1000) * 1000,
    );
  });

  it('季度在没有月份记号时 MUST 能推出月份', () => {
    expect(parseByPattern('2026 4', 'YYYY Q')).toBe(Date.UTC(2026, 9, 1));
  });

  it('星期记号 MUST **只参与匹配**，MUST NOT 决定日期', () => {
    // 星期是由日期**推出来**的 → 只有年 + 星期时，日期就是那一年的 1 月 1 日
    expect(parseByPattern('2026 Sunday', 'YYYY dddd')).toBe(Date.UTC(2026, 0, 1));
    // 文本里的那个词必须**真的是个星期名**（否则与格式串对不上 → 解析失败）
    expect(parseByPattern('2026 Sunday', 'YYYY dddd')).not.toBeNull();
    expect(parseByPattern('2026 Funday', 'YYYY dddd')).toBeNull();
  });
});
