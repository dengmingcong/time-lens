# 数据模型：TimeLens 品牌焕新（图标 / 主色 / Slogan / README / 浮层重构 / JSON 提取）

**分支**：`005-brand-refresh` | **日期**：2026-12-27 | **规格**：[spec.md](./spec.md)

> 本轮**不新增任何持久化数据模型**。所有用户配置的存储结构、键名、介质
> **逐字节不变**。本文件记录的是**品牌资产**与**运行时（内存态）实体**。

---

## 1. 存储介质与键位总表

### 1.1 本轮零变更（逐项确认）

| 键 | 介质 | 类型 | 本轮 |
|----|------|------|------|
| `settings.timezones` | local | `TimezoneConfig[]`（≤ **4**） | 不变 |
| `settings.dateTimeFormats` | local | `DateTimeFormatItem[]` | 不变 |
| `settings.selectedFormatId` | local | `string \| null` | 不变 |
| `settings.autoDismissMs` | local | `number`（1–10 s） | 不变 |
| `settings.searchHistory` | local | `SearchHistoryEntry[]`（≤ 10） | 不变 |
| `settings.recentTimezones` | local | `RecentTimezoneEntry[]` | 不变 |
| `settings.inputTimezone` | local | `string` | 不变 |
| `disabledSite:<origin>` | sync | `number` | 不变 |
| `disabledSites.mirror` | local | `Record<origin, number>` | 不变 |

> **零新增键、零改名、零改结构。** 提取页的 JSON 仍**只活在标签页内存里**
> （不写 storage / localStorage / sessionStorage）。

### 1.2 明确**不**持久化的东西

| 数据 | 为什么 | 依据 |
|------|--------|------|
| 固定浮层的集合与上限（5） | 固定的是「**这一次查看**」；跨页面继承是错的语义 | FR-048 |
| 浮层的屏幕坐标 | 位置由双击处决定；跨页面继承无意义 | FR-049 |
| 提取页粘贴的 JSON / 表达式 / 结果 | 含接口响应与日志片段，**不得落盘** | v0.2.0 契约（沿用） |
| 品牌主色的值 | 由代码里的**单一令牌**表达，不进存储 | FR-009 |

---

## 2. 品牌资产实体

### 2.1 `BrandTokens`（主色令牌）

| 字段 | 类型 | 浅色值 | 深色值 | 说明 |
|------|------|--------|--------|------|
| `primary` | HSL 三元组 | `210.1 100% 52%` | `210.1 100% 52%` | **`#0A84FF`**；深浅**共用**同一基准值（FR-006）。⚠️ 编码 MUST 实测复核 —— 规格原写的 `214 100% 50%` 实测渲染成 `#006EFF`（≠ `#0077FF`） |
| `primaryForeground` | HSL 三元组 | `0 0% 100%` | `0 0% 100%` | **`#FFFFFF`**（白字 —— 业界通用做法）；实测对比度 **3.65:1**，达到 UI 组件 3:1（SC-010）。⚠️ 低于 AA 正文 4.5:1，与 AntD（4.10）/ Radix（3.26）同档，**已裁定的取舍** |
| `tooltipBackground` | HSL 三元组 | `0 0% 9%` | `0 0% 98%` | **豁免**，保持中性 |
| `badgeBackground` | HSL 三元组 | `0 0% 96.1%` | `0 0% 15.5%` | **豁免**（默认变体改用 `secondary`） |
| `ring` | HSL 三元组 | `0 0% 44.1%` | `0 0% 83.1%` | 焦点环，**不碰** |

**验证规则**

| # | 规则 | 依据 |
|---|------|------|
| V1 | MUST 以**单一令牌**表达；MUST NOT 在组件里写死 `#0A84FF` | FR-009 |
| V2 | 浅色与深色 MUST 共用同一个 `--primary` 基准值 | FR-006 |
| V3 | Tooltip 气泡底色、`Badge` 默认变体、焦点环 MUST 保持中性 | FR-009 / SC-004 |
| V4 | 主色按钮上的文字 MUST 达到 WCAG AA 正文对比度（≥ 4.5:1）；不达标时改**同色相**的深色前景或提亮值，MUST NOT 换色相 | SC-010 |

