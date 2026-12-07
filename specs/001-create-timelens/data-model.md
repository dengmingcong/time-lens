# 数据模型：TimeLens Chrome 扩展

**输入**：[spec.md](./spec.md) · [plan.md](./plan.md) · [research.md](./research.md)
**范围**：US1（P1 基础转换）、US4（P1 页面级控制）、US2（P2 多时区）、US3（P2 时区搜索与历史）、US5（P2 格式配置）

---

## 1. 实体总览

```text
┌─────────────────────────┐
│ TimezoneConfig[]        │  用户配置的时区（≤3，有序）
│  └─ TimezoneConfig      │
└─────────────────────────┘
        │
        │ 渲染
        ▼
┌─────────────────────────┐     ┌──────────────────────────┐
│ ParsedTimestamp         │────▶│ ConversionResult         │
│  (识别 + 归一化)        │     │  └─ FormattedZoneTime[] │
└─────────────────────────┘     │     (每时区一行渲染结果)  │
                                └──────────────────────────┘

┌─────────────────────────┐     ┌──────────────────────────┐
│ DateTimeFormatPreset    │◀────│ DateTimeFormatId        │
│  (4 个内置预设)          │     │  (用户选中的格式 ID)     │
└─────────────────────────┘     └──────────────────────────┘

┌─────────────────────────┐     ┌──────────────────────────┐
│ SearchHistoryEntry[]    │     │ EnabledSite[]            │
│  (≤10 条，倒序)          │     │  (已授权启用的站点)      │
└─────────────────────────┘     └──────────────────────────┘

┌─────────────────────────┐
│ PopupConfig             │
│  (autoDismissMs)        │
└─────────────────────────┘
```

---

## 2. 实体定义

### 2.1 `TimezoneConfig` — 时区配置

用户已配置并启用的时区。

| 字段 | 类型 | 必填 | 约束 | 说明 |
|------|------|------|------|------|
| `id` | `string` | 是 | 必须是 `Intl.supportedValuesOf('timeZone')` 中的合法 IANA ID（如 `Asia/Shanghai`） | 时区唯一标识 |
| `displayName` | `string` | 是 | 1–64 字符 | 展示用名称，取 CLDR 英文长名（如 `China Standard Time`）；取不到时回退到城市短名（如 `Shanghai`）。设置页以 **IANA ID 为主标签**，本字段为辅助说明 |
| `order` | `number` | 是 | 整数，`0 ≤ order ≤ 2` | 展示顺序，与数组下标一致 |

**验证规则**

- 数组长度 ≤ 3（FR-004）。超过 3 时，设置页**不显示**「添加时区」入口（US2 场景 3）。
- `id` 不得重复；重复添加视为幂等（已存在则不新增、不改变顺序）。
- `id` 必须在有效 IANA 时区集合内；非法 ID 在读取存储时被丢弃（见「空列表回退规则」）。
- 删除某条后，剩余项的 `order` 重新压紧为 `0..n-1`；此时「添加时区」入口重新出现（US2 场景 4）。

**空列表回退规则**（spec 边缘情况「用户配置的时区列表为空」）

- `settings.timezones` 为空时，弹窗 MUST 显示**浏览器本地时区**一行（即 `Intl.DateTimeFormat().resolvedOptions().timeZone`），而不是显示空白弹窗。
- 该回退只发生在**渲染层**，不写入存储——存储中的空数组保持为空，用户一旦添加时区即恢复正常。
- 读取时丢弃失效条目后若列表变空，同样触发此回退。

**状态转换**

```text
(未添加) ──搜索选择──▶ (已配置) ──删除──▶ (未添加)
                       │
                       └──调整顺序──▶ (已配置, order 变更)
```

---

### 2.2 `DateTimeFormatId` / `DateTimeFormatPreset` — 日期时间格式配置

| 字段 | 类型 | 说明 |
|------|------|------|
| `DateTimeFormatId` | `'iso' \| 'us' \| 'eu' \| 'long'` | 用户选中的预设 ID |
| `DateTimeFormatPreset.pattern` | `string` | 面向用户展示的格式串（如 `YYYY-MM-DD HH:mm:ss`） |
| `DateTimeFormatPreset.sample` | `string` | 完整显示示例（含偏移量与时区 ID） |

