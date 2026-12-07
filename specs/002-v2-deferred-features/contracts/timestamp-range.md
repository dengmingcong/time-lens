# 契约：时间戳取值区间校验

**适用范围**：`src/lib/timestamp.ts`（纯函数，无 DOM / 无 `chrome.*` 依赖）

**依据**：[spec.md](../spec.md) US3 / FR-021~FR-024 · [research.md](../research.md) D11

> 本契约**扩展** v0.1.0 的 `contracts/timestamp-parsing.md`，不取代它。位数判定、唯一数字序列、秒级小数截断等规则全部继续有效。

---

## 1. 取值区间的定义

```
有效时间戳 = 位数规则成立 ∧ epochMs ≤ 2100-01-01T00:00:00Z
```

**上界**：`4102444800000` ms（= `4102444800` 秒 = 2100-01-01T00:00:00Z）

**闭区间**：落在 2100-01-01 当天的值 MUST 被接受。

| 输入 | epochMs | 判定 |
|------|---------|------|
| `4102444800`（10 位秒级） | `4102444800000` | ✅ 接受（恰好等于上界） |
| `4102444800000`（13 位毫秒级） | `4102444800000` | ✅ 接受 |
| `4102444801` | `4102444801000` | ❌ 拒绝（晚于上界） |
| `4102444800001` | `4102444800001` | ❌ 拒绝 |
| `4102444800.001` | `4102444800001` | ❌ 拒绝（FR-024：小数归一化后判定） |
| `9999999999`（10 位） | `9999999999000` | ❌ 拒绝（2286-11-20） |
| `9999999999999`（13 位） | `9999999999999` | ❌ 拒绝（2286-11-20） |

### 1.1 关于下界

位数规则（10 位秒级 / 13 位毫秒级）已隐含一个**更晚**的下界：

```
10 位秒级最小值：1000000000      → 2001-09-09T01:46:40Z
13 位毫秒级最小值：1000000000000  → 2001-09-09T01:46:40Z
```

两者均晚于 2000-01-01，因此**下界不可达**——不存在落在 `[2000-01-01, 2001-09-09)` 却仍满足位数规则的输入。

**结论**：有效约束**仅为上界**。实现 MUST NOT 引入一个永不生效的下界常量。

> **用户确认（2026-12-07）**：区间表述采用「位数规则允许的范围内，且不晚于 2100-01-01」——与实际行为一致，且每条断言都可构造具体输入。

### 1.2 负数与零

位数规则已排除负数（`-` 不在允许字符集内）与前导零以外的零值形态。

| 输入 | 判定 |
|------|------|
| `-1704700800` | ❌ 非法（负号不在允许字符集） |
| `0000000000`（10 个零） | ✅ epochMs `0` → 早于上界 → **接受**（位数规则成立） |
| `0000000000001` | ✅ epochMs `1` → **接受** |

> ⚠️ **注意**：`0000000000001` 是 v0.1.0 单测中已有的合法用例（`tests/unit/timestamp.test.ts` 断言 `unit: 'milliseconds'`、`epochMs: 1`）。区间校验 MUST NOT 改变该用例的结果——这正是「有效约束仅为上界」的直接后果。

---

## 2. 公开 API 变更

v0.1.0 的 `parseTimestamp` 签名与返回类型**不变**：

```ts
export function parseTimestamp(raw: string): ParsedTimestamp | null;
```

**变更点**：返回值在**区间外**时为 `null`（而非返回 `ParsedTimestamp`）。

**MUST NOT** 新增独立的 `isInRange()` 导出并让调用方自行组合——那会让「有效性判定」散落到多个调用点，违背「识别规则单点定义」的既有约束（v0.1.0 契约 §2）。

**MUST NOT** 改变 `ParsedTimestamp` 的字段结构。

**新增**（供批量转换复用）：

```ts
/** 取值区间上界（Unix 毫秒）：2100-01-01T00:00:00Z。 */
export const MAX_TIMESTAMP_EPOCH_MS = 4102444800000;

/**
 * 判断某个 Unix 毫秒是否落在有效取值区间内。
 * 仅供批量转换等**不经过字符串识别**的场景使用。
 */
export function isWithinTimestampRange(epochMs: number): boolean;
```

> `isWithinTimestampRange` 的存在理由：批量转换拿到的是 JSON **数值**（已丢失原始字面量形态），无法走 `parseTimestamp` 的字符串路径（research.md data-model §3.5）。该函数是**唯一的区间判定实现**，`parseTimestamp` MUST 复用它，MUST NOT 复制比较逻辑。

