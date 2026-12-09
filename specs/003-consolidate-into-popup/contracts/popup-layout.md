# 契约：弹窗布局与紧凑化

**适用范围**：`src/popup/**`（工具栏弹窗）+ `src/popup/popup.css`

**依据**：[spec.md](../spec.md) FR-008 / FR-009 / FR-014 / FR-018~FR-021 · [research.md](../research.md) D1 / D2 / D4 / D5 · [data-model.md](../data-model.md) §3

> 本契约**扩展** v0.1.0 / v0.2.0 的既有契约，不取代它们。页面内浮层（`src/content/**`）的行为**完全不受本契约影响**。

---

## 1. 弹窗尺寸契约

### 1.1 硬约束（Chromium 实测）

| 约束 | 值 | 来源 |
|------|-----|------|
| 弹窗最大尺寸 | **800 × 600 px** | Chrome `action` API 官方文档 |
| 弹窗最小尺寸 | 25 × 25 px | 同上 |
| 失焦即销毁 JS 上下文 | — | Chromium 弹窗固有行为 |
| 内容高 > 600px → 弹窗宽被撑到 800px | **必须规避** | Chromium issue 541684116 |

### 1.2 根元素尺寸（MUST）

```css
html,
body {
  margin: 0;
}

body {
  width: 380px;        /* 固定宽度 → 决定弹窗窗口宽度 */
  max-height: 580px;   /* 留 20px 余量给浏览器窗口边框 */
  overflow-y: auto;    /* 滚动发生在弹窗内部 */
  box-sizing: border-box;
}
```

**约束**：

| # | 约束 | 原因 |
|---|------|------|
| 1 | MUST 在 `body` 上设**固定 `width`** | 不设宽度 → 弹窗按内容收缩 → 布局不可控 |
| 2 | MUST 设 `max-height`（≤ 580px），MUST NOT 设固定 `height` | 固定 `height` 在 macOS 上会踩 Chromium issue 40738633（动态插入内容不触发滚动） |
| 3 | MUST 设 `overflow-y: auto` | 超出部分在弹窗内滚动，而不是被裁剪 |
| 4 | MUST NOT 使用 `vh` / `vw` / 百分比高度 | 视口单位在弹窗内形成循环测量 |
| 5 | MUST NOT 让文档的滚动高度超过 600px | 超过即触发 issue 541684116 → 弹窗宽被撑到 800px |
| 6 | MUST 设 `margin: 0` | 浏览器默认外边距会撑大弹窗 |
| 7 | MUST 设 `box-sizing: border-box` | 否则声明的宽度 ≠ 实际渲染宽度 |

### 1.3 三区布局（MUST）

```text
┌────────────────────────────────┐
│ 头 tl-popup-header             │  flex-shrink: 0
│  · 标题「TimeLens」+ 当前站点   │  不随内容滚动
│  · 「在本页启用 / 停用」按钮    │
├────────────────────────────────┤
│ 中 tl-popup-body               │  flex: 1 1 auto; overflow-y: auto
│  · 当前时间预览                │
│  · 时区配置（列表 + 搜索）      │
│  · 搜索历史                    │
│  · 日期时间格式                │
│  · 自动消失时长（步进器）       │
│  · 站点权限                    │
├────────────────────────────────┤
│ 尾 tl-popup-footer             │  flex-shrink: 0
│  · 「批量转换」按钮             │
└────────────────────────────────┘
```

| # | 约束 | 原因 |
|---|------|------|
| 8 | 头区与尾区 MUST 设 `flex-shrink: 0` | 否则长内容会把它们压扁成不可读的高度 |
| 9 | 中区 MUST 设 `flex: 1 1 auto` + `overflow-y: auto` | 吸收剩余空间并承接滚动 |
| 10 | 「当前站点地址」「本页启用/停用」「当前时间预览」MUST 在中区**之前**或头区内 | FR-009：打开后无需额外点击即可看到 |
| 11 | 「批量转换」入口 MUST 在尾区（固定可见） | US2：入口是可达性承诺 |

---

## 2. 紧凑化契约

### 2.1 字号层级（MUST）

| 角色 | 字号 | 字重 | 颜色 |
|------|------|------|------|
| 区块标题 | 13px | 600 | `--tl-text` |
| 主标识（IANA ID / origin / 日期时间） | 12.5px | 600（等宽） | `--tl-text` |
| 正文 / 按钮 | 12.5px | 400 | `--tl-text` |
| 辅助说明（CLDR 显示名 / 启用时间 / 提示） | 11.5px | 400 | `--tl-text-muted` |
| 极弱标记（「已添加」标签） | 10.5px | 400 | `--tl-text-faint` |

