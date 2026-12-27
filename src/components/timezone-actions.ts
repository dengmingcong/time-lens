/**
 * 弹窗的**时区写入链路** —— 纯逻辑模块（无 React 依赖）。
 *
 * 为什么单独成文件：弹窗的其余部分是 React 组件。业务规则放进不依赖 React 的
 * 本模块，才能被 Vitest 覆盖（章程《开发工作流》第 6 步：核心业务逻辑须有单测；
 * research.md D4「规则外提」手法）。
 *
 * 规则（逐字保持不变，v0.3.0 → v0.4.0 零行为变更，仅文案改英文）：
 * 上限 3 项、同 ID 幂等（不新增、不改顺序）、删除后 `order` 压紧为 `0..n-1`、
 * 非法 ID 拒绝并给出英文提示。
 */

import { MAX_TIMEZONES } from '../shared/constants';
import { getTimezoneDisplayName, isValidTimezoneId } from '../lib/timezone';
import { getTimezones, setTimezones } from '../shared/storage';
import type { TimezoneConfig } from '../shared/types';

/** 一次写入操作的结果。 */
export interface TimezoneActionResult {
  /** 操作是否成功（幂等命中也算成功）。 */
  ok: boolean;
  /** 失败时的英文提示（可直接展示给用户）。 */
  error?: string;
  /** 操作后的时区列表（`order` 已压紧为 `0..n-1`），供 UI 立即刷新。 */
  timezones: TimezoneConfig[];
}

/**
 * 添加一个时区。
 *
 * 1. `id` 非法 → 拒绝（英文提示）。
 * 2. 同 `id` 已存在 → **幂等**：不新增、不改顺序。
 * 3. 已有 `MAX_TIMEZONES` 项 → 拒绝（英文提示）。
 * 4. 否则追加到末尾，`order` 压紧为 `0..n-1`。
 */
export async function addTimezone(timezoneId: string): Promise<TimezoneActionResult> {
  if (!isValidTimezoneId(timezoneId)) {
    return { ok: false, error: 'Invalid timezone.', timezones: await getTimezones() };
  }

  const current = await getTimezones();

  // 幂等：已存在则不新增、不改顺序
  if (current.some((timezone) => timezone.id === timezoneId)) {
    return { ok: true, timezones: current };
  }

  if (current.length >= MAX_TIMEZONES) {
    return {
      ok: false,
      error: `You can keep up to ${MAX_TIMEZONES} time zones. Remove one first.`,
      timezones: current,
    };
  }

  const next: TimezoneConfig[] = [
    ...current,
    {
      id: timezoneId,
      displayName: getTimezoneDisplayName(timezoneId),
      order: current.length,
    },
  ];

  await setTimezones(next);
  return { ok: true, timezones: next };
}

/**
 * 删除一个时区。
 *
 * 删除后剩余项的 `order` **重新压紧**为 `0..n-1`。
 * 删除不存在的时区为幂等空操作。
 */
export async function removeTimezone(timezoneId: string): Promise<TimezoneActionResult> {
  const current = await getTimezones();
  const remaining = current.filter((timezone) => timezone.id !== timezoneId);

  if (remaining.length === current.length) {
    return { ok: true, timezones: current };
  }

  const next = remaining.map((timezone, index) => ({ ...timezone, order: index }));

  await setTimezones(next);
  return { ok: true, timezones: next };
}

/**
 * 按给定的 ID 顺序重排时区列表。
 *
 * `order` MUST 压紧为 `0..n-1`（FR-040）。
 */
export async function reorderTimezones(ids: readonly string[]): Promise<TimezoneActionResult> {
  const current = await getTimezones();
  const byId = new Map(current.map((timezone) => [timezone.id, timezone]));
  const ordered: TimezoneConfig[] = [];

  for (const id of ids) {
    const timezone = byId.get(id);
    if (timezone) {
      ordered.push(timezone);
      byId.delete(id);
    }
  }
  ordered.push(...byId.values());

  const next = ordered.map((timezone, index) => ({ ...timezone, order: index }));
  await setTimezones(next);
  return { ok: true, timezones: next };
}
