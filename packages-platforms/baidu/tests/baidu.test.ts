import { baidu } from '@mp-doctor/platform-baidu'
import { expect, it } from 'vitest'
import { analyze, core, createProject } from '#testing'

const platform = 'mp-baidu'

it('checks Baidu APIs and respects local declarations that shadow a native SWAN tag', () => {
  const { file, outDir } = createProject()
  const scan = core.createIncrementalAnalyzer(baidu)

  file('app.js', 'function local(swan){swan.shareFile()}\nswan.onAppShow()')
  file('home.swan', '<view/>\n  <ar-camera/>')
  const options = { outDir, targets: { baiduBaseLibrary: '3.10' } }

  expect(scan(options).findings).toMatchObject([
    {
      rule: 'baidu/api-version',
      line: 2,
      column: 6,
      status: 'unsupported',
      support: { baiduBaseLibrary: { version: '3.60.2' } },
    },
    {
      rule: 'baidu/component-version',
      line: 2,
      column: 3,
      status: 'unsupported',
      support: { baiduBaseLibrary: { version: '3.15.104' } },
    },
  ])
  file('home.json', '{"usingComponents":{"ar-camera":"./custom"}}')
  file('custom.js', '')
  file('custom.swan', '')
  file('custom.json', '{"component":true}')
  expect(scan(options).findings).toMatchObject([{ rule: 'baidu/api-version' }])
  expect(
    analyze({ outDir, platform, targets: { baiduBaseLibrary: '3.60.2' } })
      .findings,
  ).toMatchObject([{ rule: 'baidu/api-version', status: 'supported' }])
})

it('resolves SWAN script and filter imports and ignores dynamic resources', () => {
  const { file, outDir } = createProject()

  file(
    'home.swan',
    '<import-sjs module="a" src="./util.sjs"/>\n<filter module="b" src="./util.filter.js"/>\n<image src="{{url}}"/>',
  )
  expect(analyze({ outDir, platform }).findings).toMatchObject([
    {
      rule: 'baidu/missing-reference',
      line: 1,
      column: 1,
      feature: 'util.sjs',
    },
    {
      rule: 'baidu/missing-reference',
      line: 2,
      column: 1,
      feature: 'util.filter.js',
    },
  ])
  file('util.sjs', 'Intl.x')
  file('util.filter.js', '')
  file('home.css', 'a{display:grid}')
  expect(analyze({ outDir, platform }).findings).toMatchObject([
    { rule: 'css/grid', file: 'home.css', line: 1 },
    { rule: 'js/no-intl', file: 'util.sjs', line: 1 },
  ])
})

it('matches SWAN relative routes and swan calls against subpackage pages', () => {
  const { file, outDir } = createProject()

  file('app.json', '{"pages":["home"]}')
  file('home.js', 'swan.navigateTo({url:"/sub/detail"})')
  file('home.swan', '<navigator url="./sub/detail?q=1"/>')
  expect(analyze({ outDir, platform }).findings).toMatchObject([
    { rule: 'baidu/unregistered-page', line: 1, column: 22 },
    { rule: 'baidu/unregistered-page', line: 1, column: 12 },
  ])
  file(
    'app.json',
    '{"pages":["home"],"subPackages":[{"root":"sub","pages":["detail"]}]}',
  )
  file('sub/detail.js', '')
  file('sub/detail.swan', '')
  expect(analyze({ outDir, platform }).findings).toStrictEqual([])
})
