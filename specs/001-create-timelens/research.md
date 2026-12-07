# 研究记录：TimeLens

**输入**：[spec.md](./spec.md) · [plan.md](./plan.md)
**阶段**：Phase 0（Outline & Research）—— 解决 plan.md Technical Context 中的全部 NEEDS CLARIFICATION
**原则依据**：章程原则十一「先查现成方案」——每条决策均记录「查了什么、结论是什么、为什么这样选、排除了什么」。

---

## 决策总览

| # | 主题 | 决策 | 状态 |
|---|------|------|------|
| D1 | 时区数据来源 | `Intl.supportedValuesOf('timeZone')` + 手动补 `UTC` + 10 条 legacy→canonical 映射 | ✅ 已定 |
| D2 | 城市名来源 | 从 IANA ID 末段推导（`America/New_York` → `New York`） | ✅ 已定 |
| D3 | UTC 偏移量计算 | `Intl.DateTimeFormat` 的 `timeZoneName:'longOffset'` + 正则解析 | ✅ 已定 |
| D4 | 日期时间格式渲染 | 钉死 `en-US` + `latn` + `gregory` + `h23`，AM/PM **手算**，不走 `dayPeriod` | ✅ 已定 |
| D5 | 时间戳解析 | **字符串切分**解析（按长度判定位数，小数部分截断到毫秒） | ✅ 已定 |
| D6 | 是否打包时区库 | **不打包**，纯用浏览器内置 `Intl` | ✅ 已定 |
| D7 | 构建 / 测试 / 打包工具链 | Vite 8.4.1 + pnpm + TypeScript **6.0.3**；三次独立 `build()`（SW=ESM / content=IIFE / 扩展页=HTML 多入口）；Vitest 5 + jsdom；archiver 打包 | ✅ 已定（用户确认 Vite+pnpm） |
| D8 | 页面内弹窗的渲染与隔离 | **Shadow DOM**（`mode:'closed'`）+ host 挂 `documentElement` + `all:initial` + 关键属性加 `!important` + z-index 2147483647 | ✅ 已定（Chrome 158 实测） |
| D9 | 时间戳触发检测 | **单一 `mouseup`（捕获阶段）+ `getSelection()`** 同时覆盖双击与拖选；`selectionchange` 作补充；锚点用 Range 矩形 | ✅ 已定（CDP 实测） |
| D10 | 页面启用状态与权限模型 | `activeTab` + `scripting` + **按站点授予**的可选主机权限 + 动态注册 content script（`persistAcrossSessions:true`） | ✅ 已定 |
| D11 | 弹窗自动消失与 DOM 变更检测 | `setTimeout` 计时（拖拽不重置）+ `MutationObserver(body,{childList,subtree})` rAF 节流 + anchor `isConnected`/矩形塌缩判定 | ✅ 已定（shadow 内 mutation 对外不可见，无需过滤自身改动） |
| D12 | 拖拽实现 | Pointer Events + `setPointerCapture` + 4px 阈值 + 统一 `clamp()` + 移动 shadow 内 panel（不动 host） | ✅ 已定 |
| D13 | JSON 批量转换（US6 / P3） | **推迟到 v2**，不在本次范围 | ✅ 已定（用户确认） |
| D14 | 工具栏图标的交互形态 | 打开 **action popup**（当前页启用开关 + 快捷入口），徽标 `ON` 反映状态 | ✅ 已定（用户确认） |

---

## D1. 时区数据来源

**问题**：需要约 400+ 个 IANA 时区供用户检索，且包体积预算只有 1MB。

**检索结论**：存在现成方案，无需自己维护时区数据库。

| 方案 | 体积 | 评价 |
|------|------|------|
| **`Intl.supportedValuesOf('timeZone')`** | 0 字节 | ✅ 采用。Chrome 99+ / Edge 99+ / Firefox 93+ / Safari 15.4+ 全部可用；MV3 最低要求 Chrome 88，安全 |
| `moment-timezone` | **729KB 原始时区数据**（gzip 33KB） | ❌ 排除：原始数据单独就吃掉 1MB 预算的 73% |
| `luxon` / `date-fns-tz` | 8–22KB gzip | ❌ 排除：它们的时区能力**本身就建立在 `Intl` 上**，不自带数据库，引入只增体积不增能力 |

**实测数据**（Chrome 158 / Node 24）：返回 **418 条**，调用耗时 **2.1ms**。

**三个必须处理的坑**

1. **返回值不含 `UTC`，也不含任何 `Etc/*`**
   → 手动补入一条 `"UTC"`（`Intl.DateTimeFormat` 本身接受 `"UTC"` 作为 `timeZone`）。
   > 附注：TC39 的 `proposal-intl-supported-time-zone-options`（Stage 0/1）计划让该 API 默认包含 `UTC` 并统一跨引擎行为，但**尚未落地**，不可依赖。当前手动补 `UTC` 的做法与该提案方向一致，届时可平滑移除。

2. **Chrome 返回 CLDR legacy 名，而非 canonical 名**
   实测返回 `Asia/Calcutta`、`Europe/Kiev`、`Asia/Saigon`、`Asia/Katmandu`、`America/Buenos_Aires`、`Africa/Asmera`、`Pacific/Ponape`、`Pacific/Enderbury`、`America/Godthab`，**不包含** `Asia/Kolkata`、`Europe/Kyiv`、`Asia/Ho_Chi_Minh`。
   后果：用户搜 "Kolkata" 会搜不到。

   → 内联一张 **10 条** 的 legacy→canonical 映射表（约 **348 字节**）：显示时统一输出 canonical 名；同时把 legacy 名也纳入搜索索引，让搜 "Calcutta" 也能命中 "Kolkata"。

   > 为何必须自己维护映射：`Intl.DateTimeFormat` 两种名字都能解析，但 `resolvedOptions().timeZone` 会**回落成 legacy 名**，因此不自己映射就无法输出 canonical ID。

3. **无内置的「zone → 城市名」API**
   - `Intl.DisplayNames(['en'], {type:'region'})` 只接受 **ISO 3166 国家码**（`dn.of('US') === 'United States'`），不接受 IANA zone。
   - `Intl.DateTimeFormat(..., {timeZoneName:'long'})` 返回的是 CLDR **metazone/地区名**（`Asia/Shanghai` → `"China Standard Time"`、`America/New_York` → `"Eastern Standard Time"`），418 个 zone 只有 148 个不同的 long 名——是地区级标签，做不了城市级映射。
   - `Intl.Locale.prototype.getTimeZones()`（Chrome 130+）只返回与该 locale 区域相关的 zone 列表，**不能反查城市名**。

   → 见 D2。

**Rationale**：浏览器内置 ICU 随 Chrome 自动更新，时区数据永远比打包的快照新；且零字节体积。

**Alternatives considered**：打包完整 tz 数据库（体积超限）；手写 418 条别名表（维护成本高，且数据会过期）。

---

## D2. 城市名来源

**问题**：FR-005 要求「按时区名称或**城市名**搜索」，但浏览器不提供 zone→城市 的官方映射。

