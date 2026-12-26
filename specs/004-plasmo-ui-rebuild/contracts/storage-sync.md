# 契约：存储与跨设备同步

**适用范围**：`src/shared/storage.ts` + `src/shared/constants.ts` + `src/shared/types.ts`

**依据**：[spec.md](../spec.md) FR-011~FR-013 / FR-046~FR-051 · [research.md](../research.md) D1 / R0.4 / R0.7 · [data-model.md](../data-model.md) §1 / §5

> 本契约**扩展** `specs/001-create-timelens/contracts/storage.md`，并**作废**其中关于 `enabledSites`（允许清单）的全部条款。

---

## 1. 介质划分（MUST）

| 介质 | 承载内容 | 约束 |
|------|---------|------|
| `chrome.storage.local` | 时区清单、格式列表、时长、搜索历史、Recent、**选中的格式（全局一份）**、拒绝清单**本地镜像** | 全部读写的默认介质 |
| `chrome.storage.sync` | **仅**被关闭站点清单 | MUST NOT 写入任何其它键 |

| # | 约束 | 原因 |
|---|------|------|
| 1 | MUST NOT 把时区清单 / 格式列表 / 时长 / 搜索历史 / Recent / 选中的格式写入 `sync` | FR-012 的同步范围严格限定 |
| 2 | MUST NOT 为使用 `sync` 新增任何权限（`storage` 已声明） | FR-054；`chrome.storage.sync` 由 `storage` 权限覆盖 |
| 3 | MUST NOT 引入自有服务端、账号注册或网络请求 | 章程附加约束「数据存储」 |

---

## 2. 键位契约

### 2.1 `local` 键

| 键 | 类型 | 默认 | 上限 / 值域 |
|----|------|------|-----------|
| `settings.timezones` | `TimezoneConfig[]` | `[]` | **1–5** 条 |
| `settings.dateTimeFormats` | `DateTimeFormatItem[]` | 1 条内置项（`YYYY-MM-DD HH:mm:ss`） | 至少 1 条，不设上限 |
| `settings.autoDismissMs` | `number` | `5000` | `[3000, 30000]`，500ms 对齐 |
| `settings.searchHistory` | `SearchHistoryEntry[]` | `[]` | 10 条 |
| `settings.recentTimezones` | `RecentTimezoneEntry[]` | `[]` | 3 条 |
| `settings.selectedFormatId` | `string` | `""`（未设置） | 格式 ID；**全局一份**，对所有网站生效 |
| `disabledSites.mirror` | `Record<origin, number>` | `{}` | 拒绝清单的**本地镜像**（离线兜底） |

### 2.2 `sync` 键

| 键 | 类型 | 说明 |
|----|------|------|
| `disabledSite:<origin>` | `number`（关闭时间戳 ms） | **每站点一个键** |

| # | 约束 | 原因 |
|---|------|------|
| 4 | MUST 用**每站点一个键**的形态，MUST NOT 用单个数组项 | 单项 8KB 上限；且数组项的冲突是**整体覆盖**，会静默丢失另一台设备的关停记录 |
| 5 | 键名 MUST 是 `disabledSite:` + origin，origin MUST 匹配 `^[a-z][a-z0-9+.-]*:\/\/[^/?#\s]+$` | FR-010 的 origin 粒度 |
| 6 | 重新开启站点 MUST **删除**该键，MUST NOT 写 `false` | 保持拒绝清单是最小集合 |

---

## 3. 区域感知（MUST）

既有实现把 `chrome.storage.local` 硬编码在读写路径里，本轮 MUST 扩展为区域感知。

### 3.1 读取

```ts
// 拒绝清单的读取顺序
async function getDisabledSites(): Promise<Record<string, number>> {
  const synced = await readArea('sync');        // 读不到 / 未登录 → {}
  const mirror = await readArea('local');        // 本地镜像
  return { ...mirror, ...synced };               // sync 优先（更新鲜）
}
```

| # | 约束 | 原因 |
|---|------|------|
| 7 | 拒绝清单 MUST **先读 `sync`、再读本地镜像并合并**，`sync` 优先 | 离线 / 未登录时仍可用 |
| 8 | 其余键 MUST 只读 `local` | 同步范围限定 |

### 3.2 写入

```ts
async function disableSite(origin: string): Promise<void> {
  const at = Date.now();
  await writeArea('local', 'disabledSites.mirror', { ...mirror, [origin]: at });  // 本地立即生效
  await writeArea('sync', `disabledSite:${origin}`, at);                          // 尽力同步
}

async function enableSite(origin: string): Promise<void> {
  await removeFromMirror(origin);
  await removeArea('sync', `disabledSite:${origin}`);
}
```

