import coreJs from 'core-js-compat'
import { defineConfig } from 'tsdown'
import { POLYFILL_BY_RULE_ID } from './src/javascript/polyfills.ts'

function polyfillData() {
  // The resolver expands prefixes such as es.array.find-last to multiple modules.
  const { list } = coreJs({ modules: [...POLYFILL_BY_RULE_ID.values()] })
  const support = Object.fromEntries(
    list.map(name => {
      const { chrome, ios } = coreJs.data[name] ?? {}

      return [name, { chrome, ios }]
    }),
  )
  const tracked = new Set(POLYFILL_BY_RULE_ID.values())
  const entries = new Map<string, string[]>()

  for (const [key, names] of Object.entries(coreJs.entries)) {
    const selected = names.filter(name => tracked.has(name))

    if (selected.length) {
      entries.set(key, selected)
    }
  }

  return {
    entries: Object.fromEntries(entries),
    support,
  }
}

export default defineConfig(({ watch }) => ({
  define:
    watch === undefined || watch === false
      ? { MP_DOCTOR_POLYFILLS: JSON.stringify(polyfillData()) }
      : {},
  dts: true,
  entry: ['src/index.ts', 'src/analyzers.ts'],
  hash: false,
}))