**决策**：从 IANA ID 末段推导。

```ts
const city = id.split('/').pop()!.replace(/_/g, ' ');
// America/New_York            → 'New York'
// Asia/Tokyo                   → 'Tokyo'
// Asia/Shanghai                → 'Shanghai'
// America/Argentina/La_Rioja   → 'La Rioja'
```

**实测**：覆盖 **418/418**，推导名 **零重复**。三段 zone（`America/Argentina/*`、`America/Indiana/*`、`America/Kentucky/*`、`America/North_Dakota/*`）取最后一段均正确。

**Rationale**：零字节、零维护、零重复，直接满足「按城市名搜索」。**不引入** `city-timezones` 之类的数据包（体积大且会过期）。

**Alternatives considered**：
- 手写「城市名 → IANA ID」映射表：约需 200+ 条人工维护，成本高、易错。
- 引入 `city-timezones` npm 包：与 `Intl` 数据重复，且需额外维护版本对齐。

**搜索索引与性能（实测）**

| 指标 | 实测值 | 预算 |
|------|--------|------|
| 索引构建（418 条） | 0.5ms | — |
| 搜索 "new york"（1000 次平均） | **45.5µs** | ≤100ms（SC-005）✅ |
| 搜索 "a"（最坏情况） | 22.0µs | ✅ |
| 含索引的 JS heap | 9.54MB | ≤20MB（SC-007）✅ |

---

## D3. UTC 偏移量计算

**问题**：需要输出 `+0800` 形式的偏移量，必须处理半小时/45 分时区与夏令时。

**三方案实测对比**（418 zone + UTC，Chrome 158 / Node 24）

| 方案 | 输出样例 | 规律性 | Chrome 起始版本 |
|------|----------|--------|-----------------|
| (a) `timeZoneName:'shortOffset'` | `GMT+8` / `GMT-3:30` / `GMT+0` | ❌ 不规律：仅非整点才带 `:MM`；UTC 为 `GMT+0`；0 偏移有歧义 | 95+ |
| (b) **`timeZoneName:'longOffset'`** | `GMT+08:00` / `GMT-05:30` / `GMT+00:00` | ✅ **完全规律**（1676 次采样 0 例外） | 95+ |
| (c) 手算墙钟差值 | 数值分钟 | ⚠️ 需处理历史 LMT 秒级偏移 | 57+ |

**决策**：采用 **(b)**，`longOffset` + 正则解析。

```ts
const raw = fmt.formatToParts(date).find(p => p.type === 'timeZoneName')!.value;
// "GMT+08:00" / "GMT-05:30" / "GMT+00:00"
const m = /^GMT([+-])(\d{2}):(\d{2})/.exec(raw)!;
const minutes = (m[1] === '+' ? 1 : -1) * (Number(m[2]) * 60 + Number(m[3]));
const abs = Math.abs(minutes);
const offsetText = (minutes < 0 ? '-' : '+')
  + String(Math.floor(abs / 60)).padStart(2, '0')
  + String(abs % 60).padStart(2, '0');
```

**Rationale**：输出格式 100% 规律，解析逻辑简单无分支；Chrome 95 的下限远高于 MV3 要求的 88。

**Alternatives considered**：
- (c) 手算墙钟差值法（`Date.UTC(wallParts) - floor(ms/1000)*1000`）：与 (b) 在 1676 次比对中 **0 处不一致**，可作为**单测的交叉校验基准**，但本身有三个坑——① 必须 `floor` 到秒，否则毫秒余数漏进偏移；② `Date.UTC(y<100)` 会映射到 1900+；③ 1900 年前的历史 LMT 偏移含秒（如 `Asia/Shanghai` 1890 年为 `+08:05:43`），会算出 485.716 分钟这种非整数。故不作为生产实现。
- 打包时区库自算偏移：体积超限（D6）。

**DST 边界实测（全部通过）**

| 场景 | 结果 |
|------|------|
| 美国 2024-03-10 春季跳变 07:00Z | `-0500` → `-0400` ✅ |
| 美国 2024-11-03 秋季回拨 06:00Z | `-0400` → `-0500` ✅ |
| Lord Howe 30 分钟 DST | `+1100` → `+1030` ✅ |
| 南半球 Sydney | 1 月 `+1100` / 7 月 `+1000` ✅ |
| 半小时/45 分区 | Kolkata `+0530`、Kathmandu `+0545`、Chatham `+1345`、St_Johns `-0330` ✅ |

**关于「歧义的本地时间」**：TimeLens 的方向是 **UTC 瞬时 → 本地墙钟**，是单射，不存在歧义；歧义只存在于反方向（本地时间 → UTC），本扩展不做（spec 排除范围）。

---

## D4. 日期时间格式渲染

**问题**：需要输出 `2024-01-08 12:00:00`、`01/08/2024 12:00 PM`、`08/01/2024 12:00:00`，且**不受用户浏览器 locale / 时区 / 数字系统影响**。

**关键陷阱（实测）**

```
hour12:true（不设 dayPeriod）   → dayPeriod = "PM"    ✅ 大写
hour12:true + dayPeriod:'short' → dayPeriod = "in the afternoon"  ❌
hour12:true + dayPeriod:'narrow'→ dayPeriod = "in the morning"    ❌
hour12:true + dayPeriod:'long'  → dayPeriod = "noon"              ❌
```

一旦**显式**指定 `dayPeriod`，ICU 会切换到 CLDR *flexible day period* 规则（noon / in the morning / in the afternoon），而不是 AM/PM。

另两个 locale 依赖：`en-GB` 输出小写 `"pm"`（`en-US` 为大写 `"PM"`）；`ar-EG` 默认 `numberingSystem:'arab'` 会把数字输出成 `٠٨`。

**决策**：**钉死 locale + 手工拼装**。

```ts
const fmt = new Intl.DateTimeFormat('en-US', {
  timeZone: tz,
  numberingSystem: 'latn', // 防阿拉伯数字
  calendar: 'gregory',     // 防佛历
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23',        // 防 h24 在午夜输出 "24:00"
});
```

**只取 `formatToParts` 的数值字段**，所有分隔符与 AM/PM 由代码生成：

```ts
const h = Number(parts.hour);
const h12 = h % 12 === 0 ? 12 : h % 12;  // 12 小时制手算
const ap  = h < 12 ? 'AM' : 'PM';        // AM/PM 手算
```

**Rationale**：输出与用户浏览器的 locale / 时区 / 数字系统**完全无关**；AM/PM 手算彻底规避跨引擎空格差异（Chrome 用 `U+0020`，Node/ICU 78 用 `U+202F` 窄不换行空格）。

**Alternatives considered**：
- `Intl.DateTimeFormat` + 逐预设映射 `formatToParts`：可行，但要处理 `dayPeriod` 陷阱与 AM/PM 空格差异，代码更脆弱。
- dayjs / luxon / date-fns-tz：各自带 locale 体系（dayjs/luxon 需额外 locale 包），且格式 token 仍需自己拼；3.4–22KB gzip，纯属负担。

