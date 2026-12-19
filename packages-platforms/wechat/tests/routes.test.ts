import { expect, it } from 'vitest'
import { analyze, core, createProject, wechat } from '#testing'

const manifest = JSON.stringify({
  pages: ['pages/home', 'pages/detail'],
  subPackages: [{ root: 'pkg', pages: ['item'] }],
  tabBar: { list: [{ pagePath: 'pages/home' }] },
})
const routes = {
  extends: [],
  rules: {
    'wechat/unregistered-page': 'error',
    'wechat/invalid-tabbar-route': 'error',
  } as const,
}

it('validates literal host calls and relative page URLs with only route rules enabled', () => {
  const { file, outDir } = createProject()

  file('app.json', manifest)
  file(
    'pages/detail.js',
    [
      'wx.navigateTo({url:"./home?a=1"})',
      'wx["redirectTo"]({["url"]:`/pages/home`})',
      'wx.switchTab({url:"../pkg/item"})',
      'wx.reLaunch({url:"/missing#section"})',
      'wx.navigateTo({url:"../pkg/item?key=value"})',
      'wx.switchTab({url:"/pages/home"})',
      'wx.reLaunch({url:"/pages/home"})',
      'wx.navigateTo({url:"/ignored",url:"/pkg/item"})',
      'wx.navigateTo({...opts, url:"/pkg/item"})',
    ].join('\n'),
  )
  expect(analyze({ outDir, ...routes }).findings).toMatchObject([
    {
      rule: 'wechat/invalid-tabbar-route',
      line: 1,
      column: 20,
      phase: 'module',
    },
    { rule: 'wechat/invalid-tabbar-route', line: 2, column: 27 },
    { rule: 'wechat/invalid-tabbar-route', line: 3, column: 19 },
    {
      rule: 'wechat/unregistered-page',
      feature: 'missing',
      line: 4,
      column: 18,
    },
  ])
})

it('skips ambiguous, external, dynamic and shadowed destinations', () => {
  const { file, outDir } = createProject()

  file('app.json', manifest)
  file(
    'shared.js',
    [
      'wx.navigateTo({url:"./missing"})',
      'wx.navigateTo({url:"plugin://demo/page"})',
      'wx.navigateTo({url:"https://example.org/page"})',
      'wx.navigateTo({url:`/pages/${id}`})',
      'wx.navigateTo({url:"/pages/" + id})',
      'wx.navigateTo({url:"/missing", ...opts})',
      'wx.navigateTo({url:"/missing", [key]:next})',
      'wx.navigateTo(opts)',
      'function local(wx){wx.navigateTo({url:"/missing"})}',
      'wx.navigateToMiniProgram({url:"/missing"})',
      'other.switchTab({url:"/missing"})',
    ].join('\n'),
  )
  expect(analyze({ outDir, ...routes }).findings).toStrictEqual([])
})

it('checks only built-in navigators that open static pages in the current app', () => {
  const { file, outDir } = createProject()

  file('app.json', manifest)
  file(
    'pkg/item.wxml',
    `<navigator
  url="../pages/home"/>
<navigator open-type="switchTab" url="/pages/detail"/>
<navigator url="./missing" open-type="reLaunch"/>
<navigator url="/pages/home" open-type="switchTab"/>
<navigator url="/missing" target="miniProgram"/>
<navigator url="/missing" open-type="{{action}}"/>
<navigator url="{{page}}"/>
<navigator url="plugin://demo/page"/>`,
  )
  file('widget.wxml', '<navigator url="./unknown"/>')
  file('custom.json', '{"usingComponents":{"navigator":"./custom"}}')
  file('custom.wxml', '<navigator url="/missing"/>')
  expect(analyze({ outDir, ...routes }).findings).toMatchObject([
    { rule: 'wechat/invalid-tabbar-route', line: 2, column: 3 },
    { rule: 'wechat/invalid-tabbar-route', line: 3, column: 34 },
    {
      rule: 'wechat/unregistered-page',
      feature: 'pkg/missing',
      line: 4,
      column: 12,
    },
  ])
})

it('rechecks unchanged scripts and templates when page registrations change', () => {
  const { file, outDir } = createProject()
  const scan = core.createIncrementalAnalyzer(wechat)
  const options = { outDir, ...routes }

  file('shared.js', 'wx.navigateTo({url:"/pages/home"})')
  file('shared.wxml', '<navigator url="/pages/home"/>')
  expect(scan(options).findings).toStrictEqual([])
  file('app.json', '{')
  expect(scan(options).findings).toStrictEqual([])
  file('app.json', manifest)
  expect(scan(options).findings).toMatchObject([
    {
      rule: 'wechat/invalid-tabbar-route',
      file: 'shared.js',
      line: 1,
      column: 20,
    },
    {
      rule: 'wechat/invalid-tabbar-route',
      file: 'shared.wxml',
      line: 1,
      column: 12,
    },
  ])
  file('app.json', '{"pages":["pages/home"]}')
  expect(scan(options).findings).toStrictEqual([])
})