| # | 约束 | 原因 |
|---|------|------|
| 9 | 本地镜像 MUST **先写**，且本地效果 MUST **立即生效** | 用户关停站点的行为 MUST NOT 因同步失败而失效；且 sync 可能被登出清空 / 被策略禁用而**不报错**，本地镜像是唯一的可靠真相源 |
| 10 | 同步写入失败 MUST **不抛错中断 UI**，MUST 静默降级 | 配额满 / 未登录 / 策略禁用都不该让用户操作失败 |
| 11 | 同步写入 MUST 与本地写入**同一次用户操作内发起** | 避免出现「本地关了、同步没关」的中间态 |
| 12 | 删除 MUST 同时作用于两个介质 | 避免镜像残留导致重新打开后仍是关闭态 |

### 3.3 变更订阅

| # | 约束 | 原因 |
|---|------|------|
| 13 | `onStorageChanged` MUST 同时监听 `local` 与 `sync` 两个 area | 否则另一台设备的关停不会实时反映到当前设备 |
| 14 | 监听器 MUST 按 key 过滤，MUST NOT 因无关键变更触发重渲染 | 性能 |

---

## 4. 验证规则

### 4.1 通用（MUST 沿用）

| # | 规则 |
|---|------|
| 15 | 读取 MUST **永不抛异常**；数据非法时回退默认值 |
| 16 | 写入失败 MUST **抛错**，由 UI 层转成**英文**内联提示 |
| 17 | 写入 MUST 采用**整键覆盖**（`chrome.storage.*.set({ [key]: value })`），MUST NOT 做部分合并 |
| 18 | 所有读取 MUST 显式传 `timeZone`，MUST NOT 依赖进程 TZ |

### 4.2 各键的规范化

| 键 | 规范化规则 |
|----|-----------|
| `settings.timezones` | 丢弃非对象项 → 丢弃非法 ID → 丢弃重复（保留首条）→ 回填 `displayName` → `order` 压紧 → **截断到 3 条** |
| `settings.dateTimeFormats` | 丢弃缺 `name` / `pattern` 的项 → 丢弃 `pattern` 不可解析的项 → 丢弃 `name` 为空的项 → 丢弃重复 `id`（保留首条）→ `order` 压紧 → **不足 1 条时回退到内置默认项** |
| `settings.autoDismissMs` | 非数字 → 默认值；夹取到 `[3000, 30000]`；向下取整到 500ms 的倍数（不低于 3000） |
| `settings.searchHistory` | 丢弃非法项 → 同 ID 合并（取较大 `useCount`，同值取较新 `searchedAt`）→ 按「`useCount` 降序 → `searchedAt` 降序 → 原始索引」排序（**显式第三级 tiebreak，不依赖 `Array.sort` 稳定性**）→ 截断到 10 条 |
| `settings.recentTimezones` | 丢弃非法 ID → 同 ID 合并（保留较新 `addedAt`）→ 按 `addedAt` 降序 → 截断到 3 条 |
| `settings.selectedFormatId` | 非字符串 / 空串 → 未设置；指向**不存在**的格式 → 未设置（回退到列表首项，FR-051） |
| `disabledSites.mirror` | 丢弃非法 origin → 丢弃非数字时间戳 |

### 4.3 `useCount` 的向后兼容（MUST 保留）

| # | 规则 |
|---|------|
| 19 | `useCount` 缺失或非法 MUST 视为 `1`，MUST NOT 丢弃该条目 | v0.1.0 写入的历史条目没有该字段 |
| 20 | `useCount` MUST **仅在「搜索并选中」时递增**；从历史快速添加 MUST NOT 递增，也 MUST NOT 改写 `searchedAt` | 避免列表在用户指针下重排 |

---

## 5. 跨设备语义（MUST 显式声明）