**实测输出（完全匹配需求）**

```
Asia/Shanghai  ymd_hms = "2024-01-08 12:00:00"     ✅
Asia/Shanghai  mdy_12h = "01/08/2024 12:00 PM"     ✅
Asia/Shanghai  dmy_hms = "08/01/2024 12:00:00"     ✅
America/New_York mdy_12h = "01/07/2024 11:00 PM"   ✅
Asia/Kolkata    mdy_12h = "01/08/2024 9:30 AM"      ✅  (h:mm 不补零)
Asia/Kolkata    ymd_hms = "2024-01-08 09:30:00"     ✅
午夜            mdy_12h = "01/08/2024 12:00 AM"  ✅
正午            mdy_12h = "01/08/2024 12:00 PM"  ✅
```

**性能（实测）**：构造 3 个 formatter 冷启动 12.3ms；热 `formatToParts` ≈ 3.8µs/次；单次 `new Intl.DateTimeFormat` ≈ 48µs（最贵的点）→ **必须按 `timezoneId` 缓存 formatter 实例**（`Map`）。缓存后弹窗渲染耗时远低于 100ms 预算。

---

## D5. 时间戳解析

**问题**：识别 10 位秒级 / 13 位毫秒级时间戳，秒级可带小数毫秒部分，且不能出现浮点误差。

**决策**：**字符串切分解析**，彻底绕开浮点。

```ts
if (/^\d{13}$/.test(s)) return { unit: 'milliseconds', epochMs: Number(s) };
if (/^\d{10}$/.test(s)) return { unit: 'seconds', epochMs: Number(s) * 1000 };
const m = /^(\d{10})\.(\d+)$/.exec(s);
if (m) {
  const ms = Number(m[2].slice(0, 3).padEnd(3, '0'));  // 截断到毫秒
  return { unit: 'seconds', epochMs: Number(m[1]) * 1000 + ms };
}
return null;
```

**Rationale**

1. **按字符串长度判定位数**，不用数值大小启发式（避免 `>= 1e11` 的边界歧义）。
2. 小数部分用 `slice(0,3)` **截断**而非四舍五入——与 `Date` 构造器语义一致。
3. 13 位毫秒值在 IEEE-754 双精度安全整数范围内（< 2^53），`Number(s)` 无精度损失。

**关于浮点误差的澄清**：调研中常见的例子 `1704700800.123 * 1000 = 1704700800122.9999` **在 JS 中并不成立**——实测 `1704700800.123 * 1000 === 1704700800123`（双精度舍入恰好落在正确值上）。但更长的小数串确实会失真（如 `1704700800.0009`），且浮点路径无法表达「先截断到毫秒」的语义。**字符串方案仍然更稳**：它把语义显式写进代码，而不是依赖舍入的巧合。

**Alternatives considered**：`Math.round(Number(s) * 1000)` —— 对 10/13 位整数完全精确，可作为 fallback，但对带小数的长串不如字符串方案稳。

**负数时间戳**：v1 视为**不合法**。依据：章程附加约束要求「仅识别单个连续数字序列」，`-` 符号不在其中；spec 边缘情况清单未确认要支持 1970 年前的时间。

---

## D6. 是否打包时区库

**决策**：**不打包任何时区库，纯用浏览器内置 `Intl`**。

**实测体积对比**（esbuild `--bundle --minify --format=esm`）

| 方案 | minified | gzip | 自带 tz 数据 | 适配 1MB 预算？ |
|------|----------|------|--------------|----------------|
| **纯 `Intl`（自实现）** | **706 B** | **443 B** | **0 字节** | ✅ 余量巨大 |
| dayjs（core，无 tz 支持） | 7.8 KB | 3.4 KB | 无（需另装 dayjs-timezone） | ✅ 但没有时区能力 |
| date-fns-tz | 28.3 KB | 8.4 KB | 无（底层用 `Intl`） | ✅ |
| luxon | 71.0 KB | 22.0 KB | 无（底层用 `Intl`） | ✅ |
| **moment-timezone** | **800 KB** | **58 KB** | **729 KB**（`data/packed/latest.json` raw） | ⚠️ 原始体积吃掉 1MB 预算的 73% |

**Rationale**

1. **体积**：核心换算逻辑 706 B min / 443 B gzip —— 相比 1MB 预算几乎零占用，为图标、React 产物与未来功能留出充足空间。
2. **能力等价**：`date-fns-tz` 与 `luxon` 的时区能力本就建立在 `Intl` 上，引入只增体积不增能力。
3. **正确性**：内置 ICU 的 tz 数据随 Chrome 自动更新，永远比打包快照新。
4. **内存**：含 418 条索引的 JS heap 仅 9.54MB，低于 20MB 预算。

---

## D7. 构建 / 测试 / 打包工具链

**问题**：仓库为空白（无 `package.json`、无 `src/`），需要从零选定 MV3 + TS 的构建、测试、打包链路。

### 四方案对比

| 方案 | 结论 |
|------|------|
| Vite + `@crxjs/vite-plugin` | ⚠️ **可用但不推荐**（见下） |
| **Vite 多入口自定义构建** | ✅ **采用** |
| esbuild 手写构建脚本 | ⚠️ 备选。无 HTML 处理、无 dev server；本项目 popup/options 要 React，收益被抵消 |
| 纯 `tsc` 无打包器 | ❌ **不可行**。`tsc` 不 tree-shaking、不 inline 依赖 → content script 残留 `import` → MV3 运行时直接报 `Cannot use import statement outside a module`；不处理 HTML；TS 6/7 已移除 `outFile`；无 minify |

**关于 `@crxjs/vite-plugin`（澄清一个常见误解）**：该包**并未废弃**（`deprecated` 标记只存在于历史 `2.0.0-beta.*`；当前 `3.0.0`，仓库 `archived: false`，2026-12 仍在提交）。但不采用它，理由不是「不好用」，而是**与已定契约冲突且核心价值用不上**：

- 其核心卖点是 **dev HMR + manifest 自动生成**；本项目已定「`public/manifest.json` 原样拷贝 + 固定产物路径」，绕开了它的 manifest 生成。
- 其 dev 模式会自动生成 `web_accessible_resources: { matches: ['<all_urls>'] }`，与本项目「最小权限」叙事有冲突（仅 dev，但会误导评审）。
- 已知 dev 模式问题（Chrome Dev 160 下 Dev popup 失效、循环 import 无限重写模块）虽仅影响 dev，仍增加不确定性。

### 采用方案的精确形状

**三次独立 `build()`**（Vite 8 = Rolldown，单次 build 内混合 output format 会报 `INVALID_OPTION`）：

| # | 目标 | 配置要点 | 产物（实测） |
|---|------|----------|--------------|
| ① | service worker | `build.lib`，`formats: ['es']`，`fileName` 固定 | `dist/src/background/service-worker.js`（无残留 `import`） |
| ② | content script | `build.lib`，`formats: ['iife']`，`name: 'TimeLensContent'`，`cssFileName: 'content'` | `dist/content.js`（IIFE，无 `import`）+ `dist/content.css` |
| ③ | 扩展页 | `rollupOptions.input` 多 HTML 入口 + `@vitejs/plugin-react` | `dist/src/popup/index.html`、`dist/src/options/index.html`、`dist/assets/*` |

