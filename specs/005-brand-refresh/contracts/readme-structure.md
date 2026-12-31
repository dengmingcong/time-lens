# 契约：README 结构与功能清单

**版本**：005 · **日期**：2026-12-27 · **规格**：[../spec.md](../spec.md)

> 本契约定义 README 的**章节结构**与**两节清单的逐条归属**。
> 它**扩展**（不取代）`specs/004-plasmo-ui-rebuild/contracts/popup-ui.md` 的文案口径。

---

## §1 章节结构（FR-020）

```text
# TimeLens

  [图标图]                        ← 引用仓库里的矢量源本身（GitHub 直接渲染 SVG）
  > Zoom into any moment, across the time zones you follow.

  一句话简介（含触发方式：双击 / 选中文本）

  [真实截图：弹窗]                 ← 本轮实现完成后实拍（浅色 + 深色各一张）

## Features                       ← 能力型 10 条
## Interaction details             ← 交互型 14 条
## Permissions, and why they are needed
## Install from source
## Development                     ← 命令清单 + Tech stack 表；无仓库结构树
## License
```

| # | 规则 | 依据 |
|---|------|------|
| R1 | MUST 采用落地页结构，依次为：图标 → slogan → 简介（含触发方式）→ **真实截图** → `## Features` → Permissions → Install → Development → License | FR-020 |
| R2 | `## Features` MUST 是**无序列表**，MUST **紧随首屏之后** | FR-021 |
| R3 | MUST 删除原 `## Features` 下的 5 个 `###` 长文小节 | FR-024 |
| R4 | MUST 删除 `## Development` 下的「Repository layout」代码树 | FR-026a |
| R5 | `## Permissions, and why they are needed` / `## Install from source` / `## Development` 的命令清单与 Tech stack 表 / `## License` MUST **保留** | FR-020 |
| R6 | 总篇幅 MUST **不超过改动前**（实测 **7,247 B**） | FR-026 / SC-015 |
| R7 | MUST 含**真实截图**；MUST NOT 用示意图 / mockup；MUST 反映**本轮改动之后**的界面 | FR-025 / SC-013 |
| R8 | 图标 MUST 引用仓库里的**矢量源本身**；MUST NOT 另存位图 | FR-014 |

---

## §2 `## Features`（能力型，**10 条**）

> 每条 = **粗体小标题 + 一句说明**（FR-022）。整节 MUST 一屏内扫完（≤ 约 30 行）。

| # | 小标题 | 说明 |
|---|--------|------|
| 1 | **Two-way conversion** | 时间戳与日期时间互转，同一时刻两种读法 |
| 2 | **Two input modes** | **Unix Time**：10 位秒 / 13 位毫秒 / 带小数，小数部分精确保留。**Date & Time**：墙上时间，按你选定的输入时区理解 |
| 3 | **Up to 4 time zones** | 最多 4 个时区并排显示 |
| 4 | **Multi-dimensional search** | 419 个时区，按 IANA / 城市 / 国家 / CLDR 缩写 / UTC 偏移检索 |
| 5 | **Your own date & time formats** | 自维护格式串列表；30 个记号，速查表一键填入常用整串，另有完整参考页 |
| 6 | **Double-click any timestamp** | 页面上双击或选中文本，浮层立刻出现 |
| 7 | **Full format** | UTC 偏移 + IANA 标识 + 可读地名 |
| 8 | **Pin several at once** | 最多同时固定 5 个浮层，双击新时间戳不会顶掉已固定的那些 —— 方便把几个时间戳并排对照 |
| 9 | **JSON Timestamp Converter** | 从一段 JSON 里用一条 JMESPath 表达式把时间戳挑出来，按你配置的时区列表逐个转换 |
| 10 | **On by default everywhere** | 默认全站启用，可逐站点关停（关停清单跨设备同步） |

---

## §3 `## Interaction details`（交互型，**14 条**）

