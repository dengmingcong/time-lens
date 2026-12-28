# 研究文档：TimeLens 品牌焕新（图标 / 主色 / Slogan / README / 浮层重构 / JSON 提取）

**分支**：`005-brand-refresh` | **日期**：2026-12-27 | **规格**：[spec.md](./spec.md)

> 本文是 `/speckit.plan` 的 **Phase 0** 产出。
> 所有结论都带**实测证据**（构建产物、字节数、产物内的标记），
> 不含「应该会」「大概」这类推测。

---

## R0. 盘点：项目内可复用的资产与本轮的缺口

### R0.1 可直接复用（本轮 MUST NOT 重写）

| 资产 | 位置 | 本轮怎么用 |
|------|------|-----------|
| Plasmo 的图标管线 | `assets/icon.png` → 自动产出 `icon{16,32,48,64,128}.plasmo.<hash>.png` | 只换**输入**（派生自 SVG），管线不动 |
| `data-text:` 内联机制 | `src/contents/timelens.ts` 已用 | 继续用它把样式变成字符串注入影子根（**D5**） |
| closed shadow root 隔离 | `src/content/popup-host.ts` 的 `attachShadow({mode:'closed'})` + `all: initial` | 保留，一个浮层一个影子根（**D9**） |
| 检测器 | `src/content/detector.ts` | 只把「排除弹窗事件」从「当前一个宿主」改成「全部宿主」（**D10**） |
| 拖拽 | `src/content/popup-drag.ts` | 逻辑保留，改由 React 组件接管挂载点（**D10**） |
| 剪贴板写入 | `src/content/popup-actions.ts` 的 `writeToClipboard` | 原样复用（含 `execCommand` 回退与 200ms 抑制窗口） |
| JMESPath 引擎 | `src/lib/jmespath-batch.ts` | **零改动**（FR-057） |
| 提取页的解析/分页/计数逻辑 | `src/tabs/batch.tsx` 的 `run()` | 逻辑抽出，视图换 shadcn（**D12**） |
| shadcn 令牌体系 | `src/style.css` | 只换 `--primary` 的值（**D4**） |
| `openBatchPage()` | `src/shared/batch-page.ts` | **复用**，只改名与加入口（**D11**） |

### R0.2 本轮的缺口（要新做的东西）

| # | 缺口 | 依据 |
|---|------|------|
| 1 | 仓库里**没有** SVG 图标资产，也**没有**任何派生脚本 | FR-002 / FR-003 |
| 2 | 仓库里**没有** shadcn `Textarea` 与 `Table` 组件 | FR-055 |
| 3 | 内容脚本**没有** React，且**没有** Tailwind 能力 | FR-033 / FR-034 |
| 4 | 浮层的宿主 `id` 写死、样式与观察器每浮层一份 | FR-042 / FR-046 |
| 5 | 弹窗**没有任何** JSON 入口（`openBatchPage()` 无人调用） | FR-051 |
| 6 | README 里「Up to 5 time zones」与实现的 `MAX_TIMEZONES = 4` 不符 | FR-013 |

---

## D1. 图标资产：SVG 是唯一真相源，位图是**构建期派生产物**

### 事实

- Chrome **不接受 SVG 作为清单图标**（官方：「WebP and SVG files are not supported」）。
- Plasmo 0.90.5 **只扫描 `assets/*.png`** 作基础图标，并自动缩放出 16/32/48/64/128。
- 实测 Plasmo 的产物命名与引用（`build/chrome-mv3-prod/manifest.json`）：

  ```json
  "icons": { "16": "icon16.plasmo.6c567d50.png", "32": "…", "48": "…", "64": "…", "128": "…" }
  ```

  **原始 `assets/icon.png` 不会被拷进产物** → 源 PNG 的体积不影响包体。

### 决策

1. `assets/icon.svg`（用户指定的源文件）**入库**，是**唯一**真相源。
2. 新增 `scripts/derive-icon.mjs`：用 `sharp` 把 SVG 光栅化成 `assets/icon.png`（512×512，PNG，带 alpha）。
3. `assets/icon.png` **不入库**（加进 `.gitignore`；`git rm --cached assets/icon.png`）。
4. 派生挂在 `predev` / `prebuild` npm 脚本上 → 开发与构建**自动**发生，无需人工跑一步。
5. 派生**失败即失败**（非零退出码中断），MUST NOT 静默沿用旧产物。

### 依赖问题：`sharp` 目前**不可直接 import**

实测：`node -e "import('sharp')"` → `ERR_MODULE_NOT_FOUND`。
`sharp@0.33.5` 只是 **plasmo 的传递依赖**，pnpm 的严格 node_modules 隔离使项目根**解析不到**它。

→ **必须把 `sharp` 加进 `devDependencies`**（版本锁 `0.33.5`，与 plasmo 锁的版本一致）。

- 这是**构建期**依赖，**不进扩展运行时** → 不违反 FR-018「不引入新的运行时依赖」。
- `package.json` 的 `pnpm.onlyBuiltDependencies` **已经包含 `sharp`** → 安装无需新的构建批准。

### 实测：光栅化可用

用 plasmo 自带的那个 `sharp` 直接光栅化用户指定的 SVG：

| 尺寸 | 产物字节 | 尺寸校验 | alpha |
|------|---------|---------|-------|
| 128 | 5,824 | 128×128 ✅ | ✅ |
| 48 | 1,825 | 48×48 ✅ | ✅ |
| 32 | 1,080 | 32×32 ✅ | ✅ |
| 16 | 489 | 16×16 ✅ | ✅ |

**包体影响实测**：把派生的 512×512 PNG（32,290 B）放进 `assets/` 后重新打包，
zip 从 **591,293 B → 597,499 B（+6,206 B）**。
→ 远低于 SC-007 的「+100 KB」上限。

### 备选与否决理由

| 备选 | 否决理由 |
|------|---------|
| `@resvg/resvg-js` 替代 sharp | sharp 已经在树里、已被批准构建、且实测可用；换掉只是多一个依赖 |
| 把 1024×1024 PNG 直接入库 | 违反 FR-002「仓库只有一份矢量源」；位图与矢量会各自漂移 |
| 用 Canvas / `Image` 在 Node 里光栅化 | Node 没有 Canvas；要引 `canvas`（原生编译），比 sharp 重 |
| 让 Plasmo 直接吃 SVG | 实测 Plasmo 只扫 `assets/*.png`；Chrome 也不接受 SVG 清单图标 |

---

## D2. 主色：改**一个令牌**，其余靠继承

