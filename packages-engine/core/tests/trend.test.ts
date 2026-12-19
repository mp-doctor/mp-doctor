import { analyzeTrend, parseReportSnapshot } from '@mp-doctor/core'
import type { ReportSnapshot } from '@mp-doctor/types'
import { expect, it } from 'vitest'
import { analyze, createProject } from '#testing'

function scan(bytes: number): ReportSnapshot {
  return {
    platform: 'demo',
    files: 2,
    targets: {},
    findings: [],
    packages: { '': bytes, shop: 2 },
    sizeAnalysis: {
      fileSizes: [{ file: 'demo.js', bytes }],
      dependencies: [{ name: 'constructor', bytes: bytes * 2 }],
    },
  }
}

it('retains completed runs and restarts after plateaus, gaps and removals', () => {
  const reports = [1, 2, 3, 4, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(scan)
  const missing = { ...scan(6), sizeAnalysis: {} }
  const empty = {
    ...scan(9),
    sizeAnalysis: { fileSizes: [], dependencies: [] },
  }
  const result = analyzeTrend(reports.with(6, missing).with(9, empty))

  expect(result.growth).toStrictEqual([
    {
      kind: 'dependency',
      name: 'constructor',
      start: 1,
      end: 4,
      previous: 2,
      current: 8,
      delta: 6,
    },
    {
      kind: 'dependency',
      name: 'constructor',
      start: 11,
      end: 13,
      previous: 20,
      current: 24,
      delta: 4,
    },
    {
      kind: 'file',
      name: 'demo.js',
      start: 1,
      end: 4,
      previous: 1,
      current: 4,
      delta: 3,
    },
    {
      kind: 'file',
      name: 'demo.js',
      start: 11,
      end: 13,
      previous: 10,
      current: 12,
      delta: 2,
    },
  ])
  expect(result.builds[6]).not.toHaveProperty('dependencies')
  expect(result.builds[9]?.dependencies).toStrictEqual({})
  expect(result.builds[0]).toMatchObject({
    label: '#1',
    totalBytes: 3,
    packages: { '': 1, shop: 2 },
  })
})

it('tracks duplicate risks, severity changes, resolution and recurrence', () => {
  const { root, outDir, file } = createProject()

  file('app.js', 'Intl.x();Intl.x();document.title;typeof window')
  const initial = analyze({ root, outDir })

  file('app.js', '\nIntl.x();document.title;document.title;typeof window')
  const next = analyze({ root, outDir, rules: { 'js/document': 'error' } })
  const { builds } = analyzeTrend([
    initial,
    next,
    { ...next, findings: [] },
    initial,
  ])

  expect(builds[0]?.risks.initial).toHaveLength(3)
  expect(builds[1]?.risks).toMatchObject({
    added: [{ rule: 'js/document', line: 2, column: 25 }],
    persistent: [
      { rule: 'js/no-intl', line: 2, column: 1 },
      { rule: 'js/document', severity: 'error', line: 2, column: 10 },
    ],
    resolved: [{ rule: 'js/no-intl', line: 1, column: 10 }],
  })
  expect(builds[2]?.risks.resolved).toHaveLength(3)
  expect(builds[3]?.risks.added).toStrictEqual(builds[0]?.risks.initial)
})

it('orders instants and numeric versions without reordering commits or inputs', () => {
  const a = {
    ...scan(1),
    build: { commit: 'z', version: '1.10', time: '2026-01-01T09:00:00+08:00' },
  }
  const b = {
    ...scan(2),
    build: { commit: 'a', version: '1.9', time: '2026-01-01T00:30:00Z' },
  }
  const reports = [a, b].map(item => parseReportSnapshot(item))

  expect(analyzeTrend(reports, 'time').builds[0]?.label).toBe(b.build.time)
  expect(analyzeTrend(reports, 'version').builds[0]?.label).toBe('1.9')
  expect(analyzeTrend(reports, 'commit').builds[0]?.label).toBe('z')
  expect(reports[0]?.build).toStrictEqual(a.build)
  expect(() =>
    analyzeTrend([a, { ...b, build: { time: '2026-01-01T12:00:00' } }], 'time'),
  ).toThrow('Invalid build.time')
  expect(() => analyzeTrend([a])).toThrow('at least two')
  expect(() => analyzeTrend([a, scan(1)], 'commit')).toThrow('build.commit')
  expect(() => analyzeTrend([a, { ...b, platform: 'other' }])).toThrow(
    /platform/i,
  )
  expect(() =>
    parseReportSnapshot({ ...a, build: { time: '2026-01-01' } }),
  ).toThrow(/time|timestamp|report/i)
})
