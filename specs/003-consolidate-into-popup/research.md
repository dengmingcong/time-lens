# 研究文档：整合设置到扩展弹窗

**功能分支**: `003-consolidate-into-popup` | **日期**: 2026-12-09 | **规格**: [spec.md](./spec.md)

> **本文档的作用**（章程原则十一「先查现成方案」）：动手实现之前，先检索并确认是否存在可直接复用的现成方案，并记录实测数据与检索结论。每条决策给出「采纳什么 / 为什么不选另一种」。

---

## D1. 弹窗的尺寸硬约束与内部滚动方案

### 检索结论

Chrome 官方文档明确：action 弹窗「automatically sized to fit its contents」，尺寸 MUST 在 **25×25 ~ 800×600** 之间。

现成方案有三种，逐一评估：

| 方案 | 做法 | 评估 |
|------|------|------|
| A. 让内容自然撑高 | 不设 `max-height`，内容多高弹窗就多高 | ❌ **不可行**。超过 600px 后 Chrome 会裁剪并产生外层滚动条，且弹窗高度不可控 |
| B. 固定 `body` 高度 + 内部滚动 | `body { max-height: 560px; overflow-y: auto }` | ✅ **采纳**。Chrome 会把弹窗夹到 600px，滚动发生在弹窗内部 |
| C. 改用侧边栏 | `chrome.sidePanel` API | ❌ **否决**。需新增 `sidePanel` 权限 → 改变权限画像 → 违反 FR-013 与章程附加约束「权限：MUST 仅声明实现必需的最少权限」 |

### 采纳

**方案 B**，并采用业界通用的「三区 flex 布局」：

```css
body {
  width: 380px;        /* 用户选定：约 380px（280px → 380px） */
  max-height: 580px;   /* 留 20px 余量给 Chrome 的窗口边框 */
  overflow-y: auto;
}
```

三区结构（`flex-shrink: 0` 固定头尾，中间 `flex: 1 1 auto; overflow-y: auto`）：

```text
┌─────────────────────────┐
│ 头：标题 + 当前站点 + 开关 │  flex-shrink: 0
├─────────────────────────┤
│ 中：时区/历史/格式/时长/权限│  flex: 1 1 auto; overflow-y: auto
├─────────────────────────┤
│ 尾：批量转换入口          │  flex-shrink: 0
└─────────────────────────┘
```

### 为什么不用 A

方案 A 看似最简单，但有两个实测问题：

1. **Chromium issue 541684116**（2026-08，Chrome 151）：当文档滚动高度超过 600px 时，Chromium 的 autosize 路径会**把弹窗宽度也撑到 800px**，右侧留下大片空白（实测：内容宽 316px，弹窗宽 800px）。这会直接破坏「约 380px 宽」的紧凑目标。
   - 该问题的 A/B 实测显示：文档滚动高度**恰好 600px** 时宽度正确，**601px 及以上**就撑到 800px。
   - **规避办法**：让滚动发生在**内部容器**（`body` 高度固定为 ≤ 580px，文档本身不溢出）→ 文档滚动高度永远 ≤ 600px → 不触发该路径。这正是方案 B 的附带收益。

2. **Chromium issue 40738633 / StackOverflow 65398584**：macOS 上给 `body` 设了固定 `height`/`min-height` 后，再通过 JS 动态插入元素不会触发滚动条，内容被隐藏。绕行办法是先用 `min-height: 601px` 触发滚动、再改回 `600px`。
   - **规避办法**：本方案**不在 `body` 上设固定 height**，而是设 `max-height` + `overflow-y: auto`，滚动容器是 `body` 自身 → 动态插入内容天然触发溢出 → 不踩这个坑。

### 待验证

需要在 Chrome 中实测确认（见 [quickstart.md](./quickstart.md) §4）：弹窗宽度稳定在 380px 而非 800px。

---

## D2. 弹窗失焦即销毁 → 「失焦提交」型交互全部失效

### 问题

`src/popup/main.tsx:9` 已经写明：「Chrome 的 popup **失焦即销毁整个 JS 上下文**，因此这里不放置任何需要持续输入的内容。」

