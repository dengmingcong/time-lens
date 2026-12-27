# 数据模型：Plasmo 底座与全新界面重构

**功能分支**: `004-plasmo-ui-rebuild` | **日期**: 2026-12-20 | **规格**: [spec.md](./spec.md)

> **本轮的核心结论：数据模型有实质变更，但纯逻辑层零重写。**
>
> 变更集中在三处：① 站点启用由**允许清单**反转为**拒绝清单**（并迁移到同步介质）；
> ② 日期时间格式由**固定 4 预设**变为**用户自维护的列表**；
> ③ 新增**选中的格式**（全局一份，2026-12-26 起）与 **Recent 分组**两条新数据。
>
> 本文件记录**实体、存储契约、验证规则与状态流转**，供实现与验证阶段对照。

---

## 1. 存储介质与键位总表

### 1.1 介质划分（FR-012）

| 介质 | 用途 | 理由 |
|------|------|------|
| `chrome.storage.local` | 全部用户配置（时区清单、格式列表、时长、搜索历史、Recent、选中的格式） | 本地、即时、无限额 |
| `chrome.storage.sync` | **仅**「被关闭站点清单」 | 需求 3 要求跨设备同步；其余配置**不进同步** |

> ✅ **同步范围严格限定**。MUST NOT 把时区清单、格式列表、时长、搜索历史纳入同步。

### 1.2 键位总表

| 键 | 介质 | 类型 | 变更 |
|----|------|------|------|
| `settings.timezones` | local | `TimezoneConfig[]` | 结构不变；**上限为 4**（3 → 5 → 4，用户反馈轮） |
| `settings.inputTimezone` | local | `string` | 🆕 输入时区（Date & Time 方向的墙上时间属于哪个时区）；仅本地，缺省 = 浏览器本地时区 |
| `settings.dateTimeFormats` | local | `DateTimeFormatItem[]` | 🆕 用户自维护的格式列表（取代 `settings.dateTimeFormat`） |
| `settings.autoDismissMs` | local | `number` | 值域 `[1000, 10000]`，**下限 3s → 1s、上限 30s → 10s** |
| `settings.searchHistory` | local | `SearchHistoryEntry[]` | 结构不变；上限 10 条 |
| `settings.recentTimezones` | local | `RecentTimezoneEntry[]` | 🆕 Recent 分组（最多 3 条）；**两个时区选择框共用**（FR-068） |
| `settings.selectedFormatId` | local | `string` | 🆕 **全局**选中的格式（一个 ID，对所有网站生效；取代 `settings.siteFormat`） |
| `disabledSites.mirror` | local | `Record<origin, number>` | 🆕 拒绝清单的**本地镜像**（离线兜底 + 读缓存） |
| `disabledSite:<origin>` | **sync** | `number`（关闭时间戳 ms） | 🆕 每站点一个键（见 §5） |
| ~~`settings.dateTimeFormat`~~ | — | — | 🗑️ **删除**（被 `settings.dateTimeFormats` 取代） |
| ~~`enabledSites`~~ | — | — | 🗑️ **删除**（语义反转为拒绝清单） |
| ~~`settings.siteFormat`~~ | — | — | 🗑️ **删除**（改为全局一份的 `settings.selectedFormatId`） |

### 1.3 迁移规则（v0.3.0 → v0.4.0）

| 来源 | 目标 | 规则 |
|------|------|------|
| `settings.dateTimeFormat`（`'iso' \| 'us' \| 'eu' \| 'long'`） | `settings.dateTimeFormats[0]` | 把 4 个固定预设的 `pattern` 转成用户列表的首项，`name` 取英文标签（`ISO 8601` / `US Style` / `European Style` / `Long Date`）；**只迁移命中的那一个**（其余预设丢弃——用户从未自定义过） |
| `enabledSites[]`（允许清单） | `disabledSite:<origin>` | **语义反转**，**不做值迁移**：v0.3.0 里「已启用」的站点在 v0.4.0 默认就是启用的；「未启用」的站点在 v0.4.0 也默认启用（只有用户**主动关闭**的才进拒绝清单）。即：**拒绝清单初始为空** |
| `settings.timezones` / `settings.searchHistory` / `settings.autoDismissMs` | 同名 | 原样保留 |
| `settings.siteFormat`（`Record<origin, formatId>`） | — | **删除，不做值迁移**（无时间戳 → 无法判断「最近用过哪个」）；全局选择回落到列表首项 |

> ⚠️ **迁移是单向且幂等的**：读不到旧键时使用默认值，不得报错。

---

## 2. 实体

### 2.1 `TimezoneConfig`（沿用，结构不变）

