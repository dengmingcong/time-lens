# Quickstart：TimeLens v0.2.0 验证指南

**目的**：按本文档即可在本地跑起扩展并逐条验证 v0.2.0 新增功能的验收场景。
**依赖**：[spec.md](./spec.md) · [data-model.md](./data-model.md) · [contracts/](./contracts/) · [research.md](./research.md)

> v0.1.0 的既有验证流程见 `specs/001-create-timelens/quickstart.md`。本文档**只覆盖 v0.2.0 的增量**，并额外包含 v0.1.0 的**回归**检查。

---

## 1. 前置条件

| 项 | 要求 |
|----|------|
| Node.js | ≥ 20（推荐 22 LTS） |
| 包管理器 | pnpm ≥ 9 |
| 浏览器 | 桌面版 Chrome 或 Edge（Chromium 内核，≥ 120） |

---

## 2. 安装与构建

```bash
pnpm install
pnpm typecheck      # tsc --noEmit，必须 0 error
pnpm lint           # eslint，必须 0 warning
pnpm test           # vitest run，必须全部通过
pnpm build
ls dist/src/        # 应包含 popup/ options/ batch/ 三个目录
```

**预期结果**：命令全部成功退出；`dist/src/batch/index.html` 存在。

**新增校验**（JMESPath 未泄漏进内容脚本）：

```bash
grep -c 'jmespath-community' dist/content.js   # 期望 0
grep -c 'jmespath-community' dist/src/background/service-worker.js  # 期望 0
du -sk dist/                                    # 期望 ≤ 1024 KB
```

---

## 3. 在 Chrome 中加载扩展

1. 打开 `chrome://extensions/` → 开启「开发者模式」→「加载已解压的扩展程序」→ 选择 **`dist/`**。
2. 确认扩展卡片显示 **TimeLens**，版本 `0.2.0`。
3. **确认权限区未出现新增权限**（不应出现「剪贴板」相关条目）。
4. 把 TimeLens 图标固定到工具栏。

> 代码改动后需在扩展卡片上点击「刷新」（⌘R）重新加载 `dist/`。

---

## 4. 准备测试页面

```bash
cat > /tmp/timelens-test.html <<'HTML'
<!doctype html><meta charset="utf-8"><title>TimeLens Test</title>
<body style="font:16px/2.5 monospace;padding:40px">
  <p>合法秒级：<span>1704700800</span></p>
  <p>合法毫秒：<span>1704700800000</span></p>
  <p>区间外（2100 年后）：<span>4102444801</span></p>
  <p>区间外（2286 年）：<span>9999999999</span></p>
  <p>恰好等于上界：<span>4102444800000</span></p>
  <p>多个数字：<span>123 456</span></p>
  <p>非时间戳：<span>hello</span></p>
  <button onclick="document.body.appendChild(Object.assign(document.createElement('p'),{textContent:'动态内容 1704700900'}))">追加动态内容</button>
</body>
HTML
python3 -m http.server 8080 --directory /tmp
```

浏览器打开 `http://localhost:8080/timelens-test.html`。

> **注**：该页面是 HTTP（非安全上下文），正好用于验证剪贴板的 `execCommand('copy')` 回退路径。

---

## 5. 端到端验证场景

### 5.1 US1 - JSON 批量转换（P1）

