# 契约：搜索历史智能排序

**适用范围**：`src/shared/storage.ts`（搜索历史的读写与规范化）+ `src/options/components/SearchHistory.tsx`（展示）

**依据**：[spec.md](../spec.md) US4 / FR-025~FR-026 · [research.md](../research.md) D12

> 本契约**扩展** v0.1.0 的 `contracts/storage.md` §4（搜索历史写入语义），不取代它。

---

## 1. 数据结构变更

```ts
export interface SearchHistoryEntry {
  /** 被搜索命中的时区 ID。 */
  timezoneId: string;
  /** 最近使用时间（`Date.now()` 毫秒时间戳）。 */
  searchedAt: number;
  /** 累计使用次数（🆕 新增）。 */
  useCount: number;
}
```

**变更点**：新增 `useCount`。

| 项 | v0.1.0 | v0.2.0 |
|----|--------|---------|
| 字段 | `timezoneId` / `searchedAt` | `timezoneId` / `searchedAt` / `useCount` |
| 排序 | `searchedAt` 降序 | `useCount` 降序 → `searchedAt` 降序 → 原序 |
| 条数上限 | 10 | 10（不变） |
| 同 ID 唯一 | 是 | 是（不变） |

**存储键**：`settings.searchHistory` —— **键名不变**，无需数据迁移。

---

## 2. 规范化规则（`normalizeSearchHistory`）

| # | 规则 | 行为 |
|---|------|------|
| 1 | 非法 `timezoneId` | 丢弃条目 |
| 2 | 非法 `searchedAt`（非数字 / 非有限） | 丢弃条目 |
| 3 | `useCount` **缺失** | **视为 1**（向后兼容，MUST NOT 丢弃条目） |
| 4 | `useCount` 非法（非数字 / 非有限 / < 1） | **夹取到 1** |
| 5 | 同 `timezoneId` 多条 | 保留 `useCount` 最大者；相同时保留 `searchedAt` 较新者 |
| 6 | 排序 | `useCount` 降序 → `searchedAt` 降序 → 原序（稳定） |
| 7 | 截断 | 前 10 条 |

### 2.1 排序的稳定性

MUST 使用**稳定**的复合比较——`Array.prototype.sort` 在现代 V8 中是稳定的（ES2019 起规范要求），但 MUST NOT 依赖该实现细节作为契约。

**显式实现**：比较时逐级比较 `useCount` → `searchedAt`，两者全相等时返回 `0`（依赖 sort 的稳定性）。若需绝对保证，可在条目上附加原始下标作为最终 tiebreaker。

### 2.2 去重时的 `useCount` 合并

同 `timezoneId` 存在多条历史（仅在异常写入或跨版本迁移时可能发生）时：

| 场景 | 保留 |
|------|------|
| `useCount` 不同 | `useCount` **较大**者 |
| `useCount` 相同，`searchedAt` 不同 | `searchedAt` **较新**者 |
| 两者都相同 | 任取其一（取先出现的） |

> **语义说明**：取 `useCount` 较大者意味着「这个时区被用过更多次」——不丢失累计信息。

---

## 3. 写入语义（`addSearchHistory`）

```
1. 读取现有历史（已规范化，含 useCount）
2. 找到同 timezoneId 的旧条目 → 取其 useCount（无则 0）
3. 新条目 { timezoneId, searchedAt: Date.now(), useCount: 旧 useCount + 1 }
4. 置于数组头部
5. 长度 > 10 → 截断尾部
6. 写回
```

**变更点（相对 v0.1.0 §4）**：步骤 2–3 增加了 `useCount` 的继承与递增。

**不变点**：

| 规则 | 状态 |
|------|------|
| 移除同 `timezoneId` 旧条目 | ✅ 不变 |
| 新条目置于数组头部 | ✅ 不变 |
| 长度 > 10 截断尾部 | ✅ 不变 |
| 整体覆盖写入单个键 | ✅ 不变 |

### 3.1 计数递增的时机

| 交互路径 | `useCount` | `searchedAt` | 理由 |
|---------|-----------|--------------|------|
| **搜索并选中**（`src/options/App.tsx` → `handlePick`） | **+1** | 更新 | 这是「使用」的语义来源 |
| **点击历史条目快速添加**（`handleHistoryPick`） | 不变 | 不变 | 既有代码明确「历史记录的是『搜索』行为」；且刻意不重写条目以免列表跳位 |

> **既有行为保持**：v0.1.0 的 `handleHistoryPick` 刻意不调用 `addSearchHistory`（代码注释：「历史记录的是『搜索』行为，重写会让列表在用户点击时跳位」）。本契约**不改变**该路径。

---

## 4. 展示契约（`src/options/components/SearchHistory.tsx`）

| 项 | 要求 |
|----|------|
| 条目内容 | MUST 保持现状：IANA ID（主）+ 显示名（辅） |
| 追加信息 | **可选**——展示使用次数（如「用过 3 次」）以让排序对用户可见 |
| 点击行为 | MUST 保持现状：快速加入配置列表 |
| 「清空历史」入口 | MUST 保持现状 |
| 上限提示 | MUST 保持现状（最多 10 条） |

> **决策**：展示使用次数是**推荐**但非强制。它让「智能排序」对用户可感知（否则用户看不到排序依据）。若实现，选择在条目的辅助信息行追加，不改变主标签。

---

## 5. 向后兼容

### 5.1 存量数据

v0.1.0 写入的条目形如 `{ timezoneId: 'Asia/Tokyo', searchedAt: 1704700800000 }`，**无 `useCount`**。

| 场景 | 行为 |
|------|------|
| 读取存量条目 | `useCount` 视为 `1` |
| 升级后历史是否清空 | ❌ **MUST NOT** 清空 |
| 存量条目的排序位置 | 与「用过 1 次」的条目同级，按 `searchedAt` 倒序 |

### 5.2 新旧版本的交互

若用户同时在两个版本（不同浏览器 profile）中运行，各自的 `storage` 相互独立——无冲突。

---

## 6. 单元测试契约

`tests/unit/storage.test.ts` MUST 追加覆盖（既有用例 MUST 全部保持通过）：

| # | 用例 |
|---|------|
| 1 | 存量条目（无 `useCount`）读取后 `useCount === 1`，且**条目未被丢弃** |
| 2 | `useCount` 非法（负数 / NaN / 字符串）→ 夹取到 1 |
| 3 | 同一时区重复搜索 5 次 → 历史中该时区只占 1 条，且 `useCount === 5` |
| 4 | 两个时区 `useCount` 不同 → 高者排前 |
| 5 | 两个时区 `useCount` 相同 → `searchedAt` 较新者排前 |
| 6 | `useCount` 与 `searchedAt` 全相同 → 保持原序（稳定） |
| 7 | 超过 10 个不同时区 → 仍只保留 10 条（FR-026） |
| 8 | 同 ID 多条存量条目 → 保留 `useCount` 较大者 |
| 9 | `clearSearchHistory` 后列表为空 |

`tests/unit/options-search-history.test.ts`（新增）MUST 覆盖：

| # | 用例 |
|---|------|
| 10 | 组件接收已排序的条目时按给定顺序渲染 |
| 11 | 点击条目触发 `onSelect(timezoneId)` |
| 12 | 「清空历史」触发 `onClear` |
