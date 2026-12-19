import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { analyze, analyzeBatch, runBatch } from 'mp-doctor'
import type { MpDoctorOptions } from 'mp-doctor'
import { expect, it } from 'vitest'
import { createProject } from '#testing'
import { demo } from './demo-platform'

it('runs all platforms in order and combines independent failure thresholds and output filters', () => {
  const { root, file } = createProject()

  file('wx/app.js', 'Intl.x()')
  file('other/app.demo', 'demo.ping()')
  const jobs: MpDoctorOptions[] = [
    {
      root,
      outDir: 'mp/wx',
      platform: 'mp-weixin',
      failOn: 'warn',
      reports: ['json'],
      reportOptions: { minSeverity: 'error' },
    },
    {
      root,
      outDir: 'mp/other',
      platform: 'demo',
      platforms: [demo],
      extends: ['demo/recommended'],
      targets: { demoBaseLibrary: '2.0' },
      reports: ['console', 'json'],
    },
  ]
  const batch = analyzeBatch(jobs)

  expect(batch).toStrictEqual({
    failed: true,
    reports: jobs.map(job => analyze(job)),
  })
  expect(existsSync(join(root, 'reports'))).toBe(false)
  const printed: string[] = []

  expect(runBatch(jobs, line => printed.push(line))).toStrictEqual(batch)
  expect(printed).toHaveLength(1)
  expect(printed[0]).toContain('demo/api')
  expect(
    JSON.parse(
      readFileSync(
        join(root, 'reports/mp-doctor/mp-weixin/report.json'),
        'utf8',
      ),
    ),
  ).toMatchObject({ failed: true, findings: [] })
  expect(
    JSON.parse(
      readFileSync(join(root, 'reports/mp-doctor/demo/report.json'), 'utf8'),
    ),
  ).toMatchObject({
    failed: false,
    findings: [{ rule: 'demo/api', file: 'app.demo', line: 1, column: 6 }],
  })
})

it('updates all entries of a shared baseline and reads them back independently', () => {
  const { root, file } = createProject()
  const jobs = ['mp-alipay', 'mp-toutiao', 'mp-weixin'].map(platform => ({
    root,
    platform,
    outDir: `mp/${platform}`,
    baseline: 'base.json',
    failOn: 'warn' as const,
  }))

  for (const { platform } of jobs) {
    file(`${platform}/app.js`, 'Intl.x()')
  }

  expect(
    analyzeBatch(
      jobs.map(job => ({
        ...job,
        updateBaseline: true,
      })),
    ).failed,
  ).toBe(false)
  file('mp-toutiao/app.js', 'Intl.x();Intl.x()')
  const { reports, failed } = analyzeBatch(jobs)

  expect(failed).toBe(true)
  expect(
    reports.map(report => [report.summary.existing, report.summary.new]),
  ).toStrictEqual([
    [1, 0],
    [1, 1],
    [1, 0],
  ])
})

it('rejects invalid jobs and destinations before writing reports or baselines', () => {
  const { root, file } = createProject()

  file('wx/a.js', 'App({})')
  file('ali/a.js', 'App({})')
  const first: MpDoctorOptions = {
    root,
    outDir: 'mp/wx',
    reports: ['json'],
    updateBaseline: true,
  }
  const second: MpDoctorOptions = {
    root,
    platform: 'mp-alipay',
    outDir: 'mp/ali',
    reports: ['json'],
  }

  expect(() =>
    runBatch([
      first,
      { ...second, baseline: 'reports/mp-doctor/mp-weixin/report.json' },
    ]),
  ).toThrow('Baseline conflicts')
  expect(() => runBatch([])).toThrow('at least one')
  expect(() => runBatch([first, first])).toThrow('Duplicate batch platform')
  expect(() => runBatch([first, { ...second, outDir: 'missing' }])).toThrow(
    'Build directory not found',
  )
  expect(() =>
    runBatch([first, { ...second, baseline: 'mp/wx/baseline.json' }]),
  ).toThrow('outside')
  expect(() => runBatch([{ ...first, reportDir: 'mp/ali' }, second])).toThrow(
    'outside',
  )
  expect(() =>
    runBatch([
      { ...first, reportDir: 'reports' },
      { ...second, reportDir: 'reports/.' },
    ]),
  ).toThrow('Duplicate report directory')
  expect(existsSync(join(root, 'reports'))).toBe(false)
  expect(existsSync(join(root, 'mp-doctor.baseline.json'))).toBe(false)
})

it('validates each batch entry before applying default paths', () => {
  // @ts-expect-error Exercise a malformed job from an untyped configuration.
  expect(() => analyzeBatch([[]])).toThrow('Expected a JSON object')
})
