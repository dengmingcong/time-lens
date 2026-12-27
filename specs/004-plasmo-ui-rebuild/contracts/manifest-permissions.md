# 契约：扩展清单与权限

**适用范围**：`package.json` 的 **`manifest`** 字段（清单覆写）· `assets/icon.png`

> ⚠️ Plasmo 的清单配置字段是 **`manifest`**，**不是 `plasmo`**；也不存在 `plasmo.config.ts`。
> v0.3.0 的手写 `public/manifest.json` **整个作废**。

**依据**：[spec.md](../spec.md) FR-009 / FR-054 / FR-011~FR-013 · [research.md](../research.md) D5 / R0.4 · [data-model.md](../data-model.md) §1 / §6

> 本契约**作废** `specs/003-consolidate-into-popup/contracts/manifest-v3.md` 中关于**动态** `registerContentScripts` 逐站点注册的条款。
> 核心变更：**允许清单 + 逐站点授权 → 拒绝清单 + 声明式全站内容脚本**。

---

## 1. 权限画像变更总览

### 1.1 「默认全局启用」为什么必须改权限

| 方案 | 能否做到「无需用户操作即生效」 | 权限代价 |
|------|------------------------------|---------|
| `activeTab` + `chrome.scripting.executeScript` | ❌ 只能用户手势（点图标 / 右键菜单）后执行 | 无额外权限，但**无法默认启用** |
| `optional_host_permissions` + 逐站点 `registerContentScripts` | ❌ 每个站点都要用户先授权 | 安装时无警告，但**与需求 2 冲突** |
| **声明式 `host_permissions` + 声明式 `content_scripts`** | ✅ **访问即注入，零用户操作** | **安装时出现全站访问警告** |

> **结论**：需求 2（默认全局启用）与「不出现全站访问警告」**不可兼得**。本轮选择前者（用户明确要求），代价是后者 —— 并按章程原则九**单独向用户确认**。

### 1.2 变更清单

| 项 | v0.3.0 | v0.4.0 | 说明 |
|----|--------|--------|------|
| `permissions` | `["storage","activeTab","scripting"]` | **`["storage"]`** | 🆕 **权限反而更少**（见 §1.3） |
| `optional_host_permissions` | `["*://*/*"]` | 🗑️ **删除** | 不再有逐站点授权 |
| `host_permissions` | — | **`["http://*/*","https://*/*"]`** | 🆕 全站访问（**已于 2026-12-20 获用户批准**） |
| `content_scripts` | — | 🆕 **声明式**静态内容脚本 | 取代动态注册；**其 `matches` 本身就足以触发自动注入**（见 §1.4） |
| `web_accessible_resources` | — | — | 不变（空） |

### 1.3 为什么 `activeTab` 与 `scripting` 可以移除

| 权限 | v0.3.0 的用途 | v0.4.0 |
|------|--------------|--------|
| `scripting` | `chrome.scripting.registerContentScripts()` 逐站点注册 + `executeScript()` 注入 | **不再需要** —— 内容脚本由清单**声明式**注入，MUST NOT 再调用 `registerContentScripts` / `executeScript` |
| `activeTab` | 用户点击图标时临时获得当前标签页的主机访问，以便读取 `tab.url` | **不再需要** —— 弹窗读 `tab.url` 时，`host_permissions` 已覆盖 `http`/`https` 标签页 |

> ⚠️ **实现注意**：弹窗仍需处理 `chrome://` 等**不匹配** `host_permissions` 的标签页 —— 此时 `tab.url` 不可读，MUST 显示「本站点不支持站点开关」而不是报错（FR-057）。
> ⚠️ **不得**为了读取 `chrome://` 页面的 URL 而保留 `activeTab` —— 那会牺牲「权限最小」原则（章程附加约束「权限」）。

---

## 2. 目标清单内容

