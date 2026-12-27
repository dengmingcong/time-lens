import { describe, expect, it } from 'vitest';
import {
  extractTimestamps,
  MAX_PASTE_LENGTH,
  normalizeTimestampValues,
  parseJsonInput,
  runBatchConversion,
} from '../../src/lib/jmespath-batch';
import samples from '../fixtures/batch-samples.json';

/**
 * JSON 批量转换纯逻辑单测（tasks.md T010）。
 *
 * 覆盖 contracts/batch-conversion.md §10 的**全部 13 条**用例。
 *
 * ⚠️ MUST NOT 依赖宿主环境的时区 —— 所有断言基于 `epochMs` 绝对值。
 */

describe('1. parseJsonInput —— 合法 JSON', () => {
  it('返回 ok: true 与解析后的数据', () => {
    const result = parseJsonInput('{"events":[{"time":1704700800}]}');

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toEqual({ events: [{ time: 1704700800 }] });
    }
  });

  it('非对象的合法 JSON（数组 / 标量）同样被接受', () => {
    expect(parseJsonInput('[1,2,3]').ok).toBe(true);
    expect(parseJsonInput('42').ok).toBe(true);
  });
});

describe('2. parseJsonInput —— 非法 JSON', () => {
  it('返回 json-invalid，且 position 为数字', () => {
    const result = parseJsonInput('{"a":1,}');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('json-invalid');
      expect(typeof result.error.position).toBe('number');
      expect(result.error.position).toBe(7);
      expect(result.error.message).toContain('JSON parse failed');
    }
  });

  it('错误消息带上原始的英文原因', () => {
    const result = parseJsonInput('{"a":1,}');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.message).toContain('Expected double-quoted property name');
    }
  });
});

describe('3. parseJsonInput —— 超过 5 MB 上限', () => {
  it('返回 input-too-large', () => {
    const oversized = 'a'.repeat(MAX_PASTE_LENGTH + 1);
    const result = parseJsonInput(oversized);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('input-too-large');
      expect(result.error.message).toContain('5 MB');
    }
  });

  it('恰好等于上限的文本仍会被尝试解析（不因长度被拒）', () => {
    const atLimit = 'a'.repeat(MAX_PASTE_LENGTH);
    const result = parseJsonInput(atLimit);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).not.toBe('input-too-large');
    }
  });
});

describe('4. extractTimestamps —— 合法表达式', () => {
  it('返回提取出的值', () => {
    const data = { events: [{ time: 1704700800 }, { time: 1704704400 }] };
    const result = extractTimestamps(data, 'events[*].time');

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.extraction.values).toEqual([1704700800, 1704704400]);
      expect(result.extraction.skippedCount).toBe(0);
      expect(result.extraction.outcome).toBe('matched');
    }
  });
});

describe('5. extractTimestamps —— 语法错误表达式', () => {
  it('返回 expression-invalid，且 message 含库的错误文本', () => {
    const result = extractTimestamps({ events: [] }, 'events[');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('expression-invalid');
      expect(result.error.message).toContain('Syntax error: expected Star, got: EOF');
    }
  });
});

describe('6. extractTimestamps —— null 结果（未匹配）', () => {
  it("outcome 为 'not-found'", () => {
    const result = extractTimestamps({ events: [] }, 'missing[*].x');

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.extraction.outcome).toBe('not-found');
      expect(result.extraction.values).toEqual([]);
    }
  });
});

describe('7. extractTimestamps —— [] 结果（匹配到但为空）', () => {
  it("outcome 为 'empty'", () => {
    const result = extractTimestamps({ events: [{ time: 1 }] }, 'events[*].time.x');

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.extraction.outcome).toBe('empty');
      expect(result.extraction.values).toEqual([]);
    }
  });

  it("'empty' 与 'not-found' 必须可区分", () => {
    const empty = extractTimestamps({ events: [{ time: 1 }] }, 'events[*].time.x');
    const notFound = extractTimestamps({ events: [] }, 'missing[*].x');

    expect(empty.ok && notFound.ok).toBe(true);
    if (empty.ok && notFound.ok) {
      expect(empty.extraction.outcome).not.toBe(notFound.extraction.outcome);
    }
  });
});

describe('8. extractTimestamps —— 标量结果', () => {
  it("outcome 为 'matched' 且 values 长度为 1（FR-010）", () => {
    const result = extractTimestamps({ events: [{ time: 1704700800 }] }, 'events[0].time');

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.extraction.outcome).toBe('matched');
      expect(result.extraction.values).toHaveLength(1);
      expect(result.extraction.values[0]).toBe(1704700800);
    }
  });
});

describe('9. extractTimestamps —— 混合类型', () => {
  it('跳过非数字并正确计数（FR-011）', () => {
    const data = { items: [1704700800, 'text', true, { nested: 1 }] };
    const result = extractTimestamps(data, 'items[*]');

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.extraction.values).toEqual([1704700800]);
      expect(result.extraction.skippedCount).toBe(3);
    }
  });
});

describe('10. normalizeTimestampValues —— 位数判定', () => {
  it('10 位区间数值判定为秒级', () => {
    const result = normalizeTimestampValues([1704700800]);

    expect(result.normalized).toEqual([1704700800000]);
    expect(result.skipped).toBe(0);
  });

  it('13 位区间数值判定为毫秒级', () => {
    const result = normalizeTimestampValues([1704700800000]);

    expect(result.normalized).toEqual([1704700800000]);
    expect(result.skipped).toBe(0);
  });
});

