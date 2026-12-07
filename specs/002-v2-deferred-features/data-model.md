# 数据模型：TimeLens v2 功能补齐

**分支**: `002-v2-deferred-features` | **日期**: 2026-12-07 | **规格**: [spec.md](./spec.md) | **研究**: [research.md](./research.md)

---

## 1. 实体总览

```text
用户配置（持久化，chrome.storage.local）
├── TimezoneConfig[]        settings.timezones        （既有，不变）
├── DateTimeFormatId        settings.dateTimeFormat   （既有，不变）
├── number                  settings.autoDismissMs    （既有，不变）
├── SearchHistoryEntry[]    settings.searchHistory    ⬅ 变更：新增 useCount
└── EnabledSite[]           enabledSites              （既有，不变）

运行时状态（内存，不持久化）
├── 页面内弹窗
│   ├── PopupState           pinned / copied 反馈
│   └── ZoneRow[]            渲染行（既有）
└── 批量转换会话
    ├── BatchSession         粘贴文本 + 表达式 + 结果
    ├── BatchExtraction      提取结果 + 跳过统计
    └── BatchResultRow[]     转换结果行
```

---

## 2. 持久化实体

### 2.1 SearchHistoryEntry（变更）

```ts
export interface SearchHistoryEntry {
  /** 被搜索命中的时区 ID。 */
  timezoneId: string;
  /** 最近使用时间（`Date.now()` 毫秒时间戳）。 */
  searchedAt: number;
  /** 累计使用次数（新增）。缺失时视为 1。 */
  useCount: number;
}
```

**变更点**：

| 字段 | 变更 | 原因 |
|------|------|------|
| `useCount` | **新增** | FR-025 要求「使用次数降序」排序，需要累计计数 |

**校验规则**（`normalizeSearchHistory`，字段级）：

| 规则 | 行为 |
|------|------|
| 非法 `timezoneId` | 丢弃条目 |
| 非法 `searchedAt`（非数字 / 非有限） | 丢弃条目 |
| `useCount` 缺失 | **视为 1**（向后兼容，MUST NOT 丢弃条目） |
| `useCount` 非法（非数字 / 非有限 / < 1） | **夹取到 1** |
| 同 `timezoneId` 多条 | 保留 `useCount` 最大者；`useCount` 相同则保留 `searchedAt` 较新者 |
| 排序 | `useCount` 降序 → `searchedAt` 降序 → 原序（稳定） |
| 截断 | 前 10 条 |

> ⚠️ **向后兼容**：既有存储的条目无 `useCount`。缺失即视为 1，MUST NOT 丢弃——否则升级后用户的历史会被清空（违反 FR-026「既有规则保持不变」）。

### 2.2 写入语义（`addSearchHistory`）

```
1. 读取现有历史（已规范化）
2. 找到同 timezoneId 的旧条目 → 取其 useCount（无则 0）
3. 新条目 { timezoneId, searchedAt: Date.now(), useCount: 旧 useCount + 1 }
4. 置于数组头部
5. 长度 > 10 → 截断尾部
6. 写回
```

**计数递增的时机**：**搜索并选中**时递增（`src/options/App.tsx` → `handlePick`）。**点击历史条目快速添加**时**不递增**（`handleHistoryPick`）——既有语义「历史记录的是『搜索』行为」保持不变。

### 2.3 存储键

**无新增、无删除、无改名**。`settings.searchHistory` 的键名与整体覆盖写入语义保持不变。

---

## 3. 运行时实体（不持久化）

### 3.1 PopupState（新增）

```ts
export interface PopupState {
  /** 是否处于「固定」状态：不再自动消失、不因页面内容变化而关闭。 */
  pinned: boolean;
}
```

**生命周期**：随弹窗创建而诞生，随弹窗销毁而消亡。**MUST NOT 持久化**——固定的是「这一次查看」，不是「这个站点」。

### 3.2 BatchSession（新增）

```ts
export interface BatchSession {
  /** 用户粘贴的 JSON 原文（仅存于内存，MUST NOT 持久化）。 */
  jsonText: string;
  /** 用户输入的 JMESPath 表达式。 */
  expression: string;
}
```

**持久化约束**（FR-028）：

| 约束 | 说明 |
|------|------|
| MUST NOT 写入 `chrome.storage` | 粘贴的 JSON 可能含接口响应、日志片段、用户数据 |
| MUST NOT 写入 `chrome.storage.session` | 同为持久化介质 |
| MUST NOT 写入 `localStorage` / `sessionStorage` | 同上 |
| 存活范围 | 仅当前标签页的 JS 上下文；**关闭标签页即丢失** |

> **界面 MUST 明确告知**：「会话仅保留在当前标签页，关闭后清空」。这是 FR-002（切标签页保留）与 FR-028（不持久化）的必然取舍。

### 3.3 BatchExtraction（新增）

```ts
export interface BatchExtraction {
  /** 提取出的原始值（仅数字类型被保留）。 */
  values: number[];
  /** 被跳过的条目数量（非数字类型）。 */
  skippedCount: number;
  /** 提取结果的形态，用于区分「未匹配」与「匹配到空」。 */
  outcome: 'matched' | 'empty' | 'not-found';
}
```

**`outcome` 三态**（FR-006 的可区分要求）：

| `outcome` | 触发条件 | 界面文案 |
|-----------|---------|---------|
| `not-found` | 表达式求值结果为 `null`（路径不存在） | 「表达式未匹配到任何字段」 |
| `empty` | 表达式求值结果为 `[]`（路径存在但无元素） | 「匹配到字段，但结果为空」 |
| `matched` | 结果含至少一个元素 | 正常展示结果 |

