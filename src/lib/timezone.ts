/**
 * 时区目录、检索与 UTC 偏移量计算 —— **纯逻辑模块**。
 *
 * 分层约束（plan.md「关键分层约束」）：本文件 MUST NOT 出现 `chrome.*` 调用或 DOM 引用，
 * 以保证可在 Vitest 中作为纯函数单测。
 *
 * 数据来源（research.md D1 / D2 / D3 / D10）：
 *
 * 1. `Intl.supportedValuesOf('timeZone')` 返回 **418** 条 location-based 时区。
 *    它**不含 `UTC`**、**不含任何 `Etc/*`** → 手动补入一条 `UTC`。
 * 2. 返回值是 CLDR **legacy 名**（`Asia/Calcutta` 等）而非 canonical 名
 *    → 内联 10 条 legacy → canonical 映射：对外统一输出 canonical 名，
 *      同时把 legacy 名纳入检索串（搜 "Calcutta" 能命中 "Kolkata"）。
 * 3. 浏览器没有「zone → 城市名」的官方 API
 *    → 城市名由静态表（`timezone-data.ts`）提供，表外回退到 IANA ID 末段。
 * 4. UTC 偏移量取 `Intl.DateTimeFormat` 的 `timeZoneName:'longOffset'`
 *    → 输出恒为 `GMT±HH:MM`（实测 1676 次采样 0 例外），正则解析。
 *
 * v0.4.0 的检索扩展（FR-044 / 决策 D1）：
 *
 * 检索串由 4 个维度拼成 —— `China` / `Beijing` / `CST` / `+8` 均命中
 * `Asia/Shanghai`（v0.3.0 只有 1/4 命中）。
 */

import { ZONE_META } from './timezone-data';

/** 检索结果上限（超出部分按排序截断）。 */
const MAX_SEARCH_RESULTS = 50;

/**
 * legacy → canonical 映射（10 条）。
 *
 * 必须自己维护的原因：`Intl.DateTimeFormat` 两种名字都能解析，但
 * `resolvedOptions().timeZone` 会**回落成 legacy 名**，不自己映射就无法输出 canonical ID。
 */
const LEGACY_TO_CANONICAL: Readonly<Record<string, string>> = {
  'Asia/Calcutta': 'Asia/Kolkata',
  'Europe/Kiev': 'Europe/Kyiv',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'Africa/Asmera': 'Africa/Asmara',
  'Pacific/Ponape': 'Pacific/Pohnpei',
  'Pacific/Enderbury': 'Pacific/Kanton',
  'America/Godthab': 'America/Nuuk',
  'Asia/Rangoon': 'Asia/Yangon',
};

/** 时区目录条目。 */
export interface TimezoneCatalogItem {
  /** canonical IANA ID（如 `Asia/Kolkata`）。 */
  id: string;
  /** 该时区的 legacy 别名（用于检索命中），通常为空数组。 */
  legacyIds: readonly string[];
  /** 英文显示名（如 `India Standard Time`），取不到时回退到城市短名。 */
  displayName: string;
  /** 城市短名（由 IANA ID 末段推导，如 `Kolkata`）。 */
  city: string;
  /** CLDR 的 exemplar city（如 `Asia/Shanghai` → `Beijing`），静态表未收录时回退到 `city`。 */
  exemplarCity: string;
  /** 国家 / 地区（如 `China`），静态表未收录时为空串。 */
  country: string;
  /** CLDR 短名（如 `EST`、`GMT+8`），取不到时为空串。 */
  shortName: string;
  /** 时区缩写静态表（如 `['CST', 'China Standard Time']`），未收录时为空数组。 */
  abbreviations: readonly string[];
  /** 所属洲（由 IANA ID 首段推导，零额外数据）。 */
  continent: string;
  /** 检索拼接串（小写）：多维度拼接。 */
  searchText: string;
}

/* ------------------------------------------------------------------ *
 * 目录构建
 * ------------------------------------------------------------------ */

function readSupportedTimeZones(): string[] {
  if (typeof Intl.supportedValuesOf !== 'function') {
    return [];
  }
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return [];
  }
}

/**
 * 构建 canonical 时区 ID 列表：`Intl` 的 418 条（legacy 名映射为 canonical 名）
 * + 手动补入的 `UTC`。
 */
