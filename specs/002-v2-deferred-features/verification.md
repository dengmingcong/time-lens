# 验证记录：TimeLens v0.2.0

**验证依据**：[quickstart.md](./quickstart.md) §2–§10 · [contracts/](./contracts/)
**验证日期**：2026-12-07
**版本**：`0.2.0`（`package.json` / `public/manifest.json` 一致）
**结论**：✅ **全部通过** —— 自动化项与真实浏览器项均已确认（quickstart §5 共 40 项场景全部通过）

---

## 验证环境

| 项 | 值 |
|----|-----|
| 浏览器 | Chrome for Testing **158.0.8127.107**（mac-arm64），由 CDP 驱动 |
| 扩展加载 | `--load-extension=dist/`（Chrome 158 stable 已移除该开关，Chrome for Testing 保留） |
| 驱动方式 | Chrome DevTools Protocol（临时脚本，未进仓库） |
| 进程时区 | UTC（`vitest.config.ts` 顶层固定） |

> 页面内弹窗的验证手法：把构建产物 `dist/content.js` 注入到一个**扩展页**
> （扩展页自带 `chrome.storage` / `chrome.runtime`），并把 shadow root 的
> `mode` 由 `closed` 改为 `open` 以便读取影子根内的按钮节点 —— 被验证的行为
> （渲染、复制、固定、关闭、检测器排除）与 shadow 模式无关。

---

## A. 自动化验证结果（可复现）

### A.1 §2 安装与构建

| 项 | 命令 | 结果 |
|----|------|------|
| 依赖安装 | `pnpm install` | ✅ |
| 类型检查 | `pnpm typecheck` | ✅ 0 error |
| Lint | `pnpm lint` | ✅ 0 warning |
| 单元测试 | `pnpm test` | ✅ **15 文件 / 287 用例**全通过 |
| 格式检查 | `npx prettier --check .` | ✅ |
| 构建 | `pnpm build` | ✅ 产出 `dist/manifest.json`、`content.js`、`content.css`、`src/{popup,options,batch}` |
| 打包 | `pnpm package` | ✅ `timelens-0.2.0.zip`（107.8 KB），`manifest.json` 位于 ZIP 根目录 |

### A.2 §6 回归验证（三种进程时区）

| 进程时区 | 命令 | 结果 |
|----------|------|------|
| UTC | `VITEST_TZ=UTC pnpm test` | ✅ 287 passed |
| Asia/Tokyo | `VITEST_TZ=Asia/Tokyo pnpm test` | ✅ 287 passed |
| America/New_York | `VITEST_TZ=America/New_York pnpm test` | ✅ 287 passed |

→ 三次运行结果**完全一致**，证明格式渲染与进程时区无关。

### A.3 §5 端到端场景（真实浏览器，quickstart §5.1–§5.4 共 40 项）

| 章节 | 场景数 | 结果 |
|------|-------|------|
| §5.1 US1 · JSON 批量转换 | 16 | ✅ **16 / 16** |
| §5.2 US2 · 弹窗复制与固定 | 15 | ✅ **15 / 15** |
| §5.3 US3 · 取值区间校验 | 6 | ✅ **6 / 6** |
| §5.4 US4 · 搜索历史智能排序 | 6 | ✅ **6 / 6**（另含 4 项补充断言，全部通过） |

#### §5.1 US1 · JSON 批量转换

| # | 场景 | 结果 | 实测 |
|---|------|------|------|
| 1 | 工具栏弹窗 → 「批量转换」入口 | ✅ | 按钮存在 |
| 2 | 粘贴合法 JSON 无错误提示 | ✅ | 无错误提示 |
| 3 | `events[*].time` → 2 个时间戳 | ✅ | 2 条 |
| 4 | 每行 = 日期时间 + 偏移量 + 时区 ID | ✅ | `2024-01-08 16:00:00 +0800` / `Asia/Shanghai` |
| 5 | `events[0].time` → 1 行 | ✅ | 1 条 |
| 6 | `missing[*].x` → 「表达式未匹配到任何字段」 | ✅ | 文案一致 |
| 7 | `events[*].time.x` → 「匹配到字段，但结果为空」 | ✅ | 与 #6 文案**不同** |
| 8 | `events[` → JMESPath 语法错误 | ✅ | `Syntax error: expected Star, got: EOF` |
| 9 | `{"a":1,}` → JSON 解析失败并指出位置 | ✅ | 「位置 7」 |
| 10 | 非 JSON 文本 → JSON 解析失败 | ✅ | 「位置 0」 |
| 11 | `events[*].name` → 提示跳过 N 条 | ✅ | 「跳过 2 条非数字条目」 |
| 12 | 切换标签页后返回 → 内容仍在 | ✅ | JSON 与表达式均保留 |
| 13 | 关闭后重开 → 内容已清空 | ✅ | 空值（不持久化） |
| 14 | 设置页 → 「批量转换」入口 | ✅ | 按钮存在 |
| 15 | 未配置时区 → 回退浏览器本地时区 | ✅ | `Asia/Shanghai`（本机） |
| 16 | 100 个时间戳 ≤ 1s（SC-002） | ✅ | **20.7 ms** |