| # | 约束 | 原因 |
|---|------|------|
| 12 | 主标识 MUST 比辅助说明**更重或更深** | FR-020：紧凑化不得牺牲可读性 |
| 13 | 主标识 MUST NOT 小于 12px | 低于 12px 时等宽 ID 与 origin 难以逐字核对 |
| 14 | 区块标题 MUST NOT 大于 13px | 6 个区块，标题不该抢戏 |

> ⚠️ **本表仅适用于 `src/popup/**`**。页面内浮层（`src/content/**`）的字号层级由 `contracts/popup-actions.md` §5 规定（14px 时间 / 12px 时区 ID）→ **本轮不变**。

### 2.2 间距契约（MUST）

| 元素 | 取值 |
|------|------|
| 区块外边距（相邻区块之间） | 10px |
| 区块内边距 | 10px 12px |
| 列表行内边距（上下） | 6px |
| 按钮内边距 | 4px 9px |
| 输入框内边距 | 5px 8px |
| 区块内元素间距 | ≤ 6px |

| # | 约束 | 原因 |
|---|------|------|
| 15 | 区块之间的间距 MUST **小于**区块内部元素之间的间距 | FR-021：视觉上区块成组、彼此分明 |
| 16 | 相邻区块之间 MUST NOT 使用分隔线 | 紧凑化后每 10px 一条线会让弹窗看起来像表格 |

### 2.3 控件尺寸契约（MUST）

| 控件 | 高度 | 说明 |
|------|------|------|
| 主按钮 | ≈26px | 紧凑但仍可点击 |
| 次要 / 幽灵按钮 | ≈22px | 更弱的视觉权重 |
| 输入框 | ≈26px | — |
| 步进器按钮 | ≈24 × 24px | 正方形，视觉上最小 |
| 列表行 | ≈26px | 3 个时区 + 10 条历史 ≈ 338px |

---

## 3. 步进器契约

### 3.1 DOM 结构

```text
.tl-stepper
├── button.tl-stepper-btn[aria-label="减少 0.5 秒"]   「−」
├── span.tl-stepper-value                            「5 秒」
└── button.tl-stepper-btn[aria-label="增加 0.5 秒"]   「+」
```

**约束**：

| # | 约束 | 原因 |
|---|------|------|
| 17 | 两个按钮 MUST 为 `type="button"` | MUST NOT 触发表单提交 |
| 18 | 两个按钮 MUST 带 `aria-label` | 符号按钮对读屏器不可读 |
| 19 | 数值 MUST 以「N 秒」呈现（整数秒不带小数） | `5 秒` 而非 `5.0 秒`；`5.5 秒` 保留一位小数 |
| 20 | 到达范围边界时 MUST 禁用对应按钮（`disabled`），MUST NOT 隐藏 | 隐藏会让布局跳动 |

### 3.2 行为契约

| # | 约束 | 原因 |
|---|------|------|
| 21 | 每次点击 MUST **立即**写入 `settings.autoDismissMs` | I-1：弹窗失焦即销毁，MUST NOT 依赖 `blur` |
| 22 | 步进 MUST 为 500ms；范围 MUST 为 `[3000, 10000]` | FR-006 |
| 23 | MUST NOT 存在「输入越界值」的状态 | FR-006：步进器只产生合法值 |
| 24 | 点击后 MUST 回读存储并以回读值渲染 | I-3：显示真实生效值 |
| 25 | 写入进行中 MUST 禁用两个按钮 | I-4：避免并发写入 |
| 26 | MUST NOT 保留数字输入框 | 会引入「失焦丢值」（D2） |

### 3.3 越界夹取逻辑的存留

存储层的 `normalizeAutoDismissMs()` **MUST 保留**（`src/shared/storage.ts`）。

> 理由：步进器不再产生越界值，但该逻辑是**防御性兜底**——其他上下文（内容脚本 / service worker）或历史数据仍可能写入非法值。删除它会让存储层失去自愈能力。契约 `contracts/storage.md` 的相关约定**不变**。

---

## 4. 时区检索契约

### 4.1 目录构建时机（MUST 变更）

| # | 约束 | 原因 |
|---|------|------|
| 27 | 弹窗 MUST NOT 在挂载时预热时区目录 | 实测 65ms（D4）；弹窗高频打开、搜索低频 |
| 28 | 目录 MUST 按需构建（首次检索时） | `src/lib/timezone.ts` 的懒构建逻辑已实现，无需改动 |
| 29 | 首次检索（含目录构建）MUST 在 100ms 内返回结果 | SC-002 / FR-002；实测 ≈66ms |

