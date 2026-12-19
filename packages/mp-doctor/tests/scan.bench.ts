import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import process from 'node:process'
import type { MpDoctorOptions } from '@mp-doctor/types'
import { expect, it } from 'vitest'
import { analyze, core, createProject, wechat } from '#testing'

const pages = Array.from({ length: 80 }, (_, i) => `pages/p${i}`)
const cases: [string, MpDoctorOptions, number][] = [
  ['recommended preset', { extends: ['recommended'] }, 3 * pages.length],
  ['performance preset', { extends: ['performance'], maxPackageBytes: 1 }, 1],
  [
    'script rule',
    { extends: [], rules: { 'js/array-at': 'warn' } },
    pages.length,
  ],
  ['style rule', { extends: [], rules: { 'css/grid': 'warn' } }, pages.length],
  [
    'template rule',
    { extends: [], rules: { 'wechat/component-version': 'warn' } },
    pages.length,
  ],
]

function buildProject() {
  const { file, outDir } = createProject()

  file('app.json', JSON.stringify({ pages }))

  for (const page of pages) {
    const name = page.slice('pages/'.length)

    file(`${page}.json`, '{"usingComponents":{"card":"./card"}}')
    file(
      `${page}.js`,
      `const lib = require('./${name}.lib')
Page({ onLoad() { lib.at(0); [1,2].at(0) } })`,
    )
    file(
      `${page}.lib.js`,
      `exports.at = i => i\n${'exports.sum = (a,b) => a+b\n'.repeat(12)}`,
    )
    file(
      `${page}.js.map`,
      '{"version":3,"sources":["page.ts"],"names":[],"mappings":"AAAA;AACA"}',
    )
    file(
      `${page}.wxss`,
      `.list{display:grid}\n${'.item{color:red;margin:2px}\n'.repeat(12)}`,
    )
    file(
      `${page}.wxml`,
      `<page-container/>${'<card><view class="item">text</view></card>'.repeat(
        12,
      )}`,
    )
  }

  file('pages/card.js', 'Component({})')

  return {
    outDir,
    file,
  }
}

for (const [name, options, expected] of cases) {
  it(`${name} scan`, async ({ bench }) => {
    const { outDir } = buildProject()
    const scan = () =>
      analyze({ outDir, targets: { chrome: '80', ios: '13' }, ...options })
    const report = scan()

    expect(report.files).toBe(pages.length * 6 + 2)
    expect(report.findings).toHaveLength(expected)
    await bench(name, () => {
      scan()
    }).run({
      warmupIterations: 3,
      warmupTime: 200,
      iterations: 12,
      time: 800,
    })
  }, 30_000)
}

function buildScans() {
  const { outDir, file } = buildProject()
  const options = { outDir, targets: { chrome: '80', ios: '13' } }
  const rebuild = core.createIncrementalAnalyzer(wechat)
  let edit = 0

  return {
    full: () => analyze(options),
    'first build': () => core.createIncrementalAnalyzer(wechat)(options),
    'unchanged rebuild': () => rebuild(options),
    'single script edit'() {
      edit = 1 - edit
      file('pages/p0.js', `Page({ onLoad() { [1,2].at(${edit}) } })`)

      return rebuild(options)
    },
  }
}

for (const name of [
  'first build',
  'unchanged rebuild',
  'single script edit',
] as const) {
  it(`recommended preset: ${name}`, async ({ bench }) => {
    const scans = buildScans()

    expect(scans['unchanged rebuild']()).toStrictEqual(scans.full())
    expect(scans[name]()).toStrictEqual(scans.full())
    await bench(name, () => {
      scans[name]()
    }).run({
      warmupIterations: 3,
      warmupTime: 200,
      iterations: 12,
      time: 800,
    })
  }, 30_000)
}

