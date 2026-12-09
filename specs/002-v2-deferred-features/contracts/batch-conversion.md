# 契约：JSON 批量转换

**适用范围**：`src/lib/jmespath-batch.ts`（纯逻辑）+ `src/batch/**`（独立扩展页 UI）

**依据**：[spec.md](../spec.md) US1 / FR-001~FR-014 · [research.md](../research.md) D1~D7

---

## 1. 模块边界

| 层 | 位置 | 约束 |
|----|------|------|
| 查询与归一化 | `src/lib/jmespath-batch.ts` | **纯逻辑**，MUST NOT 依赖 `chrome.*` 或 DOM，可独立单测 |
| 界面 | `src/batch/**` | React 扩展页，MUST NOT 被 content script 引用 |

> **关键约束（C3）**：JMESPath 库 MUST NOT 进入 `dist/content.js`。内容脚本保持零第三方运行时依赖（20 MB 内存预算 / SC-007）。构建上由「独立 HTML 入口」天然隔离——`vite.config.ts` 的 `pages` 模式新增 `batch` 入口，内容脚本的 `content` 模式不引用它。

---

## 2. 纯逻辑模块的公开 API

```ts
/** 表达式求值的结果形态。 */
export type BatchOutcome = 'matched' | 'empty' | 'not-found';

/** 批量提取结果。 */
export interface BatchExtraction {
  /** 提取出的数字（仅保留 number 类型）。 */
  values: number[];
  /** 被跳过的条目数量（非数字类型）。 */
  skippedCount: number;
  /** 结果形态。 */
  outcome: BatchOutcome;
}

/** 批量转换的错误分类。 */
export type BatchErrorKind =
  | 'json-invalid'      // JSON 解析失败
  | 'expression-invalid' // JMESPath 语法错误
  | 'expression-failed'  // 求值失败（超时 / 超限 / 资源限制）
  | 'input-too-large';   // 粘贴内容超过体积上限

/** 批量转换的错误。 */
export interface BatchError {
  kind: BatchErrorKind;
  /** 面向用户的中文提示。 */
  message: string;
  /** 出错位置（JSON 解析错误时为字符位置，其余为 undefined）。 */
  position?: number;
}

/** 粘贴内容的体积上限（UTF-16 码元）。 */
export const MAX_PASTE_LENGTH = 5 * 1024 * 1024;

/**
 * 解析粘贴的 JSON 文本。
 * 失败时返回错误（不抛异常）。
 */
export function parseJsonInput(text: string): { ok: true; data: unknown } | { ok: false; error: BatchError };

/**
 * 用 JMESPath 表达式从 JSON 数据中提取时间戳候选值。
 * 失败时返回错误（不抛异常）。
 */
export function extractTimestamps(
  data: unknown,
  expression: string,
): { ok: true; extraction: BatchExtraction } | { ok: false; error: BatchError };

/**
 * 把提取出的数值归一化为 Unix 毫秒。
 * 非时间戳的数值被跳过（计入 skippedCount）。
 */
export function normalizeTimestampValues(values: number[]): {
  normalized: number[];
  skipped: number;
};

/**
 * 端到端：解析 → 提取 → 归一化。
 */
export function runBatchConversion(
  jsonText: string,
  expression: string,
): { ok: true; normalized: number[]; skipped: number; outcome: BatchOutcome }
  | { ok: false; error: BatchError };
```

---

## 3. 处理管线

```text
粘贴文本
   │
   ├─ length > 5MB ──────────────────► error 'input-too-large'
   │
   ▼
JSON.parse
   │  SyntaxError → 提取 position → error 'json-invalid'
   ▼
validate(expression)
   │  { valid: false, error } ───────► error 'expression-invalid'
   ▼
search(data, expression, LIMITS)
   │  Error ─────────────────────────► error 'expression-failed'
   ▼
结果归一化（null / [] / 标量 / 数组）
   ▼
类型过滤（仅 number）+ 数值归一化
   ▼
BatchExtraction { values, skippedCount, outcome }
```

---

## 4. 结果归一化规则

