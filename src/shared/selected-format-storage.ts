/**
 * 当前选中的日期时间格式 —— **全局一份**（v0.4.3）。
 *
 * 契约：contracts/storage-sync.md §2.1；data-model.md §2.4。
 *
 * ## 为什么不再按站点记
 *
 * 早先按站点分别记（`settings.siteFormat` = `origin → formatId` 的映射），
 * 用户反馈：「时区列表顶部选择了格式化样式后，不管切换到哪个网站，都使用相同的选择，
 * 不用为每一个网站记录选择」。
 *
 * 也就是说：**格式是「整份清单怎么写」的设置**，不是「这个网站怎么写」的设置 ——
 * 与「时区清单」「自动消失时长」一样，是**一份**配置。
 *
 * ## 硬性规则
 *
 * 1. 值 = `DateTimeFormatItem.id`（**一个** ID，MUST NOT 是映射）。
 * 2. 目标格式**不存在**时 MUST 视为「未设置」→ 回退到列表首项（FR-051）。
 * 3. MUST **只存本地** —— MUST NOT 进入同步范围（契约 §1 约束 1）。
 * 4. MUST NOT 记录站点 —— 选择**对所有网站**生效。
 */

import { readArea, writeArea } from './storage';
import { STORAGE_KEY_SELECTED_FORMAT } from './constants';

/**
 * 读取当前选中的格式 ID。
 *
 * @param availableIds 当前存在的格式 ID 集合 —— 目标格式已删除时返回 `null`
 *   （调用方据此回退到列表首项，FR-051）。
 *
 * ⚠️ 本函数是**纯读**：失效的 ID 只在读取时被「视为不存在」，MUST NOT 在读路径里
 * 顺手写盘（读函数带副作用会让「读一次」变成「改一次」，难推理）。
 */
export async function getSelectedFormatId(availableIds: readonly string[]): Promise<string | null> {
  const raw = await readArea('local', STORAGE_KEY_SELECTED_FORMAT);
  if (typeof raw !== 'string' || raw.length === 0) {
    return null;
  }
  if (!availableIds.includes(raw)) {
    // 指向已删除的格式 → 视为未设置（FR-051）
    return null;
  }
  return raw;
}

/** 记住当前选中的格式 ID（**全局**）。 */
export async function setSelectedFormatId(formatId: string): Promise<void> {
  if (typeof formatId !== 'string' || formatId.length === 0) {
    throw new Error('Invalid format id');
  }
  await writeArea('local', STORAGE_KEY_SELECTED_FORMAT, formatId);
}

/** 清除选择（回到「列表首项即默认」的语义）。 */
export async function clearSelectedFormatId(): Promise<void> {
  await writeArea('local', STORAGE_KEY_SELECTED_FORMAT, '');
}