function buildCanonicalIds(): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();

  for (const rawId of readSupportedTimeZones()) {
    const canonicalId = LEGACY_TO_CANONICAL[rawId] ?? rawId;
    if (seen.has(canonicalId)) {
      continue;
    }
    seen.add(canonicalId);
    ids.push(canonicalId);
  }

  if (!seen.has('UTC')) {
    ids.push('UTC');
  }

  return ids;
}

/** 全部 canonical 时区 ID（`Intl` 的 418 条 + `UTC`）。 */
const CANONICAL_IDS: readonly string[] = buildCanonicalIds();

/** canonical ID 集合，用于 O(1) 合法性校验。 */
const CANONICAL_ID_SET: ReadonlySet<string> = new Set(CANONICAL_IDS);

/** canonical ID → 其 legacy 别名列表。 */
const LEGACY_IDS_BY_CANONICAL: ReadonlyMap<string, readonly string[]> = (() => {
  const map = new Map<string, string[]>();
  for (const [legacyId, canonicalId] of Object.entries(LEGACY_TO_CANONICAL)) {
    const list = map.get(canonicalId);
    if (list) {
      list.push(legacyId);
    } else {
      map.set(canonicalId, [legacyId]);
    }
  }
  return map;
})();

/* ------------------------------------------------------------------ *
 * 名称推导
 * ------------------------------------------------------------------ */

/** 从 IANA ID 末段推导城市名：`America/New_York` → `New York`。 */
function deriveCity(timezoneId: string): string {
  const lastSegment = timezoneId.split('/').pop();
  return lastSegment ? lastSegment.replace(/_/g, ' ') : timezoneId;
}

/** 从 IANA ID 首段推导洲名：`America/New_York` → `America`。 */
function deriveContinent(timezoneId: string): string {
  const firstSegment = timezoneId.split('/')[0];
  if (!firstSegment || firstSegment === timezoneId) {
    return 'Other';
  }
  return firstSegment;
}

const displayNameFormatters = new Map<string, Intl.DateTimeFormat>();

function getDisplayNameFormatter(timezoneId: string): Intl.DateTimeFormat | null {
  const cached = displayNameFormatters.get(timezoneId);
  if (cached) {
    return cached;
  }
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezoneId,
      timeZoneName: 'long',
    });
    displayNameFormatters.set(timezoneId, formatter);
    return formatter;
  } catch {
    return null;
  }
}

/**
 * 取时区的英文显示名（CLDR long name，如 `China Standard Time`），
 * 取不到时回退到城市短名。
 */
export function getTimezoneDisplayName(timezoneId: string): string {
  const formatter = getDisplayNameFormatter(timezoneId);
  if (!formatter) {
    return deriveCity(timezoneId);
  }
  const parts = formatter.formatToParts(new Date());
  const name = parts.find((part) => part.type === 'timeZoneName')?.value?.trim();
  return name ? name : deriveCity(timezoneId);
}

const shortNameFormatters = new Map<string, Intl.DateTimeFormat>();

function getShortNameFormatter(timezoneId: string): Intl.DateTimeFormat | null {
  const cached = shortNameFormatters.get(timezoneId);
  if (cached) {
    return cached;
  }
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezoneId,
      timeZoneName: 'short',
    });
    shortNameFormatters.set(timezoneId, formatter);
    return formatter;
  } catch {
    return null;
  }
}

/**
 * 取时区的 CLDR **短名**（如 `EST`、`GMT+8`）。
 *
 * ⚠️ CLDR 短名在多数时区返回的是 `GMT+8` 这类偏移表达，而非 `CST` 这样的传统缩写
 * —— 传统缩写由静态表（`timezone-data.ts`）补齐。
 */
export function getTimezoneShortName(timezoneId: string): string {
  const formatter = getShortNameFormatter(timezoneId);
  if (!formatter) {
    return '';
  }
  try {
    const parts = formatter.formatToParts(new Date());
    const name = parts.find((part) => part.type === 'timeZoneName')?.value?.trim();
    return name ?? '';
  } catch {
    return '';
  }
}

/* ------------------------------------------------------------------ *
 * UTC 偏移量
 * ------------------------------------------------------------------ */

const offsetFormatters = new Map<string, Intl.DateTimeFormat>();

function getOffsetFormatter(timezoneId: string): Intl.DateTimeFormat {
  const cached = offsetFormatters.get(timezoneId);
  if (cached) {
    return cached;
  }
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezoneId,
      timeZoneName: 'longOffset',
    });
  } catch {
    // 非法时区 ID：回退到 UTC，避免调用方因 RangeError 崩溃
    formatter = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', timeZoneName: 'longOffset' });
  }
  offsetFormatters.set(timezoneId, formatter);
  return formatter;
}

