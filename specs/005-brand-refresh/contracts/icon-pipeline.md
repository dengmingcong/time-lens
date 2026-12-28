# 契约：图标资产与派生管线

**版本**：005 · **日期**：2026-12-27 · **规格**：[../spec.md](../spec.md)

> 本契约定义**图标资产**的唯一真相源、派生流程与产物命名。
> 它**扩展**（不取代）`specs/004-plasmo-ui-rebuild/contracts/manifest-permissions.md`。

---

## §1 资产拓扑

```text
assets/icon.svg                 ← 唯一真相源（★ 入库）
        │
        │  构建期派生（scripts/derive-icon.mjs，sharp 光栅化）
        │  触发：predev / prebuild（自动，MUST NOT 需人工跑一步）
        │  失败：非零退出码 → 中断构建（MUST NOT 静默沿用旧产物）
        ▼
assets/icon.png                 ← 派生产物（512×512，PNG，带 alpha）
                                （✗ 不入库 —— .gitignore）
        │
        │  Plasmo 扫描 assets/*.png 并自动缩放
        ▼
build/chrome-mv3-prod/
├── icon16.plasmo.<hash>.png
├── icon32.plasmo.<hash>.png
├── icon48.plasmo.<hash>.png
├── icon64.plasmo.<hash>.png
└── icon128.plasmo.<hash>.png   ← manifest.icons + action.default_icon
```

**实测事实**

- Chrome **不接受 SVG 作为清单图标**（官方：「WebP and SVG files are not supported」）。
- Plasmo 0.90.5 **只扫描 `assets/*.png`**；**原始 PNG 不会被拷进产物**
  → 源 PNG 的体积**不影响包体**。
- 实测把 512×512（32,290 B）的派生位图放进 `assets/` 后，
  zip 从 **591,293 B → 597,499 B（+6,206 B）**。

---

## §2 矢量源

| 属性 | 值 |
|------|-----|
| 路径 | `assets/icon.svg` |
| `viewBox` | `0 0 1024 1024` |
| 透明角 | 四角完全透明（只有一枚浅冰蓝圆角方底） |
| 渐变起点色 | `#0077FF` → 主色 `#0A84FF` 正落在该渐变带内，**天然同源** |
| `<title>` | `TimeLens Icon (Light)` |

**MUST NOT** 为深色模式另做一份图形资源 —— 靠透明角与尺寸解决。

---

## §3 派生流程

### 3.1 脚本契约

```text
输入：assets/icon.svg
输出：assets/icon.png（512×512，PNG，带 alpha）
行为：
  - MUST 在开发启动与构建之前自动发生（predev / prebuild）
  - MUST 失败即失败（非零退出码），MUST NOT 静默跳过
  - MUST NOT 静默沿用上一轮的旧产物
  - MUST 可重复执行（幂等）
```

### 3.2 依赖

| 依赖 | 版本 | 性质 |
|------|------|------|
| `sharp` | **0.33.5**（与 plasmo 锁定的版本一致） | **构建期 devDependency**；**不进扩展运行时** |

> ⚠️ `sharp` 目前只是 **plasmo 的传递依赖** —— pnpm 的严格 node_modules 隔离使
> 项目根**解析不到**它（实测 `import('sharp')` → `ERR_MODULE_NOT_FOUND`）。
> **必须**把它加进 `devDependencies`。
> `package.json` 的 `pnpm.onlyBuiltDependencies` **已含 `sharp`** → 安装无需新的构建批准。

### 3.3 实测：光栅化可用

| 尺寸 | 产物字节 | 尺寸校验 | alpha |
|------|---------|---------|-------|
| 128 | 5,824 | 128×128 ✅ | ✅ |
| 48 | 1,825 | 48×48 ✅ | ✅ |
| 32 | 1,080 | 32×32 ✅ | ✅ |
| 16 | 489 | 16×16 ✅ | ✅ |

---

## §4 标题旁的品牌图标

| 属性 | 值 | 理由 |
|------|-----|------|
| 来源 | **直接引用 `assets/icon.svg`**（MUST NOT 用派生位图） | 矢量才能任意尺寸清晰（FR-005） |
| 渲染尺寸 | **20px** | 16px 下放大镜环 + 时针糊成一团 |
| 容器 | 替换现有 lucide `Clock`（`text-muted-foreground`） | 品牌在弹窗内与工具栏里连续 |
| 深色模式 | MUST NOT 加滤镜 | 深浅滤镜会破坏蓝青渐变 |

---

## §5 版本库与产物的一致性

| # | 规则 | 依据 |
|---|------|------|
| I1 | 仓库 MUST 只提交 `assets/icon.svg` 一份图标资产 | FR-002 / SC-009 |
| I2 | `assets/icon.png` MUST NOT 入库（加进 `.gitignore`） | FR-002 |
| I3 | 产物中 MUST NOT 残留旧图标（换图后 MUST NOT 有旧图以别的名字继续被打包） | 边界情况 |
| I4 | 清单图标、商店条目图标、扩展栏图标 MUST 是同一张图 | SC-001 |
| I5 | 删掉 `assets/icon.png` 后重新构建 MUST 成功且图标与矢量源一致 | SC-011 |

---

## §6 验收

| # | 验收项 | 方法 |
|---|--------|------|
| A1 | `git ls-files assets` 只返回 `assets/icon.svg` | 命令行 |
| A2 | `rm assets/icon.png && pnpm build` → 构建成功，产物图标与矢量源一致 | 脚本 + 目视 |
| A3 | 派生脚本**故意失败**（损坏 SVG）→ `pnpm build` **非零退出** | 负向测试 |
| A4 | `manifest.icons` 的 5 档 PNG 都存在且尺寸正确 | 读 manifest + 取 metadata |
| A5 | 扩展栏 / 商店条目 / 产物三处图标一致 | 目视 + SC-001 |