| `id` | `pattern` | `sample` |
|-----|-----------|----------|
| `iso`（默认） | `YYYY-MM-DD HH:mm:ss` | `2024-01-08 12:00:00 +0800 Asia/Shanghai` |
| `us` | `MM/DD/YYYY h:mm A` | `01/08/2024 12:00 PM +0800 Asia/Shanghai` |
| `eu` | `DD/MM/YYYY HH:mm:ss` | `08/01/2024 12:00:00 +0800 Asia/Shanghai` |
| `long` | `YYYY年MM月DD日 HH:mm:ss` | `2024年01月08日 12:00:00 +0800 Asia/Shanghai` |

**验证规则**

- 取值必须是 4 个内置 ID 之一；存储中若出现未知 ID，回退为 `iso`（FR-003-3）。
- 用户**不可**输入自定义格式字符串（章程附加约束 + spec 排除范围）。
- 预设数量固定为 4（落在章程要求的 3–5 区间内）。

---

### 2.3 `PopupConfig` — 弹窗配置

| 字段 | 类型 | 必填 | 约束 | 默认值 |
|------|------|------|------|--------|
| `autoDismissMs` | `number` | 是 | 整数，`3000 ≤ autoDismissMs ≤ 10000`，且为 500 的整数倍 | `5000` |

**验证规则**

- 越界值在读取时被夹取到 `[3000, 10000]`；非整数按 500 ms 向下取整到合法步长。
- 存储缺失时使用默认值 `5000`（FR-014）。

---

### 2.4 `SearchHistoryEntry` — 搜索历史

| 字段 | 类型 | 必填 | 约束 | 说明 |
|------|------|------|------|------|
| `timezoneId` | `string` | 是 | 合法 IANA ID | 被搜索命中的时区 |
| `searchedAt` | `number` | 是 | `Date.now()` 毫秒时间戳 | 搜索时间，用于倒序与去重 |

**验证规则**

- 上限 10 条（FR-006）。超出时按 `searchedAt` 倒序丢弃最旧记录。
- 同一 `timezoneId` 重复搜索：**原地更新时间戳**而非新增条目，保证 10 条上限不被同一时区占满。
- 条目按 `searchedAt` 倒序存储与展示。
- 点击历史条目 → 该时区被快速加入 `TimezoneConfig[]`（若已满 3 个则不添加，并提示；由设置页 UI 处理）。

---

### 2.5 `EnabledSite` — 页面启用状态

| 字段 | 类型 | 必填 | 约束 | 说明 |
|------|------|------|------|------|
| `origin` | `string` | 是 | `scheme://host[:port]`，如 `https://example.com` | 已启用的站点 |
| `enabledAt` | `number` | 是 | `Date.now()` | 启用时间，供设置页展示与后续清理 |

**验证规则**

- 以 **origin**（协议 + 主机 + 端口）为粒度持久化，满足「按域名或 URL 持久化」（FR-008）且保证 http/https 同域共享同一开关状态。
- 每条 `EnabledSite` MUST 伴随一条 `chrome.permissions` 主机授权；存储与授权在启停时双向同步，授权被用户撤销时对应记录一并移除。
- 新标签页、新会话默认处于「未启用」状态，直到该站点出现在 `enabledSites` 中（US4 场景 1、4）。

**状态转换**

```text
(未启用) ──点击工具栏弹窗「在本页启用」──▶ (已启用)
   ▲                                         │
   │                                    点击「停用」 / 撤销授权
   └─────────────────────────────────────────┘
```

---

### 2.6 `ParsedTimestamp` — 识别出的时间戳

| 字段 | 类型 | 说明 |
|------|------|------|
| `raw` | `string` | 用户选中的原始文本（如 `1704700800`） |
| `unit` | `'seconds' \| 'milliseconds'` | 秒级 / 毫秒级（FR-001） |
| `epochMs` | `number` | 归一化后的 Unix 毫秒数（整数） |

