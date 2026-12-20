/**
 * 用户自维护的日期时间格式列表 —— **CRUD 与规范化**（v0.4.0 新增）。
 *
 * 契约：contracts/storage-sync.md §4.2；data-model.md §2.2。
 *
 * 硬性规则：
 *
 * 1. 列表 MUST **至少保留 1 条**（不足时回退到内置默认项 `YYYY-MM-DD HH:mm:ss`）。
 * 2. `name` MUST 非空且 ≤ 60 字符。
 * 3. `pattern` MUST 非空且 MUST 可被记号引擎解析 —— 否则**拒绝保存**并给出
 *    英文提示（FR-025）；既有的列表 MUST NOT 受影响。
 * 4. `order` 写回时 MUST 压紧为 `0..n-1`。
 * 5. 数量**不设上限**（与时区清单的 3 条上限不同）。
 */

import { isValidPattern } from '../lib/format-parser';
import { DEFAULT_DATE_TIME_FORMAT_ITEM, MAX_FORMAT_NAME_LENGTH } from './constants';
import { readArea, writeArea } from './storage';
import { STORAGE_KEY_DATE_TIME_FORMATS } from './constants';
import type { DateTimeFormatItem } from './types';

/** 一次格式输入的校验结果。 */
export type FormatValidationResult =
  { ok: true; name: string; pattern: string } | { ok: false; error: string };

/** 生成一个内部唯一 ID（用户不可见）。 */
function createFormatId(): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `fmt-${Date.now().toString(36)}-${random}`;
}

/**
 * 校验用户提交的格式输入。
 *
 * 失败时给出**英文**提示（契约约束 38：界面文案一律英文）。
 */
export function validateFormatInput(name: string, pattern: string): FormatValidationResult {
  const trimmedName = name.trim();
  if (trimmedName.length === 0) {
    return { ok: false, error: 'Name is required.' };
  }
  if (trimmedName.length > MAX_FORMAT_NAME_LENGTH) {
    return { ok: false, error: `Name must be ${MAX_FORMAT_NAME_LENGTH} characters or fewer.` };
  }

  const trimmedPattern = pattern.trim();
  if (trimmedPattern.length === 0) {
    return { ok: false, error: 'Format string is required.' };
  }
  if (!isValidPattern(trimmedPattern)) {
    return {
      ok: false,
      error: 'Unsupported format token. Use YYYY, MM, DD, HH, mm, ss, SSS, A, Z and more.',
    };
  }

  return { ok: true, name: trimmedName, pattern: trimmedPattern };
}

/**
 * 规范化格式列表。
 *
 * 丢弃：缺 `name` / `pattern` 的项、`name` 为空的项、`pattern` 不可解析的项、
 * 重复 `id`（保留首条）；`order` 压紧；不足 1 条时回退到内置默认项。
 */
export function normalizeDateTimeFormats(value: unknown): DateTimeFormatItem[] {
  if (!Array.isArray(value)) {
    // 非法数据 → 视为「0 条」→ 回退到内置默认项
    return [{ ...DEFAULT_DATE_TIME_FORMAT_ITEM }];
  }

  const seen = new Set<string>();
  const result: DateTimeFormatItem[] = [];

  for (const item of value) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      continue;
    }
    const record = item as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id : '';
    const name = typeof record.name === 'string' ? record.name.trim() : '';
    const pattern = typeof record.pattern === 'string' ? record.pattern.trim() : '';

    if (!id || !name || !pattern) {
      continue;
    }
    if (seen.has(id)) {
      continue;
    }
    if (!isValidPattern(pattern)) {
      continue;
    }
    seen.add(id);
    result.push({ id, name, pattern, order: result.length });
  }

  if (result.length === 0) {
    return [{ ...DEFAULT_DATE_TIME_FORMAT_ITEM }];
  }
  return result;
}

/** 读取格式列表（至少 1 条，`order` 已压紧）。 */
export async function getDateTimeFormats(): Promise<DateTimeFormatItem[]> {
  const raw = await readArea('local', STORAGE_KEY_DATE_TIME_FORMATS);
  if (raw === undefined) {
    return [{ ...DEFAULT_DATE_TIME_FORMAT_ITEM }];
  }
  return normalizeDateTimeFormats(raw);
}

/** 覆盖写入格式列表（写入前套用规范化）。 */
export async function setDateTimeFormats(items: DateTimeFormatItem[]): Promise<void> {
  if (!Array.isArray(items)) {
    throw new Error('Format list must be an array');
  }
  await writeArea('local', STORAGE_KEY_DATE_TIME_FORMATS, normalizeDateTimeFormats(items));
}

/**
 * 追加一条格式（列表末尾），返回写入后的列表。
 *
 * 校验失败时**抛错**（调用方转成英文内联提示），既有列表不受影响。
 */
export async function addDateTimeFormat(input: {
  name: string;
  pattern: string;
}): Promise<DateTimeFormatItem[]> {
  const validation = validateFormatInput(input.name, input.pattern);
  if (!validation.ok) {
    throw new Error(validation.error);
  }
  const current = await getDateTimeFormats();
  const next: DateTimeFormatItem[] = [
    ...current,
    {
      id: createFormatId(),
      name: validation.name,
      pattern: validation.pattern,
      order: current.length,
    },
  ];
  await setDateTimeFormats(next);
  return normalizeDateTimeFormats(next);
}

/**
 * 修改一条格式（原地编辑态保存），返回写入后的列表。
 *
 * 校验失败时**抛错**，既有列表不受影响。
 */
export async function updateDateTimeFormat(
  id: string,
  input: { name: string; pattern: string },
): Promise<DateTimeFormatItem[]> {
  const validation = validateFormatInput(input.name, input.pattern);
  if (!validation.ok) {
    throw new Error(validation.error);
  }
  const current = await getDateTimeFormats();
  const next = current.map((item) =>
    item.id === id ? { ...item, name: validation.name, pattern: validation.pattern } : item,
  );
  await setDateTimeFormats(next);
  return normalizeDateTimeFormats(next);
}

/**
 * 删除一条格式，返回写入后的列表。
 *
 * 删除会让列表变空时**抛错** —— 列表 MUST 至少保留 1 条。
 */
export async function removeDateTimeFormat(id: string): Promise<DateTimeFormatItem[]> {
  const current = await getDateTimeFormats();
  const remaining = current.filter((item) => item.id !== id);
  if (remaining.length === current.length) {
    return current;
  }
  if (remaining.length === 0) {
    throw new Error('At least one date & time format must be kept.');
  }
  await setDateTimeFormats(remaining);
  return normalizeDateTimeFormats(remaining);
}

/**
 * 按给定的 ID 顺序重排格式列表，返回写入后的列表。
 *
 * 未出现在 `ids` 中的条目追加到末尾；`order` 压紧为 `0..n-1`。
 */
export async function reorderDateTimeFormats(
  ids: readonly string[],
): Promise<DateTimeFormatItem[]> {
  const current = await getDateTimeFormats();
  const byId = new Map(current.map((item) => [item.id, item]));
  const ordered: DateTimeFormatItem[] = [];

  for (const id of ids) {
    const item = byId.get(id);
    if (item) {
      ordered.push(item);
      byId.delete(id);
    }
  }
  ordered.push(...byId.values());

  await setDateTimeFormats(ordered);
  return normalizeDateTimeFormats(ordered);
}
