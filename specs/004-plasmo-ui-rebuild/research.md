# 研究文档：Plasmo 底座与全新界面重构

**功能分支**: `004-plasmo-ui-rebuild` | **日期**: 2026-12-20 | **规格**: [spec.md](./spec.md)

> **本文档的作用**（章程原则十一「先查现成方案」）：动手实现之前，先检索并确认是否存在可直接复用的现成方案，并记录检索结论与实测数据。每条决策给出「采纳什么 / 为什么不选另一种」。
>
> **检索分两路**：① 项目内已有实现（`src/`、`tests/`）——决定「什么能复用、什么必须重写」；② 外部现成方案（Plasmo 官方文档与源码、shadcn/ui v4 文档与 registry、Chromium 弹窗与同步源码）——决定「底座与组件怎么接」。

---

## R0. 项目内既有实现的复用盘点（决定工作量分布）

> 这一节是**本轮最重要的发现**：规格里有多条需求的实现难度被低估了。
> 全量盘点见下表；**「必须重写」的部分是本轮工作量的主体**。

### R0.1 纯逻辑层 `src/lib/`（100% 无 `chrome.*` / 无 DOM，可整体搬进 Plasmo 项目）

| 文件 | 可复用 | **必须新写** |
|------|--------|------------|
| `timestamp.ts` | `parseTimestamp` / `isWithinTimestampRange` / `extractCandidateText` / `MAX_TIMESTAMP_EPOCH_MS` —— **三种形态（10 位 / 13 位 / 10 位+小数）已全部支持**，识别规则一字不改（FR-053） | ① 「识别用户粘贴的是哪种形态」的函数（现有只返回归一化 `epochMs`，不返回形态）；② 「把当前时刻格式成该形态」的函数（FR-030/FR-031） |
| `timezone.ts` | `isValidTimezoneId` / `getTimezoneDisplayName` / `getUtcOffsetMinutes` / `getTimezoneCatalogItem` / 目录构建器 / 10 条 legacy 映射 / 419 条目录 / `Intl` 缓存策略 | **检索索引必须重写**（见 R0.2）；另需新增**洲分组**与 **Recent 分组**元数据 |
| `datetime-format.ts` | `formatUtcOffset` / `Intl` 配置（`'en-US'` + `numberingSystem:'latn'` + `calendar:'gregory'` + `hourCycle:'h23'`）/ AM-PM 手算 / per-timezone 缓存 | **`formatDateTime` / `formatZoneLine` 必须重写**（见 R0.3） |
| `format-catalog.ts` | ❌ 全部作废 | 固定 4 预设被「用户自维护的格式列表」取代（FR-018~FR-026） |
| `jmespath-batch.ts` | ✅ **100% 复用** | —（批量转换页解析规则 MUST NOT 变化，FR-055） |

### R0.2 【缺口 1】时区检索不支持多维关键词 —— FR-044 需要重写索引

现有 `searchTimezones` 只对一个预拼接的小写串做 `includes`：

```
searchText = [id, city, displayName, ...legacyIds].join(' ').toLowerCase()
```

`Asia/Shanghai` 的实际 `searchText` = `"asia/shanghai shanghai china standard time"`。实测结果：

| 查询 | 命中？ | 原因 |
|------|--------|------|
| `China` | ✅ | 命中 CLDR 长名「China Standard Time」 |
| `Beijing` | ❌ | 城市名由 IANA ID 末段推导 → 是 `Shanghai` 而非 `Beijing` |
| `CST` | ❌ | 只取了 CLDR **长**名，短名（本机 ICU 下是 `GMT+8`）从未采集 |
| `+8` / `+08:00` / `GMT+8` | ❌ | **UTC 偏移完全不在检索串里** |
| `shanghai` / `asia` | ✅ | id + city |

> **结论**：FR-044（「`China` / `Beijing` / `CST` / `+8` 均命中 `Asia/Shanghai`」）**当前实现 3/4 不满足**。
> 需要给目录补三个维度：
> 1. **国家 / 地区**（`Asia/Shanghai` → China，`America/New_York` → United States）—— 419 条时区的地区表需内置；
> 2. **时区缩写**（`CST` / `EST` / `PST`）—— 需采 CLDR `timeZoneName:'short'`，或内置缩写表；
> 3. **UTC 偏移文本**（`+0800` / `GMT+8` / `UTC+08:00` 三种写法都要能命中）—— `getUtcOffsetMinutes` 已能算出分钟数，缺的是文本形态。
>
> 另需新增 **洲分组**（FR-042 的「按洲分组」）：洲名可由 IANA ID 首段直接得出（`Asia` / `Europe` / `America` / `Africa` / `Pacific` / `Indian` / `Atlantic` / `Antarctica` / `Arctic` / `Etc`），零额外数据。

**决策 D1**：检索索引扩展采用「**每个目录条目预计算一个多维检索串**」的延续做法，而非倒排索引或 trie。
**理由**：419 条目录、单次线性扫描、实测首次检索 ≈66ms（含 65ms 目录构建）—— 100ms 预算下已有余量；倒排索引属为假想规模做的通用化，违反原则八。

### R0.3 【缺口 2】不存在任何格式串解析器 —— FR-018~FR-026 需要从零写引擎

现有 `formatDateTime` **不是**记号引擎，而是一个 `switch`：

```ts
case 'iso':  return `${year}-${month}-${day} ${pad2(hour)}:${minute}:${second}`;
case 'us':   return `${month}/${day}/${year} ${hour12}:${minute} ${meridiem}`;
case 'eu':   return `${day}/${month}/${year} ${pad2(hour)}:${minute}:${second}`;
case 'long': return `${year}年${month}月${day}日 ${pad2(hour)}:${minute}:${second}`;
```

`format-catalog.ts` 里的 `pattern` 字段（如 `YYYY-MM-DD HH:mm:ss`）**纯粹是文档，代码从不解析它**。

> **结论**：用户可编辑的格式串（FR-021 / FR-022 / FR-025）需要**一个真正的记号引擎**（格式化 + 解析两个方向）。
> 记号集沿用规格假设：`YYYY` `YY` `MM` `M` `DD` `D` `HH` `H` `mm` `m` `ss` `s` `SSS` `A` `a` `Z` `ZZ`（`YYYY-MM-DD HH:mm:ss` / `MM/DD/YYYY h:mm A` / `YYYY年MM月DD日 HH:mm:ss` 三种既有写法都必须在记号集内，否则既有用户习惯会断）。
> **两个方向都要**：
> - **格式化**：`epochMs + timezoneId + pattern → 文本`（FR-018 的预览、FR-036 的清单行）
> - **解析**：`文本 + pattern → epochMs`（FR-033 的「先按当前格式解析」）
> - **ISO 兜底解析**：FR-033 要求「当前格式失败后再按 ISO 解析」—— ISO 解析器**独立于**记号引擎，用 `Date.parse` + 严格校验（不接受 `Date.parse` 的宽松回退）。

**决策 D2**：记号引擎自研，**不引入 date-fns / dayjs / luxon**。
**理由**：
1. 规格假设已明确「沿用既有的记号体系，本轮不引入新的记号语法」—— 引入第三方库会带来**它自己的**记号语义（dayjs 的 `h`/`A` 与本项目一致但 `ZZ` 不同），等于引入第二种语义；
2. 自研引擎只需要 ~15 个记号，引入 dayjs（~7KB gzip）只为 15 个记号不划算；
3. 自研可精确控制「不依赖 `Intl` 的 locale 弹性行为」—— 现有实现刻意**手算 AM/PM**（避开 ICU 的 "in the afternoon" 与 `U+202F` vs `U+0020` 空格差异），第三方库未必保留这层防御。

### R0.4 【缺口 3】站点启用是「允许清单」，本轮要反转为「拒绝清单」

| 现有 | 本轮要求 |
|------|---------|
| `enabledSites: EnabledSite[]` —— **在列表里 = 已启用** | `disabledSite:<origin>` —— **在列表里 = 已关闭**（FR-011） |
| `addEnabledSite` / `removeEnabledSite` / `getEnabledSites` | 语义反转 |
| `site-permissions.ts`：`chrome.permissions.request({origins})` + `chrome.scripting.registerContentScripts()` **逐站点注册** | **不再请求也不再撤销任何主机权限**（D5） |
| `actions.ts`：`getSiteState` = 「记录存在 且 权限仍在」 | 「该 origin 在拒绝清单里？」 |
| `syncEnabledSitesWithPermissions()` —— 存储与权限双向对账 | **作废**（不再有逐站点权限可对账） |
| `chrome.permissions.contains()` 参与判定 | **不再参与判定**（判定只看拒绝清单） |

> **影响面**：`actions.ts`（217 行）与 `site-permissions.ts`（178 行）**大部分作废**，仅 `buildMatchPattern` / `deriveRegistrationId` 可复用（作为拒绝清单的键构造与 origin 反解）。
> 徽标语义也需反转：现在是「已启用 → 徽标 ON」，本轮是「未关闭 → 徽标 ON」。

### R0.5 【缺口 4】内容脚本必须适配 Plasmo 的文件约定，但 MUST 保持零 React 依赖

现状：`src/content/index.ts`（232 行编排）+ 7 个手写 DOM 模块 + `content.css`（138 行），以 **单文件 IIFE** 产出，`content.css` 通过 `import cssText from './content.css?inline'` 注入到**闭合 shadow root**（`mode: 'closed'`）内。

宿主隔离用 `setProperty('all','initial')` + 10 条 `!important`（`position:fixed`、`z-index:2147483647` 等），宿主挂在 `document.documentElement`（不是 `body`——`body` 可能被 transform/filter 困住 `position:fixed`）。

**决策 D3**：内容脚本**继续零 React / 零 UI 库**，但需要解决两个适配问题：

| 问题 | 方案 |
|------|------|
| Plasmo 的内容脚本入口是 `content.tsx` / `contents/*.tsx`（TSX 命名），且 Plasmo 产出的是**自己的** bundle 管线 | 内容脚本**保持 `.ts` 命名并显式排除 React**，或接受 Plasmo 的 TSX 约定但文件内**不 import React**。二者都需在实现阶段实测 Plasmo 对「非 React TS 入口」的处理 |
| **闭合 shadow root 内注入 Tailwind CSS** —— shadcn/ui 的样式是全局 utility class，注入进 shadow root 后需要重新生成一份 scope 内的 CSS | **本轮决定：内容脚本不引入 Tailwind/shadcn**。页面内浮层维持手写 CSS，只按 FR-052 把时区行改成完整格式。理由：shadow root 内的 Tailwind 产物需要独立构建与 scope 化，属「为假想场景做的通用化」（原则八）；页面内浮层本轮**只改一行文案格式**，不值得引入整套 CSS 管线 |

### R0.6 【缺口 5】测试基础设施不足以验证 shadcn/Radix 组件

现状：**没有 `@testing-library/react`**。3 个 React 组件测试（`duration-stepper` / `popup-search-history` / `popup-site-toggle`）全部手写 `createElement` + `react-dom/client` 的 `createRoot` + `act()`，断言打在 `container.innerHTML` / `querySelector` 上。

> **结论**：shadcn 组件大量基于 Radix，Radix 在 jsdom 下需要 `PointerEvent` / `ResizeObserver` / `matchMedia` / `DOMRect` 等 polyfill，否则交互测试无法运行。
> 同时，项目已有的**「业务规则外提到非 React 模块」**手法（`src/popup/timezone-actions.ts` 专为「无 React 测试库」而存在）**必须保留**——这是让 61 个既有断言继续可跑的关键。

**决策 D4**：本轮**新增** `@testing-library/react` + `@testing-library/user-event` + jsdom polyfill 装置；同时**继续**把可测的业务规则留在非 React 模块。

### R0.7 既有实现的其它可复用结论

| 结论 | 说明 |
|------|------|
| `Intl.DateTimeFormat` 实例**按 timezoneId 缓存** | ~48µs 构造 / ~3.8µs 热格式化；`formatZoneLine` MUST 复用而非重写，否则缓存策略丢失 |
| 非法时区 ID → **回退 `UTC`** 而非抛 `RangeError` | 记号引擎必须保留该防御 |
| 批量转换页的会话状态**只在 React 内存**，绝不进 `chrome.storage` / `localStorage` | 粘贴的 JSON 可能含 API 响应（FR-028） |
| 页面内浮层的**格式在创建时定格**、**时区清单是实时的** | `shouldRefreshOnChange()` 只认时区键；本轮 MUST 保持 |
| 弹窗的持久化变更**立即写 `chrome.storage`**，写后**回读** | 弹窗在「同一窗口内任何部件被激活」或「活动标签页改变」时即销毁（精确模型见 D7），任何延迟提交必然丢值（v0.3.0 D2 教训） |
| `onStorageChanged` 过滤 `areaName !== 'local'` | **必须扩展**为区域感知，否则 sync 变更收不到（FR-012） |
| 复制文本 = `dateTimeText + ' ' + offsetText + ' ' + timezoneId` | FR-052 改成完整格式后，**复制内容也随之改变**（需在契约中显式声明） |

---

## D1. 检索索引扩展：多维关键词 + 洲分组

### 采纳

在现有「每条目预计算一个检索串」的做法上**扩展**，不引入倒排索引：

```
searchText = [id, city, displayName, ...legacyIds,
              country,            // 新增：China / United States / ...
              shortName,          // 新增：CLDR short（GMT+8 / EST / ...）
              ...abbreviations,   // 新增：CST / EST / PST ...（静态表）
              ...offsetTexts]     // 新增：+0800 / GMT+8 / UTC+08:00
  .join(' ').toLowerCase()
```

洲分组由 IANA ID 首段直接得出（零额外数据）。

### 备选与否决理由

| 备选 | 否决理由 |
|------|---------|
| 倒排索引 / trie | 419 条目录、单次线性扫描、实测 66ms 已在 100ms 预算内 —— 属于为假想规模做的通用化（原则八） |
| 运行时调 `Intl.DateTimeFormat` 反查时区 | 419 × `Intl` 构造 ≈65ms，且无法给出国家 / 缩写 / 偏移的**文本**形态 |
| 只做子串匹配，不加维度 | 直接违反 FR-044（4 个关键词命中 3 个不中） |

---

## D2. 记号引擎自研，不引入 date-fns / dayjs / luxon

### 采纳

自研一个约 15 个记号的双向引擎（格式化 + 解析），记号集：

`YYYY` `YY` `MM` `M` `DD` `D` `HH` `H` `mm` `m` `ss` `s` `SSS` `A` `a` `Z` `ZZ`

两个方向：
- 格式化：`epochMs + timezoneId + pattern → text`
- 解析：`text + pattern → epochMs | null`（无时区信息的解析结果按**浏览器本地时区**理解 —— FR-033 / 澄清裁决）
- ISO 兜底解析：`Date.parse` + **严格校验**（不接受宽松回退）

**必须保持的三条既有防御**（来自 `datetime-format.ts` 的注释与实现）：
1. `Intl` 固定 `'en-US'` + `numberingSystem:'latn'` + `calendar:'gregory'` + `hourCycle:'h23'`
2. **AM/PM 手算**，不设 `dayPeriod` / `hour12` —— 避开 ICU 弹性日段与 `U+202F` 空格差异
3. 非法时区 ID → 回退 `UTC`

### 备选与否决理由

| 备选 | 否决理由 |
|------|---------|
| dayjs | 自带 CustomParseFormat 插件，~7KB gzip；且它的记号语义是**第二套**（`ZZ` 含义、`X`/`x` 扩展），与规格「沿用既有记号体系」冲突 |
| date-fns | 记号体系完全不同（`yyyy-MM-dd`），会强迫用户改写既有习惯 |
| luxon | 体量大（~70KB），且面向 i18n 场景，与「locale 无关 + 手算 AM/PM」的既有设计相反 |
| 复用 `Intl.DateTimeFormat` + `formatToParts` | `Intl` 无「按用户自定义记号串格式化」的能力；把记号映射到 `formatToParts` 仍是自研引擎，只是多一层间接 |

---

## D3. 页面内浮层不引入 Tailwind / shadcn

> ⚠️ **本决策已被 005 推翻**（2026-12-27，`005-brand-refresh`）：用户授权把浮层改用
> **React + shadcn/ui**，理由是「浮层与工具栏弹窗割裂成两个产品」。
> 本节保留为历史记录；现行做法见
> `specs/005-brand-refresh/contracts/overlay-ui.md` 与 `research.md` D4/D5/D6。

### 采纳

`src/content/**` 保持**零 React / 零 UI 库**，手写 CSS 留在闭合 shadow root 内。本轮只按 FR-052 把时区行改为完整格式（`(UTC+08:00) Asia/Shanghai - Beijing, Shanghai`），并同步更新复制文本。

### 备选与否决理由

| 备选 | 否决理由 |
|------|---------|
| 把 Tailwind 产物 scope 化后注入 shadow root | 需要独立构建 + scope 前缀处理，属「为假想场景做的通用化」（原则八）；页面内浮层本轮只改一行格式 |
| 把页面内浮层改造成 shadcn 组件 | 会把它从「零依赖的轻量注入物」变成「带 React 运行时」—— 直接违反「content script 零运行时依赖」的既有分层约束，且注入体积与内存开销显著上升 |
| 放弃 shadow root，改用普通 DOM | 会被宿主页面的 CSS 污染 —— 现有的 `all:initial` + 闭合 shadow root 是刻意的隔离设计，不可丢 |

---

## D4. 新增 `@testing-library/react`，同时保留「规则外提」手法

### 采纳

- 新增 `@testing-library/react` + `@testing-library/user-event` + 一套 jsdom polyfill（`PointerEvent` / `ResizeObserver` / `matchMedia` / `DOMRect`）
- **继续**把可测业务规则放在非 React 模块（新组件的 `*-actions.ts` 同构）
- 既有 19 个测试文件**全部保留**，仅按目录重排改 import 路径

### 备选与否决理由

| 备选 | 否决理由 |
|------|---------|
| 继续手写 `createElement` + `querySelector` | Radix 组件的 DOM 结构复杂且带 `data-state` / `aria-*` 语义断言，手写断言成本高且脆弱 |
| 引入 Playwright 做真实浏览器测试 | 需要下载浏览器二进制、CI 环境复杂；对「个人向扩展」是过度工程（原则四 / 原则八）—— 仅在 quickstart 里保留**手工**浏览器验证步骤 |
| 只测非 React 模块，组件不测 | shadcn 组件的交互正确性（行内确认、拖拽、复制反馈）正是本轮风险点，不测等于放弃验收 |

---

---

## D5. Plasmo 作为构建底座（用户指定的底座，非代理选型）

### 检索结论 —— Plasmo 0.90.5 的硬事实

