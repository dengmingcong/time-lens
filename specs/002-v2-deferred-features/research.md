# 研究文档：TimeLens v2 功能补齐

**分支**: `002-v2-deferred-features` | **日期**: 2026-12-07 | **规格**: [spec.md](./spec.md)

**输入**: 规格说明 `specs/002-v2-deferred-features/spec.md`（US1 JSON 批量转换 / US2 弹窗复制与固定 / US3 取值区间校验 / US4 搜索历史智能排序）

**方法**: 复用 v0.1.0 `research.md` 的既有结论（D13 已备好 JMESPath 预研），本轮只对**必须实测复核**的部分做验证。所有实测数据均为 2026-12-07 在 Node 24.22.3 / V8 上取得，Chrome 同源（同一 V8 与同一 ICU）。

---

## 决策总览

| # | 决策 | 结论 | 状态 |
|---|------|------|------|
| D1 | JMESPath 库选型 | `@jmespath-community/jmespath@1.6.0`（MPL-2.0） | ✅ 复用 v0.1.0 D13，并**实测复核** |
| D2 | MV3 CSP 兼容性 | ✅ 零 workaround（实测 `eval`/`new Function` **0 命中**） | ✅ 实测复核 |
| D3 | 批量转换界面位置 | 独立扩展页 `src/batch/index.html`，`chrome.tabs.create` 打开 | ✅ 复用 D13 |
| D4 | 会话状态持久化 | **内存态**（React state），不落盘 | ✅ 新增结论 |
| D5 | 结果归一化 | 标量包成单元素数组；`null` 与 `[]` 分别处理 | ✅ 实测复核 D13 |
| D6 | 资源限制 | `maxDepth:32` / `maxNodes:512` / `maxOutputSize:5000` / `timeoutMs:500` | ✅ 实测复核 |
| D7 | 粘贴体积上限 | 5 MB（按 UTF-16 码元计） | ✅ 新增结论 |
| D8 | 复制到剪贴板 | **优先 `navigator.clipboard.writeText`，回退 `execCommand('copy')`** | ✅ 新增结论 |
| D9 | 剪贴板权限 | **不新增 `clipboardWrite` 权限** | ✅ 新增结论 |
| D10 | 「固定」弹窗的实现 | 运行时状态 + 跳过自动消失的两种关闭路径 | ✅ 新增结论 |
| D11 | 取值区间下界 | **2000-01-01 下界在现有位数规则下不可达**，需重新表述 | ✅ **实测发现（重要）** |
| D12 | 搜索历史排序 | 引入 `useCount` 字段 + 复合排序 | ✅ 新增结论 |

---

## D1. JMESPath 库选型（复用 D13，实测复核）

**决策**：采用 `@jmespath-community/jmespath@1.6.0`。

**复核依据**（npm registry 实测，2026-12-07）：

| 项 | 实测值 |
|----|--------|
| 最新版本 | `1.6.0`，发布于 2026-11-27（`time` 字段） |
| License | MPL-2.0 |
| `engines.node` | `>=20.19.0`（项目要求 `>=20`，**兼容**） |
| 打包体积（`dist/index.esm.js`） | 88 KB 原始 / **20.9 KB gzip** |
| ESM 入口 | `dist/index.esm.js`（`exports` 字段的 `browser.import`） |
| 类型声明 | `dist/index.d.ts`（自带 `.d.ts`） |
| `sideEffects` | `false`（利于 tree-shaking） |

> v0.1.0 D13 记录的体积为「39.6 KB raw / 11.8 KB gzip」，那是 **1.6.0 之前的旧版**（对应 `index.umd.min.js` 的 UMD 产物）。本轮实测 ESM 产物为 **88 KB raw / 20.9 KB gzip**——数值有变化，但结论不变：**远低于 1 MB 包体预算**（SC-007），且相对 v0.1.0 的 89.4 KB ZIP 只增加约 21 KB。

**Rationale**：TypeScript 原生实现、自带类型、MPL-2.0（弱 copyleft，对闭源分发友好）、2026-11 仍在活跃维护。

**Alternatives considered**：