> 独立章节、**无序列表**、紧跟 `## Features` 之后（FR-023c）。

| # | 小标题 | 说明 |
|---|--------|------|
| 1 | **Jump to now** | 一键把输入框回填为当前时刻 |
| 2 | **Digit counter** | 输入框内的位数徽标，告诉你几位才是对的 |
| 3 | **Enter commits** | 输入框里按 Enter 直接提交到下方清单 |
| 4 | **Native date & time picker** | 打开浏览器原生的日期时间选择器 |
| 5 | **Continent grouping + Recent** | 按大洲分组，另有「最近用过」分组 |
| 6 | **Drag to reorder** | 拖动手柄调整顺序 |
| 7 | **Delete in place** | 行内删除确认，不用弹窗 |
| 8 | **Copy a row** | 一键复制该行显示的内容 |
| 9 | **Live preview** | 每个格式都用当前时刻实时预览 |
| 10 | **Remembered globally** | 选中的格式全局生效，不按网站分别记 |
| 11 | **Drag, pin, copy, dismiss** | 可拖动、可固定、可复制（每个时区行一个复制按钮）、可自动消失 |
| 12 | **The JSON never leaves the tab** | 粘贴的 JSON 只活在标签页内存里，关掉即消失 |
| 13 | **Auto-dismiss 1–10 s** | 浮层自动消失时长可调 |
| 14 | **Follows your system theme** | 浅色 / 深色跟随系统，零 JS |

---

## §4 覆盖度与去重

| # | 规则 | 依据 |
|---|------|------|
| R9 | 两节合计 MUST 覆盖 v0.4.0 的**每一个**用户可见能力；MUST NOT 两边都没有 | FR-023 |
| R10 | MUST NOT 在两节里**重复**同一条 | FR-023 |
| R11 | 「隐私 / 数据不出本机」这类**价值承诺** MUST 由既有的 `## Permissions, and why they are needed` 承载，MUST NOT 在两节里重复陈述 | FR-023d |

**条目账**：10 + 14 = **24 条**，覆盖 **26 个原始能力** —— 其中两组做了合并：

| 合并 | 原条目 |
|------|--------|
| `Two input modes` | 原 2（Unix Time 模式）+ 原 3（Date & Time 模式） |
| `Your own date & time formats` | 原 14（自定义格式串）+ 原 17（30 个记号 + 速查表） |

---

## §5 事实核对

| # | 规则 | 依据 |
|---|------|------|
| R12 | MUST NOT 保留与实际行为不符的旧说法 | FR-013 |
| R13 | 时区上限 MUST 写 **4**（现行 README 写的「5」是**事实错误** —— 实现里 `MAX_TIMEZONES = 4`） | FR-013 |
| R14 | 技术栈、命令清单 MUST 与仓库现状一致 | FR-015 |
| R15 | MUST 在首屏附近说明触发方式（双击 / 选中文本），补上 slogan 未写操作方式的信息断层 | FR-016 |

---

## §6 验收

| # | 验收项 | 方法 |
|---|--------|------|
| A1 | 两节逐条与代码核对：**无遗漏、无重复** | 人工对表（SC-012） |
| A2 | 无残留 5 个 `###` 长文小节 | 源码检索（SC-014） |
| A3 | `wc -c README.md` ≤ **7,247** | 命令行（SC-015） |
| A4 | 首屏含图标 + slogan + 简介 + **真实截图** + `## Features` | 走查（SC-013 / US5） |
| A5 | 截图里能看出新主色 `#0A84FF` | 抽查像素（SC-013） |
| A6 | 「Up to 4 time zones」等口径与实现一致 | 人工核对（FR-013） |
| A7 | slogan 与清单描述、商店描述**逐字一致** | 三处并排比对（SC-005） |

---

## §7 落地记录（2026-12-29 · Phase 7 / T041–T044）

### 7.1 实测结果