**Vite 8 的两个坑（实测）**：`build.rollupOptions` 已 deprecated（改 `build.rolldownOptions`）；`build.lib` 模式下 `cssCodeSplit` 强制 `false`、`minify` 默认关闭——**必须显式写 `minify: true`**。

### 关键版本约束（npm registry 实测）

| 包 | 选型版本 | 约束 |
|----|----------|------|
| `typescript` | **6.0.3** | ⚠️ **不可用 7.0.2**：`typescript-eslint@8.74.0` 的 peer 是 `>=4.8.4 <6.1.0`，强行安装会在运行时直接抛 `typescript-eslint does not support TS 7.0.`（TS 7 是 Go 原生版，不带 JS compiler API）。微软官方明确 TS 7.0 与 TS 6.0 类型检查行为一致，故 6.0.3 是「最新且兼容」的正解 |
| `vite` / `@vitejs/plugin-react` | 8.4.1 / 6.3.1 | plugin-react 6.3.1 的 peer 只支持 `vite: ^8.0.0` |
| `vitest` | 5.1.2 | 默认 `pool: 'forks'` |
| `eslint` | 10.16.0 | 仅 flat config |
| `@types/chrome` | 0.3.10 | 已从 0.0.x 跳到 0.3.x；全局 `declare namespace chrome` |
| `react` | 19.3.1 | 仅扩展页使用 |

### TS 6/7 的三个默认值变化（实测踩坑）

| 选项 | TS 5.x | TS 6/7 | 处理 |
|------|--------|--------|------|
| `types` | 自动包含所有 `@types/*` | **`[]`（空）** | **必须显式 `"types": ["chrome"]`**，否则 `chrome.*` 全部报未定义 |
| `noUncheckedSideEffectImports` | 无 | **默认开启** | `import './content.css'` 报 TS2882 → 加 `src/types/css.d.ts`：`declare module '*.css';` |
| `moduleResolution` / `baseUrl` | — | `node`/`baseUrl` 已废弃 | 用 `"bundler"` + 相对 `paths` |

另：`verbatimModuleSyntax: true` 必须开——它强制 `import type`，避免纯类型模块被 emit 成运行时 import 混进 content script 的 IIFE 产物。

### 内容脚本 CSS：bundler 只「提取」不「注入」

**实测结论（esbuild 0.28.2 与 Vite 8.4.1 一致）**：`import './content.css'` 在内容脚本里**不会**往宿主页注入任何 `<style>`，bundler 只把 CSS 提取为独立文件。

**MV3 三种注入方式的 CSS 通道**

| 注入方式 | CSS 投递 | 支持 CSS？ |
|----------|----------|-----------|
| manifest 静态 `content_scripts` | `content_scripts[].css` | ✅ |
| `scripting.registerContentScripts()` | `RegisteredContentScript.css`（Chrome 96+） | ✅ **官方字段** |
| `scripting.executeScript({files})` | **无 CSS 通道** | ❌ 需另配 `scripting.insertCSS({target, files})` |

→ 本项目走动态注册，因此注册时带 `css: ['content.css']`，**并对当前已打开的标签页补一次 `insertCSS`**（否则首次启用时弹窗无样式）。

**CSP 语义辨析（两个不同的域）**

1. **扩展页**（popup/options）：默认 `extension_pages` CSP = `script-src 'self'; object-src 'self';` → 禁 inline `<script>`、禁 `eval`，**不限 style** → 扩展页内联 `<style>` 合法。构建必须把 JS 输出为**外部文件**（正是 HTML 多入口的产物形态）。
2. **内容脚本注入宿主页**：受宿主页 CSP 约束。实测 Chrome 108+ 对 content script 创建的 `<style>` **即使宿主页 `style-src 'none'` 仍放行**（Firefox/Safari 则拒绝）。本项目只面向 Chromium，技术上可行，**但仍不采用**——跨浏览器行为不一致（未来迁移会踩坑），且 CSS 文件化可用 `insertCSS`/`removeCSS` 成对撤销，比手工管理 `<style>` 节点干净。

### 测试方案

| 层次 | 方案 | 结论 |
|------|------|------|
| 单元测试 | **Vitest 5.1.2 + jsdom 31.0.1** | ✅ **MVP 唯一必需**。逻辑层（`src/lib/**`）无 DOM 依赖，node 环境即可 |
| E2E | Puppeteer **26.0.0** | v2 再做。**2026 年的新变化：Puppeteer 已原生支持扩展测试**（`enableExtensions` / `installExtension` / `triggerExtensionAction` / `extensionRealms`），比老式 `--load-extension` + CDP 手动找 target 干净得多 → v2 优先选 Puppeteer 而非 Playwright |
| E2E | Playwright 1.65.2 | 硬约束：扩展**只在 persistent context 下可用**，必须 `chromium.launchPersistentContext()` + `channel: 'chromium'`；**Chrome/Edge 已移除侧载扩展所需的命令行 flag**；MV3 SW 30s 挂起窗口内的 `evaluate()` 会抛 `Service worker restarted` |
| 其他 | `@web/test-runner` / `web-ext` | ❌ `@web/test-runner` 面向 Web Components，不解决扩展加载；`web-ext lint` 用 Firefox 规则，对 Chrome-only 特性误报 |

**TZ 设置的三层陷阱（实测）**

| 写法 | 生效范围 |
|------|----------|
| `test.env: { TZ }` | **仅** `forks`/`vmForks` pool（Vitest 5 默认是 `forks`，但不应依赖该默认值） |
| ✅ **`vitest.config.ts` 顶层 `process.env.TZ = 'UTC'`** | **所有 pool**（config 在主进程加载） |
| `setupFiles` 里设 `process.env.TZ` | ❌ threads 下无效 |

> 更根本的一点：时区换算逻辑一律**显式传 `timeZone`**，不依赖进程 TZ；进程 TZ 只是「用户本地时区兜底」路径的防线。

### 打包

用 `archiver` 把 `dist/` 的**内容**（`cwd: 'dist'`）打成 ZIP，**`manifest.json` 必须位于 ZIP 根**。详见 [contracts/manifest.md](./contracts/manifest.md) §7。

---

## D8. 页面内弹窗的渲染与样式隔离

**问题**：弹窗渲染在**任意第三方页面**上，必须不被页面 CSS 破坏、不被页面元素遮挡。

**验证方式**：Chrome 158 headless + CDP 真实合成鼠标输入实测 + Blink 源码 + MDN/Chrome 官方文档。

**三方案对比**

| 方案 | 隔离性 | 结论 |
|------|--------|------|
| **Shadow DOM**（采用） | ✅ 页面样式进不去、我们的样式出不来 | ✅ 采用 |
| `chrome-extension://` iframe | ✅ 完全隔离 | ❌ 需 `web_accessible_resources` + 跨源 `postMessage` 桥接 + iframe 内扩展 API 能力受限，比 Shadow DOM 重得多且无收益 |
| 仅 inline styles | ❌ | ❌ 实测页面 `div{display:none!important}` **压过普通 inline style**，弹窗直接消失；要扛住必须给每个属性加 `!important` → Shadow DOM 是必需的，inline 只是 host 的定位手段 |

