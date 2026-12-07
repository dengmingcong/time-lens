# Quickstart：TimeLens 验证指南

**目的**：按本文档即可在本地跑起扩展并逐条验证 spec 的验收场景是否成立。
**依赖**：[spec.md](./spec.md) · [plan.md](./plan.md) · [data-model.md](./data-model.md) · [contracts/](./contracts/)

---

## 1. 前置条件

| 项 | 要求 |
|----|------|
| Node.js | ≥ 20（推荐 22 LTS） |
| 包管理器 | pnpm ≥ 9（`corepack enable && corepack prepare pnpm@latest --activate`） |
| 浏览器 | 桌面版 Chrome 或 Edge（Chromium 内核，≥ 120） |
| 磁盘 | < 200MB |

---

## 2. 安装与构建

```bash
# 1) 安装依赖
pnpm install

# 2) 类型检查 + lint（提交前门禁）
pnpm typecheck      # tsc --noEmit，必须 0 error
pnpm lint           # eslint，必须 0 warning

# 3) 单元测试
pnpm test           # vitest run，必须全部通过

# 4) 构建扩展产物到 dist/
pnpm build
ls dist/            # 应包含 manifest.json、content.js、content.css、src/
```

**预期结果**：命令全部成功退出（exit code 0），`dist/` 下生成 `manifest.json`。

---

## 3. 在 Chrome 中加载扩展

1. 打开 `chrome://extensions/`
2. 右上角开启「开发者模式」
3. 点击「加载已解压的扩展程序」，选择项目根目录下的 **`dist/`**（不是项目根目录）
4. 确认扩展卡片显示 **TimeLens**，版本 `0.1.0`，无任何权限警告
5. 把 TimeLens 图标**固定**到工具栏

> 代码改动后需在 `chrome://extensions/` 点击扩展卡片的「刷新」按钮（⌘R）重新加载 `dist/`。

---

## 4. 准备测试页面

在任意本地静态服务器上放一个测试页（避免真实网站的干扰）：

```bash
cat > /tmp/timelens-test.html <<'HTML'
<!doctype html><meta charset="utf-8"><title>TimeLens Test</title>
<body style="font:16px/2.5 monospace;padding:40px">
  <p>秒级：<span>1704700800</span></p>
  <p>毫秒级：<span>1704700800000</span></p>
  <p>带小数秒级：<span>1704700800.123</span></p>
  <p>多个数字：<span>123 456</span></p>
  <p>非时间戳：<span>hello</span></p>
  <p>干扰页：<div style="position:fixed;right:0;top:200px;width:200px;height:80px;background:#333;color:#fff;z-index:2147483647">高 z-index 遮挡</div></p>
  <button onclick="document.body.appendChild(Object.assign(document.createElement('p'),{textContent:'动态内容 1704700900'}))">追加动态内容</button>
</body>
HTML
python3 -m http.server 8080 --directory /tmp
```

浏览器打开 `http://localhost:8080/timelens-test.html`。

---

## 5. 端到端验证场景

### 5.1 US4 页面级控制（P1）

| # | 操作 | 预期结果 |
|---|------|----------|
| 1 | 打开 `http://localhost:8080/timelens-test.html`，**不**点击扩展图标，双击 `1704700800` | **无任何弹窗**（默认不启用，US4 场景 1） |
| 2 | 点击工具栏 TimeLens 图标 | 工具栏弹窗打开，显示当前站点地址与「在本页启用」按钮 |
| 3 | 点击「在本页启用」 | Chrome 弹出权限询问（仅此站点）→ 允许；扩展图标出现绿色 `ON` 徽标；**弹窗立即关闭** |
| 4 | 回到测试页，双击 `1704700800` | 弹出转换结果（见 5.2） |
| 5 | 点击扩展图标 → 「停用」 | 徽标消失；回到测试页双击 → 无弹窗（US4 场景 3） |
| 6 | 刷新测试页 → 点击图标 | 徽标应显示 `ON`（状态按站点持久化，FR-008） |
| 7 | 打开 `http://localhost:3000`（另一个站点）→ 点击图标 | 徽标**不显示** `ON`（每站点独立控制，US4 场景 4） |

### 5.2 US1 基础时间戳转换（P1）

> 前置：站点已启用，且已在设置页配置了至少 1 个时区（未配置时默认显示浏览器本地时区）。

