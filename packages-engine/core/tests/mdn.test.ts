import { createRequire } from 'node:module'
import { rules } from '@mp-doctor/rules'
import type { RuleDefinition } from '@mp-doctor/types'
import { expect, it } from 'vitest'
import { analyze, createProject } from '#testing'
import { compatibility } from '../src/compatibility/browser'

function probe(mdn: string): RuleDefinition {
  return {
    meta: {
      name: 'probe',
      category: 'compatibility',
      description: mdn,
      suggestion: 'Check support.',
      mdn,
    },
    create({ report }) {
      return {
        script: () => report({ offset: 0 }),
      }
    },
  }
}

it('uses bundled support data for all built-in MDN keys and resolves additional plugin paths on demand', () => {
  const { outDir, file } = createProject()
  const require = createRequire(import.meta.url)
  const dataset = require.resolve('@mdn/browser-compat-data')
  const targets = { ios: '13', chrome: '80' }
  const keys = Object.values(rules)
    .map(({ meta }) => meta.mdn)
    .filter(key => key !== undefined)

  file('app.js', 'fetch(url)')

  function scan(paths: string[]) {
    return analyze({
      outDir,
      targets,
      extends: [],
      plugins: {
        local: {
          rules: Object.fromEntries(
            paths.map((key, i) => [`p${i}`, probe(key)]),
          ),
        },
      },
      rules: Object.fromEntries(paths.map((_, i) => [`local/p${i}`, 'warn'])),
    }).findings
  }

  const findings = scan(keys)

  expect(require.cache[dataset]).toBeUndefined()
  expect(findings).toHaveLength(keys.length)

  const plugin = scan(['api.fetch', 'unknown.feature'])

  expect(plugin[0]?.url).toContain('/fetch')
  expect(plugin).toMatchObject([
    {
      rule: 'local/p0',
      line: 1,
      column: 1,
      status: 'supported',
    },
    { rule: 'local/p1', line: 1, column: 1, status: 'unknown', support: {} },
  ])
  expect(require.cache[dataset]).toBeDefined()

  for (const [index, key] of keys.entries()) {
    expect(findings[index]).toMatchObject({
      feature: key,
      ...compatibility(key, targets, undefined),
    })
  }
})
