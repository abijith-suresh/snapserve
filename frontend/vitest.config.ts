import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      restoreMocks: true,
      // Each worker is a jsdom process and several worktrees may test at once, so cap them
      // locally. CI keeps Vitest's default.
      maxWorkers: process.env.CI ? undefined : 4,
    },
  })
)