这意味着：**任何依赖 `blur` 事件提交数据的控件，搬进弹窗后都会静默丢值**。

审计既有组件，标出所有受影响者：

| 组件 | 提交时机 | 搬进弹窗后 | 处置 |
|------|---------|------------|------|
| `AutoDismissPicker` | `onBlur` / 回车 | ❌ **丢值**——用户输完点弹窗外部 = 弹窗直接销毁 = `onBlur` 与写入都没机会发生 | ✅ **改为步进器**（用户已拍板选项 B），每次调整 = 一次点击 = 用户手势 |
| `TimezonePicker` | 搜索框输入（无 blur 提交），选中即写 | ✅ 不受影响。搜索是逐字符 `useMemo` 重算，**选中结果**才写入 | 保留，但需注意搜索框失焦后结果消失（可接受：结果本来就在输入框下方） |
| `FormatPicker` | 单选按钮 `onChange` | ✅ 不受影响——radio 立即提交 | 保留 |
| `SearchHistory` | 点击条目立即写入 | ✅ 不受影响 | 保留 |
| `TimezoneList` / `SitePermissions` | 点击按钮立即写入 | ✅ 不受影响 | 保留 |

### 采纳

**步进器方案**（用户已确认选项 B）：

```
[ − ]  5 秒  [ + ]
```

- 步长 0.5 秒，范围 3–10 秒；到达边界时禁用对应按钮。
- 每次点击立即写入 `settings.autoDismissMs` 并回显新值。
- **永不产生越界值** → 存储层的夹取逻辑仍然保留（防御性），但 UI 层不再依赖它。
- 顺带简化：`Quick_SECONDS` 快捷按钮（3/5/10 秒）与数字输入框一并移除——步进器已经覆盖，且更紧凑。

> **对既有契约的影响**：`specs/002-v2-deferred-features/spec.md` FR-014 与 `contracts/` 约定的是「3–10 秒、步长 500ms、越界值夹取」。这些**存储层契约完全不变**；只有**输入控件**变了。存储层 `normalizeAutoDismissMs()` 继续保留，作为防御性兜底。

---

## D3. `chrome.permissions.request()` 在弹窗内的可用性

### 检索结论

这是本功能**唯一**涉及权限的既有能力（「在本页启用」），必须确认它在弹窗内仍然可用。

| 来源 | 结论 |
|------|------|
| Chromium issue 40278832 | 「There is no such restriction if I call `chrome.permissions.request()` in a button click handler in an action popup.」→ **在弹窗内调用正常**（该 issue 的 bug 只影响 `chrome.action.onClicked` 路径） |
| Chromium issue 379441920（2026-08 关闭为 Won't Fix） | 讲的是 **Web 标准 API**（getUserMedia / Clipboard API）的权限气泡在弹窗内不显示，并明确指出替代方案是 `chrome.permissions.request()` 或「打开扩展标签页」。**`chrome.permissions.request()` 不受影响** |
| StackOverflow 64032141（2020） | 提到原生权限气泡弹出后**弹窗会关闭**——这是 `chrome.permissions.request()` 在旧版本下的行为，需要注意 |
| modern-web-guidance `permissions.md` | 「A gesture from a UI context (side panel, popup) does propagate across `chrome.runtime.sendMessage`」→ 手势可跨一次消息往返传播 |

### 关键约束（现有代码已满足，MUST 保持）

`src/popup/components/SiteToggle.tsx:58-60` 的注释已经点明：

```
// 必须在此处直接调用（用户手势上下文），中间不得有 await
```

**MUST 保持**：`chrome.permissions.request()` 仍是点击处理器里的**第一个**语句，中间不得插入任何 `await`。

### 风险与处置

**风险**：如果原生权限气泡导致弹窗关闭，用户点「在本页启用」后弹窗消失，需要重新打开。

**处置**：这是**既有行为**（v0.2.0 的弹窗里已经有这个按钮），不是本功能引入的回归。SC-006 已要求「页面启用与停用」行为不回归。