| 候选 | 结论 | 理由 |
|------|------|------|
| `jmespath`（npm 老包 0.16.0） | ❌ 备选 | 2022-01 最后更新，4 年未动；`foo..bar` 触发 `TypeError` 而非友好错误 |
| `jsonpath-plus` | ❌ 排除 | 规格排除 JSONPath；且含 `new Function` 调用点（MV3 CSP 风险） |
| Chrome 内置 JSON | ❌ 无能力 | 只有 `parse`/`stringify`，无查询语言 |
| `@aws-lambda-powertools/jmespath` | ❌ 排除 | 依赖 `node:crypto`/`node:zlib`，浏览器打包失败 |

---

## D2. MV3 CSP 兼容性（实测复核）

**决策**：✅ 零 workaround，MUST NOT 声明 `content_security_policy`，MUST NOT 使用 sandbox 页。

**实测方法**：下载 1.6.0 tarball，用**词边界**正则扫描 `dist/index.esm.js`（v0.1.0 D13 记录的是「0 命中」，本轮需排除 grep 子串误报）。

```
grep -nE "(^|[^a-zA-Z0-9_$.])eval[[:space:]]*\(|new[[:space:]]+Function[[:space:]]*\(|(^|[^a-zA-Z0-9_$.])Function[[:space:]]*\(" dist/index.esm.js
→ exit=1（0 命中）
```

> ⚠️ **v0.1.0 D13 的「0 命中」结论本身正确，但若用朴素 `grep -c 'eval\|new Function'` 会得到 12 条误报**——全部来自 `evaluateProjectionItems` / `evaluateNode` / `evaluateStreamNode` / `findDisallowedFunction` / `callFunction` / `registerFunction` 等**标识符名中包含 `eval`/`Function` 子串**。复核时必须用词边界正则，否则会误判为 CSP 不兼容。

**Node 内置依赖**：同样扫描 `node:crypto` / `node:zlib` / `require('node:` / `process.` / `Buffer` → **0 命中**。

**原理**：手写 lexer + Pratt parser → AST → TreeInterpreter，**没有「把表达式编译成 JS 字符串」的阶段**，因此天然不需要 `eval`。

---

## D3. 批量转换界面位置（复用 D13）

**决策**：独立扩展页 `src/batch/index.html`（构建产物 `dist/src/batch/index.html`），用 `chrome.tabs.create({ url: chrome.runtime.getURL('src/batch/index.html') })` 打开。

**Rationale**：

1. **toolbar popup 失焦即销毁整个 JS 上下文**——用户「粘贴大段 JSON → 切回原文对照 → 回来继续」的流程会丢失全部输入（FR-002 明确要求保留）。
2. popup 上限约 800×600px，装不下 100 行结果表。
3. 独立页天然满足 FR-002「切换到其他标签页再返回时内容保留」——**页面不卸载，JS 上下文存活**。

**入口**：FR-003 要求「工具栏弹窗 + 设置页」两个入口。

| 入口 | 实现 | 约束 |
|------|------|------|
| 工具栏弹窗（`src/popup/App.tsx`） | 「批量转换」按钮 → `chrome.tabs.create` | popup 会在新标签页打开后销毁——但用户的目标界面在新标签页，输入不丢 |
| 设置页（`src/options/App.tsx`） | 「批量转换」按钮 → `chrome.tabs.create` | 设置页 `open_in_tab: true`，用 `window.open` 亦可；统一用 `chrome.tabs.create` 更可靠 |

**MUST NOT** 引入 `sidePanel` 权限（FR-027：不得新增后台权限）。

---

## D4. 批量会话的状态持久化（新增结论）

**决策**：会话状态（粘贴的 JSON 文本、JMESPath 表达式、结果）**仅存于 React 组件内存**，MUST NOT 写入 `chrome.storage`。

**Rationale**：

- FR-002 只要求「切换到其他标签页再返回时保留」——独立页的 JS 上下文在标签页切换时**不卸载**，内存态天然满足。
- FR-028 明确「粘贴的 JSON 文本不得被持久化」——内存态是唯一能同时满足 FR-002 与 FR-028 的方案。
- 写入 storage 会把用户的接口响应/日志片段留在磁盘上，违反「数据仅存本地且不含页面内容」的隐私基线。

