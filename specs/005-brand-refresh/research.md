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
| JMESPath 引擎 | `src/lib/jmespath-batch.ts` | **引擎逻辑零改动**（FR-057）；本轮**改名**为 `src/lib/json-extract.ts`（去掉「batch」措辞，用户 2026-12-29 拍板） |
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

### 落地实测（2026-12-29 · Phase 7 / T041–T044）

| 段落 | 实测字节 |
|------|---------|
| 首屏（标题 + 图标 + slogan + 简介 + 两张截图） | ≈700 B |
| `## Features`（10 条） | ≈1,950 B |
| `## Interaction details`（14 条） | ≈1,750 B |
| `## Permissions, and why they are needed` | ≈1,400 B |
| `## Install from source` + `## Development`（含 Tech stack 表）+ `## License` | ≈1,000 B |
| **合计** | **6,361 B** ✅（余量 886 B，留给 T055 的真实截图链接） |

> **截图占位 vs 真实截图**：本阶段放占位图（`docs/screenshots/popup-{light,dark}.png`），
> 真实拍摄在 Polish 阶段（T054 / T055）。占位图**明确标注**「Screenshot placeholder」，
> MUST NOT 画成一张「看起来像真的」UI —— 那会变成 FR-025 禁止的 **mockup**。
>
> **图标为什么用 `<img>` 而不是 `![]()`**：`assets/icon.svg` 是 1024×1024，
> Markdown 图片语法**无法控制尺寸** → 首屏会被一张巨图撑爆；
> `<img width="96" height="96">` 才是 GitHub 上引用矢量源的正确姿势。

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

## D6-b. Phase 5 实测：React 浮层的六条硬数据（2026-12-28）

> 方法：真实构建产物 → HTTP 服务 → CDP 注入 `chrome.*` 桩（Promise 风格）→
> 在**真实 Chrome** 里加载内容脚本产物 → 双击时间戳 → 读 `getComputedStyle`
> + 截图。宿主页是**故意做坏的**：根字号 `20px`、`* { font-family: Comic Sans MS !important }`、
> `button { font: 30px/2 ... !important; color: #ff00ff; background: #00ff00 }`。

| # | 实测项 | 浅色 | 深色 | 判定 |
|---|--------|------|------|------|
| 1 | 影子根 mode | `closed` | `closed` | ✅ O2 |
| 2 | 宿主 id | `timelens-root-1` | `timelens-root-1` | ✅ O4（唯一化生效） |
| 3 | 宿主页 `h1`/`p`/`button` 计算样式（浮层出现前后） | **完全未变** | **完全未变** | ✅ SC-019 / A4 —— 页面零污染 |
| 4 | 面板底色（`bg-card`） | `rgb(255,255,255)` | `rgb(40,40,40)` | ✅ `--card` 两档各自生效 |
| 5 | 面板圆角 / 边框 | `10px` / `1px rgb(229,229,229)` | `10px` / `1px rgb(61,61,61)` | ✅ `--radius` / `--border` |
| 6 | 标签字号 / 颜色 | **12px** / `rgb(112,112,112)` | **12px** / `rgb(166,166,166)` | ✅ `--muted-foreground` |
| 7 | 时间字号 / 颜色 / 数字形态 | **14px** / `rgb(10,10,10)` / `tabular-nums` | **14px** / `rgb(250,250,250)` / `tabular-nums` | ✅ `--foreground` |
| 8 | 面板字体族 | `system-ui, sans-serif` | `system-ui, sans-serif` | ✅ 宿主页的 `Comic Sans MS !important` **进不来** |
| 9 | 右上角按钮 | `Pin overlay` + `Close overlay`，各 24×24、**无文字**、有 svg | 同左 | ✅ O13 / O14 |
| 10 | 每行按钮 | 每行 1 个 `Copy this row` | 同左 | ✅ FR-030 |
| 11 | 影子根令牌 | `--primary: 210.1 100% 52%` / `--primary-foreground: 0 0% 100%` / `--radius: 10px` | 同左（`--primary` 与浅色同值） | ✅ FR-006 |

### ⭐ 最关键的一条：宿主页根字号 **20px**，浮层字号仍是 12 / 14px

宿主页写了 `html { font-size: 20px }` → 任何 `rem` 档的尺寸都会放大 25%。
实测浮层的标签仍是 **12px**、时间仍是 **14px** → **FR-037 / O6 成立**。

> ⚠️ 这条**不是**靠「记得用 px」实现的，而是有**两道**机制：
> 1. 浮层的令牌表里**没有任何 `rem`**（连 `--radius` 都是 `10px`）；
> 2. shadcn `Button` 的默认尺寸档（`h-9 w-9` / `text-sm` / `gap-2` /
>    `[&_svg]:size-4`）**全部**被 px 任意值覆盖
>    （`tailwind-merge` 会把被覆盖的默认档从最终类名里删掉 —— 实测确认）。
>
> → 「`rem` 在宿主页里不可控」这条**教训**值得写进 AGENTS：任何注入到
> **别人页面**里的 UI，MUST 一律用 px。

### ⚠️ 实测发现的缺陷（已修）：深色档的卡片边框

第一版浮层**漏了** `src/style.css` 里的 `* { @apply border-border }` →
Tailwind preflight 的默认边框色 `#e5e7eb` 成了深色模式下的边框色
（实测：`1px rgb(229,231,235)`，而 `--border` 应该是 `#3d3d3d`）。
→ 已在 `overlay-tokens.css` 补上，并加了回归断言（T023）。

### ⚠️ 实测发现的缺陷 ①：面板的指针捕获把按钮的 click 吃掉了