---

## 3. 实现契约

```ts
export function parseTimestamp(raw: string): ParsedTimestamp | null {
  const text = raw.trim();

  if (MILLIS_PATTERN.test(text)) {
    const epochMs = Number(text);
    return isWithinTimestampRange(epochMs)
      ? { raw: text, unit: 'milliseconds', epochMs }
      : null;
  }

  if (SECONDS_PATTERN.test(text)) {
    const epochMs = Number(text) * 1000;
    return isWithinTimestampRange(epochMs)
      ? { raw: text, unit: 'seconds', epochMs }
      : null;
  }

  const matched = SECONDS_WITH_FRACTION_PATTERN.exec(text);
  if (matched) {
    const milliseconds = Number(matched[2].slice(0, 3).padEnd(3, '0'));
    const epochMs = Number(matched[1]) * 1000 + milliseconds;
    return isWithinTimestampRange(epochMs)
      ? { raw: text, unit: 'seconds', epochMs }
      : null;
  }

  return null;
}
```

**硬性约束**：

| # | 约束 | 原因 |
|---|------|------|
| 1 | MUST 基于**归一化后的 `epochMs`** 判定 | FR-024：秒级小数的时间戳按归一化结果判定 |
| 2 | MUST NOT 基于**原始字符串**判定 | `4102444800.001` 的字符串不含上界信息 |
| 3 | MUST NOT 改变位数判定规则 | SC-008：不回归 |
| 4 | MUST NOT 改变秒级小数的**截断**行为（`slice(0,3)` 而非四舍五入） | v0.1.0 契约 §2 |
| 5 | 区间外的输入 MUST 返回 `null`，MUST NOT 抛异常 | 静默失败（FR-012 / FR-023） |

---

## 4. 静默失败契约（FR-023）

区间外的数字串 MUST 与非法输入**完全同等**对待：

| 行为 | 要求 |
|------|------|
| 创建 DOM | ❌ MUST NOT |
| 发送消息 | ❌ MUST NOT |
| `console.error` | ❌ MUST NOT |
| 显示任何提示 | ❌ MUST NOT |

调用方（`src/content/detector.ts`）MUST NOT 需要任何改动——`parseTimestamp` 返回 `null` 时，检测器现有的静默返回路径自然生效。

---

## 5. 对既有行为的影响面

| 场景 | 影响 |
|------|------|
| 页面内双击/选区识别 | 区间外的数字串不再弹窗（**这正是 FR-021/FR-023 的目的**） |
| 批量转换 | 区间外的数值被跳过并计入 `skippedCount` |
| v0.1.0 的既有单测 | **全部保持通过**（既有矩阵中的值均在区间内） |
| `0000000000001`（13 位，epochMs 1） | **保持接受**（下界不可达） |

---

## 6. 单元测试契约

`tests/unit/timestamp.test.ts` MUST 追加覆盖（既有用例 MUST 全部保持通过）：

| # | 输入 | 期望 |
|---|------|------|
| 1 | `4102444800000` | `{ unit: 'milliseconds', epochMs: 4102444800000 }` ✅ 恰好等于上界 |
| 2 | `4102444800` | `{ unit: 'seconds', epochMs: 4102444800000 }` ✅ |
| 3 | `4102444800001` | `null` ❌ |
| 4 | `4102444801` | `null` ❌ |
| 5 | `4102444800.000` | `{ unit: 'seconds', epochMs: 4102444800000 }` ✅（小数截断后恰好等于上界） |
| 6 | `4102444800.001` | `null` ❌（归一化后超上界） |
| 7 | `9999999999` | `null` ❌ |
| 8 | `9999999999999` | `null` ❌ |
| 9 | `1704700800` | 保持通过（区间内） |
| 10 | `1704700800000` | 保持通过（区间内） |
| 11 | `0000000000001` | 保持通过（`epochMs: 1`） |
| 12 | `0000000000` | 保持通过（`epochMs: 0`） |

**新增 `isWithinTimestampRange` 的直接用例**：

| # | 输入 | 期望 |
|---|------|------|
| 13 | `4102444800000` | `true`（闭区间） |
| 14 | `4102444800001` | `false` |
| 15 | `0` | `true` |
| 16 | `-1` | `false` |
| 17 | `NaN` / `Infinity` | `false` |

MUST NOT 依赖运行环境时区——所有断言基于 `epochMs` 绝对值。