**推论**：**关闭标签页即丢失会话**。这是 FR-028 的必然代价，MUST 在界面上以提示文案明确告知（「会话仅保留在当前标签页，关闭后清空」）。

**MUST NOT** 使用 `chrome.storage.session`——它虽不落盘，但仍是跨会话的持久化介质，且 `storage.session` 需要 `storage` 权限之外的语义澄清；内存态更简单且完全满足需求。

---

## D5. 结果归一化（实测复核 D13）

**决策**：提取结果按下表归一化。

| 表达式 | 实测返回值 | 处理 |
|--------|-----------|------|
| `events[*].time` | `[1704700800, 1704704400]` | 正常数组 |
| `events[0].time` | `1704700800`（**标量**） | 包成 `[result]`（FR-010） |
| `events[*].time.x` | `[]`（**空数组**，非 null） | 展示「匹配到 0 条」 |
| `missing[*].x` | `null` | 展示「表达式未匹配到任何字段」（FR-006） |
| `events[*].name` | `["a", "b"]` | 字符串 → 跳过（FR-011） |
| `@` | 整个文档 | 非数字 → 跳过（FR-011） |

**关键区分（FR-006）**：`null` 与 `[]` 是**两种不同的语义**——前者是「路径不存在」，后者是「路径存在但无元素」。实测确认库返回 `[]` 而非 `null` 的正是「字段存在但投影为空」的情形。界面 MUST 分别提示，不得合并为同一条文案。

**FR-010 的标量归一化**：`events[0].time` 返回标量 → 包成单元素数组 → 与数组路径走**同一条**渲染管线（不写两套分支）。

**FR-011 的类型过滤**：只保留 `typeof === 'number'` 的元素；字符串/布尔/null/对象/数组全部跳过，并统计跳过条数告知用户。注意 `null` 元素在投影结果中会被丢弃（库行为），不计入跳过数。

**边界**：`JSON.parse` 产出的是 `number`，不存在 `BigInt`；超出 `Number.MAX_SAFE_INTEGER`（9007199254740991）的整数会**精度丢失**——13 位毫秒时间戳（最大 9999999999999）远低于该上限，无风险。

---

## D6. 资源限制（实测复核）

**决策**：`search(data, expr, { maxDepth: 32, maxNodes: 512, maxOutputSize: 5000, timeoutMs: 500 })`。

**实测行为**：

| 限制 | 实测 | 说明 |
|------|------|------|
| `maxNodes` | `maxNodes: 2` → `Error: Expression exceeds maximum allowed node count of 2` | 限制**表达式 AST 节点数**，防复杂表达式 |
| `maxOutputSize` | 100 项 + `maxOutputSize: 50` → `Error: Output size exceeds maximum allowed size of 50` | 限制**输出数组长度**（实测 n=2000 + limit=5000 → 通过） |
| `maxOutputSize` | n=100 + `maxOutputSize: 100` → 通过 | **等于上限时通过**（`>` 而非 `>=`） |
| `maxDepth` | 负值 → `RangeError: maxDepth must be a non-negative integer` | MUST 传合法非负整数，否则库抛错 |
| `timeoutMs` | `timeoutMs: 0` → `Error: Query execution timed out after 0ms` | 表达式求值超时 |

**`maxOutputSize` 的语义澄清**：它限制的是**投影输出的元素个数**，不是字符数。因此 `maxOutputSize: 5000` 意味着「最多提取 5000 个值」。实测 50000 项的大数组 + `maxOutputSize: 5000` → 抛 `Output size exceeds maximum allowed size of 5000`（**在收集阶段中断**，不会先构建完整数组）。

**决策含义**：FR-014 要求「支持处理至少 100 个时间戳」。`maxOutputSize: 5000` 给到 **50× 余量**，而实测 100 项的投影提取耗时仅 **0.05ms**。

**MUST**：库抛出的 `Error`（非 `ParserError`）需要被捕获并转成中文提示——MUST NOT 让原始英文错误直接暴露给用户。

---

## D7. 粘贴体积上限（新增结论）

**决策**：粘贴文本上限 **5 MB**（按 UTF-16 码元计，即 `text.length`）。

**Rationale**：v0.1.0 D13 建议 5 MB「避免误粘整个日志文件导致页面卡死」。实测该量级下 `JSON.parse` + `search` 的耗时：