```jsonc
{
  "manifest_version": 3,
  "name": "TimeLens",
  "version": "0.4.0",
  "description": "Double-click or select a timestamp on any page to see it in the time zones you follow.",
  "icons": {
    "16": "icons/icon-16.png",
    "32": "icons/icon-32.png",
    "48": "icons/icon-48.png",
    "128": "icons/icon-128.png"
  },
  "action": {
    "default_title": "TimeLens",
    "default_popup": "popup.html"
  },
  "background": {
    "service_worker": "background.js",
    "type": "module"
  },
  "permissions": ["storage"],
  "host_permissions": ["http://*/*", "https://*/*"],
  "content_scripts": [
    {
      "matches": ["http://*/*", "https://*/*"],
      "exclude_matches": [
        "*://*/*chromewebstore.google.com/*",
        "*://*/*chrome.google.com/webstore*"
      ],
      "js": ["content.js"],
      "css": ["content.css"],
      "run_at": "document_idle"
    }
  ]
}
```

| # | 约束 | 原因 |
|---|------|------|
| 1 | `permissions` MUST 只剩 `["storage"]` | 最小权限原则；`scripting` / `activeTab` 的用途已消失 |
| 2 | `host_permissions` MUST 用 `["http://*/*","https://*/*"]`，MUST NOT 用 `"<all_urls>"` | `<all_urls>` 会额外覆盖 `file://` / `ftp://`，扩大权限面且增加商店审核负担 |
| 3 | `content_scripts.matches` MUST 与 `host_permissions` **保持一致** | 两者不一致会产生「有主机权限但没注入」或「注入了但没权限」的错配 |
| 4 | MUST NOT 声明 `sidePanel` / `tabs` / `clipboardWrite` / `identity` / `unlimitedStorage` | 规格排除范围 + 最小权限 |
| 5 | `run_at` MUST 为 `document_idle` | 与 v0.3.0 动态注册的 `run_at` 一致，避免行为回归 |
| 6 | `content_scripts` MUST 同时声明 `js` 与 `css` | v0.3.0 的动态注册也是 `js`+`css` 成对；`executeScript` 没有 CSS 通道，声明式路径同样需要单独声明 |
| 6-a | `content_scripts` MUST 用 `exclude_matches` **显式排除 Chrome 应用商店** | 应用商店是 `https:` 源，`matches: ["https://*/*"]` **会匹配到它**；商店页禁止扩展访问。`chrome://` 与 PDF 查看器（`chrome-extension://`）天然不注入，MUST NOT 为它们额外配置排除 |
| 7 | `description` MUST 为**英文** | FR-002 |
| 8 | `version` MUST 为 `0.4.0` | 语义化版本：本次是界面与底座重构，但**默认启用 + 全站权限**是用户可见的行为变更 → MINOR |

---

## 3. 声明式内容脚本的行为契约

| # | 约束 | 说明 |
|---|------|------|
| 9 | 内容脚本 MUST 在**每次页面加载**时自动注入，MUST NOT 依赖任何运行时注册 | 「默认启用」的含义 |
| 10 | 浏览器内置页（`chrome://`、`edge://`、`about:`、Chrome Web Store、PDF 查看器）MUST NOT 尝试注入 | 浏览器不允许；MUST NOT 报错 |
| 11 | 内容脚本 MUST 先读取拒绝清单再决定是否激活 | 未被关闭 → 激活；被关闭 → **静默不激活**（MUST NOT 显示任何 UI） |
| 12 | MUST NOT 依赖 `chrome.permissions.contains()` 做判定 | FR-011 的拒绝清单是唯一真相（见 storage-sync 契约 §6） |
| 13 | 页面内浮层 MUST 继续使用**闭合 shadow root** + `all: initial` 宿主隔离 | 既有隔离设计不可丢（research.md R0.5） |

### 3.1 拒绝清单的读取时机

| 场景 | 要求 |
|------|------|
| 页面加载时 | 读取拒绝清单 → 未被关闭则启动探测器 |
| 另一台设备关停了当前站点 | 当前设备 MUST 在**下次访问**该站点时生效（MUST NOT 要求热更新） |
| 用户在当前站点关停扩展 | MUST **立即**停止当前页面的探测器与浮层（MUST 走消息通道通知已注入的内容脚本） |

> 需求 2 的原文是「下次进入此页面始终保持关闭」—— 因此**不需要**跨设备的热推送。

---

## 4. 安装警告与商店影响（须向用户明示）

