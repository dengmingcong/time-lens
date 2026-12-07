# 契约：页面内时间戳弹窗（UI 与行为）

**适用范围**：`src/content/**` —— 注入到任意第三方页面上的浮层弹窗。
**依据**：[research.md](../research.md) D8–D12（Chrome 158 headless + CDP 真实鼠标实测）。

---

## 1. 宿主与隔离

### 1.1 host 元素

```ts
const host = document.createElement('div');
host.id = 'timelens-root';
host.style.cssText = [
  'all: initial !important',
  'position: fixed !important',
  'left: 0 !important',
  'top: 0 !important',
  'z-index: 2147483647 !important',
  'display: block !important',
  'margin: 0 !important',
  'padding: 0 !important',
  'border: 0 !important',
  'font: 14px/1.4 system-ui, sans-serif !important',
  'color: #000 !important',
].join('; ');

const shadow = host.attachShadow({ mode: 'closed' });
document.documentElement.appendChild(host);
```

**强制约束**

| 约束 | 原因 |
|------|------|
| MUST 挂载到 `document.documentElement` | `body` 上的 `transform`/`filter`/`isolation` 会形成 stacking context，把 `position:fixed` 后代困住（实测 `body{transform:translateZ(0)}` 时 host 仍在最上层） |
| MUST `all: initial` | 阻断页面继承（`font`/`color`/`line-height`/`box-sizing`）；custom properties 不会被 `all` 重置，会继续继承进 shadow |
| MUST 显式 `display: block` | `all: initial` 会把 `display` 置为 `inline`，导致 host 盒塌陷 |
| MUST 给关键属性加 `!important` | `all: initial` 不保护 host 自身不被页面的 `!important` 覆盖；实测 inline `!important` 胜过页面 `!important` |
| MUST `z-index: 2147483647` | Chrome 实测会把更大的值钳制到 int32 上限 |
| MUST 用 `mode: 'closed'` | 页面脚本无法通过 `host.shadowRoot` 遍历或干扰内部 DOM |
| MUST NOT 给 host 加 `transform` | 会创建 stacking context，毁掉隔离前提。**要移动的是 shadow 内的 panel** |
| MUST NOT 依赖页面已存在 `<style>` 标签 | 页面可能整体重写 `documentElement.innerHTML`；用 `documentElement` 顶层 observer 兜底发现 host 被摘除 |

### 1.2 样式来源

- shadow 内样式由 `content.css` 提供（构建为 `dist/content.css`），经 `registerContentScripts({ css: ['content.css'] })` 投递；当前已打开的标签页用 `chrome.scripting.insertCSS` 补投。
- MUST NOT 在宿主页注入 `<style>` 元素（避免宿主页 CSP 争议与样式污染）。

---

## 2. DOM 结构

```text
host (div#timelens-root, position:fixed, left:0, top:0, z-index:max)
└── shadow root (mode:'closed')
    └── .tl-popup            ← position: fixed；用 transform: translate() 定位
        ├── .tl-row × N      ← 每个已配置时区一行
        │   ├── .tl-time     ← 14px：日期时间 + 空格 + UTC 偏移量
        │   └── .tl-zone     ← 12px 淡灰色：IANA 时区 ID
        └── （可选）.tl-actions
```

**行内格式契约**（FR-003、FR-003-2）

```text
2024-01-08 12:00:00 +0800 Asia/Shanghai
└──── 14px 常规色 ────┘ └ 14px 常规色 ┘ └─ 12px 淡灰色 ─┘
```

- `.tl-time`：`font-size: 14px`，常规字色。
- `.tl-zone`：`font-size: 12px`，较淡颜色（灰）。与 `.tl-time` 同处一行，顺序固定为「日期时间 + 偏移量 + 时区 ID」。
- 时区 ID 为**最后一个**元素，视觉上更淡更小。

---

## 3. 触发契约

### 3.1 事件监听

| 事件 | 阶段 | 作用 |
|------|------|------|
| `mouseup` | **捕获阶段**（`document`） | 主触发器：同时覆盖双击与拖选 |
| `selectionchange` | `document` | 补充触发器：覆盖键盘选区（`Shift+方向键`） |

**处理流程**

```
onMaybeSelect():
  sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return      // 单击只放 caret → 静默返回
  raw = sel.toString().trim()                                       // 必须 trim（尾随空白）
  if (!isSingleNumberToken(raw)) return                             // 多个数字序列 → 静默返回
  parsed = parseTimestamp(raw)
  if (!parsed) return                                                // 非法 → 静默失败，无任何 UI
  anchorTextNode = 选区起点的 Text 节点（强引用）
  rect = sel.getRangeAt(0).getBoundingClientRect()
  showPopup(parsed, rect, anchorTextNode)
```

### 3.2 强约束

- MUST 使用 `selection.toString()`（跨节点拼接），MUST NOT 使用 `range.toString()`——跨 `<span>` 的选区才能正确拼接。
- MUST 强引用 anchor 的 **Text 节点**（用于 `isConnected` 判定），MUST NOT 依赖 `range.startContainer`（实测删除父节点后浏览器会把它重定向到 `BODY`，`isConnected` 仍为 true）。
- MUST NOT 移动 caret 或清空选区，除非已经先捕获了文本、anchor 引用与矩形；若调用 `sel.removeAllRanges()`，MUST 用标志位忽略由此触发的 `selectionchange`。
- 同一时刻 MUST 只有 **1 个**弹窗。新的识别结果 MUST 复用/替换现有弹窗，而不是叠加。
- 非法输入 MUST **完全静默**：不创建任何 DOM、不发消息、不在控制台输出错误（FR-012）。