### 决策

`src/style.css` 的 `--primary` 从 `0 0% 9%`（浅色）/ `0 0% 98%`（深色）
改成 **HSL `210.1 100% 52%`** = `#0A84FF`。

> ⚠️ **三次修正（2026-12-28，均为实测）**：
>
> 1. **等式写错了** —— 本节原写作 `214 100% 50%` 并注明「= `#0077FF`」。
>    但 `hsl(214 100% 50%)` 实际渲染成 **`#006EFF`**（绿通道少 8）；
>    `#0077FF` 的真实 HSL 是 `212 100% 50%`。详见 §16.7.1。
> 2. **主色太深** —— 用户看实物后反馈「**太深、显得笨重**」→ 换成
>    `#3B9EFF`。详见 §16.7.2。
> 3. **前景该用白字** —— 用户再反馈「**黑字压蓝底很奇怪**」→ 按**业界通用做法**
>    （六家系统实测全是白字）改用白字；此时 `#3B9EFF` 太亮、**撑不住白字**
>    （2.79:1），主色随之定为 **`#0A84FF`**（Apple 系统蓝，明度 52%，
>    白字 3.65:1）。详见 §16.7.3。
>
> **教训一**：HSL 只是十六进制的**编码**，十六进制才是规范值 ——
> 每次换色 MUST 实测取色复核，不能靠「心算 HSL」。
> **教训二**：**改一处 MUST 连带复核它的约束** —— 前景色与主色是**成对**的，
> 主色一动，对比度就可能失效（`#3B9EFF` 正是这么被刷掉的）。

**单一令牌**（FR-009）连带生效的落点（实测逐处核对）：

| 落点 | 代码位置 | 怎么吃到主色 |
|------|---------|-------------|
| `→` 应用键高亮态 | `src/components/ConverterInput.tsx`（`bg-primary text-primary-foreground`） | ✅ 自动 |
| `Save` 按钮 | `src/components/FormatEditor.tsx`（`Button` default 变体 → `bg-primary`） | ✅ 自动 |
| 站点开关开启态 | `src/components/ui/switch.tsx`（`data-[state=checked]:bg-primary`） | ✅ 自动 |
| 自动消失时长滑块 | `src/components/ui/slider.tsx`（`bg-primary`） | ✅ 自动 |
| 提取页执行按钮 | `src/tabs/batch.tsx`（`Button` default 变体） | ✅ 自动 |

**必须显式钉回中性色的两处**（FR-009 / SC-004）：

| 落点 | 代码位置 | 处理 |
|------|---------|------|
| Tooltip 气泡底色 | `src/components/ui/tooltip.tsx`：`bg-primary text-primary-foreground` | 改成 `bg-foreground text-background`（中性近黑/近白） |
| `Badge` 默认变体 | `src/components/ui/badge.tsx`：`bg-primary text-primary-foreground` | 改成 `bg-secondary text-secondary-foreground` |

**焦点环 `--ring`**：它本来就是**独立令牌**（`0 0% 44.1%`），**不碰**即可保持中性。

### 前景色的取舍（SC-010）

**主按钮文字 MUST 用白色** —— 实测 Bootstrap / AntD / Radix Themes / Primer /
Tailwind / Material 3 六个真实系统的官方 CSS，主按钮文字**无一例外**是白色。

> ⚠️ **实测结论（2026-12-28）**：白字压 `#0A84FF` = **3.65:1** ——
> 达到 WCAG 1.4.11 的 **UI 组件 3:1**，但低于 1.4.3 的 AA 正文 4.5:1。
> 与 Ant Design（4.10:1）/ Radix Themes（3.26:1）**同一档** → **已裁定的取舍**。
> 详见 §16.7.3。

### 深浅色共用一个基准值（FR-006）

深色模式**不另立一套蓝** —— `--primary` 在两个媒体查询里都写 `210.1 100% 52%`，
`--primary-foreground` 两档**同值**（白 `0 0% 100%`）→ 对比度两档一致。

### 备选与否决理由

| 备选 | 否决理由 |
|------|---------|
| 逐处写死 `#0A84FF` | 违反 FR-009「单一令牌」；深色模式无法分档，Tooltip 也豁免不掉 |
| 深色模式另设一个更亮的蓝 | 违反 FR-006「共用一个基准值」 |
| 只改 `→` 与 `Save` 两处 | 用户点名之外的三处（开关 / 滑块 / 提取页按钮）Q1 已裁决为「改主色」 |

---

## D3. README：落地页结构 + 两节清单

### 决策

按 Q4~Q7、Q20~Q22 的裁决重写 README，结构见 spec「README 目标结构」节：

- `## Features`（**能力型 10 条**）+ `## Interaction details`（**交互型 14 条**）
- 删除原 `## Features` 下的 5 个 `###` 长文小节（FR-024）
- 删除 `## Development` 的「Repository layout」代码树（FR-026a）
- 截图 MUST 是**本轮实现完成后**在加载了扩展的 Chrome 里实拍（FR-025）

### 篇幅账（Q22）

| 段落 | 现状 | 计划 |
|------|------|------|
| `## Features` 的 5 个 `###` 长文小节 | ≈3.4 KB | —（删除） |
| 新的两节清单（10 + 14 条） | — | ≈2.8 KB |
| 「Repository layout」代码树 | ≈0.7 KB | —（删除） |
| 合计 | **7,247 B**（实测 `wc -c README.md`） | MUST ≤ 7,247 B |

### 备选与否决理由

| 备选 | 否决理由 |
|------|---------|
| 折叠块（`<details>`）承载交互细节 | Q21 已裁决：GitHub 上折叠块排版一般，源码里仍占篇幅 |
| 交互细节拆到 `docs/interactions.md` | Q21 已裁决：私有仓库，没人会点那条链接 |
| 保留长文小节 + 加清单 | Q4 已否决：两层重复是当前 README 的真正问题 |

---

## D4. 浮层样式：Tailwind 经 `data-text:` 编译成字符串注入影子根

### 事实（构建产物实测）

Plasmo 的 Parcel 管线里，`data-text:*` 的 transformer 链是
`@plasmohq/parcel-config/index.json`：

```json
"data-text:*": ["...", "@parcel/transformer-inline-string"]
```

`"..."` = 该资产类型的默认管线 —— **.css 的默认管线包含 `@parcel/transformer-postcss`**，
所以 **Tailwind 会跑**。实测证据（把 `@tailwind utilities` 写进被内联的 CSS）：

