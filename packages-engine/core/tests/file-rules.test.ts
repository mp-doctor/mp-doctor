import { join } from 'node:path'
import type { FileIgnore } from '@mp-doctor/types'
import { expect, it } from 'vitest'
import { analyze, core, createProject, wechat } from '#testing'

const rule = 'js/no-intl'

it('applies the last matching level per artifact and keeps global settings outside globs', () => {
  const { outDir, file } = createProject()

  for (const path of [
    'app.js',
    'miniprogram_npm/a.js',
    'shop/miniprogram_npm/b.js',
    'common/vendor.js',
    'excluded.js',
  ]) {
    file(path, 'Intl.x')
  }

  const report = analyze({
    outDir,
    extends: [],
    exclude: ['excluded.js'],
    rules: { [rule]: 'error' },
    overrides: [
      {
        files: ['**/miniprogram_npm/**', 'common/**'],
        rules: { [rule]: 'warn' },
      },
      { files: ['common/vendor.js'], rules: { [rule]: 'off' } },
      { files: ['shop/**/*.js'], rules: { [rule]: 'info' } },
    ],
  })

  expect(report.files).toBe(4)
  expect(report.findings).toMatchObject(
    ['app.js', 'miniprogram_npm/a.js', 'shop/miniprogram_npm/b.js'].map(
      (path, i) => ({
        file: path,
        rule,
        line: 1,
        column: 1,
        severity: ['error', 'warn', 'info'][i],
      }),
    ),
  )
  expect(report.packages['']).toBe(24)
})

it('enables local rules with retained parameters and bypasses automatic downgrades', () => {
  const { outDir, file } = createProject()

  file('a.bin', '123')
  file('b.bin', '123')
  file('a.js', 'typeof Intl')
  file('b.js', 'typeof Intl')
  const report = analyze({
    outDir,
    extends: [],
    rules: { 'mp/asset-size': ['off', { maxBytes: 2 }] },
    overrides: [
      { files: ['a.*'], rules: { 'mp/asset-size': 'warn', [rule]: 'error' } },
    ],
  })

  expect(report.findings).toMatchObject([
    {
      file: 'a.bin',
      rule: 'mp/asset-size',
      line: 1,
      column: 1,
      severity: 'warn',
    },
    { file: 'a.js', rule, line: 1, column: 8, severity: 'error' },
  ])
})

it('audits expired, unused and overlapping ignores per rule before baseline and display filters', () => {
  const { outDir, root, file } = createProject()

  file('legacy/a.js', 'Intl.x;Intl.y')
  file('app.js', 'Intl.x')
  const options = {
    outDir,
    extends: [],
    baseline: join(root, 'baseline.json'),
    rules: { [rule]: 'error' as const },
  }
  const entry: FileIgnore = {
    files: ['legacy/**'],
    rules: [rule],
    reason: 'Migration',
  }
  const report = analyze({
    ...options,
    updateBaseline: true,
    ignores: [
      { ...entry, expires: '2000-01-01' },
      {
        ...entry,
        expires: new Date().toISOString().slice(0, 10),
        rules: [rule, 'js/no-bigint'],
      },
      entry,
    ],
  })

  expect(report.ignores).toMatchObject([
    { rule, status: 'expired', count: 0 },
    { rule, status: 'applied', count: 2, reason: 'Migration' },
    { rule: 'js/no-bigint', status: 'unused', count: 0 },
    { rule, status: 'unused', count: 0 },
  ])
  expect(report.findings).toMatchObject([
    { file: 'app.js', rule, line: 1, column: 1, existing: true },
  ])
  expect(analyze(options).summary).toMatchObject({ existing: 1, new: 2 })
})

it('rechecks ignores on cached findings and restores failure after expiration', () => {
  const { outDir, file } = createProject()

  file('a.js', 'Intl.x')
  const hits: number[] = []
  const scan = core.createIncrementalAnalyzer(wechat, (_, { stats }) => {
    hits.push(stats.cacheHits)
  })
  const options = {
    outDir,
    extends: [],
    overrides: [{ files: ['*.js'], rules: { [rule]: 'error' as const } }],
  }
  const entry: FileIgnore = { files: ['*.js'], rules: [rule] }

  expect(scan({ ...options, ignores: [entry] }).failed).toBe(false)
  expect(
    scan({ ...options, ignores: [{ ...entry, expires: '2001-01-01' }] }).failed,
  ).toBe(true)
  expect(hits).toStrictEqual([0, 1])
  expect(scan({ outDir, extends: [] }).findings).toStrictEqual([])
})

it('rejects invalid selectors and calendar dates before reading artifacts', () => {
  const entry: FileIgnore = { files: ['*.js'], rules: [rule] }

  for (const invalid of [
    { files: [] },
    { rules: [] },
    { reason: ' ' },
    { expires: '2027-02-29' },
    { expires: '2028-13-01' },
  ]) {
    expect(() =>
      core.resolveConfig(wechat, { ignores: [{ ...entry, ...invalid }] }),
    ).toThrow(/Invalid|Expected/)
  }

  expect(() =>
    core.resolveConfig(wechat, {
      overrides: [{ files: ['**'], rules: { 'js/typo': 'off' } }],
    }),
  ).toThrow('Unknown rule js/typo')
  expect(() =>
    core.resolveConfig(wechat, { ignores: [{ ...entry, rules: ['js/typo'] }] }),
  ).toThrow('Unknown rule js/typo')
})

it('deduplicates malformed maps only where the parser rule is enabled', () => {
  const { outDir, file } = createProject()

  for (const name of ['a.js', 'b.js']) {
    file(name, 'App({})')
    file(`${name}.map`, '{')
  }

  const { findings } = analyze({
    outDir,
    extends: [],
    rules: { 'mp/invalid-source-map': 'warn' },
    overrides: [{ files: ['a.js'], rules: { 'parse/error': 'error' } }],
  })

  expect(findings).toMatchObject([
    { rule: 'parse/error', file: 'a.js', line: 1, column: 1 },
    { rule: 'mp/invalid-source-map', file: 'b.js.map', line: 1, column: 1 },
  ])
})