| 事实 | 值 | 来源 |
|------|-----|------|
| 最新发布版 | **`plasmo@0.90.5`**（2025-05-17 发布，距今 19 个月） | [npm](https://www.npmjs.com/package/plasmo) |
| 有 v1.x 吗 | **没有**。`main` 分支虽有 2026 年的提交但未发布 | [cli/plasmo/package.json](https://github.com/PlasmoHQ/plasmo/blob/main/cli/plasmo/package.json) |
| `lab` dist-tag | **陈旧**（`0.65.4-lab.0`，比 latest 还旧）—— 文档里「用 lab 试实验版」目前是**降级陷阱** | [FAQ](https://docs.plasmo.com/framework/workflows/faq) |
| 打包器 | **Parcel 2.9.3**（**不是 Vite**） | 同上 |
| React 19 | **支持**（v0.90.0 起），有 `react19` 脚手架 | [v0.90.0 release](https://github.com/PlasmoHQ/plasmo/releases/tag/v0.90.0) |
| 自我描述 | **"alpha software"** | [README](https://github.com/PlasmoHQ/plasmo) |

### 关键配置事实（踩坑点）

| # | 事实 | 影响 |
|---|------|------|
| 1 | 清单配置字段是 **`manifest`**，**不是 `plasmo`** | `package.json.manifest` 才是清单覆写入口 |
| 2 | Plasmo 从 **`dependencies`**（不是 `devDependencies`）判断 UI 库 | 本项目 `react` 已在 `dependencies` ✓，但 MUST NOT 把它挪到 devDependencies（否则 `.tsx` 不被当 React CSUI 处理） |
| 3 | **`.ts` 内容脚本 = 不打包 React 运行时**；`.tsx` 才会 | **正好满足本项目「内容脚本零 React」的分层约束** |
|   ↳ ⚠️ **005 勘误**：**这条实测结论是错的** —— 2026-12-27 实测证明，Plasmo 按**导入图**决定打包内容：入口是 `.ts` 时，只要它 `import` 了 React，运行时**照样**被打包（实测 238 KB）。<br>但**「入口用 `.tsx`」这条路径被实测否决** —— Plasmo 会把 `.tsx` 内容脚本自动包装成 Content Script UI，`createRoot(document.documentElement)` 渲进**页面 DOM**。<br>→ 005 的裁决：**入口保持 `.ts`**，React 组件另放 `src/content/overlay/*.tsx`，手动 `createRoot(shadowRoot)`。 |
| 4 | 内容脚本的 `config` 是**构建期 AST 静态解析**，**不能运行时条件化** | 「匹配哪些站点」MUST 靠 `matches` / `exclude_matches` 的静态声明，或在脚本内做运行时判定 |
| 5 | `matches` 的默认值**已经是 `["<all_urls>"]`** | 「默认全站启用」与 Plasmo 默认行为**天然一致** |
| 6 | `chrome://` / Chrome 应用商店**本来就不会**被注入（`<all_urls>` 不含这些 scheme） | 无需 `exclude_matches` 排除浏览器内置页 |
| 7 | `permissions` 是 **并集**（Plasmo 自动 + 你的覆写） | `storage` 若引入 `@plasmohq/storage` 会被自动加上 |
| 8 | 构建产物目录是 **`build/chrome-mv3-prod/`**，不是 `dist/` | `scripts/package.mjs` MUST 替换为 `plasmo package` |
| 9 | 图标 MUST 放 **`assets/icon.png`**，Plasmo 自动生成 `gen-assets/icon{16,32,48,64,128}.plasmo.png` | `public/icons/` 整个作废 |
| 10 | Plasmo 的 tsconfig 基座是 `strict: false` + `moduleResolution: "node"` + `jsx: "preserve"` + `verbatimModuleSyntax: true` | 本项目的 `strict: true` MUST **显式覆盖**；`verbatimModuleSyntax` 意味着类型导入 MUST 用 `import type` |
| 11 | `postcss.config.js` MUST 是 **`.js` 而非 `.cjs`** | 否则被误当 JSON 解析失败 |

### 采纳

- 底座换 Plasmo 0.90.5，**版本精确锁定**（不跟 `latest`，不用 `lab`）
- 目录约定：`src/popup.tsx` / `src/background.ts` / `src/contents/*.ts` / `src/tabs/batch.tsx` / `src/style.css`
- 内容脚本保持 **`.ts`（非 `.tsx`）** → Plasmo 不为它打包 React 运行时，**本项目的「内容脚本零依赖」分层约束天然保住**
  > ⚠ **005 勘误（2026-12-27）**：上面这条的**理由**已被实测推翻 —— Plasmo 按**导入图**
  > 决定打包内容，`.ts` 入口只要 `import` 了 React，运行时**照样**被打包（实测 238 KB）。
  > **结论保留、理由更换**：入口仍保持 `.ts`，因为 `.tsx` 内容脚本会被 Plasmo 自动包装成
  > Content Script UI（`createRoot(document.documentElement)` 渲进**页面 DOM**）→
  > 005 裁决：React 组件另放 `src/content/overlay/*.tsx`，由入口手动
  > `createRoot(shadowRoot)`。详见 `specs/005-brand-refresh/research.md` D5。
- `matches` 显式声明为 `["http://*/*","https://*/*"]`（而非 Plasmo 默认的 `<all_urls>`，避免多声明 `file://` / `ftp://`）
- **运行时**判定（拒绝清单）放在**脚本内部**，而非 `matches` —— 因为 `matches` 是构建期静态的

### 备选与否决理由

| 备选 | 否决理由 |
|------|---------|
| Plasmo `main` 分支（未发布） | 未发布版本无法锁定，不可复现构建 |
| Plasmo `lab` tag | 版本比 latest 还旧 —— 是降级 |
| Plasmo `world: "MAIN"` 内容脚本 | MAIN world **失去全部 `chrome.*` API**（含存储）—— 本项目 MUST 读拒绝清单 |
| Plasmo 的 `@plasmohq/messaging` 替代 `chrome.runtime.sendMessage` | 既有消息协议（`TL_MESSAGES`）已工作且被测试覆盖；换框架属无收益的改写（原则八） |
| `@plasmohq/storage` 替代既有 `src/shared/storage.ts` | 它只是 `chrome.storage` 的薄封装；本项目的**规范化逻辑**（丢弃非法 ID、压紧 order、夹取时长、失效选择回退）是资产，换掉等于重写（原则十一：优先复用） |

---

## D6. Tailwind 版本：**锁 v3.4.x，不上 v4**

### 检索结论 —— 这是本次检索最关键的一条

| 事实 | 来源 |
|------|------|
| Plasmo 官方 Tailwind 快速上手**只文档化 Tailwind v3**（"if you would like to add TailwindCSS **v3** manually"） | [With TailwindCSS](https://docs.plasmo.com/quickstarts/with-tailwindcss) |
| 官方示例仓库锁 `tailwindcss@3.4.1` + `postcss@8.4.33` | [PlasmoHQ/examples → with-tailwindcss](https://github.com/PlasmoHQ/examples/tree/main/with-tailwindcss) |
| **Tailwind v4 在 Plasmo 0.90.5 上是坏的** —— Parcel 2.9.3 无法解析 `jiti` / `@tailwindcss/oxide` 里的 `node:` 前缀导入 | [PlasmoHQ/plasmo#1188](https://github.com/PlasmoHQ/plasmo/issues/1188)（开放中，38+ 👍，2025-12 / 2026-04 仍有活动） |
| 社区绕过办法是 `pnpm patch` 掉 `jiti` 与 `@tailwindcss/oxide` 的 `node:` 前缀 | [gist](https://gist.github.com/vantezzen/f799643aebbfd5522ce87bababb85c5d) |
| 上游修复 PR（升级 Parcel 到 2.13.2）**仍未合并**，`main` 仍锁 `@parcel/core@2.9.3` | [PR #1346](https://github.com/PlasmoHQ/plasmo/pull/1346) |
| `@tailwindcss/vite` 在 Plasmo 下**完全无关** —— Plasmo 用 Parcel，没有 Vite 插件 | 事实（Plasmo 依赖表无 Vite） |

### 采纳

**Tailwind v3.4.x** + `postcss` + `autoprefixer`，走 Plasmo 官方文档的接入方式：

```bash
pnpm add -D tailwindcss@3.4 postcss autoprefixer
npx tailwindcss init -p
```

```js
// postcss.config.js  ← 必须是 .js，不能是 .cjs
module.exports = { plugins: { tailwindcss: {}, autoprefixer: {} } }
```

```js
// tailwind.config.js
module.exports = {
  darkMode: "media",            // 见下方 D7 的深色模式决策
  content: ["./src/**/*.{ts,tsx}"],   // MUST 覆盖 src/components/ui/**
  prefix: "",                   // 弹窗不挂到宿主页面上，无需 prefix
  theme: { extend: {} },
  plugins: [require("tailwindcss-animate")],
}
```

**连带影响**（必须一起改，否则构建直接失败）：

| 项 | v4 写法（**作废**） | v3 写法（**采纳**） |
|---|---|---|
| 样式入口 | `@import "tailwindcss"` | `@tailwind base; @tailwind components; @tailwind utilities;` |
| 令牌定义位置 | CSS 里的 `@theme inline` | `tailwind.config.js` 的 `theme.extend.colors` + CSS 里的 `:root` / `.dark` |
| 深色变体 | `@custom-variant dark (&:is(.dark *))` | `darkMode: "media"` 或 `"class"`（config 里配） |
| 动画包 | `tw-animate-css` | **`tailwindcss-animate`**（v3 对应物） |
| `tailwind-merge` | `3.x`（认识 v4 类名） | **`2.x`**（v3 时代的 shadcn 锁定版；v3 的 merge 行为与 v3 类名匹配） |
| shadcn CLI | `shadcn@latest`（默认 v4） | **`shadcn@2.x`**（v3 流程）或手写 `components.json` |

### 备选与否决理由

| 备选 | 否决理由 |
|------|---------|
| **Tailwind v4 + pnpm patch 绕过 #1188** | 补丁两个传递依赖（`jiti` / `@tailwindcss/oxide`）的 `node:` 前缀 → 上游一升级就可能失效；构建不可复现。shadcn/ui 对 v3 **完全支持**（v3 才是它长期主力的路径），v4 带来的 CSS-first 配置对本项目**没有刚需** —— 原则四/原则八：不为「更新的版本号」付维护代价 |
| Plasmo `main` 分支（已含 Parcel 2.13.2 修复） | 未发布，不可锁定；构建不可复现 |
| 放弃 shadcn/ui 改用 Plasmo 官方示例的 DaisyUI | 违反用户总体原则 3「样式使用 shadcn/ui」 |
| 保留 Vite 作为构建底座，Plasmo 只做壳 | 违反用户总体原则 1「底层改为使用 plasmo 框架实现」 |

---

---

## D7. 弹窗的物理约束（以 Chromium 源码为准，非民间传说）

### 检索结论 —— 尺寸硬上限

| 事实 | 值 | 来源 |
|------|-----|------|
| 弹窗尺寸**硬上限** | **800 × 600 px**（下限 25×25） | Chromium 源码 [`extension_popup_types.h`](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/browser/ui/extensions/extension_popup_types.h)：`kExtensionPopupMaxSize = {800, 600}` |
| 还有两个额外夹紧 | ① **可用屏幕空间**（小屏 / 高缩放时更小）② **浏览器缩放**（800×600 是设备无关像素） | `ExtensionPopup::GetMaxBounds()` |
| 尺寸是**内容驱动**的 | 弹窗由渲染器的 preferred content size 自动撑开；**没有设置尺寸的 API**，`window.resizeBy()` 无效 | `ExtensionViewViews::Init()` → `EnableSizingFromWebContents(...)` |

> **推论**：弹窗尺寸是内容的函数。列表变长 → 弹窗变高 → 到 600px 后出现滚动条。

### 检索结论 —— 「超过 600px 会把弹窗撑成 800px 宽」是真的，且**已被上游修复**

| 事实 | 说明 |
|------|------|
| Chromium issue **541684116** | 内容高 650px 时，弹窗被布局成约 **800×600**，内容仍是 316px 宽，右侧一大片空白 |
| 根因 | CL 7882031 / 4b81a1c 把自动撑开从「intrinsic minimum width」改成了根文档的 **`ScrollWidth()`** → 滚动条出现后 `ScrollWidth()` 反馈放大 → 跑飞到 800px 上限 |
| A/B 阈值 | 文档滚动高度**正好 600px** 保持正确宽度；**601px 及以上** → 撑成 800px |
| 状态 | **已修复**：CL **8193785**「Fix autosize growth with overlay scrollbars」，`Fixed: 541684116`，落入 `main`（cr-1674637） |
| 残留影响 | Chrome **151.x** 的部分构建仍受影响（151 之前/之后的固定版正常） |

> **规避方式不变**：让**文档**滚动高度 ≤ 600px，滚动交给**内层容器**。

### 检索结论 —— 关闭模型（**不是**「失焦即销毁」）

Chromium 源码 `ExtensionPopup::OnWidgetTreeActivated()`：

```cpp
  // Close the popup on the activation of any widget in the anchor widget tree
  if (active_widget != GetWidget()) { ... CloseUnlessBlockedByInspectionOrJSDialog(); }
  ...
  set_close_on_deactivate(false);
```

| 事件 | 弹窗关闭？ |
|------|-----------|
| 点击**同一浏览器窗口**内的其它部件（页面 / 地址栏 / 标签栏） | ✅ 关闭 |
| 切到**另一个应用 / 另一个浏览器窗口** | ❌ **不关闭**（`close_on_deactivate(false)` 是刻意设计） |
| 点击**弹窗内部**（含 `document.body` 里的 portal） | ❌ 不关闭 |
| 切换同一窗口的**其它标签页** | ✅ 关闭（`OnTabStripModelChanged` → `active_tab_changed()`） |
| `Escape` | ✅ 关闭（**除非页面 `preventDefault()` 了 Escape**） |
| `chrome.tabs.create()`（默认 `active: true`） | ✅ 关闭，**且 JS 上下文被销毁，回调永不触发** |
| DevTools 打开 / 有 JS 对话框 | ❌ 不关闭（有意阻塞） |

> ⚠️ **对 v0.3.0 教训的修正**：章程里的「弹窗失焦即销毁 → MUST NOT 依赖 blur 提交」这条**依然正确**
> （切标签页 / 点页面都会销毁上下文），但**机制不是 blur**。精确表述应是「**同一窗口内任何部件被激活，
> 或活动标签页改变，弹窗即销毁**」。

### 检索结论 —— 原生 `<select>` 的传说**对 Chrome 是过时的**

| 事实 | 说明 |
|------|------|
| 历史上确实是 bug | Chromium issue **40330897**（crbug 28110），2009/2010 已修 |
| 现代代码路径 | `ExtensionPopup::OnWidgetTreeActivated` 里 `SecurityDialogTracker::IsWidgetOrDescendantOf(active_widget, GetWidget())` → **弹窗的子 widget 被豁免** → 原生 select 下拉不会关弹窗 |
| **Firefox 才是真坏的** | MUI Base UI #3546、Radix #2754、Firefox bug 1627197 |
| macOS 残留坑 | **自动填充 / 自动补全**下拉不在弹窗的 widget 树里 → 仍会关弹窗（SO 37207533）；`<input type="file">` 的系统对话框同理 |

> **但 Radix `Select` 有一个真实的、popup 特有的坑**（比原生 select 严重）：
> Radix `Select` **永远**包 `RemoveScroll`（**没有** `modal={false}` 逃生口），
> `react-remove-scroll-bar` 会往 `body` 上注入：
> ```css
> body { overflow: hidden !important; margin-right: 15px !important; position: relative !important; }
> ```
> 后果：① 若 `body` 是滚动容器，**列表会冻结**；② `margin-right: 15px` **放大文档 `scrollWidth`** →
> 正是 541684116 那个「撑成 800px」的触发输入；③ `react-remove-scroll` 的 SideCar 会**拦截滚动事件**。
>
> **Radix `Popover` 默认 `modal = false` → 不带 `RemoveScroll`、不改 `body`** —— 这才是 popup 里该用的原语。

### 检索结论 —— 浮层定位与限高

| 事实 | 说明 |
|------|------|
| `avoidCollisions` 在弹窗里**工作正常** | Radix 的定位引擎用 `window.innerWidth/innerHeight` —— 在弹窗里**弹窗自身就是视口**（400×600）→ 默认 `collisionBoundary`（视口）恰好正确 |
| 剩余空间有 CSS 变量 | `--radix-popover-content-available-height` / `--radix-select-content-available-width` 等 |
| 限高写法 | `max-height: var(--radix-popover-content-available-height); overflow-y: auto;` |
| `position: fixed` 在弹窗里正常 | 视口就是弹窗视口；但 `html`/`body` 上**不得**有 `transform` / `filter` / `backdrop-filter` / `will-change` / `contain` / `perspective` —— 它们会成为 fixed 的包含块，打破 popper 的计算 |

### 检索结论 —— 其它硬事实

| 事实 | 说明 |
|------|------|
| **剪贴板** | `chrome-extension://` 是**注册的安全 scheme**（`chrome_content_client.cc`）→ `navigator.clipboard.writeText()` 可用；但**要求文档处于聚焦状态**（扩展弹窗**不在** focus 豁免名单里）。Chrome 因历史兼容**允许无 `clipboardWrite` 权限的写入**（Chrome 团队在 w3c/clipboard-apis#51 的原话：「Chrome's extensions can write without any permissions」），但那是**兼容行为而非承诺** → 复制按钮是用户手势，正常可用；若要保险则声明 `clipboardWrite`（代价：多一条安装警告「修改你复制的剪贴板内容」） |
| **`tabs.query`** | `currentWindow: true` = **弹窗打开时所在的那个窗口**。`tab.url` 需要 `activeTab`（点图标即授予）或 `tabs` 或匹配的主机权限；**都没有时该属性是 `undefined`（静默失败，不抛错）** |
| **时序** | `tabs.query` 是异步的；**弹窗若在回调前销毁，回调永不触发**。MUST 在弹窗打开时**立即**读标签页，不要等其它慢 Promise |
| **autofocus 不可靠** | 弹窗的 WebContents 在 `ShowBubble()` 之后才获得焦点，而 autofocus 在文档解析期应用 → MUST 用 `useEffect` 里 `ref.current.focus()` 主动聚焦 |
| **IME** | macOS/Windows 正常；**Linux/Wayland 上坏**（Chromium issue 452830034，Chrome 自己的气泡在 155 才修） |
| **深色模式** | `prefers-color-scheme` 在弹窗里可用；**Chrome 136 起跟随 Chrome 的「外观」设置**（外观=系统 → 跟随系统；外观=深/浅 → 跟随 Chrome）。`theme-color` meta 在弹窗里是 **no-op**；`color-scheme: light dark` 有效 |
| **Escape** | 未被 `preventDefault()` 时关闭弹窗。Radix 的 `DismissableLayer` 会**先**消费 Escape（Chromium 刻意从 `DialogClientView` 摘掉 Escape 加速键就是为此）→ 浮层优先、弹窗其次 |

### 决策

**D7a｜弹窗尺寸锚定在 `html`，滚动交给内层容器**

```css
html, body { margin: 0; padding: 0; box-sizing: border-box; }
html { width: 400px; }                      /* 宽度必须挂在 html —— 见下方理由 */
body {
  max-height: 560px;                        /* 留 40px 余量（上限 600，含窗口边框） */
  display: flex; flex-direction: column;
  overflow: hidden;                         /* body 不是滚动容器 */
}
.tl-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; }  /* 唯一滚动容器 */
```

> **宽度为什么必须挂 `html`**：弹窗的初始包含块（ICB）是 `html` 的宽度。挂 `body` 而 `html` 保持 `auto` 时，
> ICB = 视口 = 由内容反推出来的宽度 → **循环依赖**，布局不可控；`position: fixed` 与 `vw` 也会解析到错误的基准。
> 任何后代若有不换行的长串 / 超尺寸图片 / `min-width`，都会把弹窗撑过 400px —— **时区完整格式**必须能单行放下。

**D7b｜下拉用 Popover + Command，理由不是「原生 select 会关弹窗」而是「Radix Select 会改 body」**

原生 `<select>` 在 Chrome 里其实是安全的（2009/2010 已修）。真正的坑是 **Radix `Select` 强制 `RemoveScroll`**：
它往 `body` 注入 `overflow:hidden !important` + `margin-right:15px !important` —— 既会冻结列表滚动，
又放大文档 `scrollWidth`（触发 541684116 的 800px 回归），还会拦截滚动事件。
`Popover`（`modal={false}`）无 `RemoveScroll`、不改 `body`，且**本来就需要**我们做搜索（Radix `Select` 不可搜索）。

**D7c｜下拉限高用 Radix 的可用高度变量**

```css
.tl-dropdown-content {
  max-height: var(--radix-popover-content-available-height);
  overflow-y: auto;
}
```

配合 `side="top"`（向上弹出）+ `avoidCollisions`，下拉既不溢出弹窗边界，也不把弹窗撑到 600px 以上。

**D7d｜`body` 与 `html` MUST NOT 带 `transform` / `filter` / `backdrop-filter` / `will-change` / `contain` / `perspective`**

它们会成为 `position: fixed` 的包含块，打破 Radix popper 的定位计算。

**D7e｜复制依赖用户手势，不新增 `clipboardWrite` 权限**

复制按钮是用户手势，Chrome 的兼容行为允许无权限写入；`clipboardWrite` 会新增一条安装警告，
与「权限最小化」相悖。**实现阶段 MUST 实测验证**；若失败再按章程原则九单独确认是否加权限。

**D7f｜`chrome.tabs.create` MUST 用 `active: false`，或改由 service worker 发起**

默认 `active: true` 会激活新标签页 → 弹窗关闭 → JS 上下文销毁 → 回调永不触发。

**D7g｜深色模式用 `darkMode: "media"`（Tailwind v3）**

`prefers-color-scheme` 在弹窗里跟随 Chrome 外观设置 → 正是「跟随系统」的期望行为，且**零 JS**。

**D7h｜输入框聚焦 MUST 主动调用 `focus()`**

`autofocus` 在弹窗里不可靠（WebContents 在文档解析完成后才获得焦点）。

---

---

## D8. shadcn/ui 在 Plasmo + Tailwind v3 下的落地

### 采纳

shadcn/ui 组件**源码入仓**（`src/components/ui/`），不是运行时依赖。三个配置件：

```jsonc
// components.json  —— shadcn v3 流程（CLI 2.x）
{
  "$schema": "https://ui.shadcn.com/schema.json",
  "style": "new-york",
  "rsc": false,                        // Plasmo 无 RSC
  "tsx": true,
  "tailwind": {
    "config": "tailwind.config.js",
    "css": "src/style.css",
    "baseColor": "slate",
    "cssVariables": true
  },
  "aliases": {
    "components": "@/components",
    "utils": "@/lib/utils",
    "ui": "@/components/ui",
    "lib": "@/lib",
    "hooks": "@/lib/hooks"
  }
}
```

```ts
// src/lib/utils.ts
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
```

```jsonc
// tsconfig.json —— extends Plasmo 基座，但覆盖 strict
{
  "extends": "plasmo/templates/tsconfig.base",
  "include": [".plasmo/index.d.ts", "./**/*.ts", "./**/*.tsx"],
  "compilerOptions": {
    "baseUrl": ".",
    "strict": true,                    // MUST 覆盖 Plasmo 基座的 false
    "paths": { "~*": ["./src/*"], "@/*": ["./src/*"] }
  }
}
```

### 关键约束

| # | 约束 | 原因 |
|---|------|------|
| 1 | `@/*` 路径别名 MUST 在跑 `shadcn init` **之前**就存在于 `tsconfig.json` | 否则 CLI 解析不到 `cn()` 会失败 |
| 2 | Radix MUST 用**各个 `@radix-ui/react-*` 包**（`react-switch` / `react-slider` / `react-popover` / `react-toggle-group` / `react-tooltip` / `react-label` / `react-slot`），MUST NOT 用新版统一包 `radix-ui` | shadcn v3 流程的组件源码 import 的是**各个包**；统一包是 v4 时代产物，与 v3 组件源码不匹配 |
| 3 | `tailwind-merge` MUST 用 **2.x** | v3 时代的 shadcn 锁定版；3.x 认识 v4 类名，对 v3 的 merge 行为不同 |
| 4 | 动画 MUST 用 `tailwindcss-animate`（v3 对应物），MUST NOT 用 `tw-animate-css` | 同上 |
| 5 | Tailwind `content` glob MUST 覆盖 `src/components/ui/**` | 否则生成的组件类会被 purge 掉 |
| 6 | `darkMode` MUST 用 `'media'`，深色令牌放 `@media (prefers-color-scheme: dark)` | 弹窗的 `prefers-color-scheme` 跟随 Chrome 外观设置（research.md D7）→ 零 JS，且不受扩展 CSP 的内联脚本限制。**这是对 shadcn v3 默认 `class` 策略的刻意偏离** |
| 7 | `postcss.config.js` MUST 是 **`.js`**，MUST NOT 是 `.cjs` | 否则被误当 JSON 解析失败 |
| 8 | shadcn CLI MUST 用 **2.x**（v3 流程），MUST NOT 用 `shadcn@latest` | 最新 CLI 默认 v4 + `tw-animate-css` —— 与 Plasmo 不兼容（D6） |
| 9 | 组件源码 MUST 只被 `src/components/**` 与 `src/tabs/**` 引用，MUST NOT 被内容脚本引用 | 内容脚本零 UI 库（D14） |

### 检索方法说明

> 本节的结论**来自实跑**：在临时目录搭了一个 Vite + React 19 + Tailwind v4 工程，
> 跑 `npx shadcn@latest init -b radix -p nova -y` 与 `shadcn add`（16 个组件），
> 逐个检查产出的源码与 **production build 的真实体积**，而不是只读文档。

### 关键发现：registry 已经变成「4 bases × 8 styles」，`new-york` 已冻结

| 项 | 现状 |
|----|------|
| `components.json` 的 `style` | 不再是 `new-york`；现在是 `radix-{vega,nova,maia,lyra,mira,luma,sera,rhea}` / `base-*` / `aria-*` / `ui-sdk-*` 四族 |
| legacy `new-york` | **仍存在但已冻结**；它是**唯一**面向 Tailwind v3 的风格（HSL 令牌三元组 + `@tailwind base/components/utilities` + `clsx`+`tailwind-merge` + `@plugin "tailwindcss-animate"`） |
| `cn()` | 新 bases 用新包 **`cn@0.5.2`**（`export { cn } from "cn"`，编译期合并表）；legacy `new-york` 仍用 `twMerge(clsx(...))` |
| 独立的 `combobox` 组件 | 存在于新 bases，但 `radix-*` 风格下它包的是 **Base UI**（`@base-ui/react`），**不是 Radix**（Radix 没有 combobox 原语） |
| CLI 能否 init Plasmo | ❌ **不能** —— `shadcn init` 报 *"We could not detect a supported framework"*，Plasmo 不在 CLI 的模板清单里。**必须手工写 `components.json`**（社区通行做法） |

> **这反而印证了 D6 的选择**：我们因为 Plasmo 锁了 Tailwind v3，而 legacy `new-york`
> 正是**唯一**为 Tailwind v3 准备好的风格 —— 两条约束恰好对齐，不需要任何妥协。
> 代价是该风格已冻结（新组件不再有 v3 版本），少数缺失组件（如 `input-group`）
> 需要手写 —— 它们本身很简单（纯 div + Input）。

### 实测体积（production build，React 19 + 本项目所需的 16 个组件）

| 构建 | JS raw | JS gzip | CSS raw | CSS gzip |
|------|--------|---------|---------|---------|
| React 19 + react-dom 裸装 | 218.55 kB | 68.19 kB | — | — |
| + `switch`（单个 Radix 组件） | 259.26 kB | 84.04 kB | — | — |
| **16 个组件，不含 `combobox`** | **415.03 kB** | **132.33 kB** | **72.32 kB** | **11.87 kB** |
| 16 个组件，**含** `combobox`（Base UI） | 532.43 kB | 172.56 kB | 67.36 kB | 11.07 kB |

| 结论 | 数字 |
|------|------|
| Radix + cmdk + shadcn 组件，相对裸 React 的增量 | **+196 kB raw / +64 kB gzip** |
| **Base UI 的 `combobox` 单独代价** | **+117 kB raw / +40 kB gzip** → **跳过，用 Popover + Command** |
| 去掉 Geist 字体包（5 个 woff2 子集） | **省 76 kB** → 用系统字体栈 |
| 弹窗总载荷预估 | **约 180–220 kB gzip**（含 React + 全部组件 + CSS） |

### `radix-ui` 统一包 vs 各个 `@radix-ui/react-*` 包 —— **体积无差异**

A/B 实测：

```
import { Switch as SwitchPrimitive } from "radix-ui"   → 259.26 kB / 84.04 kB gzip
import * as SwitchPrimitive from "radix-ui/switch"     → 259.24 kB / 84.03 kB gzip
```

**完全一致** —— `radix-ui@1.9.1` 声明了 `"sideEffects": false`，Parcel / Rollup / esbuild
都能把根 barrel 里未用到的 61 个原语摇掉。

> ⚠️ **修正 D16 的表述**：选**各个包**的理由**不是体积**，而是 **shadcn `new-york` 组件源码的
> import 路径就是 `@radix-ui/react-switch` 等**。统一包是 v4 时代 `radix-*` 风格的产物。
> 体积上两者等价，选哪个都不影响包体。

### 其它实测结论

| # | 结论 |
|---|------|
| 1 | **CSP 安全**：对 `radix-ui` / `cmdk` / `lucide-react` / `cn` 的 dist 全量 grep `new Function` / `eval(` → **零命中**。`cn` 是表驱动的合并引擎，不做代码生成。扩展页 CSP 是 `script-src 'self'; object-src 'self'`；`style-src` **不受限**，所以 Radix Popper 用内联 `transform` 定位没问题 |
| 2 | **`shadcn` npm 包 MUST 保持 devDependency** —— 它是 Node CLI（依赖 `execa` / `open` / `ora` / `zod` / `ts-morph` / `@babel/*`），绝不能进扩展 bundle。v3 流程下**连 `shadcn/tailwind.css` 都不需要**（那是 v4 的 `@import`） |
| 3 | **shadcn 没有可排序列表组件** —— 只能用 pointer events 自研（D8） |
| 4 | **Plasmo#1193**（shadcn Select 在 Firefox 构建下失效）→ 本项目仅支持 Chromium，**无影响** |
| 5 | **`shadcn` 没有 `new-york` 风格的 `input-group`** → 需手写（纯 div + Input，无第三方依赖） |
| 6 | **Dark mode 在扩展里无 CSP 障碍** —— 纯 CSS + `matchMedia`，无 `eval`、无远程资源、无清单变更。唯一注意点：`localStorage` 在 `chrome-extension://` 上按 origin 隔离可用 |

### 已规避的经典坑

| 坑 | 本轮状态 |
|----|---------|
| **CSUI 的 CSS 变量失效**（页面 `:root` 覆盖 shadow root 内的 `:root`） | ✅ **不适用** —— 内容脚本不用 Tailwind/shadcn，手写 CSS 维持既有隔离（D3） |
| **Radix portal 渲染到 `document.body` 逃出 shadow root** | ✅ **不适用** —— 同上 |
| **Radix `Select` 的 `RemoveScroll` 改 `body`** | ✅ 已规避 —— 全部下拉用 `Popover`（D7b） |
| **Tailwind v4 与 Plasmo 不兼容** | ✅ 已规避 —— 锁 v3（D6） |
| **`html`/`body` 上的 `transform`/`filter` 破坏 `position: fixed`** | ⚠️ 已在契约 §1.2 约束 7 明确禁止 |
| **Radix 组件在 jsdom 下缺 `PointerEvent` / `ResizeObserver` / `matchMedia`** | ⚠️ 已在计划里新增 polyfill 装置（D12） |

---

## D9. 权限画像与安装警告

### 变更总览

| 项 | v0.3.0 | v0.4.0 | 方向 |
|----|--------|--------|------|
| `permissions` | `["storage","activeTab","scripting"]` | **`["storage"]`** | ➖ **减少 2 项** |
| `optional_host_permissions` | `["*://*/*"]` | 🗑️ 删除 | ➖ 减少 |
| `host_permissions` | — | **`["http://*/*","https://*/*"]`** | ⬆️ **增加** |
| `content_scripts` | （运行时动态注册） | **声明式静态** | ➖ 简化 |

### 为什么 `activeTab` 与 `scripting` 可以移除

| 权限 | v0.3.0 用途 | v0.4.0 |
|------|--------------|--------|
| `scripting` | `registerContentScripts()` 逐站点注册 + `executeScript()` 注入 | **不再需要** —— 内容脚本由清单声明式注入 |
| `activeTab` | 点图标时临时取得当前标签页主机访问以读 `tab.url` | **不再需要** —— `host_permissions` 已覆盖 `http`/`https` 标签页，`tab.url` 直接可读 |

> ⚠️ **例外**：弹窗仍会出现在 `chrome://` 等**不匹配** `host_permissions` 的标签页上。此时 `tab.url`
> **不可读**（属性为 `undefined`，**不抛错** —— 这是静默失败模式）。MUST 显示「本站点不支持站点开关」，
> MUST NOT 为此保留 `activeTab`（那会牺牲最小权限原则）。

### 安装警告

| 场景 | 用户看到的提示 |
|------|--------------|
| v0.3.0 安装 | 无全站警告（用户逐站点授权时才出现该站点的确认气泡） |
| **v0.4.0 安装** | **「读取和更改您在所有网站上的所有数据」**（Read and change all your data on all websites） |

> ⚠️ **这条提示是「默认全局启用」的必然代价，不是可选实现细节**。三个方案只能选其一：

| 方案 | 能否「无需用户操作即生效」 | 代价 |
|------|--------------------------|------|
| `activeTab` + `executeScript` | ❌ 只能用户手势后执行 | 无法默认启用 |
| `optional_host_permissions` + 逐站点注册 | ❌ 每站点都要先授权 | 与需求 2 冲突 |
| **声明式 `host_permissions` + 声明式 `content_scripts`** | ✅ **访问即注入** | **安装时出现全站访问警告** |

### 其它要点

| # | 结论 |
|---|------|
| 1 | `host_permissions` 用 `["http://*/*","https://*/*"]` 而非 `"<all_urls>"` —— 后者会多声明 `file://` / `ftp://`，扩大权限面且增加商店审核负担 |
| 2 | `content_scripts.matches` MUST 与 `host_permissions` **保持一致** —— 不一致会产生「有权限但没注入」或「注入了但没权限」的错配 |
| 3 | `chrome://` / Chrome 应用商店 / PDF 查看器**本来就不会**被注入（`<all_urls>` 不含这些 scheme），MUST NOT 额外配 `exclude_matches` |
| 4 | `run_at: "document_idle"` 与 v0.3.0 的动态注册一致，避免行为回归 |
| 5 | `content_scripts` MUST 同时声明 `js` 与 `css` —— `executeScript` 没有 CSS 通道，声明式路径同样要单独声明 |
| 6 | `chrome.storage.sync` **由已有的 `storage` 权限覆盖**，MUST NOT 新增权限 |
| 7 | 商店列表 MUST 在描述里解释「默认在所有网站生效 + 可按站点关停」（审核与用户知情） |
| 8 | 扩展详情页 MUST 有权限用途说明 —— 章程附加约束「权限」的要求 |

### 已确认（2026-12-20）

> **全站访问权限已由用户单独批准**（章程原则九：权限声明的增删 MUST 单独确认）。
> 实现阶段仍 MUST 在 `quickstart.md` §2.1 走一遍专项验证，确认实际安装提示与预期一致；
> 不一致时 MUST 停下并向用户报告。

---

---

## D10. 残余风险与应对

| # | 风险 | 影响 | 应对 |
|---|------|------|------|
| R1 | **Plasmo 是 alpha 软件** —— 自述如此；latest 0.90.5 已 19 个月未发，`main` 未发布，Parcel 锁在 2.9.3 | 构建链可能随时失效 | **精确锁 0.90.5**；把产出的 `build/chrome-mv3-prod/manifest.json` 纳入版本控制做 diff；准备回退到自建 Vite 的应急路径 |
| R2 | **Tailwind v4 与 Plasmo 不兼容** | 未来想升 v4 时会撞上 #1188 | 锁 v3；已记录绕过方案（patch `jiti` / `@tailwindcss/oxide`）作为未来升级的备选 |
| R3 | **shadcn CLI 与 Plasmo 无官方集成文档** | 组件源码需手工适配 | `components.json` 手工写（社区通行做法）；组件源码入仓后**不再依赖 CLI**，升级成本一次性 |
| R4 | **弹窗尺寸回归**（Chrome 151.x 上内容 >600px → 撑成 800px 宽） | 界面崩坏 | 文档滚动高度 MUST ≤ 600px + 内层滚动容器（契约约束 3/5）；**实现后必须在 Chrome 151 上实测** |
| R5 | **复制依赖 Chrome 的历史兼容行为**（无 `clipboardWrite` 也能写） | 未来 Chrome 可能收紧 | 复制是用户手势 → 当前安全；契约约束 62 要求**实现阶段实测验证**；若失败则按章程原则九单独确认加权限 |
| R6 | **Linux/Wayland 上弹窗内 IME 失效**（Chromium issue 452830034） | Linux 用户无法用输入法搜索时区 | Chromium 自身 bug（Chrome 自己的气泡在 155 才修），无法自行修复；接受该风险并在 CHANGELOG 注明 |
| R7 | **`tabs.query` 的异步回调可能在弹窗销毁后永不触发** | 站点开关状态不更新 | 契约约束 60：弹窗打开时**立即**读标签页，不要等其它 Promise |
| R8 | **全站访问权限未获用户点头** | 阻塞发布 | 章程原则九要求单独确认；`quickstart.md` §2.1 有专项验证步骤 |
| R9 | **记号引擎自研**存在边界情况（非法记号、闰秒、时区 DST 边界） | 格式渲染出错 | 记号集限定在 15 个；未知记号 MUST 明确报错（MUST NOT 静默丢弃）；MUST NOT 引入时区换算逻辑（沿用 `Intl`） |
| R10 | **检索索引扩展依赖国家 / 缩写 / 偏移的静态数据** | 数据维护成本、覆盖不全 | 419 条时区的地区表与缩写表需要维护；先用「可从 IANA ID 推导 + 缩写静态表」的最小集，实测命中率后再补 |

---

## D11. 同步与权限的复核结论

| 结论 | 来源 | 状态 |
|------|------|------|
| `chrome.storage.sync` 单项上限 8,192 B / 总计 102,400 B / 最多 512 项 / 每分钟 120 写 / 每小时 1,800 写 | Chrome `storage.json` + `chrome.storage` API 参考 | ✅ 已写入 `contracts/storage-sync.md` §5 |
| 冲突是 **per-key 独立**；同一 key 冲突时**服务器的值无条件获胜**（含删除），不做合并、不触发冲突事件 | Chromium `syncable_service_based_bridge.cc` 的 `ResolveConflict` → `kUseRemote` | ✅ 同上；**「最后」由服务器提交顺序决定，不是设备时钟**（D12-c） |
| 「最后」由**同步服务接受的顺序**决定，非墙钟时间 | 同上 | ✅ 同上 |
| 同步是**尽力而为**：跨设备收敛**不保证即时** | 同上 | ✅ 契约要求用 `chrome.storage.onChanged` 感知，不假定即时收敛。源码未给任何延迟 SLA，实测预期「秒级到数分钟」，**不具契约性**（D12） |
| `storage` 权限**已覆盖** `chrome.storage.sync` | Chrome 权限文档 | ✅ 不新增权限 |
| 全站访问警告文案 | Chrome 权限文档 | ⚠️ **待最终核对**（发布前复核） |

## D12. 源码级复核：被推翻的三条前提

> 上一轮检索在 `developer.chrome.com` 不可达时改用 Chromium `main` 源码镜像
> （`chromium/chromium`）+ 官方文档仓库存档 + MDN。本节是源码级结论。

### D12-a ⚠️ `content_scripts.matches` **本身就足以**自动注入 —— `host_permissions` 不是必需的

Chromium 把两类主机访问分开存放：

| 清单字段 | 内部集合 | 源码 |
|----------|---------|------|
| `host_permissions` | **explicit hosts** | `manifest_handlers/permissions_parser.cc` → `SetExplicitHosts` |
| `content_scripts.matches` | **scriptable hosts** | `manifest_handlers/content_scripts_handler.cc` → `SetScriptableHosts` |

```cpp
// extensions/common/permissions/permission_set.cc
void PermissionSet::InitEffectiveHosts() {
  effective_hosts_ = URLPatternSet::CreateUnion(explicit_hosts(), scriptable_hosts());
}
```

判定某页能否跑内容脚本用的是 **scriptable_hosts**：

```cpp
// extensions/common/permissions/permissions_data.cc
PermissionsData::PageAccess PermissionsData::GetContentScriptAccess(...) const {
  return CanRunOnPage(document_url,
      active_permissions_unsafe_->scriptable_hosts(), ...);   // ← 内容脚本
}
PermissionsData::PageAccess PermissionsData::GetPageAccess(...) const {
  return CanRunOnPage(document_url,
      active_permissions_unsafe_->explicit_hosts(), ...);     // ← host_permissions
}
```

> **结论**：只声明 `content_scripts.matches: ["http://*/*","https://*/*"]`、**不声明
> `host_permissions`**，内容脚本照样在所有 http/https 页面自动注入。失去的只有
> 「以编程方式操作这些站点」的能力（`chrome.scripting` / `chrome.tabs` 的 URL /
> `webRequest` / 跨域 `fetch`）—— 而本扩展**不需要**这些。
>
> 弹窗读 `tab.url` 则需要 `activeTab`（点图标即授予，且官方权限表明确写着
> `activeTab` *"does **not** display a permission warning"*）。
>
> **净效果：安装警告文案一字不变，但权限面严格变小。**

### D12-b ⚠️ 安装警告对两种声明**完全相同**

```cpp
// extensions/common/permissions/permission_set.cc
void PermissionSet::InitShouldWarnAllHostsForHostPermissions() const {
  if (effective_hosts().MatchesAllURLs()) { … kWarnAllHosts; return; }
}
```

`effective_hosts()` = explicit ∪ scriptable → **声明式内容脚本的 all-urls 匹配同样命中
`kWarnAllHosts`**。警告字符串来自 Chromium 资源文件：

```xml
<!-- chrome/app/generated_resources.grd -->
<message name="IDS_EXTENSION_PROMPT_WARNING_ALL_HOSTS">
  Read and change all your data on all websites
</message>
```

官方文档表：

> | `"http://*/*"`, `"https://*/*"`, `"*://*/*"`, `"<all_urls>"` | Grants access to all hosts. | **Read and change all your data on all websites** |

> **结论**：三种写法在警告上**完全等价**；声明 `content_scripts.matches` 与声明
> `host_permissions` 的警告文案**一字不差**。
> **不存在「只声明内容脚本就能得到更温和警告」的可能**（D9 得到源码级确认）。

### D12-c ⚠️ 冲突解决是「**服务器版本无条件获胜**」，不是对称的 last-writer-wins

```cpp
// components/sync/model/syncable_service_based_bridge.cc
ConflictResolution SyncableServiceBasedBridge::ResolveConflict(
    const std::string& storage_key, const EntityData& remote_data) const {
  if (!remote_data.is_deleted()) {
    return ConflictResolution::kUseRemote;          // ← 服务器版本直接采纳
  }
  if (type_ == EXTENSIONS || type_ == APPS) {
    return ConflictResolution::kUseRemote;          // ← 服务器说是删除，也采纳删除
  }
  return ConflictResolution::kUseLocal;
}
```

同步实体粒度 = **每个 key 一个实体**（client tag = `extension_id + "/" + key`，
见 `settings_sync_util.cc`）。

> **准确表述**：**按 key 独立**；同一 key 冲突时**服务器的值无条件获胜**（含删除）；
> 「最后」由**服务器的提交顺序**决定，**不是设备时钟**（时钟偏移不参与决策）。
> **不同 key 之间不会互相覆盖** —— 这正是采用 per-origin 键的决定性理由。

### D12-d ⚠️ `storage.sync` **不是持久存储** —— 登出会被清空

```cpp
// components/sync/service/sync_service_impl.cc
if (!IsSignedIn()) { result.Put(DISABLE_REASON_NOT_SIGNED_IN); }
if (sync_disabled_by_admin_) { result.Put(DISABLE_REASON_ENTERPRISE_POLICY); }
```

未登录 / 被策略禁用时：**扩展侧完全观察不到任何错误** —— `set()` 正常 resolve、
`get()` 返回本地值、`onChanged` 照常本地触发、配额照常生效，只是**永不同步**。
而且**登出账号时 Chrome 会把该账号的扩展同步数据从设备上移除**。

> **结论**：本地镜像**不是「可选的双写」，而是必需的正确性保障**。
> 契约 §3 的「本地镜像先写 + sync 尽力而为」是对的，但理由要写准：
> **不是为了离线，是为了 sync 可能被清空/禁用而不报错**。

### D12-e ⚠️ 写频率配额**并未被强制执行**；真正的硬顶是 **512 个键**

```cpp
// chrome/browser/extensions/api/storage/sync_value_store_cache.cc
value_store::QuotaEnforcer::Limits GetSyncQuotaLimits() {
  value_store::QuotaEnforcer::Limits limits = {
      static_cast<size_t>(api::storage::sync::QUOTA_BYTES),
      static_cast<size_t>(api::storage::sync::QUOTA_BYTES_PER_ITEM),
      static_cast<size_t>(api::storage::sync::MAX_ITEMS)};
  return limits;
}
```

`QuotaEnforcer::Limits` **只有三个字段**（字节总量 / 单项字节 / 项数）——
`MAX_WRITE_OPERATIONS_PER_HOUR`（1800）与 `MAX_WRITE_OPERATIONS_PER_MINUTE`（120）
在开源实现里**不再被强制**，属于**应当自我节流的保守预算**，不是会报错的硬限制。

> **真实的硬顶是 `MAX_ITEMS = 512`** —— per-origin 键模式下，
> **被关闭站点的数量上限是 512 个**（不是字节上限）。对个人向扩展绰绰有余，
> 但契约 MUST 写准，不能说「实际不可能触顶」。

### D12-f ⚠️ Chrome 应用商店是 `https:` 源，**必须显式排除**

内容脚本的 `matches: ["https://*/*"]` **会匹配 Chrome 应用商店**（它就是一个 https 页面）。
PDF 查看器是 `chrome-extension://` 页面 → 受限 scheme，天然不注入 ✓；
`chrome://` 不是合法的主机权限 scheme → 天然不注入 ✓。

> **必须加** `exclude_matches: ["*://*/*chromewebstore.google.com/*", "*://*/*chrome.google.com/webstore*"]`。

### D12-g ⚠️ 商店审核：全站访问**会被显著加长审核并要求书面论证**

官方文档明确写着：

> `"<all_urls>"`: … **Because it affects all hosts, Chrome web store reviews for
> extensions that use it may take longer.**

预期要做的准备：

| # | 要求 |
|---|------|
| 1 | 商店列表的权限区 MUST 给出**书面论证**：为什么不能用更窄的主机权限。通用理由会被驳回 |
| 2 | 「单一用途」描述 MUST 与内容脚本的实际行为一致；内容脚本 MUST NOT 注入应用商店、MUST NOT 收集超出声明范围的数据 |
| 3 | 数据安全 / 隐私披露 MUST 准确填写 |
| 4 | 审核预期**多日**而非当日 |
| 5 | **论证会更容易成立的写法**：内容脚本只读 `location.origin`，不做其它页面读取 |

---

## D13. 实现期偏离记录（v0.4.0 落地时回写）

> 本节记录**实现期**与 plan / tasks / contracts 的实际偏离，以及踩到的上游坑。
> 依据：tasks.md **T089**（「任何实现期的偏离 MUST 回写进 research.md 的决策条目」）。

### D13-a ⚠️ `tsconfig.json` 的 `extends` 改为**仓库内自带**的 `tsconfig.base.json`

| 项 | 内容 |
|----|------|
| 计划 | tasks.md **T004**：「`extends` 指向 `plasmo/templates/tsconfig.base`」 |
| 实际 | `"extends": "./tsconfig.base.json"`（仓库根目录自带一份与 Plasmo 模板内容一致的副本） |
| 原因 | **Parcel 2.9.3 的 Rust 解析器无法解析 tsconfig `extends` 里的包子路径** |

现象与定位过程：

```text
🔴 ERROR | Failed to resolve '../../src/popup.tsx' from './.plasmo/static/popup.tsx'
```

- Plasmo 生成的静态入口 `.plasmo/static/popup.tsx` 用**带扩展名的相对路径**引入
  `../../src/popup.tsx`；三条解析器（`@plasmohq/parcel-resolver` →
  `@parcel/resolver-default` → `@plasmohq/parcel-resolver-post`）全部失败。
- 根因在 `@parcel/node-resolver-core`（Rust 实现）读取 tsconfig 的 `extends`：
  它只认**相对于 tsconfig 所在目录的文件路径**，认不了包子路径。
  实测三种写法：

  | `extends` 写法 | 结果 |
  |----------------|------|
  | `"plasmo/templates/tsconfig.base"` | ❌ 解析失败 → 全局 `Failed to resolve` |
  | `"plasmo/templates/tsconfig.base.json"` | ❌ 同样失败（**带扩展名也不行**） |
  | `"./tsconfig.base.json"`（仓库内文件） | ✅ 构建通过 |

- TypeScript 自己解析 `extends` 时会补 `.json`，所以 `pnpm typecheck` 一直是绿的 ——
  **只有 Parcel 的解析器会炸**。这类故障的特征是「类型检查全过但打包全挂」。

**取舍**：在仓库根目录放一份 `tsconfig.base.json`（内容与
`node_modules/plasmo/templates/tsconfig.base.json` 一致），`extends` 指向它。
代价是 Plasmo 升级时这份副本可能与新模板脱节 —— 升级 Plasmo 后 MUST 重新对齐一次。

### D13-b ⚠️ `@lezer/lr@1.4.14` 打断 Parcel 2.9.3 —— 用 **pnpm patch** 修复

| 项 | 内容 |
|----|------|
| 现象 | `🔴 ERROR | Undefined dialect json specified`（构建在打清单阶段直接挂掉） |
| 链路 | `@parcel/core@2.9.3` → `@mischnic/json-sourcemap@0.1.1` → `@lezer/lr@^1` → **1.4.14** |

- `@lezer/lr@1.4.14` 的 `parseDialect()` 会对**未注册的方言名**抛错；
  而 `@mischnic/json-sourcemap` 自己的解析器只注册了 `json5`，却传了 `dialect: "json"`。
- **降级到 1.4.13 也不行** —— 解析器数据版本与运行时版本对不上：

  ```text
  🔴 ERROR | Parser version (13) doesn't match runtime version (14)
  ```

- 最终方案：**pnpm 补丁**（不改上游版本、不用 `overrides` 强行降级）：

  ```text
  patches/@mischnic__json-sourcemap@0.1.1.patch
  ```

  把 `dialect: dialect === "JSON5" ? "json5" : "json"` 改成
  `dialect: dialect === "JSON5" ? "json5" : void 0`，并在 `package.json` 的
  `pnpm.patchedDependencies` 注册。**本仓库的任何 Plasmo 构建都依赖这个补丁。**

### D13-c `postcss.config.js` / `tailwind.config.js` 必须是 **ESM**

`package.json` 有 `"type": "module"`，故这两个 `.js` 文件 MUST 用 `export default`，
不能用 `module.exports`。文件名仍 MUST 是 `.js`（`.cjs` 会被 PostCSS 当 JSON 解析）。

### D13-d ⚠️ Plasmo 的清单覆写是**整体替换**，不是深合并

在 `package.json` 的 `manifest` 里写 `action: { default_title: "TimeLens" }` 会让
**Plasmo 自动生成的 `action.default_popup` 与 `action.default_icon` 一起消失** ——
扩展会退化成「点图标什么都不发生」。已实测确认，故 `manifest` 里**不写 `action`**：

```text
加 action 覆写前： action = { default_icon: {...}, default_popup: "popup.html" }  ✅
加 action 覆写后： action = { default_title: "TimeLens" }                          ❌ 弹窗没了
```

> 契约 `manifest-permissions.md` §2 的目标清单里列了 `action.default_title` ——
> 它**不在 §2 的约束表（1~8）里**，且在 Plasmo 下无法安全实现。
> Chrome 在没有 `default_title` 时默认用扩展名作为提示文字，用户可见行为一致。

### D13-e Plasmo 的清单 `name` 取自 `package.json` 的 **`displayName`**

Plasmo 读 `packageData.displayName` 作为清单 `name`；仓库里的 `package.json` 没有这个
字段时，产出的清单 `name` 是**空字符串**。已补 `"displayName": "TimeLens"`。

### D13-f 内容脚本的 CSS 需要**两条导入**，缺一不可

```ts
import '../content/content.css';                    // 副作用导入 → 产出 content_scripts.css
import cssText from 'data-text:../content/content.css';  // 内联文本 → 注入 shadow root
```

- 只写 `data-text:` → 清单里**没有** `css` 字段（违反契约约束 6）。
- 只写副作用导入 → 拿不到 CSS **文本**，无法注入 shadow root。

### D13-g 记号引擎补充 `h` / `hh`（12 小时制别名）

规格的 18 个记号集之外，实现额外支持 `h` / `hh`（12 小时制）—— v0.3.0 的旧预设
`MM/DD/YYYY h:mm A` 与 quickstart §3.1 的验收用例都用到它。不改变既有记号语义。

### D13-h `TimezoneCatalogItem` 增加 `exemplarCity` 字段

`city` 仍由 IANA ID 推导（`Asia/Shanghai` → `Shanghai`）；为了让 **"Beijing" 可被搜到**
（US3 验收场景要求），另加 `exemplarCity`（`Beijing`），并让地名标签渲染为
`Beijing, Shanghai`。`searchTimezones` 的签名与返回形状**未变**。

### D13-i `ScrollArea` **手写**，未引入 `@radix-ui/react-scroll-area`

该包不在本轮的依赖清单里；弹窗内只需要一个轻量滚动容器，手写实现即可满足
「弹窗内唯一的滚动容器」约束。

### D13-j 与 plan.md 的两处文件路径差异（以 tasks.md 为准）

| plan.md | tasks.md（实际采用） | 说明 |
|---------|----------------------|------|
| `src/content.ts`（内容脚本入口） | `src/contents/timelens.ts` | tasks.md **T030** 更具体：Plasmo 的内容脚本目录约定是 `src/contents/`，且文件名带 `.ts` 以避免打包 React 运行时 |
| `src/ui/**`（shadcn 组件目录） | `src/components/ui/**` | tasks.md **T010** 的路径；与 shadcn 的 `aliases.ui` 一致 |

### D13-k `tsconfig.json` 的 `exclude` **保留**

`exclude: ["node_modules", "build", ".plasmo"]` 保留（排除 Plasmo 生成物与产物目录）。
实现期曾一度怀疑 `exclude` 是解析失败的元凶 —— 那是 D13-a 的误判，已排除。

### D13-l `src/lib/jmespath-batch.ts` 的**错误文案**改为英文（解析与提取规则一字未动）

tasks.md **T019** 写的是「`src/lib/jmespath-batch.ts` **一字不改**」，而 FR-055 的
原意是「**解析与提取规则** MUST NOT 变化」。实现期的实际改动：

| 类别 | 改动 |
|------|------|
| 解析 / 提取 / 归一化 / 数值判定逻辑 | **零改动**（`parseJsonInput` / `extractTimestamps` / `normalizeTimestampValues` 的行为与边界判定完全一致） |
| **面向用户展示的错误文案** | 中文 → 英文（8 处字符串 + 2 处注释） |

理由：章程附加约束「界面语言」写明「**界面文案 MUST 为英文**」，而这些错误消息
会被批量转换页**直接渲染给用户**（FR-006 的 not-found / empty 语义未变）。不改就会
在新界面里残留中文。

> 结论：**FR-055 的约束（规则不变）满足**；T019 的字面表述（「一字不改」）在文案层面
> 被有意放宽，范围仅限用户可见字符串。

### D13-m ⚠️ `package.json` 的 `engines` 决定了 Parcel 的**目标上下文** —— 只写 `node` 会让 React 被「外部化」

浏览器实测发现：**弹窗页完全白屏**，控制台报

```text
Error: Cannot find module 'react/jsx-runtime'
    at c (chrome-extension://<id>/popup.<hash>.js:1:530)
```

打包产物里**根本没有 React**（`popup.js` 只有 47 kB）—— Parcel 把 `react`、
`react-dom/client`、`react/jsx-runtime` 全部当成了**外部依赖**，指望运行时去解析
裸模块名 —— 浏览器当然解析不了。

根因在 Parcel 的目标解析（`@parcel/core` → `requests/TargetRequest.js`）：

```js
let node = pkgEngines.node;
let browsers = pkgEngines.browsers;
let context = (browsers ?? node == null) ? 'browser' : 'node';
```

| 根 `package.json` 的 `engines` | `context` | 结果 |
|--------------------------------|----------|------|
| `{ "node": ">=20" }` | **`node`** | ❌ 目标按 **Node** 解析 → node_modules 全部外部化 → 弹窗白屏 |
| `{ "browsers": ["last 1 Chrome version"] }` | `browser` | ✅ 正常打包 |
| 不写 `engines` | `browser` | ✅ 正常打包 |

**修复**：`engines` 同时写 `node` 与 `browsers`：

```json
"engines": { "node": ">=20", "browsers": ["last 1 Chrome version"] }
```

> ⚠️ 这个坑**只有真跑一次浏览器才暴露** —— `pnpm typecheck` / `pnpm test` /
> `pnpm build` 全绿，产物也「构建成功」。**单元测试无法覆盖它。**

### D13-n ⚠️ 内容脚本的消息监听器 MUST 在**任何提前 `return` 之前**注册

站点在**加载时**就被关闭 → 内容脚本提前 `return`（静默不激活）。若
`chrome.runtime.onMessage.addListener` 注册在那个 `return` **之后**，被关闭的页面
就**永远**收不到「站点已重新启用」的消息 —— 用户在弹窗里重新打开站点后，当前页面
仍然不工作，**必须手动刷新页面**才恢复。

实测复现：关停站点 → 重新启用 → 同一页面双击时间戳 → 浮层**不出现**；
刷新页面后才恢复。

**修复**：监听器注册提到最前面；「重新启用」的消息处理器负责补齐
`loadSettings()` + 存储订阅 + 启动探测器。

### D13-o ⚠️ 「重新启用站点」的通知 MUST 覆盖该 origin 下的**全部**标签页

弹窗调用「重新启用」时只带 `origin`、**不带 `tabId`**；后台却把缺失的 `tabId`
当成 `0` 去通知 —— `chrome.tabs.sendMessage(0, …)` 必然投递失败（tab 0 不存在），
于是内容脚本收不到通知（D13-n 的修复也因此看不出效果）。

**修复**：`enableSite()` 改为按 origin 查出全部标签页再通知（与 `disableSite()`
对称），调用方给的 `tabId` 只作补充。

### D13-q ⚠️ `jsx: "preserve"` 会让 **Vitest 冷缓存**下全盘失败

为修 D13-m 期间的「弹窗白屏」，曾把 tsconfig 的 `jsx` 从 `react-jsx` 改成
`preserve`（Plasmo 基座的值）。**这是误判**：白屏的真凶是 `engines.node`
（D13-m），与 `jsx` 无关。

代价却是真实的：Vite/esbuild 读 tsconfig 的 `jsx` 来转译 JSX，
`preserve` 会**原样保留 JSX** → `vite:import-analysis` 报
「Failed to parse source for import analysis … make sure to not set jsx to preserve」
→ **所有含 JSX 的测试文件全部失败**。

更隐蔽的是：**当时的门禁是绿的** —— Vite 的转换缓存按文件内容哈希命中，
缓存里存的是 `jsx: react-jsx` 时期的结果。清掉 `node_modules/.vite` 与
`node_modules/.vitest-cache` 后才会暴露。

> **结论**：`jsx` 保持 **`react-jsx`**（React 项目的标准做法，TS 与 Vitest 都原生支持）；
> Plasmo 的构建在 `engines.browsers` 修好之后**不需要** `preserve`。
> **教训**：门禁必须至少跑一次**冷缓存**，否则「绿灯」可能只是缓存命中。

### D13-r 批量转换页在 Plasmo 迁移中**丢了样式**

`src/tabs/batch.tsx` 迁移时没有 `import '../style.css'` —— 页面能跑、DOM 正常、
文本正确，但**完全没有样式**（原生 `<textarea>` / `<input>` / 按钮）。
`pnpm test` 与 `pnpm build` 都不可能发现它，**只有真实浏览器截图能看出来**。

> **教训**：凡是「独立页面」的入口，样式表 MUST 由该入口自己 import ——
> Plasmo 的每个入口都是独立的 bundle，**不会**共享样式。

### D13-p 浏览器验证方法（Chrome 158 + CDP，无新增依赖）

本轮用 **Chrome 158（headless=new）+ CDP over WebSocket** 做了真实浏览器验证，
**没有引入任何新依赖**（Node 22+ 自带 `WebSocket`）：

| 手段 | 用途 |
|------|------|
| `Extensions.loadUnpacked`（浏览器级 CDP） | 装载本地产物。⚠️ Chrome 137 起 `--load-extension` 命令行开关**已失效**，必须走这个 API |
| `Runtime.evaluate` + 真实 `Selection` / `MouseEvent` | 驱动内容脚本的检测流程 |
| `Page.captureScreenshot` | 人工核对渲染结果（浮层格式、深浅色、设置视图） |
| `Emulation.setEmulatedMedia` | 模拟 `prefers-color-scheme: dark` |
| 注入 `chrome.*` 替身 | 让弹窗在普通标签页里也能跑（测组合框、设置视图、复制） |

> 验证覆盖：弹窗宽度 400px、文档滚动高度 469px（≤ 600）、深浅色令牌、
> 页面内浮层的完整格式、站点关停/重开（含跨设备同步键）、设置视图、
> 无 `clipboardWrite` 权限下的复制。

## D14. 界面按功能分组重做 + 本地时区默认（用户反馈后的调整）

用户反馈：「布局很难看 —— 切换控件的按钮要大、各占一半；时区列表和添加时区按钮
应该用一个框框起来；组件按功能分组、组之间要有间隙；整体背景考虑设为灰色」，
并要求「系统本地时区作为默认时区，用户第一次打开后能看到一个时区」。

| # | 调整 | 实现位置 | 契约 |
|---|------|----------|------|
| 1 | 画布改**灰**（`--muted`），内容按功能分成三张**卡片**（`--card`），组间留间隙 | `src/popup.tsx` | popup-ui §3.1 新增约束 12-a |
| 2 | 模式切换改**两等分**（各占一半） | `src/components/ModeToggle.tsx` | 约束 12-b |
| 3 | 「时区清单 + 添加时区」合并到**同一张卡片**，清单滚动、添加入口固定底部 | `src/popup.tsx` + `TimezoneList.tsx` | 约束 12-c |
| 4 | **深色下层级反转**：卡片比画布**更亮**（`--card` 15.5% > `--muted` 11%），否则卡片成「黑洞」 | `src/style.css` | 约束 12-a |
| 5 | **首次使用写入本地时区为默认时区**（幂等：已有条目不动存储） | `shared/storage.ts` → `ensureDefaultTimezone()` | 约束 12-d、data-model §2.1 |
| 6 | 批量转换页补回样式导入 | `src/tabs/batch.tsx` | D13-r |

关于第 5 条的**取舍**：

| 方案 | 行为 | 结论 |
|------|------|------|
| 只在渲染层回退（不落盘） | 清单为空时显示本地时区；用户一旦添加自己的时区，本地时区**消失** | ❌ 用户会以为「默认时区被吃掉了」 |
| **首次写入存储**（采用） | 第一次打开写入本地时区 → 它就是清单里的第一条，用户可拖动/替换 | ✅ 「默认时区」名副其实，且与内容脚本的渲染层回退行为一致 |

## D15. 添加时区改为**卡片内嵌搜索面板** + 删除按钮改红（用户反馈）

用户反馈两条：

1. 「删除按钮用红色是不是更好」
2. 「添加时区时需要支持搜索」

### D15-a 删除按钮改红

原实现里删除按钮（`X`）与复制按钮同为 `variant="ghost"` —— **中性色**，
在 400px 的弹窗里几乎认不出哪个是「破坏性操作」。

改为 `ghost` + `--destructive` 文字色 + `hover:bg-destructive/10`：

- 用**红色文字**而不是填充实心按钮 —— 语义到位，但不在小弹窗里过度抢眼；
- 行内确认态里的 `Delete` 按钮本来就是 `variant="destructive"`（实心红），
  两级红色构成「悬停 → 确认」的递进，一致。

### D15-b 「添加时区」从 Popover 浮层改成**卡片内嵌搜索面板**

先说结论：**搜索能力本来就有** —— `TimezoneCombobox` 里已经是
`Popover + cmdk Command`，带 `CommandInput`（占位符 `Search time zones`），
打开时自动聚焦，`⌘K` 也能聚焦。但真机验证发现两个问题：

| # | 问题 | 实测 |
|---|------|------|
| 1 | 浮层**被视口裁切** | 400×600 弹窗里，向上弹出的浮层实测高 381px（`top: 254 → bottom: 635`），底部 35px 被裁掉 |
| 2 | **搜索框藏起来了** | 用户看到的是「+ Add a timezone」按钮，MUST NOT 点一下才知道「这里能搜」—— 需求原文「添加时区时需要支持搜索」正是这一点 |

于是把浮层整个拆掉，改成**卡片内嵌**的搜索面板：

```
┌ 时区卡片 ────────────────────────────────┐
│ ⠿ (UTC+08:00) Asia/Shanghai          [×] │  ← 清单（仍在滚动）
│   2026-12-21 08:28:00                [⧉] │
├──────────────────────────────────────────┤
│ Pacific/Fakaofo                 Fakaofo  │  ← 结果面板（有界 168px）
│ Asia/Tokyo                     Tokyo     │
├──────────────────────────────────────────┤
│ [🔍 Search city, region or UTC offset…  ] │  ← 真正的输入框（自动聚焦）
└──────────────────────────────────────────┘
```

| 决策点 | 选择 | 原因 |
|--------|------|------|
| 浮层还是内嵌 | **内嵌** | 搜索框**始终可见**；结果被卡片 `overflow: hidden` 裁剪，MUST NOT 溢出视口 |
| 收起态长什么样 | 「长得像搜索框」的**虚线按钮**（**加号** + `Search a time zone to add…`） | 「添加时区时能搜」这件事 MUST **看得见**。图标从放大镜改成**加号**：这一步的语义是「**添加**」；展开后的输入框仍是放大镜（那里才是真的搜索） |
| 结果面板放哪 | 输入框**上方**、卡片**内部** | 放在下方会被卡片底边裁掉；放上方时清单区（`flex-1 min-h-0`）自动让位，两边同时可见 |
| 面板高度 | 上限 **168px** + 自身滚动 | 400×600 里清单区仍要留得下（实测清单区还剩 58px，够看 1 条） |
| 关闭方式 | `Esc` / 点击面板外 / 选中后 | `Esc` MUST 只关面板，MUST NOT 关弹窗（契约约束 55） |
| 已有行为 | 全部保留 | Recent 分组、按洲分组、搜索时切扁平结果、多维关键词（国家 / 城市 / 缩写 / 偏移）、`⌘K` 聚焦、满 3 条禁用 + 提示 |

**副作用**：契约约束 31 原本写的是「MUST 使用 Popover + Command」，
现改为「MUST 使用 Command，MUST NOT 用 Popover」—— 因为约束 34/35
（不溢出、被裁切）的**意图**（浮层超出 400×600 视口）用内嵌方案才真正满足。

顺带记一笔：改造过程中实测确认 `documentElement.scrollWidth` 在
400px 视口下仍是 **400**（之前的 756 是无头浏览器的默认视口宽度，
不是内容溢出）—— 契约约束 1/2 依旧成立。

## D16. 十一项界面反馈的落地（用户逐条反馈）

用户一次性提了 11 条反馈。逐条对应：

| # | 反馈 | 处理 | 契约 |
|---|------|------|------|
| 1 | 顶部缺少 Time Lens 名称 | 头部加**品牌行**：`◷ TimeLens` + 齿轮 | 约束 12-f |
| 2 | 站点开关看不懂干什么用的 | 加**可见说明文字** `Convert dates`，且**文字可点击**（点击 = 切换开关） | 约束 12-g |
| 3 | 弹窗打开时输入框不要处于选中状态 | 转换器输入框**首次渲染不聚焦**；切换方向时仍聚焦 | 约束 50-b |
| 4 | Timestamp / Datetime 有没有更好的叫法 | 改成 **`Unix time`** / **`Date & time`** | 约束 40-b |
| 5 | 输入框与刷新按钮太挤 | `gap-1` → `gap-2`（8px） | 约束 50-c |
| 6 | 已添加的时区要显示出来、能搜到、带对勾 | 选择面板新增 **`Added` 分组**；已添加项在浏览态与搜索结果中都显示，带**对勾**且**不可再选** | 约束 36 / 36-a |
| 7 | 列表要显示 UTC 偏移，夏令时要动态 | 第 2 行改为 `日期时间 + 空格 + 偏移量` | 约束 23-b |
| 8 | 删除按钮平时普通色、悬浮再变红 | `text-muted-foreground/70` + `hover:text-destructive` | 约束 23-a |
| 9 | 为什么列表显示 `…23:57:31`，粘贴后变成 `…23:57:31 -0500` | **显示 = 复制**：第 2 行直接显示复制的内容 | 约束 23-b |
| 10 | 拖拽排序时冒出横向和纵向滚动条 | 去掉拖拽态的 `scale-[1.02]`（**变换会改变尺寸 → 撑出滚动条**），并给清单区加 `overflow-x: hidden` | 约束 10-a / 23-c |
| 11 | Auto-dismiss duration 间隔改成 1 秒 | `AUTO_DISMISS_STEP_MS` 500 → **1000** | 约束 53 |

### D16-a 第 9 条：显示与复制不一致，才是真正的 bug

原来的实现里：

- 列表第 2 行：`2026-12-20 23:57:31`（只有日期时间）
- 复制到剪贴板：`2026-12-20 23:57:31 -0500`（多了 UTC 偏移）

偏移量是**故意的**（FR-038：粘贴出去的值必须自带时区信息，否则接收方无从判断），
但**列表没显示**它 —— 于是用户看到「粘贴后被改了」，白白困惑。

结论：**显示 MUST 等于复制**。两处现在共用 `formatZoneLine()`，
偏移量按**当前时刻**计算（`getUtcOffsetMinutes(epochMs, id)` 走
`Intl.DateTimeFormat` 的 `longOffset`），因此夏令时切换时自动变化
（纽约 1 月 `-0500`、7 月 `-0400`，已加单测）。

### D16-b 第 10 条：滚动条的真正来源是 `scale`

拖拽时行上有 `scale-[1.02]` —— 变换会把行的**尺寸**放大 2%，
于是行比滚动容器宽 → 容器冒出**横向**滚动条；同理纵向也冒出滚动条。

修复：拖拽态**只用 `opacity`** 表达「被拿起来了」，MUST NOT 用任何改变尺寸的效果
（约束 23-c）；清单区再加 `overflow-x: hidden` 兜底（约束 10-a）。

> 教训：Tailwind 的 `scale-*` 是**布局级**效果，不只是视觉 ——
> 在固定宽度的滚动容器里，它会直接改变滚动条的出现。

### D16-c 第 8 条：hover 变色在无头浏览器里「测不出来」

删除按钮改成「平时中性色、悬停变红」后，用 CDP 派发 `Input.dispatchMouseEvent`
测出来的颜色**始终是灰色**，一度以为 Tailwind 没生成 `hover:text-destructive`。

排查结论：

1. CSS 里**有**这条规则（`.hover\:text-destructive:hover{color:hsl(var(--destructive))}`），
   且不在 `@media (hover:hover)` 里（Tailwind 3.4.19 默认不包）；
2. 元素 `matches(':hover')` 为 `true`；
3. **但无头 Chrome 不持续出帧** → `:hover` 的样式重算要等到**下一帧**才发生。
   手动 `Page.captureScreenshot` 强制出一帧后，颜色立刻变成 `rgb(239,68,68)`，
   背景变成 `rgba(239,68,68,0.1)`。

> 教训：在无头 Chrome 里验证 `:hover` 样式，MUST 先强制出一帧
> （截图即可），否则读到的永远是上一帧的样式。

### D16-d 第 4 条：`Timestamp` / `Datetime` 为什么难懂

两个词都是术语，而且**字形相近**（都以 `T`/`D` 开头、以 `time` 结尾），
在两个等分按钮里并排显示时极易看错 —— 而它们决定的其实是**完全不同的两种输入**。

改成：

| 旧 | 新 | 说明 |
|----|----|------|
| `Timestamp` | **`Unix time`** | 明确是 Unix 时间戳（秒 / 毫秒 / 带小数） |
| `Datetime` | **`Date & time`** | 明确是墙上时间（`Date and time` 是最常见的说法） |

两个名字各自回答了「我输入的是哪一种时间」。

### D16-e 顺带修掉的一个隐蔽 bug

把 `Switch` 直接放进 `TooltipTrigger asChild` 时，Radix Tooltip 会把自己的
`data-state="closed"` 合并到子元素上，**覆盖** Switch 自己的
`data-state="checked|unchecked"` → 开关既不显示开启色也不显示关闭色。

单测 `popup-site-toggle.test.ts` 抓到（断言 `data-state === 'unchecked'`，
实际得到 `'closed'`）。修复：用一层 `<span>` 把 TooltipTrigger 与 Switch 隔开。

## D17. 七条反馈再调整（文案、偏移量、拖拽手感）

| # | 反馈 | 处理 | 契约 |
|---|------|------|------|
| 1 | 名称用 `Time Lens` 而不是 `TimeLens` | 品牌文案、`package.json` 的 `displayName`、批量页标题统一 | 约束 12-f |
| 2 | 站点开关的说明不够清晰 | 文案改为 **`Convert selected text`**，并把「选中文字 → 上方浮窗转换」写进 `title` 提示 | 约束 12-g |
| 3 | 切换时间戳 / 日期时也不选中 | 彻底去掉自动聚焦（打开、切换都不聚焦） | 约束 50-b |
| 4 | `Unix time` / `Date & time` 首字母大写 | 改为 **`Unix Time`** / **`Date & Time`** | 约束 40-b |
| 5 | 不要专门加一个 `Added` 组 | 去掉该组；已添加的时区**留在原洲分组**，并排在该洲**最前** | 约束 36 / 36-b |
| 6 | 偏移量是**搜索框列表**里要显示的，不是清单行要拼的 | 清单行回到「严格按格式」；候选列表每行显示 `UTC+09:00` | 约束 23-b / 23-d / 36-c |
| 7 | 拖拽没有「把时区拽出来」的感觉 | 拖拽行加左侧 2px 强调条 + 实底色，其余行变暗 | 约束 23-c |

### D17-a 第 6 条：偏移量放错了地方

上一轮（D16）把「显示 = 复制」理解成「清单行要显示 `日期时间 + 偏移量`」。
用户澄清后，正确的划分是：

| 位置 | 该显示什么 | 理由 |
|------|-----------|------|
| **清单行**（已选中的时区） | **严格按用户选的格式** | 用户选了 `YYYY-MM-DD HH:mm:ss` 就是要这个形状，偷偷加 `-0500` 等于篡改格式 |
| **选择面板候选行** | IANA ID + **UTC 偏移量** + 城市 | 挑时区时最关心的就是「现在差几个小时」，偏移量是**决策信息** |

偏移量并没有因此消失 —— 用户可以在自己的格式串里写 `Z`（`-0500`）或
`ZZ`（`-05:00`），格式引擎本就支持这两个记号（`format-parser.ts`）。
「复制」的内容也随之回到 **FR-038 的原意**：把该行的日期时间字符串写入剪贴板
（显示 = 复制，所见即所得）。

### D17-b 第 5 条：`Added` 组是个错误的设计

把已添加的时区单独开一组，等于把它们**从原来的位置搬走了** —— 而它们在清单里
本来就有一份，重复一份还打乱了浏览顺序。

改为：

- 去掉 `Added` 组；
- 已添加的时区**留在它本来的洲分组里**，带**对勾**且不可再选。

> **一处反复**：最初还额外把已添加的时区**提到洲分组的最前面** —— 理由是每个洲
> 只展示前 12 条（`MAX_ITEMS_PER_CONTINENT`），`Asia/Tokyo` 排在第 20 位，
> 不提上去就看不见「我已经加过它」。
> 用户明确否决：**「已选中的时区不要排在最前，正常排就可以了」**。
> 接受这个取舍 —— 提上去会打乱浏览顺序，而「看自己加过什么」这件事
> 交给**搜索**（带对勾）就够了。

`Recent` 组保持原语义（最近使用且**不在清单里**的项），因此不会与洲分组重复。

### D17-c 第 7 条：「拽出来」不能用 `scale`

拖拽反馈要用**不改变尺寸**的手段 —— `scale` 会让行比滚动容器宽，
横向滚动条立刻冒出来（约束 10-a / 23-c）。

最终用三层信号叠出「被拿起来了」：

| 信号 | 实现 | 为什么不破坏布局 |
|------|------|----------------|
| 左侧 2px 强调条 | `before:` 伪元素 + `absolute` | 绝对定位，**不占布局** |
| 行底色变实 | `bg-accent` | 只是背景色 |
| 其余行变暗 | `opacity-55` | 只是透明度 |

（`shadow` 在这里没用 —— 卡片是 `overflow: hidden`，阴影会被裁掉。）

## D18. 拖拽排序改成「把行拿起来」（iPhone 式）

用户反馈：「拖在列表里面的选项排序效果还是不够明显，可以让被选中的项像 iPhone 里那样，
排序的时候拽住它，就可以知道它被拽出来的那种感觉吗？」

### 原来的做法（不够像）

| 做法 | 问题 |
|------|------|
| 拖拽时行加 `scale-[1.02]` | **改变尺寸** → 横向滚动条（D16-b 已记录）；且「放大」并不等于「被拿起来」 |
| 拖拽时改 **DOM 顺序**（预览重排） | 行是「跳」到新位置的，不是「跟着手指走」；没有让开的动画；被拖的行并没有离开列表 |
| 拖拽态只加 `opacity-60` | 只是变淡，没有「浮起来」的层次 |

### 现在的做法（D18-a）

三条信号叠出「被拿起来」：

| 信号 | 实现 | 关键点 |
|------|------|--------|
| **跟着手指走** | 被拖的行 `translateY(指针位移)` | 1:1 跟手，MUST **无过渡**（有过渡会「追着」手指跑，手感发飘） |
| **裂开口子** | 落点与原位之间的行整体挪开一个身位（`±step`） | `step` = 相邻两行的间距（行高 + gap），所以设置视图里行高不一致也能对齐 |
| **浮起来** | 圆角 + `shadow-lg` + 实底色（`bg-accent`） | 其余行 `opacity-55` |

### D18-a 关键决策：DOM 顺序在拖拽中**不变**

位移全部用 `transform` 表达，DOM 顺序保持原样。好处：

1. 被拖行的位移量就是**指针位移**，不需要减去任何「新槽位」偏移；
2. 「让开的口子」靠位移实现 → 可以加 `transition-transform` 做出**滑开**的动画；
3. **内容总高度不变** —— 让位的行是「挪进被拖行空出来的槽位」，
   不会把后面的行推出容器 → 拖拽全程**不冒出滚动条**（约束 10-a）。

> 之前用「预览重排（改 DOM 顺序）」时，行是瞬间跳位的；现在改成位移 + 过渡，
> 手感与 iOS 一致。

### D18-b 夹住：被拖的行 MUST 留在可视区内

拖到列表边缘时，行不能被拖出容器（否则会触发容器的滚动）。做法是记录
可视区（`[data-reorder-viewport]`，即滚动容器）的上下边界，把位移夹在
`[视口顶 - 行顶, 视口底 - 行底]` 之间 —— 与 iOS 拖到边缘被挡住的行为一致。

### D18-c 阴影被裁掉的问题

弹窗卡片是 `overflow: hidden`、清单区是 `overflow-y: auto` →
**四周的阴影都会被裁掉**。所以「浮起来」靠两样不依赖外部空间的东西：

- 圆角（`rounded-lg`）—— 与其它行的直角形成对比；
- 上下方向仍可见的 `shadow-lg`（行在容器中间时，上下阴影不被裁）。

> 曾经还加过**左侧 2px 强调条**（`before` 伪元素），后来按用户反馈去掉了 ——
> iOS 的浮起卡片**没有**左侧竖条，那根黑线看着像「选中标记」而不是「拿起来」。
>
> （另一个被否掉的方案是 `ring-2 ring-inset ring-foreground/70` ——
> 那看着像「聚焦框」。现在是 `ring-1 ring-inset ring-foreground/20` 的轻描边。）

### D18-d 设置视图的格式列表同样受益

`useReorder` 是时区清单与格式列表**共用**的 hook。改成「位移 + 让位」后，
两处都要接上新的 `getItemOffset(id)` —— 格式列表的行高会随编辑态变化，
所以让位距离用**相邻两行的间距**（`next.top - current.top`）而不是行高。

## D19. 放下时的抖动 —— 按业界通行做法修（FLIP + 乐观更新）

用户反馈：「拖动一个时区，放下之后，这条时区上面的那一条会有很大的抖动」，
并要求「搜索一下业界通用的做法，按照业界的做法来做」。

### D19-a 抖动的根因：两次渲染

拖拽实现是「DOM 顺序不变 + 位移」，但**放下**时的流程是：

```
pointerup
  ├─ ① 清掉拖拽位移（draggingId = null、drag = null）→ 渲染 A
  ├─ ② await reorderTimezones(...)（一次存储往返）→ 渲染 B（新顺序）
```

- **渲染 A**：位移被清零、但顺序还是旧的 → 所有行**弹回旧位置**（CSS transition 还会
  把这个「弹回」演成 200ms 的动画，肉眼看到的就是「抖一下」）；
- **渲染 B**：顺序终于变了 → DOM 顺序变化 → 行**瞬移**到新位置（布局变化无法用
  transition 过渡）。

于是用户看到：弹回 → 瞬移 → 再弹一下。这正是「很大的抖动」。

### D19-b 业界怎么做（检索结论）

| 来源 | 做法 |
|------|------|
| **dnd-kit**（`OptimisticSortingPlugin`） | 拖拽中**立即**改 DOM 顺序，界面不等框架重渲染 —— 乐观排序 |
| **dnd-kit**（Sortable Transitions） | 顺序变化用 **FLIP**（First · Last · Invert · Play）做布局过渡，默认 250ms `cubic-bezier(0.25, 1, 0.5, 1)`，并尊重 `prefers-reduced-motion` |
| **dnd-kit**（Drop Animations） | 放下的瞬间，被拖的元素用 **WAAPI**（`element.animate()`）从拖拽位置**动画到最终位置** |
| **react-beautiful-dnd** | 「At no point is an item instantly moved anywhere」—— 任何位置变化都要有过渡；让位用 CSS transition，放下用带物理感的动画 |
| **FLIP 原始出处**（Paul Lewis / Google） | 先量位置 → 改 DOM → 再量 → 用 `transform` 反转 → 动画回 0；放在 `useLayoutEffect` 里，浏览器绘制前完成，用户看不到跳变 |

结论就两条：**乐观更新** + **FLIP**。

### D19-c 落地

**① 乐观更新**（`src/popup.tsx`）：`handleReorder` / `handleReorderFormats` 改成
先同步更新界面 state、再后台持久化；持久化失败则回滚到存储里的真实顺序。

```
pointerup
  ├─ ① 清掉拖拽位移 + 同步换新顺序 → **一次**渲染
  └─ ② 后台写存储（失败 → 回滚，同样走 FLIP）
```

**② FLIP**（`src/components/use-reorder.ts`）：在 `useLayoutEffect` 里

1. **First** —— 每次渲染后记录各行的 `getBoundingClientRect().top`；
2. **Last** —— DOM 提交后再测一次；
3. **Invert** —— 差值做成 `transform`（视觉上「没动」）；
4. **Play** —— 用 **Web Animations API**（`element.animate()`）把 transform 动画回 0。

选 WAAPI 而不是「内联 transform + CSS transition」的原因：

- WAAPI 走合成器、不触发布局，且**优先级高于内联样式** → 弹窗每秒刷新一次时间
  也不会打断动画；
- 用 `fill: 'none'` → 动画结束后自动交还给内联样式，不会「赖着」影响下一次拖拽
  （`fill: 'both'` 会让动画长期生效、把下一次拖拽的位移吃掉）。

**③ 拖拽中 MUST NOT 播 FLIP** —— 那时位置由拖拽逻辑（跟手位移 + 让位）接管，
两者会打架。所以拖拽期间只记录位置、不播放。

**④ 尊重 `prefers-reduced-motion`** —— 系统开了「减少动态效果」就跳过动画。

### D19-d 效果实测

真实指针拖拽后采样：

| 时刻 | 上方那行（Tokyo）的位置 | 说明 |
|------|------------------------|------|
| 拖拽中 | 177 | 被「让位」逻辑推到上面 |
| 放下瞬间 | 57 → 127 → 158 → 175 → **177** | **FLIP 动画**，平滑滑到最终槽位 |

之前是「弹回旧位 → 瞬移」，现在是**一段平滑的滑入** —— 与 dnd-kit /
react-beautiful-dnd 的放下动画一致。

### D19-e 第一版 FLIP 还是抖 —— 差在「量到的是哪一刻的位置」

D19-c 的实现跑起来后，用户反馈「抖动还是很大」。用 CDP **逐帧**采样行位置
（`requestAnimationFrame` 里记录 `getBoundingClientRect().top`）才看清真相：

```
4187  Asia/Shanghai:208  Asia/Tokyo:190.3   ← 松手前：Tokyo 的「让位」过渡还在跑
4206  Asia/Tokyo:190.3   Asia/Shanghai:208   ← 松手：Tokyo 瞬间跳到 177 ✗
4221  Asia/Tokyo:188.2   Asia/Shanghai:212.2
...
4403  Asia/Tokyo:177     Asia/Shanghai:235
```

松手那一帧，**Tokyo 从 190.3 瞬间跳到 177** —— 这就是用户看到的那一下。
两个原因叠在一起：

**① 量到的是「过渡中途」的位置**

行的 `transform` 挂着 200ms 的 CSS 过渡（拖拽时靠它做「让位」的滑动）。
松手那一刻这套过渡**可能还在跑**。FLIP 在 DOM 提交后立刻量位置，量到的是
**过渡中途**的值 → 算出的差值是错的 → 播了一段动画 → 位置又不对 → 再来一段。

**② 采集顺序反了**

第一版代码是：

```ts
freezeTransitions();                  // 先关过渡 → 行瞬间跳回原位
prevTopsRef.current = capturePositions();   // 后采集 → 量到的是「跳完之后」的位置
```

于是 FLIP 的「First」= 177（已经跳完的位置），「Last」= 177 → **差值 0**
→ 不播动画 → 行直接瞬移。

**修法**：

| # | 改动 | 作用 |
|---|------|------|
| 1 | **先采集、再冻结** | FLIP 的「First」= 用户真正看到的位置（190.3）→ 差值正确 |
| 2 | 冻结时 `getAnimations().forEach(cancel)` + `style.transition = 'none'` | 行瞬间归位（用户看不到，因为 FLIP 马上接手），FLIP 量到的是干净的槽位位置 |
| 3 | FLIP 播完后把过渡还回去 | 拖拽时的「让位」滑动照旧 |
| 4 | **只在顺序真的变了**时才播 FLIP | 存储写回后那次 `setState` 不再触发一次「差值巨大」的动画 |

修完之后同一段逐帧采样：

```
4187  Asia/Shanghai:208  Asia/Tokyo:190.3   ← 松手前
4206  Asia/Tokyo:190.3   Asia/Shanghai:208   ← 松手：**位置没变** ✓
4220  Asia/Tokyo:188.2   Asia/Shanghai:212.2
...
4403  Asia/Tokyo:177     Asia/Shanghai:235   ← 各自滑进新槽位
```

行从「用户看到的位置」平滑滑进新槽位，全程**没有任何跳变**。

> 教训：FLIP 的正确性取决于**「First」量的是哪一刻**。
> 只要那一刻的行还在动（过渡未结束、动画未结束），量出来的就是中间值。
> 顺序变了还要**主动**让行先归位，再由 FLIP 从「用户看到的位置」接手。

### D20 四处布局细节：跟着业界的通行做法改

用户一次提了四条 UI 反馈。共同点是：**现在的做法不是「业界怎么做」的**，
所以不是「微调」，而是照着成熟的交互范式重排。

#### 1）站点开关行 → 行业的「设置行」

早期是一行挤三样东西：

```
🌐 example.com   Convert selected text   [Switch]
```

问题不在样式，在**结构**：

- 域名被 `max-w-[130px]` 截断，和说明文字抢空间；
- 说明文字夹在域名和开关**中间**，开关既不靠右、也不贴边；
- 三样东西没有主次，看上去像「三样不相干的东西」，而不是「一个开关的两半」。

业界（Linear / Vercel / Raycast / macOS 系统设置 / Chrome 自己的设置页）
里带开关的一行都是同一套结构：

```
┌────────────────────────────────────────┐
│ 🌐 example.com                [ ●——— ] │  ← 标题（标签）      + 右侧控件
│   Convert selected text                │  ← 说明（副标题）
└────────────────────────────────────────┘
```

**标题与说明上下叠放，控件右对齐**；左侧整块都是开关的「标签区」，
点它等同于点开关（说明文字可点击这条契约要求顺带被覆盖了）。

实现上整块是一个 `<button aria-pressed>`，`<Switch>` 是它的**兄弟**而不是
孩子 —— 这样既拿到大点击热区，又不会让开关的状态语义（`aria-pressed`）
和 Radix `Switch` 的 `role="switch"` 打架。

#### 2）画布圆角

画布（最外层的 `--muted` 容器）原本铺满弹窗，四个直角很生硬。
加上 `rounded-2xl` + `overflow-hidden`：圆角交给画布自己画，
`overflow-hidden` 保证里面的卡片不会溢出到圆角外面。

> 为什么不用「把 `body` 背景设成透明、让 Chrome 原生的圆角弹窗露出来」？
> 那依赖 Chrome 在各平台是否裁剪 WebContents —— 行为不可控。
> 自己画圆角是**确定**的：无论平台怎么裁，画布本身就是圆的。

#### 3）添加时区的图标：放大镜 → 加号

收起态那个按钮的语义是「**添加一个时区**」，不是「搜索」。
放大镜是搜索框的信号，用户点之前会以为点开是一个搜索框（虽然点开确实是）。
换成**加号**后语义就准了；真正在搜索的**输入框**（展开态）保留放大镜。

#### 4）格式列表：格式串与示例拆成两行 + 跨两行的转弯箭头

原来是一行：

```
YYYY-MM-DD HH:mm:ss  →  2026-12-21 14:49:49
```

两个问题：**格式串一长就把示例挤出可视区**；`→` 只表达「下一个」，
表达不出「这串会**变成**那样」。

改成两行 + 一个**跨两行**的 `↳`（`CornerDownRight`，网格里 `row-span-2`）：

```
ISO 8601
↳ YYYY-MM-DD HH:mm:ss
  2026-12-21 14:49:49
```

`↳` 从格式串「拐下来」指向示例 —— 正好是「树形缩进」的视觉语言，
一眼就是「这串会变成那样」。

实现细节：

| # | 细节 | 原因 |
|---|------|------|
| 1 | 网格用 `grid-cols-[auto_minmax(0,1fr)]` | 第二列必须能收缩，否则长格式串会把网格撑破（契约约束 8） |
| 2 | 格式串 `justify-self-start` | `truncate` 在网格里会被拉成整列宽；`justify-self: start` 让代码块**贴着文字**，超长时才截断 |
| 3 | 示例 `min-w-0` | 网格项默认 `min-width: auto`，不写就不肯收缩 |
| 4 | 箭头 `row-span-2` + 容器 `items-center` | 箭头垂直居中于两行之间，视觉上「从上面拐下来」 |

#### 验证

- 新增 3 组单测：格式列表结构（两行 + `row-span-2` + 不再用 `→`）、
  站点开关的「标签在上、说明在下、开关右对齐」、画布的圆角与裁剪；
- 收起态图标改为断言 `.lucide-plus`，并补一条断言展开态输入框**仍是**放大镜；
- 浅色 / 深色两套配色都用 CDP 截图复核过。

### D21 画布的「白色直角」—— 圆角不是画布画的，是浏览器裁的

上一轮给画布加了 `rounded-2xl`，用户回了一句：

> 主页画布还是能看到白色的直角，虽然有一个圆角，但很奇怪

#### 白色是从哪来的

先查了 Chrome 的实现（`chrome/browser/ui/views/extensions/extension_popup.cc`）：

```cpp
void ExtensionPopup::AddedToWidget() {
  const gfx::RoundedCornersF& radii = GetBubbleFrameView()->GetRoundedCorners();
  const bool contents_has_rounded_corners =
      extension_view_->holder()->SetNativeViewCornerRadii(radii);
  SetBorder(views::CreateEmptyBorder(gfx::Insets::TLBR(
      contents_has_rounded_corners ? 0 : radii.upper_left(), 0, ...)));
}
```

关键点：**弹窗的 WebContents 会被裁成原生气泡的圆角**（macOS 支持，
Windows/Linux 不支持时会改成上下留边 —— 这就是那个著名的「上下两条白边」问题）。

也就是说：

- 弹窗的**外轮廓**是 Chrome 用**平台自己的**圆角裁出来的；
- 页面画什么，裁到哪儿为止 —— 画布自己的 `border-radius` **根本看不见**，
  因为它比平台的圆角大（18px > 平台的 8px 左右），先被裁掉了。

真正露出来的是**画布之外**的那一圈 —— 也就是 `body` 的底色。
`body` 默认是 `--background`（浅色下 = **白**），于是四个角上出现了
**白色的直角**：外沿是浏览器的圆角、内沿是画布自己的圆角，两段弧之间
夹着的白色看着像硬角。

#### 修法

> **画布之外的那一圈 MUST 与画布同色。**

弹窗页面的 `html` / `body` 底色改成 `--muted`（`src/popup.css`，只被
`src/popup.tsx` 引入，不影响批量页）。改完之后：

- 白色直角消失 —— 那一圈变成灰的，和画布连成一片；
- 弹窗整体就是**一整块带圆角的灰**（圆角由 Chrome 的原生裁剪提供）。

> 为什么不用「`body` 背景设成透明，让原生圆角露出来」？
> Chrome 扩展弹窗的 WebContents 底色**不可透明**
> （StackOverflow 上 2019 年就有人踩过：`background-color: transparent` 不起作用），
> 而且「透明」在不支持原生圆角的平台上会露出浏览器 UI，更糟。
> **同色**是唯一在所有平台都成立的做法。

#### 顺带：说明文字与开关提示

- 说明文字 hover 时的那条**下划线**去掉了 —— 它像「这里能点链接」，
  和「这整块是个开关」打架。现在只留一点点颜色变化。
- 开关上的 **tooltip 去掉了**：说明文字已经把话说清楚了，hover 时再冒一句
  「Enable on this page」是重复，还会挡住内容。状态语义仍保留在
  `aria-label` 上，并且这次写的是「**将执行的动作**」
  （开启态 → `Disable on this page`）—— 旧代码写的其实是**当前状态**，
  和它自己的注释相反。
- 说明文字加长：`Convert selected text` → `Show the date & time above selected text`
  （旧文案只说「转换选中的文字」，没说转换**之后**长什么样、出现在**哪里**）。

#### 格式列表的分隔线

格式项之间加 `divide-y`（与时区清单一致）。之前「名称 + 格式串 + 示例」
三块内容挨在一起，扫一眼分不清哪段属于哪一项。

### D21-b 「白色直角」还在 —— 上一版写的是**非法 CSS**

上一版（`src/popup.css`）写的是：

```css
html,
body {
  background-color: var(--muted);   /* ← 非法值 */
}
```

用户回：「现在页面四角还是有白色的直角，在灰色圆角的外侧有一点点白色直角」。

#### 为什么无效

shadcn / Tailwind v3 的色板令牌是**裸的 HSL 三元组**：

```css
--muted: 0 0% 96.1%;   /* 不是颜色，是「三元组」 */
```

它只能这样用：

```css
background-color: hsl(var(--muted));   /* ✅ */
```

直接写 `background-color: var(--muted)` 展开后是
`background-color: 0 0% 96.1%` —— **非法值**，整条声明被丢弃，
属性退回 `unset`（`background-color` 是继承属性）→ **`transparent`**。

于是 `body` / `html` 依然是透明的，画布之外又露出 WebContents 的白底 ——
白色直角原封不动地回来了。

> 讽刺的是，`style.css` 里 shadcn 生成的规则本来是对的：
> `body { @apply bg-background }` → `background-color: hsl(var(--background))`。
> 手写时把它简化成了 `var(--muted)`，反而错了。

#### 怎么发现的

headless 截图里**看不出来**（弹窗页在 tab 里渲染，视口 600px 高，
画布之外那一圈是「视口背景」，不是「WebContents 底色」，颜色对不上）。

于是直接在**真实弹窗**里查：

```bash
# 1) 有头 Chrome 起一个实例，加载扩展
# 2) 从 service worker 调 chrome.action.openPopup()（需要有焦点的窗口）
# 3) 连到 popup 的 target 上问它
```

```json
{
  "bodyBg":   "rgba(0, 0, 0, 0)",          ← 透明！规则没生效
  "htmlBg":   "rgba(0, 0, 0, 0)",
  "canvasBg": "rgb(245, 245, 245)",        ← 画布是灰的
  "sheets":   [".../tabs/batch.df89bfed.css", ".../popup.96f024a9.css"]
}
```

样式表**加载了**、规则**也在**（`html, body { background-color: var(--muted); }`），
可计算值却是透明的 —— 只能是**值本身非法**。

改成 `hsl(var(--muted))` 之后：

```json
{
  "bodyBg":   "rgb(245, 245, 245)",        ← 与画布同色 ✓
  "htmlBg":   "rgb(245, 245, 245)",
  "canvasBg": "rgb(245, 245, 245)"
}
```

> 教训：**弹窗的问题要在真弹窗里查**。headless 里渲染的是「页面」，
> 不是「气泡」 —— 底色、裁剪、视口全都对不上。

### D21-c 格式列表的样式：对齐时区清单

用户：「你就参照时区列表的样式就可以了，像分隔线、鼠标悬浮的背景色什么的」。

之前格式列表是**另一套**行样式（`border-transparent` + `hover:border-border`
的描边效果、手柄塞在名称行里、删除按钮没有红色 hover），
和时区行（`flex items-start gap-1 px-2 py-2` + `hover:bg-accent/40`、
手柄独立在行首、删除按钮悬浮转红）完全不是一回事。

现在**逐条照抄** `TimezoneRow`：

| # | 改动 | 原因 |
|---|------|------|
| 1 | 行容器 → `relative flex items-start gap-1 px-2 py-2` | 与时区行同一套骨架 |
| 2 | 悬浮 → `hover:bg-accent/40`（取代 `hover:border-border`） | 描边变底色，和时区行一样；描边在圆角卡片里很跳 |
| 3 | 手柄挪到**行首**，独立成一个元素（`mt-0.5 h-6 w-4 cursor-grab`） | 与时区行一致；原来手柄在名称行里，缩进层级不同 |
| 4 | 名称 → `text-xs font-semibold text-card-foreground` | 与时区名的字重 / 颜色一致 |
| 5 | 删除按钮 → `text-muted-foreground/70 hover:bg-destructive/10 hover:text-destructive` | 与时区行的删除按钮一致（平时中性、悬浮才红） |
| 6 | 描述区（`↳` + 格式串 + 示例）挪进内容列，去掉 `pl-5` | 现在它与名称**左对齐**，和时区行「第 2 行与第 1 行左对齐」同构 |

拖拽排序照常可用（手柄仍在行首，`data-reorder-id` 仍在行上），
实测把第 2 项拖到第 3 位成功，清单区也没有横向滚动条。

### D22 设置页的分组标题挪到卡片外面（iPhone 写法）

用户：「将设置的标题挪出圆角框，挪到外面去，像 iPhone 的设置那样」。

之前每个分组是「一个圆角卡片，标题在卡片里」：

```
┌───────────────────────────────┐
│ Date & time format             │  ← 14px Bold，卡片内
│ ┌───────────────────────────┐ │
│ │ ISO 8601            [✎]   │ │
│ └───────────────────────────┘ │
└───────────────────────────────┘
```

问题不在样式，在**层级**：标题和它描述的内容**装在同一个盒子里**，
于是「这一组是什么」和「这一组里有什么」挤在一张卡里，卡片被撑得又高又乱。

iOS「设置」的写法是**分组标签在卡片外面**：

```
  DATE & TIME FORMAT              ← 小号灰色大写，缩进对齐
┌───────────────────────────────┐
│ ISO 8601                 [✎]   │
│ ───────────────────────────── │
│ US Date                  [✎][×]│
└───────────────────────────────┘
```

所以：

| # | 改动 | 原因 |
|---|------|------|
| 1 | 标题从 `<section>`（卡片）里**提出来**，和卡片变成兄弟节点 | 「组名」与「组内容」分成两层，一眼分得清 |
| 2 | 标题 → **12px Semibold 大写**、`--muted-foreground` | iOS 分组标签的标志性样式：不起眼，但把结构点出来 |
| 3 | 标题 `px-3`（与卡片内内容左对齐） | 标签与它下面的内容对齐，不悬在半空 |
| 4 | 组与组之间的间距 `gap-2.5` → `gap-4` | 有标签之后，两组之间的呼吸感要更大 |

> 字号契约里的「二级 = 14px Bold（设置视图区块标题）」也随之改了 ——
> 标题不再是「卡片里的标题」，而是「分组标签」，两者的角色与视觉权重都不同。

契约新增约束 **43-a**；单测 `tests/unit/settings-view.test.ts` 断言
「标题 MUST NOT 是任何 `<section>` 的后代，且 MUST 与卡片是兄弟节点」。

### D23 格式列表 = 时区清单（连卡片一起抄）

用户：「设置页格式列表的样式改成和主页里时区列表的样式一致，
并且将添加按钮改为横跨页面的按钮」。

上一轮只把**行**抄过去了（分隔线、悬浮底色、行首手柄），但**卡片**和
**入口**还是另一套 —— 结果是「行像了、壳不像」，看起来仍然别扭。

#### 主页的时区卡片长什么样

```jsx
// popup.tsx
<section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm">
  <div data-reorder-viewport className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
    <TimezoneList />                     {/* divide-y divide-border */}
  </div>
  <div className="shrink-0 border-t border-border p-2">
    <TimezoneCombobox />                 {/* 虚线 ghost + w-full */}
  </div>
</section>
```

三个要点：

1. **卡片自己没有内边距** —— 行自带 `px-2 py-2`；
2. 所以行的**悬浮底色**与**分隔线**横跨**整张卡片**；
3. 底部入口是 `border-t` 分隔 + `p-2` + 虚线 ghost + `w-full`。

而设置页的格式卡片当时是 `p-3` + `gap-2` + 一个只占文字宽度的小 outline 按钮。
行被内缩在卡片里，悬浮底色是一条窄带，分隔线也短一截 —— 同一个弹窗里
两张「列表」摆在一起，尺寸语言完全不同。

#### 改动

| # | 改动 | 原因 |
|---|------|------|
| 1 | 格式卡片去掉 `p-3`，改 `overflow-hidden` | 与时区卡片同款；悬浮底色与分隔线横跨整张卡片 |
| 2 | 「添加格式」按钮 → `border-t` + `p-2` + **虚线 ghost + `w-full`** | 与「添加时区」入口**逐条同款**，且横跨整行 |
| 3 | 编辑态补 `p-2` | 卡片没有内边距了，编辑器要自己留出间距 |
| 4 | 新增项的编辑器同样放进 `border-t` 分隔区 | 与列表和入口分层 |

现在两张卡片并排放，一眼能看出是同一套：

```
主页时区卡片                 设置页格式卡片
┌──────────────────┐        ┌──────────────────┐
│ ⠿ (UTC+08:00) …  │        │ ⠿ ISO 8601       │
│ ──────────────── │        │ ──────────────── │
│ [+ Search a time…]│        │ [+ Add a format  ]│
└──────────────────┘        └──────────────────┘
```

契约新增 **45-c**（卡片不带内边距）与 **45-d**（入口横跨整行、与时区入口同款）。

### D23-b 编辑态也得跟上：贴边的一条带，不是浮起来的盒子

上一轮把卡片改成「没有内边距」之后，用户回：「编辑格式的样式不太对了」。

问题很具体：编辑态原本是

```jsx
<div className="flex flex-col gap-1 rounded-lg border border-border bg-muted/30 p-2">
```

一个**带圆角和边框的面板**。卡片有内边距时，它看着像「卡片里的一张卡」，
还算说得过去；卡片去掉内边距之后，它就变成了**一个浮在扁平行中间的盒子** ——
上下都是贴边的行，中间突然冒出一个带边框的圆角面板，很突兀。

#### 改成「贴边的一条带」

```jsx
<div className="flex flex-col gap-1 bg-muted/30 px-7 py-2">
```

- 满宽（跟着行走），上下由清单的**分隔线**界定 → 读起来是「这一行正在展开」；
- 没有圆角、没有边框 → 不再是「另一个盒子」；
- `px-7`（28px）让输入框与**格式名**左对齐：
  行首手柄 16px + 间距 4px + 行内边距 8px = **28px**。

#### 还有一处隐藏的坑：行自己的 `px-2`

编辑器是**行**的子节点，而行带着 `px-2 py-2`。所以即使编辑器改成满宽，
它也会被行缩进 8px —— 铺不满整行，输入框也比格式名多缩进 8px。

实测（CDP 量各元素的左边缘，相对卡片左边缘）：

| 状态 | 元素 | 左边缘 |
|------|------|--------|
| 正常 | 拖拽手柄 | 9px |
| 正常 | **格式名** | **29px** |
| 编辑（改前） | 输入框 | 37px ✗ |
| 编辑（改后） | 输入框 | **29px** ✓ |

所以编辑态的行 MUST **整行让位**：不带 `px-2 py-2`，由编辑器自带内边距。

```jsx
editingId !== item.id && 'flex items-start gap-1 px-2 py-2'
```

顺带：编辑中的行不再有悬浮底色（编辑带自己就是一块底色）。

契约新增约束 **48-a**；单测断言「编辑带无圆角/无边框、带 `px-7`、被编辑的行不带 `px-2`」。

### D24 一轮四条：浮层化、挪位、对齐、去徽标

用户一次性提了四件事：

1. 「搜索时区时，搜索的下拉框出来后不要让主页变长，不要占用主页的页面」；
2. 「设置页中日期格式列表，占两行的回车符号挪到右侧，和最右侧图标对齐」；
3. 「调整主页里时区列表和格式选择框的位置，让格式选择框在时区列表之上」；
4. 「插件图标上不再显示 ON 标记」。

#### ① 时区搜索面板 → 浮层

原来结果面板在**文档流**里：点开搜索 → 面板长到 168px → 卡片被撑高 → 主页变长。

改成**绝对定位的浮层**：

```jsx
<Command className="relative h-auto overflow-visible">
  <CommandList className="absolute inset-x-0 bottom-full z-20 … max-h-[168px] overflow-y-auto" />
  <CommandInput wrapperClassName="rounded-md border … px-2" className="h-[30px] py-1" />
</Command>
```

- `bottom-full` → 面板下边缘贴住搜索框上边缘，从下往上长；
- `inset-x-0` → 与搜索框同宽；
- 定位基准是 `Command` 根（`relative`），`overflow-visible` 让面板不被自己裁掉。

实测（CDP 量文档 / 画布 / 卡片高度，展开前后各一次）：

| | 文档高 | 画布高 | 卡片高 |
|---|---|---|---|
| 展开前 | 600 | 389 | 109 |
| 展开后 | 600 | 389 | 109 |

**完全不变** —— 面板一点版面都不占。

两个配套的坑：

- **卡片的 `overflow-hidden` 会裁掉浮层**：清单短的时候面板高过卡片 → 只剩几条结果。
  改成卡片不带 `overflow-hidden`，圆角改由**清单区自己**（`rounded-t-xl` + `overflow-y: auto`）负责。
- **展开时卡片会高 2px**：包裹层有 1px 上下边框，输入框本体给 30px（30 + 2 = 32 = 收起态按钮高）。

#### ② `↳` 箭头挪到右侧

原来箭头在**左侧**（`grid-cols-[auto_minmax(0,1fr)]`），和行首的**拖拽手柄**抢同一条竖线 ——
看着像手柄的一部分。改成右侧（`grid-cols-[minmax(0,1fr)_auto]` + `col-start-2 row-start-2`），
它就和**操作图标**（编辑 / 删除）同一列，形成一条对齐的竖直节奏。

实测各元素右边缘（相对卡片）：图标 379 / 箭头 379 → **齐平**。

#### ③ 格式下拉挪到时区清单之上

格式是「整张清单用哪种写法」的**全局**设置，放在清单**前面**才符合阅读顺序；
放最底下时它离清单太远，也容易被当成清单的一部分。随之把它的 Popover
从 `side="top"` 改成 `side="bottom"`（挂在选择器下面，别盖住上面的转换输入区）。

#### ④ 去掉工具栏徽标

绿色 `ON` 徽标是 v0.4.0 之前的「本页已启用」标记。现在同一信息就在弹窗第一行的
开关上，徽标是重复的 —— 而且它在**被关闭**的站点上会消失，用户反而要多看一处才知道状态。

删掉 `setBadgeEnabled` / `refreshBadgeForActiveTab` 与三个事件监听器，只留
`clearBadge()`，在 `chrome.runtime.onInstalled` 时调一次：
`chrome.action.setBadgeText` 是**持久化**的，不清的话旧用户的图标上会一直留着 `ON`。

#### ⑤ 顺带修掉的：开关「从开到关」的动画

用户另外反馈：「在关闭了的站点点击插件图标弹出主页后，开关会有一个从开到关的动画」。

根因是**首帧画了一个猜的状态**：`useState(true)` 是默认值，真实状态要等
`chrome.storage` 异步读回来 —— 于是开关先以「开」挂载，状态到达后再动画过去。

修法是两步：

1. **站点状态独立加载**（`loadSiteState()`），不等时区 / 格式的存储读取；
2. **状态未到就不渲染开关**，只渲染一个**与真实行同尺寸**的占位（`h-5 w-9`）。

开关一出现就是最终状态 → 不可能有动画。实测（`MutationObserver` 记录
`data-state` 的每一次变化）：加载完成后日志为空（开关**从未改变过状态**），
而手动点一下会记录到 `checked` —— 证明观察器是有效的。

顺带把 `initialTabPromise` 从**模块顶层常量**改成**懒加载 + 缓存**：
顶层常量会在模块求值时就发查询，那时 `chrome` 可能还没就绪（单测里就是这样），
查询永远返回空数组 → 站点 origin 永远读不出来。

契约新增 **12-i**（格式下拉的位置）、**12-g-b**（开关的占位）、**34-a / 34-b**
（面板是浮层、卡片不裁剪）；**45-a** 改为「箭头在右侧」；storage-sync 约束 **25**
改为「不再带徽标」。

### D25 一轮五条：刷新键进框、格式做工具条、下拉改向下、删除键别装死、格式项两行

用户一次提了五件事：

1. 「让刷新按钮放在输入按钮内部，不要分开」；
2. 「主页的格式选择框的位置很尴尬……想想怎么布局好一些」；
3. 「删除按钮是灰色的，像是无法操作的置灰样式，改一下」；
4. 「时区搜索下弹窗改为往下弹，高度尽量高一些」；
5. 「设置页中的日期格式列表，每一项由 3 行改为 2 行……去掉回车符号。编辑日期格式也类似，只用两行」。

#### ① 刷新键搬进输入框

刷新做的事是「把输入框里的内容换成当前时刻」—— 它作用于**这个输入框**。
并排时它是个独立的方块、与输入框之间还夹着一道缝，看着像另一个控件。

改成绝对定位贴在输入框**右端**，输入框留出 `pr-9`（文字不跑到按钮底下）：

```jsx
<div className="relative">
  <Input className="h-8 w-full pl-2.5 pr-9 font-mono tabular-nums" … />
  <Button className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 …" …>
    <RotateCw />
  </Button>
</div>
```

契约约束 **50-c** 从「两者之间留 ≥ 8px 间距」改为「按钮在框内」。

#### ② 格式选择框 → 时区卡片的头部工具条

上一轮把它挪到清单**上面**、自成一张卡片，用户反馈「太占地方了」；
放回清单**下面**又「看不出关系」。这一轮不再在「上面 / 下面」里挑，
而是**取消它作为独立卡片的存在** —— 把它做成**时区卡片的头部工具条**：

```text
┌ 时区卡片 ────────────────────────────┐
│ Format  ISO 8601  YYYY-MM-DD…     ⌄ │  ← 工具条（border-b）
│ ⊕ Search a time zone to add…         │  ← 搜索（border-b）
│ ⠿ (UTC+08:00) Asia/Shanghai     [×] │  ← 清单
└──────────────────────────────────────┘
```

- **关系清楚**：它在清单卡片**里面**，就是这张清单的「设置 ↔ 内容」；
- **不占地方**：不再有独立的边框、阴影、`p-2` 与间隙；
- 工具条上写着 `Format` —— 光看一个格式名，用户未必反应过来它是干嘛的。

#### ③ 删除按钮不再「装死」

删除键原来写的是 `text-muted-foreground/70`（中性色**再压 30% 透明度**）。
半透明的中性色在浅色底上几乎看不出差别，读起来就是**置灰的禁用按钮**。

改成满不透明的中性色 `text-muted-foreground`，hover 仍然转红
（`hover:bg-destructive/10 hover:text-destructive`）—— 平时中性、悬停才提示
「这是破坏性操作」。

#### ④ 搜索面板改成向下弹，高度按「剩下的空间」算

面板从 `bottom-full`（向上长）改成 `top-full`（向下长）。这带来一个**连锁**：
搜索入口必须排在清单**上方**，面板才有地方展开 —— 所以搜索行从卡片底部
移到了清单上方（也就是紧挨着格式工具条）。

高度不再写死 168px，而是**展开那一刻量一次**：

```ts
const space = canvasBottom - 12 - inputBottom - 4;   // 画布底部 - 输入框下边缘
setPanelMaxHeight(clamp(space, 96, 260));
```

因为弹窗高度是**内容驱动**的，写死高度要么留白、要么被裁。实测：
弹窗 508px  tall、面板 207px（原来 168px），且展开前后**弹窗高度不变**
（浮层不占版面）。

代价：清单再短也留出 `min-h-[200px]`，清单只有一行时下方有一片空白 ——
这是「面板要够高」的必然结果（面板就落在清单这一侧）。

#### ⑤ 格式项三行 → 两行，去掉转弯箭头

原来是「名称 / 格式串 / 预览」三行，外加一个跨两行的 `↳` 箭头。
现在：

- 第 1 行 = **名称 + 格式串**（等宽的行内代码样式）+ 编辑 + 删除；
- 第 2 行 = **预览**。

格式串并到名称那一行后，箭头就没有存在意义了 —— 两行本身已经说清
「这是什么格式」与「它长什么样」，`↳` 只是当年为了把两行连起来而加的。

删除的**行内确认**挪到第 2 行（确认态顶掉预览）：第 1 行已经有
「名称 + 格式串」，再塞「Delete this format? + Delete + Cancel」会把整行挤爆。

编辑带同样压成**两行**：第 1 行是名称输入框 + 格式串输入框（并排），
第 2 行是预览 + `Cancel` / `Save`。三行的编辑带比清单的一行高一大截，
展开编辑时清单会「跳」一下。

契约：新增 **34-c**（面板高度按空间算）、**34-d**（搜索在清单上方）、
**48-b**（编辑带两行）；改写 **12-i**（格式工具条）、**12-c**、**34 / 34-a**、
**40-a**、**45-a**、**50-c**；**23-a / 45-b** 补上「删除键满不透明」。

### D26 搜索面板浮到主页上方

用户追问：「时区搜索框不能做成悬浮于主页的上方吗」。

上一轮（D25 ④）把结果面板改成「从搜索框向下展开的浮层」—— 它仍然**长在
清单卡片里**：面板的高度被清单卡片的高度卡着，想高就得在清单下面留一大片
空白（当时用 `min-h-[200px]` 换来 207px 的面板）。用户看到的就是一张
下面空着半截的白卡片，和一个压在清单上的小面板。

#### 换成「浮在主页上方」的一层

于是把搜索 UI 整体抬成**独立的一层**：

```jsx
{/* 画布是定位基准 */}
<div className="relative flex … rounded-2xl overflow-hidden …">
  …
  <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-foreground/10 p-3">
    <Command className="flex h-[300px] max-h-full w-full … rounded-xl border bg-card shadow-lg">
      <div className="shrink-0 border-b border-border p-2">
        <CommandInput … />
      </div>
      <CommandList className="max-h-none min-h-0 flex-1 overflow-y-auto">…</CommandList>
    </Command>
  </div>
</div>
```

三个要点：

1. **定位基准是画布**（`popup.tsx` 的画布加 `relative`）——
   浮层 `inset-0` 正好盖住**整个主页**，底下那层蒙一点暗色。
   中间任何一层都不能再是 `relative`，否则浮层会被「缩」到那一层里。
2. **入口留在卡片里**（清单下方，iOS「添加」在列表底部的写法），
   展开时入口的位置留一个**同高的占位**（`h-8`）——
   浮层是另一层，主页的行高 MUST NOT 变。
3. **面板高度固定**（300px），结果列表自己滚动 ——
   面板不随结果条数跳动，弹窗也不跳位。

#### 连带省掉的东西

- `min-h-[200px]` 没了：面板不再需要清单给它腾地方，
  清单回到「有多长就多长」，主页下面那半截空白也没了
  （实测：弹窗 508px → 366px，回到内容高度）。
- 「按剩余空间量高度」的 `useLayoutEffect` 也没了 ——
  高度是固定的，不用量。

#### 顺带说明：为什么不用 Radix 的 `Popover`

`Popover` 的内容在 **portal** 里（挂在 `body` 下），而画布是**圆角**的 ——
浮层会露到画布的圆角之外，看起来像「跑到弹窗外面去了」。
自绘的绝对定位容器没有这个问题，而且 `Dialog` 强制包 `RemoveScroll`
（会改写 `body` 的 `overflow`）的老问题也一并绕开（契约约束 31）。

实测（真实弹窗）：展开前后弹窗高度**完全不变**（366 → 366）；
打开 → 搜索 → 选中 → 收起 → 再打开 → 点遮罩 → 收起，全链路通过。

### D27 搜索面板改成**锚在入口上方**（D26 的第二版）

用户先追问：「时区搜索框不能做成悬浮于主页的上方吗」，随后又补了一句
「搜索框的弹窗不能超出主页的大小吗」。

#### 第一版：盖住整个主页的浮层

先把搜索 UI 整体抬成**独立的一层**（`absolute inset-0` 的遮罩 + 一张 300px 的卡片）：

- 定位基准改成**画布**（`popup.tsx` 的画布加 `relative`）；
- 入口的位置留一个**同高的占位** —— 浮层是另一层，主页的行高不能变。

结果：弹窗回到内容高度（508 → 366px），结果区 247px，比原先的 168px 高。

#### 但它「比主页还大」

用户接着说「不能超出主页的大小」。实测确实别扭：300px 的卡片浮在 366px 的
主页里，盖掉了 82% —— 主页只剩顶部一条缝露着，看着像**弹出了弹窗**，
而不是主页里的一个下拉。

#### 第二版：锚在入口上方

问过用户想要哪一种，选了「**缩小并锚在搜索框上方**」：

```jsx
<div ref={rootRef} className="relative flex flex-col">
  <Button …>Search a time zone to add…</Button>   {/* 入口始终在位 */}
  {open ? (
    <div className="absolute inset-x-0 bottom-full z-30 mb-2 overflow-hidden rounded-xl border bg-card shadow-lg">
      <Command className="flex h-[240px] w-full min-h-0 flex-col overflow-hidden">
        <div className="shrink-0 border-b border-border p-2"><CommandInput … /></div>
        <CommandList className="max-h-none min-h-0 flex-1 overflow-y-auto">…</CommandList>
      </Command>
    </div>
  ) : null}
</div>
```

要点：

1. **锚在入口上方**（`bottom-full` + `mb-2`）：面板的下边缘贴着入口的上边缘，
   往上长；宽度与入口相同（`inset-x-0`）。
2. **高度固定 240px**：不随结果条数跳动，也不会长过主页
   （入口上方到画布顶部只有 ~300px）。
3. **入口始终在位**：浮层浮在它上面，不占它的位置 → 主页的行高天然不变，
   第一版那个「占位」也省掉了。
4. **画布不再需要 `relative`** —— 定位基准回到入口自己。

实测（真实弹窗）：浮层 top 63 / bottom 305，画布 0~366 → **完全落在主页内**
（`panelInside: true`）；展开前后弹窗高度不变（366 → 366）；
打开 → 搜索 → 选中 → 收起 → 再打开 → 点入口（切换）→ 收起 → 点外面 → 收起，
全链路通过。

### D28 浮层盖满主页的高度

用户：「挺好的，弹窗高度可以再高一些，覆盖整个主页的高度吗」。

上一版（D27）的浮层是**固定 240px**、锚在入口上方 —— 主页的上半截（头部、
站点开关、转换卡片）露在外面，浮层像「挂在清单上面的一块板」。

这一版让浮层**盖满主页里入口上方的全部空间**：

```jsx
useLayoutEffect(() => {
  if (!open) return;
  const root = rootRef.current;
  const canvas = root?.closest('[data-popup-canvas]');
  if (!root || !canvas) return;
  const rootRect = root.getBoundingClientRect();
  const canvasRect = canvas.getBoundingClientRect();
  setPanelBox({
    height: Math.floor(rootRect.top - canvasRect.top - PANEL_GAP),
    inset: Math.floor(canvasRect.left - rootRect.left),   // 负数 → 与画布同宽
  });
}, [open]);
```

两个几何量：

- **高度** = 入口上边缘 → 画布上边缘（减去 8px 间隙）——
  浮层正好从画布顶端长到入口脚下，主页被**整个盖住**；
- **inset**（负数）= 入口左边缘 → 画布左边缘 ——
  浮层因此与**画布同宽**，主页的头部不会在两侧露出两条边
  （先前按入口对齐时，「Time Lens」和齿轮图标会从浮层两侧探出来，看着像没对齐）。

为什么 MUST 量而不能写死：弹窗的高度是**内容驱动**的 —— 清单越长弹窗越高，
写死 240px 在清单长时留白、在清单短时又盖不满。

实测（真实弹窗，1 个时区）：浮层 top 0 / bottom 305，画布 0~366 →
**完全落在主页内**，且盖住了入口上方的全部空间；展开前后弹窗高度不变
（366 → 366）。

### D29 下拉的宽度：回到业界默认的「与触发器同宽」

用户：「时区选择下拉的弹窗，你搜索一下业界的最佳实践。现在看起来它的宽度有点太宽了」。

#### 现状（真实弹窗实测）

| 元素 | 宽度 | 位置 |
|---|---|---|
| 弹窗 / 画布 | 400px | 0 → 400 |
| 时区卡片 | 376px | 12 → 388 |
| 入口（触发器） | **358px** | 21 → 379 |
| 上一版的浮层 | **400px** | 0 → 400（顶满弹窗） |

上一版（D28）让浮层与**画布同宽**、顶到 y=0 —— 于是它把整个主页（头部、站点
开关、转换卡片、清单）都盖住了，看上去就像「主页整个变成了搜索页」，
而不是一个挂在按钮下面的下拉。这就是「太宽」的来源。

#### 业界怎么做

| 来源 | 默认行为 |
|---|---|
| Radix UI / shadcn/ui | Popover 把触发器宽度暴露成 `--radix-popover-trigger-width`；官方 Combobox 示例写 `w-[var(--radix-popover-trigger-width)]` —— **面板 = 触发器宽度**。不想跟随才用默认的 `w-72`（288px） |
| Ant Design `Select` / `AutoComplete` | `dropdownMatchSelectWidth` 默认 **true** —— 下拉最小宽度 = 输入框宽度，要更宽得**显式**改 |
| Material UI `Autocomplete` | `popperWidth` 默认 `'same'` —— popper 与 input 同宽 |
| Apple / Windows 平台规范 | 弹出层不该比锚点更宽；即使更宽也要跟锚点左边缘对齐 |
| NN/g《It's Time We Addressed Time-Zone Selectors》 | 下拉里放**独立搜索框**、按**洲分组**、每行带 **UTC 偏移** —— 这几条我们早已做到；该文没有为「更宽」提供任何理由 |

三条主流 UI 库的默认都是「**下拉宽度 = 触发器宽度**」，没有一条是「比触发器更宽」。

#### 一个绕不开的几何约束

浮层变窄后，**顶端就不能再留在 y=0** —— 否则它会把头部切掉一半：
品牌「Time Lens」被盖掉右半边、齿轮按钮被盖掉右半边（看着像坏了）。

所以「变窄」必须连带决定「顶部放哪」。用户选的是**收到头部下方**：

```
┌ Time Lens                  ⚙ ┐  ← 头部完整可见（品牌 + 开关 + 齿轮）
├──────────────────────────────┤
│ ⓘ example.com          [开] │
├──────────────────────────────┤
│  ┌────────────────────────┐  │
│  │ 🔍 Search city, region…│  │ ← 浮层：358px（= 触发器宽）
│  │ Africa/Abidjan UTC+00:00│  │   106 → 305（止于头部下方）
│  └────────────────────────┘  │
│ ⊕ Search a time zone to add… │ ← 入口始终在位
└──────────────────────────────┘
```

#### 高度改成「量出来」

上下两个边界都要量：

- 上边界 = **头部下边缘** + 8px（`popup.tsx` 的 `<header>` 加了 `data-popup-header`
  作标记，浮层靠它定位）；
- 下边界 = 入口上边缘 - 8px（`mb-2` 已经留了这 8px）。

```tsx
const rootRect = root.getBoundingClientRect();
const header = canvas.querySelector<HTMLElement>('[data-popup-header]');
const top = header ? header.getBoundingClientRect().bottom : canvas.getBoundingClientRect().top;
const available = rootRect.top - top - PANEL_GAP * 2;
setPanelHeight(available > 0 ? Math.floor(available) : MIN_PANEL_HEIGHT);
```

宽度**不用量**：`inset-x-0` 直接让浮层与触发器等宽。

#### 顺带去掉重复的城市名

行里原本是「IANA 标识 + UTC 偏移 + 城市名」，可 `Africa/Abidjan` 旁边又写
`Abidjan` —— 纯重复，却吃掉 ~80px。去掉后实测**最长的标识也不截断**
（`America/Argentina/Buenos_Aires`，30 字符，`scrollWidth === clientWidth`）。

#### 实测（真实弹窗）

| | 值 |
|---|---|
| 浮层 | left 21 / right 379（**358px = 触发器宽**）、top 106 / bottom 305 |
| 头部 | 12 → 98（**完全可见**，未被盖住） |
| 展开前后弹窗高度 | 366 → 366（不变） |
| 最长 IANA 标识 | 未截断 |

交互全链路仍通过：打开 → 搜索 → 选中（加进清单并收起）→ 再打开 → 点入口切换收起
→ 点外面收起。深浅色都看过。

### D30 一轮三条：输入框字小一号、时区名去掉城市、删除改减号

用户这一轮提了三件事（外加把「删除的叉改为减号」重复强调了一次）。

#### ① 输入框里的文字缩小一号

主页的转换输入框原本是 `text-sm`（14px）。契约 §2.2 的字号契约写得很清楚：

| 层级 | 字号 | 用途 |
|---|---|---|
| 正文 | **12px** | 时间字符串、**输入值** |

也就是说「输入值」本来就该是 12px —— 实现里用了 14px，**与自己的契约不一致**。
改成 `text-xs`（12px）之后，32px 高的框里不再被一串时间戳抢戏，
输入值与第 2 行的「时间字符串」也回到了同一档。

#### ② 时区名不再显示「可读地名」

清单第 1 行原本是：

```
(UTC+08:00) Asia/Shanghai - Beijing, Shanghai
```

`Asia/Shanghai` 里**已经带了城市**，再补一个「Beijing, Shanghai」纯属重复
（这跟上一轮 D29 里去掉候选行的城市名是同一个道理）。

于是 `formatTimezoneLabel` 回到最简形态：

```ts
export function formatTimezoneLabel(epochMs: number, timezoneId: string): string {
  return `(${formatUtcOffsetLabel(epochMs, timezoneId)}) ${timezoneId}`;
}
```

`getTimezonePlaceName`（拼「城市, 末段」的那个函数）随之**没有调用方了** ——
直接删掉，避免留一个没人用的导出。

**页面内浮层同步**：它渲染的是同一个标签（`(UTC+08:00) Asia/Shanghai`），
所以 `ZoneRow.placeText` 与 `.tl-label-place` 一起删掉 ——
契约里「主页与页面内浮层使用同一套格式」这条要求的就是一致。

**搜索框**跟着改：提示语从「Search city, region or UTC offset…」改成
「**Search time zone or UTC offset…**」—— 候选行里已经不显示城市了，
提示语不该再承诺一个看不到的东西。
**搜索能力本身没变**：输入 `Beijing` 仍然命中 `Asia/Shanghai`
（`searchText` 里含城市与缩写），只是不再宣传它。

#### ③ 删除的叉改成减号

`TimezoneRow` 与 `FormatList` 的删除按钮都从 `X` 换成 `Minus`。

语义上更贴：叉 = 「关闭 / 取消」，减号 = 「从清单里移除」——
iOS 列表里的移除符号就是减号（iOS 照片 App 的「移除」角标）。

### D31 编辑带字号 + 格式列表的编辑图标对齐

用户：「编辑格式的输入框字体也需要减小。格式列表的编辑图标全部纵向对齐」。

#### ① 编辑带的输入框 → 12px

与上一轮主页转换输入框的改动是同一件事：字号契约 §2.2 把「**输入值**」归在
正文 **12px** 那一档，编辑带的两个输入框（名称 / 格式串）之前是 14px。
两个都改成 `text-xs` 后，编辑带里 32px 高的框不再被大字号撑着，
预览那一行也不再被压。

#### ② 编辑图标「纵向对齐」= 落在同一条竖线上

先量，才知道问题在哪（真实弹窗，3 行格式）：

| 行 | 编辑按钮 x | 删除按钮 x |
|---|---|---|
| ISO 8601（第 1 行，**无删除键**） | **355** | — |
| US Date | **329** | 355 |
| Readable | **329** | 355 |

第 1 行没有删除按钮（约束 46：至少保留 1 条），于是它的编辑图标**单独右移了
26px**（24px 按钮 + 2px 间隙）—— 三支铅笔排成了**两列**。

修法：**第 1 行留一个与删除按钮同尺寸的空位**（`h-6 w-6` 的空 `span`，
`aria-hidden`）：

```jsx
{index === 0 ? (
  <span aria-hidden="true" className="h-6 w-6 shrink-0" />
) : (
  <Button …><Minus /></Button>
)}
```

这样：

- 空位不可见、不可点、读屏也读不到（`aria-hidden`）—— 第 1 行**依然没有删除按钮**；
- 但所有行的编辑图标都落在 **x = 329** 这一条竖线上；
- 沿用本项目已有的「同尺寸占位」手法（见约束 12-g-b 的站点开关占位）。

另一种做法是把删除键排到编辑键**左边**，让编辑键永远在最右 —— 一样能对齐，
但「删除」被挤到铅笔左边不合常规（删除通常是最后一个），所以没选。

实测：修完后三行的编辑按钮 x 全部 = 329。

### D32 删除按钮：回到垃圾桶，并把操作区收成「行尾一列」

用户：「当前用减号当删除按钮的方式以及布局，总感觉有点怪怪的。搜索一下业界的优秀做法、最佳实践」。

#### 先查业界怎么说

| 符号 | 业界含义 | 出处 |
|---|---|---|
| 🗑 垃圾桶 | **删除 / 移除**（最通用） | Icon Testing Guide：「Trash can: Delete or remove」；Material `delete`；GitHub / Notion / Linear 的行尾都是垃圾桶 |
| ✕ | **关闭 / 取消** | 社区共识：「X means close this thing」 |
| ⊖ 圆圈减号 | **从列表里移除**（不是删除内容） | Material `remove_circle`；iOS「移除」角标 —— **带圆圈**的减号 |
| − 裸减号 | 减一 / 折叠 / 缩小 | 语义最弱，最容易被读成「折叠」 |

NN/g《Dangerous UX: Consequential Options Close to Benign Options》：
破坏性动作 MUST 与无害动作**拉开距离**并用**冗余视觉信号**区分
（Sonos 的做法：破坏性按钮前多留一点空格）。

行内操作的桌面端主流（GitHub / Linear / Notion）：操作在**行尾**，悬停才显现。

#### 现在的毛病（实测）

```
时区行： ⠿ (UTC+08:00) Asia/Shanghai        −      ← 删除在第 1 行
         2026-12-21 21:41:28                ⧉      ← 复制在第 2 行
格式行： ⠿ ISO 8601 [YYYY-MM-DD HH:mm:ss]  ✎ −    ← 两者都在第 1 行
```

1. **裸减号**语义最弱；
2. **两个列表的布局不一致**（时区：删除在上、复制在下；格式：都在上）；
3. **✎ 与 − 相距 2px** —— 危险操作贴着无害操作；
4. **第 1 行的铅笔右边空了 26px**（上一轮为对齐留的空位）→ 看着像少了个按钮。

#### 改法

**图标**：减号 → **垃圾桶**（`Trash2`）。

**布局**：两个列表的按钮都收进**行尾同一列**，删除**排最后**、与无害动作之间留
**8px**（`gap-2`）：

```
时区行： ⠿ (UTC+08:00) Asia/Shanghai
         2026-12-21 21:41:28          [⧉]   [🗑]
格式行： ⠿ ISO 8601 [YYYY-MM-DD HH:mm:ss]  [✎]  [🗑]
```

时区行的操作区放到**第 2 行**（时间串那一行）—— 复制按钮复制的就是这串时间，
放在旁边一眼可知；删除跟在它后面（最右）。

**「至少保留一条」**：按钮**一直渲染**，只剩 1 条时**禁用 + tooltip 说明**
（`At least one time zone is kept` / `At least one format is kept`）。

- 按钮一直渲染 → 布局永远稳定（MUST NOT 靠「少一个按钮」或「留空位」对齐）；
- 禁用 + 说明 → 用户知道**为什么**不能删。

实现上用 `aria-disabled` 而不是原生 `disabled`：**原生禁用的按钮不派发指针事件**
→ tooltip 弹不出来，用户永远看不到原因。

> 顺带修正了一条旧规则：早先是「**第 1 行**不能删」（FR-039 的实现），
> 那既不是「至少保留 1 条」的本意，也说不清为什么。现在按**「删掉就没了」**判断：
> 只剩 1 条时那一条不可删。

#### 实测（真实弹窗）

| | 值 |
|---|---|
| 时区行（2 条） | 第 2 行右侧 `[⧉] [🗑]`，间距 8px |
| 时区行（1 条） | 删除键 `aria-disabled=true` + 变淡，tooltip「At least one time zone is kept」，点击无效 |
| 格式行 | `[✎][🗑]` 间距 8px，所有行的编辑图标 x 全部 = 323（对齐） |
| 格式行（1 条） | 删除键禁用 + tooltip「At least one format is kept」，点击无效 |

### D33 删除确认回到「同一行」（设置页 = 首页）

用户：「设置页中格式列表点击垃圾桶删除按钮后，是在下一行显示，这种显示方式和首页中点击时区列表删除图标的处理不一样，改为和首页的处理方式一致，显示在同一行」。

#### 之前的两套做法

| | 按钮在哪一行 | 确认条出现在哪一行 |
|---|---|---|
| 首页 · 时区行 | 第 2 行（时间串那一行） | **同一行**（原地替换操作区） |
| 设置 · 格式行 | 第 1 行（名称 + 格式串那一行） | **下一行**（第 2 行，顶掉预览） |

同一个弹窗里两套确认方式 → 看着像两个产品拼起来的。

#### 改法

确认条**原地替换操作区**（约束 47），设置页的格式行也就与首页一致了：

```
第 1 行： [名称][格式串]              [✎][🗑]     ← 正常态
第 2 行： 预览

第 1 行： [名称]      Delete this format? [Delete][Cancel]   ← 确认态
第 2 行： 预览
```

顺带解决了一个副作用：确认条比一整行还宽，**格式串**会把**格式名**挤成
「US…」（实测）。所以确认态下**不渲染格式串** —— 名字才是「删的是哪一条」的
关键信息，第 2 行的预览保持不变。

实测（真实弹窗）：确认条的 y = 142，行顶 = 133 → **同一行** ✓；
行高不变（61px），行数不变，预览仍在第 2 行 ✓。

### D34 编辑入口 = 名称本身（删掉那支铅笔）

用户：「设置页中格式列表的编辑按钮感觉怪怪的。搜索一下业界的最佳实践」。

#### 业界怎么说

| 来源 | 结论 |
|---|---|
| **Invoca 设计系统**（inline editing，TITAN-INLINE-02） | 「**单击即可编辑的值不需要单独的编辑图标**；只有误点代价高、或与别的点击目标**共享同一块空间**时才配图标」 |
| **PatternFly**（inline edit 规范） | 点铅笔切换该行进入编辑态 —— 合法，但铅笔通常**悬停才显现** |
| **Designpedia**（inline editing） | 可编辑的值平时「看起来一样」，用**一个提示**表明可编辑：铅笔图标、hover 高亮、虚线下划线 |
| **JSBits** | 「**不要把编辑入口只藏在 hover 里**」—— 悬停提示只是**额外**信号，元素本身必须可 Tab 聚焦、有标签 |
| **ux.stackexchange** | 「每行都放一支铅笔会**视觉重复**」 |

#### 之前为什么怪

```
⠿ ISO 8601 [YYYY-MM-DD HH:mm:ss]        [✎]  [🗑]
```

- 铅笔在**最右端**，离它编辑的「ISO 8601」隔着一整行；
- 铅笔紧挨垃圾桶 → 两个小图标像「一对操作」，铅笔的语义被淹没；
- 每行一支铅笔 → 视觉重复；
- 而**名字本身点了没反应** —— 用户真正想改的就是它。

#### 改法：名字就是编辑入口

```
⠿ ISO 8601 [YYYY-MM-DD HH:mm:ss]            [🗑]
   └ 点它进编辑              └ 点它进编辑（聚焦格式串那一栏）
```

- **删掉铅笔图标**（`lucide-pencil` gone）→ 行尾只剩垃圾桶，与**首页时区行同款**
  （右端一个破坏性动作）；
- 名称是一个**真正的 `<button>`** → 可 Tab 聚焦、Enter 可触发（JSBits 的要求）；
- 悬停时**下划线** + tooltip「Click to edit」（Designpedia 的三种提示里选 hover +
  下划线这一组）；
- 格式串（行内代码样式）**也是**编辑入口，点它进编辑并**聚焦格式串那一栏**
  ——「点哪改哪」（契约 48-d）。

格式串外面包了一层可点的按钮（`<button><code>…</code></button>`），
`<code>` 语义保留（契约 45 的「等宽字体的行内代码样式」不变）。

#### 实测（真实弹窗）

| | 值 |
|---|---|
| 铅笔图标 | 不存在（`hasPencil: false`） |
| 名称 | `<button>` ✓ |
| 点名称 → 编辑态聚焦 | `Format name` ✓ |
| 点格式串 → 编辑态聚焦 | `Format string` ✓ |
| 悬停名称的 tooltip | 「Click to edit」 ✓ |

### D35 时区上限 3 → 5（放宽章程的一条「附加约束」）

用户：「将时区上限由 3 个改为 5 个」。

#### 为什么值得放宽

「最多 3 个时区」是 v0.3.0 的继承值，章程「附加约束 · 时区配置」也这么写
（澄清裁决 2026-12-20 还专门把它**恢复**成 3）。但 3 条在真实使用里偏紧 ——
跨时区协作的人常要同时盯 4~5 个城市（自己 + 客户 + 值班）。

| | 3 条 | 5 条 |
|---|---|---|
| 弹窗高度 | 装得下 | 装得下（清单自己滚，见 D38） |
| 搜索面板的「Recent」 | 3 条刚好满 | 仍是 3 条（`MAX_RECENT_TIMEZONES` 不动） |
| 清单行高 | 不变 | 不变 |

#### 章程偏离 MUST 是显式的

这是一次**对章程的放宽**，按「偏离 MUST 是显式的」：

- `spec.md` 的「章程偏离说明」新增一行（附加约束 · 时区配置）；
- 章程本身修订（v1.4.0 → **v1.5.0**），「最多 3 个」→ 「最多 **5** 个」；
- 用户本轮明确要求 → 视为批准。

代码上只有一处真源：`MAX_TIMEZONES`（`shared/constants.ts`）= 5。
拒绝提示、禁用态、存储读回时的截断都从它派生。

### D36 上限提示 MUST **常驻可见**（不藏在 hover 里）

用户：「已经添加到最多个数时区后，下面的按钮不可按时，需要在合适的地方说明最多只能
添加 5 个。不然用户不知道为什么突然不能点击了，会觉得很奇怪」。

#### 之前的毛病是**两层**的

1. 入口按钮用的是**原生 `disabled`** → 浏览器**不派发指针事件** → Radix 的 tooltip
   根本弹不出来 → 用户只看到一个突然变灰的按钮；
2. 就算 tooltip 弹得出来，**原因也只在 hover 之后**才出现 —— 用户不 hover 就不知道。

#### 改法

- `aria-disabled` 代替原生 `disabled`（同删除按钮的做法，契约约束 25）→ tooltip 恢复；
- 入口**上方常驻一行**说明：`5 of 5 time zones used — remove one to add another.`

```
┌──────────────────────────────────────┐
│  (UTC+08:00) Asia/Shanghai            │
│  2026-12-21 23:47:02          ⧉  🗑 │
├──────────────────────────────────────┤
│  5 of 5 time zones used — remove one  │  ← 常驻可见
│  ┌────────────────────────────────┐  │
│  │ + Search a time zone to add…   │  │  ← 灰着（aria-disabled）
│  └────────────────────────────────┘  │
└──────────────────────────────────────┘
```

业界依据：Airbnb / GitHub 的「已达上限」都用**常驻说明 + 置灰控件**的组合，
把原因摆在控件**旁边**而不是藏在 tooltip 里 —— tooltip 是「补充」，不是「唯一出口」。

### D37 格式串的「怎么写」说明书 —— 浮窗 + 记号表 + 可点整串

用户：「在配置日期时间格式化字符串时，需要一个按钮或者图标，点击这个图标之后，有一个
浮窗，可以用表格的方式把常见的格式以及说明展示出来，提示用户应该怎么配置」。

#### 入口放在**输入框里面**

同转换输入框里的刷新键（契约约束 50-c）：它作用于**这一个**输入框
（记的是这个框能写什么）→ 按钮压在框的右端，输入框留 `pr-8`。
并排着放，它就成了另一个控件。

#### 浮窗为什么用 Radix `Popover`（而不是自绘）

| | 自绘浮层（时区搜索面板的做法） | Radix `Popover`（本轮选择） |
|---|---|---|
| 跑出卡片 | 卡片 `overflow-hidden` → **会被裁掉** | portal 到 `document.body` → 跑得出去 |
| 高度 | 要自己量（`useLayoutEffect`） | `--radix-popover-content-available-height` 直接给 |
| 空间不够 | 要自己判断向上翻 | Radix 自动翻 |
| 越界 | 自己兜底 | 画布是裁剪祖先 → 落在画布内 |

面板要**跑出格式列表的卡片**（卡片 `overflow-hidden`），所以自绘反而更麻烦；
而 `Popover` 的高度封顶与碰撞处理是白拿的。

⚠️ 与「时区选择面板」不冲突：那张面板 MUST 与触发器**同宽**、MUST NOT 超出画布，
所以它自绘（约束 31 / 34-f）；这里是**说明书**，宽度自由。

#### 浮窗里放什么

- **上半部分：记号表**（记号 | 作用 | 示例）—— 19 个记号全列；
- **下半部分：常用整串**（ISO / 美式 / 欧式 / 带毫秒 / 带偏移 / 只有时间 / 只有日期），
  每条带**实时预览**，**点一下直接填进输入框**（并把焦点还回去）。

只给记号表 → 用户还得自己拼；给整串且能一键填入 → 用户拿到的是**现成的答案**。
说明书的数据放在 `lib/format-tokens.ts`，与引擎的记号集**分开**（引擎管「认不认得」，
说明书管「怎么解释」），单测断言两者同步。

### D38 5 个时区把弹窗撑破了 —— 画布也要限高

5 个时区 + 上限说明一行 = 内容高 **623px** > 弹窗上限 560px。实测：文档冒出
**滚动条**（文档滚动高度 623px），底部的「添加时区」入口被裁掉 —— 而那正是
「已达上限」的提示所在。

#### 为什么会这样

`body` 是 `display: flex` 且 `height: auto` → 它的主尺寸**不确定** → 在 flex 布局里，
子项的**百分比** `flex-basis`（画布的 `flex-1` = `0%`）会退化成「内容尺寸」：
画布 = 623px（内容自然高度）。`body` 的 `max-height: 560px` 只把**结果**裁到 560，
**不参与**中间的布局 → 画布仍按 623 排版 → 内容溢出。

#### 改法：画布也限高（同一个值）

画布一旦限高，它的高度就成了**确定值** → 画布内部的 flex 布局随之确定 →
多出来的行由**清单区**（`flex: 1 1 auto` + `min-height: 0` + `overflow-y: auto`）接管，
**清单自己滚**，文档高度回到 560px。

```
--popup-max-height: 560px;   /* 一个值，两处用 */
body          { max-height: var(--popup-max-height); }
[data-popup-canvas] { max-height: var(--popup-max-height); }
```

内容不足 560px 时画布仍是自己的高度 → 弹窗**随内容收缩**（约束 2 不变）。

---

### D39 时区上限 5 → 4（收紧章程的一条「附加约束」）

用户：「最大时区数由 5 改为 4。」

#### 为什么值得收紧

D38 刚把画布限高到 560px 才好用：5 行时区 + 一行上限说明 = 623px → 靠限高 + 清单
自滚才压回 560px。收到 4 行后，同样的布局有 ~110px 余量，清单不必那么频繁地滚动，
「添加时区」入口也更容易一直露在视野里。

#### 章程偏离 MUST 是显式的

这是一次对章程**附加约束**的**收紧**（不是放宽）：

- `spec.md` 的「章程偏离说明」把该行由「放宽到 5 个」改为「放宽到 **4** 个」；
- 章程本身修订（v1.5.0 → **v1.6.0**），「最多 5 个」→ 「最多 **4** 个」；
- 用户本轮明确要求 → 视为批准。

代码上仍只有一处真源：`MAX_TIMEZONES`（`shared/constants.ts`）= 4。
拒绝提示、禁用态、存储读回时的截断都从它派生 —— 改一个数字，全链路跟着变。

### D40 Date & Time 改用**日期时间选择控件** + 输入时区选择框

用户：「Date & Time 输入框改为类似于 openreplay.com/tools/timestamp-converter 这种用日期
时间选择控件的，并且在输入框右边放一个选择框，选择时区。」

#### ① 控件形态：原生 `<input type="datetime-local">`

先查现成做法：openreplay 的 timestamp converter 的「Date and time」用的就是
`<input id="dateInput" type="datetime-local" step="1">` —— **原生**控件。

原生控件同时满足用户提的两点要求：

- **分段可单独键入**年 / 月 / 日 / 时 / 分 / 秒（Chrome 的分段编辑器）；
- **点控件选择**：右侧自带日历 + 时钟图标，点开就是日期时间选择器。

| | 原生 `datetime-local` | 自建 Calendar + 时间下拉（shadcn） |
|---|---|---|
| 新增依赖 | **零** | `react-day-picker` |
| 与 openreplay 一致 | ✅ | ❌ |
| 外观 | 由系统决定（深浅色跟随） | 完全自绘 |
| 代码量 | 1 个 `type` + 几个样式 | 日历 + 时间选择 + 状态机 |

代价是**输入的形态被固定**成 `YYYY-MM-DDTHH:mm(:ss)` —— 不再能按用户格式串键入。
这正好把「输入」与「输出」分了工：**格式串列表仍然决定时区清单的输出渲染**
（FR-036 不变），**输入**则由「墙上时间 + 输入时区」这一对决定。

#### ② 时区选择框：复用 `TimezoneCombobox` 的面板机制

契约约束 31~33 已经把这条路定死了：MUST NOT 用 Radix `Select`（改 `body`）、
MUST NOT 用原生 `<select>`（FR-060：原生控件会抢系统焦点、导致弹窗关闭），
MUST 用**自绘浮层 + Command 搜索**。所以新选择器**复用现有 `TimezoneCombobox`
的面板**（Recent + 洲分组 + 多维搜索 + UTC 偏移），只换触发器：

- 清单里的入口：虚线「+ Search a time zone to add…」→ 面板**向上**展开（贴着清单上沿）；
- 输入框左侧：紧凑按钮（显示当前 IANA 标识）→ 面板**向下**展开（浮在时区卡片上方）。

⚠️ **「下拉宽度 = 触发器宽度」这条业界默认在本例不成立**：新触发器只有 ~148px，
而候选行带 IANA 标识（最长 30 字符，如 `America/Argentina/Buenos_Aires`）→
同宽必然截断（约束 34-g 的目标正是不截断）。所以面板取**固定 260px**并与触发器
**左边缘**对齐 —— 仍然完全落在画布内，且不会把画布右缘切掉。

> **位置**：用户先要求「在输入框右边」，随后改为「**放左边**」→ 触发器在输入行的
> **左端**，面板也相应改为**左对齐**。语义上它是「输入的修饰」（用哪个时区读这个
> 时刻），放在左边读起来更顺。

#### ③ 输入时区记在本地

`settings.inputTimezone`（`chrome.storage.local`）—— 章程「附加约束 · 数据存储」要求
所有用户配置仅存本地；用户也明确选了「记住」。缺省 = **浏览器本地时区**
（与「首次使用把本地时区写成默认时区」的做法一致）。

#### ④ 「墙上时间 + 时区」→ Unix 毫秒

记号引擎里已有「本地时区的墙上时间 → epochMs」（`localWallTimeToEpochMs`，
含 DST 两遍纠偏）。本轮把它**泛化**成 `wallTimeToEpochMsInZone(parts, timezoneId)`，
本地时区只是它的一个特例 —— 显式时区的版本必须自己做 DST 纠偏：
同一个墙上时间在夏令时切换前后可能对应两个不同时刻（取浏览器原生行为的那一个）。

#### ⑤ 浏览器实测（Chrome 158 + CDP，无新增依赖）

装载 `build/chrome-mv3-prod/` 后量到的**真实几何**：

| 项 | 实测 |
|---|---|
| 画布 | 400 × 348（清单为空时；内容驱动，上限 560） |
| 日期时间输入框 | x=21，**宽 204**，右边缘 225 |
| 刷新键 | x=169..193（**距输入框右边缘 32px**） |
| 时区选择框 | x=231..379（距画布右缘 21px） |
| 时区浮层 | 119..379 × 177..**346**（**完整落在画布内**） |

**原生选择器图标的位置**（关键）：实测 Chrome 把 `datetime-local` 的日历图标
**固定画在输入框最右端** —— 加 `padding-right` 只会把**文字**推远，图标**不动**。
所以刷新键 MUST 排在图标**左边**：输入框留 `pr-16`（64px）、刷新键置于 `right-8`
（32px），两者之间留 4px 的缝。

**浮层高度 MUST 按可用空间限高**：画布是**内容驱动**的（清单只有 1 条时画布仅
348px），固定 280px 的浮层会**超出画布下边缘** → 被画布的圆角裁掉（实测）。
改为「画布下边缘 → 触发器下边缘」的可用空间（实测 169px）→ 浮层完整落在画布内。

**功能实测**（同一墙上时间 `2026-12-16 16:13:20`）：

| 操作 | 结果 |
|---|---|
| 输入时区 = Asia/Shanghai | 清单里 Asia/Shanghai 显示 `2026-12-16 16:13:20` ✓ |
| 输入时区切到 America/New_York | **墙上时间不变**（仍是 16:13:20），Asia/Shanghai 变成 `2026-12-17 05:13:20` ✓（+13h） |
| 点刷新 | 回填所选时区下的当前时刻（纽约 = UTC−5）✓ |
| 选中的输入时区 | 已写入 `settings.inputTimezone` ✓ |

### D41 夏令时边界：改成与浏览器**完全一致**的「墙钟匹配」算法

原先的「两遍纠偏」（先取墙上时间处的偏移、反推一次、再取候选处的偏移）
在**重复的小时**（夏令时回拨，`01:30` 出现两次）上会取到**较晚**的那一个，
与 Chrome / V8（ES 规范）**不一致**。

#### 怎么确认的

用 Node（与 Chrome 同为 V8，ES 规范实现）当参照，对 19 个时区 × 2 年 ×
**全部切换点 ±5 小时**（30 分钟粒度）+ 随机样本共 **2468 个**「墙上时间」，
逐个比对不同规则的输出：

| 规则 | 与浏览器不一致的样本 |
|---|---|
| 单次猜测（只用墙上时间处的偏移） | 101 |
| 两遍纠偏（原实现） | 5 |
| Luxon 的 `fixOffset` | 5 |
| **±24h 探测 + 墙钟匹配 + 取较早者（本轮采用）** | **0** |

#### 采用的规则

1. 取墙上时间前后各 24 小时处的偏移 → 两个候选瞬时；
2. 候选瞬时在目标时区下的**墙钟**与输入一致 → 该时刻**存在**；
   两个都一致（重复的小时）→ 取**较早**的；
3. 都不一致（不存在，前跳）→ 用「切换前」的偏移顺延（`02:30` → `03:30`）。

⚠️ 这条规则同时**修正了既有的本地时区解析**：原先「格式串优先 / ISO 兜底」那条
路径用的也是两遍纠偏，在本地时区遇到重复小时时会与浏览器差一小时 —— 现在一致了。

#### 顺带的设计取舍

- **格式串列表不再参与输入解析**（只管输出渲染）。输入是日期时间选择控件给出的
  墙上时间，形态固定 ——「输入」与「输出」从此分家：输入 = 墙上时间 + 输入时区，
  输出 = 用户自维护的格式串。
- **`parseDateTimeInput`（引擎层的「格式优先 / ISO 兜底」）保留**：它仍是记号引擎的
  公开能力（格式串解析），只是主页不再走这条路。

### D42 缺陷修复：刷新键与**原生日历图标**重叠（UA 自绘控件的位置不可写死）

用户反馈：「刷新按钮和控件按钮重叠了」。

#### 复现与定位

在**有头** Chrome 159（不是无头！）里复现，并用「隐藏原生日历图标 → 与原图逐像素
diff」量出它的真实位置：

| 元素 | 位置（CSS px，输入框右边缘 = 225） |
|---|---|
| 原生日历图标（真机） | 192.5 ~ 202.3 → 距右边缘 **23 ~ 33px** |
| 原生日历图标（**无头** Chrome） | 距右边缘 **14 ~ 24px** |
| 刷新键（当时 `right-8`） | 169 ~ 193 → 距右边缘 **32 ~ 56px** |

刷新键的右边缘（193）压进了图标的左边缘（192.5）→ 两个按钮黏在一起。

⚠️ **根因不是「差了几个像素」，而是「拿 UA 自绘控件的固定偏移去定位我们的按钮」**：
那个图标是浏览器画的，位置与宽度随 **Chrome 版本 / 操作系统 / 语言 / 显示缩放**
而变。第一版的几何数据还是在**无头** Chrome 里量的（图标更靠右），换到真机就压上了。

#### 改法：不让 UA 画它，自己画一个

- `src/style.css`：`input[data-native-picker-hidden='true']::-webkit-calendar-picker-indicator { display: none }`
- `src/components/ConverterInput.tsx`：自建 lucide `Calendar` 图标按钮，调
  `input.showPicker()` 打开**同一个**原生选择器（抛错则退化为聚焦输入框）；
  两个按钮各占 24px 槽位（刷新键 `right-1`、日历键 `right-7`），输入框留 `pr-14`。

→ 选择体验**完全不变**（还是 Chrome 那个原生日期时间选择器，分段键入也照旧），
但两个图标的相对位置**完全由我们控制** → 任何平台 / 版本都不会再压。

#### 实测（修复后，有头 Chrome 159）

- 原生日历图标：**已消失**（截图核对）；
- 自建日历键 173~197、刷新键 197~221 —— 各 24px，**零重叠**；
- 点日历键：`showPicker()` **未抛错**。

### D43 输入框改成**草稿** + 应用键；两个时区选择框共用 Recent

用户反馈一轮（2026-12-25）三条：

1. 在输入框后面加一个按钮，**只有点击它**才更新下面时区的值（图标由用户拍板 → `→`）；
2. 时区选择框的宽度与**下面**的时区选择一致；
3. 两个时区选择框**共用 Recent**，一个更新后另一个也更新。

#### ① 「草稿 + 应用键」

输入框改成**草稿**：打字不改清单，点 `→` 才提交。

| 操作 | 是否立即生效 | 理由 |
|---|---|---|
| 打字 | ❌ 需点 `→` | 高频动作 → 显式提交才不吵 |
| 点刷新键 | ✅ | 低频、明确（「给我现在」） |
| 换输入时区 | ✅ | 低频、明确（一次选择） |
| 点 `→` | ✅ | 就是它 |

⚠️ **不能用失焦提交**（契约约束 59）：弹窗在「任何部件被激活」时即销毁，
靠 `blur` 提交必然丢值 —— 所以必须有**显式**的提交动作。

「有未应用的改动」用**实心样式**表达（`bg-primary`），否则用户改完就忘了点。

**已应用**快照按方向各存一份（`{timestamp, datetime, timezoneId}`）：

- 比「草稿 vs 已提交文本」而不是「草稿 vs 已提交时刻」—— 后者在两个方向的预填
  精度不同（时间戳方向到毫秒、日期时间方向到秒）→ 精确比较会**一开弹窗就误亮**；
- 按方向分开 → 切换方向时另一份不动 → **切换方向不会误亮**。

#### ② 宽度：触发器 136px，浮层**整行宽**

- **浮层**：从写死的 260px 改成**整行宽**（量触发器所在那一行的宽度）→
  与下方「添加时区」的浮层（同样是整行宽）**左右边缘完全对齐**（实测 21~379px）。
- **触发器**：148 → **136px**。这一条是被逼出来的：Date & Time 那一行要塞下
  时区框 + 输入框 + `→` 三样东西，而**原生 `datetime-local` 的显示宽度随语言而变**：

| 语言 | 显示文本 | 宽度（canvas 实测 12px） |
|---|---|---|
| 当前（24 小时制） | `2026/12/25, 21:55:42` | ~121px |
| **最宽的英文（12 小时制）** | `12/25/2026, 09:55:42 PM` | ~145px |

  输入框的可用文字宽度 = 输入框宽 − `pl` 10px − 两个小按钮 56px = **136px**
  → 英文格式**本来就裁掉一点**。加一个 24px 的按钮只会更糟。

  所以：**触发器 148→136px + 输入框内的两个小按钮 24→20px** →
  输入框 202→190px，可用文字宽度 **136px（与加按钮之前完全一样）** → 任何语言都不比现在差。

#### ③ Recent 共用

「添加时区」与「输入时区选择器」写的是**同一个**存储键
（`settings.recentTimezones`）。面板是**常驻挂载**的（展开时才渲染内容，组件一直在树上），
只在挂载时读一次的话，另一边改完它不会更新 → 改为订阅
`chrome.storage.onChanged`（`shared/storage.ts` 里**既有**的机制，无需新造发布订阅）。

另外：输入时区选择器里的选择**也**记进 Recent —— 否则两个选择框看到的不是同一份数据。

#### 顺带修掉的一个竞态

启动时读到的存储可能比用户的操作**更晚**回来（首次使用要初始化扩展存储，
读一次可能上百毫秒）→ 那时若无脑回填预填值，用户刚选好的时区与刚输入的墙上时间
会被**静默改写**。加一个「用户动过输入区」的闸门（`inputTouchedRef`）：动过就不回填。

> ⚠️ 验证时踩到的坑：`Extensions.loadUnpacked` 会把扩展装进**用户的默认 profile**，
> 于是上一轮验证留下的 `settings.inputTimezone` 会影响下一轮 → 验证脚本必须先
> `chrome.storage.local.clear()` 再**重载页面**，否则测出来的现象是假的。

### D44 缺陷修复：两个时区选择框的 Recent「看起来」没共用

用户反馈：「我现在看到这两个时区选择框的 recent 值没有共用了，我在上面加了以后，
下面看不到。」

#### 复现与定位

数据**确实是共用的**（存储里只有一份 `settings.recentTimezones`，两个面板读的是它）。
但「下面那个浮层」（添加时区）会把**已经在清单里**的 Recent 条目**藏掉**：

| 场景 | 上面（输入时区）的 Recent | 下面（添加时区）的 Recent |
|---|---|---|
| 上面选 `Asia/Shanghai`（**清单里本来就有**） | `Asia/Shanghai` | **空** ← 用户看到的 |
| 上面选 `Asia/Tokyo`（清单里没有） | `Asia/Tokyo`, `Asia/Shanghai` | `Asia/Tokyo`（`Shanghai` 被藏） |

根因：`TimezonePanel` 的 `recentItems` 有一句
`.filter((item) => !listedIds.has(item.id))` —— 早先的规则「`Recent` 组 MUST NOT
与洲分组重复 → 只收**不在清单里**的最近使用项」（契约约束 36，源头是更早一轮
用户反馈 D16-a 第 5 条「已添加的时区留在原洲分组」）。

**这条旧规则与新需求「共用 Recent」直接冲突**：输入时区通常**本来就在清单里**
（默认就有本地时区）→ 上面选了，下面就是空的 → 看着像两边的数据不是一份。

#### 改法（用户拍板：允许重复）

1. 去掉那句过滤 → `Recent` 组展示**全部**共享条目；清单里已有的带对勾、不可再选；
2. 洲分组**照旧**（已添加的时区仍留在原洲分组）→ 同一时区在浏览态可能**出现两次**
   （用户明确选择「允许重复」）；
3. ⚠️ **cmdk 是按 `value` 追踪「当前选中项」的** —— 同值条目出现两次时，悬停其中
   一条会**两条一起高亮**（实测：`['Europe/Berlin', 'Europe/Berlin']`）。
   → `Recent` 组的条目改用带前缀的 `value`（`recent:<id>`），显示文本与
   `onSelect` 传出的时区 ID 不变 → 高亮只落在被悬停的那一条上。

### D45 上面那个浮层也用同一套「置灰 + 打勾」

用户反馈：「上面的时区选择框也做成下面的一样。如果选择了，就将选择的置灰，并打勾。」

两个浮层的**标记含义不同**，但**外观必须一致**：

| 浮层 | 置灰 + 打勾的是 | 含义 |
|---|---|---|
| 添加时区（下面） | **已在清单里**的时区 | 加过了，不能再加 |
| 输入时区选择器（上面） | **当前选中的**那个 | 已经是当前值，再选没意义 |

实现：`TimezonePanel` 多一个 `currentId`（输入时区选择器传当前值）→ 候选的
`disabled` / 置灰 / 对勾由 `listedIds.has(id) || currentId === id` 决定。

⚠️ 对勾的**无障碍名称 MUST 区分**两种含义：`Already added` / `Currently selected`
（否则读屏用户听到的是「已添加」，但那个时区其实没在清单里）。

⚠️ **清单里的时区在上面仍然照常可选**（FR-065：输入时区与清单相互独立）——
用户在下面把 `Asia/Shanghai` 加进清单后，上面照样能把它选成输入时区。

### D46 格式选择改为**全局一份**；标签页不再继承弹窗的尺寸

用户反馈（2026-12-26，五条）：

1. 「时区列表顶部选择了格式化样式后，不管切换到哪个网站，都使用相同的选择，不用为每一个网站记录选择。」
2. 「编辑格式化字符串时，名字输入框占用的宽度减小，增加格式字符串输入框的宽度。」
3. 「格式化字符串点击问号后弹窗中『View all tokens』要更明显一点。」
4. 「点击『View all tokens』后打开的页面样式有点奇怪，只占了左边页面的一部分，并且无法滚动。」
5. 「点击 COMMON FORMATS 下的某一项后，同时替换名字和格式字符串。」

#### ① 格式选择：按站点 → 全局

早先按站点分别记（`settings.siteFormat` = `origin → formatId` 的映射，FR-048/049）。
用户明确不要：「不用为每一个网站记录选择」。

**判断**：格式是「**整张清单怎么写**」的设置，与「时区清单」「自动消失时长」同类 ——
是**一份**配置，不是「这个网站怎么写」的设置。按站点记只会带来两个后果：
换网站时格式莫名其妙地变、以及存储里多出一张用不上的表。

**取舍**：

| 方案 | 结论 |
|---|---|
| 删掉按站点的表，改为**一个**全局键 `settings.selectedFormatId` | ✅ 采纳 |
| 保留按站点的表，但让所有站点共用第一项 | ❌ 等于多存一份用不上的数据 |
| 保留按站点记忆，只是不再新增 | ❌ 用户要的是「不按站点记」，不是「不新增」 |

**迁移**：旧的 `settings.siteFormat` **一次性删除**，**不做值迁移** ——
那张表**没有时间戳** → 无法判断「用户最近用过哪个格式」。猜一个会把用户看到的
格式改成他没选过的那个；宁可回落到列表首项（那是**可见**的默认值，比「悄悄变了」
好）。实测：迁移后存储里只剩 `settings.timezones`，旧键消失。

#### ② 编辑带：名称框固定 84px

名称只是个标签（短），格式串才是要盯着改的长串。实测：名称框 84px、
格式串框 **226px**（改之前两项按 `flex-1 : flex-1.6` 分，约 137 : 219）。

#### ③ 「View all tokens」：从「小灰字链接」改成「带边框的胶囊按钮」

早先那版是 11px 的灰色文字链接，夹在「TOKENS」标题旁边 —— 几乎注意不到。
现在：12px 粗体 + 1px 边框 + `ExternalLink` 图标 + 反色底（实测 120×26px）。

#### ④ 标签页「只占左边一部分 + 滚不动」的**根因**

不是记号页自己写错了 —— 是**共用**的 `src/style.css` 里那两条**弹窗专属**的规则
被标签页继承了：

```css
html { width: 400px; }                     /* → 标签页被压成 400px 宽 */
body { max-height: 560px; overflow: hidden; }  /* → 超出部分被裁掉且滚不动 */
```

**修法**：把这两条**搬进 `src/popup.css`**（只有 `src/popup.tsx` 引入），
共用样式只留 `margin / padding / box-sizing / 字体`。

⚠️ 顺带把**批量转换页**也修好了（它同样继承那两条）→ 实测视口 1440px 时
文档宽 1440px、`body` 的 `overflow` 回到 `visible`。

⚠️ 底色 MUST 由**整页**那层负责（`min-h-screen` + `bg-muted`），限宽的只是
**内层**那一列 —— 否则视口比内容宽的地方会露出 `body` 的白底，看着仍像
「只占左边一部分」。

#### ⑤ 常用整串：同时换名字与格式串

那些整串都自带现成的名字（`ISO 8601` / `US date` / …）。只换格式串会得到
「叫 A 的格式其实是 B」这种自相矛盾的一条 → 名字**一起换**。

### D47 滑块分成 10 格；最小值（3 秒）占前 3 格并用斜纹标出「到头了」

用户反馈（两条）：

1. 「Auto-dismiss duration 最小值是 3 的时候，不能像现在这样显示在最左端，因为这样
   让人感觉设置值是 0。最小值是 3，不能减小，但是要显示已拖动过一段距离。」
2. 「将滑块分成 10 格（视觉上能看出来分割点），默认占 3 格且不能减小，默认的 3 格
   应该用不同的视觉效果告诉用户不能继续往左滑了。」

**问题**：滑块的值域是 `[3000, 10000]`，最小值落在轨道的 **0%** → 轨道是**空的**、
圆点缩在左角上 → 一眼读作「**归零**」。但它其实是「3 秒」。

**取舍**：

| 方案 | 结论 |
|---|---|
| 轨道从 **0 秒**起画、每格 1 秒 → 3 秒正好在**第 3 格的右边界**（30%） | ✅ 采纳 |
| 轨道从**比下限小一格**（2 秒）起画 | ❌ 那样 3 秒停在 12.5% → 不是「整 3 格」，与第 2 条反馈对不上 |
| 把整个轨道**内缩**（左右各留 12px） | ❌ 圆点仍在轨道的**左端** → 仍是「空轨道 + 缩在角上的点」 |
| 给「已填充」段加最小宽度 | ❌ 圆点在 0%、填充在它**右边** → 对不齐，看着像坏了 |
| 干脆允许 2 秒 | ❌ 章程与 FR-028 定的下限是 3 秒，MUST NOT 能再减小 |

**做法**：Radix 的 `min` 用 **0**（轨道起点），`onValueChange` 把值**夹回**
`[3000, 10000]`。于是：

- 3 秒 → 圆点在 **30%**（第 3 格的右边界），**前 3 格**已填充；
- 往左拖 → 圆点被**夹回** 30%（读作「到头了」），值仍是 3 秒；
- 往右拖 → 每格仍是 **10%**（步长 1 秒、跨距 8 秒 → 均匀）。

**视觉**（`ui/slider.tsx` 新增 `trackChildren` 出口，轨道内画两层）：

1. **10 格的分割点** —— `repeating-linear-gradient` 画 9 条 1px 的竖线；
2. **前 3 格的斜纹** —— `repeating-linear-gradient(45deg, …)` 盖在填充条之上。

⚠️ 两种颜色都取**中性灰**（`hsl(0 0% 50% / …)`）：填充条在浅色模式下是近黑、
在深色模式下是近白 —— 只有中灰能在**两种**背景上都看得见。

⚠️ **无障碍的最小值 MUST 仍是 3 秒**（不是 0 秒）—— Radix 会把 `min` 报成
`aria-valuemin`，那会告诉读屏用户「最小能选 0 秒」→ 在 `Slider` 的拇指上覆盖
`aria-valuemin`（`ui/slider.tsx` 的 `thumbProps` 出口）。

实测（有头 Chrome 159）：轨道宽 298px；3 秒 → 圆点中心离轨道左边 93px（31.1%）、
已填充 **30%**；4 秒 → 40%；连按 5 次左键仍停在 3 秒（存储仍是 3000）。

### D48 记号语言补全到 30 个；浮窗 = 速查、参考页 = 全量

用户反馈：「view all tokens 页展示的内容和下拉框的内容一致，那就没有必要做
view all tokens 了，view all tokens 应该展示语言支持的**所有的** token，现在还不全。」

**问题**：记号参考页与帮助浮窗列的是**同一张表**（19 个记号）→ 页面没有存在理由；
而且那 19 个只是最常用的一小撮 —— 换成别的日期库会有的记号（月份名、星期名、
序数日、年内日、季度、Unix 时间）一个都没有。

**取舍**：

| 方案 | 结论 |
|---|---|
| 把记号集**补全**到常用全集（30 个），浮窗留**速查子集**、页面列**全量** | ✅ 采纳 |
| 只把页面改版（还是同一批记号） | ❌ 用户要的是「语言支持的**所有** token」 |
| 把 30 个全塞进 340px 的浮窗 | ❌ 浮窗会变成一页长表 → 两处就又重复了 |

**记号集（30 个）**：

| 组 | 记号 |
|---|---|
| 年 | `YYYY` `YY` |
| 月 | `MMMM` `MMM` `MM` `M` |
| 日 | `DD` `Do` `D` |
| 年内日 | `DDDD` `DDD` |
| 星期 | `dddd` `ddd` `d` |
| 时 | `HH` `H` `hh` `h` |
| 分 | `mm` `m` |
| 秒 | `ss` `s` |
| 毫秒 | `SSS` |
| 上下午 | `A` `a` |
| 季度 | `Q` |
| 偏移 | `Z` `ZZ` |
| Unix | `X` `x` |

**实现要点**：

- **长记号优先**（`TOKEN_NAMES` 的顺序）：`MMMM` → `MMM` → `MM` → `M`；
  `DDDD` → `DDD` → `Do` → `DD` → `D`；`dddd` → `ddd` → `d`。
  ⚠️ `Do` MUST 在 `D` 之前 —— 否则 `Do` 会被切成 `D` + 字面量 `o`，而 `o` 是未知记号。
- **星期与季度是「推出来的」**：它们由日期算出，**不由输入决定**
  （`dddd` 只参与**匹配**，文本里那个词必须真的是个星期名）。
- **Unix 记号直接就是那个时刻**（`X` 秒 / `x` 毫秒），别的字段一律不看。
- **名字类记号可解析**：`MMMM`/`MMM` → 月份，`dddd`/`ddd` → 星期（只校验，不推算）。
- 引擎导出 `SUPPORTED_FORMAT_TOKENS` → 说明书 MUST 与它**一一对应**
  （单测断言两边的记号集相同）。

实测（有头 Chrome 159）：参考页 **13 组 / 30 个记号**、文档高 2601px、可滚动；
浮窗里仍是 **19 个**速查记号（`MMMM` / `dddd` 不在其中）。

### D49 分隔线与圆点对不齐：Radix 默认的 `edge-proportional` 是罪魁

用户反馈（两条）：

1. 「滑块左侧 3 秒的固定格样式和右侧可滑动的滑块样式区分还是不够明显，可以让它的灰度
   更大一些」。
2. 「分隔线的视觉效果看起来也有问题：当滑块滑动的时候，有些分隔线显示在滑块的左侧，
   有些在中间，有些在右侧」。

**复现与度量**（有头 Chrome 159，轨道宽 298px）：

| 值 | 圆点中心 | 最近的分割线 | 偏差 |
|---|---|---|---|
| 3 s | 92.6 px | 89.4 px | **+3.2 px**（圆点在线的**右边**） |
| 5 s | 149 px | 149 px | 0 |
| 10 s | 290 px | 298 px | **−8 px**（圆点在线的**左边**） |

**原因链条**：

1. 分隔线画在轨道的**每 10%**（整个轨道宽度的 10%）。
2. Radix 1.3.6 的 `Slider` 默认 `thumbAlignment="edge-proportional"` → 圆点**中心**
   在 `W − 拇指宽` 之间移动（两端各内缩半个拇指，与原生 `<input type=range>` 同款），
   而**填充条**的末端却是按**整个轨道**的百分比算的。
3. 于是圆点一边滑一边从分隔线的**右边**漂到**左边**（3.2px → 8px）→ 正是用户说的
   「有些在左边、有些在中间、有些在右边」。

**取舍**：

| 方案 | 结论 |
|---|---|
| `thumbAlignment="center"`：圆点中心 = 填充条末端 = 分隔线，**都用整个轨道的百分比** | ✅ 采纳 |
| 保持默认值、把分隔线内缩半个拇指（原生滑块的刻度画法） | ❌ 轨道两端会多出两段「半格」，轨道不再是整齐的 10 格 |
| 自己画填充条（绕开 Radix 的 `Range`） | ❌ 通用组件 `ui/slider.tsx` 会被迫知道业务值域 |

**做法**（业界做法，见下）：

- `Slider` 加 `thumbAlignment="center"` → 圆点中心落在**整条轨道的百分比**上
  （= 填充条末端，两者在每个停靠点都严丝合缝）；
- 固定区（前 3 格）= **不透明浅灰斜纹**（`hsl(0 0% 78%)`）；
- 分隔线：**先**改成 9 个独立元素（像 Base UI 的 `Mark` 那样「一个刻度一个元素」）、
  颜色用**不透明**中灰（`hsl(0 0% 50%)`）—— 半透明的灰压在近黑的填充条上会变成
  「浅灰线」、压在浅色空轨道上会变成「深灰线」，看着像两种线。

**后续（同一轮，用户回看截图后）**：「现在滑块里这种样式看起来还是有点奇怪。算了，
你只保持现在这种左侧固定条的样式，**去掉分割线**。」→ 分隔线**整个删掉**，轨道回到
一条干净的进度条，只留左边那截浅灰斜纹（固定条）。

⚠️ `thumbAlignment="center"` **保留**：即使没有分隔线，圆点也 MUST 压在填充条的末端
（早先它会偏出 3.2~8px，肉眼能看出「圆点没走在填充条的边上」）。

**参考的现成做法**（原则十一：先查现成方案）：

- **Base UI** 的 `Slider`：`Mark` 是一个个按 `valueToPercent(mark)` 摆好的刻度元素，
  配合 `step` 吸附 —— 刻度与拇指停在同一套百分比上。
- **Pure CSS 的分段滑块**：「the thumb's center travels the track width minus the thumb
  width… Without that the marks and the stopping points drift apart at both ends」——
  刻度 MUST 与停靠点用同一套几何。
- **AstroBox 的 `SteppedSlider`**：分隔线取「页面背景色」，即把轨道**切开**而不是
  画一条颜色不同的线。

**实测**（有头 Chrome 159，修复后）：轨道宽 298px →

| 值 | 圆点中心 | 填充条末端 | 该处的分隔线 | 偏差 |
|---|---|---|---|---|
| 3 s | 89.4 px | 89 px | 89.4 px | **0** |
| 5 s | 149 px | 149 px | 149 px | **0** |
| 10 s | 298 px | 298 px | （轨道末端） | **0** |

⚠️ `thumbAlignment="center"` 的代价：圆点在**两端**会有一半悬出轨道（本控件的
最小值是 3 秒 = 30%，所以左边永远不会悬出；只有拖到 10 秒时右边会）。

### D50 记号参考页收窄；浮窗脚注只留一句

用户反馈：

1. 「view all tokens 页面里 example 列和其他两列隔得太远了，可以让页面窄一些」。
2. 「点击问号弹出的下拉框中的说明要简化，『Use h or hh with A or a for a 12-hour clock.
   The weekday tokens (d, ddd, dddd) and the quarter (Q) are derived from the date — they
   show it, they never define it.』这些都要去掉」。

**做法**：

- 参考页的内容容器 `max-w-4xl`（896px）→ **`max-w-md`（448px）**；`Token` 列
  80 → 62px、`Example` 列 90 → 78px → 三列挤在一起。
  ⚠️ 页面**底色**仍铺满整个视口（外层 `min-h-screen bg-muted`）—— 用户上一轮要的是
  「页面铺满」，这一轮要的是「内容别那么宽」→ 底色铺满、**内容**限宽。
- 脚注（`FORMAT_TOKEN_FOOTNOTE`，浮窗与页面**共用一份**）只留第一句。
  ⚠️ 被删掉的信息在**页面的分组说明**里已经写着（`24-hour (HH, H) or 12-hour (hh, h)
  clock.` / `It is derived from the date, never the other way round.`）→ 不会丢。
- 编辑带的预览去掉「Preview」字样 → 标签改用 `sr-only`（**不占位**，读屏仍能听到）。

实测（有头 Chrome 159）：参考页内容宽 **448px**；`Example` 列与说明列**紧挨着**
（间距 0px，列宽 62 / 226 / 78px）。

### D51 应用键图标：⏎ 回车键（`CornerDownLeft`）

用户反馈：「现在输入框右侧的向下箭头看起来像下载，还是改成回车的箭头吧」。

**问题**：`ArrowDownToLine` 画的是「一根竖线 + 一个箭头 + 一根横线」—— 这正是
**下载**图标（↓ + 底线）的构造。用户看到的是「下载」，而这个按钮的动作是
「**回车**：把输入框里的值提交到下面的时区清单」。

**取舍**：

| 方案 | 结论 |
|---|---|
| `CornerDownLeft`（lucide 的 ⏎ = 键盘上的回车键） | ✅ 采纳 |
| `ArrowRight`（→） | ❌ 之前用过：不像「提交」 |
| `Check`（✓） | ❌ 之前用过：表示「确认 / 勾选」，且与清单里「已添加」的绿勾撞脸 |
| `ArrowDownToLine`（↓ 到横线） | ❌ 看着像**下载** |

**图标史**（四轮用户拍板）：`ArrowRight`（→）→ `Check`（✓）→ `ArrowDownToLine`
（↓ 到横线）→ `CornerDownLeft`（⏎）→ **回到 `ArrowRight`（→）**。

⚠️ 终选仍是 `→`：用户先嫌 `✓` 不对、嫌 `↓ 到横线` 像下载、嫌 `⏎` 不够直白
（「回车箭头换成向右的箭头」）。

⚠️ 换图标**只动图标**，按钮的 `aria-label` / `title`（`Apply to the time zones below`）
与**行为**（按 Enter 等价于点它）MUST NOT 变。

### D52 固定区改成「填充条上的纹理」；纹理 MUST NOT 压在圆点上面

用户反馈（两条）：

1. 「现在你这个 slider 左侧固定的区域和右侧滑动后黑色的区域差别太大，不够协调统一」。
2. 「滑块好像是透明的，可以看到下面的反斜杠，看起来很奇怪」。

**问题 1 —— 固定区是「贴上去的一块浅色」**：早先那版把前 3 格画成**不透明浅灰斜纹**
（`hsl(0 0% 78%)`）压在填充条上 → 3 秒时整条填充条**全被盖住**（只剩一块发白的
条纹块），拖到 10 秒时它又紧挨着一根纯黑的条 → 一个浅色块 + 一个黑条，**两截不像
同一根东西**。

**做法**：纹理线改用**轨道自己的底色**（`hsl(var(--secondary))`）→ 固定区看起来就是
**同一条填充条上带纹理的一段**：浅色主题 = 近黑条上几道细白线；深色主题 = 近白条上
几道细暗线。两种主题下都跟旁边的填充条**同一族** ✅，同时「被锁住」的意思还在
（斜纹 = 不可拖动的区段，业界里禁用区段的标准画法）。

**问题 2 —— 圆点看着是透明的**：**不是**圆点透明（`bg-background` = 不透明白色，
实测 `rgb(255,255,255)`），而是**纹理跑到了圆点上面**：轨道与 Radix 的拇指包装层
都是 `z-auto` 的定位元素，谁在上层由**文档顺序**决定；但纹理一旦设了 `z-10`，
它就参与根元素那一层的排序 → **压过**圆点 → 斜纹穿过圆点、看着像圆点是玻璃的。

**做法**：纹理**不设 `z-index`**（`z-auto`）→ 回到文档顺序：轨道在前、圆点在后 →
圆点在上 ✅。实测截图：圆点恢复成**不透明白色**，纹理止于圆点边缘。

⚠️ 教训：给轨道内部做覆盖层时，MUST NOT 随手加 `z-10` —— 拇指（Radix 的包装层）
在轨道**之外**，任何 `z-index` 都会越过文档顺序把它压住。

### D53 轨道粗细：查 shadcn/ui 的当前默认（`h-1.5` = 6px）

用户反馈：「让这个滑棒变细一点，和 shadcn 默认粗细度一致」。

**查证**（原则十一：先查现成方案）—— 拉 shadcn/ui 注册表的当前版本
`https://ui.shadcn.com/r/styles/new-york-v4/slider.json`：

```tsx
<SliderPrimitive.Track className="relative grow overflow-hidden rounded-full bg-muted
  data-[orientation=horizontal]:h-1.5 ...">
<SliderPrimitive.Thumb className="block size-4 shrink-0 rounded-full border border-primary bg-white shadow-sm ..." />
```

- **轨道 = `h-1.5`（6px）** ← 关键
- 拇指 = `size-4`（16px）

**发现**：我们早先的轨道是 `h-2`（**8px**）—— 比 shadcn 的当前默认**粗了一档**，
用户的感觉是对的。shadcn 早几年的版本确实是 `h-2`，但当前注册表已经改成 `h-1.5`
（更细、更现代的观感）。

**做法**：轨道的 `h-2` → **`h-1.5`**（拇指保持 `size-4`）。固定区的纹理也随之调细
（1px 线 / 4px 间距），免得在 6px 高的轨道里显得又粗又挤。

实测（有头 Chrome 159）：轨道高 **6px**（改前 8px）；拇指 16×16px 不变。

**后续（同一轮）**：「滑棒**再**变细一点，并且颜色不要那么黑，现在这个太黑了」→

- 轨道 6px → **5px**（`h-[5px]`）—— 拇指保持 16px（比轨道粗一圈才抓得住）；
- 填充条 `bg-primary`（近黑）→ **`bg-foreground/70`** —— 前景色压到七成：
  浅色主题下合成出来约 **32% 明度**（中深灰）、深色主题下约 **73%**（中浅灰），
  跟着主题走、不用写两套值。

⚠️ `bg-foreground/70` 是**半透明**的 → 它压在自己的轨道底色（`bg-secondary`）之上，
所以最终明度取决于底色；这正是想要的（「跟周围融在一起」而不是「一根黑棍」）。

### D54 推翻前几轮的滑块设计：回到 shadcn 默认 + 下限放到 1 秒

用户反馈（2026-12-27，最后一条）：

> 「算了，你还是把滑棒换成 shadcn 默认样式吧，去掉左侧固定时固定那一小段的反斜杠，
> 让滑块整个都可以滑动，不需要再固定那一块，只是说滑块滑到最左侧的时候，值是 1
> 而不是 3，也就是说，可以设置自动消失的时间，最小可以设置为 1」

**根因（回头看）**：前面几轮（D47 / D49 / D50 / D52 / D53）一直在给这个滑块**加东西**
——10 格、固定区、斜纹、分隔线、特殊配色、特殊对齐 —— 每加一样都要额外解释一句，
最后连「圆点是不是透明」「到底多粗」都要来回好几轮。**这说明问题不在细节，在模型**：
「因为下限是 3 秒，而 3 秒不能显示在最左端」→ 于是要造一个「视觉起点 0 秒」→
于是要造固定区 → 于是要造纹理/分隔线 → 于是要调对齐/调粗细/调颜色。

**新的模型**：**下限就是 1 秒**，轨道从 1 秒起画、1–10 秒正好 10 格，
**整条都是可拖的** → 固定区、纹理、分隔线、「视觉起点」、「夹回下限」、
`aria-valuemin` 的覆盖 —— **一个都不需要**。滑块回到**原样的 shadcn 组件**。

**做法**：

| 项 | 之前 | 现在 |
|---|---|---|
| 组件 | `ui/slider.tsx` 加了 3 个出口（`thumbProps` / `trackChildren` / `rangeClassName`） | **原样的 shadcn 组件**（三个出口全撤） |
| 值域 | 真实 `[3s, 10s]` + 视觉起点 `0s` + 夹回 | **`[1s, 10s]`**（Radix 的 `min` 就是真实下限） |
| 轨道 | 10 格 + 固定区 + 分隔线 | **一条普通轨道**，整条可拖 |
| 样式 | `h-[5px]` + `bg-foreground/70` + 纹理 | **shadcn 默认**（`h-1.5` / `bg-primary` / `size-4`） |
| 对齐 | `thumbAlignment="center"` | **Radix 默认**（圆点两端都在轨道内） |

⚠️ **章程同步**：「附加约束 · 弹窗行为」写死了「可配置 3–10 秒」→ 改成
「**1–10 秒**」，constitution.md **v1.7.0 → v1.8.0**（MINOR：对既有附加约束的实质性修改）。

⚠️ **存储无需迁移**：旧的存储值（3000–10000）落在新区间内 ✅，`normalizeAutoDismissMs`
照常夹取；只是**下限**变了。

**教训**：滑块上所有「补丁」都源自同一个假设。**把假设换掉**（下限 3 秒 → 1 秒），
那一串补丁就全都不需要了 —— 比一个一个调参数省事得多。
