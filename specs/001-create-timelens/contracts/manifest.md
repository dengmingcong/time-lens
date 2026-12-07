# 契约：扩展清单（manifest.json）与权限

**实现位置**：`public/manifest.json`（Vite 静态资源目录，构建时原样拷贝到 `dist/`）

---

## 1. 清单结构

```jsonc
{
  "manifest_version": 3,
  "name": "TimeLens",
  "version": "0.1.0",
  "description": "双击或选中网页中的时间戳，即刻转换为指定时区的本地时间。",
  "icons": {
    "16": "icons/icon-16.png",
    "32": "icons/icon-32.png",
    "48": "icons/icon-48.png",
    "128": "icons/icon-128.png"
  },
  "action": {
    "default_title": "TimeLens",
    "default_popup": "src/popup/index.html"
  },
  "options_ui": {
    "page": "src/options/index.html",
    "open_in_tab": true
  },
  "background": {
    "service_worker": "src/background/service-worker.js",
    "type": "module"
  },
  "permissions": ["storage", "activeTab", "scripting"],
  "optional_host_permissions": ["*://*/*"]
}
```

**清单字段说明**

| 字段 | 说明 |
|------|------|
| **不声明 `default_locale`** | Chrome 会强制校验 `_locales/<locale>/messages.json` 存在；v1 界面文案直接硬编码中文，不使用 i18n 资源，因此**不得**声明 `default_locale`（声明了但没有 `_locales` 会导致扩展加载失败） |
| **不声明 `content_security_policy`** | MV3 扩展页的默认策略已经是 `script-src 'self'; object-src 'self'`，与本项目要求完全一致（禁 inline script、禁 `eval`、禁远程代码）。省略即最优 |
| `action.default_popup` | 有 `default_popup` 时 **`action.onClicked` 不会触发**——本项目依赖 popup 而非图标点击回调（见 [messaging.md](./messaging.md)） |
| `background.type: "module"` | MV3 service worker 以 ESM 形式加载，支持静态 `import`（**不支持动态 `import()`**） |

---

## 2. 权限清单与理由（章程附加约束：仅声明必需的最少权限）

| 权限 | 必需性 | 理由 | 用户可见说明（设置页文案） |
|------|--------|------|--------------------------|
| `storage` | 必需 | 保存时区列表、日期时间格式、弹窗时长、搜索历史、已启用站点 | 「用于在本机保存你的时区与显示偏好」 |
| `activeTab` | 必需 | 用户点击工具栏图标时读取**当前标签页**的地址，以确定启用的是哪个站点 | 「仅在你点击扩展图标时，读取当前页面地址」 |
| `scripting` | 必需 | ① 动态注册 content script；② 启用后立即向当前标签页注入脚本 | 「用于在你授权的站点上启动时间戳识别」 |
| `optional_host_permissions: ["*://*/*"]` | 必需（按站点授予） | 让扩展在**你明确启用**的站点上自动运行；未授权站点完全不注入 | 「启用某个站点时，仅对该站点申请访问权限」 |

**明确 NOT 声明的权限**

| 不声明 | 原因 |
|--------|------|
| `<all_urls>` / `host_permissions` | 会给出「读取和更改您在所有网站上的数据」的权限警告，违反「最小权限」；改为按站点按需授予 |
| `tabs` | 仅需读取当前活动标签页地址，`activeTab` 已覆盖 |
| `scripting` 之外的注入类权限 | 无需 |
| `webRequest` / `declarativeNetRequest` | 无网络相关功能 |
| `history` / `bookmarks` / `cookies` / `storage` 之外的隐私类 | 无相关功能 |
| `notifications` / `alarms` / `offscreen` / `sidePanel` | 无相关功能 |
| `web_accessible_resources` | 不向页面暴露任何扩展资源 |

**权限隐私画像结论**：安装时不显示任何「读取所有网站数据」的警告；站点访问权限仅在用户主动点击「在本页启用」时按站点授予，且设置页提供「撤销站点权限」入口。

---

## 3. 权限授予与撤销流程