**症状**（用户实测报告）：点「固定」按钮**毫无反应** —— 图标不变、浮层也不会被固定。

**复现**（真实构建产物 + 真实 Chrome + CDP 派发**真实鼠标序列**）：

| 观察 | 结果 |
|------|------|
| 点之前按钮的 `aria-label` | `Pin overlay` |
| 点之后按钮的 `aria-label` | **仍是** `Pin overlay`（状态没变） |
| 2 秒后（自动消失时长 = 2000ms） | 浮层**已被自动消失**（没固定住） |

**根因**（两层）：

1. 面板的 `pointerdown` 处理器会调 `setPointerCapture()` → **一旦捕获，
   后续的 `click` 会被重定向到捕获元素（面板）** → 按钮永远收不到 click。
2. v0.4.0 为什么没事？因为那时按钮是**原生 DOM**，按钮上的
   `stopPropagation()` 在**按钮**处执行 → **早于**面板的监听器。
   改用 React 后，React 的事件是**委托**的 —— 监听器挂在 **React 根容器**上，
   而根容器是面板的**祖先** → React 的 `onPointerDown` 处理器**跑得比面板的
   原生监听器更晚** → 在 React 里 `stopPropagation()` **追不上**。

**修复**：MUST 在**拖拽那一侧**排除可交互元素（而不是指望按钮拦住事件）——
`popup-drag.ts` 的 `INTERACTIVE_SELECTOR`
（`button, a, input, textarea, select, [role="button"], [role="link"], [contenteditable="true"]`）。

> ⚠️ **教训**：把「原生 DOM + 冒泡拦截」换成 React 组件时，**委托事件**会改变
> 事件处理的**先后顺序** → 凡是靠「子元素 `stopPropagation()` 阻止祖先处理器」
> 来实现的功能，MUST 重新审视（这里就把它翻到了「祖先排除子元素」的一侧）。

**修复后的复测**（同一套真实鼠标序列）：

| 观察 | 结果 |
|------|------|
| 点之后按钮的 `aria-label` | **`Unpin overlay`**（状态变了）✅ |
| 3 秒后（自动消失时长 = 2000ms） | 浮层**还在**（固定成功）✅ |

### ⚠️ 用户实测反馈 ②：动作按钮与正文「不协调」→ 改成参与第一行排版

**反馈原文**：「右上角的图标和下面部分不协调，看看业界怎么设计的」。

**问题**：早先版本把动作按钮**绝对定位**在卡片右上角、并在下方留一条 **26px 的
空白带** → 卡片**顶部左侧空着一块**，两个小图标孤零零地飘在角落，与下面的
密集正文**脱节**。

**参考（原则十一「先查现成方案」—— 联网检索 + 项目内已有实现）**：

| 来源 | 做法 | 对本轮的结论 |
|------|------|--------------|
| **Radix UI 官方示例 CSS**（`radix-ui/website` 的 popover demo） | `.PopoverClose { position:absolute; top:5px; right:5px; border-radius:100%; 25×25 }` + `:hover` 背景 | 角落动作按钮 → **圆形**；内容为按钮**让出右侧** |
| **Growthbook**（生产代码的 `Popover.tsx`） | `position:absolute; top:8; right:8` + `variant="ghost"` + `radius="full"` | 同上（圆形 + ghost） |
| **ServiceNow UI 设计系统** | 「把它包进 `PopoverHeader` → 就是个角落关闭按钮」 | **标题行 + 右侧图标** = 本轮采纳的版式 |
| **Atom Learning 设计系统** | 容器「**右侧留 40px padding 给关闭按钮**」 | 内容让位是**横向**，MUST NOT 往下留一条带子 |
| **CSS3Shapes** | 「对弹窗这类布局，把按钮**锚在容器右上角**」 | 角落 = 业界共识 |
| **项目内**：`src/popup.tsx` 的 `data-popup-header` | 「**内容在左 + 一个 ghost 图标按钮在右**」的 `justify-between` 头部 | 本项目的设计语言，也是 FR-029「与工具栏弹窗**同款**」的落点 |

> ⚠️ **业界让位是「横向」不是「竖向」** —— 早先版本在按钮**下方**留了 26px 的
> 空白带 → 卡片顶部左侧空着一块，两个小图标孤零零飘在角落，与下面的密集正文
> **脱节**（这正是用户看到的「不协调」）。
> → 改成「**内容为按钮让出右侧**」（ServiceNow 的 `PopoverHeader` 模式：
>   第一行 = 标签在左 + 动作在右），**零空白带**。

**改法**：动作按钮**独占卡片顶部一行**（右对齐，与内容只差 2px），
**既不和时区同行，也没有死白带**：

```text
┌──────────────────────────────────┐
│ Time Lens                  [📌][✕] │  ← 头部行：标题 + 浮层级动作
│ ──────────────────────────────── │  ← 1px 内缩细线（分界「浮层级」与「行级」）
│ (UTC+08:00) Asia/Shanghai           │
│ 2024-01-08 16:00:00 +0800      [⧉] │  ← 复制与日期时间同行
│ (UTC-05:00) America/New_York        │
│ 2024-01-08 03:00:00 -0500      [⧉] │
└──────────────────────────────────┘
```

