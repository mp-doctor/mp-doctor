import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { createProject, run } from '#testing'

it('compares saved reports offline and prints text, JSON or escaped standalone HTML', () => {
  const { root, outDir, file, cli } = createProject()

  file('app.js', 'Intl.x()')
  run({
    root,
    outDir,
    reports: ['json'],
    reportDir: 'old',
    reportOptions: { includeFileSizes: true },
  })
  file('a&mark.js', 'document.title')
  run({
    root,
    outDir,
    reports: ['json'],
    reportDir: 'new',
    reportOptions: { includeFileSizes: true },
    rules: { 'js/no-intl': 'error' },
  })
  writeFileSync(
    join(root, 'mp-doctor.config.ts'),
    'throw new Error("Unexpected config load")',
  )
  const args = ['compare', 'old/report.json', 'new/report.json']
  const result = cli(...args)

  expect(result.status).toBe(0)
  expect(result.stdout).toContain(
    'Added 1 · Resolved 0 · Changed 1 · Unchanged 0',
  )
  expect(result.stdout).toContain('a&mark.js  added  0  14  +14')
  expect(result.stdout).toContain('warn → error')
  expect(result.stdout).toContain('a&mark.js:1:1')
  expect(JSON.parse(cli(...args, '--json').stdout)).toMatchObject({
    platform: 'mp-weixin',
    files: { delta: 1 },
    totalBytes: { delta: 14 },
    fileSizeChanges: [
      {
        name: 'a&mark.js',
        status: 'added',
        previous: 0,
        current: 14,
        delta: 14,
      },
    ],
    added: [{ rule: 'js/document', file: 'a&mark.js', line: 1, column: 1 }],
    changed: [
      { previous: { severity: 'warn' }, current: { severity: 'error' } },
    ],
  })
  const html = cli(...args, '--html')

  expect(html.status).toBe(0)
  expect(html.stdout).toContain('<!doctype html>')
  expect(html.stdout).toContain('a&amp;mark.js')
  expect(html.stdout).not.toContain('a&mark.js')
  expect(cli(...args, '--json', '--html').status).toBe(2)
})

it('keeps literal package roots and displays only changed target versions as transitions', () => {
  const { root, cli } = createProject()
  const report = {
    platform: 'mp-weixin',
    files: 1,
    findings: [],
    packages: { constructor: 7 },
  }

  writeFileSync(
    join(root, 'previous.json'),
    JSON.stringify({ ...report, targets: { ios: '15', chrome: '80' } }),
  )
  writeFileSync(
    join(root, 'current.json'),
    JSON.stringify({ ...report, targets: { chrome: '80', ios: '16' } }),
  )
  const result = cli('compare', 'previous.json', 'current.json')

  expect(result.status).toBe(0)
  expect(result.stdout).toContain('ios 15 → 16 · chrome 80')
  expect(result.stdout).toContain('constructor (B)  7  7  0')
})

it('rejects malformed reports and cross-platform comparisons', () => {
  const { root, file, outDir, cli } = createProject()

  file('app.js', 'App({})')

  for (const platform of ['mp-weixin', 'mp-alipay']) {
    run({ root, outDir, platform, reports: ['json'], reportDir: platform })
  }

  writeFileSync(join(root, 'bad.json'), '{"findings":[]}')
  const cross = cli('compare', 'mp-weixin/report.json', 'mp-alipay/report.json')

  expect(cross.status).toBe(2)
  expect(cross.stderr).toContain('different platforms')
  expect(cli('compare', 'mp-weixin/report.json', 'bad.json').stderr).toContain(
    'Invalid report bad.json',
  )
  expect(
    cli('why', 'app.js', '--from', 'mp-weixin/report.json').stderr,
  ).toContain('--include-references')
})

it('queries live and saved chains without writing baselines or loading unrelated configuration', () => {
  const { root, file, cli } = createProject()
  const config = join(root, 'mp-doctor.config.ts')

  file('app.js', "require('./lib')")
  file('lib.js', "import './common/vendor'")
  file('common/vendor.js', 'Intl.x()')
  writeFileSync(
    config,
    "export default {outDir:'mp', updateBaseline:true, reports:['json']}",
  )
  const live = cli('why', './common/vendor.js')

  expect(live.status).toBe(0)
  expect(live.stdout).toContain(
    'app.js --require@0--> lib.js --import@0--> common/vendor.js',
  )
  expect(existsSync(join(root, 'mp-doctor.baseline.json'))).toBe(false)
  expect(existsSync(join(root, 'reports'))).toBe(false)
  expect(cli('why', 'app.js').stdout).toContain('No incoming static references')
  expect(cli('why', '../lib.js').status).toBe(2)
  expect(cli('why', 'lib.js', '--limit', '0').status).toBe(2)
  expect(cli('--include-references', 'mp').status).toBe(0)
  writeFileSync(config, 'throw new Error("Unexpected config load")')
  const args = [
    'why',
    'common/vendor.js',
    '--from',
    'reports/mp-doctor/report.json',
  ]

  expect(cli(...args).stdout).toBe(live.stdout)
  expect(
    JSON.parse(cli(...args, '--json', '--max-depth', '1').stdout),
  ).toStrictEqual({
    file: 'common/vendor.js',
    truncated: true,
    chains: [
      {
        reason: 'depth',
        references: [
          { from: 'lib.js', to: 'common/vendor.js', kind: 'import', offset: 0 },
        ],
      },
    ],
  })
}, 15000)

