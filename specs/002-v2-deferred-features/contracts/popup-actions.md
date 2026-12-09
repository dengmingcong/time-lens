# 契约：页面内弹窗增强（复制 / 固定）

**适用范围**：`src/content/**` —— 注入到任意第三方页面上的浮层弹窗

**依据**：[spec.md](../spec.md) US2 / FR-015~FR-020 · [research.md](../research.md) D8~D10

> 本契约**扩展** v0.1.0 的 `contracts/popup-ui.md`，不取代它。v0.1.0 的宿主隔离、定位规则、拖拽契约、渲染格式全部继续有效。

---

## 1. DOM 结构变更

v0.1.0 的结构：

```text
host (div#timelens-root, position:fixed, z-index:max)
└── shadow root (mode:'closed')
    └── .tl-panel            ← position: fixed；用 transform: translate() 定位
        ├── .tl-row × N      ← 每个已配置时区一行
        │   ├── .tl-time     ← 14px：日期时间 + 空格 + UTC 偏移量
        │   └── .tl-zone     ← 12px 淡灰色：IANA 时区 ID
        └── （可选）.tl-actions   ← 契约已预留，本轮填充
```

v0.2.0 的结构（新增 `.tl-actions`）：

```text
host (div#timelens-root)
└── shadow root (mode:'closed')
    └── .tl-panel
        ├── .tl-row × N      ← 每个已配置时区一行（规则不变）
        │   ├── .tl-time
        │   └── .tl-zone
        └── .tl-actions      ← 🆕 操作按钮行
            ├── button.tl-action[data-action='copy']   「复制」
            ├── button.tl-action[data-action='pin']    「固定」/「取消固定」
            └── button.tl-action[data-action='close']  「关闭」
```

**约束**：

- `.tl-actions` MUST 位于 `.tl-row` 之后（v0.1.0 契约已预留该位置）。
- 按钮 MUST 位于 shadow root 内——MUST NOT 用宿主页的 DOM。
- 按钮 MUST 带 `type="button"`，MUST NOT 触发表单提交。
- 按钮 MUST 以 `data-action` 属性标识行为，供事件委托区分。

---

## 2. 「复制」行为（FR-015~FR-017）

### 2.1 复制内容

**FR-016**：MUST 与弹窗中**第一个（主）时区**的显示文本**完全一致**。

即：`${dateTimeText} ${offsetText} ${timezoneId}`

例：`2024-01-08 12:00:00 +0800 Asia/Shanghai`

> **实现要点**：MUST 从**已渲染的行数据**取第一行，MUST NOT 重新计算——否则可能出现「显示的」与「复制的」不一致（格式或时区在渲染后被变更）。

### 2.2 写入路径（D8/D9）

```ts
async function writeToClipboard(text: string): Promise<boolean> {
  // 主路径：Clipboard API（需安全上下文 + 用户手势）
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 落到回退路径
    }
  }
  // 回退路径：execCommand('copy') + 临时 textarea
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}
```

**硬性约束**：

| # | 约束 | 原因 |
|---|------|------|
| 1 | MUST 在**用户手势的同步调用栈内**首次调用 `writeText` | Clipboard API 需要 transient user activation；`await` 之后再调用会丢激活状态 |
| 2 | MUST 检查 `navigator.clipboard` 是否存在 | HTTP 页面（非安全上下文）下为 `undefined` |
| 3 | 回退路径的临时 `<textarea>` MUST 立即 `remove()` | MUST NOT 残留在第三方页面上 |
| 4 | MUST NOT 声明 `clipboardWrite` 权限 | FR-027：权限画像必须与 v0.1.0 保持一致 |
| 5 | MUST NOT 用 `alert()` 反馈失败 | 阻塞页面 + 污染宿主页面 |
| 6 | 失败 MUST 用弹窗内的内联提示 | FR-017 |

> **实测环境差异**：Clipboard API 仅在**安全上下文**可用。宿主页为 HTTP 时 MUST 走回退路径。

### 2.3 抑制检测器误触发（关键）

回退路径的 `textarea.select()` **会创建选区** → 触发宿主页的 `selectionchange` → 本扩展的检测器可能因此误识别。

**MUST**：在剪贴板写入期间设置一个**短时抑制标志**，检测器的 `mouseup` / `selectionchange` 处理器 MUST 忽略该窗口内的事件。

```ts
// 检测器侧
let suppressedUntil = 0;
function isSuppressed(): boolean {
  return Date.now() < suppressedUntil;
}
```

