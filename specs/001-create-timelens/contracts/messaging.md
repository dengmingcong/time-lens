# 契约：运行时消息协议

**适用范围**：`src/background/service-worker.ts`、`src/content/**`、`src/popup/**`、`src/options/**` 四个上下文之间的通信。
**传输通道**：全部使用 `chrome.runtime.sendMessage` / `chrome.runtime.onMessage`（请求-响应式）。
**不使用**长连接 `chrome.runtime.connect`：所有消息均为一次性请求-响应，service worker 无需保持存活。

---

## 1. 消息总览

| 消息名 | 方向 | 请求载荷 | 响应载荷 |
|--------|------|----------|----------|
| `TL_GET_SITE_STATE` | popup → SW | `{ origin: string }` | `{ enabled: boolean, origin: string }` |
| `TL_ENABLE_SITE` | popup → SW | `{ origin: string, tabId: number }` | `{ ok: true, enabled: true }` |
| `TL_DISABLE_SITE` | popup → SW | `{ origin: string }` | `{ ok: true, enabled: false }` |
| `TL_SITE_DISABLED` | SW → content script | `{}` | 无需响应 |
| `TL_SETTINGS_UPDATED` | SW → content script | `{}` | 无需响应（可选优化，见 §5） |

---

## 2. 为什么 content script 不直接读 storage 之外的接口

内容脚本直接读取 `chrome.storage.local`（见 [storage.md](./storage.md)），并通过 `chrome.storage.onChanged` 感知配置变化。因此：

- **配置读取**（时区列表、格式、弹窗时长）**不走消息通道** → 减少一次往返，保证 100ms 弹窗预算（SC-001）。
- **消息通道只承载「站点启用状态」这类需要 service worker 参与授权管理的状态**。

---

## 3. `TL_GET_SITE_STATE`

**用途**：工具栏弹窗打开时查询当前站点是否已启用。

**请求**

```ts
type EnableSiteRequest = {
  origin: string; // 形如 'https://example.com'
};
```

**响应**

```ts
type SiteStateResponse = {
  enabled: boolean;
  origin: string;
};
```

**判定规则**

- `enabled` 为真，当且仅当 `origin` 存在于 `chrome.storage.local.enabledSites`，且该 origin 的主机权限当前仍被授予（`chrome.permissions.contains`）。
- 两者任一不满足 → `enabled: false`（避免「存储有记录但授权已被用户撤销」的悬空状态）。

**错误处理**：若 service worker 不可达，popup 回退为「未启用」并提示用户重试。

---

## 4. `TL_ENABLE_SITE` / `TL_DISABLE_SITE`

### 4.1 `TL_ENABLE_SITE`

**前置条件（由 popup 页面负责，不在 SW 内发起）**

