/**
 * 时区目录、检索与 UTC 偏移量计算 —— **纯逻辑模块**。
 *
 * 分层约束（plan.md「关键分层约束」）：本文件 MUST NOT 出现 `chrome.*` 调用或 DOM 引用，
 * 以保证可在 Vitest 中作为纯函数单测。
 *
 * 数据来源（research.md D1 / D2 / D3）：
 *
 * 1. `Intl.supportedValuesOf('timeZone')` 返回 **418** 条 location-based 时区。
 *    它**不含 `UTC`**、**不含任何 `Etc/*`** → 手动补入一条 `UTC`。
 * 2. 返回值是 CLDR **legacy 名**（`Asia/Calcutta` 等）而非 canonical 名
 *    → 内联 10 条 legacy → canonical 映射：对外统一输出 canonical 名，
 *      同时把 legacy 名纳入检索串（搜 "Calcutta" 能命中 "Kolkata"）。
 * 3. 浏览器没有「zone → 城市名」的官方 API
 *    → 城市名由 IANA ID 末段推导（`America/New_York` → `New York`）。
 * 4. UTC 偏移量取 `Intl.DateTimeFormat` 的 `timeZoneName:'longOffset'`
 *    → 输出恒为 `GMT±HH:MM`（实测 1676 次采样 0 例外），正则解析。
 */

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
  /** 城市短名（如 `Kolkata`）。 */
  city: string;
  /** 检索拼接串（小写）：`id + ' ' + city + ' ' + displayName + ' ' + legacyIds`。 */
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
 * ⚠️ 这**不是检索索引结构**（tasks.md T058 / 章程原则四）：它只是把 419 条目录
 * 条目（含预拼的检索串）缓存在内存里，避免每次按键都重建 419 个 formatter。
 * 匹配本身是**逐条线性扫描**（`String.includes`），没有倒排索引 / 字典树，
 * 也没有任何持久化缓存（不写 `chrome.storage`、不写 IndexedDB）。
 */
let catalogItems: readonly TimezoneCatalogItem[] | null = null;

function buildCatalogItems(): readonly TimezoneCatalogItem[] {
  const items = CANONICAL_IDS.map((id) => {
    const city = deriveCity(id);
    const legacyIds = LEGACY_IDS_BY_CANONICAL.get(id) ?? [];
    const displayName = getTimezoneDisplayName(id);
    const searchText = [id, city, displayName, ...legacyIds].join(' ').toLowerCase();
    return { id, legacyIds, displayName, city, searchText };
  });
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

/** 取某个时区的目录条目（用于设置页展示与写入 `TimezoneConfig`）。 */
export function getTimezoneCatalogItem(timezoneId: string): TimezoneCatalogItem | null {
  if (!isValidTimezoneId(timezoneId)) {
    return null;
  }
  const city = deriveCity(timezoneId);
  const legacyIds = LEGACY_IDS_BY_CANONICAL.get(timezoneId) ?? [];
  const displayName = getTimezoneDisplayName(timezoneId);
  const searchText = [timezoneId, city, displayName, ...legacyIds].join(' ').toLowerCase();
  return { id: timezoneId, legacyIds, displayName, city, searchText };
}

/**
 * 取完整时区目录（419 条，按 `Intl` 返回顺序）。
 *
 * 返回的是**懒构建**的检索索引 —— 首次调用会为 419 个时区各构造一个
 * `Intl.DateTimeFormat` 以取显示名（实测约 60ms），之后复用。
 *
 * 用途：设置页的时区下拉选单需要**全量**候选，而 `searchTimezones` 只返回
 * 命中项且上限 50 条。
 */
export function getTimezoneCatalog(): readonly TimezoneCatalogItem[] {
  return getCatalogItems();
}

/**
 * 按名称或城市名检索时区。
 *
 * - 空格分隔的多个词按「全部命中」过滤（AND 语义）。
 * - 排序：ID 精确 → ID 前缀 → 城市名 → 显示名 → 其余（保持目录顺序）。
 * - 结果上限 50 条。
 *
 * ⚠️ 匹配是**逐条线性扫描**（419 条 × 每条一次 `String.includes`），
 * 没有倒排索引等加速结构，也不写入任何持久化缓存（tasks.md T058 / 章程原则四）。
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