- 产物内联串里出现**编译后**的规则：
  `.text-red-500{--tw-text-opacity:1;color:rgb(239 68 68/var(--tw-text-opacity,1))}`
  —— 不是源文本，是**编译产物**。✅
- `preflight` 也在：`*,:before,:after{box-sizing:border-box;border:0 solid #e5e7eb…}` ✅
- 自定义属性在 `:host` 上可用：`:host{--primary:210.1 100% 52%;…}` ✅

### ⚠️ 关键陷阱：普通 `import` 会把 Tailwind **preflight 投进宿主页**

实测对照（同一份 CSS，两种导入方式）：

| 导入方式 | 清单 `content_scripts[].css` | 后果 |
|---------|---------------------------|------|
| `import '../content/x.css'` + `data-text:` | `["x.<hash>.css"]` | Tailwind preflight **注入宿主页** → 宿主页的 `h1`/`p`/`button` 全被重置 ❌ |
| **只** `data-text:` | `[]`（空数组） | 产物里**没有** CSS 资产 → 宿主页零污染 ✅ |

→ **决策**：`src/content/content.css` **MUST NOT** 再被普通 `import`。
内容脚本**只**保留 `import cssText from 'data-text:../content/content.css'`。
清单里 `content_scripts[].css` 变成空数组是**预期结果**。

### 令牌 MUST 定义在 `:host`（FR-036）

- 影子根里 `:root` **不生效** → 令牌 MUST 挂在 `:host`。
- CSS 自定义属性**跨影子边界继承** → 宿主页若恰好定义了同名 `--primary`，会被继承进来；
  `:host` 上的**显式声明**永远压过继承值 ✅（已实测 `:host{--primary:…}` 生效）。
- `all: initial` **不重置自定义属性**（MDN：`all` 只重置除 `direction`/`unicode-bidi` 外的属性，
  自定义属性不受影响）→ 宿主的 `all: initial !important` 与 `:host` 令牌**不冲突** ✅

### 备选与否决理由

| 备选 | 否决理由 |
|------|---------|
| 继续手写 CSS（现状） | FR-033 要求 React + shadcn/ui 组件；手写与 shadcn 令牌对不齐 |
| 用 Plasmo 清单的 `css` 键投样式 | FR-035 禁止 —— 那是投进**页面文档**，不是影子根 |
| 单独的 Tailwind 配置（`src/content/postcss.config.js`） | **技术上可行**（实测：Tailwind 的 `config` 路径相对于 **cwd**，写成 `'./tailwind.overlay.config.js'` 才对；产物从 250 KB 降到 238 KB，弹窗专属类名 0 泄漏）。但收益只有 ~12 KB，而多出「两份 Tailwind 配置 + 一条 cwd 相对路径」的脆弱性 → **按原则四/八推迟**，需要时再开（见「显式非目标」） |

---

## D5. React 运行时：入口保持 `.ts`，组件另放 `.tsx`

### ⚠️ 这是本轮最重要的一条实测结论

**Plasmo 0.90.5 会自动包装 `.tsx` 内容脚本。**
模板 `node_modules/plasmo/templates/static/react19/content-script-ui-mount.tsx`：

```tsx
const observer = createAnchorObserver(Mount)
…
if (!!observer) { observer.start(render) }
else { render({ element: document.documentElement, type: "overlay" }) }   // ← 渲进页面 DOM
```

实测（`.tsx` 内容脚本的产物里出现这些标记）：

```
plasmo-overlay-          × 1
InlineCSUIContainer      × 3
```

→ Plasmo 会 `createRoot(document.documentElement)`，把入口的 `default` export
渲进**页面 DOM**；且 CSUI 的影子根是 `mode: 'open'`，与本项目要求的 **closed** 不符。

### 第二条实测结论：「Plasmo 只为 `.tsx` 内容脚本打包 React」是**错的**

| 入口形态 | React 组件放哪 | 产物含 React？ | Plasmo 自动包装？ |
|---------|--------------|--------------|------------------|
| `.tsx` | 入口内 | ✅ 250 KB | ❌ **有**（渲进页面 DOM） |
| `.ts` | 独立 `.tsx` 模块（`import` 进来） | ✅ **238 KB** | ✅ **无** |

→ Plasmo 按**导入图**决定打包内容，与入口扩展名无关。004 的决策 D14 的前提是错的。

### 决策（Q23，用户于 2026-12-27 拍板）

- 入口 **`src/contents/timelens.ts` 保持 `.ts`**；
- React 组件另放 `src/content/overlay/*.tsx`；
- 入口**手动** `createRoot(shadowRoot)`。

```ts
// src/contents/timelens.ts（入口，.ts —— 不能写 JSX）
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { OverlayRoot } from '../content/overlay/OverlayRoot';
…
createRoot(mount).render(createElement(OverlayRoot, { … }));
```

- 满足 FR-034（唯一的 shadow root 挂载点）、FR-035（字符串注入）、FR-039（显式管理运行时）；
- 页面 DOM **零污染**（不产生 `<plasmo-csui>` 宿主、不产生第二个 React 根）；
- 代价：入口里不能写 JSX → 用 `createElement()`。

### 备选与否决理由

| 备选 | 否决理由 |
|------|---------|
| 入口改 `.tsx` | 实测会被 Plasmo 自动包装进页面 DOM（**与 FR-034 直接冲突**）；且入口没有 default export 时会运行时抛错 |
| 入口 `.tsx` + 导出 `default () => null` | 只是把运行时错误变成「页面里多一个空的 `<plasmo-csui>` + 第二个 React 根」 |
| 接管 Plasmo 的 CSUI 契约（`Mount.render` / `Mount.createShadowRoot`） | 耦合 Plasmo 内部模板（不受版本承诺保护）；CSUI 的锚点模型是 MutationObserver + 142 ms 轮询，与「双击即现」语义不匹配 |

---

## D6. 浮层技术方案：React + shadcn/ui 挂进**现有**的 closed shadow root

### 结构

```text
src/contents/timelens.ts          ← 入口（.ts）：探测 → 建宿主 → createRoot(shadowRoot)
src/content/popup-host.ts         ← 改：host.id 唯一化；返回 shadowRoot 供 React 挂载
src/content/overlay/
├── OverlayRoot.tsx     ← React 根组件（props: rows / pinned / callbacks）
├── OverlayPanel.tsx    ← 卡片外观（shadcn Card 的等价类名）
├── OverlayRow.tsx      ← 每个时区一行 + 行内复制
├── OverlayActions.tsx  ← 右上角两个图标按钮（Pin / Close）
└── overlay-tokens.css  ← @tailwind 指令 + :host 令牌
```