### 2.2 `BrandIcon`（图标资产）

| 字段 | 类型 | 值 | 说明 |
|------|------|-----|------|
| `source` | 文件路径 | `assets/icon.svg` | **唯一真相源**；**入库** |
| `viewBox` | string | `0 0 1024 1024` | 四角透明；内含浅冰蓝圆角方底 |
| `derived` | 文件路径 | `assets/icon.png` | **派生产物**；**不入库** |
| `derivedSize` | number | `512` | 派生尺寸（Plasmo 再缩放到 16/32/48/64/128） |
| `rasterizer` | string | `sharp@0.33.5` | 构建期专用 devDependency |
| `derivationTrigger` | string[] | `['predev', 'prebuild']` | 自动发生，MUST NOT 需人工跑一步 |
| `titleIconSize` | number | `20` | 标题旁的渲染尺寸（16px 下轮廓会糊） |

**验证规则**

| # | 规则 | 依据 |
|---|------|------|
| V5 | 仓库 MUST 只提交 SVG 一份；MUST NOT 提交派生的位图 | FR-002 / SC-009 |
| V6 | 派生 MUST 在开发启动与构建之前**自动**发生 | FR-003 |
| V7 | 派生失败 MUST **中断**流程；MUST NOT 静默沿用旧产物 | FR-003 |
| V8 | 删掉 `assets/icon.png` 后重新构建 MUST 成功，且产物图标与矢量源一致 | SC-011 |
| V9 | 标题旁 MUST 直接用**矢量源**，MUST NOT 用派生位图 | FR-005 |

### 2.3 `Slogan`（标语）

| 字段 | 值 |
|------|-----|
| `text` | `Zoom into any moment, across the time zones you follow.` |
| `carriers` | ① 清单描述（`package.json` 的 `manifest.description`）② 商店条目描述 ③ README 首行 |

**验证规则**

| # | 规则 | 依据 |
|---|------|------|
| V10 | 三处 MUST **逐字一致** | FR-011 / SC-005 |
| V11 | MUST NOT 出现「同一个产品两套说法」 | FR-011 |

---

## 3. 运行时实体（内存态，**不持久化**）

### 3.1 `OverlayInstance`（一个页面内浮层）

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | string | 唯一标识（`overlay-<n>`）；宿主 DOM id 由此派生（`timelens-root-<n>`） |
| `host` | `HTMLDivElement` | 宿主（挂在 `document.documentElement`） |
| `shadow` | `ShadowRoot` | **closed** 模式；React 根挂在这里 |
| `root` | `ReactRoot` | `createRoot(shadow)` 的返回值；销毁时 MUST `unmount()` |
| `epochMs` | number | 被识别出的时间戳时刻（**定格**，不改写为「当前时间」） |
| `pattern` | string | 显示格式串（**创建时定格**；后续格式变更不影响它） |
| `rows` | `ZoneRow[]` | 各时区行（时区列表变化时刷新） |
| `state.pinned` | boolean | 固定状态（每个浮层**独立**） |
| `state.pinnedAt` | number \| null | 固定时刻（用于「最早固定」的淘汰顺序） |
| `state.notice` | string \| null | 可见提示（如固定上限溢出） |
| `anchor` | `Text \| null` | 选区起点的强引用（位置失效判定用） |
| `rect` | `DOMRect` | 出现时的选区矩形（**它自己**的位置线索） |
| `timerId` | number | 自动消失计时器（**每个浮层独立**） |
| `dragged` | boolean | 用户是否拖动过（拖动后不再因锚点位移而关闭） |

**验证规则**

