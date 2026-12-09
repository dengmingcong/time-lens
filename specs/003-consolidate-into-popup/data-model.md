# 数据模型：整合设置到扩展弹窗

**功能分支**: `003-consolidate-into-popup` | **日期**: 2026-12-09 | **规格**: [spec.md](./spec.md)

> **本轮的核心结论：零数据模型变更。**
>
> 本功能是**承载位置迁移**（设置页 → 弹窗），不改变任何配置的语义、类型、默认值、上限或存储位置（FR-017）。本文件记录的是**不变量**与**新引入的界面状态**，供实现与验证阶段对照。

---

## 1. 存储契约（全部不变）

沿用 `specs/001-create-timelens/contracts/storage.md` 与 `specs/002-v2-deferred-features/contracts/search-history-sorting.md`。介质恒为 `chrome.storage.local`（不使用 `sync`）。

| 键 | 类型 | 默认值 | 上限 | 本轮变更 |
|----|------|--------|------|---------|
| `settings.timezones` | `TimezoneConfig[]` | `[]` | 3 | **无** |
| `settings.dateTimeFormat` | `DateTimeFormatId` | `'iso'` | — | **无** |
| `settings.autoDismissMs` | `number`（毫秒） | `5000` | `[3000, 10000]`，500ms 步长 | **无**（控件变了，值域不变） |
| `settings.searchHistory` | `SearchHistoryEntry[]` | `[]` | 10 | **无** |
| `enabledSites` | `EnabledSite[]` | `[]` | — | **无** |

> ✅ **零新增键、零迁移、零字段变更、零默认值变更。**
>
> **存储层的 `normalizeAutoDismissMs()` 夹取逻辑 MUST 保留**——步进器不再产生越界值，但该逻辑是防御性兜底（其他上下文仍可能写入非法值）。

---

## 2. 实体

### 2.1 `TimezoneConfig`（不变）

| 字段 | 类型 | 约束 |
|------|------|------|
| `id` | `string` | canonical IANA ID（如 `Asia/Shanghai`），MUST 在 419 条目录内 |
| `displayName` | `string` | CLDR 英文长名，取不到时回退城市短名 |
| `order` | `number` | 恒为 `0..n-1`，写入时由存储层压紧 |

**验证规则（迁移后 MUST 保持）**：

| 规则 | 实现位置 |
|------|---------|
| 上限 3 项 | `MAX_TIMEZONES` + `addTimezone` |
| 同 ID 幂等（不新增、不改顺序） | `addTimezone` |
| 删除后 `order` 重新压紧为 `0..n-1` | `removeTimezone` |
| 非法 ID 拒绝（中文提示） | `addTimezone` |
| 丢弃重复 ID（保留第一条） | `normalizeTimezones` |

### 2.2 `SearchHistoryEntry`（不变）

| 字段 | 类型 | 约束 |
|------|------|------|
| `timezoneId` | `string` | canonical IANA ID |
| `searchedAt` | `number` | `Date.now()` 毫秒时间戳 |
| `useCount` | `number` | ≥ 1 的整数；v0.1.0 写入的缺失值 MUST 视为 `1`（向后兼容） |

**验证规则**：

| 规则 | 实现位置 |
|------|---------|
| 排序：`useCount` 降序 → `searchedAt` 降序 → 原序 | `normalizeSearchHistory` |
| 同 ID 合并（保留较大 `useCount`，相同则保留较新 `searchedAt`） | `normalizeSearchHistory` |
| 上限 10 条 | `MAX_SEARCH_HISTORY` |
| **`useCount` 递增的唯一入口 = 「搜索并选中」** | 迁移后的 `App.tsx` 的 `handlePick`（**MUST 保持唯一**） |
| 点击历史条目快速加入配置列表时 **MUST NOT** 递增 `useCount`、**MUST NOT** 改写 `searchedAt` | 迁移后的 `handleHistoryPick` |

### 2.3 `EnabledSite`（不变）