> **实现提示**：`src/options/components/TimezonePicker.tsx:34` 的预热 `useEffect` MUST 随组件一起删除；`searchTimezones()` 内部的 `getCatalogItems()` 会自动完成懒构建。

### 4.2 检索行为（不变）

| 规则 | 值 |
|------|-----|
| 匹配方式 | 逐条线性扫描 419 条 × `String.includes`（MUST NOT 引入倒排索引） |
| 多词语义 | 空格分隔，AND 语义 |
| 排序 | ID 精确 → ID 前缀 → 城市名 → 显示名 → 目录原序 |
| 结果上限 | 50 条 |

---

## 5. 样式体系契约

### 5.1 单一来源

| # | 约束 | 原因 |
|---|------|------|
| 30 | 弹窗 MUST 用**外部样式表** `src/popup/popup.css` | `prefers-color-scheme` 媒体查询只能写在样式表里；且避免与内联样式两套体系并存（D5） |
| 31 | `src/popup/index.html` MUST NOT 保留内联 `<style>` 块 | 单一来源 |
| 32 | MUST NOT 保留任何内联 `style={{}}` 对象 | 紧凑化需要统一调整尺寸，内联样式无法集中调整 |
| 33 | 颜色 MUST 全部走 CSS 变量（沿用 `options.css` 的 `--tl-*` 变量集） | 深浅色切换只需改一处 |

### 5.2 深浅色

| # | 约束 | 原因 |
|---|------|------|
| 34 | MUST 保留 `@media (prefers-color-scheme: dark)` 变量覆盖块 | FR-015 |
| 35 | 新增的紧凑尺寸 MUST NOT 降低深色模式下的对比度 | FR-015 / SC-011 |

### 5.3 CSS 变量集（沿用，不新增语义）

```css
--tl-bg  --tl-surface  --tl-border  --tl-text
--tl-text-muted  --tl-text-faint  --tl-accent  --tl-accent-hover
--tl-danger  --tl-danger-surface
```

> **紧凑化只改尺寸与间距，不改色板**（§2.1 的字号表、§2.2 的间距表）→ 深色模式专项配色体系仍是显式非目标。

---

## 6. 移除独立设置页的契约

| # | 约束 | 原因 |
|---|------|------|
| 36 | 扩展清单 MUST NOT 再声明独立设置页入口 | FR-011 |
| 37 | 扩展中 MUST NOT 存在任何跳转到独立设置页的链接 | FR-011 / SC-008 |
| 38 | 扩展清单 MUST NOT 出现指向已删除产物的路径 | SC-008 |
| 39 | 原先只在独立设置页可达的每一项设置能力 MUST 在弹窗内可达 | FR-012 |
| 40 | 扩展清单的权限声明 MUST 与 v0.2.0 完全一致 | FR-013 |

---

## 7. 单元测试契约

`tests/unit/duration-stepper.test.ts` MUST 覆盖：

| # | 用例 |
|---|------|
| 1 | 渲染出 `−` / 数值 / `+` 三个元素，两个按钮均为 `type="button"` |
| 2 | 两个按钮均带 `aria-label` |
| 3 | 当前值 3000ms 时 `−` 按钮为 `disabled` |
| 4 | 当前值 10000ms 时 `+` 按钮为 `disabled` |
| 5 | 当前值 5000ms 时两个按钮均可用 |
| 6 | 点击 `+` 调用写入且写入值为 5500 |
| 7 | 点击 `−` 调用写入且写入值为 4500 |
| 8 | 数值呈现为「5 秒」「5.5 秒」（整数秒不带小数） |

`tests/unit/timezone-actions.test.ts`（**由 `options-timezone-actions.test.ts` 重命名**）MUST 保持全部既有用例通过：

| # | 用例 |
|---|------|
| 9 | 超过 3 项被拒绝并给出中文提示 |
| 10 | 同 ID 重复添加为幂等（不新增、不改顺序） |
| 11 | 删除后剩余项的 `order` 压紧为 `0..n-1` |
| 12 | 非法 ID 被拒绝 |

`tests/unit/popup-search-history.test.ts`（**由 `options-search-history.test.ts` 重命名**）MUST 保持全部既有用例通过：

| # | 用例 |
|---|------|
| 13 | 按 `useCount` 降序 → `searchedAt` 降序渲染 |
| 14 | 点击条目触发回调 |
| 15 | 「清空历史」在无条目时不渲染 |

> **零回归要求**：本轮**不新增**任何存储层的测试用例（存储语义零变更）→ `tests/unit/storage.test.ts` **MUST 原样通过，不修改**。