| # | 操作 | 预期结果 |
|---|------|---------|
| 1 | 工具栏图标 → 「批量转换」 | 新标签页打开 `src/batch/index.html` |
| 2 | 在批量页粘贴 `{"events":[{"time":1704700800},{"time":1704704400}]}` | JSON 被接受（无错误提示） |
| 3 | 输入表达式 `events[*].time` → 执行 | 显示 **2** 个时间戳的转换结果 |
| 4 | 每行内容 | `2024-01-08 12:00:00 +0800 Asia/Shanghai` 格式（与页面内弹窗**完全一致**） |
| 5 | 表达式改为 `events[0].time` → 执行 | 显示 **1** 行（标量按单个时间戳处理） |
| 6 | 表达式改为 `missing[*].x` → 执行 | 提示「表达式未匹配到任何字段」 |
| 7 | 表达式改为 `events[*].time.x` → 执行 | 提示「匹配到字段，但结果为空」（**与上一条文案不同**） |
| 8 | 表达式改为 `events[` → 执行 | 提示「JMESPath 表达式语法错误：Syntax error: expected Star, got: EOF」 |
| 9 | 粘贴 `{"a":1,}` → 执行 | 提示 JSON 解析失败并指出位置 |
| 10 | 粘贴非 JSON 文本 → 执行 | 提示 JSON 解析失败 |
| 11 | 表达式 `events[*].name`（字符串字段） | 提示跳过了 N 条（FR-011） |
| 12 | 在批量页粘贴内容 → **切换到另一个标签页** → 切回 | 粘贴内容与表达式**仍在**（FR-002） |
| 13 | 关闭批量页标签页 → 重新打开 | 内容已清空（FR-028，不持久化） |
| 14 | 设置页 → 「批量转换」 | 同样打开批量转换页（FR-003 两个入口） |
| 15 | 未配置任何时区时执行批量转换 | 回退显示浏览器本地时区一行（FR-013） |
| 16 | 粘贴 100 个时间戳的 JSON → 执行 | 结果在 1 秒内出现（SC-002） |

**性能测量**（DevTools → Performance）：

```js
// 在批量页控制台
const data = { events: Array.from({ length: 100 }, (_, i) => ({ time: 1704700800 + i * 3600 })) };
console.time('batch');
// 粘贴 JSON.stringify(data) 并执行 events[*].time
console.timeEnd('batch');   // 期望 < 1000ms
```

### 5.2 US2 - 弹窗复制与固定（P2）

> 前置：站点已启用，且已配置至少 1 个时区。

| # | 操作 | 预期结果 |
|---|------|---------|
| 1 | 双击 `1704700800` | 弹窗出现，含原有的时区行 + **新增的操作按钮行**（复制 / 固定 / 关闭） |
| 2 | 点击「复制」 | 剪贴板内容 = `2024-01-08 12:00:00 +0800 Asia/Shanghai`（含偏移量与时区 ID） |
| 3 | 复制后按钮文案 | 短暂变为「已复制」，约 1.5 秒后复原 |
| 4 | 在别处粘贴 | 得到完整的时间文本（FR-016） |
| 5 | 点击「固定」 | 按钮变为「取消固定」；弹窗**不再**在 5 秒后自动消失 |
| 6 | 固定后点击页面的「追加动态内容」按钮 | 弹窗**保持可见**（FR-018 不因页面内容变化关闭） |
| 7 | 固定后拖动弹窗 | 弹窗跟随移动（FR-020） |
| 8 | 固定后点击「关闭」 | 弹窗立即消失（FR-020） |
| 9 | 固定后点击「取消固定」 | 弹窗恢复自动消失（完整 5 秒后关闭） |
| 10 | 连续操作：双击时间戳 → 点击「复制」 | **弹窗不消失**、复制生效（验证检测器未因按钮点击而误触发） |
| 11 | 在 **HTTPS** 页面重复 #1–#4 | 行为一致（走 Clipboard API 主路径） |
| 12 | 剪贴板写入失败时（DevTools 中阻断） | 按钮显示「复制失败」，弹窗仍在，无 `alert` 弹窗（FR-017） |

### 5.3 US3 - 取值区间校验（P2）

| # | 操作 | 预期结果 |
|---|------|---------|
| 1 | 双击 `4102444801`（2100 年后） | **无弹窗、无报错**（FR-023） |
| 2 | 双击 `9999999999`（2286 年） | **无弹窗、无报错** |
| 3 | 双击 `4102444800000`（恰好等于上界） | **弹窗正常显示**（闭区间，FR-022） |
| 4 | 双击 `1704700800` | 照常显示（既有行为不变） |
| 5 | 双击 `1704700800.123` | 照常显示，毫秒部分正确（FR-024） |
| 6 | 双击 `hello` / `123 456` | 无弹窗（既有行为不变） |

### 5.4 US4 - 搜索历史智能排序（P3）

