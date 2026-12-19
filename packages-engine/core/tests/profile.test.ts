import type { ScanStats, MpDoctorOptions } from '@mp-doctor/types'
import { expect, it, vi } from 'vitest'
import { analyze, core, createProject, wechat } from '#testing'

it('accounts for every visit and attributes cold, file, map, dependency and configuration misses', () => {
  const { outDir, file } = createProject()
  const history: ScanStats[] = []
  const rebuild = core.createIncrementalAnalyzer(
    wechat,
    (report, { stats }) => {
      const misses = Object.values(stats.cacheMisses).reduce(
        (sum, n) => sum + n,
        0,
      )

      expect(misses).toBe(stats.analyzedFiles)
      expect(misses + stats.skippedFiles + stats.cacheHits).toBe(report.files)
      const measured = Object.values({ ...stats.timings }).reduce(
        (sum, ms) => sum + ms,
        0,
      )

      expect(measured).toBeLessThanOrEqual(stats.durationMs)
      expect(stats.timings.report).toBe(0)
      history.push(stats)
    },
  )
  const options = {
    outDir,
    reportOptions: { includeReferences: true, includeFileSizes: true },
  }

  function check(config: MpDoctorOptions = options) {
    expect(rebuild(config)).toStrictEqual(analyze(config))

    return history.at(-1)!
  }

  file('app.js', "require('./lib')")
  file('lib.js', 'Intl.x')
  expect(check().cacheMisses).toStrictEqual({ cold: 2 })
  expect(check().cacheHitRate).toBe(1)
  file('lib.js', 'Intl.y')
  expect(check().cacheMisses).toStrictEqual({ content: 1, dependency: 1 })
  file('app.js.map', '{"version":3,"sources":["a.ts"],"mappings":"AAAA"}')
  expect(check().cacheMisses.sourceMap).toBe(1)
  file('added.js', 'Page({})')
  expect(check().cacheMisses.newFile).toBe(1)
  expect(
    check({ ...options, targets: { chrome: '100' } }).cacheMisses.configuration,
  ).toBe(3)
  expect(history[0]?.cacheHitRate).toBe(0)
})

it('reuses visits with disabled custom rules but always reruns active external callbacks', () => {
  const { outDir, file } = createProject()
  const check = vi.fn<() => never[]>(() => [])
  const history: ScanStats[] = []
  const rebuild = core.createIncrementalAnalyzer(wechat, (_, { stats }) => {
    history.push(stats)
  })
  const options: MpDoctorOptions = {
    outDir,
    extends: [],
    rules: { 'js/no-intl': 'warn' },
    customRules: [
      {
        id: 'custom/test',
        check,
        feature: 'Marker',
        suggestion: 'Remove marker',
      },
    ],
  }

  file('app.js', 'Intl.x')
  rebuild(options)
  rebuild(options)
  expect(history[1]?.cacheHitRate).toBe(1)
  expect(check).not.toHaveBeenCalled()

  for (let i = 0; i < 2; i++) {
    rebuild({
      ...options,
      overrides: [{ files: ['app.js'], rules: { 'custom/test': 'warn' } }],
    })
    expect(history.at(-1)?.cacheMisses).toStrictEqual({ extension: 1 })
  }

  expect(check).toHaveBeenCalledTimes(2)
  rebuild({ outDir, extends: ['size'] })
  expect(history.at(-1)?.cacheMisses).toStrictEqual({ projectRule: 1 })
})

it('excludes size-only artifacts from the hit rate denominator', () => {
  const { outDir, file } = createProject()

  file('logo.png', 'asset')
  core.createIncrementalAnalyzer(wechat)(
    { outDir, extends: [] },
    (_, { stats }) => {
      expect(stats).toMatchObject({
        cacheHitRate: 0,
        skippedFiles: 1,
        cacheMisses: {},
      })
    },
  )
})