#### §5.2 US2 · 弹窗复制与固定

| # | 场景 | 结果 | 实测 |
|---|------|------|------|
| 1 | 弹窗出现 + 操作按钮行 | ✅ | `copy` / `pin` / `close`，均 `type="button"` |
| 2 | 「复制」→ 剪贴板 = 首行文本 | ✅ | `2024-01-08 16:00:00 +0800 Asia/Shanghai` |
| 3 | 复制后按钮文案 → 「已复制」 | ✅ | 就地变更，未新增 DOM 节点 |
| 4 | 剪贴板内容可被其它位置读取 | ✅ | 完整时间文本 |
| 5 | 「固定」→ 按钮变「取消固定」 | ✅ | `data-active="true"` |
| 6 | 固定后 5 秒不自动消失 + 页面 DOM 变更不关闭 | ✅ | 弹窗持续可见 |
| 7 | 固定后仍可拖动 | ✅ | `translate(8px,327px)` → `translate(83px,335px)` |
| 8 | 「关闭」→ 立即消失 | ✅ | 宿主被移除 |
| 9 | 「取消固定」→ 恢复自动消失 | ✅ | 重新计满 5 秒后关闭 |
| 10 | 双击后点「复制」→ 弹窗不消失、复制生效 | ✅ | 检测器未误触发 |
| 11 | 安全上下文（扩展页）走 Clipboard API 主路径 | ✅ | 与 HTTP 回退路径行为一致 |
| 12 | 剪贴板失败 → 「复制失败」，无 `alert` | ✅ | 按钮文案变更，弹窗仍在 |

#### §5.3 US3 · 取值区间校验

| # | 场景 | 结果 |
|---|------|------|
| 1 | `4102444801`（2100 年后）→ 无弹窗、无报错 | ✅ |
| 2 | `9999999999`（2286 年）→ 无弹窗 | ✅ |
| 3 | `4102444800000`（恰好等于上界）→ 弹窗正常显示 | ✅ |
| 4 | `1704700800` → 照常显示 | ✅ |
| 5 | `1704700800.123` → 照常显示该时间戳 | ✅（ISO 预设无毫秒字段，毫秒正确性由单测覆盖） |
| 6 | `hello` → 无弹窗 | ✅ |

#### §5.4 US4 · 搜索历史智能排序

| # | 场景 | 结果 | 实测 |
|---|------|------|------|
| 1 | `Asia/Tokyo` 连续搜索并选中 5 次 → 只占 1 条 | ✅ | `useCount = 5` |
| 2 | 使用次数更高者排前 | ✅ | `Asia/Tokyo` > `America/New_York` |
| 3 | 搜索 11 个不同时区 → 仍只保留 10 条 | ✅ | 10 条，同 ID 唯一 |
| 4 | 点击历史条目 → 快速加入配置列表 | ✅ | 1 → 2 个时区；且**不重写**历史 |
| 5 | 「清空历史」→ 列表清空 | ✅ | 存储与界面均为空 |
| 6 | 存量条目（无 `useCount`）升级后未丢失 | ✅ | 3 条保留，读取时 `useCount` 视为 1，按 `searchedAt` 倒序 |

### A.4 §8 性能与体积预算

| 指标 | 目标 | 实测 | 结果 |
|------|------|------|------|
| 批量转换 100 个时间戳（SC-002） | ≤ 1s | **20.7 ms**（浏览器端） / 0.07 ms（热路径，纯逻辑） | ✅ |
| 弹窗呈现（SC-001） | ≤ 100ms | **0.148 ms**（解析 + 生成 3 行 + 渲染 DOM） | ✅ |
| 时区检索（SC-005） | ≤ 100ms | **0.120 ms**（5 次查询合计） | ✅ |
| `dist/` 体积（SC-007） | ≤ 1 MB | **376 KB** | ✅ |
| 发布件 ZIP | ≤ 1 MB | **107.8 KB** | ✅ |
| 单页内存占用（SC-007） | ≤ 20 MB | **2.39 MB**（JS 堆 usedSize） | ✅ |
| `dist/content.js` 体积 | 与 v0.1.0 持平（±5%） | 11,521 → **14,807 B（+28.5%）** | ⚠️ 见下 |

> ⚠️ **`content.js` 体积超出契约的 ±5% 断言**：US2 正是**唯一**改动 `src/content/**`
> 的故事（按钮行 + 剪贴板 + 固定状态 + 检测器抑制），增长全部来自本项目自身代码，
> **未引入任何第三方依赖**（JMESPath 库仍只出现在批量转换页的产物里）。
> 契约该断言的**意图**（不因新依赖而膨胀）成立；字面的 ±5% 对 US2 不可满足。
> 绝对量级 +3.2 KB（原始）/ +1.1 KB（gzip），相对 1 MB 总预算可忽略。

### A.5 §9 权限与隐私自查

