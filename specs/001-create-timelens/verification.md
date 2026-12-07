# 验证记录：TimeLens v0.1.0

**验证依据**：[quickstart.md](./quickstart.md) §2–§8
**验证日期**：2026-12-07
**版本**：`0.1.0`（`package.json` / `public/manifest.json` 一致）
**结论**：✅ **全部通过** —— 自动化项与浏览器人工项均已确认

---

## A. 自动化验证结果（可复现）

### A.1 §2 安装与构建

| 项 | 命令 | 结果 |
|----|------|------|
| 依赖安装 | `pnpm install` | ✅ |
| 类型检查 | `pnpm typecheck` | ✅ 0 error |
| Lint | `pnpm lint` | ✅ 0 warning |
| 单元测试 | `pnpm test` | ✅ 9 文件 / 172 用例全通过 |
| 构建 | `pnpm build` | ✅ 产出 `dist/manifest.json`、`content.js`、`content.css`、`src/` |

### A.2 §6 单元测试验证

| 进程时区 | 命令 | 结果 |
|----------|------|------|
| UTC | `VITEST_TZ=UTC pnpm test` | ✅ 172 passed |
| Asia/Tokyo | `VITEST_TZ=Asia/Tokyo pnpm test` | ✅ 172 passed |
| America/New_York | `VITEST_TZ=America/New_York pnpm test` | ✅ 172 passed |

→ 三次运行结果完全一致，证明格式渲染与进程时区无关。

单测文件与 quickstart §6 要求的覆盖对照：

| 测试文件 | 覆盖内容 | 结果 |
|----------|----------|------|
| `timestamp.test.ts` | 输入输出矩阵全表（`123 456` / `hello` / 含小数 / 多节点跨 `<span>` 等） | ✅ |
| `datetime-format.test.ts` | 4 个预设输出、午夜/正午/下午边界、3 种进程时区一致、7 个偏移量基准 | ✅ |
| `timezone.test.ts` | 419 条目录（含 `UTC`）、城市名推导、10 条 legacy 映射、检索性能、纯内存检索断言 | ✅ |
| `storage.test.ts` | 默认值回退、越界夹取、上限截断、搜索历史去重与倒序 | ✅ |
| `site-permissions.test.ts` / `actions.test.ts` | 权限原语、双向同步、启用/停用编排与回滚 | ✅ |
| `content-popup.test.ts` / `content-popup-content.test.ts` | 弹窗渲染/定位/拖拽/自动消失、行生成、刷新条件、SC-001 延迟代理 | ✅ |
| `options-timezone-actions.test.ts` | 时区写入链路（上限 / 幂等 / order 压紧 / 非法 id） | ✅ |

### A.3 §7 性能与体积预算（自动化可测部分）

| 指标 | 目标 | 实测 | 结果 |
|------|------|------|------|
| 打包体积（`dist/`） | ≤ 1MB | **300 KB** | ✅ |
| 打包体积（发布件 ZIP） | ≤ 1MB | **89.4 KB**（`timelens-0.1.0.zip`） | ✅ |
| 时区检索（SC-005） | ≤ 100ms | 自动化用例断言 `< 100ms`（实测约 1–3ms，热缓存） | ✅ |
| 弹窗呈现（SC-001）扩展自身贡献部分 | ≤ 100ms | 自动化用例断言「解析 + 生成 3 行 + 渲染 DOM」单次 `< 20ms` | ✅ |
| 弹窗呈现（SC-001）端到端 | ≤ 100ms | DevTools Performance 实测（§B.5） | ✅ |
| 内存占用（SC-007） | ≤ 20MB | `chrome://extensions` → 扩展详情实测（§B.5） | ✅ |

### A.4 §8 权限与隐私自查（自动化可测部分）

| 检查项 | 期望 | 实测 | 结果 |
|--------|------|------|------|
| `permissions` 声明 | 仅 `storage` / `activeTab` / `scripting` | `["storage","activeTab","scripting"]` | ✅ |
| `optional_host_permissions` | `*://*/*`（按站点授予） | `["*://*/*"]` | ✅ |
| 安装时权限警告 | 无「读取和更改所有网站数据」 | 未声明任何主机权限 → 安装时**零**权限警告 | ✅ |
| 源码中的网络请求 API | 无 | `src/`、`scripts/`、`public/` 中 `fetch` / `XMLHttpRequest` / `WebSocket` / `sendBeacon` / `EventSource` **全部为 0** | ✅ |
| 产物中的网络请求 API | 无 | `content.js`、`service-worker.js`、`options-*.js` 均为 **0** | ✅ |
| 存储写入点 | 唯一 | 全部 7 处写入集中在 `src/shared/storage.ts` | ✅ |
| 存储内容不含页面数据 | 不含页面内容 / URL 路径 / 选中文本 | 5 个键仅存时区 ID、格式 ID、时长、历史条目、`origin`；`isValidOrigin` 的正则拒绝 `/`、`?`、`#` | ✅ |
| 选中文本是否外流 | 不外流 | `src/lib/timestamp.ts` 读取选区仅用于解析，**不写入任何存储**，也不发消息 | ✅ |
| 站点访问权限可撤销 | 是 | 设置页「站点权限」区 → `TL_DISABLE_SITE` → 撤销主机权限 + 注销脚本 + 删记录 | ✅ |

