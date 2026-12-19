import { definePlugin, definePreset } from '@mp-doctor/rule-sdk'
import { defineConfig } from 'mp-doctor'
import marker from './marker.ts'

const local = definePlugin({
  presets: {
    recommended: definePreset({ rules: { 'local/no-marker': 'warn' } }),
  },
  rules: { 'no-marker': marker },
})

export default defineConfig({
  extends: ['recommended', 'local/recommended'],
  plugins: { local },
  rules: { 'local/no-marker': ['warn', { marker: '__DEBUG__' }] },
})