> **本功能的变化点**：弹窗变长（多了 6 块设置）→ 用户点「在本页启用」时，如果弹窗因权限气泡关闭，用户会丢失滚动位置。
>
> **缓解**：把「站点状态 + 启用开关」固定在**头部区**（`flex-shrink: 0`，不随内容滚动）→ 弹窗即使被关闭，重开后头部仍在原位。

### 待验证

Chrome 中实测：点击「在本页启用」→ 权限气泡 → 确认授权后，站点是否正确启用（需在真实浏览器手工验证，无头环境点不了原生气泡）。

---

## D4. 时区目录预热成本（65ms）与弹窗 100ms 预算的冲突

### 实测

用 Node 复刻 `src/lib/timezone.ts` 的目录构建流程：

```
supportedValuesOf: 3.01 ms
canonical map   : 0.47 ms
419x Intl fmt   : 65.07 ms   ← 目录预热成本
items           : 418
```

**65ms 不可忽略**——弹窗的呈现预算是 100ms（SC-004），65ms 直接吃掉三分之二。

### 既有做法

`src/options/components/TimezonePicker.tsx:34` 在挂载时预热：

```tsx
useEffect(() => {
  void Promise.resolve().then(() => getTimezoneCatalog());
}, []);
```

注释说：「预热目录：419 个时区的显示名各需构造一个 `Intl.DateTimeFormat`（实测约 60ms），是一次性成本。提前做完 → 用户首次输入时不再卡顿。」

**在设置页这是对的**（页面常驻，用户总会用到搜索）。**在弹窗里这是错的**：用户可能只想看一眼当前时间、启停站点、换个时长——**根本不碰搜索**。为一个大概率用不到的功能预付 65ms 是浪费。

### 采纳

**按需构建**，不预热：

- 移除 `TimezonePicker` 的挂载期预热 `useEffect`。
- 目录的懒构建逻辑（`getCatalogItems()` → `buildCatalogItems()`）**已在 `src/lib/timezone.ts` 内部实现**，首次 `searchTimezones()` 调用时自动构建 → **零代码改动**即可获得「不预热」的行为。
- 代价：**用户首次输入**时那一次按键会多花 65ms。

**是否可接受？** SC-002 要求「检索结果 MUST 在 100ms 内返回」。首次按键 = 65ms 构建 + <1ms 扫描 = **约 66ms** → **仍在 100ms 内** ✅。且后续按键命中缓存 → <1ms。

> **决策理由**：用「首次按键 66ms」换取「每次打开弹窗省 65ms」。弹窗是高频打开的界面（用户可能一天开几十次），而搜索是低频操作。**高频路径不该为低频路径买单。**

### 待验证

Chrome 中实测：首次输入时结果是否在 100ms 内出现。

---

## D5. 样式系统：内联样式 vs 样式表

### 现状

| 位置 | 样式方式 | 深色模式 |
|------|---------|---------|
| `src/popup/**` | **全部内联 `style={{}}` 对象** + `index.html` 里的 `<style>` 块 | `index.html:22-27` 的 `@media (prefers-color-scheme: dark)` |
| `src/options/**` | **外部样式表** `options.css`（386 行），用 `tl-*` class + CSS 变量 | `options.css:24-37` 的 `@media` 块 |

### 问题

设置页的 6 个组件全部依赖 `options.css` 的 `tl-*` class 体系。搬进弹窗有两种做法：

| 方案 | 做法 | 评估 |
|------|------|------|
| A. 保留两套 | 弹窗保留内联样式 + 把 `options.css` 复制一份进弹窗 | ❌ 两套体系并存，且复制 = 必然漂移 |
| B. 统一到样式表 | 把 `options.css` 迁到 `src/popup/popup.css`，弹窗现有组件也改用 class | ✅ **采纳**。单一体系，`prefers-color-scheme` 只需维护一处 |

### 采纳

**方案 B**：`src/options/options.css` → `src/popup/popup.css`，`tl-*` class 体系原样保留但**尺寸全面收紧**（FR-019）。

