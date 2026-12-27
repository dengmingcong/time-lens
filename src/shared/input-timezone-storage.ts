/**
 * **输入时区**的存储层 —— Date & Time 方向下「输入的墙上时间属于哪个时区」。
 *
 * 契约：contracts/popup-ui.md §3.4 约束 73；FR-062 ~ FR-065；
 * 章程「附加约束 · 数据存储」：用户配置**仅存本地**，MUST NOT 发往任何远端。
 *
 * - 介质：`chrome.storage.local`（键 `settings.inputTimezone`）。
 * - 读取：**永不抛异常**；读不到 / 值非法 → 回退**浏览器本地时区**
 *   （与「首次使用把本地时区写成默认时区」的做法一致）。
 * - 写入：写入前校验 IANA 合法性；写入失败抛错，由 UI 层转成英文内联提示。
 *
 * ⚠️ 它与「时区清单」**相互独立**（FR-065）：清单里有哪些时区，与
 * 「输入的墙上时间属于哪个时区」是两件事 —— 清单为空 / 已满都不影响它。
 */

import { isValidTimezoneId } from '../lib/timezone';
import { STORAGE_KEY_INPUT_TIMEZONE } from './constants';
import { getBrowserTimezoneId, readArea, writeArea } from './storage';

/**
 * 读取输入时区。
 *
 * @returns canonical IANA ID；没有记录 / 记录非法时返回**浏览器本地时区**
 */
export async function getInputTimezone(): Promise<string> {
  const raw = await readArea('local', STORAGE_KEY_INPUT_TIMEZONE);
  if (typeof raw === 'string' && isValidTimezoneId(raw)) {
    return raw;
  }
  return getBrowserTimezoneId();
}

/**
 * 写入输入时区。
 *
 * 非法 IANA ID MUST 抛错（写入失败 MUST 抛错，由调用方转成英文内联提示）。
 */
export async function setInputTimezone(timezoneId: string): Promise<void> {
  if (!isValidTimezoneId(timezoneId)) {
    throw new Error('Invalid timezone');
  }
  await writeArea('local', STORAGE_KEY_INPUT_TIMEZONE, timezoneId);
}