- 抑制窗口 SHOULD 短（建议 ≤ 200ms）——只需覆盖 `execCommand('copy')` 触发的同步选区变更 + 其异步派发。
- MUST NOT 影响用户**主动**选中时间戳的行为——用户双击时间戳的选区创建 MUST 仍被检测到。
- 抑制窗口 MUST 只在**回退路径**启用；主路径（`navigator.clipboard.writeText`）不创建选区，无需抑制。

> **注意**：抑制窗口内用户**主动**双击时间戳也会被吞掉。窗口取 200ms 足以让误触发风险远小于「用户在 200ms 内主动双击」的代价。

### 2.4 复制反馈（FR-017）

| 结果 | 反馈 |
|------|------|
| 成功 | 按钮文案短暂变为「已复制」，约 1.5 秒后复原 |
| 失败 | 按钮文案变为「复制失败」，约 2 秒后复原；同时用 `aria-live` 区域播报 |

- MUST NOT 使用弹窗（`alert` / `confirm`）。
- 反馈 MUST 在按钮内就地呈现，MUST NOT 新增 DOM 节点（避免触发布局跳动与 DOM 变更观察）。

> ⚠️ **与 DOM 变更观察的交互**：`auto-dismiss.ts` 观察 `document.body` 的 `childList`。shadow root 内的 DOM 变更对外不可见 → 按钮文案变更**不会**触发关闭。但若实现上把按钮放到宿主页 DOM 中（错误做法），就会立刻关闭弹窗——这是 MUST 用 shadow DOM 的硬性理由。

---

## 3. 「固定」行为（FR-018~FR-020）

### 3.1 语义

| 状态 | 自动消失计时器 | 锚点失效检查 | 用户主动关闭 |
|------|--------------|------------|------------|
| 未固定 | 生效 | 生效 | 生效 |
| 已固定 | **停用** | **停用** | 生效 |

### 3.2 实现契约

`startAutoDismiss` MUST 暴露一个**固定状态**的读写接口：

```ts
export interface AutoDismissController {
  /** 停止自动消失机制并释放资源（清计时器、断开 observer、取消 rAF）。 */
  stop(): void;
  /** 设置固定状态。 */
  setPinned(pinned: boolean): void;
  /** 当前固定状态。 */
  readonly pinned: boolean;
}
```

**MUST** 在 `setPinned(true)` 时：

1. `clearTimeout(timerId)` —— 停止自动消失计时。
2. 置 `pinned = true`，使 rAF 循环**跳过**锚点相关的关闭判定。

**MUST** 在 `setPinned(false)` 时：

1. 置 `pinned = false`。
2. **重新启动**一个完整的 `autoDismissMs` 计时器。

> **「重新启动完整计时」而非「恢复剩余时间」**（research.md D10）：用户心智是「我重新开始看」，从取消固定的那一刻起算完整时长最可预期。

**MUST NOT** 在已固定状态下跳过 `host.isConnected === false` 的判定——宿主被页面摘除时弹窗已不在屏幕上，继续保留是资源泄漏。

**MUST NOT** 在已固定状态下禁用拖拽（FR-020）。

### 3.3 关闭路径矩阵

| 关闭路径 | 未固定 | 已固定 |
|---------|--------|--------|
| 计时器到期 | ✅ | ⛔ |
| 锚点节点被移除（`anchor.isConnected === false`） | ✅ | ⛔ |
| 锚点矩形塌缩（宽或高为 0） | ✅ | ⛔ |
| 锚点位移 > 2px | ✅ | ⛔ |
| 宿主被摘除（`host.isConnected === false`） | ✅ | ✅ |
| 用户点击「关闭」 | ✅ | ✅ |
| 站点被停用（`TL_SITE_DISABLED`） | ✅ | ✅ |

### 3.4 固定状态的存储

**MUST NOT 持久化**。固定的是「这一次查看」，不是「这个站点」。

- 固定状态存于 content script 的内存。
- 弹窗销毁时随之一并消失。
- MUST NOT 写入 `chrome.storage`。

---

## 4. 按钮交互的事件冲突（关键约束）

### 4.1 拖拽 vs 点击

现有 `popup-drag.ts` 在 `pointerdown` 上调用 `preventDefault()` 并 `setPointerCapture`。

**Pointer Events 规范**（research.md D10）：取消 `pointerdown` 会阻止后续的兼容性 mouse 事件（`mousedown`/`mouseup`），但 **`click` 事件不受影响**——规范原文：「Calling `preventDefault` during a pointer event MUST NOT have an effect on whether `click`, `auxclick` or `contextmenu` events are fired」。