it('partitions shared targets and output paths and returns the combined batch exit code', () => {
  const { root, file, cli } = createProject()

  file('mp-weixin/app.js', 'Intl.x()')
  file('mp-toutiao/app.js', 'App({})')
  file('mp-alipay/app.js', 'App({})')
  file('mp-qq/app.js', 'App({})')
  file('mp-baidu/app.js', 'App({})')
  file('mp-xhs/app.js', 'App({})')
  const args = [
    'batch',
    'mp-weixin',
    'mp-toutiao',
    'mp-alipay',
    'mp-qq',
    'mp-baidu',
    'mp-xhs',
    '--out-dir',
    'mp/{platform}',
    '--report-dir',
    'reports',
    '--ios',
    '15.10',
    '--wechat',
    '2.9.0',
    '--alipay',
    '2.7.0',
    '--douyin',
    '2.30.0',
    '--qq',
    '1.10',
    '--baidu',
    '3.10',
    '--xhs',
    '3.110',
    '-r',
    'json',
    '--fail-on',
    'warn',
  ]
  const batch = cli(...args)

  expect(batch.status).toBe(1)
  expect(batch.stdout).toBe('')

  for (const [platform, target] of [
    ['mp-weixin', { wechatBaseLibrary: '2.9.0' }],
    ['mp-toutiao', { douyinBaseLibrary: '2.30.0' }],
    ['mp-alipay', { alipayBaseLibrary: '2.7.0' }],
    ['mp-qq', { qqBaseLibrary: '1.10' }],
    ['mp-baidu', { baiduBaseLibrary: '3.10' }],
    ['mp-xhs', { xhsBaseLibrary: '3.110' }],
  ] as const) {
    const data: unknown = JSON.parse(
      readFileSync(join(root, 'reports', platform, 'report.json'), 'utf8'),
    )

    expect(data).toMatchObject({ platform, failed: platform === 'mp-weixin' })
    expect(data).toHaveProperty('targets', { ios: '15.10', ...target })
  }

  expect(cli(...args, '--update-baseline').status).toBe(0)
  expect(cli(...args, '--baseline', 'mp-doctor.baseline.json').status).toBe(0)
  expect(cli('batch', 'mp-weixin', '--douyin', '2.0').status).toBe(2)
  expect(cli('batch').status).toBe(2)
})

it('exposes per-file sizes independently and adds attribution to the size query', () => {
  const { root, file, cli } = createProject()

  file('app.js', 'App({})')
  expect(cli('--include-file-sizes', 'mp', '-r', 'json').status).toBe(0)
  const report: unknown = JSON.parse(
    readFileSync(join(root, 'reports/mp-doctor/report.json'), 'utf8'),
  )

  expect(report).toMatchObject({
    sizeAnalysis: { fileSizes: [{ file: 'app.js', bytes: 7 }] },
  })
  expect(report).not.toHaveProperty('references')
  const args = ['size', 'mp', '--include-file-sizes', '--include-references']

  expect(JSON.parse(cli(...args, '--json').stdout)).toMatchObject({
    sizeAnalysis: {
      fileSizes: [{ file: 'app.js', bytes: 7 }],
      mainPackageSources: [{ file: 'app.js', entries: ['app'] }],
      packageReferences: [],
    },
  })
  expect(cli(...args).stdout).toContain('app.js <- app')
})

it('reads legacy reports and identifies unsupported versions in all offline commands', () => {
  const { root, cli } = createProject()
  const report = {
    platform: 'mp-weixin',
    files: 0,
    targets: {},
    packages: {},
    findings: [],
    references: [],
  }

  writeFileSync(join(root, 'legacy.json'), JSON.stringify(report))
  writeFileSync(
    join(root, 'current.json'),
    JSON.stringify({ ...report, schemaVersion: 1 }),
  )
  writeFileSync(
    join(root, 'future.json'),
    JSON.stringify({ ...report, schemaVersion: 2 }),
  )
  expect(cli('compare', 'legacy.json', 'current.json').status).toBe(0)

  for (const args of [
    ['compare', 'legacy.json'],
    ['graph', '--from'],
    ['why', 'app.js', '--from'],
  ]) {
    const result = cli(...args, 'future.json')

    expect(result.status).toBe(2)
    expect(result.stderr).toContain('Invalid report future.json')
    expect(result.stderr).toContain('schemaVersion')
  }
})
