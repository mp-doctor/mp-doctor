import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'tsdown'
import { build } from 'vite'

export default defineConfig({
  dts: true,
  entry: 'src/index.ts',
  hash: false,
  loader: { '.svg': 'dataurl' },
  plugins: [
    {
      async load(id) {
        if (!/[\\/]controls\.ts\?inline$/.test(id)) {
          return null
        }

        const entry = id.slice(0, -'?inline'.length)
        const result = await build({
          build: {
            lib: { entry, formats: ['iife'], name: 'mountSelect' },
            write: false,
          },
          configFile: false,
          define: { 'process.env.NODE_ENV': '"production"' },
          logLevel: 'warn',
          plugins: [vue()],
        })
        const chunk = Array.isArray(result) ? result[0]?.output[0] : undefined

        if (!chunk) {
          throw new Error('Missing report controls bundle')
        }

        for (const file of chunk.moduleIds) {
          if (!file.includes('node_modules')) {
            this.addWatchFile(file)
          }
        }

        return `export default ${JSON.stringify(chunk.code)}`
      },
      name: 'inline-report-controls',
    },
  ],
})