| # | 选中文本 | 预期结果 |
|---|----------|----------|
| 1 | 双击 `1704700800` | 弹窗出现于鼠标附近；内容形如 `2024-01-08 12:00:00 +0800 Asia/Shanghai`（若本地时区为 UTC+8） |
| 2 | 双击 `1704700800000` | 结果与上一行**相同**（毫秒级识别正确） |
| 3 | 双击 `1704700800.123` | 结果同上，且毫秒部分正确 |
| 4 | 双击 `hello` | **无弹窗、无报错**（FR-012 静默失败） |
| 5 | 双击 `123 456` | **无弹窗**（多个数字序列视为非法） |
| 6 | 拖动选中 `1704700800`（鼠标划选） | 弹窗同样出现（支持选区触发） |
| 7 | 观察弹窗 | 日期时间与偏移量为 14px 深色；时区 ID 为 12px 淡灰色（FR-003-2） |
| 8 | 按住弹窗标题区拖动 | 弹窗跟随移动（FR-013 可拖动） |
| 9 | 弹窗显示后不做任何操作 | 5 秒后自动消失（FR-011） |
| 10 | 弹窗显示后点击页面上的「追加动态内容」按钮 | 弹窗**立即关闭**（FR-011 DOM 变更） |
| 11 | 双击紧邻「高 z-index 遮挡」元素的时间戳 | 弹窗正常显示且不被遮挡（Shadow DOM + 最高 z-index） |

### 5.3 US2 多时区配置（P2）

打开设置页：扩展图标 → 「设置」链接（或 `chrome://extensions` → 「扩展选项」）。

| # | 操作 | 预期结果 |
|---|------|----------|
| 1 | 添加 3 个时区：`Asia/Shanghai`、`America/New_York`、`Europe/London` | 列表显示 3 项 |
| 2 | 列表已满后再找「添加时区」入口 | **入口消失**（US2 场景 3） |
| 3 | 删除其中一个时区 | 该项从列表移除；「添加时区」入口**重新出现**（US2 场景 4） |
| 4 | 回到测试页双击时间戳 | 弹窗按配置显示 2（或 3）行，每行 = 日期时间 + 偏移量 + 时区 ID |
| 5 | 删除某时区后回到测试页双击 | 该时区行**不再出现**（US2 场景 4） |

### 5.4 US3 时区搜索与历史（P2）

| # | 操作 | 预期结果 |
|---|------|----------|
| 1 | 搜索框输入 `New York` | 结果中含 `America/New_York` |
| 2 | 搜索框输入 `Tokyo` | 结果中含 `Asia/Tokyo`（按城市名检索，FR-005） |
| 3 | 搜索框输入 `Kolkata` | 结果中含 `Asia/Kolkata`（canonical 名可检索） |
| 4 | 搜索并选中 `Asia/Tokyo` 后关闭并重开设置页 | 「Tokyo」出现在搜索历史中（US3 场景 2） |
| 5 | 点击历史条目 | 该时区被快速加入配置列表（US3 场景 3） |
| 6 | 连续搜索 11 个不同时区 | 历史只保留最近 10 条，最早的被移除（US3 场景 4 / FR-006） |
| 7 | 重复搜索同一时区 5 次 | 历史中该时区**只占 1 条**（去重） |

### 5.5 US5 日期时间格式配置（P2）

| # | 操作 | 预期结果 |
|---|------|----------|
| 1 | 打开设置页查看格式选项 | 显示 4 个预设，每项含格式串与完整示例（FR-003-1） |
| 2 | 未配置过格式的用户直接使用 | 使用 `YYYY-MM-DD HH:mm:ss`（FR-003-3） |
| 3 | 选择「美式格式」`MM/DD/YYYY h:mm A` | 弹窗显示 `01/08/2024 12:00 PM +0800 Asia/Shanghai` |
| 4 | 选择「欧式格式」`DD/MM/YYYY HH:mm:ss` | 弹窗显示 `08/01/2024 12:00:00 +0800 Asia/Shanghai` |
| 5 | 修改格式后**新开**弹窗 | 新弹窗用新格式；**已打开**的弹窗保持旧格式（US5 场景 4） |

### 5.6 弹窗时长配置（FR-014）

| # | 操作 | 预期结果 |
|---|------|----------|
| 1 | 设置页把自动消失时间改为 3 秒 | 弹窗 3 秒后消失 |
| 2 | 改为 10 秒 | 弹窗 10 秒后消失 |
| 3 | 输入越界值（如 0 或 99999） | 被夹取到 3–10 秒范围内 |

---

## 6. 单元测试验证

```bash
pnpm test
```