### 3.3 定位规则

```
left = rect.left
top  = rect.bottom + 8            // 默认放在文本下方 8px
if (top + popupHeight > innerHeight) top = rect.top - popupHeight - 8   // 下方空间不足则翻转到上方
left = clamp(left, 0, innerWidth  - popupWidth)
top  = clamp(top,  0, innerHeight - popupHeight)
```

- 锚点 MUST 使用 Range 矩形（视口坐标），MUST NOT 使用鼠标坐标（拖选结束时鼠标已离开文本很远）。
- `rect` 宽高为 0（退化）时，回退到事件坐标。

---

## 4. 自动消失（FR-011、FR-014）

### 4.1 计时

- MUST 使用 `setTimeout(autoDismissMs)`，`autoDismissMs` 来自 `settings.autoDismissMs`（默认 5000，范围 3000–10000）。
- 倒计时从弹窗**出现**那一刻起算，**拖拽不重置**倒计时。
- MUST NOT 使用 CSS animation 实现（无法被程序化可靠重置与提前清除）。

### 4.2 DOM 变更关闭

```ts
const observer = new MutationObserver(() => { dirty = true; });   // 只置标志，不遍历 records
observer.observe(document.body, { childList: true, subtree: true });
// 另观察 documentElement 顶层 childList，用于发现 host 被页面摘除
```

**每帧（rAF 节流）检查**

| 检查 | 关闭条件 |
|------|----------|
| anchor 存活 | `anchorTextNode.isConnected === false` |
| anchor 矩形塌缩 | `rect.width === 0 \|\| rect.height === 0` |
| anchor 位移 | `Math.abs(rect.top - initialRect.top) > 2`，**仅当用户未拖动过弹窗** |
| host 存活 | `host.isConnected === false` |

**约束**

- MUST 用 `requestAnimationFrame` 节流：observer 回调只置 `dirty` 标志，处理逻辑每帧最多执行一次。
- MUST NOT 开启 `attributes` / `characterData`（成倍放大 record 量，无必要）。
- MUST NOT 过滤「自身 mutation」——实测 **body / documentElement 作用域的 observer 看不到 shadow root 内部的变更**，弹窗自身的 DOM 写入天然不会触发关闭。

### 4.3 统一销毁

所有关闭路径（超时 / DOM 变更 / 用户停用站点 / 扩展被禁用） MUST 走同一个 `destroy()`：

```ts
function destroy() {
  clearTimeout(timerId);
  observer?.disconnect();
  documentElementObserver?.disconnect();
  rafId && cancelAnimationFrame(rafId);
  host.remove();
}
```

---

## 5. 拖拽契约（FR-013）

- MUST 使用 **Pointer Events**（`pointerdown` / `pointermove` / `pointerup` / `pointercancel` / `lostpointercapture`）。
- `pointerdown` MUST 调用 `setPointerCapture(e.pointerId)`，保证指针移出面板后仍能收到事件。
- MUST 记录抓取偏移（`offX/offY`），避免面板跳到指针位置。
- MUST 用 **4px 阈值**区分拖拽与点击。
- MUST 把位置夹取到视口内：`clamp(v, 0, max)`，所有定位路径共用同一个 helper。
- MUST 移动 shadow 内的 **panel**（用 `transform: translate()`），MUST NOT 移动或 transform **host**。
- panel MUST 设置 `user-select: none; -webkit-user-select: none; touch-action: none;`。
- `pointerdown` MUST `preventDefault()`，避免在宿主页上拉出文本选区。

---

## 6. 内容与配置来源

| 内容 | 来源 | 说明 |
|------|------|----------|
| 时区列表 | `chrome.storage.local` → `settings.timezones` | content script **直接读取**（storage 默认对 content script 可见），不经 service worker 转发 → 零消息往返，利于 100ms 预算 |
| 日期时间格式 | `settings.dateTimeFormat` | 同上 |
| 自动消失时长 | `settings.autoDismissMs` | 同上 |
| 配置变更 | `chrome.storage.onChanged` | **仅时区列表变化**会就地刷新已打开的弹窗；显示格式与自动消失时长在弹窗创建时定格，已打开的弹窗不受其变更影响（spec.md US5 场景 4）；新弹窗一律读最新值 |

**空时区列表**：MUST 回退显示浏览器本地时区（`Intl.DateTimeFormat().resolvedOptions().timeZone`），而不是显示空白弹窗。

---

## 7. 性能契约

| 指标 | 要求 |
|------|------|
| 从 `mouseup` 到弹窗可见 | ≤ 100ms（SC-001） |
| 换算耗时 | 零网络、零消息往返；`Intl.DateTimeFormat` 实例按 `timezoneId` 缓存（构造约 48µs，热格式化约 3.8µs） |
| 注入体积 | content script 零运行时第三方依赖 |
| 内存 | content script 自身占用极小；时区目录（418 条 + 索引）实测约 9.54MB heap，低于 20MB 预算 |