### 令牌（`:host` 上定义，FR-036）

```css
:host {
  --primary: 210.1 100% 52%;
  --primary-foreground: 0 0% 100%;
  --background: 0 0% 100%;
  --foreground: 0 0% 3.9%;
  --card: 0 0% 100%;
  --border: 0 0% 89.8%;
  …
}
@media (prefers-color-scheme: dark) { :host { … 深色档 … } }
```

- 深色用 `prefers-color-scheme`（媒体查询），**零 JS**（沿用现有约定）。
- 令牌**不用 `rem`**（FR-037）→ 影子根里的尺寸一律 px / Tailwind 的 `px` 档。

### 交互行为 MUST 不变（FR-032）

| 行为 | 现状 | 本轮 |
|------|------|------|
| 双击 / 选中文本触发 | `detector.ts` | **不动** |
| 拖动 | `popup-drag.ts`（pointer events + 4px 阈值） | 逻辑保留，改由 React 组件挂载面板 |
| 固定语义 | `auto-dismiss.ts` 的 `pinned` | **不动** |
| 自动消失时长 | `AUTO_DISMISS_MS`（1–10s） | **不动** |
| 剪贴板 | `writeToClipboard`（主路径 + `execCommand` 回退 + 200ms 抑制窗口） | **不动** |

### 备选与否决理由

| 备选 | 否决理由 |
|------|---------|
| 用 Plasmo 的 CSUI 契约挂载 | 见 D5 |
| 把浮层挂到页面 DOM | Tailwind preflight 泄漏进宿主页（实测会重置 `h1`/`p`/`button`） |
| 继续手写 DOM | FR-033 要求 shadcn/ui；手写与弹窗永远对不齐 |

---

## D7. 多浮层：固定集合 + 至多一个临时浮层

### 数据模型（Q12–Q15）

```ts
/** 已固定的浮层 —— 有序数组，队首 = 最早固定的。 */
const pinned: OverlayInstance[] = [];   // 上限 5
/** 未固定的临时浮层 —— 至多一个。 */
let temp: OverlayInstance | null = null;
```

| 事件 | 行为 |
|------|------|
| 双击新时间戳 | 若 `temp` 存在 → 顶掉它；**新建 `temp`**；`pinned` **一个都不动** |
| 点「固定」 | `temp` → `pinned`（追加到队尾）；若 `pinned.length > 5` → 移除**队首**（最早固定的）并给可见提示 |
| 点「取消固定」 | 从 `pinned` 移除 → 变回 `temp`（重新计满一个完整的自动消失时长） |
| 点「关闭」 | 移除对应的那一个 |
| 站点被关停 / 扩展被禁用 | 销毁**全部**（`pinned` + `temp`） |
| 时区列表变化 | 刷新**全部**已打开浮层（格式仍按「创建时定格」） |

### 共享资源（FR-046 / SC-024）

现状是「每个浮层各起一份」。多浮层下会线性膨胀 → MUST 共享：

| 资源 | 现状 | 改为 |
|------|------|------|
| `MutationObserver(document.body)` | 每浮层 2 个（body + root） | **1 份全局**，回调只置 dirty 标志，由调度器逐个判定 |
| rAF 循环 | 每浮层 1 个 | **1 个全局**循环，遍历所有浮层做判定 |
| 样式字符串 | 每浮层一份（同一字符串，但每个影子根各存一份） | 用**同一个 `CSSStyleSheet`**（`adoptedStyleSheets`）或共享字符串引用 |
| 宿主 `id` | 写死 `timelens-root` | **唯一化**：`timelens-root-<n>`（FR-042） |

### 溢出提示（FR-047）

第 6 个固定时移除最早的那个，并 MUST 给**可见提示**（MUST NOT 静默移除）。
落点：被移除浮层的位置上闪一条短提示，或在 newest 浮层上方显示一行
「Pinned limit reached — the oldest pinned overlay was removed.」。

### 备选与否决理由

| 备选 | 否决理由 |
|------|---------|
| 固定上限写进 `chrome.storage` | FR-048：固定的是「这一次查看」，跨页面继承是错的语义 |
| 为避免重叠自动错开位置 | Q14：浮层紧贴它对应的文本是**空间线索**；挪位等于扔掉线索 |
| 加「关闭全部」批量入口 | Q15 已否决：每个浮层上只显示「关我自己的」语义最简单 |
| 上限不设 | Q13：用户误操作能把页面糊死；5 与「最多 4 个时区」量级一致 |

---

## D8. JSON 入口与提取页

### 入口（FR-051 / FR-052）

- 位置：弹窗**头部**，品牌名右侧、齿轮按钮旁（Q17）。
- 形态：**图标按钮**（lucide `Braces` —— 花括号意象，语义 unmistakable）+ **tooltip** + **aria-label**。
- 点击：`openBatchPage()` → `chrome.tabs.create({ url, active: false })`（**必须 `active: false`**，
  否则新标签页激活 → 弹窗销毁 → JS 上下文销毁 → 回调永不触发）。

**可达性 MUST 有测试**（spec「边界情况」）：不是「按钮渲染出来了」，而是
「点它真的打开了提取页」。

### 提取页重做（FR-055）

| 区域 | 组件 | 现状 |
|------|------|------|
| JSON 输入 | **新增** shadcn `Textarea` | 裸 `<textarea>` |
| 表达式 + 执行 | `InputGroup`（已有）+ `Button` | `Input` + `Button`（分开） |
| 结果 | **新增** shadcn `Table` | 裸 `<table>` |
| 计数 | `Badge`（已有） | 纯文本 |
| 分区 | `Separator`（已有） | 卡片间距 |
| 行内复制 | lucide `Copy` 图标按钮 | **无** |

**组件来源**：shadcn 官方 registry 的 `new-york` 变体，实测两个都可达
（`https://ui.shadcn.com/r/styles/new-york/textarea.json` / `table.json` → HTTP 200），
且**零依赖**（`dependencies: null`，纯 Tailwind 类名）。
→ **直接从 registry 取源码入库**，**不装** shadcn CLI（它会带一整棵依赖树 + 网络，
为 2 个简单组件不值得 —— 与 004 手写 `input-group` 的先例一致）。

### 行为零回归（FR-057 / SC-030）

`src/lib/jmespath-batch.ts` **零改动**；粘贴 / 表达式 / 执行 / 分页（200 条一页）/
跳过计数 / 错误内联提示 MUST 与改动前一致。