| 字段 | 类型 | 约束 |
|------|------|------|
| `id` | `string` | canonical IANA ID（如 `Asia/Shanghai`），MUST 在 419 条目录内 |
| `displayName` | `string` | CLDR 英文长名，取不到时回退城市短名 |
| `order` | `number` | 恒为 `0..n-1`，写入时由存储层压紧 |

**验证规则**：

| 规则 | 实现位置 | 变更 |
|------|---------|------|
| **保留 1–4 条** | `MAX_TIMEZONES` + `addTimezone` | 上限由 3 放宽到 5（2026-12-21 用户反馈；章程 v1.5.0）→ 再收紧到 **4**（2026-12-25 用户反馈；章程 v1.6.0）；「至少 1 条」由删除按钮在首行隐藏保证 |
| **首次使用写入「本地时区」为默认时区** | `ensureDefaultTimezone` | 🆕 用户第一次打开弹窗即看到**一个**时区（浏览器本地时区）；列表已有条目时**不写存储**（幂等） |
| 同 ID 幂等（不新增、不改顺序） | `addTimezone` | 不变 |
| 删除后 `order` 重新压紧为 `0..n-1` | `removeTimezone` | 不变 |
| 非法 ID 拒绝（英文提示） | `addTimezone` | 文案由中文改英文（FR-002） |
| 丢弃重复 ID（保留第一条） | `normalizeTimezones` | 不变 |

### 2.2 `DateTimeFormatItem` 🆕

| 字段 | 类型 | 约束 |
|------|------|------|
| `id` | `string` | 内部唯一标识（生成，非用户可见） |
| `name` | `string` | 用户可见名称，**非空**，≤ 60 字符 |
| `pattern` | `string` | 格式化字符串，**非空**，MUST 可被记号引擎解析 |
| `order` | `number` | 恒为 `0..n-1`，写入时压紧 |

**验证规则**：

| 规则 | 说明 |
|------|------|
| **至少保留 1 条** | 列表第一项无删除按钮（FR-019）；不得出现空列表 |
| `name` 非空 | 保存时校验（FR-022） |
| `pattern` 非空且可解析 | 保存时校验；非法时给出英文内联提示且**不影响既有数据**（FR-025） |
| 记号集受限 | 仅支持 `YYYY YY MMMM MMM MM M DD Do D DDDD DDD dddd ddd d HH H hh h mm m ss s SSS A a Q Z ZZ X x`（**30 个**，2026-12-27 用户反馈轮补全）；遇到未知记号 MUST 明确报错，**MUST NOT 静默丢弃** |
| `order` 压紧 | 删除 / 拖动后重排为 `0..n-1` |
| 数量**不限上限** | 用户自维护，不设条数上限（与时区清单的 3 条上限不同） |

> **默认首项** MUST 为 `YYYY-MM-DD HH:mm:ss`（规格假设 + 章程既有默认值）。

### 2.3 `RecentTimezoneEntry` 🆕

| 字段 | 类型 | 约束 |
|------|------|------|
| `timezoneId` | `string` | canonical IANA ID |
| `addedAt` | `number` | `Date.now()` 毫秒时间戳 |

**验证规则**：

| 规则 | 说明 |
|------|------|
| 最多 3 条 | 按 `addedAt` 降序取前 3（FR-042） |
| 同 ID 幂等 | 重复添加同一时区**不新增条目**，只把 `addedAt` 更新为最新 |
| **与清单内容解耦** | 用户从清单删除某时区后，它**仍可能**出现在 Recent（规格假设） |
| **两个时区选择框共用** | 「添加时区」与「输入时区选择器」写的是**同一份**数据（FR-068）：在任一处选过的时区都进 Recent，且彼此的 Recent 分组**实时**同步 |
| **展示全量** | Recent 分组展示**全部**共享条目 —— **包括已在清单里的**（带对勾、不可再选）。早先「只收不在清单里的」那条规则会让下面那个浮层看不到上面选过的时区（清单里本来就有它）→ 用户反馈「两个选择框的 recent 没有共用」 |

> ⚠️ 「最近**使用**」而非「最近**添加**」：v0.4.2 起，输入时区选择器里的选择也会记进
> Recent（用户反馈：「两个时区选择框共用 recent 数据」）。字段名沿用 `addedAt`，
> 语义上更接近「最近一次被选中的时刻」。

### 2.4 `SelectedFormat` 🆕（**全局一份**）

| 字段 | 类型 | 约束 |
|------|------|------|
| key | `settings.selectedFormatId` | 固定键名 |
| value | `formatId` | 指向 `DateTimeFormatItem.id`；**一个** ID，MUST NOT 是映射 |

