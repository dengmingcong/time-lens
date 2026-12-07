# 契约：扩展清单与权限（v0.2.0 增量）

**适用范围**：`public/manifest.json` + `vite.config.ts` 的产物路径

**依据**：[spec.md](../spec.md) FR-027 / SC-007 · [research.md](../research.md) D3 / C3 / C5

> 本契约是 v0.1.0 `contracts/manifest.md` 的**增量**。清单结构、权限授予流程、动态注册机制全部继续有效。

---

## 1. 清单变更

### 1.1 无权限变更

**FR-027（硬性约束）**：权限画像 MUST 与 v0.1.0 完全一致。

```jsonc
{
  "permissions": ["storage", "activeTab", "scripting"],   // ← 不变
  "optional_host_permissions": ["*://*/*"]                 // ← 不变
}
```

| 本轮新增能力 | 是否需要新权限 | 理由 |
|-------------|--------------|------|
| 复制到剪贴板 | ❌ **不需要** | `navigator.clipboard.writeText` 在用户手势 + 安全上下文下可用；HTTP 页面走 `execCommand('copy')` 回退（research.md D8/D9）。**MUST NOT** 声明 `clipboardWrite`——它会改变权限画像，违反 FR-027 |
| JSON 批量转换 | ❌ **不需要** | 纯本地计算，无网络、无外部服务 |
| 打开独立扩展页 | ❌ **不需要** | `chrome.tabs.create` 无需权限 |
| 取值区间校验 | ❌ **不需要** | 纯本地逻辑 |
| 搜索历史排序 | ❌ **不需要** | 纯本地存储 |

> ⚠️ **`clipboardWrite` 是常驻权限**，出现在 `chrome://extensions` 的权限区。引入它会改变隐私画像，**必须**先经用户确认（章程原则九）。本轮明确不引入。

### 1.2 版本号

| 项 | v0.1.0 | v0.2.0 |
|----|--------|---------|
| `version` | `0.1.0` | `0.2.0` |

**依据**：新增用户可见功能（批量转换、复制、固定）→ MINOR 递增。`package.json` 的 `version` MUST 同步。

### 1.3 其他清单字段

**无变更**。MUST NOT 声明 `default_locale`、`content_security_policy`、`web_accessible_resources`、`sidePanel`。

---

## 2. 产物路径变更

### 2.1 新增产物

| 产物 | 路径 | 构建来源 | 清单引用 |
|------|------|---------|---------|
| **批量转换页** | `src/batch/index.html` | Vite 多入口 HTML（React） | ❌ **不被清单引用** |

> **为何不被清单引用**：批量转换页通过 `chrome.runtime.getURL('src/batch/index.html')` + `chrome.tabs.create` 打开，**不需要**在清单中声明。扩展内部页面无需 `web_accessible_resources`（那是为了让**网页**访问扩展资源）。

### 2.2 `vite.config.ts` 的变更

`pages` 模式新增第三个 HTML 入口：

```ts
rollupOptions: {
  input: {
    popup: 'src/popup/index.html',
    options: 'src/options/index.html',
    batch: 'src/batch/index.html',   // 🆕
  },
},
```

### 2.3 `dist/` 布局（v0.2.0）

```
dist/
├── manifest.json                     ← public/manifest.json 原样拷贝
├── icons/icon-{16,32,48,128}.png     ← public/icons/ 原样拷贝
├── content.js                        ← IIFE，动态注册用
├── content.css                       ← 独立 CSS
├── src/
│   ├── background/service-worker.js  ← ESM
│   ├── popup/index.html
│   ├── options/index.html
│   └── batch/index.html              ← 🆕 批量转换页
└── assets/                           ← hash 化的 JS/CSS
```

---

## 3. 硬性构建约束