弹窗现有的内联样式组件（`SiteToggle`、`QuickPreview`）一并改为 class 化——这样 `prefers-color-scheme` 才能覆盖它们。

### 紧凑化的具体取值

| 元素 | 设置页（现） | 弹窗（目标） | 理由 |
|------|-------------|-------------|------|
| 正文字号 | 14px | **13px** | 弹窗空间紧张；13px 仍是公认可读下限 |
| 区块标题 | 15px / 600 | **13px / 600** | 区块多，标题不该抢戏 |
| 辅助说明 | 12.5px | **11.5px** | 次要信息，让位给主标识 |
| 主标识（IANA ID / origin） | 13.5px 等宽 | **12.5px 等宽** | 仍是列表里最重的元素 |
| 区块内边距 | 18px 20px | **10px 12px** | 6 个区块，省下的都是高度 |
| 区块间距 | 20px | **10px** | FR-021：区块间距 < 区块内元素间距 |
| 按钮内边距 | 7px 14px | **4px 9px** | 按钮变小的直接体现 |
| 输入框内边距 | 8px 10px | **5px 8px** | 同上 |
| 列表行内边距 | 10px 0 | **6px 0** | 3 个时区 + 10 条历史 = 13 行，省 4px/行 ≈ 52px |

**总高度估算**（紧凑后）：头部 ≈ 90px + 时区区块 ≈ 150px + 历史区块 ≈ 130px + 格式区块 ≈ 170px + 时长区块 ≈ 50px + 权限区块 ≈ 90px + 尾部 ≈ 40px ≈ **720px** > 580px → **必须内部滚动**（这正是 D1 方案 B 的用武之地）。

---

## D6. 组件复用：现成方案的检索结论（原则十一）

### 检索范围

| 检索对象 | 结论 |
|---------|------|
| 项目内已有实现 | ✅ **6 个设置组件全部可直接复用**（`TimezoneList` / `TimezonePicker` / `SearchHistory` / `FormatPicker` / `AutoDismissPicker` / `SitePermissions`）——它们是纯展示组件，通过 props 接收数据与回调，不依赖页面上下文 |
| 项目内已有写入链路 | ✅ `src/options/timezone-actions.ts` 的 `addTimezone` / `removeTimezone` 已把「上限 / 幂等 / 压紧」的业务规则从 React 中剥离，可直接单测 → **迁移到 `src/shared/` 或 `src/popup/`** |
| 已安装依赖 | ❌ 无需新增依赖。UI 是原生 HTML 控件 + 现有 React |
| 公开现成方案 | ✅ Chrome 官方 `action` API 的 `default_popup` 已支持任意 HTML 内容；弹窗尺寸约束见 D1 |

### 复用边界

- 组件**直接迁移**（改 `import` 路径 + 改 class 尺寸），**不重写逻辑**。
- `AutoDismissPicker` 是**唯一需要改写行为**的组件（D2：数字输入框 → 步进器）。
- `timezone-actions.ts` **必须迁移且保持无 React 依赖**——项目未引入 `@testing-library/react`，React 组件无法单测，这条链路的可测性依赖它不引入 React。

### 需要新写的部分

| 新增 | 原因 |
|------|------|
| `src/popup/App.tsx` 的编排逻辑 | 现有 `src/options/App.tsx` 的编排逻辑（load / applyAdd / handleRemove / handlePick / handleHistoryPick / handleClearHistory / handleFormatChange / handleAutoDismissChange / handleRevoke）可**照搬结构**，但改写到弹窗的 store 读取路径 |
| `src/popup/popup.css` | 从 `options.css` 迁移 + 收紧 |
| 步进器组件 | D2 的新控件 |

---

## D7. 移除独立设置页的连带影响清单

### 清单