/**
 * 取某一瞬时在目标时区的 UTC 偏移量（分钟）。
 *
 * 形如 `+0800` 对应 `480`；负偏移为负数；零偏移为 `0`（不是 `-0`）。
 */
export function getUtcOffsetMinutes(epochMs: number, timezoneId: string): number {
  const parts = getOffsetFormatter(timezoneId).formatToParts(new Date(epochMs));
  const raw = parts.find((part) => part.type === 'timeZoneName')?.value ?? 'GMT+00:00';
  const matched = /^GMT([+-])(\d{2}):(\d{2})/.exec(raw);
  if (!matched) {
    return 0;
  }
  const minutes = Number(matched[2]) * 60 + Number(matched[3]);
  return matched[1] === '-' ? -minutes : minutes;
}

/**
 * 生成 UTC 偏移的**多种文本形态**，供多维检索使用（FR-044）。
 *
 * 必须同时包含 `+0800` / `GMT+8` / `UTC+08:00` 三种写法 —— 用户可能用其中任意
 * 一种来搜时区。
 */
function buildOffsetTexts(offsetMinutes: number): string[] {
  const sign = offsetMinutes < 0 ? '-' : '+';
  const absolute = Math.abs(offsetMinutes);
  const hours = Math.floor(absolute / 60);
  const minutes = absolute % 60;
  const hoursText = String(hours);
  const hoursPadded = String(hours).padStart(2, '0');
  const minutesText = String(minutes).padStart(2, '0');

  const texts = [
    `${sign}${hoursPadded}${minutesText}`,
    `${sign}${hoursPadded}:${minutesText}`,
    `GMT${sign}${hoursText}`,
    `GMT${sign}${hoursPadded}:${minutesText}`,
    `UTC${sign}${hoursText}`,
    `UTC${sign}${hoursPadded}:${minutesText}`,
  ];

  // 整点时补一个不带分钟的写法，让 `+8` 这类查询能命中
  if (minutes === 0) {
    texts.push(`GMT${sign}${hoursText}:00`);
  }

  return texts;
}

/* ------------------------------------------------------------------ *
 * 目录缓存（懒构建）
 * ------------------------------------------------------------------ */

/**
 * 目录条目缓存。
 *
 * 懒构建的原因：419 个时区的 `displayName` 需要各构造一个 `Intl.DateTimeFormat`
 * （实测约 60ms），这是一次性成本，不应拖慢只需要「校验 ID 合法性」的路径
 * （content script / service worker 的存储读取）。
 *
 * ⚠️ 这**不是检索索引结构**（章程原则四）：它只是把 419 条目录条目（含预拼的
 * 检索串）缓存在内存里，避免每次按键都重建 419 个 formatter。
 * 匹配本身是**逐条线性扫描**（`String.includes`），没有倒排索引 / 字典树，
 * 也没有任何持久化缓存（不写 `chrome.storage`、不写 IndexedDB）。
 */
let catalogItems: readonly TimezoneCatalogItem[] | null = null;

/** 构建单个目录条目（供缓存与单条查询共用）。 */
function buildCatalogItem(id: string, legacyIds: readonly string[]): TimezoneCatalogItem {
  const meta = ZONE_META[id];
  const city = deriveCity(id);
  const exemplarCity = meta?.[1] ?? city;
  const country = meta?.[0] ?? '';
  const abbreviations = meta?.[2] ?? [];
  const displayName = getTimezoneDisplayName(id);
  const offsetMinutes = getUtcOffsetMinutes(Date.now(), id);
  const offsetTexts = buildOffsetTexts(offsetMinutes);
  // 短名优先取静态表的首个缩写（表外的时区才回落到 CLDR 短名）——
  // 这样目录构建只需要 2 个 `Intl` 实例（long + longOffset）而不是 3 个，
  // 实测把首次目录构建控制在 100ms 预算内（FR-045）。
  const shortName = abbreviations[0] ?? getTimezoneShortName(id);
  const continent = deriveContinent(id);
  const searchText = [
    id,
    city,
    exemplarCity,
    displayName,
    ...legacyIds,
    country,
    shortName,
    ...abbreviations,
    ...offsetTexts,
  ]
    .join(' ')
    .toLowerCase();

  return {
    id,
    legacyIds,
    displayName,
    city,
    exemplarCity,
    country,
    shortName,
    abbreviations,
    continent,
    searchText,
  };
}

