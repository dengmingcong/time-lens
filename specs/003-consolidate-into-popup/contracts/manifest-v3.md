# 契约：扩展清单与产物路径（v0.3.0 增量）

**适用范围**：`public/manifest.json` + `vite.config.ts` 的产物路径

**依据**：[spec.md](../spec.md) FR-010 / FR-011 / FR-013 · [research.md](../research.md) D7 / D8

> 本契约是 v0.2.0 `contracts/manifest-v2.md` 的**增量**。清单结构、权限授予流程、动态注册机制全部继续有效。

---

## 1. 清单变更

### 1.1 移除独立设置页（FR-011）

**MUST 删除** `options_ui` 块：

```jsonc
{
  "manifest_version": 3,
  "name": "TimeLens",
  "version": "0.3.0",
  // ...
  "action": {
    "default_title": "TimeLens",
    "default_popup": "src/popup/index.html"     // ← 不变
  },
  // options_ui 整块删除
  "background": {
    "service_worker": "src/background/service-worker.js",
    "type": "module"
  },
  "permissions": ["storage", "activeTab", "scripting"],
  "optional_host_permissions": ["*://*/*"]
}
```

| # | 约束 | 原因 |
|---|------|------|
| 1 | MUST 删除 `options_ui` 整块 | FR-011：独立设置页彻底移除 |
| 2 | MUST NOT 在清单中残留任何指向 `src/options/` 的路径 | SC-008：不得出现指向已删除产物的入口 |
| 3 | `action.default_popup` MUST 保持指向 `src/popup/index.html` | 弹窗是唯一的配置入口 |

### 1.2 用户可见后果（CHANGELOG MUST 记录）

| 后果 | 说明 |
|------|------|
| 扩展右键菜单不再出现「选项」 | 由 `options_ui` 的移除导致 |
| 扩展管理页不再提供「扩展选项」链接 | 同上 |
| **所有设置能力改由弹窗承载** | 能力未减少，只是入口变了 |

> ⚠️ **这是本轮唯一减少的入口**。CHANGELOG MUST 明确说明「设置能力没有减少，只是搬到了弹窗里」，避免用户误以为功能丢失（SC-002 的信任基础）。

### 1.3 权限变更

**FR-013（硬性约束）**：权限画像 MUST 与 v0.2.0 完全一致。

```jsonc
{
  "permissions": ["storage", "activeTab", "scripting"],   // ← 不变
  "optional_host_permissions": ["*://*/*"]                 // ← 不变
}
```

| 本轮能力 | 是否需要新权限 | 理由 |
|---------|--------------|------|
| 弹窗内配置时区 / 格式 / 时长 | ❌ 不需要 | `chrome.storage.local` 已在权限集内 |
| 弹窗内搜索历史 | ❌ 不需要 | 同上 |
| 弹窗内撤销站点权限 | ❌ 不需要 | 复用既有 `TL_DISABLE_SITE` → service worker 链路 |
| 弹窗内启用当前站点 | ❌ 不需要 | 复用既有 `chrome.permissions.request()`（`optional_host_permissions` 已在集内） |
| 弹窗内打开批量转换页 | ❌ 不需要 | `chrome.tabs.create` 无需权限 |
| 用侧边栏承载设置 | ❌ **刻意不引入** | `sidePanel` 是常驻权限，会改变隐私画像与 Web Store 审核风险（research.md D1 方案 C 已否决） |

> ⚠️ **MUST NOT** 声明 `sidePanel`、`tabs`、`clipboardWrite`、`downloads` 或任何其他权限。

### 1.4 版本号

| 项 | v0.2.0 | v0.3.0 |
|----|--------|---------|
| `version` | `0.2.0` | `0.3.0` |

**依据**：新增用户可见能力（弹窗内可完成全部设置）+ 移除一个用户可见入口 → MINOR 递增。

`package.json` 的 `version` MUST 同步为 `0.3.0`。

---

## 2. 产物路径变更

### 2.1 `vite.config.ts` 的变更

`pages` 模式**移除** `options` 入口：

```ts
rollupOptions: {
  input: {
    popup: 'src/popup/index.html',
    batch: 'src/batch/index.html',
    // options 入口删除
  },
},
```

### 2.2 `dist/` 布局（v0.3.0）

```
dist/
├── manifest.json                     ← public/manifest.json 原样拷贝
├── icons/icon-{16,32,48,128}.png     ← public/icons/ 原样拷贝
├── content.js                        ← IIFE，动态注册用
├── content.css                       ← 独立 CSS
├── src/
│   ├── background/service-worker.js  ← ESM
│   ├── popup/index.html              ← 工具栏弹窗（唯一配置入口）
│   └── batch/index.html              ← 批量转换页（维持独立页）
└── assets/                           ← hash 化的 JS/CSS
```

**变更点**：`dist/src/options/index.html` **不再产出**。

### 2.3 弹窗的样式产物

弹窗从「内联 `<style>` 块」改为「外部样式表」：

| 项 | v0.2.0 | v0.3.0 |
|----|--------|---------|
| 样式来源 | `src/popup/index.html` 内的 `<style>` 块 + React 内联 `style={{}}` | `src/popup/popup.css`（外部文件） |
| 产物 | 内联在 HTML 中 | `dist/assets/*.css`（hash 化） |
| 深色模式 | `index.html` 的 `@media` 块 | `popup.css` 的 `@media` 块 |

