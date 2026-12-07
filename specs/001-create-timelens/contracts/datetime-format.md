# 契约：日期时间格式渲染接口

**实现位置**：`src/lib/datetime-format.ts` + `src/lib/format-catalog.ts`（纯函数，无 DOM 依赖）

---

## 1. 公开 API

```ts
export type DateTimeFormatId = 'iso' | 'us' | 'eu' | 'long';

export interface DateTimeFormatPreset {
  id: DateTimeFormatId;
  label: string;        // 中文标签，如「ISO 格式」
  pattern: string;      // 展示用格式串，如 'YYYY-MM-DD HH:mm:ss'
  sample: string;       // 完整显示示例（含偏移量与时区 ID）
}

export const FORMAT_PRESETS: readonly DateTimeFormatPreset[]; // 4 个预设，顺序即展示顺序

export function getFormatPreset(id: DateTimeFormatId): DateTimeFormatPreset;
export function isDateTimeFormatId(v: unknown): v is DateTimeFormatId;

/**
 * 渲染某时区的本地时间文本（不含偏移量与时区 ID）。
 * 输出与用户浏览器的 locale / 时区 / 数字系统完全无关。
 */
export function formatDateTime(
  epochMs: number,
  timezoneId: string,
  formatId: DateTimeFormatId,
): string;

/**
 * 渲染该时区的 UTC 偏移量，形如 '+0800' / '-0430' / '+0000'。
 */
export function formatUtcOffset(epochMs: number, timezoneId: string): string;

/**
 * 组合弹窗一行的完整内容。
 */
export function formatZoneLine(
  epochMs: number,
  timezoneId: string,
  formatId: DateTimeFormatId,
): { dateTimeText: string; offsetText: string };
```

---

## 2. 预设目录（4 个，落在章程要求的 3–5 个区间内）

| `id` | 中文标签 | `pattern` | `sample` |
|------|----------|-----------|----------|
| `iso` | ISO 格式（默认） | `YYYY-MM-DD HH:mm:ss` | `2024-01-08 12:00:00 +0800 Asia/Shanghai` |
| `us` | 美式格式 | `MM/DD/YYYY h:mm A` | `01/08/2024 12:00 PM +0800 Asia/Shanghai` |
| `eu` | 欧式格式 | `DD/MM/YYYY HH:mm:ss` | `08/01/2024 12:00:00 +0800 Asia/Shanghai` |
| `long` | 中文长日期 | `YYYY年MM月DD日 HH:mm:ss` | `2024年01月08日 12:00:00 +0800 Asia/Shanghai` |

**约束**

- 预设集合**固定为 4 个**，不可增删（用户不可输入自定义格式串——章程附加约束 + spec 排除范围）。
- 顺序即设置页展示顺序，`iso` 为首项且为默认值（FR-003-3）。
- 存储中若出现未知 `id`，回退为 `iso`。

---

## 3. locale 无关性契约（关键）

**MUST**：输出 MUST 完全由「数值 + 代码内写死的分隔符」拼装，**MUST NOT** 依赖 `Intl.DateTimeFormat` 的 `literal` 片段。

**MUST**：底层 `Intl.DateTimeFormat` MUST 使用以下固定选项：

```ts
new Intl.DateTimeFormat('en-US', {
  timeZone: timezoneId,
  numberingSystem: 'latn', // 防 ar-EG 等 locale 输出阿拉伯数字
  calendar: 'gregory',     // 防 th-TH 等 locale 输出佛历
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',        // 防 h24 在午夜输出 "24:00"
});
```

**MUST NOT** 设置 `dayPeriod`：显式指定 `dayPeriod` 会让 ICU 切换到 *flexible day period* 规则，输出 `"in the afternoon"` / `"noon"` 而非 `"PM"`。

**AM/PM MUST 手算**（不读 `dayPeriod` 字段）：

```ts
const h = Number(parts.hour);
const h12 = h % 12 === 0 ? 12 : h % 12;
const ap = h < 12 ? 'AM' : 'PM';
```

理由：Chrome 的 AM/PM 前是 `U+0020`（普通空格），而 Node/ICU 78 是 `U+202F`（窄不换行空格）。手算彻底规避这一跨引擎差异。

**MUST NOT** 使用 `hour12: true`：它会隐式引入 `dayPeriod` 行为，且受 locale 影响。

---

## 4. 输出样例（实测基准）

设 `epochMs` 对应 UTC `2024-01-08T04:00:00Z`：

| `formatId` | `Asia/Shanghai` | `America/New_York` |
|-------------|-----------------|--------------------|
| `iso` | `2024-01-08 12:00:00` | `2024-01-07 23:00:00` |
| `us` | `01/08/2024 12:00 PM` | `01/07/2024 11:00 PM` |
| `eu` | `08/01/2024 12:00:00` | `07/01/2024 23:00:00` |
| `long` | `2024年01月08日 12:00:00` | `2024年01月07日 23:00:00` |

**边界**

| 场景 | `iso` | `us` |
|------|-------|-----|
| 午夜 `00:xx` | `2024-01-08 00:00:00` | `01/08/2024 12:00 AM` |
| 正午 `12:xx` | `2024-01-08 12:00:00` | `01/08/2024 12:00 PM` |
| 下午 `13:xx` | `2024-01-08 13:00:00` | `01/08/2024 1:00 PM`（小时**不补零**） |
| 半小时时区 `Asia/Kolkata` | `2024-01-08 09:30:00` | `01/08/2024 9:30 AM`（小时**不补零**） |

> 「美式格式的小时不补零」符合 `h:mm A` 的语义（`h` 而非 `hh`）；`iso`/`eu`/`long` 的小时**补零**（`HH`）。

---

## 5. 偏移量格式契约

- 形如 `±HHMM`：`+0800`、`-0430`、`+0000`、`+1345`。
- 小时与分钟**均补零到 2 位**。
- 负偏移用 `-` 前缀（`-0500`）。
- 零偏移用 `+0000`（不用 `Z`、不用 `-0000`）。

---

## 6. 性能契约

- `Intl.DateTimeFormat` 实例 MUST 按 `timezoneId` 缓存（`Map<string, Intl.DateTimeFormat>`），**MUST NOT** 每次渲染重新构造。
  - 实测：构造实例 ~48µs/次；热 `formatToParts` ~3.8µs/次；构造 3 个 formatter 冷启动 12.3ms。
- 缓存为进程内内存缓存，content script 生命周期内有效。
- 弹窗渲染 MUST NOT 同步等待任何异步操作（读取配置走 storage 缓存，见 [storage.md](./storage.md)）。

---

## 7. 单测契约（`tests/unit/datetime-format.test.ts`）

**MUST 覆盖**

1. §2 全部 4 个预设的 `sample` 与 §4 实测基准一致。
2. §4 边界表（午夜/正午/下午/半小时时区）。
3. 输出在 `TZ=Asia/Tokyo`、`TZ=America/New_York`、`TZ=UTC` 三种进程时区下**完全相同**（证明与运行环境无关）。
4. `formatUtcOffset` 的 7 个基准：`Asia/Shanghai +0800`、`Asia/Kolkata +0530`、`America/New_York -0500`（1 月）/ `-0400`（7 月）、`America/St_Johns -0330`、`Pacific/Chatham +1345`、`UTC +0000`。