### 改名（FR-053 / FR-058）

- `tabs/batch.tsx` → `tabs/json.tsx`；`src/shared/batch-page.ts` → `src/shared/json-page.ts`；
  `BATCH_PAGE_PATH` → `JSON_PAGE_PATH = 'tabs/json.html'`；
  `openBatchPage()` → `openJsonPage()`。
- 全项目不再出现「Batch conversion / 批量转换」（SC-027）。

### 备选与否决理由

| 备选 | 否决理由 |
|------|---------|
| 装 shadcn CLI 生成组件 | 为 2 个零依赖组件引入 CLI + 网络；registry 源码可直接取 |
| 保留 `tabs/batch.*` 的文件名 | FR-058：地址栏显示与用途不符的「batch」 |
| 换 JSONPath | Q16 已裁决：不换，保持 JMESPath；不新增依赖 |

---

## D9. 截图与 README 的先后关系

FR-025 要求截图反映**本轮改动之后**的界面 → **截图 MUST 是三批交付的最后一步**。
用本机 Chrome 加载打包后的扩展实拍，浅色 + 深色各一张；
MUST NOT 引入 Puppeteer / Playwright（spec「非目标」）。

---

## D10. 残余风险与实测边界

| # | 风险 | 现状 | 处置 |
|---|------|------|------|
| R1 | 内容脚本启动变慢（React 运行时 + 样式字符串在**启动时**就要解析） | React 是 `import` 即打包 → **启动时**加载，不是浮层出现时才加载 | 章程的 100ms 预算测的是**浮层出现**；启动成本另计 → quickstart 里单列一条实测项 |
| R2 | 弹窗（工具栏）里也用 shadcn，React 运行时**已经在**弹窗里 | 无额外成本 | — |
| R3 | 浮层样式用**项目级** Tailwind 构建 → 影子根里带着弹窗/标签页的类名 | 实测：影子根 CSS 里出现 `text-primary-foreground`（弹窗专属类） | 体积代价 ~12 KB；按原则四推迟独立 Tailwind 配置（D4 备选） |
| R4 | `popup.js` 未压缩已 1.08 MB | 本轮**不改**弹窗的组件树（只换令牌值） | MUST NOT 再让它变大；quickstart 里量一次 |
| R5 | 主色上白字的对比度 | **实测 3.65:1** —— 组件级 3:1 达标，低于 AA 正文 4.5:1 | ⚠️ **已裁定的取舍**，与 AntD（4.10）/ Radix（3.26）同档（SC-010，见 §16.7.3） |
| R6 | Plasmo 的 `data-text:` 管线行为是**内部实现**，不是公开承诺 | 实测可行；Plasmo 版本**精确锁 0.90.5** | 升级 Plasmo 时 MUST 重跑 D4 的对照实验 |
| R7 | 5 个浮层同时存在 → 5 个影子根、5 个 React 根 | 已实测共享方案（1 observer / 1 rAF / 1 样式表） | SC-024 的验收项 |
| R8 | 浮层里的 React 渲染会写 DOM → 触发「DOM 变更 → 关闭浮层」 | 影子根内的 DOM 变更对宿主页 `document.body` 的 observer **不可见** | 已核对：不会自触发（这正是用 shadow DOM 的理由） |

---

## D11. 三批交付（章程原则四：最小可用优先交付）

本轮横跨四块（品牌层 / 浮层重构 / 多浮层 / 提取页）。
按「每批都能独立部署、零行为风险」的顺序拆：

| 批次 | 内容 | 用户可见收益 | 风险 | 依赖 |
|------|------|-------------|------|------|
| **① 品牌层** | 图标派生管线 + 主色令牌 + 标题旁图标 + slogan + README 重写 + 截图 | 立刻看见新品牌 | **零**（不改任何行为） | 无 |
| **② 浮层重构 + 多浮层** | React + shadcn 浮层 + 多浮层共存 + 行内复制 | 浮层与弹窗同款、能钉住多个 | **高**（浮层是主频界面） | ① 的主色令牌（浮层要用同一套） |
| **③ JSON 入口 + 提取页** | 弹窗头部入口 + 提取页 shadcn 重做 + 改名 | 找回丢失的功能 | 中（独立闭环） | 无（但截图须在 ①②③ 都完成后才拍 → README 的截图更新放到最后） |

> **截图的例外**：README 的截图 MUST 反映**全部**改动 → 截图在 ③ 之后补拍/补更新；
> ① 可以先交 README 的文字部分与图标，截图位置先留占位。

---

## D12. 检索结论汇总（章程原则十一：先查现成方案）

| 需要的东西 | 检索结论 | 复用边界 |
|-----------|---------|---------|
| SVG → PNG 光栅化 | 项目内无；`sharp@0.33.5` 已在树内（plasmo 的传递依赖）但**不可直接 import** | 加为 devDependency；构建期专用 |
| Plasmo 的图标约定 | 只扫 `assets/*.png`，自动出 5 档 | 管线不动，只换输入 |
| Plasmo 的 `data-text:` 管线 | 实测会跑 PostCSS/Tailwind | 依赖 Plasmo 内部实现 → 版本精确锁定 |
| Plasmo 的 `.tsx` 内容脚本 | 实测会被 CSUI 模板自动包装进页面 DOM | **必须避开**（D5） |
| shadcn `Textarea` / `Table` | registry `new-york` 变体可达、零依赖 | 直接取源码入库 |
| React 渲进 shadow root | 业界通行（WXT `createShadowRootUi`、Plasmo 博客、Extension.js） | 本项目已有 closed shadow root → 在其上加一层 React root |
| 图标按钮 / Tooltip / aria-label | shadcn `Tooltip` + lucide 已在项目里 | 复用 |
| JMESPath | `@jmespath-community/jmespath@1.6.0` 已在项目里 | **零改动** |

---

## 结论：Phase 0 无未决项

| Phase 0 的待查项 | 结论 |
|------------------|------|
| 图标怎么派生 | D1：sharp 光栅化 + `predev`/`prebuild` 自动派生；`icon.png` 不入库 |
| 主色怎么落 | D2：改 `--primary` 一个令牌；Tooltip / Badge 显式钉回中性 |
| Tailwind 能不能进影子根 | D4：**能**（`data-text:` 会跑 PostCSS）；但普通 `import` MUST 移除 |
| React 怎么进内容脚本 | D5：入口保持 `.ts`，组件另放 `.tsx`，手动 `createRoot(shadowRoot)` |
| 多浮层怎么不膨胀 | D7：共享 1 observer / 1 rAF / 1 样式表；host.id 唯一化 |
| JSON 入口怎么加 | D8：弹窗头部图标 + tooltip + aria-label；复用 `openBatchPage()`（改名 `openJsonPage()`） |
| 提取页组件从哪来 | D8：registry 直取 `Textarea` / `Table`，不装 CLI |
| 体积会不会破线 | D1/D10：内容脚本 57 KB → 238 KB；zip 591 KB → 预计 ≈650 KB（预算 1 MB） |
| 入口扩展名 | **Q23 已由用户拍板**：保持 `.ts` |