**因此**：按钮的 `click` 处理器仍能正常触发。但按钮的 `pointerdown` 会冒泡到面板并启动拖拽逻辑（`setPointerCapture` 会把后续事件重定向到面板，吞掉按钮的 `click`）。

**MUST**：按钮的 `pointerdown` MUST `stopPropagation()`，阻止其到达面板的拖拽处理器。

```ts
for (const button of actions.querySelectorAll('button')) {
  button.addEventListener('pointerdown', (event) => {
    event.stopPropagation();   // 不让拖拽逻辑接管
  });
}
```

> **替代方案（不采用）**：把拖拽把手从整个面板缩小到某个标题条——会改变 v0.1.0 已交付的交互（整个面板可拖拽），违反 SC-008「不回归」。

### 4.2 检测器 vs 按钮点击

点击弹窗内的按钮会在宿主页上产生 `mouseup` → 触发 `src/content/detector.ts` 的 `tryDetect()`。

现有去重窗口 `DUPLICATE_WINDOW_MS = 500` **不足以覆盖**——用户从看到弹窗到点击按钮通常超过 500ms。后果：点击「复制」会先触发一次新的弹窗（销毁旧弹窗），导致**复制行为丢失**。

**MUST**：检测器 MUST 排除来自弹窗宿主的事件。

```ts
function isFromPopup(event: Event): boolean {
  // MUST 用 composedPath()——Shadow DOM 会重定向 event.target
  return event.composedPath().includes(hostElement);
}
```

**MUST NOT** 用 `event.target` 判断——`mode: 'closed'` 的 shadow root 会把 `target` 重定向到宿主元素，判断虽仍成立但语义脆弱；`composedPath()` 是规范推荐做法。

**MUST**：检测器 MUST 持有当前弹窗宿主的引用；无弹窗时（`host === null`）MUST 视为「非来自弹窗」。

---

## 5. 样式契约

`.tl-actions` 追加到 `src/content/content.css`（该文件同时投放到影子根内与宿主页）。

```css
.tl-actions {
  display: flex;
  gap: 6px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid #e5e7eb;
}

.tl-action {
  padding: 3px 8px;
  border: 1px solid #d1d5db;
  border-radius: 4px;
  background: #ffffff;
  color: #374151;
  font: 12px/1.4 system-ui, sans-serif;
  cursor: pointer;
}

.tl-action:hover { background: #f3f4f6; }
.tl-action[data-active='true'] { border-color: #2563eb; color: #1d4ed8; }
```

**约束**：

- MUST 支持深浅色两种主题（`@media (prefers-color-scheme: dark)` 下同步调整边框与背景）。
- MUST NOT 依赖宿主页已存在的 `<style>`（沿用 v0.1.0 契约）。
- 按钮字号 MUST 为 12px——MUST NOT 与 `.tl-time`（14px）竞争视觉层级。
- MUST NOT 给 `.tl-actions` 加 `transform`（会创建 stacking context）。

---

## 6. 单元测试契约

`tests/unit/content-popup-actions.test.ts` MUST 覆盖：

| # | 用例 |
|---|------|
| 1 | `startAutoDismiss` 返回的控制器暴露 `setPinned` / `pinned` / `stop` |
| 2 | `setPinned(true)` 后计时器到期**不**触发 `onDismiss` |
| 3 | `setPinned(true)` 后锚点失效**不**触发 `onDismiss` |
| 4 | `setPinned(true)` 后宿主被摘除**仍**触发 `onDismiss` |
| 5 | `setPinned(false)` 后重新启动完整 `autoDismissMs` 计时器 |
| 6 | 复制内容 = 第一行的 `dateTimeText + ' ' + offsetText + ' ' + timezoneId` |
| 7 | 剪贴板写入失败时返回 `false`（不抛异常） |

`tests/unit/content-popup.test.ts` MUST 追加覆盖：

| # | 用例 |
|---|------|
| 8 | 渲染后存在 `.tl-actions`，含 copy / pin / close 三个 `data-action` 按钮 |
| 9 | 按钮的 `pointerdown` 调用 `stopPropagation`（不冒泡到面板） |

`tests/unit/content-detector.test.ts` MUST 追加覆盖：

| # | 用例 |
|---|------|
| 10 | 事件路径包含弹窗宿主时，检测器**不**触发识别 |

> **性能约束**：新增的按钮行 MUST NOT 使弹窗的「mouseup → 弹窗可见」延迟超过 100ms（SC-001）。按钮行是 3 个静态按钮，渲染开销可忽略。