| # | 操作 | 预期结果 |
|---|------|---------|
| 1 | 连续搜索并选中 `Asia/Tokyo` **5 次** | 历史中该时区只占 1 条 |
| 2 | 再搜索并选中 `America/New_York` 1 次 | `Asia/Tokyo` 排在 `America/New_York` **前面**（使用次数更高） |
| 3 | 搜索 11 个不同时区 | 历史仍只保留 10 条（FR-026） |
| 4 | 点击历史条目 | 快速加入配置列表（既有行为不变） |
| 5 | 「清空历史」 | 列表清空（既有行为不变） |
| 6 | 升级场景：先在 v0.1.0 下产生历史，再升级 | 历史条目**未丢失**，按 `searchedAt` 倒序显示 |

---

## 6. 回归验证（SC-008）

v0.1.0 的全部验收场景 MUST 保持通过。至少逐条核对：

| # | 场景 | 预期 |
|---|------|------|
| 1 | 双击 `1704700800` | 弹窗内容与 v0.1.0 一致（日期时间 14px、时区 ID 12px 淡灰） |
| 2 | 双击 `1704700800000` / `1704700800.123` | 结果正确 |
| 3 | 双击 `hello` / `123 456` | **无弹窗、无报错** |
| 4 | 拖选时间戳 | 同样触发弹窗 |
| 5 | 弹窗 5 秒后自动消失 | （未固定状态下） |
| 6 | 页面 DOM 变更 | 弹窗立即关闭（未固定状态下） |
| 7 | 弹窗可拖动 | 可移动到任意可见位置 |
| 8 | 高 `z-index` 元素遮挡 | 弹窗仍可见 |
| 9 | 工具栏「在本页启用」/「停用」 | 徽标 `ON` 正常，按站点持久化 |
| 10 | 设置页：时区增删 / 格式 / 时长 / 搜索 / 站点权限 | 全部正常 |

**自动化回归**：

```bash
pnpm test
VITEST_TZ=UTC pnpm test
VITEST_TZ=Asia/Tokyo pnpm test
VITEST_TZ=America/New_York pnpm test
```

三次运行结果 MUST 完全一致。

---

## 7. 单元测试验证

```bash
pnpm test
```

**本轮新增/扩展的测试文件**：

| 测试文件 | 覆盖内容 |
|---------|---------|
| `tests/unit/jmespath-batch.test.ts` | JSON 解析、表达式校验、结果归一化、三态区分、类型跳过、数值归一化、资源限制、100 项性能 |
| `tests/unit/timestamp.test.ts`（扩展） | 取值区间：上界端点接受 / 越界拒绝 / 既有矩阵全通过 |
| `tests/unit/storage.test.ts`（扩展） | `useCount` 归一化 / 递增 / 复合排序 / 向后兼容 |
| `tests/unit/content-popup-actions.test.ts` | 固定状态机、复制内容、剪贴板失败处理 |
| `tests/unit/content-popup.test.ts`（扩展） | 按钮行渲染、`pointerdown` 阻止冒泡 |
| `tests/unit/content-detector.test.ts`（新增） | 忽略来自弹窗宿主的事件 |
| `tests/unit/options-search-history.test.ts`（新增） | 历史列表渲染与交互 |

契约与测试的逐条对应见：

- [contracts/batch-conversion.md](./contracts/batch-conversion.md) §10
- [contracts/timestamp-range.md](./contracts/timestamp-range.md) §6
- [contracts/search-history-sorting.md](./contracts/search-history-sorting.md) §6
- [contracts/popup-actions.md](./contracts/popup-actions.md) §6

---

## 8. 性能与体积预算验证

| 指标 | 目标 | 验证方式 |
|------|------|---------|
| 批量转换 100 个时间戳 | ≤ 1s | DevTools Performance，或控制台 `console.time` |
| 弹窗呈现延迟 | ≤ 100ms | DevTools → Performance → 录制双击 |
| 时区检索 | ≤ 100ms | DevTools → Performance → 设置页搜索框输入 |
| `dist/` 体积 | ≤ 1MB | `du -sk dist/` |
| 发布件 ZIP | ≤ 1MB | `pnpm package` 后查看产物大小 |
| 内容脚本体积 | 与 v0.1.0 持平 | `ls -l dist/content.js` |
| 单页内存占用 | ≤ 20MB | `chrome://extensions` → 扩展详情 |

