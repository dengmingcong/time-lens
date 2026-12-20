/**
 * 构建后处理 —— 清理清单里指向**不存在文件**的 `web_accessible_resources` 条目。
 *
 * ## 为什么需要它
 *
 * Plasmo 的清单打包器（`@plasmohq/parcel-packager`）在打包 manifest 时，会把内容脚本
 * 关联的 CSS bundle 追加进 `web_accessible_resources`，用的是 bundle **打包前**的
 * 内容哈希；而最终落到磁盘上的文件名是**打包后**重新计算的哈希。两者不一致 →
 * 清单里留下一条指向不存在文件的记录：
 *
 * ```text
 * "web_accessible_resources": [{ "matches": [...], "resources": ["timelens.1de93213.css"] }]
 * ```
 *
 * 而磁盘上的实际文件是 `timelens.bd1d8662.css`（`content_scripts[].css` 指向它 ✓）。
 *
 * Chrome 装载扩展时**不会**因此报错（已实测：`disable_reasons` / `manifest_errors` 均为空），
 * 但它是一条**悬空引用** —— 上架审核与后续排查都会把它当成噪声。本脚本把它删掉。
 *
 * ## 行为
 *
 * - 只删除**确实不存在**的条目；存在的条目原样保留。
 * - 找不到清单 / 清单里没有 `web_accessible_resources` / 没有任何改动 → 原样退出。
 * - **永不抛错**：后处理失败 MUST NOT 让构建失败（退出码恒为 0）。
 */

import { readFile, writeFile, stat, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

/** 产物目录（Plasmo 默认 `build/<browser>-mv<version>-<mode>`）。 */
const BUILD_ROOT = resolve(process.cwd(), 'build');

/** 判断路径是否存在且是文件。 */
async function isFile(path) {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

/** 清理单个清单文件。 */
async function cleanManifest(manifestPath) {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const entries = manifest.web_accessible_resources;

  if (!Array.isArray(entries) || entries.length === 0) {
    return false;
  }

  const base = dirname(manifestPath);
  let changed = false;

  const cleaned = [];
  for (const entry of entries) {
    const resources = Array.isArray(entry?.resources) ? entry.resources : [];
    const kept = [];

    for (const resource of resources) {
      // 只处理相对路径的普通文件（URL / 绝对路径原样保留）
      if (
        typeof resource === 'string' &&
        !/^[a-z]+:/i.test(resource) &&
        !resource.startsWith('/')
      ) {
        if (await isFile(join(base, resource))) {
          kept.push(resource);
        } else {
          changed = true;
          console.warn(`[TimeLens] Removed a dangling web_accessible_resource: ${resource}`);
          continue;
        }
      } else {
        kept.push(resource);
      }
    }

    if (kept.length > 0) {
      cleaned.push({ ...entry, resources: kept });
    } else if (resources.length > 0) {
      changed = true;
    }
  }

  if (!changed) {
    return false;
  }

  if (cleaned.length > 0) {
    manifest.web_accessible_resources = cleaned;
  } else {
    delete manifest.web_accessible_resources;
  }

  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return true;
}

async function main() {
  let entries;
  try {
    entries = await readdir(BUILD_ROOT, { withFileTypes: true });
  } catch {
    return; // 产物目录不存在 → 无事可做
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }
    const manifestPath = join(BUILD_ROOT, entry.name, 'manifest.json');
    if (!(await isFile(manifestPath))) {
      continue;
    }
    try {
      await cleanManifest(manifestPath);
    } catch (error) {
      // 后处理失败 MUST NOT 让构建失败
      console.warn('[TimeLens] Post-build manifest cleanup failed', error);
    }
  }
}

await main();