| # | 规则 | 依据 |
|---|------|------|
| V12 | 每个浮层 MUST 拥有**独立的宿主**与**唯一**的 DOM 标识 | FR-042 |
| V13 | 每个浮层 MUST **独立**管理固定状态、计时器、拖动与关闭 | FR-043 |
| V14 | 浮层 MUST 出现在**它自己**被双击的位置附近；MUST NOT 自动挪位 | FR-049 |
| V15 | 浮层销毁时 MUST `root.unmount()`；MUST NOT 留下孤儿节点 | 边界情况（React 根的卸载） |
| V16 | 浮层 MUST **不**用 `rem`；MUST NOT 让宿主页根字号影响尺寸 | FR-037 |
| V17 | 宿主的 `all: initial` MUST 阻断宿主页的继承属性 | FR-038 |

### 3.2 `OverlaySet`（同页面上的一组浮层）

> ⚠️ **2026-12-29 实现修正**：从「`pinned[]` + `temp`」两个容器改成
> **一份 `OverlayInstance[]`** + 每实例的 `state.pinned` 标志 ——
> 「取消固定」时 MUST NOT 顶掉另一个浮层（FR-043）。

| 字段 | 类型 | 上限 | 说明 |
|------|------|------|------|
| `instances` | `OverlayInstance[]` | 5 已固定 + 至多 1 临时 | 当前页面上**全部**的浮层 |
| `state.pinned` | boolean | — | **派生视图**：已固定 = `true` 的那些 |
| `state.pinnedAt` | number \| null | — | 固定时刻（用于淘汰「最早固定」的那个） |
| `state.notice` | string \| null | — | 可见提示（如固定上限溢出） |

**状态流转**

```text
                    双击新时间戳
                         │
                         ▼
                  ┌─────────────┐
      ┌──────────►│  新建临时浮层  │  ← 销毁**全部未固定**的浮层（若有）
      │           └──────┬──────┘  ← 已固定的一个都不动
      │                  │ 点「固定」
      │                  ▼
      │           ┌─────────────┐   已固定数 > 5 → 移除 pinnedAt 最早的
      │           │ 标记为已固定  │──────────┐ + 可见提示
      │           └──────┬──────┘          │
      │                  │ 点「取消固定」   │
      │                  │（**只影响它自己**）
      │                  ▼                  │
      │           ┌─────────────┐          │
      │           │  标记未固定  │          │
      │           └──────┬──────┘          │
      │                  │ 重新计满一个完整的自动消失时长
      └──── 点「关闭」/ 站点关停 / 扩展禁用 ──► 销毁

      已固定浮层：双击新时间戳时**一个都不动**（FR-040）
```

**验证规则**

| # | 规则 | 依据 |
|---|------|------|
| V18 | 双击新时间戳 MUST NOT 顶掉或关闭任何**已固定**的浮层 | FR-040 |
| V19 | 未固定的浮层 MUST 保持「同一时刻至多一个」 | FR-041 |
| V20 | 已固定浮层 MUST **不超过 5 个**；超出时移除**最早固定**的那个，MUST 给可见提示 | FR-047 / SC-022 |
| V21 | 站点被关停 / 扩展被禁用时 MUST 销毁**全部**浮层 | FR-044 |
| V22 | 时区列表变化时 MUST 刷新**全部**浮层；格式仍按「创建时定格」 | FR-045 |
| V23 | MUST NOT 新增「关闭全部」这类批量入口 | FR-050 |
| V24 | 观察器 / rAF / 样式 MUST **共享**，MUST NOT 随浮层数量线性膨胀 | FR-046 / SC-024 |

### 3.3 `JsonExtractionSession`（提取页会话）

| 字段 | 类型 | 说明 |
|------|------|------|
| `jsonText` | string | 用户粘贴的 JSON |
| `expression` | string | JMESPath 表达式 |
| `result` | `BatchResult \| null` | 提取结果（时间戳 + 跳过计数 + outcome） |
| `error` | `BatchError \| null` | 内联错误（不弹窗、不清空输入） |
| `page` | number | 分页页码（每页 200 条） |
| `config` | `{ timezones, pattern }` | **执行时定格**的配置快照 |