| 场景 | 实测 |
|------|------|
| 2.24 MB JSON 的 `JSON.parse` | ~18 ms |
| 50000 项投影提取（`maxOutputSize: 5000`） | 在收集阶段即中断，未耗时 |

**MUST**：超限时给出中文提示（「粘贴内容过大（上限 5 MB），请精简后再试」），MUST NOT 卡死页面。

---

## D8–D9. 剪贴板写入路径与权限（新增结论）

**决策**：

1. **主路径**：`navigator.clipboard.writeText(text)`。
2. **回退路径**：`document.execCommand('copy')` + 临时 `<textarea>` + `select()`。
3. **MUST NOT** 新增 `clipboardWrite` 权限。

**Rationale（权限）**：`clipboardWrite` 权限会改变扩展在 `chrome://extensions` 的权限画像，违反 FR-027（权限画像必须与 v0.1.0 保持一致）与章程「权限声明的增删 MUST 单独确认」。而 v0.1.0 的权限集是 `storage` + `activeTab` + `scripting` + 可选主机权限——`clipboardWrite` 是**新增的常驻权限**，MUST NOT 引入。

**Rationale（技术可行性）**：实测检索结论——

| 环境 | `navigator.clipboard.writeText` | 说明 |
|------|------------------------------|------|
| HTTPS 页面 + 用户手势 | ✅ 可用 | 需要**瞬时用户激活**（transient activation） |
| HTTP 页面（非安全上下文） | ❌ `navigator.clipboard` 为 `undefined` | Clipboard API 仅在**安全上下文**可用 |
| 扩展页（popup/options） | ⚠️ 需 `document.hasFocus()` | popup 失焦即销毁，实践中易失败 |

> ⚠️ **本项目的关键约束**：复制按钮在**页面内的 Shadow DOM 弹窗**中，属于 **content script 上下文**，执行在**宿主页的 origin** 下。若宿主页是 HTTP（非安全上下文），`navigator.clipboard` 不存在 → MUST 走 `execCommand` 回退。content script 中的 `document.execCommand('copy')` 在用户手势下可用。

**实现要点**：

1. **MUST** 在用户手势的同步调用栈内触发 `writeText`——MUST NOT 在 `await` 之后再调用（会丢失 transient activation）。
2. **MUST** 检查 `navigator.clipboard` 是否存在，缺失时直接走回退路径。
3. 回退路径的临时 `<textarea>` MUST 立即 `remove()`，MUST NOT 残留于页面。
4. **MUST NOT** 用 `alert()` 做失败反馈（阻塞 + 污染页面）——用弹窗内的内联提示。
5. 两条路径都失败时，MUST 显示中文失败提示（FR-017）。

**回退路径的实现约束**：临时 textarea 会**创建选区**，可能触发本扩展的检测器。实现时 MUST 在写入剪贴板的瞬间抑制检测器的 `selectionchange`/`mouseup` 处理（用一个短时抑制标志），避免「复制」动作本身触发一次误识别。

---

## D10. 「固定」弹窗的实现（新增结论）

**决策**：固定是**运行时状态**（`pinned: boolean`），存于 content script 的内存，不持久化。

**关键实现点**：现有 `startAutoDismiss` 有**两条**独立的关闭路径，MUST **同时**抑制：

| 关闭路径 | 现状 | 固定后的行为 |
|---------|------|-------------|
| ① `setTimeout(autoDismissMs)` 到期 | `onDismiss()` | MUST 清除计时器 / 或到期时检查 pinned 标志跳过 |
| ② DOM 变更导致锚点失效 | rAF 循环检查 `anchor.isConnected` / 矩形塌缩 / 位移 | MUST 在 pinned 时跳过锚点相关检查 |

**但 MUST NOT 跳过**：`host.isConnected === false` 检查。宿主被页面摘除时弹窗已经不在屏幕上了，继续保留是资源泄漏。

**Rationale**：FR-018 明确「不再因页面内容变化而关闭」，但「宿主被摘除」不是「页面内容变化」导致的结果，而是弹窗本身已消失——此时正确行为是清理资源。

