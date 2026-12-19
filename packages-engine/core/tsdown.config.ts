import { defineConfig } from 'tsdown'
import { propertyRules, transitionSelectors } from '../../internal/css.ts'
import { readCompatibility } from './src/compatibility/mdn.ts'

async function browserData() {
  const { rules } = await import('@mp-doctor/rules')
  const entries = new Map<string, ReturnType<typeof readCompatibility>>()

  for (const { meta } of Object.values(rules)) {
    if (meta.mdn === undefined) {
      continue
    }

    entries.set(meta.mdn, readCompatibility(meta.mdn))
  }

  // Family rules select a more specific MDN record for each matched property or selector.
  for (const key of [
    ...Array.from(propertyRules.keys(), prop => `css.properties.${prop}`),
    ...transitionSelectors.map(
      name => `css.selectors.${name.replace(/^:+/, '')}`,
    ),
    'css.types.var',
    'css.types.anchor',
    'css.types.anchor-size',
    'css.at-rules.view-transition',
    'css.at-rules.position-try',
    'css.properties.grid-template-rows.subgrid',
  ]) {
    entries.set(key, readCompatibility(key))
  }

  return Object.fromEntries(entries)
}

export default defineConfig(async ({ watch }) => ({
  // Parallel watch builds can start before the rules package exists or change its MDN keys.
  define:
    watch === undefined || watch === false
      ? { MP_DOCTOR_MDN: JSON.stringify(await browserData()) }
      : {},
  dts: true,
  entry: 'src/index.ts',
  hash: false,
}))