---

## §16 回归基线快照（2026-12-28 实测）

> 本节是**每一批交付的对照基准**。任何一处的数字变化都 MUST 能解释；
> 解释不了的回归 MUST 在当批次内处理，不得留到下一轮。

### 16.1 质量门禁

| 项 | 基线 | 本轮实测 | 判定 |
|----|------|---------|------|
| `pnpm typecheck`（`tsc --noEmit`） | 0 errors | **0 errors** | ✅ |
| `pnpm lint`（`eslint .`） | 0 warnings | **0 warnings** | ✅ |
| `pnpm test`（vitest 5.1.2, jsdom） | 45 文件 / **637** 用例 | **45 文件 / 637 用例全过** | ✅ 与基线一致 |
| `pnpm build`（plasmo 0.90.5） | ≈ 6.5s | **5,073 ms** | ✅ |

### 16.2 体积

| 项 | 基线 | 本轮实测 | 判定 |
|----|------|---------|------|
| zip（`build/chrome-mv3-prod.zip`） | 591,293 B | **598,980 B（+7,687 B）** | ✅ 远低于 +100 KB 上限（SC-007）；占 1 MB 预算 **57.1%**（其中 +6,204 B 来自派生的图标，+1,471 B 来自弹窗引用的矢量源，+12 B 来自主色令牌字符串变长） |
| 产物 `popup.js`（raw） | 1,107,917 B | **1,108,737 B（+820 B）** | ⚠️ 增加了 820 B —— 标题旁的图标由 lucide `Clock` 组件换成 `<img>` + 资源引用（US1）。**MUST NOT 再让它变大**（R4） |
| 内容脚本 `timelens.*.js`（raw） | 57,035 B | **57,035 B** | ✅ Phase 5 引入 React 后**预计**升至 ≈238 KB |
| 弹窗引用的矢量源 `icon.*.svg` | — | **3,118 B** | ✅ Parcel 的 SVGO 优化产物（颜色无损：`#0077FF`→`#07F`；`viewBox` 被 `removeViewBox` 去掉 → **实测 Chrome 会按显示尺寸重新光栅化，20px 与 120px 均与源文件渲染一致**，见 §16.6） |
| 派生的 `assets/icon.png`（512×512 PNG） | — | **32,290 B**（RGBA 带 alpha） | ✅ 与 D1 的实测基线**完全一致** |
| Plasmo 产出的图标 5 档 | — | 16=588 / 32=1,423 / 48=2,541 / 64=3,448 / 128=**8,284** B | ✅ 全部为新图形（旧默认约 1.4 KB） |

### 16.3 清单与权限

| 项 | 值 | 判定 |
|----|----|------|
| `manifest.permissions` | `["storage"]` | ✅ **零变化**（FR-004） |
| `manifest.host_permissions` | `["http://*/*", "https://*/*"]` | ✅ **零变化**（FR-004） |
| `manifest.icons` / `action.default_icon` | 5 档全部指向派生产物 | ✅ |
| `manifest.content_scripts[].css` | `["timelens.bd1d8662.css"]` | ⚠️ **Phase 5 后 MUST 变成 `[]`**（FR-035 / SC-024 的零注入检查项） |

### 16.4 仓库与文档

| 项 | 基线 | 本轮实测 | 判定 |
|----|------|---------|------|
| `wc -c README.md` | 7,247 B | **7,247 B** | ✅ US5 重写后 MUST **≤ 7,247 B**（FR-026 / SC-015） |
| `git ls-files assets` | `assets/icon.png` | **仅 `assets/icon.svg`**（Phase 1 起） | ✅ 仓库只有一份图标资产 |
| 图标管线 | — | `predev` / `prebuild` → `scripts/derive-icon.mjs`；派生**幂等**；破坏 SVG → `exit 1` **且删除旧产物** | ✅ FR-003 / V7 / V8 |

### 16.4b 主色令牌（Phase 4 后）

| 项 | 值 | 判定 |
|----|----|------|
| `--primary`（浅 / 深） | `210.1 100% 52%` = **`#0A84FF`** / **同值** | ✅ 浅深共用一个基准值（FR-006） |
| `--primary-foreground`（浅 / 深） | `0 0% 100%` = **`#FFFFFF`** / **同值** | ✅ 实测白字 3.65:1 —— 组件级 3:1 达标（SC-010） |
| `--ring`（浅 / 深） | `0 0% 44.1%` = `#707070` / `0 0% 83.1%` = `#D4D4D4` | ✅ **未动**，中性焦点环（SC-004） |
| 组件里的硬编码色值 | `grep '#0A84FF' src/` → **0 命中**（只有 `style.css` 的注释） | ✅ 单一令牌表达（FR-009 / V1） |

### 16.5 环境注记（非仓库缺陷）

- 本机 `pnpm` **不在 PATH**（只有 `corepack pnpm` 可用）→ `pnpm package` 会在其内部的
  `pnpm run build` 处失败（`sh: pnpm: command not found`）。
  ** workaround**：`corepack pnpm exec plasmo package`。仓库的 `packageManager`
  字段已锁 `pnpm@10.11.0`，**仓库本身无此缺陷**。
- pnpm 10 的 `enable-pre-post-scripts` 默认为 `true` → `predev` / `prebuild`
  **实测生效**（已用最小样例验证 `prebuild` 会先于 `build` 运行）。

### 16.6 标题图标的渲染实测（2026-12-28）

> 结论先行：**弹窗标题旁用的是「矢量源」，不是位图；20px 下渲染清晰。**

**Plasmo / Parcel 的资产行为（实测，非推测）**