**必须覆盖的用例清单**（详见 [contracts/timestamp-parsing.md](./contracts/timestamp-parsing.md) §3 与 [contracts/datetime-format.md](./contracts/datetime-format.md) §7）：

| 测试文件 | 覆盖内容 |
|----------|----------|
| `tests/unit/timestamp.test.ts` | 输入输出矩阵全表（含 `123 456`、`hello`、负数、逗号小数点等非法输入） |
| `tests/unit/datetime-format.test.ts` | 4 个预设输出、午夜/正午/下午边界、3 种进程时区下输出一致、7 个偏移量基准 |
| `tests/unit/timezone.test.ts` | 时区目录含 `UTC`、418 条基准、城市名推导（`America/New_York` → `New York`）、legacy 名 canonical 映射、检索性能 |
| `tests/unit/storage.test.ts` | 默认值回退、越界夹取、上限截断、搜索历史去重与倒序 |

**进程时区无关性验证**：

```bash
VITEST_TZ=UTC pnpm test
VITEST_TZ=Asia/Tokyo pnpm test
VITEST_TZ=America/New_York pnpm test
```

> `vitest.config.ts` 顶层读取 `process.env.VITEST_TZ ?? 'UTC'`，因此以上三次运行使用不同的进程时区。三次运行的格式相关断言必须全部通过——证明渲染与运行环境时区无关。
> （配置项 `test.env.TZ` 只在 `forks`/`vmForks` pool 生效，因此必须设在 config 顶层，不要写进 `test.env`。）

---

## 7. 性能与体积预算验证

| 指标 | 目标 | 验证命令 | 依据 |
|------|------|----------|------|
| 打包体积 | ≤ 1MB | `du -sk dist/` | SC-008 |
| 打包体积（发布件） | ≤ 1MB | `cd dist && zip -qr ../dist.zip . && ls -l ../dist.zip` | SC-008 |
| 弹窗呈现延迟 | ≤ 100ms | Chrome DevTools → Performance → 录制双击动作，观察从 `dblclick` 到弹窗首帧 | SC-001 |
| 时区检索 | ≤ 100ms | DevTools → Performance → 在设置页搜索框输入关键词，观察主线程耗时 | SC-005 |
| 内存占用 | ≤ 20MB | `chrome://extensions` → 扩展详情 → 检查 service worker 与内容脚本占用 | SC-007 |

---

## 8. 权限与隐私自查（发布前必做）

| 检查项 | 期望 |
|--------|------|
| `chrome://extensions` 中扩展卡片的权限区 | 不显示「读取和更改您在所有网站上的数据」 |
| 站点访问权限列表 | 只列出用户主动启用过的站点 |
| 扩展源码中是否存在网络请求 | 无（`fetch` / `XMLHttpRequest` / `WebSocket` 均不应出现） |
| `chrome://extensions` → 「查看清单」 | `permissions` 仅含 `storage` / `activeTab` / `scripting`；`optional_host_permissions` 为 `*://*/*` |
| 设置页是否解释了权限用途 | 是（见 [contracts/manifest.md](./contracts/manifest.md) §2） |

---

## 9. 故障排查

| 现象 | 排查方向 |
|------|----------|
| 双击时间戳无反应 | ① 该站点是否已启用（徽标 `ON`）；② 是否是多个数字序列；③ 控制台是否有扩展报错 |
| 弹窗被页面元素遮挡 | 检查 `content.css` 是否随 `content.js` 一并注入（动态注册需带 `css: ['content.css']`） |
| 弹窗不自动消失 | 检查 `autoDismissMs` 是否落库；检查 DOM 变更监听是否误判导致提前关闭 |
| 权限弹窗未出现 | 浏览器地址栏右侧的扩展图标可能被「隐藏」，需从扩展菜单中固定 |
| 设置页改动不生效 | `chrome.storage.local` 写入后需重新打开弹窗；确认 content script 监听了 `chrome.storage.onChanged` |
| 构建后 `chrome://extensions` 报「清单文件丢失」 | 选择的目录应为 `dist/` 而非项目根目录 |

---

## 10. 本次不验证的范围

以下属于 v2 推迟项，**不在**本指南的验证范围内（见 [plan.md](./plan.md)「显式非目标」）：

- JSON 粘贴 + JMESPath 批量转换（US6 / FR-009 / FR-010）
- 时间戳取值区间校验（2000–2100）
- 弹窗「复制时间」/「固定显示」
- 搜索历史智能排序
- 深色模式专项配色体系（仅验证深浅色下渲染正确）