> ⚠️ **「给头部一个标题」的业界依据**（用户实测反馈：「加了横线也不够协调」
> → 诊断出根因是**顶部左侧空着一块**，只有右上有东西）：
> - **PatternFly Card**：「**Card actions can be placed in the card header even
>   without a `<CardTitle>`**」+ 官方示例「There are only actions in the card head」
> - **IBM Carbon `CardHeader`**：`actions?: ReactNode` —— 头部支持纯动作组
> - **SAP Fiori Card Header**：「header 的图标按钮用于宿主环境提供的动作：
>   **Refresh / Favorite / Bookmark**」→ 我们的「固定」正是 Favorite 类动作
> - **ServiceNow Horizon `CardHeader`**：「Actions (optional): ... displayed as
>   **iconic buttons**」
> - **Shopify Polaris**：「Actions in the header should represent the content of
>   **the whole card**」→ 「固定 / 关闭」作用于整个浮层 → 放**头部** ✓
>
> → 标题用**品牌名「Time Lens」**：与工具栏弹窗的头部**同款**（FR-029），
> 宽度固定（原始时间戳长度不可控），且每次双击都强化一次品牌识别（US1）。

> ⚠️ **分割线的业界依据**（用户提出「按钮下加一个横线怎么样，有人这么做吗」）：
> - **飞书开放平台设计规范**（气泡卡片）：「需要对操作区进行明确的分隔时，
>   建议使用**通栏分割线**」
> - **Nord Design System**：`nord-card-header` —— "heading + optional actions row;
>   **draws the header divider**"
> - **desyne Card**：`CardHeader separator` → **inset hairline**；`border-b` → 通栏
> - **silver-ui Toolbar**：`dividers={['bottom']}` → "hairline divider border"
> - **Supernova Popover**：header "**separated from the body by a divider**"
> - **Apple HIG**：「**优先用细线**（1 pt = 1px），以最大化内容空间」
>
> → 本轮采用**内缩**细线（与内容框对齐）：卡片里其它元素（文字、复制图标）
> 都对齐到内容框，线也对齐才协调；通栏线会让小卡片看起来被切成两个盒子。
> 代价：**卡片高 +5px**（137 → 143px）。

> ⭐ **检索还印证了本轮的两处版式决策**（Shopify Polaris「Card layout」）：
> - 「**Actions in the header should represent the content of the whole card.**」
>   「**Don't** place action in the header **unless it represents the entire card**.」
>   → 「固定 / 关闭」作用于**整个浮层** → 放**头部**（工具条行）✓
> - 「Place actions that affect **specific list items on the item itself**.」
>   → 「复制」作用于**某一行** → 放在**那一行上**（行内复制）✓
>
> → 本轮的三处版式（工具条行 / 细线 / 行内复制）**全部有业界依据**。

> ⚠️ **选型过程（三个方案都用真实产物渲染过对比）**：
>
> | 方案 | 做法 | 采纳？ |
> |------|------|--------|
> | **V1** | 绝对定位在右上角 + 第一行标签横向让位（Radix / Growthbook / Atom） | ❌ 按钮仍与第一行标签**同高** → 用户的第二条意见没解决 |
> | **V2** | 独占顶部一行、右对齐（ServiceNow `PopoverHeader`） | ✅ **采纳** |
> | **V3** | 右下角（AntD Card 底部 actions） | ❌ 违反 FR-028（用户在 Q8 定的「右上角」） |
>
> ⚠️ V1 其实是**业界最主流**的做法 —— 但它的前提是「弹窗第一行是**标题**」
> （Radix 示例的 popover 第一行是 `<h4>`）。本浮层的第一行是**时区数据**，
> 不是标题 → 按钮贴着它就会读成「这一行的控件」。

### ⚠️ 用户实测反馈 ②（补）：角落动作按钮 MUST 是**圆形**

Radix 官方示例的 `.PopoverClose { border-radius: 100% }` 与 Growthbook 的
`radius="full"` 都把角落动作按钮做成**圆形**；而**行内**的图标按钮
（复制）走圆角矩形（Maersk / Zendesk / PatternFly 的 inline icon button）。
→ 浮层照此办理：角落的「固定 / 关闭」**圆**，行内的「复制」**圆角矩形**。

### ⚠️ 用户实测反馈 ③：复制按钮应与日期时间同行

**反馈原文**：「复制按钮应该和日期时间在同一行」。

**改法**：复制图标从「行的最右端」挪到**该行日期时间的紧后面**（同一行）。
→ 「所见即所得」：用户一眼能看出复制的是**哪一行**。

> ✅ **业界佐证**：复制按钮「**紧跟在被复制的文本右边**」是主流做法 ——
> Twilio Labs（"putting the Copy button **to the right of the text** is more
> common"）、PatternFly（"placed **directly inline** with other text"）、
> Maersk DS（"when it sits **beside a value** people expect to copy"）、
> Zendesk Garden（"to the side of the item as an Icon button"）。
> UX StackExchange 的补充也解释了原理：**格式塔邻近原则** —— 离得近的东西
> 会被看成一组；反过来，固定在行尾一列虽然好找，但与内容的关联更弱。

> ⚠️ 顺带修了一个**文本保真**问题：改成 flex 行后，JSX 里的换行会被裁掉 →
> `textContent` 变成 `2024-01-08 16:00:00+0800`（少一个空格）→
> 与复制出来的文本不一致。已用 `{`${row.dateTimeText} `}` 显式保留尾随空格
> （flex 会裁掉尾随空白的**视觉**部分，但 `textContent` 保留）。

### ⚠️ 实测发现的缺陷 ②（阻断级）：页面的 CSP 会把浮层的样式整个挡掉

**症状**：在带 `Content-Security-Policy: default-src 'self'; style-src 'self'`
的页面（**GitHub / X / 银行等都有这种严格 CSP**）上，浮层**完全没有样式**。

**实测**（真实构建产物 + 真实内容脚本 + 隔离世界）：

