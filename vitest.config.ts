import { fileURLToPath } from 'node:url'
import { configDefaults, defineConfig } from 'vitest/config'

const browserTests = 'packages*/*/tests/**/*.browser.test.ts'

export default defineConfig(({ mode }) => ({
  test: {
    alias: {
      '#testing': fileURLToPath(
        new URL('./internal/testing.ts', import.meta.url),
      ),
    },
    ...(mode === 'browser'
      ? { include: [browserTests] }
      : { exclude: [...configDefaults.exclude, browserTests] }),
    watch: false,
  },
}))