function largeProject(
  count: number,
  functions: number,
  scenario:
    | 'none'
    | 'distinct-pages'
    | 'identical'
    | 'distinct'
    | 'diagnostic'
    | 'early'
    | 'shadow'
    | 'module-shadow',
) {
  const { file, outDir } = createProject()
  const names = Array.from({ length: count }, (_, i) => `p${i}`)
  const code = Array.from(
    { length: functions },
    (_, i) =>
      `exports.f${i}=function(e,t){var n=e.items||[];return n.map(function(r){return r.active?t.format(r.value):null}).filter(Boolean)};`,
  ).join('')

  file('app.json', JSON.stringify({ pages: names }))

  if (scenario === 'module-shadow') {
    file('lib.js', 'exports.at=f')
  }

  for (const name of names) {
    file(`${name}.wxml`, '<view/>')

    if (scenario === 'shadow') {
      file(
        `${name}.js`,
        `${code}Page({onLoad(){wx.getWindowInfo();[1].at(0)}});function local(wx){wx.getWindowInfo()}`,
      )
    } else if (scenario === 'module-shadow') {
      file(
        `${name}.js`,
        `const lib=require('./lib');${code}Page({onLoad(){wx.getWindowInfo();[1].at(0)}});function run(lib){lib.at(0)};lib.at(1);`,
      )
    } else if (scenario !== 'none' && scenario !== 'distinct-pages') {
      const suffix = scenario === 'identical' ? '' : `exports.id="z${name}.js";`
      const before = scenario === 'early' ? '[1].at(0);' : ''
      const after = scenario === 'diagnostic' ? ';[1].at(0);' : ''

      file(`z${name}.js`, `${before}exports.at=f;${code}${suffix}${after}`)
      file(
        `${name}.js`,
        `const lib=require('./z${name}');Page({onLoad(){lib.at(0);[1].at(0)}})`,
      )
    } else {
      const suffix =
        scenario === 'distinct-pages' ? `;exports.id="${name}.js";` : ''

      file(
        `${name}.js`,
        `${code}Page({onLoad(){wx.getWindowInfo();[1].at(0)}})${suffix}`,
      )
    }
  }

  return outDir
}

function firstScan(outDir: string) {
  const worker = join(import.meta.dirname, 'first-scan.ts')
  const result = execFileSync(process.execPath, [worker, outDir], {
    encoding: 'utf8',
  })

  const [milliseconds = Number.NaN, peakMiB = Number.NaN, files, findings] =
    result.split(' ').map(Number)

  return {
    milliseconds,
    peakMiB,
    files,
    findings,
  }
}

for (const [name, count, functions, scenario, files, findings] of [
  ['large bundle', 1, 12_000, 'none', 3, 2],
  ['large bundle with a shadowed host', 1, 12_000, 'shadow', 3, 2],
  ['large bundle with a shadowed module', 1, 12_000, 'module-shadow', 4, 3],
  ['many pages', 500, 60, 'none', 1001, 1000],
  ['distinct pages', 500, 60, 'distinct-pages', 1001, 1000],
  ['forward dependencies', 650, 80, 'identical', 1951, 650],
  ['distinct forward dependencies', 650, 80, 'distinct', 1951, 650],
  [
    'distinct forward dependencies with trailing findings',
    650,
    80,
    'diagnostic',
    1951,
    1300,
  ],
  [
    'distinct forward dependencies with leading findings',
    650,
    80,
    'early',
    1951,
    1300,
  ],
] as const) {
  it(`first scan: ${name}`, () => {
    const outDir = largeProject(count, functions, scenario)
    const samples = Array.from({ length: 3 }, () => firstScan(outDir))

    for (const sample of samples) {
      expect(sample).toMatchObject({ files, findings })
      expect(sample.milliseconds).toBeGreaterThan(0)
      expect(sample.peakMiB).toBeGreaterThan(0)
    }

    const median = (key: 'milliseconds' | 'peakMiB') =>
      samples
        .map(sample => sample[key])
        .toSorted((a, b) => a - b)[1]!
        .toFixed(1)

    console.log(
      `First scan (${name}): ${median('milliseconds')} ms, peak RSS ${median('peakMiB')} MiB`,
    )
  }, 60_000)
}
