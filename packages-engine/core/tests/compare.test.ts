import { compareReports } from '@mp-doctor/core'
import { expect, it } from 'vitest'
import { analyze, createProject } from '#testing'

it('compares risk occurrences independently of line shifts, info matches and baseline status', () => {
  const { root, outDir, file } = createProject()

  file('app.js', 'Intl.x();Intl.x();document.title;typeof window')
  const previous = analyze({ root, outDir, updateBaseline: true })

  file('app.js', '\nIntl.x();document.title;document.title;typeof window')
  const current = analyze({ root, outDir, rules: { 'js/document': 'error' } })
  const copy = structuredClone(previous)
  const diff = compareReports(previous, current)

  expect(diff).toMatchObject({
    platform: 'mp-weixin',
    unchanged: 1,
    resolved: [
      {
        rule: 'js/no-intl',
        existing: true,
        file: 'app.js',
        line: 1,
        column: 10,
      },
    ],
    changed: [
      {
        previous: {
          rule: 'js/document',
          severity: 'warn',
          line: 1,
          column: 19,
        },
        current: {
          rule: 'js/document',
          severity: 'error',
          line: 2,
          column: 10,
        },
      },
    ],
    added: [{ rule: 'js/document', severity: 'error', line: 2, column: 25 }],
  })
  expect(previous).toStrictEqual(copy)
  expect(current.findings.every(item => !item.existing)).toBe(true)
})

it('matches duplicate severities first and follows original source paths across renamed chunks', () => {
  const { outDir, file } = createProject()

  file('a.js', 'Intl.x()')
  const report = analyze({ outDir })
  const warn = {
    ...report.findings[0]!,
    source: { file: 'src.ts', line: 3, column: 1 },
  }
  const error = { ...warn, severity: 'error' as const }

  expect(
    compareReports(
      { ...report, findings: [warn, error] },
      { ...report, findings: [{ ...error, file: 'b.js' }] },
    ),
  ).toMatchObject({ unchanged: 1, resolved: [warn], changed: [], added: [] })
})

it('compares package additions and removals without sizeAnalysis and rejects different platforms', () => {
  const previous = {
    platform: 'demo',
    targets: {},
    files: 4,
    findings: [],
    packages: { '': 40, old: 12 },
  }
  const current = { ...previous, files: 5, packages: { '': 48, new: 1 } }

  expect(compareReports(previous, current)).toMatchObject({
    files: { previous: 4, current: 5, delta: 1 },
    totalBytes: { previous: 52, current: 49, delta: -3 },
    packages: {
      '': { delta: 8 },
      old: { previous: 12, current: 0, delta: -12 },
      new: { previous: 0, current: 1, delta: 1 },
    },
  })
  expect(() =>
    compareReports(previous, { ...current, platform: 'other' }),
  ).toThrow('different platforms')
})

it('ranks complete byte inventories and preserves membership changes for empty files', () => {
  const base = {
    platform: 'demo',
    targets: {},
    files: 3,
    findings: [],
    packages: { '': 12 },
  }
  const previous = {
    ...base,
    sizeAnalysis: {
      fileSizes: [
        { file: 'old', bytes: 10 },
        { file: 'keep', bytes: 2 },
        { file: 'same', bytes: 0 },
      ],
      dependencies: [{ name: '@team/demo', bytes: 8 }],
    },
  }
  const current = {
    ...base,
    sizeAnalysis: {
      fileSizes: [
        { file: 'empty', bytes: 0 },
        { file: 'keep', bytes: 12 },
        { file: 'same', bytes: 0 },
      ],
      dependencies: [
        { name: '@team/demo', bytes: 1 },
        { name: 'constructor', bytes: 10 },
      ],
    },
  }
  const diff = compareReports(previous, current)

  expect(diff.fileSizeChanges).toStrictEqual([
    { name: 'old', status: 'removed', previous: 10, current: 0, delta: -10 },
    { name: 'keep', status: 'changed', previous: 2, current: 12, delta: 10 },
    { name: 'empty', status: 'added', previous: 0, current: 0, delta: 0 },
  ])
  expect(diff.dependencySizeChanges).toStrictEqual([
    {
      name: 'constructor',
      status: 'added',
      previous: 0,
      current: 10,
      delta: 10,
    },
    {
      name: '@team/demo',
      status: 'changed',
      previous: 8,
      current: 1,
      delta: -7,
    },
  ])
  expect(compareReports(base, current)).not.toHaveProperty('fileSizeChanges')
  expect(compareReports(previous, base)).not.toHaveProperty(
    'dependencySizeChanges',
  )
  expect(compareReports(current, current).fileSizeChanges).toStrictEqual([])
})

it('attributes net npm growth to new and expanded paths after reductions', () => {
  const base = {
    platform: 'demo',
    targets: {},
    files: 3,
    findings: [],
    packages: {},
  }
  const before = {
    ...base,
    sizeAnalysis: {
      fileSizes: [
        { file: 'node_modules/pkg/index.js', bytes: 5 },
        { file: 'node_modules/pkg/removed.js', bytes: 4 },
        { file: 'app.js', bytes: 7 },
      ],
    },
  }
  const after = {
    ...base,
    sizeAnalysis: {
      fileSizes: [
        { file: 'node_modules/pkg/index.js', bytes: 10 },
        { file: 'node_modules/pkg/new.js', bytes: 9 },
        { file: 'app.js', bytes: 9 },
      ],
    },
  }

  expect(compareReports(before, after).growthDrivers).toMatchObject([
    {
      kind: 'dependency',
      name: 'pkg',
      delta: 10,
      addedBytes: 9,
      expandedBytes: 5,
      reducedBytes: 4,
      largestIncrease: { name: 'node_modules/pkg/new.js', delta: 9 },
    },
    {
      kind: 'file',
      name: 'app.js',
      delta: 2,
      addedBytes: 0,
      expandedBytes: 2,
      reducedBytes: 0,
    },
  ])
  expect(compareReports(after, before).growthDrivers).toStrictEqual([])
  expect(compareReports(base, after)).not.toHaveProperty('growthDrivers')
})