| 事实 | 实测结果 |
|------|---------|
| Plasmo 是否把 `assets/icon.svg` 拷进产物 | **否** —— `assets/` 目录只被扫 `*.png` 作基础图标（源码 `Fc()` 只列 `.png` 名字）；产物里没有 `icon.svg` |
| `import url from '../assets/icon.svg'` 得到什么 | Parcel 的**默认资产管线** → 产物的 **URL 字符串**（`@plasmohq/parcel-config` 只对 `react:*.svg` 特判成 React 组件） |
| 产物里有什么 | `icon.18a49e69.svg`（**3,118 B**）+ `popup.js` 的资源映射 `{"34Q55":"icon.18a49e69.svg"}` |
| SVGO 做了什么 | 颜色**无损**（`#0077FF` → `#07F`）、压掉 `<title>`、**去掉 `viewBox`**（SVGO 的 `removeViewBox`，因 `width`/`height` 在位） |

**「`viewBox` 被去掉」是否影响 20px 的清晰度？—— 实测结论：不影响。**

用本机 Chrome（headless，8× 设备像素比）把三种输入并排渲染后截图对比：

| 输入 | 20px | 120px |
|------|------|-------|
| A：源 SVG（**带** `viewBox`） | 清晰 | 清晰 |
| B：SVGO 产物（**无** `viewBox`） | **与 A 逐像素一致** | **与 A 逐像素一致** |
| C：`assets/icon.png`（512px 位图） | 清晰 | 清晰 |

→ Chrome 对 **SVG 图像**按**显示尺寸重新光栅化**，不是「先按 1024px 渲染再缩放」，
所以 `viewBox` 的有无不影响最终清晰度。**因此不需要** `svgo.config.json`、
不需要 `dangerouslySetInnerHTML`、也不需要 data URI —— `<img src={资源URL}>` 即可。

**真实扩展环境下的验证**（把构建产物用 HTTP 服务起来 + 注入 `chrome.*` 桩 +
CDP 探测 DOM，脚本不进仓库）：

```text
headerFound: true      imgFound: true
src: "…/icon.18a49e69.svg"   naturalSize: 1024x1024   renderedSize: 20x20
imgComplete: true      oldLucideClock: 0      brandText: "Time Lens"
```

→ 资源的 URL **在运行时正确解析**（相对 bundle 解析到扩展根），
`<img>` 拿到 1024×1024 的自然尺寸并按 **20×20** 呈现，
旧的 lucide `Clock` **已完全移除**（`oldLucideClock: 0`）。

**深色模式**：浅色与深色两套底色各渲染一张 —— 20px 下均清晰可辨；
深色模式下那枚浅冰蓝圆角方底会「比周围亮」，这是**规格已接受**的观感
（「深色模式下这枚浅底图标会显得比周围亮 —— 这与『app 图标保持自己的配色』一致，
本轮接受该观感，不做滤镜处理」），MUST NOT 加滤镜（FR-019）。

### 16.7 主色的实测（2026-12-28 · Phase 4 / US2）

> **主色换过两轮**：先是「规格里的等式写错了」，再是「用户看了实物嫌太深」。
> 最终落到 **`#0A84FF`**。

#### 16.7.1 第一轮：色相勘误 —— `214 100% 50%` **≠** `#0077FF`

规格（`contracts/brand-tokens.md` §1.1、`data-model.md`、`plan.md`、`tasks.md` T015）
一律写「`--primary: 214 100% 50%`（= `#0077FF`）」。**这个等式是错的。**

| 写法 | 实际渲染 | 说明 |
|------|---------|------|
| `hsl(214 100% 50%)` | **`#006EFF`** | 绿通道 111，比 `#0077FF` 少 8 |
| `hsl(212 100% 50%)` | **`#0077FF`** | ✅ `#0077FF` 的真实 HSL |

反解验证：`#0077FF` = `rgb(0,119,255)` → HSL `(212, 100%, 50%)`；
`#006EFF` = `rgb(0,111,255)` → HSL `(214, 100%, 50%)`。

浏览器侧实测（`getComputedStyle` 返回的就是**渲染值**，不经过任何换算）：

```text
--primary: 214 100% 50%  →  background-color: rgb(0, 111, 255)   ← #006EFF ✗
--primary: 212 100% 50%  →  background-color: rgb(0, 119, 255)   ← #0077FF ✓
```

**裁决**：SC-003 要求「像素色值 MUST == `#0077FF`」，
FR-006 要求「主色 MUST 是电光蓝 `#0077FF`」→ **十六进制是规范值，HSL 是它的编码**。
编码写错就 MUST 改编码。

> ⚠️ **这条教训在第二轮又用上了**：换色之后 MUST **重新实测取色**，
> 不能靠「心算 HSL」—— `#0A84FF` 的编码同样是实测出来的（`210.1 100% 52%`
> → `rgb(59,158,255)`）。

#### 16.7.2 第二轮：用户实测反馈「`#0077FF` 太深、显得笨重」→ 换 `#3B9EFF`

**触发**：Phase 4 的实现 + 实测做完后，把效果交给用户看，用户反馈：

> 「#0077FF 作为主色太深了，显得笨重」

**候选比较**（全部实测 WCAG 对比度，前景统一深墨 `#0B1220`）：

| 候选 | 明度 | 对比度 | 观感 |
|------|------|--------|------|
| `#0077FF`（原定） | 50% | 4.53 : 1 | 厚重 ← 用户反馈指的就是它 |
| `#2E90FA` | 58% | 5.78 : 1 | 只亮一点点，可能还不够 |
| `#3B9EFF` | 61.6% | 6.71 : 1 | 通透、轻盈，仍是电光蓝 |
| `#4DA3FF` | 65% | 7.13 : 1 | 很透气，但按钮的「存在感」变弱 |

**裁决（用户拍板）**：**`#3B9EFF`** —— 契约里本来就写好的「提亮值」
（`contracts/brand-tokens.md` §3 的备选项之一），色相 209.7 ≈ 原 212，
只是把明度从 50% 提到 61.6%。

**顺带的好处**：图标自己的渐变是 `#0077FF → #009EFF → #00D4FF`，
`#3B9EFF` **正好落在这条渐变带里** → UI 与图标比原来更同源。

#### 16.7.3 第三轮：「黑字压蓝底很奇怪」→ 按业界做法改用**白字**

**触发**：用户看了 `#3B9EFF` 的实物后再次反馈：

> 「以主色为背景的按钮，里面的文字是黑色看起来很奇怪，看看业界通用做法」

**业界通用做法的实测取证**（从各家**官方 CSS** 里抓真实值，不是凭印象）：