| 注入方式 | 面板背景 | 圆角 | 阴影 |
|---------|---------|------|------|
| `<style>` 元素 | `rgba(0,0,0,0)`（**透明**） | `0px` | `none` |
| `adoptedStyleSheets` | `rgb(255,255,255)` | `10px` | 有 ✅ |

→ `<style>` 元素**被页面 CSP 挡掉了**（样式文本确实注入了 26,473 字节，但浏览器
**不应用**）→ 浮层在严格 CSP 的站点上是「一堆没样式的文字」。
→ 而 `new CSSStyleSheet()` + `replaceSync()` 构造出来的样式表**不是资源**，
**不受页面 CSP 约束** → 同样的页面下样式照常生效 ✅

**修复**：新增 `src/content/overlay/overlay-styles.ts` 的 `applyOverlayStyles()` ——
改用 `adoptedStyleSheets`（这也是 `contracts/overlay-ui.md` §5.2 已经写明的
那条要求，这里提前落地）。

> ⚠️ **教训**：内容脚本注入到**页面**里的任何东西都受**页面**的 CSP 管 ——
> 样式、图标、外部资源统统算。`content_scripts[].css` 是清单级投放（豁免），
> 而**运行时注入**的一律不免。

### ⚠️ 品牌图标 MUST 内联（页面的 CSP 挡掉一切「资源」）

浮层的图标有三条路，只有一条走得通：

| 方案 | 结果 |
|------|------|
| `<img src="chrome-extension://…">` | 要给清单加 `web_accessible_resources`（**清单改动**），且仍可能被页面的 `img-src` 挡掉 |
| `<img src="data:…">` | 被页面的 `img-src 'self'` 挡掉 |
| ✅ **内联的 SVG 标记** | **不是资源** → 不受 CSP 约束 |

→ 用 Plasmo 的 **`react:` 管线**（`react:../../../assets/icon.svg`）把 SVG 转成
React 组件 —— `plasmo.d.ts` 里**早就声明了**这个模块类型
（`declare module 'react:*.svg'`），是项目既有的约定。

> ⚠️ **附带修掉一个坑**：Parcel 的 SVGO 会**剥掉 `viewBox`**
> （§16.6 记录过）→ **内联**的 SVG 没有 `viewBox` 就**不缩放、只裁剪**
> （`<img>` 不受影响 —— 它是整张位图缩放）→ 组件 MUST 显式补
> `viewBox="0 0 1024 1024"`（画布尺寸取自组件自身的 `width`/`height`）。
> 单测里用**透传**的替身（`tests/stubs/react-svg.tsx`，刻意不补 `viewBox`）
> 来保证这条断言真的有效。

### ⚠️ 标题字级：14px 看不出层级 → 16px / 600（用户实测反馈）

**反馈原文**：「标题和内容对比不是特别明显，你再查一下」。

**根因**：正文的本地时间是 **14px / 400 / `--foreground`**（FR-052 硬性规定），
标题最初也是 **14px / 600 / `--foreground`** → **只差一档字重** → 在 14px 上
几乎看不出层级（shadcn 自己的层级表里，这种只差字重的组合只出现在
`Alert`（14px/500 vs 14px/400）与 `Toast`（14px/600 vs 14px + 透明度）上）。

**依据**：
- **Prisma Design System 的 shadcn 层级表**：`Card` 标题 24px/600 vs 描述
  14px/400、`Dialog` 标题 18px/600 vs 描述 14px/400 → 靠**尺寸 + 字重 + 颜色**
  三者叠加；只有 `Alert`/`Toast` 这种「同尺寸」的才只靠字重/透明度。
- **Keystone**：Title Medium = **16px**，Body Medium = 14px
- **飞书开放平台（气泡卡片）**：「正文统一 14px Regular；标题建议 14px Medium，
  **当气泡卡片内容复杂，需要强化标题时使用 16px Medium**」
- **Supernova Popover**：标题用 Body 档的 **Heavy (800)**，正文用 Detail 档 500
- **BlendIcons**：「**16px 文字配 20px 图标**」→ 标题定 16px 后，20px 的品牌图标
  正好合规（不必再加到 22px）

→ **采纳 16px / 600**：尺寸 + 字重两层拉开；图标维持 20px。
（主色标题被否 —— 弹窗里的品牌名是中性色 `text-foreground`，用主色会破坏
FR-029 的「同款」，且主色在本项目里是「主操作」的语义。）

### ⚠️ 分割线：加了又被去掉（用户实测反馈）

「加了横线也不够协调」→ 根因不是线，而是**顶部左侧空着一块**（头部只有右上有东西）。
→ 补上标题（`Time Lens`）与品牌图标后，**那条线显得多余** → 去掉。

> 业界本来有「头部下方一条发丝线」的成熟做法（Nord Card「draws the header
> divider」、desyne `CardHeader separator`、silver-ui `dividers={['bottom']}`、
> 飞书「通栏分割线」、Apple HIG「优先用细线」）—— 但那些都建立在
> **头部有标题**的前提上。补了标题之后，用户认为线是多余的 → 本轮去掉。

### 产物侧的硬证据