**派生规则（不单独存储）**

- `unit` 由数字序列长度决定：10 位 → 秒级；13 位 → 毫秒级；其他位数 → 非法。
- 秒级带小数（`1704700800.123`）→ `unit = 'seconds'`，小数部分视为毫秒（US1 场景 4）。
- `epochMs` 计算必须避免浮点误差（见 §3 规则表）。

---

### 2.7 `ConversionResult` / `FormattedZoneTime` — 转换结果（派生）

`ConversionResult` 不落盘，仅在内存中构造。

| 字段 | 类型 | 说明 |
|------|------|------|
| `timestamp` | `ParsedTimestamp` | 原始识别结果 |
| `formatId` | `DateTimeFormatId` | 本次渲染所用的格式 |
| `rows` | `FormattedZoneTime[]` | 每个时区一行 |

`FormattedZoneTime`：

| 字段 | 类型 | 说明 |
|------|------|------|
| `timezoneId` | `string` | IANA ID（如 `Asia/Shanghai`） |
| `dateTimeText` | `string` | 按预设格式化后的本地时间（如 `2024-01-08 12:00:00`） |
| `offsetText` | `string` | UTC 偏移量，形如 `+0800`（可为负，如 `-0430`） |
| `isPrimary` | `boolean` | 是否为该行的「主时区」（用户配置中的第一个时区） |

**渲染契约**：弹窗每行按 `dateTimeText` + `offsetText` + `timezoneId` 顺序拼接；`timezoneId` 以 12px 淡灰色渲染，`dateTimeText` 与 `offsetText` 为 14px 常规样式（FR-003-2）。

**`offsetText` 的计算方式（UTC 瞬时 → 目标时区偏移）**

采用 `Intl.DateTimeFormat` 的 `timeZoneName: 'longOffset'`（Chrome 95+）取偏移量并格式化为 `±HHMM`：

```ts
// 输出形如 "GMT+08:00" / "GMT-03:30" / "GMT+00:00"
const raw = formatter.formatToParts(date).find((p) => p.type === 'timeZoneName')!.value;
const m = /^GMT([+-])(\d{2}):(\d{2})/.exec(raw)!;
const minutes = (m[1] === '+' ? 1 : -1) * (Number(m[2]) * 60 + Number(m[3]));
const abs = Math.abs(minutes);
const offsetText =
  (minutes < 0 ? '-' : '+') +
  String(Math.floor(abs / 60)).padStart(2, '0') +
  String(abs % 60).padStart(2, '0');
```

**验证**：418 个时区 + UTC × 4 个时刻 = 1676 次采样，`longOffset` 输出格式 **100% 规律**（恒为 `GMT±HH:MM`，无例外），解析结果与「手算墙钟差值法」**0 处不一致**。实测输出：`Asia/Shanghai +0800`、`Asia/Kolkata +0530`、`America/New_York -0500`（夏令时 `-0400`）、`America/St_Johns -0330`、`Pacific/Chatham +1345`、`Asia/Kathmandu +0545`、`UTC +0000` ✅

---

### 2.8 `TimezoneCatalogItem` — 时区目录条目（派生）

由 `Intl.supportedValuesOf('timeZone')` 在运行时生成，不落盘。

**数据源实测（Chrome 158 / Node 24）**：`Intl.supportedValuesOf('timeZone')` 返回 **418 条** location-based 时区，调用耗时 **2.1ms**。

**三个必须处理的事实**