| 系统 | 主色（按钮底） | 按钮文字 | 白字对比度 |
|------|----------------|---------|-----------|
| Material 3（tone 40） | `#6750A4` | 白 | 6.44 : 1 ✅ AA 正文 |
| GitHub Primer | `#0969da` | 白 | 5.19 : 1 ✅ |
| Tailwind `blue-600` | `#2563eb` | 白 | 5.17 : 1 ✅ |
| Bootstrap 5.3 `btn-primary` | `#0d6efd` | 白 | **4.50 : 1 ✅（正好卡 AA 正文）** |
| Ant Design 5 | `#1677ff` | 白 | 4.10 : 1（组件级） |
| Radix Themes 3 `solid` | `#0090ff` | 白 | 3.26 : 1（组件级） |

→ **六家全是白字，没有一家用黑字或深墨字。** 这是**通用做法**，不是个人偏好。

**关键的技术约束**（色相 210 扫明度，白字对比度）：

| 明度 | 颜色 | 白字 | 判定 |
|------|------|------|------|
| 44% | `#0070e0` | 4.78 : 1 | AA 正文 ✓ |
| 50% | `#0080ff` | 3.80 : 1 | 组件 ✓ |
| 54% | `#148aff` | 3.44 : 1 | 组件 ✓ |
| **58%** | `#2994ff` | **3.10 : 1** | 组件 ✓（明度上限） |
| 60% | `#3399ff` | 2.94 : 1 | ✗ 连组件线都不到 |
| 61.6% | `#3B9EFF` | 2.79 : 1 | ✗ **撑不住白字** |

→ **上一轮选的 `#3B9EFF`（明度 61.6%）正好越过白字能撑住的上限** ——
这才是「怪」的真正原因（不是黑字本身，是那个蓝太亮、白字压不住）。
Radix 用的 `#0090ff` 比 `#3B9EFF` 还亮，也只做到 3.26:1 ——
**业界接受「组件级 3:1」**。

**裁决（用户拍板）**：**`#0A84FF`**（Apple 系统蓝，明度 52%）+ **白字**。

| 候选 | 白字对比度 | 判定 |
|------|-----------|------|
| `#0d6efd`（Bootstrap 同款） | 4.50 : 1 | AA 正文 ✓，但明度 50% ≈ 被嫌「太深」的那版 |
| **`#0A84FF`（Apple 系统蓝）** | **3.65 : 1** | ✅ **采纳** —— 明显更亮更轻，且白字过 3:1 组件线 |
| `#1677ff`（AntD 同款） | 4.10 : 1 | 组件级，明度 50%（观感接近原定色） |
| `#3B9EFF`（上一版）+ 白字 | 2.79 : 1 | ❌ 连组件线都不到 |

**SC-010 的口径随之调整**：从「AA 正文 ≥ 4.5:1」改为
「**主按钮文字 MUST 用白色** + 白字 ≥ **3:1**（WCAG 1.4.11 UI 组件）」，
并记录为**已裁定的取舍** —— 实测 3.65:1，与 Ant Design（4.10:1）/
Radix Themes（3.26:1）**同一档**。

#### 16.7.4 落点与豁免项的实测（两档全部通过）

**方法**：构建产物起 HTTP 服务 → CDP 用 `Page.addScriptToEvaluateOnNewDocument`
注入 `chrome.*` 桩（**不往 `build/` 里写任何文件**）→ 驱动 UI 到目标状态 →
① `getComputedStyle` 取计算样式 ② 截图后用 `sharp` 按坐标采样像素（两路互证）。

| 项 | 浅色 | 深色 | 判定 |
|----|------|------|------|
| `→` 应用键（**有**未应用的改动） | `rgb(10,132,255)` | `rgb(10,132,255)` | ✅ == `#0A84FF` |
| `→` 应用键（**没有**未应用的改动） | 背景透明 · 字 `#707070` | 背景透明 · 字 `#A6A6A6` | ✅ 静默灰阶，**不常驻**主色 |
| 站点开关（开启态 `data-state=checked`） | `rgb(10,132,255)` | `rgb(10,132,255)` | ✅ == `#0A84FF` |
| 滑块填充条（`absolute h-full bg-primary`） | `rgb(10,132,255)` | `rgb(10,132,255)` | ✅ == `#0A84FF` |
| 滑块拇指 1px 描边 | `rgb(10,132,255)` | `rgb(10,132,255)` | ✅ == `#0A84FF` |
| `Save` 按钮 | `rgb(10,132,255)` | `rgb(10,132,255)` | ✅ == `#0A84FF` |
| `Cancel` 按钮（ghost） | 背景透明 | 背景透明 | ✅ 与 `Save` 保持层级差异 |
| 提取页 `Convert` 按钮 | `rgb(10,132,255)` | `rgb(10,132,255)` | ✅ == `#0A84FF` |
| Tooltip 气泡底色 | `#0A0A0A` | `#FAFAFA` | ✅ 中性，**非**主色 |
| `Badge` 默认变体 | `#F5F5F5` | `#282828` | ✅ 中性，**非**主色 |
| 焦点环（实测 `box-shadow`） | `rgb(112,112,112) 0 0 0 4px` | `rgb(212,212,212) 0 0 0 4px` | ✅ 中性灰，**非**主色 |
| 主色按钮文字对比度（白字） | **3.65 : 1** | **3.65 : 1** | ✅ UI 组件 3:1 达标（SC-010） |

**踩过的坑（记下来免得重蹈）**

- Radix 的 Tooltip 需要 `pointerenter` + `pointermove` **并且** `focus` 才会打开；
  只发 `pointermove` 不开（`data-state` 停在 `closed`）。
- Radix Slider 的**填充条不在 Thumb 的祖先链上** —— Thumb → 空 span → Root，
  填充条是 Root 的**兄弟**节点。按祖先链找会漏掉它；
  按 `[class*="bg-primary"]` + `absolute h-full` 找才对。
- `Badge` 在当前业务里**一次都没被用到** → 无法在运行中的界面里点到它；
  改用**同一套 Tailwind 工具类**的探针元素实测（`bg-secondary text-secondary-foreground`），
  解析出的就是 Badge 会用的那个令牌值。
- `:focus-visible` **不响应**程序化 `.focus()` → 必须用 CDP `Input.dispatchKeyEvent`
  发真实的 Tab 按键，才量得到真实的 `box-shadow` 焦点环。
- `getComputedStyle` 返回的 `background-color` 就是**渲染值** —— 但**别用自己写的
  HSL→RGB 换算去推**（分组顺序搞错过一次：`H S% L%` 的第一组是**色相**不是饱和度）。
  测「元素渲染成什么颜色」要读浏览器的值；测「令牌声明成了什么」才看 CSS 原文。