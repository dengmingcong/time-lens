/**
 * 图标派生 —— 把**矢量源**光栅化成 Plasmo 需要的基础位图。
 *
 * ## 为什么需要它
 *
 * Chrome **不接受 SVG 作为清单图标**（官方文档：「WebP and SVG files are not
 * supported」），Plasmo 也**只扫描 `assets/*.png`** 作基础图标。因此扩展图标
 * MUST 是位图。
 *
 * 但位图一旦入库，就会与矢量源**各自漂移** —— 改了 SVG 忘了重新导出位图，
 * 产物里的图标就悄悄与源文件脱节了，而这种错往往到上架才发现。
 *
 * → **矢量源是唯一真相源**，位图是**构建期派生产物**：
 *
 * ```text
 * assets/icon.svg   ← 唯一真相源（★ 入库）
 *         │  scripts/derive-icon.mjs（sharp 光栅化，predev / prebuild 自动触发）
 *         ▼
 * assets/icon.png   ← 派生产物（✗ 不入库，.gitignore）
 *         │  Plasmo 扫描 assets/*.png 并自动缩放出 16 / 32 / 48 / 64 / 128
 *         ▼
 * build/…/gen-assets/icon*.png   ← 清单里的 icons + action.default_icon
 * ```
 *
 * ## 行为
 *
 * - 输入 `assets/icon.svg` → 输出 `assets/icon.png`（默认 **512×512**，PNG，带 alpha）。
 * - **失败即失败**：非零退出码中断流程；MUST NOT 静默跳过，也 MUST NOT 沿用
 *   上一轮的旧产物（失败时把旧产物一并删掉）。
 * - **幂等**：重复执行产出同样的字节。
 * - 可选参数：`node scripts/derive-icon.mjs 256` → 派生 256×256。
 *
 * 触发：`predev` / `prebuild`（见 `package.json`）→ 开发启动与构建**自动**发生，
 * MUST NOT 需要人工额外跑一步。
 */

import { readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import sharp from 'sharp';

/** 矢量源 —— 全项目唯一的图标真相源（入库）。 */
const SOURCE = 'assets/icon.svg';

/** 派生产物 —— Plasmo 扫描的基础图标（不入库）。 */
const OUTPUT = 'assets/icon.png';

/** 默认派生尺寸。Plasmo 会再把它缩放到 16 / 32 / 48 / 64 / 128。 */
const DEFAULT_SIZE = 512;

/** 解析可选的尺寸参数。 */
function parseSize(raw) {
  if (raw === undefined) {
    return DEFAULT_SIZE;
  }

  const size = Number.parseInt(raw, 10);
  if (!Number.isInteger(size) || size <= 0) {
    throw new Error(`Invalid size argument: ${raw}`);
  }

  return size;
}

async function main() {
  const sourcePath = resolve(process.cwd(), SOURCE);
  const outputPath = resolve(process.cwd(), OUTPUT);

  if (!existsSync(sourcePath)) {
    console.error(`[TimeLens] Icon derivation failed: vector source is missing (${SOURCE}).`);
    process.exitCode = 1;
    return;
  }

  try {
    const size = parseSize(process.argv[2]);
    const svg = await readFile(sourcePath);

    // 整块在内存里光栅化 —— 格式由 `.png()` 显式指定，不依赖输出路径的扩展名。
    const buffer = await sharp(svg)
      .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png({ compressionLevel: 9 })
      .toBuffer();

    await writeFile(outputPath, buffer);
    console.log(`[TimeLens] Derived ${OUTPUT} from ${SOURCE} (${size}x${size}).`);
  } catch (error) {
    // 失败即失败 —— MUST NOT 静默沿用上一轮的旧产物：
    // 删掉旧位图，让「构建产物里的图标与矢量源悄悄脱节」这件事**不可能**发生。
    await rm(outputPath, { force: true });
    console.error(`[TimeLens] Icon derivation failed: ${error.message}`);
    process.exitCode = 1;
  }
}

await main();
