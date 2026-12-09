/**
 * 弹窗的**时区写入链路**。
 *
 * 为什么单独成文件：弹窗的其余部分是 React 组件，而本项目**没有引入
 * React 测试库**（无 `@testing-library/react` 依赖）→ React 组件无法单测。
 * 把「上限 / 幂等 / 压紧」这几条**业务规则**放进不依赖 React 的本模块，
 * 才能被 Vitest 覆盖（章程《开发工作流》第 6 步：核心业务逻辑须有单测）。
 *
 * 只使用 contracts/storage.md §2 **已约定**的存储 API（`getTimezones` /
 * `setTimezones`），不新增存储层公开接口，也不需要修改契约。
 *
 * ⚠️ 业务规则逐字保持不变（v0.2.0 的设置页 → v0.3.0 的弹窗，零行为变更）：
 * 上限 3 项、同 ID 幂等（不新增、不改顺序）、删除后 `order` 压紧为 `0..n-1`、
 * 非法 ID 拒绝并给出中文提示。
 */

import { MAX_TIMEZONES } from '../shared/constants';
import { getTimezoneDisplayName, isValidTimezoneId } from '../lib/timezone';
import { getTimezones, setTimezones } from '../shared/storage';
import type { TimezoneConfig } from '../shared/types';

/** 一次写入操作的结果。 */
export interface TimezoneActionResult {
  /** 操作是否成功（幂等命中也算成功）。 */
  ok: boolean;
  /** 失败时的中文提示（可直接展示给用户）。 */
  error?: string;
  /** 操作后的时区列表（`order` 已压紧为 `0..n-1`），供 UI 立即刷新。 */
  timezones: TimezoneConfig[];
}

/**
 * 添加一个时区。
 *
 * 规则：
 * 1. `id` 非法 → 拒绝（中文提示）。
 * 2. 同 `id` 已存在 → **幂等**：不新增、不改顺序（FR-004 验证规则）。
 * 3. 已有 `MAX_TIMEZONES` 项 → 拒绝（中文提示）。
 * 4. 否则追加到末尾，`order` 压紧为 `0..n-1`。
 */
export async function addTimezone(timezoneId: string): Promise<TimezoneActionResult> {
  if (!isValidTimezoneId(timezoneId)) {
    return { ok: false, error: '无效的时区', timezones: await getTimezones() };
  }

  const current = await getTimezones();

  // 幂等：已存在则不新增、不改顺序
  if (current.some((timezone) => timezone.id === timezoneId)) {
    return { ok: true, timezones: current };
  }

  if (current.length >= MAX_TIMEZONES) {
    return {
      ok: false,
      error: `最多只能配置 ${MAX_TIMEZONES} 个时区，请先删除一个`,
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
 * 删除后剩余项的 `order` **重新压紧**为 `0..n-1`（FR-004 验证规则 / US2 场景 4）。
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
