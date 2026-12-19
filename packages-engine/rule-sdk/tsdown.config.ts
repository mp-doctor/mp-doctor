import { defineConfig } from 'tsdown'

export default defineConfig({
  dts: true,
  entry: ['src/index.ts', 'src/runtime.ts', 'src/testing.ts'],
  hash: false,
})