| # | 实测项 | 结果 | 依据 |
|---|--------|------|------|
| 1 | 清单 `content_scripts[].css` | **`[]`（空数组）** | ✅ 页面零注入 —— 普通 `import` 已被移除 |
| 2 | 产物里的 Plasmo CSUI 标记（`plasmo-overlay-` / `InlineCSUIContainer` / `plasmo-csui`） | **0 处** | ✅ 入口保持 `.ts` → 没有被自动包装进页面 DOM（FR-034 / D5） |
| 3 | 内容脚本产物（raw） | **886,246 B** | ⚠️ 计划投影 238 KB → **实测偏大**（见下） |
| 4 | 内容脚本产物（zip 内） | 190,827 B | ✅ |
| 5 | zip 总体积 | **770,760 B（1 MB 预算的 73.5%）** | ✅ SC-007（上限 1 MB） |
| 6 | 弹窗 bundle（raw） | 1,110,493 B（Phase 4 基线 1,108,737 B，**+1,756 B**） | ⚠️ **纯 minifier 改名噪声**：逐块对比显示差异**只有** React 内部的标识符改名（`I`→`C`、`dq`→`dN` …），**没有一行新逻辑**；`tabs/tokens` 同样 **+1,756 B**（同一个共享 chunk） |
| 7 | 权限画像 | `storage` + `http/https` —— **零变化** | ✅ FR-004 |
| 8 | 共享 Tailwind CSS（`tabs/batch.*.css`） | 26,641 → 26,873 B（+232 B） | ⚠️ 浮层的新任意值类名被**同一份** Tailwind 配置扫进去了（见下） |

> ⚠️ **内容脚本 886 KB 与计划投影的 238 KB 差得远** —— 实测拆解：
> `react-dom-client.production.js` 本体就是 **625,168 B**（未压缩），
> Parcel 打进产物后 **820,595 B**（含 react-dom 内部）→ **React 运行时占了
> 886 KB 里的 820 KB**，浮层自己的代码 + 内联的 Tailwind CSS 只占 ~26 KB。
> 计划里那个「238 KB」的投影**低估了 React 19 的体积**。
> 压缩后（zip 内）只占 **190 KB** → zip 总体积 73.5%，**预算内**。
>
> ⚠️ **共享 Tailwind 配置的代价**（`plan.md` 的「显式非目标」里推迟的那条）：
> 浮层的新类名会被**弹窗**的那份 CSS 一起扫进去（+232 B），
> 弹窗也会扫到浮层的类名。两边都只是几百字节 —— 收益（省一份 Tailwind 配置）
> 不足以抵消脆弱性，**维持推迟**。

---

## D6-c. 浮层版式重做（2026-12-29 · 用户提供改版稿）

### 触发

用户实测反馈：「当前点击时间戳后的弹窗样式**还是很别扭**，查看业界设计最佳实践，
重新设计样式」。随后用户提供了改版稿
「TimeLens 悬浮卡片改版对比预览 (Before vs After).html」—— 本轮**按那份稿子落地**。

### 现状的四个问题（改版稿的批注，与我自己的诊断一致）

| # | 问题 | 现象 |
|---|------|------|
| 1 | 复制按钮**错位** | 紧跟文本 → 每行长度不同 → 图标逐行错开，扫视与点击热区分散 |
| 2 | **缺少行间分割线** | 只靠空白堆叠 → 行数增多时容易串行 |
| 3 | **数值未等宽对齐** | 缺 `tabular-nums` 与明确字重对比 → 视觉层次偏弱 |
| 4 | **交互提示弱** | 头部无拖拽抓手暗示；固定状态缺轻量品牌色反馈 |

### 落地的十处改动

见 `contracts/overlay-ui.md` §3 与 `../preview/README.md`（含真实构建产物的对照图）。
要点：**头部降级 / 数值升级**（标题 16→12px、数值 14→13.5px/600）、
**发丝线分行**、**右侧 28px 固定复制轨道**、**拖拽抓手**、
**图标按钮统一圆角矩形**、**淡蓝头部底 + 品牌淡色边框**、
**双层阴影**、**复制成功绿反馈**。

> ⚠️ 2026-12-30 追加：头部**不再有「Pinned」文字标签**，固定按钮的图标改成
> **空心 → 实心**（见 `contracts/overlay-ui.md` §3.2 / §4.1）。

### ⚠️ 四处「与改版稿的偏离」（实测裁决 + 用户拍板）

| 项 | 改版稿 | 实现 | 依据 |
|----|--------|------|------|
| **头部品牌图标** | 18px 简化徽章（主色方块 + 白色时钟） | **去掉** | **用户审阅后拍板**：品牌已由扩展栏图标与标题文字承担，头部再放图形是重复；即便是简化徽章，它仍是头部最抢眼的元素却不含信息（§3.1） |
| **「Pinned」文字标签** | 标题旁一枚状态标签 | **去掉** | **用户 2026-12-30 拍板**：状态由固定按钮自己表达（图标空心/实心 + 激活底 + `aria-pressed`），同一件事不说两遍；标签还把主色压淡蓝底（≈3.3:1，达不到 AA） |
| **数值的字重** | 600（半粗） | **常规（400）** | **用户拍板**：层级靠**字号 + 颜色**就够（标签 11px 淡色 vs 数值 13.5px 常规色），加粗会让整行「很重」，也把字重这一层差异吃掉 |
| 复制按钮位置 | 右侧固定轨道 | 同 | ✅ 无偏离（这一条是改版稿的核心） |
| 拖拽热区 | 只挂头部 | **整张卡** | 改热区会改行为 → 违反 FR-032；抓手只作视觉提示 |

> ⚠️ **「圆角矩形」推翻了上一轮的「角落按钮 MUST 圆形」** —— 那条依据
> （Radix 示例的 `.PopoverClose{border-radius:100%}`、Growthbook 的
> `radius="full"`）讲的是**弹层角落的关闭件**；shadcn / Radix Themes /
> Carbon 的**图标按钮**档位都是圆角矩形。头部动作属于后者。

### ⚠️ 拖拽行为**零变化**（FR-032）