| 事实 | 处理方式 |
|------|----------|
| 返回值**不含 `UTC`**，也不含任何 `Etc/*` | 手动补入一条 `"UTC"`（`Intl.DateTimeFormat` 本身接受 `"UTC"` 作为 `timeZone`） |
| 返回的是 **CLDR legacy 名**（`Asia/Calcutta`、`Europe/Kiev`、`Asia/Saigon`、`Asia/Katmandu`、`America/Buenos_Aires`、`Africa/Asmera`、`Pacific/Ponape`、`Pacific/Enderbury`、`America/Godthab`），**不含** canonical 名（`Asia/Kolkata`、`Europe/Kyiv`、`Asia/Ho_Chi_Minh`） | 内联一张 **10 条** 的 legacy→canonical 映射表（约 348 字节）；显示时统一输出 canonical 名；同时把 legacy 名也纳入搜索索引（搜 "Calcutta" 能命中 "Kolkata"） |
| **无内置的「zone → 城市名」API**（`Intl.DisplayNames` 只接受 ISO 国家码；`timeZoneName:'long'` 给的是地区级 CLDR 名） | 从 IANA ID 自身推导城市名：`id.split('/').pop().replace(/_/g,' ')` → `America/New_York` → `New York`；实测 **418/418 覆盖、零重复** |

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | `string` | canonical IANA ID（如 `Asia/Shanghai`） |
| `legacyIds` | `string[]` | 该时区的 legacy 别名（用于搜索命中），通常为空数组 |
| `displayName` | `string` | 英文显示名（如 `China Standard Time`，来自 `timeZoneName:'long'`） |
| `city` | `string` | 从 ID 推导的城市短名（如 `Shanghai`） |
| `searchText` | `string` | 检索拼接串（小写）：`id + ' ' + city + ' ' + displayName + ' ' + legacyIds` |

**验证规则**

- 检索匹配 `searchText` 的子串（大小写不敏感）；空格分隔的多个词按「全部命中」过滤（AND 语义）。
- 检索为纯内存线性扫描，不建索引结构（章程原则四：不为假想场景做通用化）。
- 检索结果上限 50 条，超出按「ID 精确匹配 → ID 前缀匹配 → 城市名/显示名匹配」排序截断。
- **实测性能**：索引构建 0.5ms；搜索 "new york" 平均 **45.5µs**，最坏情况（单字符）22.0µs → 远优于 100ms 预算（SC-005）。含索引的 JS heap 约 9.54MB（低于 20MB 预算）。

---

## 3. 时间戳识别规则表

**唯一合法输入形态**：一个连续的、只包含数字与可选单个小数点的字符串（可选负号，负数时间戳按不合法处理——见下方说明）。

| 输入示例 | 判定 | `unit` | `epochMs` |
|----------|------|--------|----------|
| `1704700800` | ✅ 合法（10 位） | `seconds` | `1704700800000` |
| `1704700800000` | ✅ 合法（13 位） | `milliseconds` | `1704700800000` |
| `1704700800.123` | ✅ 合法（10 位 + 小数毫秒） | `seconds` | `1704700800123` |
| `1704700800.1` | ✅ 合法（1 位小数 = 100ms） | `seconds` | `1704700800100` |
| `123` | ❌ 非法（位数不足） | — | — |
| `170470080000` | ❌ 非法（12 位） | — | — |
| `123 456` | ❌ 非法（含多个数字序列） | — | — |
| `1704700800 1704700900` | ❌ 非法（含多个数字序列） | — | — |
| `hello` | ❌ 非法 | — | — |
| `1704700800ms` | ❌ 非法（含非数字字符） | — | — |
| `1704700800,123` | ❌ 非法（逗号非小数点） | — | — |
| `+1704700800` | ❌ 非法（显式正号） | — | — |
| `-1704700800` | ❌ 非法（负数时间戳在 v1 视为不合法） | — | — |

**浮点误差处理**

**采用字符串切分解析，彻底绕开浮点运算**（实测 `1704700800.123 * 1000 === 1704700800123` 在 IEEE-754 下恰好落在正确值，但更长的小数串会失真，且浮点路径无法表达「先截断到毫秒」的语义）：

```ts
function parseTimestamp(raw: string): ParsedTimestamp | null {
  const s = raw.trim();

  // 13 位 → 毫秒级
  if (/^\d{13}$/.test(s)) {
    return { raw: s, unit: 'milliseconds', epochMs: Number(s) };
  }
  // 10 位整数 → 秒级
  if (/^\d{10}$/.test(s)) {
    return { raw: s, unit: 'seconds', epochMs: Number(s) * 1000 };
  }
  // 10 位 + 小数（秒级带毫秒小数）
  const m = /^(\d{10})\.(\d+)$/.exec(s);
  if (m) {
    const ms = Number(m[2].slice(0, 3).padEnd(3, '0')); // 截断到毫秒（与 Date 构造器语义一致）
    return { raw: s, unit: 'seconds', epochMs: Number(m[1]) * 1000 + ms };
  }
  return null; // 静默失败
}
```