```text
用户在工具栏弹窗点击「在本页启用」
  │
  ├─ chrome.permissions.request({ origins: ['<origin>/*'] })   ← 必须由扩展页在用户手势中发起
  │    ├─ 用户拒绝 → 终止，不注册任何脚本，不写存储
  │    └─ 用户同意 ↓
  │
  ├─ chrome.storage.local.set({ enabledSites: [..., { origin, enabledAt }] })
  ├─ chrome.scripting.registerContentScripts([{ id, js:['content.js'], matches:['<origin>/*'], persistAcrossSessions:true }])
  ├─ chrome.scripting.registerContentScripts([{
  │    id: `tl-site-${originKey}`, js:['content.js'], css:['content.css'],   ← css 是官方字段
  │    matches:[`${origin}/*`], runAt:'document_idle', persistAcrossSessions:true }])
  ├─ chrome.scripting.executeScript({ target:{ tabId }, files:['content.js'] })   ← 当前标签页立即生效
  ├─ chrome.scripting.insertCSS({ target:{ tabId }, files:['content.css'] })        ← executeScript 无 CSS 通道，必须补这一次
  └─ 设置 action badge 为启用态
```

> ⚠️ **`executeScript` 没有 CSS 通道**：`registerContentScripts` 的 `css` 字段只对**后续加载**的页面生效。首次启用时若不补 `insertCSS`，当前标签页的弹窗将**无样式**。

**停用流程**：移除存储记录 → `unregisterContentScripts` → `chrome.permissions.remove` → 通知已注入的内容脚本停止工作 → badge 复位。

详见 [messaging.md](./messaging.md)。

---

## 4. 静态 content script 的取舍

**决策：不在 `manifest.json` 中静态声明 `content_scripts`。**

| 方案 | 后果 |
|------|------|
| 静态 `content_scripts: [{ matches: ['<all_urls>'], js: ['content.js'] }]` | 需要 `<all_urls>` 主机权限；且内容脚本会被注入**所有页面**（即使未启用），与「默认不启用」的隐私与性能目标相悖 |
| **动态注册（采用）** | 未授权站点**零注入**；授权后自动运行；权限按站点授予 |

**代价**：动态注册需要 service worker 参与，首次启用需一次 service worker 唤醒（约几十毫秒，不影响 100ms 弹窗预算——该预算只覆盖「选区 → 弹窗」）。

---

## 5. 产物路径契约

构建产物（`dist/`）中的路径 MUST 与清单一致：

| 清单字段 | 产物路径 | 构建来源 |
|----------|----------|----------|
| `action.default_popup` | `src/popup/index.html` | Vite 多入口 HTML（React） |
| `options_ui.page` | `src/options/index.html` | Vite 多入口 HTML（React） |
| `background.service_worker` | `src/background/service-worker.js` | Vite 入口（ESM） |
| 动态注册 `js: ['content.js']` | `content.js` | **独立的 IIFE 构建**（内容脚本必须是单文件，不能是 ESM） |
| 动态注册 `css: ['content.css']` | `content.css` | 同一 IIFE 构建提取出的独立 CSS |
| `icons/*` | `icons/icon-{16,32,48,128}.png` | `public/icons/` 原样拷贝 |

**构建约束**

- 内容脚本 MUST 以 `format: 'iife'` 单独打包为**单个** `content.js`，`inlineDynamicImports: true`，MUST NOT 产生 `import` / `export` 语句（MV3 内容脚本不支持 ESM 导入）。IIFE 格式**不支持代码分割**（`splitting` 仅 `esm` 可用）。
- 内容脚本的 CSS MUST 以**独立文件** `content.css` 产出，并在动态注册时通过 `css: ['content.css']` 一并注入。
  > **bundler 只做「提取」，不做「运行时注入」**：`import './content.css'` 在内容脚本里不会往宿主页注入任何 `<style>`（esbuild 与 Vite 实测一致）。
- service worker MUST 为 ESM（`"type": "module"`），可使用**静态** `import`（Chrome **不支持** service worker 内的动态 `import()`）。
- **清单直接引用的路径** MUST **不含 hash**（`content.js`、`content.css`、`src/**/index.html`、`src/background/service-worker.js`），以便清单与动态注册路径稳定。Vite 为 HTML 内部引用的 `assets/*.js` 生成的 hash 名**不受此限**（HTML 内部相对引用即可）。
- `dist/` MUST NOT 包含 sourcemap（`sourcemap: false`），以控制包体积。

---

## 6. 包体积契约

| 指标 | 预算 | 校验方式 |
|------|------|----------|
| 打包后总体积 | ≤ 1MB（SC-008） | CI 步骤：`du -sk dist/` 或 `zip -r dist.zip dist/ && stat -f%z dist.zip` 断言 |
| 运行时第三方依赖 | 0（内容脚本 / background） | 依赖审计：`content.js` 与 `service-worker.js` 的 `import` 仅指向本地相对路径 |
| React + ReactDOM | 仅出现在扩展页产物中 | React 仅由 `src/popup/**` 与 `src/options/**` 引用 |

**预留余量**：时区数据来自浏览器内置 ICU（0 字节），核心换算逻辑实测仅 706 B minified / 443 B gzipped，为图标、React 产物与未来功能留出充足空间。

---

## 7. 版本与发布契约

- `version` MUST 遵循语义化版本 `MAJOR.MINOR.PATCH`（章程开发工作流第 7 步）。
- 每次用户可见变更 MUST 在 `CHANGELOG.md` 记录（章程要求）。
- 发布前 MUST 确认：权限声明未增加、版本号已递增、变更日志已更新、包体积未超限。

### 打包（ZIP）契约

Chrome Web Store 要求提交 **ZIP**，且 **`manifest.json` 必须位于 ZIP 根目录**（不能套一层文件夹）；上限 2GB。

**`dist/` 即扩展包根**——清单中所有路径都相对 `dist/` 根。

```
dist/
├── manifest.json                     ← public/manifest.json 原样拷贝
├── icons/icon-{16,32,48,128}.png     ← public/icons/ 原样拷贝
├── content.js                        ← IIFE，动态注册用（dist 根）
├── content.css                       ← 独立 CSS，动态注册 css:['content.css']
├── src/
│   ├── background/service-worker.js  ← ESM，manifest background.service_worker
│   ├── popup/index.html              ← action.default_popup
│   └── options/index.html            ← options_ui.page
└── assets/                           ← Vite 产出的 hash 化 JS/CSS（HTML 内相对引用）
```

**工具**：用 `archiver` 把 `dist/` 的**内容**（`cwd: 'dist'`）打成 `timelens-<version>.zip`。

| 工具 | 结论 |
|------|------|
| `archiver` | ✅ 采用：纯 JS、跨平台、可精确控制 manifest 位于 ZIP 根 |
| `vite-plugin-zip-pack` | ❌ 2024-08 后未更新，且会把整个目录打进去（manifest 不在根） |
| `web-ext build` | ⚠️ 能用（本质是 zip 器），但 `web-ext lint` 是 Firefox 规则，对 Chrome-only 特性误报 |
| `crx` | ❌ 产出 `.crx`（本地安装用），Web Store 要 `.zip` |

**CI 断言**：ZIP 内 `manifest.json` 位于根 + `dist/` 体积 ≤ 1MB（SC-008）。
