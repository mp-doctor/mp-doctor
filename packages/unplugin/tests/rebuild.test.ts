import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import type { BuildScanResult } from '@mp-doctor/types'
import { expect, it, vi } from 'vitest'
import { analyze, createProject } from '#testing'
import { doctor } from './helpers/plugins'

it('compares consecutive scans independently of callback mutations and build failures', async () => {
  const { root, outDir, file } = createProject()
  const results: BuildScanResult[] = []
  const reportPath = join(root, 'reports/mp-doctor/report.json')
  const plugin = doctor.raw(
    {
      root,
      outDir,
      reports: ['json'],
      failOn: 'warn',
      reportOptions: { includeFileSizes: true },
      async onScan(result) {
        await new Promise(resolve => {
          setTimeout(resolve, 5)
        })
        expect(JSON.parse(readFileSync(reportPath, 'utf8'))).toStrictEqual(
          result.report,
        )
        results.push(result)
        const { report } = result

        report.sizeAnalysis?.fileSizes?.splice(0)
        report.findings.length = 0
        report.failed = false
      },
    },
    { framework: 'rollup', versions: {} },
  )
  const run = plugin.writeBundle!

  file('app.js', 'items.at(0)')
  await expect(run()).rejects.toThrow('Failure threshold')
  expect(results[0]).not.toHaveProperty('comparison')
  expect(results[0]?.stats.analyzedFiles).toBe(1)
  expect(results[0]?.stats.timings.report).toBeGreaterThan(0)
  await expect(run()).rejects.toThrow('Failure threshold')
  expect(results[1]).toMatchObject({
    stats: { cacheHits: 1, analyzedFiles: 0 },
    comparison: { added: [], resolved: [], unchanged: 1 },
  })
  file('app.js', 'App({})')
  await run()
  expect(results[2]?.comparison?.fileSizeChanges).toStrictEqual([
    { name: 'app.js', status: 'changed', previous: 11, current: 7, delta: -4 },
  ])
  expect(results[2]?.comparison?.resolved).toMatchObject([
    { rule: 'js/array-at', line: 1, column: 7 },
  ])
  file('app.js', 'items.at(-1)')
  await expect(run()).rejects.toThrow('Failure threshold')
  expect(results[3]?.comparison?.added).toMatchObject([
    { rule: 'js/array-at', line: 1, column: 7 },
  ])
})

it('suppresses only repeated terminal reports and still refreshes files and callbacks', async () => {
  const { root, outDir, file } = createProject()
  const reportPath = join(root, 'reports/mp-doctor/report.json')
  const onScan = vi.fn<() => void>()
  const plugin = doctor.raw(
    {
      root,
      outDir,
      reports: ['console', 'json'],
      quietRebuilds: true,
      onScan,
    },
    { framework: 'rollup', versions: {} },
  )
  const print = vi.spyOn(process.stdout, 'write').mockReturnValue(true)

  try {
    file('app.js', 'App({})')
    await plugin.writeBundle!()
    writeFileSync(reportPath, '')
    await plugin.writeBundle!()
    expect(JSON.parse(readFileSync(reportPath, 'utf8'))).toMatchObject({
      files: 1,
    })
    file('app.js', 'items.at(0)')
    await plugin.writeBundle!()
    expect(print).toHaveBeenCalledTimes(2)
    expect(onScan).toHaveBeenCalledTimes(3)
  } finally {
    print.mockRestore()
  }
})

it.each([
  ['development', { ios: '11' }, []],
  [
    'production',
    { ios: '11', chrome: '60' },
    ['js/array-at', 'js/global-this'],
  ],
] as const)(
  'applies the %s profile before scanning',
  async (mode, targets, rules) => {
    const { outDir, file } = createProject()
    const results: BuildScanResult[] = []
    const plugin = doctor.raw(
      {
        mode,
        outDir,
        reports: [],
        extends: [],
        targets: { ios: '11' },
        rules: { 'js/array-at': 'warn' },
        development: { rules: { 'js/array-at': 'off' } },
        production: {
          targets: { chrome: '60' },
          rules: { 'js/global-this': 'warn' },
        },
        onScan(result) {
          results.push(result)
        },
      },
      { framework: 'rollup', versions: {} },
    )

    file('app.js', 'globalThis.items.at(0)')
    await plugin.writeBundle!()
    expect(results[0]?.mode).toBe(mode)
    expect(results[0]?.report.targets).toStrictEqual(targets)
    expect(results[0]?.report.findings.map(item => item.rule)).toStrictEqual(
      rules,
    )
  },
)