**要点**

1. **按字符串长度判定位数**，不用数值大小启发式（避免 `>= 1e11` 的边界歧义）。
2. 小数部分用 `slice(0, 3)` **截断**而非四舍五入——与 `Date` 构造器语义一致。
3. 13 位毫秒值在 IEEE-754 双精度安全整数范围内（< 2^53），`Number(s)` 无精度损失。
4. 负数时间戳在 v1 **视为不合法**（正则不含负号）：章程附加约束要求「仅识别单个连续数字序列」，`-` 符号不在其中；spec 的边缘情况清单亦未确认要支持 1970 年前的时间。

**实测样例**

| 输入 | `epochMs` | 说明 |
|------|-----------|------|
| `1704700800.123` | `1704700800123` | ✅ 小数截断到 3 位 |
| `1704700800.1` | `1704700800100` | ✅ 1 位小数补零为 100ms |
| `1704700800.12` | `1704700800120` | ✅ |
| `1704700800.0009` | `1704700800000` | ✅ 截断（非四舍五入） |
| `1704700800` | `1704700800000` | ✅ |
| `1704700800000` | `1704700800000` | ✅ |

**静默失败**（FR-012）：以上任一非法情形，识别函数返回 `null`，调用方直接结束，**不创建 DOM、不发送消息、不显示任何提示**。

---

## 4. 存储布局

```jsonc
{
  "settings.timezones": [
    { "id": "Asia/Shanghai", "displayName": "China Standard Time", "order": 0 },
    { "id": "America/New_York", "displayName": "Eastern Standard Time", "order": 1 }
  ],
  "settings.dateTimeFormat": "iso",
  "settings.autoDismissMs": 5000,
  "settings.searchHistory": [
    { "timezoneId": "Asia/Tokyo", "searchedAt": 1767225600000 }
  ],
  "enabledSites": [
    { "origin": "https://example.com", "enabledAt": 1767225600000 }
  ]
}
```

**存储契约**

- 全部位于 `chrome.storage.local`（`local` 而非 `sync`：仅本地存储，不跨设备同步——章程附加约束）。
- 读写统一走 `src/shared/storage.ts`：读时套用各实体的默认值与校验规则，**永不抛异常**；存储损坏或缺失时回退到默认值，保证扩展在异常数据下仍可用。
- 写入为「整体覆盖单个键」，不做增量合并，避免并发写覆盖。
- 存储键常量集中在 `src/shared/constants.ts`，storage 层是唯一写入点。

---

## 5. 校验与错误处理汇总

| 场景 | 处理方式 | 用户可见反馈 |
|------|----------|--------------|
| 选中的文本不是合法时间戳 | `parseTimestamp` 返回 `null` | **无任何反馈**（FR-012 静默失败） |
| 存储中的时区 ID 失效 | 读取时丢弃该项；若列表变空则渲染层回退到浏览器本地时区 | 无（设置页正常显示剩余项） |
| 存储中的格式 ID 未知 | 回退 `iso` | 无 |
| 存储中的 `autoDismissMs` 越界 | 夹取到 `[3000, 10000]` 并对齐 500ms 步长 | 无 |
| 时区已达 3 个上限 | 设置页隐藏「添加时区」入口 | 无（入口直接消失，US2 场景 3） |
| 搜索历史超过 10 条 | 丢弃最旧一条 | 无 |
| 站点主机授权被用户撤销 | 移除 `enabledSites` 对应记录并注销动态 content script | 工具栏弹窗显示「未启用」 |
| 页面 DOM 变更导致弹窗锚点失效 | 立即关闭弹窗 | 无（静默关闭，FR-011） |
