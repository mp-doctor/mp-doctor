import { cpSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import type { Report } from '@mp-doctor/types'
import { expect, it } from 'vitest'
import { analyze, core, createProject, wechat } from '#testing'

function logProfile(
  build: string,
  previousScans: number,
  report: Report,
  durationMs: number,
) {
  if (previousScans === 0 && process.env['MP_DOCTOR_PROFILE'] === '1') {
    console.log(
      JSON.stringify({
        build,
        files: report.files,
        findings: report.findings.length,
        durationMs,
        rssBytes: process.memoryUsage.rss(),
      }),
    )
  }
}

it.each([
  {
    build: 'uni-app',
    root: 'fixtures/uni',
    page: 'pages/home/index',
    imports: ['common/vendor.js'],
    stubs: [],
    upgraded: 'unsupported',
    rule: 'js/document',
    line: 1,
    column: 94,
  },
  {
    build: 'Taro',
    root: 'fixtures/taro',
    page: 'pages/home/index',
    imports: ['taro.js', 'babelHelpers.js'],
    upgraded: 'supported',
    stubs: ['base.wxml', 'comp.js', 'comp.wxml'],
    rule: 'wechat/api-version',
    line: 1,
    column: 96,
  },
  {
    build: 'Mpx',
    root: 'fixtures/mpx',
    page: 'pages/home/index',
    imports: ['bundle.js', 'vendor.js'],
    stubs: [],
    upgraded: 'supported',
    rule: 'wechat/api-version',
    line: 1,
    column: 304,
  },
  {
    build: 'native',
    root: '../../../playground/wechat/build',
    page: 'index',
    imports: [],
    stubs: [],
    upgraded: 'supported',
    rule: 'wechat/api-version',
    line: 3,
    column: 8,
  },
])(
  'matches a fresh scan after rebuilding the $build page',
  ({ build, root, page, imports, stubs, upgraded, rule, line, column }) => {
    const { file, outDir } = createProject()
    const script = `${page}.js`
    const source = join(import.meta.dirname, root)
    const code = readFileSync(join(source, script), 'utf8')

    cpSync(source, outDir, { recursive: true })

    for (const path of [...imports, ...stubs]) {
      file(path, '')
    }

    const hits: number[] = []
    const scan = core.createIncrementalAnalyzer(wechat, (report, { stats }) => {
      logProfile(build, hits.length, report, stats.durationMs)
      hits.push(stats.cacheHits)
    })
    const check = (version = '2.0.0') => {
      const options = {
        outDir,
        targets: { wechatBaseLibrary: version },
        reportOptions: { includeReferences: true },
      }
      const report = scan(options)

      expect(report).toStrictEqual(analyze(options))

      return report
    }

    const first = check()

    expect(
      first.findings.map(item => ({
        file: item.file,
        rule: item.rule,
        feature: item.feature,
        line: item.line,
        column: item.column,
        severity: item.severity,
        status: item.status,
        guarded: item.guarded,
      })),
    ).toMatchSnapshot()
    expect(first.findings).toMatchObject([
      { file: script, rule, line, column, status: 'unsupported' },
    ])
    expect(
      first
        .references!.filter(link => link.from === script)
        .map(link => link.to),
    ).toStrictEqual(imports)
    check()
    expect(hits[1]).toBeGreaterThan(0)
    file(
      script,
      code
        .replace('document.title', 'this.title')
        .replace('wx.getWindowInfo()', 'void 0'),
    )
    expect(check().findings).toStrictEqual([])
    file(script, code)
    expect(check('2.20.1').findings[0]?.status).toBe(upgraded)
    rmSync(join(outDir, script))
    expect(check('2.20.1').findings.some(item => item.rule === rule)).toBe(
      false,
    )
    file(script, code)
    expect(check().findings).toStrictEqual(first.findings)
  },
)

it('resolves dynamic page and image paths in a minified page with injected runtime code', () => {
  const { file, outDir } = createProject()

  file('app.json', '{"pages":["index","detail/a","dead"]}')
  file(
    'index.js',
    '(function(e){e.register({open(t){wx.navigateTo({url:"/detail/"+t})}})})(runtime)',
  )
  file(
    'index.wxml',
    '<image src="/icons/{{a}}.png"/><navigator url="/detail/{{b}}"/>',
  )
  file('detail/a.js', 'Page({})')
  file('detail/a.wxml', '<view/>')
  file('dead.js', 'Page({})')
  file('dead.wxml', '<view/>')
  file('icons/home.png', 'x')
  file('old.png', 'x')
  const scan = () =>
    analyze({
      outDir,
      extends: [],
      rules: {
        'mp/unused-asset': 'warn',
        'mp/unused-page': 'warn',
        'wechat/unregistered-page': 'error',
      },
    }).findings

  expect(scan()).toMatchObject([
    {
      rule: 'mp/unused-page',
      feature: 'dead',
      file: 'app.json',
      line: 1,
      column: 30,
    },
    { rule: 'mp/unused-asset', file: 'old.png', line: 1, column: 1 },
  ])
  file('index.wxml', '<navigator url="/missing"/>')
  expect(scan()).toMatchObject([
    {
      rule: 'wechat/unregistered-page',
      file: 'index.wxml',
      line: 1,
      column: 12,
    },
    { rule: 'mp/unused-page', feature: 'dead' },
    { rule: 'mp/unused-asset', file: 'icons/home.png', line: 1, column: 1 },
    { rule: 'mp/unused-asset', file: 'old.png' },
  ])
})

it('maps host aliases, callbacks and guards in the production Mpx page across two stages', () => {
  const { file, outDir } = createProject()
  const sample = join(import.meta.dirname, 'fixtures/mpx-analysis/index.js')
  const code = readFileSync(sample, 'utf8')
  const source = readFileSync(`${sample}.map`, 'utf8')
  const options = {
    outDir,
    extends: [],
    rules: { 'wechat/api-version': 'warn' as const },
  }

  file('page.js', code)
  file('index.js.map', source)
  const direct = analyze(options).findings

  expect(
    direct.map(item => [
      item.feature,
      item.column,
      item.guarded,
      item.source?.line,
    ]),
  ).toStrictEqual([
    ['wx.getWindowInfo', 577, false, 10],
    ['wx.request().onChunkReceived', 621, false, 12],
    ['wx.getDeviceInfo', 697, false, 13],
    ['wx.getAppBaseInfo', 745, false, 15],
    ['wx.getPrivacySetting', 777, true, 17],
  ])
  file(
    'index.js.map',
    JSON.stringify({
      version: 3,
      sources: ['stage.js'],
      mappings: `AAAA${',CAAC'.repeat(code.indexOf('\n'))}`,
    }),
  )
  file('stage.js.map', source)
  expect(analyze(options).findings).toStrictEqual(direct)
})