describe('11. normalizeTimestampValues —— 跳过非时间戳数值', () => {
  it.each([
    ['非整数', 1704700800.5],
    ['负数', -1],
    ['0', 0],
    ['[1e10, 1e12) 区间', 10000000000],
    ['超出区间上界', 4102444800001],
  ])('%s 被跳过并计数', (_label, value) => {
    const result = normalizeTimestampValues([value]);

    expect(result.normalized).toEqual([]);
    expect(result.skipped).toBe(1);
  });

  it('NaN / Infinity 被跳过（纯函数自保）', () => {
    const result = normalizeTimestampValues([Number.NaN, Number.POSITIVE_INFINITY]);

    expect(result.normalized).toEqual([]);
    expect(result.skipped).toBe(2);
  });

  it('合法值与非法值混合时，保留数与跳过数之和 = 输入总数', () => {
    const result = normalizeTimestampValues([1704700800, 'x' as unknown as number, 0]);

    expect(result.normalized).toEqual([1704700800000]);
    expect(result.skipped).toBe(2);
  });
});

describe('12. runBatchConversion —— 端到端', () => {
  it('合法 JSON + 合法表达式 → 归一化后的毫秒值数组', () => {
    const result = runBatchConversion(
      '{"events":[{"time":1704700800},{"time":1704704400}]}',
      'events[*].time',
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.normalized).toEqual([1704700800000, 1704704400000]);
      expect(result.skipped).toBe(0);
      expect(result.outcome).toBe('matched');
    }
  });

  it('非法 JSON 时返回错误而非抛出异常', () => {
    const result = runBatchConversion('{"a":1,}', 'a');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('json-invalid');
    }
  });

  it('非法表达式时返回错误而非抛出异常', () => {
    const result = runBatchConversion('{"a":1}', 'a[');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('expression-invalid');
    }
  });
});

describe('13. 性能 —— 提取 100 个时间戳耗时 < 1000ms（SC-002）', () => {
  it('100 项的提取与归一化在 1 秒内完成', () => {
    const events = Array.from({ length: 100 }, (_, index) => ({
      time: 1704700800 + index * 3600,
    }));
    const jsonText = JSON.stringify({ events });

    const startedAt = performance.now();
    const result = runBatchConversion(jsonText, 'events[*].time');
    const elapsed = performance.now() - startedAt;

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.normalized).toHaveLength(100);
    }
    expect(elapsed).toBeLessThan(1000);
  });
});

/* ------------------------------------------------------------------ *
 * 样例集驱动（tests/fixtures/batch-samples.json）
 * ------------------------------------------------------------------ */

describe('样例集 —— 合法 JSON', () => {
  it.each(samples.validJson.samples)('$id 被解析成功', ({ json }) => {
    expect(parseJsonInput(json).ok).toBe(true);
  });
});

describe('样例集 —— 非法 JSON', () => {
  it.each(samples.invalidJson.samples)('$id 返回 json-invalid', ({ json }) => {
    const result = parseJsonInput(json);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('json-invalid');
      expect(result.error.message).toContain('JSON parse failed');
    }
  });

  it.each(samples.invalidJson.samples.filter((sample) => sample.position !== null))(
    '$id 的 position 与样例一致',
    ({ json, position }) => {
      const result = parseJsonInput(json);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.position).toBe(position);
      }
    },
  );
});

describe('样例集 —— 提取结果归一化', () => {
  it.each(samples.extractions.samples)(
    '$id → outcome $outcome',
    ({ json, expression, outcome, expectedValues, skippedCount }) => {
      const parsed = parseJsonInput(json);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) {
        return;
      }

      const result = extractTimestamps(parsed.data, expression);
      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }

      expect(result.extraction.outcome).toBe(outcome);
      expect(result.extraction.values).toEqual(expectedValues);
      expect(result.extraction.skippedCount).toBe(skippedCount);
    },
  );
});

describe('样例集 —— 数值归一化', () => {
  it.each(samples.normalization.seconds)('$value → 秒级 $epochMs', ({ value, epochMs }) => {
    const result = normalizeTimestampValues([value]);

    expect(result.normalized).toEqual([epochMs]);
    expect(result.skipped).toBe(0);
  });

  it.each(samples.normalization.milliseconds)('$value → 毫秒级 $epochMs', ({ value, epochMs }) => {
    const result = normalizeTimestampValues([value]);

    expect(result.normalized).toEqual([epochMs]);
    expect(result.skipped).toBe(0);
  });

  it.each(samples.normalization.skipped)('$value 被跳过', ({ value }) => {
    const result = normalizeTimestampValues([value]);

    expect(result.normalized).toEqual([]);
    expect(result.skipped).toBe(1);
  });
});

describe('样例集 —— 大样例', () => {
  it('100 个时间戳端到端转换成功', () => {
    const events = Array.from({ length: samples.large.count }, (_, index) => ({
      time: samples.large.firstValue + index * samples.large.stepSeconds,
    }));

    const result = runBatchConversion(JSON.stringify({ events }), 'events[*].time');

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.normalized).toHaveLength(samples.large.count);
      expect(result.outcome).toBe('matched');
    }
  });
});
