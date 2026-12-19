import { existsSync, linkSync, readFileSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { createProject, analyze, core, run, wechat } from '#testing'

it('locates dependencies via source maps and retains parse errors from other files', () => {
  const { outDir, file } = createProject()

  file('a.js', 'const = 0')
  file('b.js', 'items.at(-1)')
  file(
    'b.js.map',
    JSON.stringify({
      version: 3,
      names: [],
      sources: ['../node_modules/@scope/dep/index.js'],
      mappings: 'AACA',
    }),
  )
  file('bad.wxss', 'a{')
  file('ignore.js', 'document.title')
  const { findings, failed } = analyze({ outDir, exclude: ['ignore.js'] })

  expect(failed).toBe(true)
  expect(findings).toMatchObject([
    { rule: 'parse/error' },
    {
      rule: 'js/array-at',
      source: { line: 2, column: 1 },
      dependency: '@scope/dep',
    },
    { rule: 'parse/error' },
  ])
})

it('prevents reports and baselines from being written to the Mini Program directory', () => {
  const { outDir, file } = createProject()

  file('app.js', '')
  expect(() =>
    analyze({ outDir, reportDir: join(outDir, 'report'), reports: ['json'] }),
  ).toThrow('outside the build directory')
  expect(() =>
    analyze({
      outDir,
      baseline: join(outDir, 'test.json'),
      updateBaseline: true,
    }),
  ).toThrow('outside the build directory')
  expect(() => analyze({ outDir, targets: { ios: 'bad' } })).toThrow(/Invalid/)
})

it('resolves paths from root, skips report writes in analyze, and rejects fully excluded scans', () => {
  const { root, file } = createProject()

  file('app.js', 'Intl.x')
  expect(
    analyze({ root, outDir: 'mp', reports: ['html', 'json'] }),
  ).toMatchObject({
    files: 1,
    findings: [{ rule: 'js/no-intl' }],
  })
  expect(existsSync(join(root, 'reports'))).toBe(false)
  expect(() => analyze({ root, outDir: 'mp', exclude: ['**/*.js'] })).toThrow(
    'No build artifacts to scan in',
  )
})

it('reports invalid app manifests and source maps separately and falls back to script locations', () => {
  const { outDir, file } = createProject()

  file('app.json', '{')
  file('miniprogram_npm/@demo/lib/index.js', '\uFEFFIntl.x')
  file('miniprogram_npm/@demo/lib/index.js.map', '{')
  const report = analyze({ outDir })

  expect(report.findings).toMatchObject([
    { file: 'app.json', rule: 'parse/error' },
    {
      file: 'miniprogram_npm/@demo/lib/index.js',
      rule: 'parse/error',
      feature: 'Invalid source map miniprogram_npm/@demo/lib/index.js.map',
    },
    { rule: 'js/no-intl', dependency: '@demo/lib', line: 1, column: 1 },
  ])
  expect(report.findings[2]).not.toHaveProperty('source')
  expect(report.summary).toMatchObject({ error: 2, warn: 1 })
})

it('preserves UTF-16 snippet boundaries across first scans and cache hits', () => {
  const { outDir, file } = createProject()
  const scan = core.createIncrementalAnalyzer(wechat)
  const prefix = 'Intl.x;/*'.padEnd(95, 'a')

  file('app.js', `${prefix}😀*/${' '.repeat(1024)}`)

  for (const report of [scan({ outDir }), scan({ outDir })]) {
    expect(report.findings).toMatchObject([
      { rule: 'js/no-intl', line: 1, column: 1, snippet: `${prefix}\uD83D` },
    ])
  }
})

it('checks physical build and output paths before writing through directory aliases', () => {
  const { root, outDir, file } = createProject()
  const alias = join(root, 'alias')

  file('app.js', '')
  symlinkSync(outDir, alias, 'junction')
  expect(() =>
    analyze({
      outDir,
      reportDir: join(alias, 'new', 'report'),
      reports: ['html'],
    }),
  ).toThrow('outside the build directory')
  expect(() =>
    analyze({
      outDir: alias,
      baseline: join(outDir, 'base.json'),
      updateBaseline: true,
    }),
  ).toThrow('outside the build directory')
  expect(existsSync(join(outDir, 'base.json'))).toBe(false)
})

it('protects a baseline from the selected report formats only', () => {
  const { root, outDir, file } = createProject()
  const options = {
    root,
    outDir,
    reportDir: 'results',
    baseline: 'results/report.json',
    updateBaseline: true,
  }

  file('app.js', '')
  expect(() => analyze({ ...options, reports: ['json'] })).toThrow(
    'Baseline conflicts',
  )
  expect(existsSync(join(root, 'results'))).toBe(false)
  expect(analyze({ ...options, reports: ['html'] }).files).toBe(1)
})

it.each(['results', 'results/report.json/baseline.json'])(
  'rejects conflicting file and directory roles for %s before writing',
  baseline => {
    const { root, outDir, file } = createProject()

    file('app.js', '')
    expect(() =>
      analyze({
        root,
        outDir,
        reportDir: 'results',
        reports: ['json'],
        baseline,
        updateBaseline: true,
      }),
    ).toThrow('Output file conflicts with a directory')
    expect(existsSync(join(root, 'results'))).toBe(false)
  },
)

it('does not replace multiply linked files when saving a report or baseline', () => {
  const { root, outDir, file } = createProject()
  const baseline = join(root, 'report.json')
  const source = join(outDir, 'data.json')
  const data = '{"version":2,"platforms":{}}'

  file('data.json', data)
  linkSync(source, baseline)
  expect(() => run({ outDir, reportDir: root, reports: ['json'] })).toThrow(
    'hard links',
  )
  expect(() => analyze({ outDir, baseline, updateBaseline: true })).toThrow(
    'hard links',
  )
  expect(analyze({ outDir, baseline }).files).toBe(1)
  expect(readFileSync(source, 'utf8')).toBe(data)
})