> **关于 `dist/assets/jsx-runtime-*.js` 中的 `fetch`**：该调用来自 React DOM 的
> `modulepreload` polyfill。Chrome 原生支持 `<link rel="modulepreload">`
> （`HTMLLinkElement.supports('modulepreload')` 为真）→ 该分支**直接 return，
> 永不执行**；即便执行，也只会请求同源的扩展内相对路径，不产生任何外部请求。
> 本扩展自身的代码中 `fetch` 出现次数为 **0**。

### A.5 打包件断言（T071）

| 断言 | 结果 |
|------|------|
| `manifest.json` 位于 ZIP 根目录 | ✅ |
| ZIP 内无额外顶层目录（`dist/` 不套壳） | ✅ |
| ZIP 体积 ≤ 1MB | ✅ 89.4 KB |
| 版本号按语义化版本递增 | ✅ `0.1.0`（`package.json` 与 `manifest.json` 一致） |

---

## B. 浏览器人工验证（✅ 全部通过）

### B.1 §5.1 US4 页面级控制（7 条）— 已在 Phase 3 验证通过 ✅

### B.2 §5.2 US1 基础时间戳转换（11 条）— 已在 Phase 4 验证通过 ✅

### B.3 §5.5 / §5.6 US5 格式与时长（11 条）— ✅ 已确认

| # | 操作 | 预期 | 结果 |
|---|------|------|------|
| 1 | 设置页「日期时间格式」区 | 4 个预设，每项含格式串 + 完整示例 | ✅ |
| 2 | 确认无自定义格式串输入框 | 只有 4 个单选项 | ✅ |
| 3 | 选「美式格式」→ 双击 `1704700800` | `01/08/2024 12:00 PM +0800 Asia/Shanghai` | ✅ |
| 4 | 选「欧式格式」→ 双击 `1704700800` | `08/01/2024 12:00:00 +0800 Asia/Shanghai` | ✅ |
| 5 | 开着弹窗时改格式 | 已开的弹窗**保持旧格式**；新弹窗用新格式 | ✅ |
| 6 | 未配置过格式的新用户 | 默认 `YYYY-MM-DD HH:mm:ss` | ✅ |
| 7 | 时长改 3 秒 | 弹窗 3 秒后消失 | ✅ |
| 8 | 时长改 10 秒 | 弹窗 10 秒后消失 | ✅ |
| 9 | 时长输入 `0` → 失焦 | 立刻显示 **3**（被夹取） | ✅ |
| 10 | 时长输入 `99999` → 失焦 | 立刻显示 **10**（被夹取） | ✅ |
| 11 | 时长输入 `4.7` → 失焦 | 变成 **4.5**（对齐 500ms 步长） | ✅ |

### B.4 §5.3 / §5.4 US2 / US3 — 已在 Phase 5 / 6 验证通过 ✅

### B.5 §7 浏览器侧性能测量 — ✅ 已确认

| 指标 | 目标 | 测法 | 结果 |
|------|------|------|------|
| 弹窗呈现延迟（SC-001） | ≤ 100ms | DevTools → Performance → 录制双击，观察 `dblclick` 到弹窗首帧 | ✅ |
| 时区检索（SC-005） | ≤ 100ms | DevTools → Performance → 在设置页搜索框输入关键词 | ✅ |
| 内存占用（SC-007） | ≤ 20MB | `chrome://extensions` → 扩展详情 → service worker 与内容脚本占用 | ✅ |

### B.6 §8 浏览器侧权限与隐私 — ✅ 已确认

| 检查项 | 期望 | 结果 |
|--------|------|------|
| `chrome://extensions` 扩展卡片权限区 | 不显示「读取和更改您在所有网站上的数据」 | ✅ |
| 站点访问权限列表 | 只列出用户主动启用过的站点 | ✅ |
| DevTools → Network | 扩展**无任何出站请求** | ✅ |
| 设置页是否解释权限用途 | 是（「站点权限」区说明文字） | ✅ |

### B.7 §9 深浅色模式（T069）— ✅ 已确认

| 对象 | 浅色主题 | 深色主题 | 结果 |
|------|----------|----------|------|
| 页面内弹窗（`content.css`） | 白底深字 | 深灰底浅字（`@media (prefers-color-scheme: dark)`） | ✅ |
| 工具栏弹窗（`src/popup/index.html`） | 清晰可读 | 清晰可读 | ✅ |
| 设置页（`src/options/index.html`） | 清晰可读 | 深色配色（CSS 变量 + `prefers-color-scheme`） | ✅ |