**验证规则**：

| 规则 | 说明 |
|------|------|
| 格式被删除时 MUST 回退 | 指向已删除的格式 → 视为未设置，回退到列表首项（FR-051） |
| **对所有网站一致** | 换网站 MUST NOT 换掉格式；MUST NOT 存在「按站点各记一份」的机制（FR-048 / FR-049） |
| **只存本地** | MUST NOT 进入同步范围 |
| 旧的 `settings.siteFormat` MUST 被删除 | 迁移时一次性删除，**不做值迁移**（FR-072） |

### 2.5 `DisabledSite` 🆕（同步介质）

| 字段 | 类型 | 约束 |
|------|------|------|
| key | `disabledSite:<origin>` | 键名即 origin；MUST 匹配 `^[a-z][a-z0-9+.-]*:\/\/[^/?#\s]+$` |
| value | `number` | 关闭时间戳（ms），用于将来可能的展示；**当前无展示入口**（FR-011） |

**验证规则**：

| 规则 | 说明 |
|------|------|
| 粒度为 origin | MUST NOT 记录路径 / 查询串 / 片段 / 页面文本（FR-010） |
| 不展示 | 界面上 MUST NOT 有任何清单入口（FR-011）；重新启用的唯一途径是当前页面的开关 |
| 幂等 | 重复关闭同一 origin MUST NOT 产生重复键 |
| 删除即移除 | 重新开启该站点 → **删除**该键（而非写 `false`），保持拒绝清单是最小集合 |
| **同步范围唯一** | MUST NOT 把其他配置写进 sync（FR-012） |

### 2.6 `SearchHistoryEntry`（沿用，结构不变）

| 字段 | 类型 | 约束 |
|------|------|------|
| `timezoneId` | `string` | canonical IANA ID |
| `searchedAt` | `number` | `Date.now()` 毫秒时间戳 |
| `useCount` | `number` | ≥ 1 的整数；v0.1.0 缺失值 MUST 视为 `1`（向后兼容） |

上限 10 条；排序「`useCount` 降序 → `searchedAt` 降序 → 原始索引」，**不依赖 `Array.sort` 的稳定性**。文案改英文。

### 2.7 `AutoDismissMs`（沿用，值域放宽）

| 约束 | 值 |
|------|-----|
| 默认 | `5000`（5 秒） |
| 下限 | `3000` |
| **上限** | **`10000`**（原 30000 —— 用户反馈轮，2026-12-26） |
| 步长 | `500`（滑块实现可按整秒，MUST NOT 产生越界值） |
| 滑块的**视觉**起点 | `2000`（比下限小一格；**选不到** —— 拖过去会被夹回 `3000`）。目的：最小值 MUST NOT 停在**最左端**（那看着像「设置值是 0」），FR-028 / 契约约束 53-a |

> `normalizeAutoDismissMs()` 的**夹取逻辑 MUST 保留** —— 滑块不产生越界值，但该逻辑是防御性兜底。

---

## 3. 界面状态（非持久化）

### 3.1 主页状态

| 状态 | 类型 | 说明 |
|------|------|------|
| `view` | `'home' \| 'settings'` | 设置视图覆盖主页（FR-016） |
| `mode` | `'timestamp' \| 'datetime'` | **输入类型**，不是转换方向（FR-029）；两个方向的输出相同 |
| `inputText` | `string` | 输入框原文（各方向**独立维护**，切换方向 MUST NOT 带入 —— FR-035） |
| ~~`timestampShape`~~ | — | **已移除**：刷新键一律回填默认形态（FR-031），形态不再有去处 → 连同 `detectTimestampShape` / `resolveTimestampShape` 一并删掉 |
| `parseError` | `string \| null` | 英文内联提示（FR-034） |
| `loading` | `boolean` | 读取配置期间 |
| `deleteConfirmId` | `string \| null` | 行内删除确认的行 ID（FR-039 / FR-020） |
| `editingFormatId` | `string \| null` | 原地编辑态的格式 ID（FR-021） |
| `draftFormat` | `{ name, pattern }` | 编辑态草稿（实时预览用，FR-022） |
| `selectedFormatId` | `string \| null` | **全局**选中的格式 ID（`settings.selectedFormatId`）；`null` = 未设置 → 回退到列表首项（FR-048 / FR-051） |
| `copiedRowId` | `string \| null` | 复制反馈态，≈2 秒后自动清空（FR-038） |
| `dragId` | `string \| null` | 拖拽中的行 ID（FR-040 / FR-023） |

### 3.2 右模式（Date & Time）的理解方式（FR-032 / FR-033）