| 表达式求值结果 | `outcome` | 处理 |
|----------------|-----------|------|
| `null` | `not-found` | 提示「表达式未匹配到任何字段」（FR-006） |
| `[]` | `empty` | 提示「匹配到字段，但结果为空」（FR-006，与上者**必须可区分**） |
| 标量（如 `1704700800`） | `matched` | 包成单元素数组（FR-010） |
| 数组 | `matched` | 逐项处理（FR-010） |
| 对象 / 字符串 / 布尔 | `matched` | 非数字类型 → 跳过并计数（FR-011） |

**实测依据**（research.md D5）：

```
events[*].time   → [1704700800, 1704704400]
events[0].time   → 1704700800            （标量）
events[*].time.x → []                    （空数组，非 null）
missing[*].x     → null                  （路径不存在）
```

---

## 5. 数值归一化规则

输入是 JSON **数值**（已丢失原始字面量形态），MUST 按**数值区间**判定，MUST NOT 复用页面内的**字符串长度**判定（`src/lib/timestamp.ts` 的 `parseTimestamp`）。

| 数值范围 | 判定 |
|---------|------|
| `1e9 ≤ v < 1e10` | 秒级 → `epochMs = v * 1000` |
| `1e12 ≤ v < 1e13` | 毫秒级 → `epochMs = v` |
| 其余（含 `[1e10, 1e12)`、非整数、负数） | **非时间戳** → 跳过并计数 |

**约束**：

- MUST 跳过非整数（`!Number.isInteger(v)`）——JSON 中 `1704700800.5` 不是合法时间戳。
- MUST 跳过负数与 0。
- MUST 跳过 `NaN` / `Infinity`（JSON 本身无法表达，但 `normalizeTimestampValues` 作为纯函数 MUST 自保）。
- 13 位毫秒级的上界 `9999999999999` < `Number.MAX_SAFE_INTEGER`（9007199254740991），无精度丢失风险。

---

## 6. 资源限制

```ts
const SEARCH_LIMITS = {
  maxDepth: 32,
  maxNodes: 512,
  maxOutputSize: 5000,
  timeoutMs: 500,
};
```

| 限制 | 实测行为 | 对用户的表现 |
|------|---------|-------------|
| `maxNodes` | 表达式 AST 节点数超限 → `Error` | 「表达式过于复杂，请简化后重试」 |
| `maxOutputSize` | 投影输出元素数超限 → `Error` | 「提取结果过多（上限 5000 条），请缩小匹配范围」 |
| `timeoutMs` | 求值超时 → `Error` | 「表达式执行超时，请简化后重试」 |
| `maxDepth` | 负值 → `RangeError` | MUST 传合法值；非负整数由代码保证 |

**MUST**：库抛出的原始英文错误 MUST NOT 直接暴露给用户——MUST 捕获并映射为中文提示。

**容量参考**：FR-014 要求支持至少 100 个时间戳；`maxOutputSize: 5000` 提供 50× 余量。实测 100 项投影提取耗时 0.05 ms。

---

## 7. 错误提示文案契约

| `kind` | 中文文案模板 |
|--------|-------------|
| `json-invalid` | 「JSON 解析失败：{库原始消息}（位置 {position}）」 |
| `expression-invalid` | 「JMESPath 表达式语法错误：{error}」 |
| `expression-failed` | 「表达式执行失败：{中文原因}」 |
| `input-too-large` | 「粘贴内容过大（上限 5 MB），请精简后再试」 |

**约束**：

- MUST 为中文。
- `expression-invalid` MUST 带上库返回的 `error` 字符串（实测形如 `Syntax error: expected Star, got: EOF`）——该消息已足够精确，MUST NOT 丢弃。
- JSON 错误 MUST 带上 `position`（实测 Node/V8 的 `SyntaxError` 消息自带 `position N` 与 `(line L column C)`）。
- MUST NOT 用 `alert()`——MUST 在界面上以内联提示呈现。

---

## 8. 独立扩展页契约

**路径**：`src/batch/index.html` → 构建产物 `dist/src/batch/index.html`

**打开方式**：