function buildCatalogItems(): readonly TimezoneCatalogItem[] {
  const items = CANONICAL_IDS.map((id) =>
    buildCatalogItem(id, LEGACY_IDS_BY_CANONICAL.get(id) ?? []),
  );
  catalogItems = items;
  return items;
}

function getCatalogItems(): readonly TimezoneCatalogItem[] {
  return catalogItems ?? buildCatalogItems();
}

/* ------------------------------------------------------------------ *
 * 公开 API
 * ------------------------------------------------------------------ */

/**
 * 判断一个 ID 是否为 TimeLens 支持的时区。
 *
 * 只接受**目录中的 canonical ID**（`Intl` 的 418 条映射后 + `UTC`）：
 * legacy 名（`Asia/Calcutta`）不在目录内，存储中出现时按非法项丢弃，
 * 避免同一时区以两种写法并存、导致重复行与顺序错乱。
 */
export function isValidTimezoneId(id: unknown): id is string {
  return typeof id === 'string' && CANONICAL_ID_SET.has(id);
}

/**
 * 把任意时区名映射到目录里的 **canonical ID**。
 *
 * 浏览器本地时区来自 `Intl.DateTimeFormat().resolvedOptions().timeZone` ——
 * 它**可能返回 legacy 名**（`Asia/Calcutta` / `America/Buenos_Aires` 等），
 * 而 legacy 名不在目录内（`isValidTimezoneId` 会判为非法）。
 *
 * @returns canonical ID；该时区不在目录内时返回 `null`
 */
export function toCanonicalTimezoneId(rawId: unknown): string | null {
  if (typeof rawId !== 'string' || rawId.length === 0) {
    return null;
  }
  const canonical = LEGACY_TO_CANONICAL[rawId] ?? rawId;
  return CANONICAL_ID_SET.has(canonical) ? canonical : null;
}

/** 取某个时区的目录条目（用于展示与写入 `TimezoneConfig`）。 */
export function getTimezoneCatalogItem(timezoneId: string): TimezoneCatalogItem | null {
  if (!isValidTimezoneId(timezoneId)) {
    return null;
  }
  return buildCatalogItem(timezoneId, LEGACY_IDS_BY_CANONICAL.get(timezoneId) ?? []);
}

/**
 * 取完整时区目录（419 条，按 `Intl` 返回顺序）。
 *
 * 返回的是**懒构建**的检索索引 —— 首次调用会为 419 个时区各构造一个
 * `Intl.DateTimeFormat` 以取显示名（实测约 60ms），之后复用。
 */
export function getTimezoneCatalog(): readonly TimezoneCatalogItem[] {
  return getCatalogItems();
}

/**
 * 按名称或城市名检索时区（多维关键词）。
 *
 * - 空格分隔的多个词按「全部命中」过滤（AND 语义）。
 * - 检索维度：IANA ID、城市、国家 / 地区、CLDR 长名与短名、时区缩写、UTC 偏移的
 *   多种文本形态（FR-044）。
 * - 排序：ID 精确 → ID 前缀 → 城市名 → 显示名 → 其余（保持目录顺序）。
 * - 结果上限 50 条。
 *
 * ⚠️ 匹配是**逐条线性扫描**（419 条 × 每条一次 `String.includes`），
 * 没有倒排索引等加速结构，也不写入任何持久化缓存（章程原则八）。
 */
export function searchTimezones(query: string): TimezoneCatalogItem[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return [];
  }

  const terms = normalized.split(/\s+/).filter(Boolean);
  const matched = getCatalogItems().filter((item) =>
    terms.every((term) => item.searchText.includes(term)),
  );

  const rank = (item: TimezoneCatalogItem): number => {
    const id = item.id.toLowerCase();
    if (id === normalized) {
      return 0;
    }
    if (id.startsWith(normalized)) {
      return 1;
    }
    if (item.city.toLowerCase().startsWith(normalized)) {
      return 2;
    }
    if (item.displayName.toLowerCase().startsWith(normalized)) {
      return 3;
    }
    return 4;
  };

  return matched.sort((a, b) => rank(a) - rank(b)).slice(0, MAX_SEARCH_RESULTS);
}
