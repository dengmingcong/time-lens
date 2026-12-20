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
- `matches` 显式声明为 `["http://*/*","https://*/*"]`（而非 Plasmo 默认的 `<all_urls>`，避免多声明 `file://` / `ftp://`）
- **运行时**判定（拒绝清单）放在**脚本内部**，而非 `matches` —— 因为 `matches` 是构建期静态的

### 备选与否决理由

| 备选 | 否决理由 |
|------|---------|
| Plasmo `main` 分支（未发布） | 未发布版本无法锁定，不可复现构建 |
| Plasmo `lab` tag | 版本比 latest 还旧 —— 是降级 |
| Plasmo `world: "MAIN"` 内容脚本 | MAIN world **失去全部 `chrome.*` API**（含存储）—— 本项目 MUST 读拒绝清单 |
| Plasmo 的 `@plasmohq/messaging` 替代 `chrome.runtime.sendMessage` | 既有消息协议（`TL_MESSAGES`）已工作且被测试覆盖；换框架属无收益的改写（原则八） |
| `@plasmohq/storage` 替代既有 `src/shared/storage.ts` | 它只是 `chrome.storage` 的薄封装；本项目的**规范化逻辑**（丢弃非法 ID、压紧 order、夹取时长、按站点记忆回退）是资产，换掉等于重写（原则十一：优先复用） |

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
| 冲突是 **per-key 的 last-writer-wins，不做合并、不触发冲突事件** | Chrome 文档 + MDN + Chromium 存储 API 作者 | ✅ 同上 |
| 「最后」由**同步服务接受的顺序**决定，非墙钟时间 | 同上 | ✅ 同上 |
| 同步是**尽力而为**：跨设备收敛**不保证即时** | 同上 | ✅ 契约要求用 `chrome.storage.onChanged` 感知，不假定即时收敛 |
| `storage` 权限**已覆盖** `chrome.storage.sync` | Chrome 权限文档 | ✅ 不新增权限 |
| 全站访问警告文案 | Chrome 权限文档 | ⚠️ **待最终核对**（发布前复核） |
