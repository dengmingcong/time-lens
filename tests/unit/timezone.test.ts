import { describe, expect, it, vi } from 'vitest';
import {
  getTimezoneCatalog,
  getTimezoneCatalogItem,
  getTimezoneDisplayName,
  getUtcOffsetMinutes,
  isValidTimezoneId,
  searchTimezones,
} from '../../src/lib/timezone';
import { formatUtcOffset } from '../../src/lib/datetime-format';
import { formatShortUtcOffset } from '../../src/lib/timezone-format';

/** research.md D1 实测：Chrome 158 / Node 24 的 `Intl.supportedValuesOf('timeZone')` 返回 418 条。 */
const INTL_TIMEZONE_COUNT = 418;

/** contracts/datetime-format.md §4 基准瞬时：UTC 2024-01-08T04:00:00Z。 */
const BASE_EPOCH_MS = Date.UTC(2024, 0, 8, 4, 0, 0);
/** 同一年的 7 月瞬时（用于美国夏令时）。 */
const JULY_EPOCH_MS = Date.UTC(2024, 6, 8, 4, 0, 0);

/** 内联的 10 条 legacy → canonical 映射（research.md D1）。 */
const LEGACY_MAPPING: ReadonlyArray<{ legacy: string; canonical: string }> = [
  { legacy: 'Asia/Calcutta', canonical: 'Asia/Kolkata' },
  { legacy: 'Europe/Kiev', canonical: 'Europe/Kyiv' },
  { legacy: 'Asia/Saigon', canonical: 'Asia/Ho_Chi_Minh' },
  { legacy: 'Asia/Katmandu', canonical: 'Asia/Kathmandu' },
  { legacy: 'America/Buenos_Aires', canonical: 'America/Argentina/Buenos_Aires' },
  { legacy: 'Africa/Asmera', canonical: 'Africa/Asmara' },
  { legacy: 'Pacific/Ponape', canonical: 'Pacific/Pohnpei' },
  { legacy: 'Pacific/Enderbury', canonical: 'Pacific/Kanton' },
  { legacy: 'America/Godthab', canonical: 'America/Nuuk' },
  { legacy: 'Asia/Rangoon', canonical: 'Asia/Yangon' },
];

/** 与实现一致的 canonical ID 列表（用于校验目录覆盖率）。 */
function buildCanonicalIds(): string[] {
  const legacyToCanonical: Record<string, string> = {};
  for (const { legacy, canonical } of LEGACY_MAPPING) {
    legacyToCanonical[legacy] = canonical;
  }
  const ids = Intl.supportedValuesOf('timeZone').map((id) => legacyToCanonical[id] ?? id);
  ids.push('UTC');
  return ids;
}

describe('时区目录', () => {
  it('Intl 提供 418 条时区且不含 UTC（手动补入的前提）', () => {
    const supported = Intl.supportedValuesOf('timeZone');
    expect(supported).toHaveLength(INTL_TIMEZONE_COUNT);
    expect(supported).not.toContain('UTC');
  });

  it('目录覆盖 Intl 的 418 条 canonical ID + UTC（共 419 条）', () => {
    const canonicalIds = buildCanonicalIds();
    expect(canonicalIds).toHaveLength(INTL_TIMEZONE_COUNT + 1);

    for (const id of canonicalIds) {
      expect(getTimezoneCatalogItem(id)).not.toBeNull();
      expect(isValidTimezoneId(id)).toBe(true);
    }
  });

  it('UTC 是合法时区 ID', () => {
    expect(isValidTimezoneId('UTC')).toBe(true);
  });

  it('非法 ID 一律判为无效', () => {
    expect(isValidTimezoneId('Not/AZone')).toBe(false);
    expect(isValidTimezoneId('')).toBe(false);
    expect(isValidTimezoneId(undefined)).toBe(false);
    expect(isValidTimezoneId(42)).toBe(false);
  });

  it('10 条 legacy 映射生效：canonical 在目录内，legacy 不在目录内', () => {
    for (const { legacy, canonical } of LEGACY_MAPPING) {
      expect(isValidTimezoneId(canonical)).toBe(true);
      expect(isValidTimezoneId(legacy)).toBe(false);
    }
  });

  it('10 条 legacy 映射生效：按 legacy 名检索能命中 canonical 条目', () => {
    for (const { legacy, canonical } of LEGACY_MAPPING) {
      const legacyCity = legacy.split('/').pop()!.replace(/_/g, ' ');
      const results = searchTimezones(legacyCity);
      expect(results.map((item) => item.id)).toContain(canonical);
    }
  });

  it('城市名推导覆盖 418/418 且零重复', () => {
    const canonicalIds = buildCanonicalIds();
    const cities = canonicalIds.map((id) => getTimezoneCatalogItem(id)?.city ?? '');

    expect(cities).toHaveLength(INTL_TIMEZONE_COUNT + 1);
    expect(cities.every((city) => city.length > 0)).toBe(true);
    expect(new Set(cities).size).toBe(cities.length);
  });

  it('城市名由 IANA ID 末段推导', () => {
    expect(getTimezoneCatalogItem('America/New_York')?.city).toBe('New York');
    expect(getTimezoneCatalogItem('Asia/Shanghai')?.city).toBe('Shanghai');
    expect(getTimezoneCatalogItem('America/Argentina/Buenos_Aires')?.city).toBe('Buenos Aires');
  });

  it('显示名取 CLDR 英文长名', () => {
    expect(getTimezoneDisplayName('Asia/Shanghai')).toBe('China Standard Time');
    expect(getTimezoneDisplayName('Asia/Kolkata')).toBe('India Standard Time');
  });
});