it('propagates a rejected callback after writing the report', async () => {
  const { root, outDir, file } = createProject()
  const error = new Error('Unable to store metrics')
  const plugin = doctor.raw(
    {
      root,
      outDir,
      reports: ['json'],
      onScan: () => Promise.reject(error),
    },
    { framework: 'rollup', versions: {} },
  )

  file('app.js', 'App({})')
  await expect(plugin.writeBundle!()).rejects.toBe(error)
  expect(
    readFileSync(join(root, 'reports/mp-doctor/report.json'), 'utf8'),
  ).toContain('"files"')
})

it('matches full scans when dynamic imports reach changing star exports', async () => {
  const { outDir, file } = createProject()
  const options = {
    outDir,
    platform: 'mp-xhs',
    extends: ['xhs/recommended'],
    reports: [],
    reportOptions: { includeReferences: true },
  }
  const results: BuildScanResult[] = []
  const plugin = doctor.raw(
    {
      ...options,
      onScan(result) {
        results.push(result)
      },
    },
    { framework: 'rollup', versions: {} },
  )
  const check = async () => {
    await plugin.writeBundle!()
    const result = results.at(-1)!

    expect(result.report).toStrictEqual(analyze(options))

    return result
  }

  file('app.js', "import('./api').then(({ task }) => task.abort())")
  file('api.js', "export * from './left'; export * from './right'")
  file('left.js', "export { request as task } from './source'")
  file(
    'right.js',
    "import { request as local } from './source'; export { local as task }",
  )
  file('source/index.js', 'export const request = xhs.request()')
  file('other.js', 'export const request = xhs.request()')
  const expected = [
    {
      rule: 'xhs/api-version',
      file: 'app.js',
      line: 1,
      column: 41,
      feature: 'xhs.request().abort',
    },
  ]

  expect((await check()).report.findings).toMatchObject(expected)
  expect((await check()).stats.cacheHits).toBeGreaterThan(0)
  file('source.js', 'export const request = other()')
  expect((await check()).comparison?.resolved).toMatchObject(expected)
  rmSync(join(outDir, 'source.js'))
  expect((await check()).comparison?.added).toMatchObject(expected)
  file('right.js', "export { request as task } from './other'")
  expect((await check()).report.findings).toStrictEqual([])
  file('right.js', "export * from './api'")
  expect((await check()).report.findings).toMatchObject(expected)
  file('source/index.js', 'export const request = other()')
  expect((await check()).report.findings).toStrictEqual([])
})

it('recovers from a missing build without replacing the last completed comparison', async () => {
  const { outDir, file } = createProject()
  const results: BuildScanResult[] = []
  const plugin = doctor.raw(
    {
      outDir,
      reports: [],
      onScan(result) {
        results.push(result)
      },
    },
    { framework: 'rollup', versions: {} },
  )

  file('app.js', 'items.at(0)')
  await plugin.writeBundle!()
  rmSync(outDir, { recursive: true })
  await expect(plugin.writeBundle!()).rejects.toThrow(
    'Build directory not found',
  )
  expect(results).toHaveLength(1)
  file('app.js', 'App({})')
  await plugin.writeBundle!()
  expect(results[1]?.report).toStrictEqual(analyze({ outDir }))
  expect(results[1]?.comparison?.resolved).toMatchObject([
    { file: 'app.js', rule: 'js/array-at', line: 1, column: 7 },
  ])
  await plugin.writeBundle!()
  expect(results[2]?.stats.cacheHits).toBe(1)
})
