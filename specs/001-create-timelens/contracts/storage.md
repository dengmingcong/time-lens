# 契约：配置存储接口

**适用范围**：`src/shared/storage.ts`（唯一写入点），被 content script / popup / options / service worker 共用。
**存储介质**：`chrome.storage.local`（仅本地；不使用 `sync`，不支持跨设备同步——章程附加约束）。

---

## 1. 存储键

| 键常量（`src/shared/constants.ts`） | 存储键字面量 | 类型 | 默认值 |
|-----------------------------------|--------------|------|--------|
| `STORAGE_KEY_TIMEZONES` | `settings.timezones` | `TimezoneConfig[]` | `[]` |
| `STORAGE_KEY_FORMAT` | `settings.dateTimeFormat` | `DateTimeFormatId` | `'iso'` |
| `STORAGE_KEY_AUTO_DISMISS` | `settings.autoDismissMs` | `number` | `5000` |
| `STORAGE_KEY_SEARCH_HISTORY` | `settings.searchHistory` | `SearchHistoryEntry[]` | `[]` |
| `STORAGE_KEY_ENABLED_SITES` | `enabledSites` | `EnabledSite[]` | `[]` |

---

## 2. 公开 API

```ts
// 读取（永不抛异常；数据非法时回退默认值）
export async function getTimezones(): Promise<TimezoneConfig[]>;
export async function getDateTimeFormat(): Promise<DateTimeFormatId>;
export async function getAutoDismissMs(): Promise<number>;
export async function getSearchHistory(): Promise<SearchHistoryEntry[]>;
export async function getEnabledSites(): Promise<EnabledSite[]>;

// 写入（整体覆盖单个键；非法输入被拒绝并抛错）
export async function setTimezones(value: TimezoneConfig[]): Promise<void>;
export async function setDateTimeFormat(value: DateTimeFormatId): Promise<void>;
export async function setAutoDismissMs(value: number): Promise<void>;
export async function addSearchHistory(timezoneId: string): Promise<void>;
export async function clearSearchHistory(): Promise<void>;
export async function addEnabledSite(origin: string): Promise<void>;
export async function removeEnabledSite(origin: string): Promise<void>;

// 订阅（供 content script / 扩展页监听配置变化）
export function onStorageChanged(
  handler: (changes: Record<string, chrome.storage.StorageChange>) => void,
): () => void;
```

---

## 3. 读写规则

### 3.1 读取

1. `chrome.storage.local.get([key])`。
2. 值不存在 → 返回默认值。
3. 值存在但**结构非法** → 返回默认值并 `console.warn`（不抛错）。
4. 值存在且结构合法 → 套用**字段级**校验（不改变整体结构）：
   - `timezones`：丢弃 `id` 不合法的项；丢弃重复 `id`（保留第一条）；截断到前 3 项；重新压紧 `order`。
   - `dateTimeFormat`：非受支持 ID → `'iso'`。
   - `autoDismissMs`：非数字 → `5000`；越界 → 夹取到 `[3000, 10000]`；非 500 的整数倍 → 向下取整到 500 的整数倍（且不低于 3000）。
   - `searchHistory`：丢弃非法条目；同 `timezoneId` 保留最新一条；按 `searchedAt` 倒序；截断到 10 条。
   - `enabledSites`：丢弃非法 origin（非 `scheme://host[:port]` 形态）；去重。

### 3.2 写入

1. 写入前先套用与读取相同的字段级规范化。
2. `chrome.storage.local.set({ [key]: value })`——**整体覆盖单个键**，不做增量合并。
3. 写入失败（配额/上下文失效）→ 抛出 `Error`，由调用方（UI 层）转成中文提示。

---

## 4. 搜索历史写入语义（`addSearchHistory`）

```
1. 读取现有历史
2. 移除所有 timezoneId === 新增项 的旧条目
3. 把新条目 { timezoneId, searchedAt: Date.now() } 放到数组头部
4. 若长度 > 10，截断尾部
5. 写回
```

**语义说明**：同一时区重复搜索只更新时间戳，不新增条目——保证 10 条上限不被同一时区占满（US3 场景 4）。

---

## 5. 变更订阅

```ts
const unsubscribe = onStorageChanged((changes) => {
  if (changes['settings.timezones']) { /* 重渲染弹窗内容 */ }
});
```

- 使用 `chrome.storage.onChanged.addListener`，过滤 `areaName === 'local'`。
- 返回 `unsubscribe` 函数，调用方负责释放（content script 停用时解绑）。
- 变更监听仅用于**时区列表变化时**对已打开弹窗的即时刷新；新弹窗一律读取最新值。
- **显示格式与自动消失时长在弹窗创建时定格** —— 它们的变更不影响已打开的弹窗
  （spec.md US5 场景 4「已有弹窗不受影响」）。

---

## 6. 并发与一致性

| 场景 | 处理方式 |
|------|----------|
| 两个扩展页同时写同一个键 | 后写覆盖先写（last-write-wins）。MVP 不引入锁——章程原则四不做假想并发场景的通用化 |
| content script 与 options 页同时写 | 同上；content script 只读配置，不写配置，无实际冲突 |
| service worker 写入期间页面关闭 | `chrome.storage.local.set` 在上下文中止后不生效，状态保持一致（无半写） |

---

## 7. 安全与隐私约束

- `src/shared/storage.ts` MUST NOT 包含任何网络请求代码。
- 存储内容 MUST NOT 包含页面内容、URL 路径、选中文本等任何页面数据——`enabledSites` 仅存 origin（协议+主机+端口），不存完整 URL 与查询串。
- 存储内容 MUST NOT 包含用户身份标识或任何可用于关联用户的信息。