| 字段 | 类型 | 约束 |
|------|------|------|
| `origin` | `string` | `scheme://host[:port]`，不含路径 / 查询串 / 片段 |
| `enabledAt` | `number` | `Date.now()` 毫秒时间戳 |

**验证规则**：非法 origin 丢弃、去重、`enabledAt` 缺失回退 `0`（`normalizeEnabledSites`）。

### 2.4 `DateTimeFormatId`（不变）

`'iso' | 'us' | 'eu' | 'long'` —— 4 个固定预设，无自定义格式串。默认 `'iso'`。

---

## 3. 界面状态（不持久化）

### 3.1 弹窗的界面状态机

弹窗每次打开都是**全新的 JS 上下文**（Chrome 硬语义）→ 全部界面状态从 `chrome.storage.local` 重新读取。

| 状态 | 初值 | 来源 | 何时写回存储 |
|------|------|------|-----------|
| `timezones` | `[]` | `getTimezones()` | 添加 / 删除时区 |
| `formatId` | `'iso'` | `getDateTimeFormat()` | 切换格式预设时 |
| `autoDismissMs` | `5000` | `getAutoDismissMs()` | 步进器点击时 |
| `history` | `[]` | `getSearchHistory()` | 「搜索并选中」时 / 清空时 |
| `sites` | `[]` | `getEnabledSites()` | 撤销站点权限后 |
| `site`（当前站点） | `null` | `TL_GET_SITE_STATE` 消息 | 启停当前站点后 |
| `error` | `null` | — | 任何写入失败时 |
| `busy` | `false` | — | 写入进行中 |
| `loaded` | `false` | — | 首次读取完成后 |

### 3.2 不持久化的界面状态（关键不变量）

> ⚠️ **以下状态 MUST NOT 写入任何存储**：

| 状态 | 为什么 | 后果 |
|------|-------|------|
| 时区搜索关键词 | 瞬时输入 | 弹窗关闭即消失 |
| 搜索结果列表 | 由关键词派生 | 同上 |
| 写入进行中标志 `busy` | 瞬时状态 | 同上 |
| 错误提示 | 瞬时反馈 | 同上 |

> **批量转换会话（粘贴的 JSON / 表达式）不在此列**——它在**独立批量转换页**里，本轮完全不受影响（FR-010）。

### 3.3 状态机的关键转移

```text
弹窗打开
  │
  ├─▶ load()：并行读取 5 个存储键 + 查询当前标签页 + 查站点状态
  │     └─▶ loaded = true
  │
  ├─▶ [用户操作]
  │     │
  │     ├─ 搜索并选中时区 ──▶ addSearchHistory() → addTimezone() → 回读
  │     ├─ 点击历史条目 ────▶ addTimezone()（不碰历史）
  │     ├─ 删除时区 ────────▶ removeTimezone() → 回读
  │     ├─ 切换格式预设 ────▶ setDateTimeFormat() → 回读
  │     ├─ 步进器 ± ───────▶ setAutoDismissMs() → 回读（显示夹取后的值）
  │     ├─ 撤销站点权限 ────▶ TL_DISABLE_SITE 消息 → 重新 load()
  │     ├─ 启用当前站点 ────▶ chrome.permissions.request() → TL_ENABLE_SITE
  │     └─ 点击批量转换 ────▶ chrome.tabs.create()（弹窗随之关闭）
  │
  └─▶ 弹窗关闭（失焦 / 点击外部 / Esc）→ JS 上下文销毁 → 全部界面状态消失
```

**关键不变量**：

| # | 不变量 | 理由 |
|---|--------|------|
| I-1 | 任何用户可感知的设置变化 MUST **立即写入存储**，MUST NOT 依赖 `blur` / `beforeunload` / 定时器 | 弹窗失焦即销毁 → 这类回调不会执行（D2 的根因） |
| I-2 | 写入失败 MUST 内联显示中文提示，MUST NOT 使用原生对话框 | 原生对话框会阻塞且可能触发焦点丢失 → 加速弹窗关闭 |
| I-3 | 每次写入后 MUST 回读存储并以回读值渲染界面 | 存储层会夹取值（防御性兜底），回读保证界面显示的是**真实生效值** |
| I-4 | 写入进行中 MUST 禁用相关交互（`busy`） | 避免并发写入导致的顺序错乱 |