| # | 约束 | 原因 |
|---|------|------|
| 1 | **JMESPath 库 MUST NOT 进入 `dist/content.js`** | 内容脚本零第三方运行时依赖（20 MB 内存预算 / SC-007）。由「独立 HTML 入口」天然隔离——`content` 模式不引用 `src/batch/**` |
| 2 | **JMESPath 库 MUST NOT 进入 `dist/src/background/service-worker.js`** | service worker 无需 JSON 查询能力 |
| 3 | JMESPath 库 MUST 仅出现在 `src/batch/**` 的产物依赖图中 | 最小化攻击面与包体 |
| 4 | 清单直接引用的路径 MUST NOT 含 hash | 沿用 v0.1.0 契约 |
| 5 | `dist/` MUST NOT 包含 sourcemap | 包体积控制 |
| 6 | 内容脚本 MUST 保持 IIFE 单文件 | MV3 内容脚本不支持 ESM 导入 |

**校验方式**：

```bash
# 内容脚本与 service worker 中不得出现 JMESPath 的特征符号
grep -c 'jmespath\|JMESPath' dist/content.js        # 期望 0
grep -c 'jmespath\|JMESPath' dist/src/background/service-worker.js  # 期望 0
```

> ⚠️ **注意**：grep 的子串误报——库内部有 `evaluateProjectionItems` 等标识符。校验时用更精确的模式（如 `jmespath-community` 或包内的独特字面量），或直接断言 `dist/content.js` 的体积与 v0.1.0 相当。

---

## 4. 包体积契约（v0.2.0）

| 指标 | 预算 | v0.1.0 实测 | v0.2.0 预期 |
|------|------|------------|-------------|
| `dist/` 总体积 | ≤ 1MB（SC-007） | 300 KB | ~350 KB |
| 发布件 ZIP | ≤ 1MB | 89.4 KB | ~115 KB |
| 内容脚本体积 | MUST NOT 显著增长 | ~6 KB | **不变**（无新依赖） |
| JMESPath 库（ESM） | — | — | 88 KB raw / 20.9 KB gzip |

**增量预算**：约 +21 KB gzip → 相对 1 MB 预算有充足余量。

**CI 断言**：`du -sk dist/` ≤ 1024 KB；`dist/content.js` 体积与 v0.1.0 持平（±5%）。

---

## 5. 运行时第三方依赖矩阵（v0.2.0）

| 上下文 | 第三方运行时依赖 |
|--------|-----------------|
| content script（`src/content/**`） | **0**（v0.1.0 约束保持） |
| service worker（`src/background/**`） | **0**（v0.1.0 约束保持） |
| 工具栏弹窗（`src/popup/**`） | React + ReactDOM |
| 设置页（`src/options/**`） | React + ReactDOM |
| **批量转换页（`src/batch/**`）** | React + ReactDOM + **JMESPath** |

> **决策**：JMESPath 只在批量转换页出现。它是一个约 21 KB gzip 的纯计算库，只在用户主动打开该页时加载——对页内弹窗的 100ms 预算与 20 MB 内存预算**零影响**。

---

## 6. 开放批量转换页的调用契约

```ts
// src/popup/App.tsx 与 src/options/App.tsx 共用
const BATCH_PAGE_PATH = 'src/batch/index.html';

function openBatchPage(): void {
  void chrome.tabs.create({ url: chrome.runtime.getURL(BATCH_PAGE_PATH) });
}
```

**约束**：

- MUST 用 `chrome.tabs.create`——MUST NOT 用 `window.open`（在扩展页中 `window.open` 的行为受 CSP 与 `target` 影响，且新标签页的 opener 关系不可控）。
- MUST NOT 引入 `sidePanel` 权限（FR-027）。
- 工具栏 popup 在新标签页打开后会销毁——这是**预期行为**（用户的目标界面在新标签页，输入不丢，见 FR-002）。

---

## 7. 发布前清单（v0.2.0 增量项）

| # | 检查项 | 期望 |
|---|--------|------|
| 1 | `permissions` 声明 | 仍是 `["storage","activeTab","scripting"]`，**无 `clipboardWrite`** |
| 2 | `optional_host_permissions` | 仍是 `["*://*/*"]` |
| 3 | 安装时权限警告 | 无变化 |
| 4 | `version` | `0.2.0`（`package.json` 与 `manifest.json` 一致） |
| 5 | `dist/` 体积 | ≤ 1MB |
| 6 | `dist/content.js` | 无 JMESPath、体积与 v0.1.0 持平 |
| 7 | `dist/src/batch/index.html` | 存在 |
| 8 | `CHANGELOG.md` | 记录 v0.2.0 的用户可见变更 |