改版稿把拖拽**只**挂在头部（`.tl-header`）。本轮**没有照搬** ——
浮层的可拖区域仍是**整张卡**（`popup-drag.ts` 挂在面板上）。
理由：改成「只有头部能拖」会改变拖拽行为 → 违反 FR-032 与章程的「弹窗行为
MUST 支持拖动」。抓手图标因此只是**视觉提示**（`aria-hidden`）。

### 新增令牌（浮层专用）

`--overlay-tint-header / soft / border / hairline`、`--overlay-success /
success-soft`、`--overlay-shadow`（浅深两档）。

- ⚠️ 为什么**不**复用 `--accent`：它是**中性灰**（`0 0% 96.1%`）→ 头部若是灰的，
  整张卡会「沉」下去；品牌色的淡蓝才能把头部与正文分开。
- ⚠️ 为什么**不**进 `tailwind.config.js`：那份配置是**弹窗与浮层共用**的 →
  在那里加主题色会同时撑大弹窗的 CSS 体积（§16.8 已记过这个代价）。
  浮层专用的颜色 MUST 留在浮层自己的令牌里。
- ⚠️ 主色那层投影 MUST 走 `hsl(var(--primary) / …)` —— MUST NOT 写死 `#0A84FF`。

### 验证

| # | 项 | 结果 |
|---|----|------|
| 1 | 清单 `content_scripts[].css` | **`[]`** —— 页面零注入 ✅ |
| 2 | 内容脚本里的浮层 CSS | 28,656 B（改版前 26,473 B，+2,183 B） |
| 3 | `plasmo build` | 通过；任意值类名（`bg-[hsl(var(--overlay-tint-header))]` 等）全部正确产出 ✅ |
| 4 | 真实 DOM × 真实构建 CSS 的截图 | 与改版稿一致 ✅（`../preview/after/`） |
| 5 | 单测 / lint / typecheck | 647 passed / 0 warning / 0 error ✅ |

> ⚠️ **`shadow` 与 `shadow-[var(--overlay-shadow)]` 会同时留在类名里** ——
> `tailwind-merge` 不认为它们同组 → 两者都在 DOM 上。
> 实测产物里 `.shadow-[var(--overlay-shadow)]` **排在 `.shadow` 之后**
> → 同特异性下后者生效 ✅（Tailwind 对同名工具类的任意值排序规则）。


---

## D6-d. 真扩展实测（2026-12-30）——「无头 Chrome 加载不了扩展」这条限制**是错的**

> ⚠️ **更正一条早期记录**：本轮之前记过「无头 Chrome 无法加载已解压的扩展
> （`--load-extension` 无效）→ 只能靠 HTTP 替身」。**实测不成立**：
> Chrome 137+ 移除了 `--load-extension` 这条命令行开关，但**保留了 CDP 的
> `Extensions.loadUnpacked`** —— 加上 `--enable-unsafe-extension-debugging`
> 就能把**真实构建产物**装进无头 Chrome。

```bash
# ① 起一个带调试开关的 Chrome
Chrome --headless=new --enable-unsafe-extension-debugging --remote-debugging-port=…
// ② 连 browser target（不是 page target）
{"method": "Extensions.loadUnpacked", "params": {"path": "<build/chrome-mv3-prod>"}}
# → {"id": "giojloncjpjnbpcfnilpamdigddgalfl"}
```

→ 好处：截图、浮层交互、内容脚本注入**全部可以在真扩展里测**（内容脚本会
**自动注入**普通页面，不���要任何 `chrome.*` 替身）。

| # | 实测项 | 结果 |
|---|--------|------|
| 1 | 扩展加载 | ✅ `Extensions.loadUnpacked` 返回扩展 ID，service worker 起来了 |
| 2 | 内容脚本**自动注入**普通页面 | ✅ 双击时间戳 → 浮层出现（`timelens-root-1`） |
| 3 | 影子根模式 | ✅ **closed**（页面侧 `host.shadowRoot === null`） |
| 4 | **双击 → 浮层出现**（SC-020） | ✅ **11.1 ms**（另两次 18.8 / 21.7 ms）—— 预算 ≤100 ms，余量 ~4.6× |
| 5 | **5 个已固定浮层并存**（US4） | ✅ hosts 1→2→3→4→5；每个浮层的图钉**实心**（固定态） |
| 6 | **内存**（5 个已固定浮层） | ✅ JS 堆 3.91 → 5.47 MB（**+1.56 MB**）—— 预算 ≤20 MB，余量 ~12× |
| 7 | 内容脚本**启动**成本 | ⚠️ 页面 `ScriptDuration`：加载扩展前 0 ms → 后 **40 ms**（React 运行时是 `import` 即打包 → 页面加载时就解析） |
| 8 | **键盘可达性**（closed 影子根里的按钮） | ✅ **Tab 能走到**（Tab #1~#3 依次落在固定 / 关闭 / 复制上）→ 键盘用户可用 |

> ⚠️ **一个曾经误判的「缺陷」**：第一次测键盘可达性时，Tab **怎么都到不了**
> 浮层里的按钮 → 看起来像「closed 影子根把按钮挡在键盘顺序之外」的严重
> 无障碍缺陷。**真因是测量方法**：浮层的自动消失时长是 **5 秒**，而脚本在
> 第 4 秒才开始按 Tab —— 浮层刚好消失，Tab 自然到不了。
> 受控对照实验（普通按钮 / open 影子根 / closed 影子根 / 我们的宿主样式）证明
> **Chrome 会把 closed 影子根的内容纳入 Tab 顺序** ✓，
> 我们的宿主样式（`all: initial` + `position: fixed`）也不影响 ✓。
> → **无障碍没问题**；但这提醒：**任何依赖「浮层还在」的测量都得先把
> 自动消失时长调长**（把 `settings.autoDismissMs` 写进扩展存储，且要在
> 内容脚本**加载前**写 —— 它在启动时就读一次配置）。

