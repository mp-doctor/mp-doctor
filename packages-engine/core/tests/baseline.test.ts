import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { createProject, analyze, defineConfig } from '#testing'

it('counts duplicate baseline matches and ignores changes to generated positions', () => {
  const { root, outDir, file } = createProject()

  const options = defineConfig({
    root,
    outDir,
    failOn: 'warn',
    baseline: 'old.json',
  })

  file('app.js', 'items.at(-1);\nitems.flat();')
  expect(analyze({ ...options, updateBaseline: true }).failed).toBe(false)
  file('app.js', '\n\nitems.at(-1);\nitems.at(-1);')
  expect(analyze(options)).toMatchObject({
    summary: { existing: 1, new: 1, resolved: 1 },
    failed: true,
  })
  expect(analyze({ ...options, failOn: 'never' }).failed).toBe(false)
})

it('matches renamed artifacts by source path and excludes info findings from the baseline', () => {
  const { root, outDir, file } = createProject()
  const options = defineConfig({
    root,
    outDir,
    baseline: 'ci/baseline.json',
    failOn: 'warn',
  })
  const map = JSON.stringify({
    version: 3,
    names: [],
    sources: ['../src/page.ts'],
    mappings: 'AAAA',
  })

  file('old.js', 'items.at(0); typeof Intl')
  file('old.js.map', map)
  expect(analyze({ ...options, updateBaseline: true })).toMatchObject({
    summary: { info: 1, existing: 1, new: 0 },
    failed: false,
  })

  file('new.js', 'items.at( 0 );')
  file('new.js.map', map)
  const renamed = { ...options, exclude: ['old.*'] }

  expect(analyze(renamed)).toMatchObject({
    findings: [{ file: 'new.js', existing: true }],
    summary: { existing: 1, new: 0, resolved: 0 },
    failed: false,
  })
  file('new.js', 'items.at(1);')
  expect(analyze(renamed)).toMatchObject({
    summary: { existing: 0, new: 1, resolved: 1 },
    failed: true,
  })
})

it.each([
  { version: 3, platforms: {} },
  { version: 2, platforms: [] },
  { version: 2, platforms: { demo: [] } },
  { version: 1, counts: [] },
  { version: 2, platforms: { demo: { invalid: -1 } } },
  { version: 2, counts: {} },
  { version: 1, counts: { invalid: -1 } },
])('rejects unsupported baseline versions or invalid counts in %j', data => {
  const { root, outDir, file } = createProject()

  file('app.js', '')
  writeFileSync(join(root, 'baseline.json'), JSON.stringify(data))
  expect(() => analyze({ root, outDir, baseline: 'baseline.json' })).toThrow(
    /Invalid/,
  )
})

it('keeps counts and resolved risks local to each platform when updating one shared baseline', () => {
  const { file, root, outDir } = createProject()
  const options = defineConfig({
    root,
    outDir,
    baseline: 'ci/shared.json',
    failOn: 'warn',
  })
  const douyin = { ...options, platform: 'mp-toutiao' }

  file('app.js', 'items.at(1);items.at(1);')
  analyze({ ...options, updateBaseline: true })
  expect(analyze(douyin)).toMatchObject({
    failed: true,
    summary: { new: 2, existing: 0, resolved: 0 },
  })
  file('app.js', 'items.at(1);')
  analyze({ ...douyin, updateBaseline: true })
  expect(analyze(options).summary).toMatchObject({
    new: 0,
    existing: 1,
    resolved: 1,
  })
  expect(analyze(douyin).summary).toMatchObject({
    new: 0,
    existing: 1,
    resolved: 0,
  })
  file('app.js', '')
  analyze({ ...options, updateBaseline: true })
  expect(analyze(douyin).summary.resolved).toBe(1)
  expect(analyze(options).summary.resolved).toBe(0)
})

it('migrates a legacy baseline to the original platform even when Douyin updates first', () => {
  const { file, root, outDir } = createProject()
  const baseline = join(root, 'baseline.json')
  const options = { outDir, baseline }
  const other = { ...options, platform: 'mp-toutiao' }

  file('app.js', 'items.at(1);')
  const counts = {
    '9ce0ed5ef7709624d3e29aa0ea380a9809d400b4b671e900af7f3d999c8182e5': 1,
  }

  writeFileSync(baseline, JSON.stringify({ version: 1, counts }))
  expect(analyze(options).summary.existing).toBe(1)
  expect(analyze(other).summary.new).toBe(1)
  file('app.js', '')
  analyze({ ...other, updateBaseline: true })
  expect(JSON.parse(readFileSync(baseline, 'utf8'))).toStrictEqual({
    version: 2,
    platforms: { 'mp-weixin': counts, 'mp-toutiao': {} },
  })
  expect(analyze(options).summary.resolved).toBe(1)
})

it('preserves unreadable baseline data on update', () => {
  const { file, root, outDir } = createProject()
  const baseline = join(root, 'baseline.json')
  const invalid = '{"version":99,"platforms":{}}'

  file('app.js', '')
  writeFileSync(baseline, invalid)
  expect(() => analyze({ outDir, baseline, updateBaseline: true })).toThrow(
    /Invalid/,
  )
  expect(readFileSync(baseline, 'utf8')).toBe(invalid)
})

it('preserves literal platform names and accepts UTF-8 baseline markers', () => {
  const { root, outDir, file } = createProject()
  const baseline = join(root, 'shared.json')

  file('app.js', '')
  writeFileSync(
    baseline,
    '\uFEFF{"version":2,"platforms":{"constructor":{"item":2}}}',
  )
  analyze({ outDir, baseline, updateBaseline: true })
  const text = readFileSync(baseline, 'utf8')

  expect(JSON.parse(text)).toMatchObject({
    version: 2,
    platforms: { constructor: { item: 2 }, 'mp-weixin': {} },
  })
})
