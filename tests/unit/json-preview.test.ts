import { describe, expect, it } from 'vitest';

import {
  collectAllFieldSuggestions,
  collectFieldSuggestions,
  resolveBaseNode,
  stringifyJsonValue,
  tokenizeJson,
} from '../../src/lib/json-preview';

/**
 * JSON **实时预览**与**字段建议**的单测。
 *
 * 契约：specs/005-brand-refresh/contracts/json-page.md §2.2 / §2.4。
 */

describe('tokenizeJson —— 语法高亮的记号数组', () => {
  it('键、字符串、数字、布尔、null、标点各归各的类', () => {
    const tokens = tokenizeJson({ name: 'a', n: 1, ok: true, none: null });
    const types = new Set(tokens.map((token) => token.type));

    expect(types.has('key')).toBe(true);
    expect(types.has('string')).toBe(true);
    expect(types.has('number')).toBe(true);
    expect(types.has('boolean')).toBe(true);
    expect(types.has('null')).toBe(true);
    expect(types.has('punctuation')).toBe(true);
  });

  it('记号拼起来 MUST 等于原始文本（不多不少）', () => {
    const value = { a: [1, 2], b: { c: 'x' } };
    const tokens = tokenizeJson(value);
    expect(tokens.map((token) => token.text).join('')).toBe(JSON.stringify(value, null, 2));
  });

  it('MUST NOT 产出 HTML（渲染层因此不需要 dangerouslySetInnerHTML）', () => {
    const tokens = tokenizeJson({ '<script>': 'alert(1)' });
    const joined = tokens.map((token) => token.text).join('');
    expect(joined).not.toContain('<span');
    expect(joined).toContain('<script>');
  });

  it('循环引用 MUST NOT 抛异常', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(() => tokenizeJson(cyclic)).not.toThrow();
  });
});

describe('stringifyJsonValue —— 容错序列化', () => {
  it('undefined → 文本 `undefined`', () => {
    expect(stringifyJsonValue(undefined)).toBe('undefined');
  });

  it('普通值 → 带缩进的 JSON', () => {
    expect(stringifyJsonValue({ a: 1 })).toBe('{\n  "a": 1\n}');
  });
});

describe('resolveBaseNode —— 按朴素路径定位节点', () => {
  const payload = {
    meta: { source: 'billing', synced_at: 1798590422 },
    events: [{ id: 1, time: 1798504022 }],
  };

  it('点号路径', () => {
    expect(resolveBaseNode(payload, 'meta')).toEqual(payload.meta);
  });

  it('点号 + 数组下标', () => {
    expect(resolveBaseNode(payload, 'events[0]')).toEqual(payload.events[0]);
  });

  it('数组通配 → 取第一个元素', () => {
    expect(resolveBaseNode(payload, 'events[*]')).toEqual(payload.events[0]);
  });

  it('空路径 → 整个文档', () => {
    expect(resolveBaseNode(payload, '')).toBe(payload);
  });

  it('走不通 → undefined', () => {
    expect(resolveBaseNode(payload, 'nope.nope')).toBeUndefined();
    expect(resolveBaseNode(payload, 'meta.source.deeper')).toBeUndefined();
  });
});

describe('collectFieldSuggestions —— 列出节点的字段', () => {
  it('对象 → 字段名 + 类型', () => {
    const suggestions = collectFieldSuggestions({ source: 'billing', count: 3 });
    expect(suggestions).toEqual([
      { key: 'source', type: 'string' },
      { key: 'count', type: 'number' },
    ]);
  });

  it('数组 → 取第一个元素的字段', () => {
    const suggestions = collectFieldSuggestions([{ id: 1, time: 1798504022 }]);
    expect(suggestions.map((item) => item.key)).toEqual(['id', 'time']);
  });

  it('像时间戳的数值 → 标成 `timestamp`', () => {
    const suggestions = collectFieldSuggestions([{ time: 1798504022, price: 1299 }]);
    expect(suggestions.find((item) => item.key === 'time')?.type).toBe('timestamp');
    expect(suggestions.find((item) => item.key === 'price')?.type).toBe('number');
  });

  it('不是对象 → 空列表', () => {
    expect(collectFieldSuggestions('text')).toEqual([]);
    expect(collectFieldSuggestions(null)).toEqual([]);
  });
});

describe('collectAllFieldSuggestions —— 整份文档的字段名', () => {
  it('去重，按首次出现顺序', () => {
    const suggestions = collectAllFieldSuggestions({
      a: 1,
      nested: { b: 2, a: 3 },
    });
    expect(suggestions.map((item) => item.key)).toEqual(['a', 'nested', 'b']);
  });
});