> **实测依据**（research.md D5）：库对「字段存在但投影为空」返回 `[]`，对「路径不存在」返回 `null`。两者语义不同，MUST NOT 合并。

### 3.4 BatchResultRow（新增）

```ts
export interface BatchResultRow {
  /** 原始时间戳值（秒级或毫秒级，未归一化）。 */
  rawValue: number;
  /** 归一化后的 Unix 毫秒。 */
  epochMs: number;
  /** 该行所属时区。 */
  timezoneId: string;
  /** 按预设格式化后的本地时间。 */
  dateTimeText: string;
  /** UTC 偏移量，形如 `+0800`。 */
  offsetText: string;
  /** 是否为该时间戳的首个时区（主时区）。 */
  isPrimary: boolean;
}
```

**与既有 `ZoneRow` 的关系**：`ZoneRow`（`src/content/popup-render.ts`）不含 `rawValue`/`epochMs`，是弹窗渲染专用。批量结果行 MUST NOT 复用它——两者的数据形状不同（一个时间戳 × N 时区 vs N 时间戳 × M 时区）。

> **决策**：MUST NOT 为两者抽象公共基类。批量结果的渲染在独立扩展页内，与页面内弹窗的 DOM 结构、样式、生命周期完全独立（research.md D3）。

### 3.5 时间戳归一化（新增）

```ts
export interface NormalizedTimestamp {
  /** 秒级 / 毫秒级。 */
  unit: TimestampUnit;
  /** 归一化后的 Unix 毫秒。 */
  epochMs: number;
}
```

**判定规则**（批量转换场景，输入是 JSON 数值而非选区文本）：

| 输入 | 判定 |
|------|------|
| 整数，落在 10 位秒级区间 | 秒级 |
| 整数，落在 13 位毫秒级区间 | 毫秒级 |
| 其他 | 非时间戳 → 跳过 |

> ⚠️ **与页面内识别的关键差异**：页面内识别按**字符串长度**判定（`parseTimestamp`），批量转换拿到的是 JSON **数值**（已丢失原始字面量形态）。因此 MUST 按**数值区间**判定：`< 1e10` → 秒级，`>= 1e12` → 毫秒级，其余 → 非时间戳。

> ⚠️ **`1e10` 边界**：10 位秒级的上界是 `9999999999`（< `1e10`），13 位毫秒级的下界是 `1000000000000`（>= `1e12`）。区间 `[1e10, 1e12)` 内的数值**不是**有效时间戳。

---

## 4. 状态机：弹窗的固定状态

```text
        创建（识别到合法时间戳）
              │
              ▼
        ┌──────────┐   点击「固定」    ┌──────────┐
        │  未固定   │ ───────────────► │   已固定   │
        │          │ ◄─────────────── │          │
        └──────────┘   点击「取消固定」  └──────────┘
              │                              │
              │ 计时到期 / 锚点失效          │ 计时器已停 + 锚点检查已跳过
              ▼                              ▼
           销毁（关闭）                    仅能由用户主动关闭
```

**已固定状态下的关闭路径**：

| 关闭路径 | 已固定 | 未固定 |
|---------|--------|--------|
| 自动消失计时器到期 | ⛔ 跳过 | ✅ 关闭 |
| 锚点节点被移除 | ⛔ 跳过 | ✅ 关闭 |
| 锚点矩形塌缩 | ⛔ 跳过 | ✅ 关闭 |
| 锚点位移 > 2px | ⛔ 跳过 | ✅ 关闭 |
| **宿主被页面摘除** | ✅ 清理资源 | ✅ 关闭 |
| **用户点击「关闭」按钮** | ✅ 关闭 | ✅ 关闭 |
| **站点被停用（`TL_SITE_DISABLED`）** | ✅ 关闭 | ✅ 关闭 |

> **「宿主被摘除」在固定状态下仍需关闭**——宿主已经不在屏幕上了，继续保留是资源泄漏（research.md D10）。

---

## 5. 关系与约束汇总

| 约束 | 实体 | 说明 |
|------|------|------|
| 上限 3 | TimezoneConfig | 既有，不变 |
| 上限 10 | SearchHistoryEntry | 既有，不变（FR-026） |
| 同 ID 唯一 | SearchHistoryEntry | 既有，不变（FR-026） |
| 粘贴文本不落盘 | BatchSession | FR-028 |
| 固定状态不落盘 | PopupState | 运行时态 |
| 每条搜索历史至多一区 | SearchHistoryEntry | 既有不变 |
| 跳过数与保留数之和 = 提取总数 | BatchExtraction | FR-011 |

---

## 6. 复用既有模型（不重复造轮子）

| 新需求 | 复用的既有能力 | 位置 |
|--------|--------------|------|
| 批量结果的行文本 | `formatZoneLine(epochMs, timezoneId, formatId)` | `src/lib/datetime-format.ts` |
| 格式预设 | `FORMAT_PRESETS` / `getFormatPreset` | `src/lib/format-catalog.ts` |
| 时区回退到浏览器本地时区 | 与 `buildZoneRows` 相同的回退规则 | `src/content/popup-content.ts` |
| 配置读取 | `getTimezones` / `getDateTimeFormat` | `src/shared/storage.ts` |
| 存储写入 | `addSearchHistory`（扩展 `useCount`） | `src/shared/storage.ts` |

> **决策**：批量结果的格式化 MUST 复用 `formatZoneLine`，MUST NOT 另建格式化器——`Intl.DateTimeFormat` 实例按 `timezoneId` 缓存的策略才能生效（research.md 性能实测：1000 ts × 3 tz = 24 ms）。
