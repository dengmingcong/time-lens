/**
 * 三次独立构建（见 contracts/manifest.md §5「产物路径契约」）。
 *
 *   pnpm build:sw      → dist/src/background/service-worker.js  （ESM，manifest background.service_worker）
 *   pnpm build:content → dist/content.js + dist/content.css     （IIFE，动态注册 js/css）
 *   pnpm build:pages   → dist/src/popup/index.html
 *                        dist/src/options/index.html              （React，manifest action/options_ui）
 *                        dist/src/batch/index.html                （React，v0.2.0 批量转换页）
 *
 * 约束：
 * - 清单直接引用的路径 MUST 不含 hash（entryFileNames / assetFileNames 均显式指定）
 * - 内容脚本 MUST 为单个 IIFE 文件，MUST NOT 产生 import / export 语句
 * - dist/ MUST NOT 包含 sourcemap
 * - 仅首次构建清空 dist/，后续构建叠加产物
 */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const TARGET = 'es2022';

export default defineConfig(({ mode }) => {
  if (mode === 'sw') {
    return {
      publicDir: 'public',
      build: {
        outDir: 'dist',
        emptyOutDir: true,
        target: TARGET,
        sourcemap: false,
        rollupOptions: {
          input: 'src/background/service-worker.ts',
          output: {
            format: 'es',
            entryFileNames: 'src/background/service-worker.js',
            chunkFileNames: 'src/background/[name].js',
            assetFileNames: 'src/background/[name][extname]',
          },
        },
      },
    };
  }

  if (mode === 'content') {
    return {
      publicDir: 'public',
      build: {
        outDir: 'dist',
        emptyOutDir: false,
        target: TARGET,
        sourcemap: false,
        cssCodeSplit: false,
        rollupOptions: {
          input: 'src/content/index.ts',
          output: {
            format: 'iife',
            name: 'TimeLensContent',
            // Vite 8（rolldown）在 iife 格式下自动关闭代码分割
            // （codeSplitting: false），等价于旧版的 inlineDynamicImports: true，
            // 且不再产生 "inlineDynamicImports option is ignored" 警告。
            entryFileNames: 'content.js',
            assetFileNames: 'content.[ext]',
          },
        },
      },
    };
  }

  return {
    base: './',
    plugins: [react()],
    publicDir: 'public',
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      target: TARGET,
      sourcemap: false,
      rollupOptions: {
        input: {
          popup: 'src/popup/index.html',
          options: 'src/options/index.html',
          batch: 'src/batch/index.html',
        },
      },
    },
  };
});