**内容脚本零 JMESPath 泄漏**：

```bash
grep -c 'jmespath-community' dist/content.js   # 期望 0
```

---

## 9. 权限与隐私自查（发布前必做）

| 检查项 | 期望 |
|--------|------|
| `chrome://extensions` 权限区 | 与 v0.1.0 **完全一致**——无「剪贴板」权限 |
| `permissions` | `["storage","activeTab","scripting"]` |
| `optional_host_permissions` | `["*://*/*"]` |
| 站点访问权限列表 | 只列出用户主动启用过的站点 |
| 扩展源码中的网络请求 | 无（`fetch` / `XMLHttpRequest` / `WebSocket` / `sendBeacon` 均为 0） |
| 产物中的网络请求 | 无 |
| **粘贴的 JSON 文本是否落盘** | ❌ **不得**——`chrome.storage.local` 中 MUST NOT 出现用户粘贴的 JSON 内容 |
| 存储写入点 | 仍集中在 `src/shared/storage.ts`（唯一写入点） |

**存储内容自查**（DevTools → Application → Extension Storage）：

```
settings.timezones       → 时区 ID 数组
settings.dateTimeFormat  → 格式 ID
settings.autoDismissMs   → 数字
settings.searchHistory   → 时区 ID + 时间戳 + 次数（🆕）
enabledSites             → origin 数组
```

MUST NOT 出现：用户粘贴的 JSON、JMESPath 表达式、页面内容、选中文本。

---

## 10. 深浅色模式

| 对象 | 浅色 | 深色 |
|------|------|------|
| 页面内弹窗（含新增按钮行） | 白底深字，按钮边框清晰 | 深灰底浅字，按钮边框清晰 |
| 批量转换页 | 清晰可读 | 清晰可读 |
| 工具栏弹窗 | 清晰可读 | 清晰可读 |
| 设置页 | 清晰可读 | 清晰可读 |

> **重点**：新增的 `.tl-actions` 按钮行在深色模式下 MUST 清晰可读（沿用 `content.css` 的 `@media (prefers-color-scheme: dark)` 块）。

---

## 11. 故障排查

| 现象 | 排查方向 |
|------|---------|
| 批量页打不开 | 确认 `dist/src/batch/index.html` 存在；`chrome.runtime.getURL` 的路径是否与产物一致 |
| 表达式总是提示语法错误 | 确认输入的是 JMESPath 语法（如 `events[*].time`）而非 JSONPath（`$.events[*].time`） |
| 提取结果为 0 条 | 「匹配到字段但结果为空」与「未匹配到任何字段」是两种情况——对照提示文案区分 |
| 复制无反应 | 检查是否为 HTTP 页面（走回退路径）；检查控制台是否有剪贴板错误；确认按钮未被拖拽逻辑吞掉 |
| 点击按钮后弹窗消失 | 检测器未排除弹窗宿主事件——检查 `composedPath()` 判断 |
| 固定后仍会消失 | 检查 `setPinned` 是否清除了计时器且跳过了锚点检查 |
| 区间外的数字仍弹窗 | 检查 `parseTimestamp` 是否基于归一化后的 `epochMs` 判定 |
| 历史排序未生效 | 检查存量条目是否缺 `useCount`（应视为 1） |
| 构建后扩展报错 | 选择目录应为 `dist/`；确认 `content.js` 未引入 ESM 导入语句 |

---

## 12. 本次不验证的范围

以下属于后续迭代，不在本指南的验证范围内（见 [spec.md](./spec.md)「显式非目标」）：

- 批量结果的导出为文件（CSV / JSON）
- 用户自定义时间戳取值区间
- 深色模式专项配色体系
- 端到端自动化测试框架
- 宽松识别模式
- 拖拽后重置弹窗倒计时