---

## D7. 多浮层：固定集合 + 至多一个临时浮层

> ⚠️ **2026-12-29 实测落地后的修正**：数据模型从「`pinned[]` + `temp` 两个容器」
> 改成「**一份 `OverlayInstance[]`** + 每实例的 `state.pinned` 标志」
> （理由见下方「⚠️ 为什么改用一份列表」）。本节其余部分不变。

### 数据模型（Q12–Q15）

```ts
/** 当前页面上**全部**的浮层 —— 「已固定 / 未固定」是派生视图。 */
const instances: OverlayInstance[] = [];
// 每个实例：state: { pinned: boolean; pinnedAt: number | null; notice: string | null }
```

| 事件 | 行为 |
|------|------|
| 双击新时间戳 | 销毁**全部未固定**的浮层 → 新建一个未固定的；**已固定的一个都不动** |
| 点「固定」 | 标记已固定（记 `pinnedAt`）；若已固定数 > 5 → 移除 `pinnedAt` 最早的并给可见提示 |
| 点「取消固定」 | **只改它自己**；重新计满一个完整的自动消失时长（不恢复剩余时间） |
| 点「关闭」 | 移除对应的那一个 |
| 站点被关停 / 扩展被禁用 | 销毁**全部** |
| 时区列表变化 | 刷新**全部**已打开浮层（格式仍按「创建时定格」） |

#### ⚠️ 为什么改用「一份列表」而不是「`pinned[]` + `temp`」

原画法里「取消固定 → 变回 `temp`」。但页面上**可能**同时存在另一个临时浮层 ——
把它塞进同一个 `temp` 槽位，就等于**顶掉了另一个浮层**，违反 **FR-043**
（「一个浮层的取消固定 MUST NOT 影响其它浮层」）。

→ 改为一份列表 + `pinned` 标志：「已固定」与「未固定」都是**派生视图**，
  两个约束就都满足了。代价：页面上**可能**同时有两个未固定的浮层
  （一个临时 + 一个刚被取消固定的）—— 这是 FR-043 的必然结果；
  它们本来就只活 `autoDismissMs` 秒，且下一次双击会一起顶掉。

### 共享资源（FR-046 / SC-024）

现状是「每个浮层各起一份」。多浮层下会线性膨胀 → MUST 共享：

| 资源 | 现状 | 改为 |
|------|------|------|
| `MutationObserver(document.body)` | 每浮层 2 个（body + root） | **1 份全局**，回调只置 dirty 标志，由调度器逐个判定 |
| rAF 循环 | 每浮层 1 个 | **1 个全局**循环，遍历所有浮层做判定 |
| 样式字符串 | 每浮层一份（同一字符串，但每个影子根各存一份） | 用**同一个 `CSSStyleSheet`**（`adoptedStyleSheets`）或共享字符串引用 |
| 宿主 `id` | 写死 `timelens-root` | **唯一化**：`timelens-root-<n>`（FR-042） |
| 自动消失计时器 | 每浮层 1 个 | **保持每浮层 1 个** —— FR-043 要求计时器**独立** |

#### 落点（2026-12-29 实测）

| 资源 | 落点 |
|------|------|
| 集合模型 | **新文件** `src/content/overlay-manager.ts`（纯逻辑，可独立测试） |
| observer / rAF | `src/content/auto-dismiss.ts` —— `startAutoDismiss()` 变成**共享控制器**，`add()` 拿句柄（`setPinned` / `dispose`） |
| 样式 | `src/content/overlay/overlay-styles.ts` —— 模块级缓存 `CSSStyleSheet`，所有影子根采用**同一个对象** |
| 事件排除 | `src/content/detector.ts` —— `getPopupHosts: () => HTMLElement[]` |

#### 「扩展被禁用」怎么发现（FR-044 的另一半）

Chrome 在扩展被**禁用 / 重载**时会让内容脚本的上下文**失效**
（`chrome.runtime.id` 变成 `undefined`），但**不会**清理它造出来的 DOM
→ 那些浮层会变成留在别人页面上的孤儿。

- ❌ **否决**：`chrome.runtime.connect()` 长连接 —— 每个开着扩展的标签页都会
  拉住 service worker 不让它休眠（电池 / 内存代价太大）。
- ✅ **采用**：**懒探测** —— 共享的 rAF 循环**只在有浮层存活时运行**，
  正好是探测的时机（页面空闲时不做任何检查）。
  判定：`启动时记下的 id` 存在、而**现在**变成 `undefined` → 上下文失效 →
  销毁**全部**浮层。
  ⚠️ 启动时**本来就没有 id** 的上下文（测试替身）MUST NOT 被判定为失效。

### 溢出提示（FR-047）

第 6 个固定时移除最早的那个，并 MUST 给**可见提示**（MUST NOT 静默移除）。
**落点（已实现）**：渲染在**刚被固定的那个浮层**里 ——
`<div data-slot="overlay-notice" role="status">`，文案
`Pinned limit reached — the oldest pinned overlay was removed.`，6 秒后自动收起。

### 备选与否决理由

| 备选 | 否决理由 |
|------|---------|
| 固定上限写进 `chrome.storage` | FR-048：固定的是「这一次查看」，跨页面继承是错的语义 |
| 为避免重叠自动错开位置 | Q14：浮层紧贴它对应的文本是**空间线索**；挪位等于扔掉线索 |
| 加「关闭全部」批量入口 | Q15 已否决：每个浮层上只显示「关我自己的」语义最简单 |
| 上限不设 | Q13：用户误操作能把页面糊死；5 与「最多 4 个时区」量级一致 |
| `pinned[]` + `temp` 两个容器 | 与 FR-043 冲突（取消固定会顶掉另一个浮层）→ 改为一份列表 |
| 长连接探活（`runtime.connect`） | 拉住 service worker 不让它休眠 → 电池 / 内存代价太大 |