**验证规则**

| # | 规则 | 依据 |
|---|------|------|
| V25 | 整个会话 MUST **只存于 React 组件内存**；MUST NOT 写入任何持久化介质 | v0.2.0 契约（沿用） |
| V26 | 查询语言 MUST 是 **JMESPath**；MUST NOT 更换引擎或语法 | FR-057 / SC-030 |
| V27 | 行为 MUST **零回归**：粘贴 / 表达式 / 执行 / 分页 / 跳过计数 / 错误内联提示 | SC-030 |
| V28 | 结果表的每一行 MUST 能一键复制**该行显示的文本** | FR-056 |

---

## 4. 界面状态（非持久化）

### 4.1 弹窗头部的新增状态

| 状态 | 类型 | 说明 |
|------|------|------|
| `jsonEntryHovered` | boolean | 悬停 → 显示 tooltip（Q17 的可发现性硬要求） |

> 入口本身**无状态**（点击即开页面）；tooltip 由 shadcn `Tooltip` 自带。

### 4.2 提取页的组件树

```text
JsonPage
├── Header                    h1「Time Lens — JSON Timestamp Converter」+ 说明 + 「会话只在标签页内」
├── Card「Input」
│   ├── Textarea               JSON 输入（shadcn）
│   ├── InputGroup             表达式输入 + 执行按钮
│   ├── Alert                  错误内联提示（destructive）
│   └── Badge × N              计数（结果数 / 跳过数）
├── Separator
└── Card「Results」
    ├── Table
    │   ├── TableHead          Timestamp + 各时区
    │   └── TableBody          每行：时间戳 + 各时区当地时间 + 行内复制
    └── 分页按钮
```

### 4.3 浮层的组件树

```text
OverlayRoot（React 根，挂在 shadowRoot）
└── OverlayPanel（卡片外观，可拖动）
    ├── OverlayActions（右上角）
    │   ├── Button[icon=Pin]    aria-label="Pin overlay"
    │   └── Button[icon=X]      aria-label="Close overlay"
    └── OverlayRow × N
        ├── 标签（UTC 偏移 12px 淡色 + IANA 标识 12px 淡色）
        ├── 本地时间（14px）+ 偏移
        └── Button[icon=Copy]   aria-label="Copy this row"
```

---

## 5. 验证规则汇总

| 分类 | 规则数 | 说明 |
|------|-------|------|
| 品牌资产 | V1–V11（11 条） | 主色令牌 / 图标管线 / slogan |
| 运行时实体 | V12–V17（6 条） | 单个浮层 |
| 运行时集合 | V18–V24（7 条） | 多浮层 |
| 提取会话 | V25–V28（4 条） | JSON 提取 |
| **合计** | **28 条** | 全部可由单测或 quickstart 步骤验证 |

---

## 6. 既有数据契约的延续与作废

| 契约 | 状态 | 说明 |
|------|------|------|
| `specs/001/contracts/storage.md` | **延续** | 键名与结构零变更 |
| `specs/001/contracts/timestamp-parsing.md` | **延续** | 识别规则零变更 |
| `specs/002/contracts/popup-actions.md` | **延续 + 细化** | 「复制」的**来源**从「浮层首行」改为「该行自己」（FR-031）；按钮从文字改图标（FR-027） |
| `specs/002/contracts/batch-conversion.md` | **作废（改名）** | 「Batch conversion」措辞全项目消失（FR-053）；内容迁入 `contracts/json-page.md` |
| `specs/003/contracts/manifest-v3.md` | **延续** | 权限画像零变更 |
| `specs/004/contracts/popup-ui.md` | **延续** | 弹窗布局不变；只换主色与头部新增一个图标按钮 |
| `specs/004/contracts/manifest-permissions.md` | **延续** | 零新权限 |
| `specs/004/contracts/storage-sync.md` | **延续** | 同步范围不变 |