---

## 4. 控件 ↔ 存储映射（本轮唯一的行为变更）

| 控件 | 交互 | 写入的键 | 写入值 |
|------|------|---------|--------|
| 时区搜索框 | 逐字符输入 | **无**（仅内存） | — |
| 搜索结果条目 | 点击 | `settings.searchHistory` + `settings.timezones` | 递增 `useCount` + 追加时区 |
| 已配置时区的「删除」 | 点击 | `settings.timezones` | 移除并压紧 `order` |
| 历史条目 | 点击 | `settings.timezones` | 追加时区（**不碰历史**） |
| 「清空历史」 | 点击 | `settings.searchHistory` | `[]` |
| 格式预设 radio | 点击 | `settings.dateTimeFormat` | 预设 ID |
| **时长步进器 `+`** | 点击 | `settings.autoDismissMs` | 当前值 + 500（≤ 10000） |
| **时长步进器 `−`** | 点击 | `settings.autoDismissMs` | 当前值 − 500（≥ 3000） |
| 站点「撤销」 | 点击 | `enabledSites` + 主机权限 | 经 `TL_DISABLE_SITE` 消息链路 |
| 「在本页启用」 | 点击 | `enabledSites` + 主机权限 + 动态脚本注册 | 经 `chrome.permissions.request()` + `TL_ENABLE_SITE` |
| 「批量转换」 | 点击 | **无** | — |

### 4.1 步进器的值域规则

```
MIN = 3000ms (3s)   MAX = 10000ms (10s)   STEP = 500ms (0.5s)
```

| 当前值 | `−` 的结果 | `+` 的结果 |
|--------|-----------|-----------|
| 3000（3s） | **禁用** | 3500（3.5s） |
| 5000（5s） | 4500（4.5s） | 5500（5.5s） |
| 10000（10s） | 9500（9.5s） | **禁用** |

- 值恒为 500 的整数倍且落在 `[3000, 10000]` 内 → **MUST NOT 出现越界状态**（FR-006）。
- 步进器 MUST NOT 依赖存储层的夹取（它只产生合法值）；夹取逻辑仍作为防御性兜底保留。
- 每次点击 = 一次用户手势 → 满足 I-1（不依赖失焦）。

---

## 5. 验证规则汇总（测试用例 MUST 覆盖）

| # | 规则 | 类别 |
|---|------|------|
| V-1 | 时区上限 3；同 ID 幂等；删除后 `order` 压紧；非法 ID 拒绝 | 既有（迁移不回归） |
| V-2 | 历史排序 `useCount` → `searchedAt` → 原序；同 ID 合并；上限 10 | 既有（迁移不回归） |
| V-3 | 搜索并选中递增 `useCount`；点击历史条目不递增 | 既有（迁移不回归） |
| V-4 | 格式预设仅 4 个；无自定义格式串输入 | 既有（迁移不回归） |
| V-5 | **步进器 `+` 在 10000ms 处禁用；`−` 在 3000ms 处禁用** | 🆕 新增 |
| V-6 | **步进器每步恰好 500ms；任何一步都不产生越界值** | 🆕 新增 |
| V-7 | **步进器点击立即写入（不依赖失焦）** | 🆕 新增 |
| V-8 | 写入失败内联中文提示，无原生对话框 | 既有（迁移不回归） |
| V-9 | 撤销站点权限走完整链路 | 既有（迁移不回归） |
| V-10 | **弹窗内不残留任何指向已删除设置页的链接** | 🆕 新增 |

> V-5~V-7 覆盖步进器；V-10 覆盖 FR-011 / FR-012 的「空壳状态」防线。