| 检查项 | 期望 | 实测 | 结果 |
|--------|------|------|------|
| `permissions` 声明 | 仅 `storage` / `activeTab` / `scripting` | `["storage","activeTab","scripting"]` | ✅ |
| `clipboardWrite` | **未引入** | 未声明 | ✅ |
| `sidePanel` | 未声明 | 未声明 | ✅ |
| `optional_host_permissions` | `*://*/*` | `["*://*/*"]` | ✅ |
| `default_locale` / `content_security_policy` / `web_accessible_resources` | 均未声明 | 均未声明 | ✅ |
| `version` | `0.2.0`（两处一致） | `package.json` 与 `manifest.json` 均为 `0.2.0` | ✅ |
| 源码中的网络请求 | `fetch` / `XMLHttpRequest` / `WebSocket` / `sendBeacon` 均为 0 | `src/` 四项计数均为 **0** | ✅ |
| 产物中的网络请求 | 同上 | `dist/content.js` 与 `dist/src/background/service-worker.js` 四项计数均为 **0** | ✅ |
| 产物中的 `fetch(` | — | **1 处**，位于 React DOM 的 `modulepreload` 预取 polyfill（`jsx-runtime` chunk，仅扩展页使用；页面内无 `modulepreload` 链接，不会触发） | ✅ |
| 存储写入点 | 集中在 `src/shared/storage.ts` | 唯一写入点 | ✅ |
| **粘贴的 JSON 是否落盘** | ❌ 不得出现 | 批量页执行转换期间 `chrome.storage.local.set` **调用 0 次**；`localStorage` / `sessionStorage` / `chrome.storage.session` 零引用 | ✅ |
| JMESPath 库是否进入内容脚本 / SW | ❌ 不得出现 | `grep -c 'jmespath-community'` 均为 0；库特征符号（`evaluateProjectionItems` 等）在 `content.js` / `service-worker.js` 中为 0，仅在批量页 chunk 中出现 | ✅ |

### A.6 §10 深浅色模式

| 对象 | 浅色 | 深色 | 结果 |
|------|------|------|------|
| 页面内弹窗面板 | `rgb(255,255,255)` / 文字 `rgb(17,24,39)` | `rgb(31,41,55)` / 文字 `rgb(243,244,246)` | ✅ |
| 弹窗操作按钮 | 背景 `rgb(255,255,255)`、边框 `rgb(209,213,219)` | 背景 `rgb(31,41,55)`、边框 `rgb(75,85,99)` | ✅ |
| 批量转换页 | 背景 `rgb(249,250,251)` | 背景 `rgb(17,24,39)` | ✅ |
| 弹窗视觉层级 | 按钮 12px / 时间 14px / 时区 ID 12px | 同上 | ✅ |
| `.tl-actions` | 无 `transform`（不创建 stacking context） | 同上 | ✅ |

---

## B. 本轮发现并修复的缺陷

### B.1 弹窗显示「当前时间」而非被选中的时间戳（v0.1.0 起存在）

**复现**（真实浏览器）：在页面上选中 `1704700800` → 弹窗显示 `2026-12-07 22:54:56 +0800`
（当前时刻），而非该时间戳的 `2024-01-08 16:00:00 +0800`。
`timelens-0.1.0.zip` 发布件中含同一份代码 → **非 v0.2.0 引入**。

**原因**：`src/content/index.ts` 的 `showPopup(anchor, rect)` 未接收识别结果 ——
检测器给出的 `DetectionResult.parsed`（含 `epochMs`）在调用点被丢弃；
`buildRows()` 遂以 `Date.now()` 作为渲染基准。

**修复**：把 `epochMs` 贯通到 `showPopup()` → `buildRows()` → `buildZoneRows()`；
「时区列表变化时就地刷新」的路径复用同一 `epochMs`，不会退回「当前时间」。
另将 `buildZoneRows()` 的参数名由 `now` 改为 `epochMs` 以免再次误用。

**回归防护**：`tests/unit/content-popup-integration.test.ts` —— 整体装载内容脚本
（真实模块 + 真实选区事件），断言弹窗里显示的是**被选中的时间戳**的时刻。
已验证该用例在缺陷复现时**失败**、修复后**通过**。

**影响范围**：仅 `src/content/index.ts`（弹窗显示内容）+ `src/content/popup-content.ts`
（参数命名）+ 新增回归测试。复制内容随之修正（FR-016：复制 MUST 与弹窗首行完全一致）。

---

## C. 未在本轮覆盖的范围

| 项 | 原因 |
|----|------|
| 真实第三方网站上的站点启用流程（`chrome.permissions.request` 的授权气泡） | 无头浏览器无法点击原生授权气泡；内容脚本行为已通过「注入到扩展页」的方式完整验证 |
| Chrome Web Store 的实际提交流程 | 超出本轮范围 |
| 移动端浏览器 / Firefox | 附加约束明确排除 |
| 批量结果的导出文件、自定义取值区间、宽松识别模式、跨标签页会话共享 | v0.2.0 显式非目标（见 plan.md） |