**决策**：**Shadow DOM**，host 挂载到 `document.documentElement`，`mode: 'closed'`。

**host 样式（实测逐条确认）**

```ts
const host = document.createElement('div');
host.id = 'timelens-root';
host.style.cssText = [
  'all: initial',              // 阻断继承：页面 body{font:16px Arial} 不会渗入
  'position: fixed',
  'left: 0', 'top: 0',
  'z-index: 2147483647',       // int32 最大值（Chrome 实测会把更大的值钳制到此）
  'display: block',            // ⚠️ 必须显式：all:initial 会把 display 置为 inline
  'margin: 0', 'padding: 0', 'border: 0',
  'font: 14px/1.4 system-ui, sans-serif',
  'color: #000',
].join('; ');
const shadow = host.attachShadow({ mode: 'closed' });   // closed：页面拿不到 host.shadowRoot
document.documentElement.appendChild(host);
```

**实测要点**

1. ✅ `all: initial` 与后续 `position: fixed; top; z-index` **写在同一 cssText 里不会互相清除**——`all` 是 shorthand，按 cascade「同块内后者胜」逐 longhand 覆盖。
2. ⚠️ `all: initial` 会把 `display` 置为 `inline` → host 盒塌陷 → **必须显式 `display: block`**。
3. ✅ `all: initial` **不重置 CSS 自定义属性**（custom properties 仍会继承进 shadow）。
4. ⚠️ `all: initial` **不保护** host 自身不被页面的 `!important` 覆盖 → **host 的关键属性必须加 `!important`**（实测 inline `!important` 胜过页面 `!important`，依据 CSS Cascade §6.4「Element-Attached Styles」优先于同重要性的样式规则）。
5. ✅ 挂到 `documentElement` 而非 `body`：`body` 常被页面加 `transform`/`filter`/`isolation` 形成 stacking context，`position: fixed` 后代会被困住（实测 `body{transform:translateZ(0)}` 时，挂在 `documentElement` 的 host 仍在最上层，`elementFromPoint` 命中 host）。
6. ✅ `documentElement` 的 host 是 `<html>` 的**最后一个子节点** → 与页面同 z-index 元素 tie-break 时**靠 DOM 顺序胜出**。
7. ⚠️ 把 `<div>` 直接 append 到 `<html>` 属 invalid HTML（浏览器容忍，DOM API 允许）；少数会重写 `documentElement.innerHTML` 的站点会误删它 → 用 D11 的 `documentElement` 顶层 observer 兜底。

**为何不用 `popover` API**：实测 `showPopover()` 在 shadow root 内可用且能进 top layer（彻底免疫页面 stacking context），但 UA 默认样式会设 `inset: 0; margin: auto`（实测 `margin: 227.5px 363.5px`，即居中）与 `border: 3px`，必须显式覆盖。**默认用固定 host + 最大 z-index**（简单、无 UA 样式陷阱）；仅在遇到页面 modal 遮挡时再升级为 popover。

---

## D9. 时间戳触发检测

**问题**：既要支持「双击」，又要支持「划选」。

**实测（CDP 派发真实鼠标序列，走完整浏览器默认行为）**

```
双击：mousedown(detail=1) → sel=""  collapsed
      mouseup  (detail=1) → sel=""  collapsed          ← 单击只放 caret
      mousedown(detail=2) → sel=""                     ← ⚠️ 此刻选区仍为空
      mouseup  (detail=2) → sel="1704067200000"  ✅ 词已选中
      click    (detail=2) → sel="1704067200000"
      dblclick (detail=2) → sel="1704067200000"  ✅ dblclick 中选区已填充

拖选：selectionchange 先于 pointerup/mouseup 触发；mouseup 时 getSelection().toString() 已是完整选区
```

**三方案对比**

| 方案 | 结论 |
|------|------|
| (a) `dblclick` + `getSelection()` | ✅ 可行，但**只覆盖双击**，漏掉拖选；且依赖 `dblclick` 目标一致性（DOM 在两次点击间被替换则 `dblclick` 不触发） |
| (b) `selectionchange` + 轮询 | ⚠️ 触发时机**不确定**（实测拖选时早于 `mouseup`，双击时晚于 `dblclick`），不能作为唯一触发源；适合作**补充**信号（键盘 `Shift+方向键` 选区） |
| (c) **`mouseup`/`pointerup` + `getSelection()`** | ✅ **推荐**：单一处理器同时命中双击（`mouseup` detail=2 时选区已就绪）与拖选；单击只产生 collapsed caret → `toString()` 为 `""` → 天然静默失败 |

**决策**：主触发器为 **`mouseup`（捕获阶段，挂在 `document`）**；`selectionchange` 作为**补充**触发器（覆盖键盘选区）。

```ts
document.addEventListener('mouseup', onMaybeSelect, true);   // capture
document.addEventListener('selectionchange', onSelectionChange);
```

**孤岛世界验证**：通过 `Page.createIsolatedWorld` 模拟 content script 隔离世界，`window.getSelection()` 读到**与页面完全相同**的选区文本，`selectionchange` **也会**在隔离世界触发 → **content script 直接用 `window.getSelection()` 即可，无需注入 MAIN world 脚本**。

**锚点定位**：用 **`selection.getRangeAt(0).getBoundingClientRect()`**（实测给出选中词的精确盒），而非 `event.clientX/clientY`：

- 拖选结束时鼠标已离开文本很远，用鼠标坐标会把弹窗放到错误位置；
- `getBoundingClientRect()` 返回**视口相对**坐标，与 `position: fixed` 的弹窗坐标系天然一致。

**浏览器双击选词的实测粒度**（直接决定校验边界）

| 页面内容 | 双击后选中的字符串 | 对本项目的影响 |
|----------|-------------------|----------------|
| `1704067200000` | `1704067200000` | ✅ 合法 |
| `1704067200000ms` | `1704067200000ms`（含字母） | ❌ **严格判定为非法** → 静默失败 |
| `(1704067200000)` | `1704067200000`（括号是词分隔符） | ✅ 合法 |
| `ts=1704067200000` | `1704067200000`（`=` 是分隔符） | ✅ 合法 |
| `-1704067200` | `1704067200`（负号被排除） | ✅ 合法（负号不在选区内） |
| `1704067200.123` | `1704067200.123`（小数点不断词） | ✅ 合法 |
| 跨两个 `<span>` 的 `170406`+`7200000` | `1704067200000`（跨节点拼接） | ✅ 合法 → **必须用 `selection.toString()` 而非 `range.toString()`** |
| `user-select: none` 元素 | 选区为空（collapsed） | ✅ 静默失败 |