---

## D8. JSON 入口与提取页

> ⚠️ **勘误（2026-12-30 · 用户拍板，Phase 8.5）** —— 下面「入口」一节的
> **形态**已被推翻：**入口不再是一个直接开页面的按钮，而是一个代表扩展的
> 下拉菜单**。
>
> | 项 | 原（已作废） | 现 |
> |----|-------------|-----|
> | 图标 | lucide `Braces`（JSON / 花括号意象） | lucide **`Blocks`**（一组可插拔的模块 = 插件） |
> | 名称 | `JSON` | **`Extensions`**（菜单项才叫 `JSON Timestamp Converter`） |
> | 点击行为 | 直接 `chrome.tabs.create` | 点开**下拉菜单**（`Popover` + `role="menu"`），菜单项才开页面 |
> | 新标签页位置 | 窗口末尾 | **当前标签页的右边**（`index` = 当前活动标签页下标 + 1） |
>
> **为什么用 `Popover` 而不是 Radix `DropdownMenu`**：`DropdownMenu` 与
> `Dialog` / `Select` 一样**强制包 `RemoveScroll`** → 往 `body` 注入
> `overflow:hidden !important` → 冻结滚动、改写文档宽度（约束 31 / 32 记录过的
> 真实故障）。`Popover` 默认 `modal={false}` → **不改 `body`**，且仓库**已有**
> 这个依赖 → **零新依赖**（原则十一 / 原则四）。
>
> **为什么 `chrome.tabs.query` 不需要新权限**：`tabs` 权限只管 `url` / `title` /
> `favIconUrl` 这些敏感字段，`index` 不在其列 → **权限画像不变**。

### 入口（FR-051 / FR-052）—— ⚠️ 以下形态已被上面的勘误推翻，历史正文保留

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

`src/lib/json-extract.ts`（原 `src/lib/jmespath-batch.ts`）的**引擎逻辑零改动**；
粘贴 / 表达式 / 执行 / 分页（200 条一页）/ 跳过计数 / 错误内联提示 MUST 与改动前一致。

> **可机器证明**：去掉注释 + 把导出符号名反向改回去之后，新旧两份源码**逐字相同**。

### 改名（FR-053 / FR-058）

- `tabs/batch.tsx` → `tabs/json.tsx`；`src/shared/batch-page.ts` → `src/shared/json-page.ts`；
  `BATCH_PAGE_PATH` → `JSON_PAGE_PATH = 'tabs/json.html'`；
  `openBatchPage()` → `openJsonPage()`。
- `src/lib/jmespath-batch.ts` → `src/lib/json-extract.ts`；
  `BatchOutcome` / `BatchExtraction` / `BatchError` / `BatchErrorKind` / `runBatchConversion()`
  → `ExtractOutcome` / `ExtractResult` / `ExtractError` / `ExtractErrorKind` / `runJsonExtraction()`；
  单测与样例集同步改名。
- 全项目不再出现「Batch conversion / 批量转换」（SC-027）。

> **为什么引擎也改名**（用户 2026-12-29 拍板）：
> 原计划里 T052「引擎零改动」与 T053「措辞零命中」在同一文件上**直接冲突**。
> 取「全部改名」后，**行为零回归**仍然成立（逻辑逐字未动），
> 而「措辞 / 文件名零命中」这条硬约束得以成立。
> 章程**无需修订** —— 它约束的是「MUST NOT 支持 JMESPath 之外的 JSON 查询语言」，
> 与改名无关（Q16 的裁决不变）。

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
| zip（`build/chrome-mv3-prod.zip`） | 591,293 B | **859,885 B（+268,592 B）** | ✅ 占 1 MB 预算 **82.0%**（SC-007 上限 1 MB）；⚠️ 增量超过「≤ +100 KB」的**计划期投影**（硬门禁是 1 MB，余量 ~188 KB）—— 构成见 quickstart §6 偏差 ① |
| 产物 `popup.js`（raw） | 1,107,917 B | **1,114,372 B（+6,455 B）** | ⚠️ 超过「MUST NOT 变大」的**体积护栏**：+2,576 B 是 Phase 4 品牌改动（其中 **+1,756 B 是 minifier 标识符改名噪声** —— 逐块对比只有 React 内部的 `I`→`C` / `dq`→`dN` 之类改名，**零新逻辑**；`tabs/tokens` 同样 +1,756 B = 同一个共享 chunk）；+820 B 是 US1 的标题图标；余下 ~3.9 KB 是 Phase 8 的 JSON 提取页与 Extensions 菜单 —— 全部对应**新增的用户可见功能** |
| 内容脚本 `timelens.*.js`（raw） | 57,035 B | **897,506 B（+840,471 B）** | ⚠️ Phase 5 引入 React 运行时 —— 计划投影 ≈238 KB **低估了 React 19 的体积**（`react-dom-client.production.js` 本体 625,168 B）。**压缩后只占 190,827 B** → 仍在 1 MB 预算内（详见 D6-b 与 quickstart §6 偏差 ②） |
| 清单 `content_scripts[].css` | `["timelens.bd1d8662.css"]` | **`[]`（空数组）** | ✅ 页面零注入 —— 普通 `import` 已移除，只保留 `data-text:`（O8 / O9） |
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