```ts
const granted = await chrome.permissions.request({
  origins: [`${origin}/*`], // 例如 'https://example.com/*'
});
```

`chrome.permissions.request` **必须在用户手势上下文**中调用，因此由 popup（React 扩展页）直接发起；service worker 无法代替。用户在 Chrome 的权限弹窗中拒绝 → 流程终止，不注册任何内容脚本。

**请求**

```ts
type EnableSiteRequest = {
  origin: string; // 'https://example.com'
  tabId: number;  // 当前活动标签页 ID，用于立即注入
};
```

**SW 内部处理顺序**

1. 写入 `enabledSites`（`{ origin, enabledAt }`）。
2. 调用 `chrome.scripting.registerContentScripts` 注册动态内容脚本：
   ```ts
   await chrome.scripting.registerContentScripts([
     {
       id: `tl-site-${originKey}`,
       js: ['content.js'],
       matches: [`${origin}/*`],
       runAt: 'document_idle',
       persistAcrossSessions: true,
     },
   ]);
   ```
   `originKey` = origin 去掉协议头后的 `host[:port]`，用于生成合法且稳定的注册 ID。
3. 调用 `chrome.scripting.executeScript` 向当前标签页**立即**注入（动态注册只对后续加载生效）：
   ```ts
   await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
   ```
4. 更新 action badge 为启用态（见 §6）。
5. 响应 `{ ok: true, enabled: true }`。

**幂等性**：同一 origin 重复启用 → 跳过已存在的注册（`registerContentScripts` 对已存在的 `id` 会抛错，须先 `unregisterContentScripts` 或捕获后忽略），不产生重复注入。

**失败处理**：任一步骤抛错 → 回滚第 1 步的存储写入，响应 `{ ok: false, error: string }`，popup 显示中文错误提示。

### 4.2 `TL_DISABLE_SITE`

**请求**

```ts
type DisableSiteRequest = { origin: string };
```

**SW 内部处理顺序**

1. 从 `enabledSites` 移除该 origin。
2. `chrome.scripting.unregisterContentScripts({ ids: [`tl-site-${originKey}`] })`。
3. `chrome.permissions.remove({ origins: [`${origin}/*`] })`（撤销主机权限，使扩展在「网站访问」中恢复最小状态）。
4. 向该 origin 下已打开的标签页发送 `TL_SITE_DISABLED`，让内容脚本停止工作并移除已显示的弹窗。
5. 更新 badge 为未启用态。

**失败处理**：步骤 2–3 失败不影响步骤 1 的存储结果；记录 `console.warn` 并继续（存储是唯一真相来源）。

---

## 5. `TL_SITE_DISABLED`（SW → content script）

**请求**

```ts
type SiteDisabledMessage = { type: 'TL_SITE_DISABLED'; payload: Record<string, never> };
```

**content script 行为**

1. 移除所有已显示的弹窗宿主节点。
2. 停止监听双击/选区事件（解绑监听器）。
3. 保持内容脚本存活但进入「静默」状态，直到页面刷新（此时动态注册已注销，刷新后不再注入）。

---

## 6. Action 图标状态

| 状态 | Badge 文字 | Badge 颜色 | 图标 |
|------|-----------|-----------|------|
| 未启用 | 无（清空） | — | 默认图标 |
| 已启用 | `ON` | `#16a34a` | 同默认图标（避免额外资源） |

Badge 状态由 service worker 在站点启用/停用时设置，并在 `chrome.tabs.onActivated` / `chrome.tabs.onUpdated` 时按当前标签页 origin 重新计算（US4 场景 2：图标状态反映当前页面）。

---

## 7. 消息类型定义（`src/shared/messages.ts`）

```ts
export const TL_MESSAGES = {
  GET_SITE_STATE: 'TL_GET_SITE_STATE',
  ENABLE_SITE: 'TL_ENABLE_SITE',
  DISABLE_SITE: 'TL_DISABLE_SITE',
  SITE_DISABLED: 'TL_SITE_DISABLED',
  SETTINGS_UPDATED: 'TL_SETTINGS_UPDATED',
} as const;

export type TlMessageType = (typeof TL_MESSAGES)[keyof typeof TL_MESSAGES];
```

**类型守卫**：接收侧 MUST 用 `isTlMessage(message)` 校验 `message.type` 属于上表，且 `message.payload` 结构匹配，未知消息一律忽略（不抛错、不打印堆栈）。

---

## 8. 契约约束

- 所有消息载荷 MUST 为可结构化克隆的纯数据（JSON 可序列化），不得携带函数或类实例。
- **响应机制 MUST 用 `return true` + `sendResponse`**，MUST NOT 直接返回 `Promise`——Chrome 148+ 才支持在 listener 中返回 Promise，为兼容更早版本统一用 `return true`。MUST NOT 混用两种方式。
- 任何消息处理失败 MUST 以 `{ ok: false, error: '中文提示' }` 形式返回，不得产生未捕获异常。
- 消息大小上限 64 MiB（Chrome 文档），本场景可忽略。

## 9. 已知竞态与规避

### 9.1 `executeScript` 后立即 `tabs.sendMessage` 会失败

**已知问题**：`chrome.scripting.executeScript` 刚执行完就调用 `chrome.tabs.sendMessage`，会报 `Receiving end does not exist`——内容脚本尚未完成注册消息监听。

**规避（本项目采用）**：**content script 不依赖消息获取配置**——它直接读 `chrome.storage.local`（默认对 content script 可见），因此**不需要**「注入后询问状态」这一步，竞态根本不出现。

若将来确实需要「注入后立即通信」，MUST 采用以下任一方式：

1. 用 `executeScript` 的 `func` 直接返回所需状态（推荐）；
2. ping/pong + 有限次重试；
3. 由 content script 主动 `chrome.runtime.sendMessage` 上报就绪。

### 9.2 不使用长连接 port

- Chrome 官方 messaging 文档：一次性请求-响应用 `runtime.sendMessage` / `tabs.sendMessage`；长期双向才用 `runtime.connect`。
- Chrome 114+ 起**「Opening a port no longer resets the service worker timers」**——建 port 也无法保活 service worker，建 port 没有保活收益。
- 本项目的事件流是低频、请求-响应型（点击图标、读配置、状态变更），`sendMessage` 足够。

### 9.3 service worker 休眠

- MV3 service worker 空闲约 30s 会被终止，**全局变量随时丢失**。
- 因此：**所有状态 MUST 存于 `chrome.storage.local`**，service worker 每次唤醒都从 storage 读取。
- service worker MUST NOT 在事件监听器注册之外依赖任何内存状态。

### 9.4 content script 视为不可信输入源

Chrome 官方文档明确「Content scripts are less trustworthy」——service worker 侧 MUST 校验来自 content script 的消息（校验 `message.type` 属于已知集合、校验载荷结构），未知消息一律忽略，不做任何反射式处理。