**「数字+字母」词的产品决策**：选 `1704067200000ms` 时，选区含字母。有两种解释——**严格**（整串必须匹配数字正则 → 判非法）与**宽松**（从选区提取其中的数字串 → 判合法）。

→ **采用严格判定**，理由：FR-001 字面要求「仅识别单个连续的数字序列」，且 spec 排除范围强调不做猜测式解析；宽松判定会让 `2024-01-08` 这类日期串被误判为合法时间戳。严格判定的代价是 `1704067200000ms` 这类写法不被识别——可接受，属 v1 的显式边界（见「显式非目标」）。

**必须 trim 选区文本**：Chrome 开启 `IsSelectTrailingWhitespaceEnabled` 时双击会附带尾随空白。

**caret 放置**：双击后**浏览器已把选区放在被点击的词上，扩展不应再移动 caret**（移动会摧毁正要读取的选区）。若想去掉选区高亮：**先**捕获文本/anchor 节点引用/矩形，**再**调 `sel.removeAllRanges()`；并用「已捕获」标志位忽略由此触发的 `selectionchange`，否则会自触发关闭逻辑。

---

## D10. 页面启用状态与权限模型

**问题**：FR-007「默认全站不启用」+ FR-008「按域名/URL 持久化」，同时宪法要求「仅声明必需的最少权限」。

**核心矛盾**：`activeTab` 单独使用 → 每次访问都要重新点击一次图标，无法「持久化」；`<all_urls>` 静态声明 → 安装时出现「读取和更改您在所有网站上的数据」警告，违反最小权限。

**`activeTab` 为何不够**（Chrome 官方文档）

- 仅在**用户手势**（点击 action 图标 / 上下文菜单 / 键盘命令 / omnibox）时授予当前标签页的**临时** host 权限；
- **导航离开或关闭标签页即被撤销**；
- 对 `chrome://` 等受限页面无效；只覆盖顶层页面 + 同源 iframe；
- **不显示安装警告**（这正是它的隐私优势）。

→ 因此 `activeTab` **无法满足 FR-008 的跨会话持久化**，必须搭配**持久 host 权限**。

**决策**：**按站点授予的可选主机权限 + 动态注册 content script**。

```text
用户点击工具栏 popup 的「在本页启用」
  │
  ├─ chrome.permissions.request({ origins: ['<origin>/*'] })   ← 必须由扩展页在用户手势中发起
  │    ├─ 用户拒绝 → 终止，不注册、不写存储
  │    └─ 用户同意 ↓
  ├─ storage.local.set({ enabledSites: [..., { origin, enabledAt }] })
  ├─ chrome.scripting.registerContentScripts([{ id, js:['content.js'], css:['content.css'],
  │                                            matches:['<origin>/*'], runAt:'document_idle',
  │                                            persistAcrossSessions: true }])
  ├─ chrome.scripting.executeScript({ target:{tabId}, files:['content.js'] })   ← 当前页立即生效
  └─ chrome.scripting.insertCSS({ target:{tabId}, files:['content.css'] })       ← executeScript 无 CSS 通道
```

⚠️ **关键约束**：`registerContentScripts` **必须已有覆盖 matches 的 host 权限**才会执行（Chrome 文档：「Registered content scripts are only executed if the extension is granted host permissions for the domain」）——`activeTab` 对未来的页面访问无效。

⚠️ `updateContentScripts` 时**必须显式传 `persistAcrossSessions: true`**（有第三方资料称 Chrome 155 起省略该参数会由 true 重置为 false，**未在官方文档核实** → 显式传参最稳妥）。

**权限集（最终）**

| 权限 | 用途 | 安装警告 |
|------|------|----------|
| `storage` | 配置与启用状态持久化 | 无 |
| `activeTab` | 用户点击扩展图标时读取**当前标签页地址**（打开 popup 本身即算「调用扩展」） | 无 |
| `scripting` | 动态注册 + 注入 content script | 无 |
| `optional_host_permissions: ["*://*/*"]` | 按站点授予的站点访问权 | 无（运行时才请求） |

**明确不声明**：`<all_urls>`、`tabs`、`webRequest`、`sidePanel`、`offscreen`、`notifications`、`alarms`、`history`、`cookies`、`web_accessible_resources`。

**存储选型**

| 区域 | content script 可读？ | 生命周期 | 适用 |
|------|----------------------|----------|------|
| `chrome.storage.local` | ✅ **默认可读** | 持久，清缓存/浏览历史不清 | ✅ **启用状态 + 配置**（FR-008 要求跨会话） |
| `chrome.storage.session` | ❌ 默认不可（需 `setAccessLevel`） | 内存，浏览器重启即清 | 不采用（授权是扩展级全局，不如全用 local 简单） |
| `chrome.storage.sync` | ✅ | 跨设备同步 | ❌ 章程附加约束明令「不支持跨设备同步」 |
| SW 内存变量 | — | ❌ 约 30s 空闲即被回收 | ❌ **禁止存状态** |

**替代方案对比**

| 方案 | 结论 |
|------|------|
| 静态 `content_scripts` + `<all_urls>` | ❌ 权限警告过重；未启用站点也被注入，违背「默认不启用」 |
| 仅 `activeTab`，每次重新点图标 | ❌ 不满足 FR-008 |
| `chrome.permissions.addHostAccessRequest()`（Chrome 133+） | ⚠️ 更轻量的非模态授权 UI，但需 Chrome 133+；v2 可评估 |
| `chrome.sidePanel` / `chrome.offscreen` | ❌ 不需要，且会新增权限 |

---

## D11. 弹窗自动消失与 DOM 变更检测

**问题**：FR-011 要求「达到自动消失时间」或「页面动态加载导致内容变化」时关闭弹窗。

### 计时器

**决策**：`setTimeout(autoDismissMs)`，放在 **content script**（页面上下文），不受 service worker 30s 空闲回收影响。

**为何不用 CSS animation**：需要在移除时清理、需要在 DOM 变更时提前清除、需要在拖拽时重置——CSS animation 无法被程序化可靠重置（需重启动画名 trick），也不便与 JS 状态机协同。

**拖拽是否重置倒计时**：**不重置**。倒计时从弹窗出现那一刻开始计算，与用户是否拖动无关——与 FR-011 的字面语义（「达到配置的自动消失时间」）一致，行为可预期，且实现最简（章程原则四）。「拖拽后重置倒计时 + 总生命周期上限」列为 v2 可选增强（见「显式非目标」）。

**统一销毁**：所有关闭路径（超时 / DOM 变更 / 停用 / 扩展被禁用） MUST 走同一个 `destroy()`：

```ts
function destroy() {
  clearTimeout(timerId);
  observer?.disconnect();
  rafId && cancelAnimationFrame(rafId);
  host.remove();
}
```

### DOM 变更检测

**决策**：`MutationObserver(document.body, { childList: true, subtree: true })` + **rAF 节流**。

**关键澄清（实测矩阵）**——**body / documentElement 作用域的 observer 完全看不到 shadow root 内部的变更**：

