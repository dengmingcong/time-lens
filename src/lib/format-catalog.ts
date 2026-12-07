import type { DateTimeFormatId, DateTimeFormatPreset } from '../shared/types';

/**
 * 内置的日期时间格式预设目录（**固定 4 个**，不可增删）。
 *
 * - 顺序即设置页的展示顺序，`iso` 为首项且为默认值（FR-003-3）。
 * - 用户**不可**输入自定义格式串（章程附加约束 + spec 排除范围）。
 * - `sample` 是「日期时间 + 偏移量 + 时区 ID」的完整显示示例。
 */
export const FORMAT_PRESETS: readonly DateTimeFormatPreset[] = [
  {
    id: 'iso',
    label: 'ISO 格式（默认）',
    pattern: 'YYYY-MM-DD HH:mm:ss',
    sample: '2024-01-08 12:00:00 +0800 Asia/Shanghai',
  },
  {
    id: 'us',
    label: '美式格式',
    pattern: 'MM/DD/YYYY h:mm A',
    sample: '01/08/2024 12:00 PM +0800 Asia/Shanghai',
  },
  {
    id: 'eu',
    label: '欧式格式',
    pattern: 'DD/MM/YYYY HH:mm:ss',
    sample: '08/01/2024 12:00:00 +0800 Asia/Shanghai',
  },
  {
    id: 'long',
    label: '中文长日期',
    pattern: 'YYYY年MM月DD日 HH:mm:ss',
    sample: '2024年01月08日 12:00:00 +0800 Asia/Shanghai',
  },
];

/** 校验一个值是否为受支持的格式预设 ID。 */
export function isDateTimeFormatId(value: unknown): value is DateTimeFormatId {
  return FORMAT_PRESETS.some((preset) => preset.id === value);
}

/**
 * 取某个预设；传入未知 ID 时回退到 `iso`（与存储读取时的回退规则一致）。
 */
export function getFormatPreset(id: DateTimeFormatId): DateTimeFormatPreset {
  return FORMAT_PRESETS.find((preset) => preset.id === id) ?? FORMAT_PRESETS[0];
}
