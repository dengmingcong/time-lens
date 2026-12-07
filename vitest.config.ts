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
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts'],
    restoreMocks: true,
  },
});