**FR-019（取消固定）**：取消后 MUST **恢复原有的自动消失行为**。实现上重新启动一个完整的 `autoDismissMs` 计时器（MUST NOT 恢复「剩余时间」——用户心智是「我重新开始看」）。

**FR-020（固定后仍可手动关闭 / 拖动）**：关闭按钮 MUST 与固定按钮并列；拖拽逻辑 MUST NOT 因 pinned 状态而禁用。

**弹窗 UI 的新元素**：现有弹窗只有 `.tl-row` × N。固定 + 复制需要新增一个**操作按钮行**（`.tl-actions`），放置「复制」「固定」「关闭」三个按钮。

> ⚠️ **指针事件的交互冲突**：现有 `popup-drag.ts` 在 `pointerdown` 上调用 `preventDefault()`。按 Pointer Events 规范，**取消 pointerdown 会阻止后续的兼容性 mouse 事件（mousedown/mouseup）**，但 **`click` 事件不受影响**（规范原文："Calling `preventDefault` during a pointer event MUST NOT have an effect on whether `click`, `auxclick` or `contextmenu` events are fired"）。因此按钮的 `click` 处理器仍能正常触发。**但**按钮的 `pointerdown` 冒泡到面板时，会启动拖拽逻辑并 `setPointerCapture`——实现时 MUST 在按钮上 `stopPropagation()`，避免「点按钮」被误判为「拖拽」。

> ⚠️ **检测器误触发的风险**：点击弹窗内的按钮会在宿主页上产生 `mouseup` → 触发 `src/content/detector.ts` 的检测流程。现有实现靠 `DUPLICATE_WINDOW_MS = 500` 去重，但用户点按钮时通常已超过 500ms。**MUST** 在检测器中排除来自弹窗宿主（`#timelens-root`）的事件——用 `event.composedPath()` 判断，MUST NOT 用 `event.target`（Shadow DOM 会重定向 target）。

---

## D11. 取值区间的下界在现有位数规则下不可达（实测发现，重要）

**决策**：**修正 FR-022 的下界表述**，取值区间下界由「2000-01-01」改为「**由位数规则自然确定的有效下界**」。

**实测推导**：

```
10 位秒级：最小值 1000000000  →  2001-09-09T01:46:40Z
13 位毫秒级：最小值 1000000000000  →  2001-09-09T01:46:40Z
```

两者**均已晚于** 2000-01-01T00:00:00Z（= 946684800000 ms）。

**含义**：现行规则「13 位 → 毫秒级 / 10 位 → 秒级」**已经**排除了 2001-09-09 之前的所有时间戳。因此：

- **下界 2000-01-01 是不可达的**——没有任何 10 位或 13 位数字串落在 `[2000-01-01, 2001-09-09)` 区间内。
- **上界 2100-01-01 是真实生效的**：10 位秒级 `>= 4102444800`（2100-01-01）与 13 位毫秒级 `>= 4102444800000` 均须被拒绝。

**因此区间校验的实际效果 = 仅上界校验**。下界写成什么值都不影响行为。

**规格修正建议（须经用户确认）**：FR-022 当前的「下界必须为 2000-01-01」在实现上是**无法被测试的**（不存在落在该下界以下却仍满足位数规则的输入）。两种表述：

| 选项 | 表述 | 可测试性 |
|------|------|---------|
| **A** | 保留「下界 2000-01-01」为**语义声明**（区间下限），实现按**闭区间** `[lower, upper]` 判定；断言用「位数规则已隐含该下界」说明 | 部分（端点值本身位数不符，无法构造） |
| **B** | 区间定义为「位数规则允许的范围内，且不晚于 2100-01-01」，即**只有上界是有效约束** | ✅ 完全可测试 |

**推荐 B**——它与实际行为一致，可被单元测试完整覆盖。

**上界闭区间还是开区间**：FR-022 说「落在区间端点上的值必须被接受」→ **闭区间**。`4102444800000`（2100-01-01T00:00:00Z，13 位）与 `4102444800`（同刻，10 位秒级）**均须被接受**。

**秒级带小数（FR-024）**：小数只影响毫秒部分，区间判定 MUST 基于**归一化后的 `epochMs`**，MUST NOT 基于原始字符串。`4102444800.001` → epochMs `4102444800001` → 晚于上界 → 拒绝。

