import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * 时区固定：必须在**顶层**设置，作用于主进程，任何 pool 都生效
 * （`test.env.TZ` 仅在 forks / vmForks pool 生效，不能依赖 Vitest 5 的默认 pool）。
 *
 * 更重要的是：时区换算逻辑一律**显式传 `timeZone`**，不依赖进程 TZ；
 * 这里的 UTC 只是「用户本地时区兜底」路径的防线。
 */
process.env.TZ = process.env.VITEST_TZ ?? 'UTC';

export default defineConfig({
  resolve: {
    alias: [
      {
        // Plasmo 的 `data-text:` 协议（把文件内联为字符串）在 Vite 下不存在
        find: /^data-text:.*$/,
        replacement: fileURLToPath(new URL('./tests/stubs/data-text.ts', import.meta.url)),
      },
      {
        // Plasmo 的 `react:` 协议（把 SVG 转成 React 组件）在 Vite 下不存在
        find: /^react:.*\.svg$/,
        replacement: fileURLToPath(new URL('./tests/stubs/react-svg.tsx', import.meta.url)),
      },
      {
        // 与 tsconfig 的 `@/*` 别名保持一致
        find: /^@\//,
        replacement: fileURLToPath(new URL('./src/', import.meta.url)),
      },
    ],
  },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts', 'tests/unit/**/*.test.tsx'],
    setupFiles: ['./tests/setup.ts'],
    restoreMocks: true,
  },
});