describe('getTimezoneCatalog', () => {
  it('返回全量目录（419 条，含 UTC）', () => {
    const catalog = getTimezoneCatalog();
    expect(catalog).toHaveLength(419);
    expect(catalog.some((item) => item.id === 'UTC')).toBe(true);
  });

  it('每条都有 id、displayName 与检索串', () => {
    for (const item of getTimezoneCatalog()) {
      expect(item.id).toBeTruthy();
      expect(item.displayName).toBeTruthy();
      expect(item.searchText).toBe(item.searchText.toLowerCase());
    }
  });

  it('返回的是缓存的同一份目录条目（不重复构建）', () => {
    expect(getTimezoneCatalog()).toBe(getTimezoneCatalog());
  });
});

describe('searchTimezones', () => {
  it('"new york" 命中 America/New_York', () => {
    const results = searchTimezones('new york');
    expect(results.map((item) => item.id)).toContain('America/New_York');
  });

  it('响应耗时 < 100ms（SC-005）', () => {
    // 目录缓存是一次性构建成本（419 个 Intl formatter），先预热再测量检索本身
    searchTimezones('warmup');

    const start = performance.now();
    const results = searchTimezones('new york');
    const elapsed = performance.now() - start;

    expect(results.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(100);
  });

  it('首次检索（含一次性目录构建）仍在可接受范围内', async () => {
    vi.resetModules();
    const fresh = await import('../../src/lib/timezone');

    const start = performance.now();
    fresh.searchTimezones('tokyo');
    const elapsed = performance.now() - start;

    expect(elapsed).toBeLessThan(500);
  });

  it('检索是纯内存的：不触碰 chrome.* / localStorage / sessionStorage（T058）', () => {
    // 置空 chrome 全局：若检索链路依赖扩展 API，这里会直接抛错
    vi.stubGlobal('chrome', undefined);

    const getItem = vi.spyOn(Storage.prototype, 'getItem');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    expect(searchTimezones('new york').length).toBeGreaterThan(0);
    expect(searchTimezones('tokyo').length).toBeGreaterThan(0);

    // 没有任何本地持久化读写
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });

  it('匹配是逐条线性扫描：命中判定只看每条自身的检索串（T058）', () => {
    const results = searchTimezones('india standard time');

    // 命中项的检索串必须**自身**包含全部关键词（不是靠某种索引拼接出来的）
    for (const item of results) {
      expect(item.searchText).toContain('india');
      expect(item.searchText).toContain('standard');
      expect(item.searchText).toContain('time');
    }
    expect(results.map((item) => item.id)).toContain('Asia/Kolkata');
  });

  it('按 canonical 名检索', () => {
    expect(searchTimezones('Asia/Tokyo').map((item) => item.id)).toContain('Asia/Tokyo');
    expect(searchTimezones('Kolkata').map((item) => item.id)).toContain('Asia/Kolkata');
  });

  it('多词为 AND 语义', () => {
    const results = searchTimezones('new york');
    expect(results.every((item) => item.searchText.includes('new'))).toBe(true);
    expect(results.every((item) => item.searchText.includes('york'))).toBe(true);
    expect(searchTimezones('new atlantis')).toHaveLength(0);
  });

  it('空查询返回空结果', () => {
    expect(searchTimezones('')).toHaveLength(0);
    expect(searchTimezones('   ')).toHaveLength(0);
  });

  it('结果上限 50 条', () => {
    expect(searchTimezones('a').length).toBeLessThanOrEqual(50);
  });

  it('ID 精确匹配排在最前', () => {
    const results = searchTimezones('Asia/Tokyo');
    expect(results[0]?.id).toBe('Asia/Tokyo');
  });
});

describe('多维关键词检索（FR-044）', () => {
  it('China 命中 Asia/Shanghai（国家 / CLDR 长名）', () => {
    expect(searchTimezones('China').map((item) => item.id)).toContain('Asia/Shanghai');
  });

  it('Beijing 命中 Asia/Shanghai（城市名）', () => {
    expect(searchTimezones('Beijing').map((item) => item.id)).toContain('Asia/Shanghai');
  });

  it('CST 命中 Asia/Shanghai（时区缩写）', () => {
    expect(searchTimezones('CST').map((item) => item.id)).toContain('Asia/Shanghai');
  });

  it('+8 命中 Asia/Shanghai（UTC 偏移）', () => {
    expect(searchTimezones('+8').map((item) => item.id)).toContain('Asia/Shanghai');
  });

  it('UTC+08:00 与 GMT+8 同样命中', () => {
    expect(searchTimezones('UTC+08:00').map((item) => item.id)).toContain('Asia/Shanghai');
    expect(searchTimezones('GMT+8').map((item) => item.id)).toContain('Asia/Shanghai');
  });

  it('既有维度仍然有效（ID / 城市 / 显示名 / legacy）', () => {
    expect(searchTimezones('Asia/Tokyo').map((item) => item.id)).toContain('Asia/Tokyo');
    expect(searchTimezones('Kolkata').map((item) => item.id)).toContain('Asia/Kolkata');
    expect(searchTimezones('india standard time').map((item) => item.id)).toContain('Asia/Kolkata');
    expect(searchTimezones('Calcutta').map((item) => item.id)).toContain('Asia/Kolkata');
  });

  it('新增维度后仍在 100ms 预算内', () => {
    searchTimezones('warmup');

    const start = performance.now();
    const results = searchTimezones('Beijing');
    const elapsed = performance.now() - start;

    expect(results.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(100);
  });
});

describe('洲分组元数据（FR-042）', () => {
  it('continent 由 IANA ID 首段推导', () => {
    expect(getTimezoneCatalogItem('Asia/Shanghai')?.continent).toBe('Asia');
    expect(getTimezoneCatalogItem('America/New_York')?.continent).toBe('America');
    expect(getTimezoneCatalogItem('Europe/London')?.continent).toBe('Europe');
    expect(getTimezoneCatalogItem('UTC')?.continent).toBe('Other');
  });

  it('目录条目的国家 / 缩写 / 短名字段存在', () => {
    const shanghai = getTimezoneCatalogItem('Asia/Shanghai');
    expect(shanghai?.country).toBe('China');
    expect(shanghai?.abbreviations).toContain('CST');
    expect(shanghai?.shortName).toBeTruthy();
  });
});

describe('getUtcOffsetMinutes', () => {
  it('与 formatUtcOffset 的 7 个基准一致', () => {
    const cases: ReadonlyArray<{
      timezoneId: string;
      epochMs: number;
      offsetText: string;
      minutes: number;
    }> = [
      { timezoneId: 'Asia/Shanghai', epochMs: BASE_EPOCH_MS, offsetText: '+0800', minutes: 480 },
      { timezoneId: 'Asia/Kolkata', epochMs: BASE_EPOCH_MS, offsetText: '+0530', minutes: 330 },
      {
        timezoneId: 'America/New_York',
        epochMs: BASE_EPOCH_MS,
        offsetText: '-0500',
        minutes: -300,
      },
      {
        timezoneId: 'America/New_York',
        epochMs: JULY_EPOCH_MS,
        offsetText: '-0400',
        minutes: -240,
      },
      {
        timezoneId: 'America/St_Johns',
        epochMs: BASE_EPOCH_MS,
        offsetText: '-0330',
        minutes: -210,
      },
      { timezoneId: 'Pacific/Chatham', epochMs: BASE_EPOCH_MS, offsetText: '+1345', minutes: 825 },
      { timezoneId: 'UTC', epochMs: BASE_EPOCH_MS, offsetText: '+0000', minutes: 0 },
    ];

    for (const { timezoneId, epochMs, offsetText, minutes } of cases) {
      expect(formatUtcOffset(epochMs, timezoneId)).toBe(offsetText);
      expect(getUtcOffsetMinutes(epochMs, timezoneId)).toBe(minutes);
    }
  });

  it('零偏移为 0，不是 -0', () => {
    expect(Object.is(getUtcOffsetMinutes(BASE_EPOCH_MS, 'UTC'), 0)).toBe(true);
  });
});

/**
 * **短**偏移量 —— JSON 提取页卡片上那个小标签用的（`+0` / `+9` / `-8`）。
 */
describe('formatShortUtcOffset —— 短偏移量', () => {
  it('整小时偏移 → 只留小时，不补零、不带 UTC 前缀', () => {
    expect(formatShortUtcOffset(BASE_EPOCH_MS, 'UTC')).toBe('+0');
    expect(formatShortUtcOffset(BASE_EPOCH_MS, 'Asia/Shanghai')).toBe('+8');
    expect(formatShortUtcOffset(BASE_EPOCH_MS, 'Asia/Tokyo')).toBe('+9');
    expect(formatShortUtcOffset(JULY_EPOCH_MS, 'America/Los_Angeles')).toBe('-7');
  });

  it('半小时 / 45 分偏移 → 保留分钟部分', () => {
    expect(formatShortUtcOffset(BASE_EPOCH_MS, 'Asia/Kolkata')).toBe('+5:30');
    expect(formatShortUtcOffset(BASE_EPOCH_MS, 'America/St_Johns')).toBe('-3:30');
    expect(formatShortUtcOffset(BASE_EPOCH_MS, 'Pacific/Chatham')).toBe('+13:45');
  });
});
