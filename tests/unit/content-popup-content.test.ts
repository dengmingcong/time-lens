import { describe, expect, it } from 'vitest';
import { buildZoneRows, shouldRefreshOnChange } from '../../src/content/popup-content';
import { renderZoneRows } from '../../src/content/popup-render';
import { parseTimestamp } from '../../src/lib/timestamp';
import {
  STORAGE_KEY_AUTO_DISMISS,
  STORAGE_KEY_DATE_TIME_FORMATS,
  STORAGE_KEY_TIMEZONES,
} from '../../src/shared/constants';

/**
 * 弹窗内容生成与刷新条件的单测。
 *
 * 覆盖 data-model.md §2.1「空列表回退规则」与 spec.md US5 场景 4
 * 「已有弹窗不受（格式变更）影响」。
 */

/** contracts/datetime-format.md §4 基准瞬时：UTC 2024-01-08T04:00:00Z。 */
const BASE_EPOCH_MS = Date.UTC(2024, 0, 8, 4, 0, 0);

/** ISO 格式串。 */
const ISO = 'YYYY-MM-DD HH:mm:ss';
/** 美式格式串（12 小时制）。 */
const US = 'MM/DD/YYYY h:mm A';

/** 构造一个最小可用的存储变更对象。 */
function change(): chrome.storage.StorageChange {
  return { oldValue: undefined, newValue: 'x' };
}

describe('buildZoneRows', () => {
  it('已配置 2 个时区 → 2 行，顺序与配置一致', () => {
    const rows = buildZoneRows(
      [{ id: 'Asia/Shanghai' }, { id: 'America/New_York' }],
      ISO,
      BASE_EPOCH_MS,
    );

    expect(rows).toHaveLength(2);
    expect(rows[0]?.timezoneId).toBe('Asia/Shanghai');
    expect(rows[1]?.timezoneId).toBe('America/New_York');
  });

  it('每行 = 日期时间 + 偏移量 + 完整格式标签（FR-052）', () => {
    const rows = buildZoneRows([{ id: 'Asia/Shanghai' }], ISO, BASE_EPOCH_MS);

    expect(rows[0]?.dateTimeText).toBe('2024-01-08 12:00:00');
    expect(rows[0]?.offsetText).toBe('+0800');
    expect(rows[0]?.utcOffsetLabel).toBe('UTC+08:00');
    // MUST NOT 再带「可读地名」—— IANA 标识里已经带了城市
    expect(rows[0]).not.toHaveProperty('placeText');
    expect(rows[0]?.timezoneId).toBe('Asia/Shanghai');
  });

  it('只有第一个时区是主时区', () => {
    const rows = buildZoneRows(
      [{ id: 'Asia/Shanghai' }, { id: 'America/New_York' }],
      ISO,
      BASE_EPOCH_MS,
    );

    expect(rows[0]?.isPrimary).toBe(true);
    expect(rows[1]?.isPrimary).toBe(false);
  });

  it('空列表回退到浏览器本地时区一行（data-model §2.1）', () => {
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone;

    const rows = buildZoneRows([], ISO, BASE_EPOCH_MS);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.timezoneId).toBe(local);
  });

  it('显示格式由入参决定：两种格式产出不同的时间文本', () => {
    const iso = buildZoneRows([{ id: 'Asia/Shanghai' }], ISO, BASE_EPOCH_MS);
    const us = buildZoneRows([{ id: 'Asia/Shanghai' }], US, BASE_EPOCH_MS);

    expect(iso[0]?.dateTimeText).toBe('2024-01-08 12:00:00');
    expect(us[0]?.dateTimeText).toBe('01/08/2024 12:00 PM');
  });

  it('时区列表是活的、格式是调用方给定的：同一列表不同格式各自独立', () => {
    const list = [{ id: 'Asia/Shanghai' }];

    // 模拟「弹窗创建时定格了 ISO」与「当前配置已变成 US」两个时刻
    const captured = buildZoneRows(list, ISO, BASE_EPOCH_MS);
    const current = buildZoneRows(list, US, BASE_EPOCH_MS);

    expect(captured[0]?.dateTimeText).toBe('2024-01-08 12:00:00');
    expect(current[0]?.dateTimeText).toBe('01/08/2024 12:00 PM');
  });
});

describe('shouldRefreshOnChange', () => {
  it('时区列表变化 → 需要刷新已打开的弹窗', () => {
    expect(shouldRefreshOnChange({ [STORAGE_KEY_TIMEZONES]: change() })).toBe(true);
  });

  it('显示格式变化 → 不刷新已打开的弹窗（US5 场景 4）', () => {
    expect(shouldRefreshOnChange({ [STORAGE_KEY_DATE_TIME_FORMATS]: change() })).toBe(false);
  });

  it('自动消失时长变化 → 不刷新已打开的弹窗', () => {
    expect(shouldRefreshOnChange({ [STORAGE_KEY_AUTO_DISMISS]: change() })).toBe(false);
  });

  it('无变更 → 不刷新', () => {
    expect(shouldRefreshOnChange({})).toBe(false);
  });

  it('时区列表与格式同时变化 → 仍需刷新（时区列表优先）', () => {
    expect(
      shouldRefreshOnChange({
        [STORAGE_KEY_TIMEZONES]: change(),
        [STORAGE_KEY_DATE_TIME_FORMATS]: change(),
      }),
    ).toBe(true);
  });
});

describe('SC-001 弹窗呈现延迟 —— 扩展自身的贡献部分', () => {
  it('解析 + 生成 3 行 + 渲染 DOM，单次耗时应远低于 100ms', () => {
    const timezones = [
      { id: 'Asia/Shanghai' },
      { id: 'America/New_York' },
      { id: 'Europe/London' },
    ];

    // 先热身一次（首次调用会构建时区目录缓存，属于一次性成本）
    renderZoneRows(document.createElement('div'), buildZoneRows(timezones, ISO, BASE_EPOCH_MS));

    const runs = 20;
    const start = performance.now();
    for (let index = 0; index < runs; index += 1) {
      const parsed = parseTimestamp('1704700800');
      expect(parsed?.epochMs).toBe(1704700800000);
      const rows = buildZoneRows(timezones, ISO, BASE_EPOCH_MS);
      renderZoneRows(document.createElement('div'), rows);
    }
    const perRun = (performance.now() - start) / runs;

    // 100ms 是「弹窗呈现」的**总**预算（含浏览器事件分发与绘制）；
    // 扩展自身这部分必须只占极小比例
    expect(perRun).toBeLessThan(20);
  });
});