| 变更位置 | body observer | documentElement observer | shadow root observer |
|----------|---------------|-------------------------|---------------------|
| shadow root **内部** | ❌ 未触发 | ❌ 未触发 | ✅ 触发 |
| body 浅层 DOM | ✅ 触发 | ✅ 触发 | — |
| **host 从 documentElement 被移除** | ❌ 未触发 | ✅ 触发 | — |

（Chromium LayoutTest `fast/dom/MutationObserver/shadow-dom.html` 明确断言「Observing from outside shadow DOM should not see mutations in the shadow」。）

**推论（对本项目极为有利）**

1. popup 自身在 shadow 内的任何 DOM 写入（改文本、改样式、拖拽时改位置）**不会**触发 body observer → **天然无需过滤自身 mutation**，不存在自触发关闭的循环。
2. 反过来，host 若挂在 `documentElement`，**body observer 看不到 host 被页面移除** → 需额外观察 `documentElement` 的顶层 `childList`（只看顶层变动，成本极低）来发现 host 被摘除。**本项目采用此双 observer 方案**。

**性能**

- 实测：300 次 DOM 追加 → 引擎侧同步开销 0.9ms，**回调被合并为 1 次**、交付 300 条 record、回调耗时 0.2ms。成本主要在**引擎侧 record 分配**，不在回调。
- 回调里**不要逐条遍历 record**——只置一个 `dirty` 标志。
- **不要开 `attributes` / `characterData`**：成倍放大 record 量且对本需求无必要（纯 CSS 布局位移由矩形检查兜底）。

**节流后的每帧检查**

```
rAF 节流（每帧最多处理一次）
  ├─ anchor 存活：anchorTextNode.isConnected === false        → 关闭
  ├─ anchor 矩形塌缩：rect.width === 0 || rect.height === 0    → 关闭
  ├─ anchor 位移：|rect.top - initialRect.top| > 2px           → 关闭（仅当用户未拖动过弹窗）
  └─ host 存活：host.isConnected === false                     → 关闭
```

**anchor 判定的可靠性（实测）**——删除 anchor 父节点后：

| 判定方式 | 结果 | 可靠性 |
|----------|------|--------|
| `textNode.isConnected` | `true → false` | ✅ **可靠** |
| `range.getBoundingClientRect()` | `w=115.69,h=17 → w=0,h=0,top=0` | ✅ **可靠** |
| `range.startContainer` | `"#text" → "BODY"` | ❌ 不可靠（浏览器重定向到祖先） |
| `range.startContainer.isConnected` | `true → true` | ❌ 不可靠 |
| `range.commonAncestorContainer` | `"#text" → "BODY"` | ❌ 不可靠 |

→ **MUST 强引用 anchor 的 Text 节点**并检查 `isConnected`，配合**矩形尺寸塌缩为 0** 双重判定；MUST NOT 依赖 range 的 container。元素被 `display:none` 或移出视口时矩形同样塌缩 → 也能被捕获。

**「用户拖动过弹窗」例外**：用户主动拖走后，弹窗归用户所有，anchor 位移**不应**再关闭它——该判定仅在用户未拖动过时生效。

**Alternatives considered**

- `ResizeObserver` 监听 anchor：只对尺寸变化触发，**不覆盖位置移动**，不能独立满足需求。
- 轮询选区矩形：能覆盖一切位移（含纯 layout shift、字体加载、图片撑开），但每帧 `getBoundingClientRect()` 会触发强制同步布局，代价高。

---

## D12. 弹窗拖拽实现

**问题**：FR-013 要求弹窗可拖动（用于脱离遮挡物或移出屏幕边界）。

**决策**：**Pointer Events + `setPointerCapture`**（实测在 shadow root 内正常工作：`pointermove` 持续重定向到捕获元素，`pointerup` 后浏览器自动释放并触发 `lostpointercapture`）。

```ts
let dragging = false, moved = false, offX = 0, offY = 0;

panel.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;                 // 仅主键
  e.preventDefault();                          // 阻止页面开始选区/文本拖拽
  const r = panel.getBoundingClientRect();
  offX = e.clientX - r.left; offY = e.clientY - r.top;   // 记录抓取偏移，避免跳变
  panel.setPointerCapture(e.pointerId);
  dragging = true; moved = false;
});

panel.addEventListener('pointermove', (e) => {
  if (!dragging || !panel.hasPointerCapture(e.pointerId)) return;
  const left = e.clientX - offX, top = e.clientY - offY;
  if (!moved && Math.hypot(left - startLeft, top - startTop) > 4) {   // 4px 阈值
    moved = true; panel.classList.add('dragging');
  }
  if (!moved) return;
  moveTo(clamp(left, 0, innerWidth  - panel.offsetWidth),
         clamp(top,  0, innerHeight - panel.offsetHeight));
});

const end = (e) => {
  if (!dragging) return;
  dragging = false; panel.classList.remove('dragging');
  try { panel.releasePointerCapture(e.pointerId); } catch { /* 已释放 */ }
};
panel.addEventListener('pointerup', end);
panel.addEventListener('pointercancel', end);
panel.addEventListener('lostpointercapture', end);
```

**要点**

1. **Pointer Events 而非 Mouse Events**：统一鼠标/触控/笔；`setPointerCapture` 保证指针移出面板时仍能收到事件（避免「拖到面板外就丢失拖拽」）。
2. **`preventDefault()` on `pointerdown`** + 面板上 `user-select: none; -webkit-user-select: none;` → 阻止拖拽时在页面上拉出选区（否则会干扰用户的正常选择，甚至与 D9 的检测路径互相触发）。⚠️ 该最终效果未逐字验证，实现时需真机补测。
3. **`touch-action: none`** 防止拖拽被滚动手势吞掉。
4. **4px 阈值**区分拖拽与点击（Chrome 官方 drag 指南建议 ~4px）。
5. **记录抓取偏移**（`offX/offY`）避免面板「跳到指针位置」。
6. **视口夹取**：所有位置（指针与键盘路径） MUST 走同一个 `clamp()` helper。
7. **用 `transform: translate()` 移动 shadow 内的 panel，而非改 `left/top`**：避免每帧 layout flush。
   ⚠️ **绝不可给 host 加 `transform`**——那会创建 stacking context，把 host 困住，毁掉 D8 的隔离前提。**host 保持 `position: fixed; left: 0; top: 0` 不动。**

**Alternatives considered**：`mousedown`/`mousemove`/`mouseup` + `document` 级监听——需要额外的全局监听与「鼠标移出 iframe 丢失」处理，Pointer Events 更简洁且是当前标准。

---

## D13. JSON 批量转换（US6 / P3）——v1 推迟，v2 预研结论已备

**决策**：**不在 v1 实现**（用户确认）。以下为 v2 的技术选型预研结论，实现时可直接照做，避免重复调研。

### 库选型：`@jmespath-community/jmespath@^1.6.0`