```ts
chrome.tabs.create({ url: chrome.runtime.getURL('src/batch/index.html') });
```

**入口位置**（FR-003）：

| 入口 | 文件 | 控件 |
|------|------|------|
| 工具栏弹窗 | `src/popup/App.tsx` | 「批量转换」按钮 |
| 设置页 | `src/options/App.tsx` | 「批量转换」按钮 |

**会话状态**（FR-002 / FR-028）：

| 约束 | 实现 |
|------|------|
| 切换到其他标签页再返回，粘贴内容与表达式保留 | 组件内存态（独立页的 JS 上下文不随标签页切换卸载） |
| 关闭标签页后清空 | 内存态天然如此 |
| MUST NOT 持久化 | MUST NOT 写 `chrome.storage` / `chrome.storage.session` / `localStorage` / `sessionStorage` |
| MUST 告知用户会话不保留 | 界面提示：「会话仅保留在当前标签页，关闭后清空」 |

**结果渲染契约**（FR-012 / FR-013）：

- 每行的文本 MUST 与页面内弹窗**完全一致**：「日期时间 + 空格 + UTC 偏移量 + 空格 + 时区 ID」。
- MUST 复用 `formatZoneLine(epochMs, timezoneId, formatId)`，MUST NOT 另建格式化器。
- 时区 ID MUST 以较小字号（12px）与较淡颜色呈现，其余为 14px 常规色——与弹窗的视觉层级一致。
- 用户未配置任何时区时，MUST 回退显示浏览器本地时区一行（与 `buildZoneRows` 的回退规则相同；回退只发生在渲染层，MUST NOT 写入存储）。

**显示格式与自动消失时长**：批量结果页**不涉及**自动消失（MUST NOT 引入计时器）。显示格式 MUST 取当前配置值；用户修改设置后，MUST NOT 强制刷新已显示的结果，但下一次执行转换时 MUST 使用最新配置。

---

## 9. 大结果集的处理

SC-002 要求 100 个时间戳在 1 秒内呈现。实测 1000 ts × 3 tz = 3000 个 DOM 节点。

| 规模 | 处理 |
|------|------|
| ≤ 200 条 | 一次性渲染全部 |
| > 200 条 | MUST 分页（每页 200 条）或虚拟滚动；MUST 告知用户总条数与当前页 |

**性能实测**（research.md）：1000 ts × 3 tz 格式化耗时 24.31 ms——瓶颈在 DOM 渲染而非计算。

---

## 10. 单元测试契约

`tests/unit/jmespath-batch.test.ts` MUST 覆盖：

| # | 用例 |
|---|------|
| 1 | `parseJsonInput` 对合法 JSON 返回 `ok: true` |
| 2 | `parseJsonInput` 对非法 JSON 返回 `json-invalid`，且 `position` 为数字 |
| 3 | `parseJsonInput` 对超过 5 MB 的文本返回 `input-too-large` |
| 4 | `extractTimestamps` 对合法表达式返回提取值 |
| 5 | `extractTimestamps` 对语法错误表达式返回 `expression-invalid`，且 `message` 含库的错误文本 |
| 6 | `extractTimestamps` 对 `null` 结果返回 `outcome: 'not-found'` |
| 7 | `extractTimestamps` 对 `[]` 结果返回 `outcome: 'empty'` |
| 8 | `extractTimestamps` 对标量结果返回 `outcome: 'matched'` 且 `values` 长度为 1（FR-010） |
| 9 | `extractTimestamps` 对混合类型结果跳过非数字并正确计数（FR-011） |
| 10 | `normalizeTimestampValues` 对 10 位区间数值判定为秒级、13 位区间判定为毫秒级 |
| 11 | `normalizeTimestampValues` 对非整数 / 负数 / 0 / `[1e10, 1e12)` 区间数值返回跳过计数 |
| 12 | `runBatchConversion` 端到端：合法 JSON + 合法表达式 → 归一化后的毫秒值数组 |
| 13 | 提取 100 个时间戳的耗时断言 `< 1000ms`（SC-002） |

MUST NOT 依赖宿主环境的时区——所有断言基于 `epochMs` 绝对值。