| # | 受影响项 | 处理 |
|---|---------|------|
| 1 | `public/manifest.json` 的 `options_ui` 块 | 删除（FR-011） |
| 2 | `src/options/` 整个目录 | 删除；6 个组件 + `timezone-actions.ts` + `options.css` 迁入 `src/popup/` |
| 3 | `vite.config.ts` 的 `pages` 模式 | `input` 中移除 `options: 'src/options/index.html'` |
| 4 | `src/popup/components/QuickPreview.tsx:103` 的 `chrome.runtime.openOptionsPage()` | 删除「打开设置」链接（该入口已失效） |
| 5 | `src/shared/batch-page.ts` | **不变**——批量转换仍在独立页（用户已确认选项 C），`openBatchPage()` 继续被弹窗调用 |
| 6 | `src/shared/types.ts:5` 的注释 | 「content script / popup / options / service worker 四个上下文」→ 改为三个 |
| 7 | `tests/unit/options-search-history.test.ts` | 改 import 路径到新位置 |
| 8 | `tests/unit/options-timezone-actions.test.ts` | 改 import 路径到新位置；文件可重命名为 `timezone-actions.test.ts` |
| 9 | `src/batch/**` | **不变**——批量转换页不依赖设置页 |
| 10 | `dist/` 产物布局 | 不再产出 `dist/src/options/index.html`（`contracts/manifest-v2.md` §2.3 需要更新说明） |

### 不受影响（逐项确认）

- `src/content/**` — 零改动
- `src/background/**` — 零改动
- `src/lib/**` — 零改动
- `src/shared/storage.ts` / `constants.ts` — **零改动**（FR-017：配置语义不变）
- `src/batch/**` — 零改动

---

## D8. 版本号与发布

### 决策

**v0.3.0**（MINOR 递增）。

理由：新增用户可见能力（弹窗内可完成全部设置）+ 移除一个用户可见入口（独立设置页）。这是明确的用户可见行为变化，按语义化版本应递增 MINOR。

### CHANGELOG 必记条目（章程《开发工作流》第 8 步）

- 新增：弹窗内可完成全部设置（时区 / 搜索 / 历史 / 格式 / 时长 / 权限）
- 移除：独立设置页（扩展右键菜单不再有「选项」入口）
- 变更：弹窗宽度 280px → 380px，控件尺寸收紧
- 变更：自动消失时长改为步进器
- 不变：权限画像完全一致

---

## D9. 显式非目标（本轮明确不做）

| 推迟项 | 来源 | 理由 |
|--------|------|------|
| 批量转换搬进弹窗 | spec 排除范围 | 用户已确认保留独立页（选项 C） |
| 浏览器侧边栏 | spec 排除范围 | 需新增权限，违反 FR-013 |
| 弹窗内的配置项搜索 | spec 显式非目标 | 弹窗内容量不足以让搜索成为瓶颈 |
| 弹窗内的键盘快捷键体系 | spec 显式非目标 | 与核心诉求无直接关系 |
| 批量转换结果的多种导出格式 | v0.2.0 推迟项 | 维持既有形态 |
| 页面内弹窗（content script 浮层）改造 | v0.2.0 推迟项 | 属于另一个界面，本次不触碰 |
| 跨设备配置同步 | 既有排除范围 | — |
| 深色模式专项配色体系 | v0.1.0 推迟项 | 现有方案已跟随系统主题正确渲染；紧凑化只改尺寸不改色板 |
| 端到端自动化测试框架 | v0.1.0 推迟项 | 工程化投入而非用户功能 |

---

## 附：实测数据汇总

| 指标 | 实测 | 预算 | 结论 |
|------|------|------|------|
| 时区目录预热 | 65.07ms | — | 改为按需构建（D4） |
| `Intl.supportedValuesOf` | 3.01ms | — | 模块加载期一次性 |
| canonical 映射 | 0.47ms | — | 模块加载期一次性 |
| 首次检索（含目录构建） | ≈66ms | 100ms | ✅ 达标 |
| 后续检索（缓存命中） | <1ms | 100ms | ✅ 达标 |
| 弹窗紧凑后总高度（估算） | ≈720px | 580px 可见 | 需内部滚动（D1） |
| 权限集变更 | 0 | 0 | ✅ FR-013 达标 |
| 新增第三方依赖 | 0 | 0 | ✅ |