> **约束**：
> - 清单直接引用的路径 MUST NOT 含 hash → `action.default_popup` 仍指向 `src/popup/index.html`（CSS 由 HTML 内部 `<link>` 引用，不影响清单路径）。
> - `dist/` MUST NOT 包含 sourcemap。

---

## 3. 硬性构建约束

| # | 约束 | 原因 |
|---|------|------|
| 1 | **JMESPath 库 MUST NOT 进入 `dist/content.js`** | 内容脚本零第三方运行时依赖（20 MB 内存预算 / SC-005）。由「独立 HTML 入口」的构建隔离天然保证 |
| 2 | **JMESPath 库 MUST NOT 进入 `dist/src/background/service-worker.js`** | service worker 无需 JSON 查询能力 |
| 3 | JMESPath 库 MUST 仅出现在 `src/batch/**` 的产物依赖图中 | 最小化攻击面与包体 |
| 4 | **JMESPath 库 MUST NOT 进入 `dist/src/popup/*`** | 批量转换维持独立页；弹窗不加载 JMESPath → 弹窗首屏更快 |
| 5 | 清单直接引用的路径 MUST NOT 含 hash | 沿用既有契约 |
| 6 | `dist/` MUST NOT 包含 sourcemap | 包体积控制 |
| 7 | 内容脚本 MUST 保持 IIFE 单文件 | MV3 内容脚本不支持 ESM 导入 |

**校验方式**：

```bash
# 内容脚本、service worker 与弹窗中不得出现 JMESPath 的特征符号
grep -c 'jmespath\|JMESPath' dist/content.js                      # 期望 0
grep -c 'jmespath\|JMESPath' dist/src/background/service-worker.js # 期望 0
grep -rc 'jmespath\|JMESPath' dist/src/popup/                     # 期望 0
```

> ⚠️ **注意**：grep 的子串误报——库内部有 `evaluateProjectionItems` 等标识符。校验时用更精确的模式（如 `jmespath-community` 或包内的独特字面量）。

---

## 4. 包体积契约

| 指标 | 预算 | v0.2.0 实测 | v0.3.0 预期 |
|------|------|------------|-------------|
| `dist/` 总体积 | ≤ 1MB（SC-005） | ~350 KB | **略降**（移除整个设置页产物，但弹窗 CSS 增加） |
| 发布件 ZIP | ≤ 1MB | ~115 KB | ≈ 115 KB（基本持平） |
| 内容脚本体积 | MUST NOT 显著增长 | ~6 KB | **不变**（零改动） |
| JMESPath 库 | — | — | **不变**（仍在批量转换页） |

> **CI 断言**：`du -sk dist/` ≤ 1024 KB；`dist/content.js` 体积与 v0.2.0 持平（±5%）。

---

## 5. 运行时第三方依赖矩阵（v0.3.0）

| 上下文 | 第三方运行时依赖 |
|--------|-----------------|
| content script（`src/content/**`） | **0** |
| service worker（`src/background/**`） | **0** |
| 工具栏弹窗（`src/popup/**`） | React + ReactDOM |
| **批量转换页（`src/batch/**`）** | React + ReactDOM + **JMESPath** |
| ~~设置页（`src/options/**`）~~ | **已移除** |

> **决策**：JMESPath 只在批量转换页出现。它是一个约 21 KB gzip 的纯计算库，只在用户主动打开该页时加载——对弹窗的 100ms 预算与 20 MB 内存预算**零影响**。

---

## 6. 开放批量转换页的调用契约（不变）

```ts
// src/shared/batch-page.ts —— 本轮零改动
export const BATCH_PAGE_PATH = 'src/batch/index.html';

export function openBatchPage(): void {
  void chrome.tabs.create({ url: chrome.runtime.getURL(BATCH_PAGE_PATH) });
}
```

**约束**：

- MUST 用 `chrome.tabs.create`——MUST NOT 用 `window.open`。
- MUST NOT 引入 `sidePanel` 权限。
- 工具栏 popup 在新标签页打开后会销毁——这是**预期行为**（FR-010；用户已确认选项 C）。

---

## 7. 发布前清单（v0.3.0 增量项）

| # | 检查项 | 期望 |
|---|--------|------|
| 1 | `permissions` 声明 | 仍是 `["storage","activeTab","scripting"]`，**无 `sidePanel`** |
| 2 | `optional_host_permissions` | 仍是 `["*://*/*"]` |
| 3 | 安装时权限警告 | **无变化** |
| 4 | `options_ui` | **已移除** |
| 5 | `version` | `0.3.0`（`package.json` 与 `manifest.json` 一致） |
| 6 | `dist/` 体积 | ≤ 1MB |
| 7 | `dist/content.js` | 无 JMESPath、体积与 v0.2.0 持平 |
| 8 | `dist/src/popup/index.html` | 存在，且内部 `<link>` 指向 hash 化的 CSS |
| 9 | `dist/src/options/index.html` | **不存在** |
| 10 | `dist/src/batch/index.html` | 存在 |
| 11 | `CHANGELOG.md` | 记录 v0.3.0 的用户可见变更，**明确说明「设置能力未减少，只是搬到了弹窗」** |