| 验收项 | 期望 | 实测 | 判定 |
|--------|------|------|------|
| A2 | 5 个 `###` 长文小节全部消失 | `grep -n "^### " README.md` → 只剩 `### Tech stack`（在 `## Development` 下，R5 要求保留） | ✅ |
| A3 | 篇幅 ≤ 7,247 B | **6,361 B**（省下 886 B） | ✅ |
| — | 清单条目数 = 24 | `grep -c "^- \*\*" README.md` → **24** | ✅ |
| — | 章节结构 | `## Features` → `## Interaction details` → `## Permissions…` → `## Install from source` → `## Development` → `## License` | ✅ |
| A6 | 时区上限写 **4** | `**Up to 4 time zones**`（实现 `MAX_TIMEZONES = 4`） | ✅ |
| — | 措辞 | README 内 `Batch conversion` / `批量转换` **零命中** | ✅ |
| A7 | slogan 三处逐字一致 | `package.json` 的 `description` 与 `manifest.description` + README 首屏引用行 | ✅ |

### 7.2 落地细节

| 项 | 做法 | 依据 |
|----|------|------|
| **图标** | `<img src="assets/icon.svg" width="96" height="96">` —— **引用矢量源本身**，不另存位图 | R8 / FR-014 |
| **为什么用 `<img>` 而不是 `![]()`** | SVG 源是 1024×1024，Markdown 图片语法**没法控制尺寸** → 会撑爆首屏 | — |
| **简介** | 一句话里同时说清「是什么」与「怎么触发」：`TimeLens is a Chrome extension: double-click or select a timestamp on any page and a card shows that moment…` | FR-016 / R15 |
| **两节的分工** | `## Features` 只讲**能力**；`## Interaction details` 只讲**怎么用**（按钮 / 分组 / 记住什么 / 多久消失） | FR-023 |
| **截图** | 本阶段放**占位图**（`docs/screenshots/popup-{light,dark}.png`，图上明写「Screenshot placeholder」）；真实拍摄在 **T054 / T055** | T042 允许占位；FR-025 的「真实截图」由 T055 兑现 |
| **隐私承诺** | 「数据不出本机」仍**只**由 `## Permissions…` 承载；清单里的 `The JSON never leaves the tab` 讲的是**标签页内存**（FR-023b 明列），不是机器级承诺 | FR-023d / R11 |

### 7.3 一处事实修正

`tasks.md` T041 把 slogan 记作「62 字符」—— **实测 55 字符**
（`"Zoom into any moment, across the time zones you follow."`）。
以 **FR-010 的字面串**为准，字符数只是描述性说明，不影响实现。

## §8 版式重排（2026-12-31 · 参考业界主流 README 版式）

保持 §1 章节顺序与 §2/§3 清单条目不变，仅调整视觉版式：

| 项 | 做法 |
|----|------|
| 首屏 | 居中对齐（图标 / 标题 / slogan / 简介 / 徽章）—— 业界开源项目常见 hero 版式 |
| 徽章 | 静态 shields.io 徽章：Chrome Manifest V3、React 19、TypeScript 6、Private License（不引入无 CI 支撑的测试状态徽章） |
| 截图 | 浅色 + 深色两张并排展示（各 390px），替代上下堆叠 |
| 安装步骤 | 命令块改为编号步骤，`Load unpacked` 的目录说明更明确 |
| 其余章节 | Permissions 表、Development 命令块 + Tech stack 表、License 保持原内容 |

验收：`wc -c README.md` = **7,023 B**（≤ 7,247 B）；`grep -c '^- \*\*' README.md` = **24**；
`grep -n '^### ' README.md` 仅 `### Tech stack`；Prettier check 通过。

**2026-12-31 用户调整**：首屏不展示图标；标题改为 `Time Lens`；仅保留浅色模式截图（去掉深色模式截图）；
首屏顺序定为：标题 → 徽章 → Slogan → 截图 → 简介 → Features。