| 项 | v0.3.0 | v0.4.0 |
|----|--------|--------|
| 安装时权限提示 | 无全站警告（用户逐站点授权时才出现该站点的提示） | **「读取和更改您在所有网站上的所有数据」**（Read and change all your data on all websites） |
| 运行时权限提示 | 用户授权某站点时弹出该站点的确认气泡 | **不再有运行时气泡**（无需逐站点授权） |
| 商店描述里的权限说明 | 需说明「用户授权后生效」 | MUST 改为说明「默认在所有网站生效，可按站点关闭」 |

| # | 约束 | 原因 |
|---|------|------|
| 14 | 扩展详情页 MUST 有权限用途说明 | 章程附加约束「权限」：「MUST 在扩展设置中向用户解释权限用途」 |
| 15 | 商店列表 MUST 在描述中解释「默认全站生效 + 可按站点关停」 | 审核与用户知情 |
| 15-a | 商店列表 MUST 提供**书面论证**：为什么不能用更窄的主机权限。官方文档明确写明全站访问**会加长审核**（*"Because it affects all hosts, Chrome web store reviews for extensions that use it may take longer"*）；通用理由会被驳回 |
| 15-b | 论证 MUST 与内容脚本的**实际**行为一致；内容脚本 MUST 只读 `location.origin`，MUST NOT 读取或上传其它页面内容 | 论证与实现一致才站得住脚 |
| 16 | 该权限提示变化 MUST 于实现前取得用户**明确确认** | 章程原则九（权限声明的增删 MUST 单独确认）—— ✅ **已于 2026-12-20 取得用户批准** |

---

## 5. Plasmo 的清单管理

| # | 约束 | 原因 |
|---|------|------|
| 17 | 清单 MUST 由 Plasmo 从 `package.json` 的 **`manifest`** 字段**生成**，MUST NOT 同时存在手写的 `public/manifest.json` | 两份清单源会漂移 |
| 18 | Plasmo 的默认清单 MUST 被**覆写**以加入 `host_permissions` 与 `content_scripts` | Plasmo 默认不带这两项 |
| 19 | 图标 MUST 放在 Plasmo 约定的 **`assets/icon.png`**（可另放 `assets/icon48.png` 等覆盖单个尺寸）；Plasmo 自动生成 `gen-assets/icon{16,32,48,64,128}.plasmo.png` 并写入 `icons` 字段。`public/icons/` **整个作废** | Plasmo 自动管理图标 |
| 20 | MUST NOT 保留 `scripts/package.mjs` 的清单处理逻辑 | 打包改由 `plasmo package` 负责 |

---

## 6. 与既有代码的对应关系

| v0.3.0 | v0.4.0 | 处置 |
|--------|--------|------|
| `public/manifest.json`（手写静态清单） | Plasmo `package.json` 配置 | 🗑️ 删除 |
| `site-permissions.ts` · `requestSitePermission` | — | 🗑️ 删除（不再请求权限） |
| `site-permissions.ts` · `revokeSitePermission` | — | 🗑️ 删除（不再撤销权限） |
| `site-permissions.ts` · `hasSitePermission` | — | 🗑️ 删除（不再查权限） |
| `site-permissions.ts` · `registerSiteContentScript` | 清单声明式 `content_scripts` | 🗑️ 删除 |
| `site-permissions.ts` · `unregisterSiteContentScript` | — | 🗑️ 删除 |
| `site-permissions.ts` · `injectContentScript` | 清单声明式 `content_scripts` | 🗑️ 删除 |
| `site-permissions.ts` · `syncEnabledSitesWithPermissions` | — | 🗑️ 删除（无权限可对账） |
| `site-permissions.ts` · `buildMatchPattern` / `deriveRegistrationId` | 拒绝清单的键构造与 origin 反解 | ⬅ **复用** |
| `actions.ts` · `enableSite` / `disableSite` | 语义反转为「标记关闭 / 取消关闭」 | ⬅ **改写** |
| `actions.ts` · `setBadgeEnabled` / `clearBadge` | 语义反转（默认 ON） | ⬅ **改写** |
| `actions.ts` · `getSiteState` | 只查拒绝清单 | ⬅ **改写** |
| `actions.ts` · `notifySiteDisabled` | 保留（关停时通知已注入的内容脚本停止） | ⬅ **保留** |
