/**
 * 打包 Chrome Web Store 上传用的 ZIP。
 *
 * 契约（contracts/manifest.md §7）：
 * - `dist/` 即扩展包根，ZIP 内 MUST NOT 套一层目录
 * - `manifest.json` MUST 位于 ZIP 根目录
 * - 工具用 archiver（纯 JS、跨平台、可精确控制 manifest 位置）
 *
 * 注意：archiver 8.x 是**类式** API（`new ZipArchive({...})`），
 * 不是 7.x 的 `archiver('zip', {...})` 工厂函数，也没有 default 导出。
 */
import { createWriteStream } from 'node:fs';
import { readFile, rm, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ZipArchive } from 'archiver';

const root = fileURLToPath(new URL('..', import.meta.url));
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

const distDir = fileURLToPath(new URL('../dist', import.meta.url));
const outFile = `${root}timelens-${pkg.version}.zip`;

await rm(outFile, { force: true });

const output = createWriteStream(outFile);
const archive = new ZipArchive({ zlib: { level: 9 } });

const done = new Promise((resolve, reject) => {
  output.on('close', resolve);
  output.on('error', reject);
  archive.on('error', reject);
});

archive.pipe(output);
archive.directory(distDir, false);
archive.finalize();
await done;

const { size } = await stat(outFile);
console.log(`打包完成：timelens-${pkg.version}.zip（${(size / 1024).toFixed(1)} KB）`);