Date & Time 方向的输入是**日期时间选择控件**（原生 `datetime-local`），值是
`YYYY-MM-DDTHH:mm(:ss)` 形态的**墙上时间**（**不带**任何时区信息）。

| 项 | 规则 |
|----|------|
| 墙上时间属于哪个时区 | **所选输入时区**（`settings.inputTimezone`，缺省 = 浏览器本地时区） |
| 切换输入时区 | 同一个墙上时间按**新时区**重新解释；墙上时间本身 MUST NOT 被改写 |
| 夏令时边界 | MUST 做两遍纠偏（与浏览器原生行为一致） |
| 格式串列表 | 只影响**输出**渲染（时区清单的每一行），MUST NOT 再参与输入解析 |

> ⚠️ 与 v0.4.0 的差异：v0.4.0 的右模式是**文本框**，输入按「用户格式串优先、ISO 兜底」
> 解析，无时区信息的字符串按**浏览器本地时区**理解。v0.4.2 起右模式改为**选择控件**，
> 时区由**显式的选择框**决定（FR-062）。

---

## 4. 转换模式与状态流转

### 4.1 两个方向（FR-029）

```text
                ┌──────────────────────────────────────┐
                │  模式切换（只换输入类型，不换输出）    │
                └──────────────────────────────────────┘
      mode='timestamp'  ⇄  mode='datetime'

  timestamp 模式:  inputText = "1765900000.123"
                   解析 → epochMs → 各时区当地时间
                   预填 = 当前时刻（10 位整数 + 三位小数）

  datetime  模式:  inputText = "2026-12-16 16:13:20"（datetime-local 形态，墙上时间）
                   按「所选输入时区」解析 → epochMs → 各时区当地时间
                   预填 = 所选输入时区下的当前时刻
```

| 约束 | 说明 |
|------|------|
| 两个方向的**输出相同** | 都是「该时刻在各已配置时区的当地时间」（FR-035） |
| datetime 方向**不出现 Unix 时间戳** | MUST NOT 展示 / 复制 / 以任何形式呈现（FR-035） |
| 切换方向**不带值** | 各方向独立维护输入；切换即按各自预填规则重填（FR-035） |
| 刷新保持形态 | 时间戳方向保持用户粘贴的形态（FR-031）；日期时间方向回填所选输入时区下的当前时刻（FR-032） |

### 4.2 时区行的渲染链路

```text
epochMs ──► formatZoneLine(epochMs, tzId, pattern)
              ├─ dateTimeText  = 记号引擎格式化(epochMs, tzId, pattern)
              └─ offsetText    = formatUtcOffset(epochMs, tzId)   ← 复用既有实现

         展示 = `(UTC±HH:MM) {IANA 标识} - {可读地名}`   ← FR-037 完整格式
         复制 = {dateTimeText} {offsetText}               ← FR-038；沿用既有复制文本构成
```

> **复制文本不变**（`dateTimeText + ' ' + offsetText`），只是 `dateTimeText` 现在由用户格式串渲染。

---

## 5. 同步契约（`chrome.storage.sync`）

### 5.1 为什么每站点一个键

| 方案 | 单项大小 | 冲突粒度 | 评价 |
|------|---------|---------|------|
| **一个数组项** `disabledSites: string[]` | 8KB/项上限 → 约 200 个 origin 就溢出 | **整体覆盖**：两台设备各自改一个站点，后写者**整体覆盖**前者 | ❌ 冲突会静默丢数据 |
| **每站点一个键** `disabledSite:<origin>` | 每键 ~40 字节 | **按站点独立**：A 设备关站点1、B 设备关站点2 → 合并后两个都生效 | ✅ 采纳 |

### 5.2 语义

| 项 | 规则 |
|----|------|
| 介质 | `chrome.storage.sync`（`storage` 权限已声明，MUST NOT 新增权限） |
| 作用域 | **仅**被关闭站点清单 |
| 冲突解决 | **按 key 独立**的 last-writer-wins（同步服务不做合并、不触发冲突事件）；同一 key 后写覆盖先写 |
| 关闭时 | 写入 `disabledSite:<origin>` = 时间戳 |
| 重新开启 | **删除**该键 |
| 跨浏览器/跨账号 | **不生效**（同步绑定用户的浏览器账号）—— 已由用户知悉并接受 |
| 离线/未登录 | 写入 MUST NOT 抛错中断 UI；MUST 降级为「本地生效 + 后续同步」。同步是**尽力而为**：跨设备收敛 MUST NOT 被假定为即时；用 `chrome.storage.onChanged` 感知变化 |
| 写入频率 | `MAX_WRITE_OPERATIONS_PER_MINUTE` = **120**（2 次/秒）—— MUST NOT 每次交互都写 sync；本地镜像 MUST 先写 |

