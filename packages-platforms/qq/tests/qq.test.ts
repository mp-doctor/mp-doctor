import { qq } from '@mp-doctor/platform-qq'
import { expect, it } from 'vitest'
import { analyze, core, createProject } from '#testing'

const platform = 'mp-qq'

it('checks unshadowed QQ APIs and static button actions against the QQ target', () => {
  const { file, outDir } = createProject()

  file(
    'app.js',
    'function local(qq){qq.getBackgroundFetchData()}\nqq.getBackgroundFetchData()',
  )
  file(
    'home.qml',
    '<button open-type="{{action}}"/>\n  <button open-type="openGuildProfile"/>',
  )
  file('home.wxml', '<button open-type="openGuildProfile"/>')
  const options = { outDir, platform, targets: { qqBaseLibrary: '1.10' } }

  expect(analyze(options).findings).toMatchObject([
    {
      rule: 'qq/api-version',
      line: 2,
      column: 4,
      status: 'unsupported',
      support: { qqBaseLibrary: { version: '1.14.0' } },
    },
    {
      rule: 'qq/component-version',
      line: 2,
      column: 3,
      status: 'unsupported',
      feature: 'button.open-type.openGuildProfile',
    },
  ])
  expect(
    analyze({ ...options, targets: { qqBaseLibrary: '1.46.8' } }).findings.map(
      x => x.status,
    ),
  ).toStrictEqual(['supported', 'supported'])
  file('home.json', '{"usingComponents":{"button":"plugin://ui/button"}}')
  file(
    'app.js',
    'if (qq.canIUse("getBackgroundFetchData")) qq.getBackgroundFetchData()',
  )
  expect(
    analyze({
      ...options,
      rules: { 'qq/api-version': ['warn', { ignoreGuarded: true }] },
    }).findings,
  ).toStrictEqual([])
})

it('resolves QS dependencies and analyzes QS and QSS files', () => {
  const { file, outDir } = createProject()

  file('home.qml', '<qs module="util" src="./util.qs"/>')
  expect(analyze({ outDir, platform }).findings).toMatchObject([
    { rule: 'qq/missing-reference', line: 1, column: 1, feature: 'util.qs' },
  ])
  file('util.qs', 'Intl.x')
  file('home.qss', 'a{display:grid}')
  expect(analyze({ outDir, platform }).findings).toMatchObject([
    { rule: 'css/grid', file: 'home.qss', line: 1 },
    { rule: 'js/no-intl', file: 'util.qs', line: 1 },
  ])
})

it('revisits relative QML navigation and host calls after tab registration changes', () => {
  const { file, outDir } = createProject()
  const scan = core.createIncrementalAnalyzer(qq)

  file('app.json', '{"pages":["p/index","p/detail"]}')
  file('p/index.js', 'qq.switchTab({url:"/p/detail"})')
  file('p/index.qml', '<navigator url="./detail" open-type="switchTab"/>')
  file('p/detail.js', '')
  file('p/detail.qml', '')
  expect(scan({ outDir }).findings).toMatchObject([
    { rule: 'qq/invalid-tabbar-route', line: 1, column: 19 },
    { rule: 'qq/invalid-tabbar-route', line: 1, column: 12 },
  ])
  file(
    'app.json',
    '{"pages":["p/index","p/detail"],"tabBar":{"list":[{"pagePath":"p/detail"}]}}',
  )
  expect(scan({ outDir }).findings).toStrictEqual([])
})