| 项 | 规则 |
|----|------|
| 同步通道 | 浏览器内置的扩展设置同步通道（由用户的浏览器账号承载） |
| 同步范围 | **仅** `disabledSite:*` 键 |
| 冲突解决 | **按 key 独立**；同一 key 冲突时**服务器的值无条件获胜**（含删除），**不做合并、不触发冲突事件**。「最后」由**服务器的提交顺序**决定，**不是设备时钟**（时钟偏移不参与决策）。不同 key 互不影响 —— 这正是采用 per-origin 键的理由 |
| 生效范围 | **同一浏览器账号**的设备之间；**跨浏览器 / 跨账号不生效** |
| 未登录 / 离线 / 被企业策略禁用 | **扩展侧观察不到任何错误** —— `set()` 正常 resolve、`get()` 返回本地值、`onChanged` 照常本地触发、配额照常生效，只是**永不同步**。且**登出账号时 Chrome 会把该账号的扩展同步数据从设备上移除** → **本地镜像是必需的正确性保障，MUST NOT 降级为「可选的双写」** |
| 配额（**强制执行**） | `QUOTA_BYTES_PER_ITEM` **8,192 B** / `QUOTA_BYTES` **102,400 B** / `MAX_ITEMS` **512** —— 源码 `QuotaEnforcer::Limits` **只有这三个字段** |
| 配额（**未被强制**） | `MAX_WRITE_OPERATIONS_PER_MINUTE` **120** / `MAX_WRITE_OPERATIONS_PER_HOUR` **1,800** —— 开源实现里**不再被强制执行**，属**应自我节流的保守预算**，不是会报错的硬限制 |
| **真正的硬顶** | per-origin 键模式下，**被关闭站点的数量上限是 512 个**（`MAX_ITEMS`，不是字节上限）。每键约 45 B（键名含 origin），512 条约占 23 KB / 100 KB 预算。对个人向扩展绰绰有余，但 MUST NOT 声称「实际不可能触顶」 |
| 策略禁用 | MUST 降级为「仅本地生效」，MUST NOT 报错 |

> **用户已知悉并接受**：跨浏览器 / 跨账号不生效；本项目不提供服务端账号体系。

---

## 6. 站点启用判定的语义反转（MUST）

> v0.3.0：`enabledSites` 是**允许清单**（在列表里 = 已启用）。
> v0.4.0：拒绝清单（`disabledSite:*`）是**唯一**判定来源。

```ts
// v0.4.0
async function isSiteEnabled(origin: string): Promise<boolean> {
  const disabled = await getDisabledSites();
  return !(origin in disabled);
}
```

| # | 约束 | 原因 |
|---|------|------|
| 22 | 站点是否启用 MUST **只**由拒绝清单决定，MUST NOT 再查 `chrome.permissions` | 本轮不再逐站点申请/撤销主机权限 |
| 23 | `chrome.permissions.contains()` MUST NOT 参与判定 | 拒绝清单是唯一真相 |
| 24 | `syncEnabledSitesWithPermissions()`（存储 ↔ 权限双向对账）MUST **删除** | 没有逐站点权限可对账 |
| 25 | 工具栏图标 MUST **不再带徽标** —— 站点状态只由弹窗里的开关表达；扩展升级时 MUST 清一次旧徽标（`chrome.action.setBadgeText` 是**持久化**的，不清会一直留在旧用户的图标上） | 图标上的绿色 `ON` 是 v0.4.0 之前的「本页已启用」标记；现在同一信息就在弹窗第一行，徽标是重复的，而且它在被关闭的站点上会消失 —— 用户反而要多看一处才知道状态 |
| 26 | 关闭站点 MUST NOT 撤销任何主机权限（MUST NOT 调 `permissions.remove`） | 全站权限是声明式的，不存在单站点授权 |
| 27 | `chrome.permissions.request` MUST 从 UI 中移除 | 不再有需要用户手势的权限请求 |

---

## 7. 迁移契约

| # | 约束 |
|---|------|
| 28 | v0.3.0 的 `settings.dateTimeFormat` MUST 在首次读取时迁移为 `settings.dateTimeFormats` 的**唯一一项**（`name` 用英文标签），MUST 随后删除旧键 |
| 29 | v0.3.0 的 `enabledSites` MUST **不做值迁移**、MUST 被删除；v0.4.0 的拒绝清单初始为**空**（= 全部站点默认启用） |
| 30 | 迁移 MUST **幂等**：重复执行 MUST NOT 产生重复项或报错 |
| 32 | `settings.siteFormat`（按站点记的格式选择）MUST 被**删除**（语义改为全局一份），MUST **不做值迁移** | 那张表（origin → formatId）**没有时间戳** → 无法判断「最近用过哪个」；猜一个会让用户看到意料之外的格式，宁可回落到列表首项（可见的默认值） |
| 31 | 迁移失败 MUST NOT 阻塞扩展启动；MUST 回退默认值 |
