import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupChromeStorage } from '../helpers/chrome-storage';
import {
  addDateTimeFormat,
  getDateTimeFormats,
  normalizeDateTimeFormats,
  removeDateTimeFormat,
  reorderDateTimeFormats,
  setDateTimeFormats,
  updateDateTimeFormat,
  validateFormatInput,
} from '../../src/shared/format-storage';
import { STORAGE_KEY_DATE_TIME_FORMATS } from '../../src/shared/constants';

/**
 * `settings.dateTimeFormats` 的规范化单测（tasks.md T059）。
 *
 * 覆盖：丢弃缺 `name` / `pattern` 的项、丢弃 `pattern` 不可解析的项、
 * 丢弃 `name` 为空的项、丢弃重复 `id`（保留首条）、`order` 压紧、
 * 不足 1 条时回退到内置默认项。
 */

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('normalizeDateTimeFormats', () => {
  it('丢弃缺 name / pattern 的项', () => {
    const result = normalizeDateTimeFormats([
      { id: 'a', pattern: 'YYYY' },
      { id: 'b', name: 'B' },
      { id: 'c', name: 'C', pattern: 'YYYY' },
    ]);

    expect(result.map((item) => item.id)).toEqual(['c']);
  });

  it('丢弃 pattern 不可解析的项', () => {
    const result = normalizeDateTimeFormats([
      { id: 'bad', name: 'Bad', pattern: 'YYYY-QQ-QQ' },
      { id: 'good', name: 'Good', pattern: 'YYYY-MM-DD' },
    ]);

    expect(result.map((item) => item.id)).toEqual(['good']);
  });

  it('丢弃 name 为空白的项', () => {
    const result = normalizeDateTimeFormats([
      { id: 'a', name: '   ', pattern: 'YYYY' },
      { id: 'b', name: 'B', pattern: 'YYYY' },
    ]);

    expect(result.map((item) => item.id)).toEqual(['b']);
  });

  it('丢弃重复 id（保留首条）', () => {
    const result = normalizeDateTimeFormats([
      { id: 'dup', name: 'First', pattern: 'YYYY' },
      { id: 'dup', name: 'Second', pattern: 'MM' },
    ]);

    expect(result).toHaveLength(1);
    expect(result[0]?.name).toBe('First');
  });

  it('order 压紧为 0..n-1', () => {
    const result = normalizeDateTimeFormats([
      { id: 'a', name: 'A', pattern: 'YYYY', order: 9 },
      { id: 'b', name: 'B', pattern: 'MM', order: 4 },
    ]);

    expect(result.map((item) => item.order)).toEqual([0, 1]);
  });

  it('不足 1 条时回退到内置默认项（YYYY-MM-DD HH:mm:ss）', () => {
    expect(normalizeDateTimeFormats([])).toEqual([
      { id: 'builtin-iso', name: 'ISO 8601', pattern: 'YYYY-MM-DD HH:mm:ss', order: 0 },
    ]);
    expect(normalizeDateTimeFormats('not an array')).toHaveLength(1);
    expect(normalizeDateTimeFormats([{ id: 'a', name: '', pattern: '' }])).toHaveLength(1);
  });
});

describe('validateFormatInput', () => {
  it('名称为空 → 拒绝', () => {
    const result = validateFormatInput('   ', 'YYYY');
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toContain('Name');
  });

  it('名称超长 → 拒绝', () => {
    const result = validateFormatInput('x'.repeat(61), 'YYYY');
    expect(result.ok).toBe(false);
  });

  it('格式串为空 → 拒绝', () => {
    const result = validateFormatInput('Name', '  ');
    expect(result.ok).toBe(false);
  });

  it('格式串含未知记号 → 拒绝', () => {
    const result = validateFormatInput('Name', 'YYYY-QQ-QQ');
    expect(result.ok).toBe(false);
  });

  it('合法输入 → 通过并去掉首尾空白', () => {
    const result = validateFormatInput('  Name  ', '  YYYY-MM-DD  ');

    expect(result).toEqual({ ok: true, name: 'Name', pattern: 'YYYY-MM-DD' });
  });
});

describe('CRUD', () => {
  it('读取时至少返回 1 条', async () => {
    setupChromeStorage();

    const formats = await getDateTimeFormats();

    expect(formats).toHaveLength(1);
    expect(formats[0]?.pattern).toBe('YYYY-MM-DD HH:mm:ss');
  });

  it('新增追加到末尾并压紧 order', async () => {
    setupChromeStorage();

    const formats = await addDateTimeFormat({ name: 'US', pattern: 'MM/DD/YYYY h:mm A' });

    expect(formats).toHaveLength(2);
    expect(formats[1]?.name).toBe('US');
    expect(formats.map((item) => item.order)).toEqual([0, 1]);
  });

  it('新增非法格式时抛错，既有列表不受影响', async () => {
    setupChromeStorage();

    await expect(addDateTimeFormat({ name: 'Bad', pattern: 'YYYY-QQ' })).rejects.toThrow();

    expect(await getDateTimeFormats()).toHaveLength(1);
  });

  it('修改保留原位置', async () => {
    setupChromeStorage();
    const formats = await addDateTimeFormat({ name: 'US', pattern: 'MM/DD/YYYY h:mm A' });

    const updated = await updateDateTimeFormat(formats[1]!.id, {
      name: 'American',
      pattern: 'MM/DD/YYYY',
    });

    expect(updated[1]?.name).toBe('American');
    expect(updated[1]?.order).toBe(1);
  });

  it('删除后剩余项的 order 压紧', async () => {
    setupChromeStorage();
    const formats = await addDateTimeFormat({ name: 'US', pattern: 'MM/DD/YYYY h:mm A' });

    const remaining = await removeDateTimeFormat(formats[1]!.id);

    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.order).toBe(0);
  });

  it('删除到只剩 0 条时抛错（至少保留 1 条）', async () => {
    setupChromeStorage();
    const formats = await getDateTimeFormats();

    await expect(removeDateTimeFormat(formats[0]!.id)).rejects.toThrow();
  });

  it('重排后顺序被持久化', async () => {
    const mock = setupChromeStorage();
    const formats = await addDateTimeFormat({ name: 'US', pattern: 'MM/DD/YYYY h:mm A' });
    const ids = [formats[1]!.id, formats[0]!.id];

    const reordered = await reorderDateTimeFormats(ids);

    expect(reordered.map((item) => item.id)).toEqual(ids);
    expect(mock.local.store.get(STORAGE_KEY_DATE_TIME_FORMATS)).toEqual([
      { id: ids[0], name: 'US', pattern: 'MM/DD/YYYY h:mm A', order: 0 },
      { id: ids[1], name: 'ISO 8601', pattern: 'YYYY-MM-DD HH:mm:ss', order: 1 },
    ]);
  });

  it('setDateTimeFormats 套用规范化', async () => {
    const mock = setupChromeStorage();

    await setDateTimeFormats([
      { id: 'a', name: 'A', pattern: 'YYYY', order: 5 },
      { id: 'b', name: '', pattern: 'YYYY', order: 6 },
    ]);

    expect(mock.local.store.get(STORAGE_KEY_DATE_TIME_FORMATS)).toEqual([
      { id: 'a', name: 'A', pattern: 'YYYY', order: 0 },
    ]);
  });
});