| 候选 | 版本 | License | 体积（打包后） | 维护状态 | 结论 |
|------|------|---------|----------------|----------|------|
| **`@jmespath-community/jmespath`** | 1.6.0（2026-11-27） | MPL-2.0 | 39.6 KB raw / **11.8 KB gzip** | ✅ 活跃（TypeScript 实现，自带 `.d.ts`） | ✅ **采用** |
| `jmespath`（npm 上的老包，即 `jmespath.js`） | 0.16.0（**2022-01-19，4 年未更新**） | Apache-2.0 | 22.0 KB raw / 6.2 KB gzip | ❌ 停滞，67 个 open issue | ❌ 备选 |
| `jsonpath-plus` | 11.3.0 | MIT | 27.9 KB raw / 8.8 KB gzip | 活跃 | ❌ **规格排除**（不支持 JSONPath），且含 `new Function` 调用点 |
| Chrome 内置 JSON | — | — | — | — | ❌ 只有 `JSON.parse`/`stringify`，无查询语言能力 |
| `@aws-lambda-powertools/jmespath` | 2.37.0 | MIT-0 | — | 活跃 | ❌ 依赖 `node:crypto` / `node:zlib`，浏览器打包失败 |

> **重要澄清**：npm 上名为 `jmespath` 的包与 `jmespath-community` 维护的库**不是同一个项目**；`jmespath.js` 这个独立包已于 2018-09-26 被 unpublish。

### MV3 CSP 兼容性：✅ 零 workaround

对两个候选包逐一 grep `eval` / `new Function` / `Function(` / `node:crypto` / `process.` / `Buffer`：

| 包 | eval / new Function | Node 内置依赖 |
|----|--------------------|---------------|
| `jmespath@0.16.0` | **0 命中** | 0 |
| `@jmespath-community/jmespath@1.6.0` | **0 命中** | 0 |

**原理**：两者都是「手写 lexer + Pratt parser → AST → TreeInterpreter」，**没有「把表达式编译成 JS 字符串」的阶段**，因此天然不需要 `eval`。可在 MV3 默认 CSP `script-src 'self'` 下直接运行，**无需**声明 `content_security_policy`，**无需** sandbox 页。

### API 与错误处理（实测）

```ts
search<T>(data: D, expression: string | ExpressionNode, options?: Options): T
compile(expression: string): ExpressionNode
validate(expression: string): { valid: boolean; error?: string }   // 不抛异常
```

**错误类型修正**：两个库都**不抛 `SyntaxError`**，而是 `Error` 且 `name = 'ParserError'` / `'LexerError'`。社区版消息质量更好（统一 `Syntax error:` 前缀 + 明确 token）：

| 表达式 | 社区版 1.6.0 | 老包 0.16.0 |
|--------|-------------|-------------|
| `events[` | `Syntax error: expected Star, got: EOF` | `Expected Star, got: EOF` |
| `foo..bar` | `Syntax error, unexpected token: .(Dot)` | ⚠️ `TypeError: Cannot read properties of undefined`（**老包 bug**） |

→ v2 实现 MUST 用 `validate()` 预检（不抛异常，直接拿 `error` 字符串），文案形如「JMESPath 表达式语法错误：Syntax error: expected Star, got: EOF」。

### 结果归一化（实测的边界行为，v2 必须处理）

| 表达式 | 返回值 | 处理 |
|--------|--------|------|
| `events[*].time` | `[1704700800, 1704704400]` | 正常数组 |
| `events[0].time` | `1704700800`（**标量**） | 需包成 `[result]` |
| `events[*].time.x` | `[]`（**空数组**，非 null） | 与「未匹配」区分 |
| `missing[*].x` | `null` | 提示「表达式未匹配到任何字段」 |
| 混合类型 | `null` 被丢弃、字符串原样返回 | 过滤非 number 并提示跳过数量 |

### UI 位置：独立扩展页 `batch.html`

**不使用 toolbar popup**——Chrome popup **失焦即销毁整个 JS 上下文**（无法规避），用户「粘贴大段 JSON → 切回原文对照 → 回来继续」的流程会丢失全部输入；且 popup 上限 800×600px，装不下 100 行结果表。

→ v2 采用 `chrome.tabs.create({ url: chrome.runtime.getURL('batch.html') })` 打开独立扩展页；popup 与设置页各放一个入口按钮。不引入 `sidePanel` 权限。

### 性能：formatter 必须复用

**实测（Node 24 / V8，Chrome 同源）**

| 写法 | 100 ts × 3 tz 耗时 |
|------|--------------------|
| 每行 `new Intl.DateTimeFormat` | **12.31 ms** |
| 构造 3 个 formatter 后复用 | **0.44 ms**（快 ~28 倍） |

完整管道（`JSON.parse` + `search` + 格式化 + 组装）实测：

| 场景 | 耗时 | 预算（SC-006） |
|------|------|----------------|
| 冷启动（含 ICU 时区数据加载） | 17.7 ms | ≤1s ✅（56× 余量） |
| 热路径 | **2.0 ms** | ≤1s ✅（500× 余量） |

→ v2 MUST 按 `(timezone, format)` 缓存 formatter 实例（与 D4 同一约定）。真正的性能瓶颈在 DOM 渲染而非计算——结果表超过 200 行需虚拟滚动或分页。

### JSON 解析：仅支持严格 JSON

- `JSON.parse` 的 `SyntaxError` 消息自带 `position N`，可换算成行列号并展示「附近内容」（实测 Chrome 120+ 消息含 `(line L column C)`；为兼容只依赖 `position N` 部分）。
- **不引入 JSON5**：宽松语法会让用户以为写对了、下游工具却解析失败，反而制造静默错误。若将来要做，做成**默认关闭**的显式「宽松模式」开关。
- 建议设 5MB 粘贴上限，避免误粘整个日志文件导致页面卡死。

### 安全（v2 实现时采纳）

给 `search()` 传资源限制，防止用户误写复杂表达式长时间占用：

```ts
search(data, expr, { maxDepth: 32, maxNodes: 512, maxOutputSize: 5000, timeoutMs: 500 });
```

---

## D14. 工具栏图标的交互形态

**决策**：工具栏图标**打开 action popup**（当前页启用/停用开关 + 已配置时区预览 + 「打开设置」入口），并用徽标 `ON` 反映当前站点启用状态。

**Rationale**

1. **权限申请必须在用户手势中发起**：`chrome.permissions.request` 只能由扩展页在用户手势上下文调用，service worker 无法代替。popup 正是天然的「用户手势 → 扩展页」载体。
2. Chrome 扩展惯例：用户预期点击扩展图标弹出菜单（而非静默切换）。
3. 用户需要能看到「当前站点是否已启用」「已配置哪几个时区」，并能一键进入设置页——纯图标切换给不了这些信息。

**Alternatives considered**：纯图标点击切换（类似 1Password 的锁定按钮）——交互少一步，但用户看不到当前配置、也无从进设置（只能靠右键菜单或选项页）。用户已确认选择 popup 方案。

**副作用（需在实现时注意）**：Chrome popup **失焦即销毁整个 JS 上下文**。因此 popup 内 MUST NOT 放置需要持续输入的内容（这也是 D13 批量转换放在独立扩展页的原因之一）。popup 仅承载「开关 + 预览 + 链接」，交互轻量、无输入态。

---