> ⚠️ **实现注意**：`chrome.storage.sync` 的写入是**异步且可能失败**（配额满 / 未登录 / 策略禁用）。关闭站点的**本地效果 MUST 立即生效**，MUST NOT 因同步失败而回滚用户的操作。

### 5.3 读写的区域感知

既有 `src/shared/storage.ts` 的 `readRaw` 硬编码 `chrome.storage.local.get`，`onStorageChanged` 过滤 `areaName !== 'local'`。

**本轮必须扩展为区域感知**：
- 读取拒绝清单：**优先读 `sync`**；读不到或未登录时**回退读 `local` 的镜像键**（保证离线可用）
- 写入：**双写** `sync` + `local` 镜像（`local` 镜像作为离线兜底与读缓存）
- 变更订阅：MUST 同时监听 `local` 与 `sync` 两个 area

---

## 6. 验证规则汇总

| # | 规则 | 层级 |
|---|------|------|
| 1 | 时间戳识别：10 位 / 13 位 / 10 位+小数，仅单一连续数字序列，静默失败 | `lib/timestamp.ts`（**不改**） |
| 2 | 时间戳范围：`0 ≤ epochMs ≤ 4102444800000`（2100-01-01，含端点） | `lib/timestamp.ts`（**不改**） |
| 3 | 时区清单 1–5 条，`order` 压紧，非法 ID 丢弃，重复保留首条 | `shared/storage.ts` |
| 4 | 格式列表至少 1 条，`name` / `pattern` 非空且可解析，`order` 压紧 | `shared/storage.ts` |
| 5 | 时长 ∈ `[3000, 10000]`，按 1000ms 对齐 | `shared/storage.ts` |
| 6 | Recent ≤ 3 条，按 `addedAt` 降序 | `shared/storage.ts` |
| 7 | 搜索历史 ≤ 10 条，`useCount` 缺失视为 1 | `shared/storage.ts`（**不改**） |
| 8 | 选中的格式（全局）：目标格式不存在 → 视为未设置，回退到列表首项 | `shared/selected-format-storage.ts` |
| 9 | 拒绝清单：origin 格式校验、幂等、重新开启即删除键 | `shared/storage.ts` |
| 10 | 记号引擎：未知记号 MUST 报错，MUST NOT 静默丢弃 | `lib/format-parser.ts`（**新**） |
| 11 | 记号引擎：非法时区回退 `UTC`；AM/PM 手算；`Intl` 固定配置 | `lib/format-parser.ts`（**新**，继承既有防御） |
| 12 | ISO 解析 MUST 严格，MUST NOT 使用 `Date.parse` 的宽松回退 | `lib/format-parser.ts`（**新**） |
| 13 | 检索：4 个关键词（`China`/`Beijing`/`CST`/`+8`）MUST 命中 `Asia/Shanghai` | `lib/timezone.ts`（**重写索引**） |
| 14 | 存储读取**永不抛异常**，数据非法回退默认值 | `shared/storage.ts`（**不改**） |
| 15 | 存储写入失败 MUST 抛错，由 UI 层转成英文内联提示 | `shared/storage.ts`（**不改**） |
| 16 | 所有读取 MUST 显式传 `timeZone`，MUST NOT 依赖进程 TZ | 全部 `lib/**` |
| 17 | 记号**说明书数据只有一份** —— 帮助浮窗与完整记号页 MUST 共用 `lib/format-tokens.ts` | `lib/format-tokens.ts`（**共用**） |
| 18 | 浏览态的时区候选 MUST 列出**全部 419 条**，MUST NOT 按洲截断 | `components/TimezonePanel.tsx` |

---

## 7. 既有数据契约的延续与作废

| 契约 | 状态 |
|------|------|
| `specs/001-create-timelens/contracts/storage.md` | **部分延续**：键位与验证规则延续；`enabledSites` 相关条款作废 |
| `specs/002-v2-deferred-features/contracts/search-history-sorting.md` | **完全延续** |
| `specs/003-consolidate-into-popup/contracts/popup-layout.md` | **部分延续**：尺寸约束（800×600 / issue 54168416 / issue 40738633）延续；「三区布局」被「四段式布局」取代（见 `contracts/popup-ui.md`） |
| `specs/003-consolidate-into-popup/contracts/manifest-v3.md` | **大部分作废**：动态 `registerContentScripts` 逐站点注册流程被声明式全站内容脚本取代（见 `contracts/manifest-permissions.md`） |