---

## D12. 搜索历史智能排序（新增结论）

**决策**：在 `SearchHistoryEntry` 中**新增 `useCount` 字段**，排序规则为「`useCount` 降序 → `searchedAt` 降序」。

**数据结构变化**：

```ts
export interface SearchHistoryEntry {
  timezoneId: string;
  searchedAt: number;   // 最近使用时间
  useCount: number;      // 累计使用次数（新增）
}
```

**写入语义**（`addSearchHistory`）：

```
1. 读取现有历史
2. 找到同 timezoneId 的旧条目 → 取其 useCount（无则 0）
3. 新条目 { timezoneId, searchedAt: Date.now(), useCount: 旧 useCount + 1 }
4. 置于数组头部
5. 长度 > 10 截断尾部
6. 写回
```

**关键取舍**：**计数在「搜索并选中」时递增**（`src/options/App.tsx` 的 `handlePick` 路径），而**点击历史条目快速添加时不递增**（`handleHistoryPick` 路径）——后者刻意不重写历史条目（现有代码注释明确说明「历史记录的是『搜索』行为」）。保持该语义不变。

**FR-026（既有规则保持不变）**：

| 规则 | 保持 |
|------|------|
| 总条数上限 10 | ✅ 不变 |
| 同一时区只占一条 | ✅ 不变（写入时移除同 ID 旧条目） |
| 非法条目丢弃 | ✅ 不变 |

**向后兼容**：既有存储中的条目**没有** `useCount` 字段。规范化时 MUST 缺失即视为 `1`（视为已用过一次），MUST NOT 丢弃这些条目——否则升级后会清空用户的历史。

**排序稳定性**：两条目 `useCount` 与 `searchedAt` 全相同时，MUST 保持数组原序（MUST NOT 依赖 `Array.prototype.sort` 的实现稳定性作为契约）。

---

## 性能预算实测（复核 SC-002 / SC-014）

**测量条件**：Node 24.22.3 / V8，`Intl.DateTimeFormat` 实例按 `timezoneId` 缓存（沿用 `src/lib/datetime-format.ts` 的既有缓存策略），格式 `iso`，3 个时区。

| 场景 | 实测 | 预算 | 余量 |
|------|------|------|------|
| 冷启动 100 ts × 3 tz | 39.85 ms | ≤ 1 s | 25× |
| 热路径 100 ts × 3 tz | 4.97 ms | ≤ 1 s | 200× |
| 热路径 1000 ts × 3 tz | 24.31 ms | ≤ 1 s | 41× |
| JMESPath 提取 100 项 | 0.05 ms | — | — |

**结论**：SC-002（100 个时间戳 ≤ 1 秒）有充足余量。瓶颈在 **DOM 渲染**而非计算——1000 项 × 3 时区 = 3000 个 DOM 节点，需分页或虚拟滚动（见 plan.md「显式非目标」）。

**复用既有缓存**：`src/lib/datetime-format.ts` 已按 `timezoneId` 缓存 formatter，MUST NOT 为批量转换另建一套格式化器。

---

## 隐含约束清单（供 Phase 1 设计参考）

| # | 约束 | 来源 |
|---|------|------|
| C1 | `src/lib/**` MUST NOT 依赖 `chrome.*` 或 DOM —— JMESPath 封装层须落在此处以便单测 | plan.md 关键分层约束 |
| C2 | `src/content/**` MUST NOT 引入 React | plan.md 关键分层约束 |
| C3 | 内容脚本零第三方运行时依赖 —— **JMESPath 库 MUST NOT 进入 `dist/content.js`** | SC-007 / 20 MB 内存预算 |
| C4 | 全部用户配置仅存 `chrome.storage.local`，MUST NOT 发往远程 | FR-028 |
| C5 | 权限集 MUST 保持 `storage` + `activeTab` + `scripting` + 可选主机权限 | FR-027 |
| C6 | 界面文案 MUST 为中文，JMESPath 等专有名词保留英文 | 章程附加约束 |
| C7 | 粘贴的 JSON 文本 MUST NOT 持久化 | FR-028 |
| C8 | 弹窗操作按钮 MUST NOT 触发拖拽或检测器 | D10 |
