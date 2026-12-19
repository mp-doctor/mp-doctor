import { expect, it } from 'vitest'
import { analyze, createProject, core, wechat } from '#testing'

it('reports documented migrations independently of availability and guards', () => {
  const { file, outDir } = createProject()

  file(
    'app.js',
    [
      'wx.chooseImage({})',
      'if (wx.getSystemInfoSync) wx.getSystemInfoSync()',
      'wx["base64ToArrayBuffer"]("AA==")',
      'function local(wx) { wx.chooseImage() }',
      'my.chooseImage(); wx.chooseMedia(); wx.unknown()',
    ].join('\n'),
  )
  const scan = core.createIncrementalAnalyzer(wechat)
  const options = {
    outDir,
    extends: [],
    rules: { 'wechat/deprecated-api': 'warn' as const },
    targets: { wechatBaseLibrary: '3.0.0' },
  }
  const first = scan(options)

  expect(first.findings).toMatchObject([
    {
      rule: 'wechat/deprecated-api',
      file: 'app.js',
      line: 1,
      column: 4,
      severity: 'warn',
      feature:
        'wx.chooseImage (deprecated since 2.21.0). Alternatives: wx.chooseMedia',
    },
    {
      rule: 'wechat/deprecated-api',
      line: 2,
      column: 30,
      severity: 'warn',
    },
    {
      rule: 'wechat/deprecated-api',
      line: 3,
      column: 4,
      feature: 'wx.base64ToArrayBuffer (deprecated since 2.4.0)',
    },
  ])
  expect(first.findings[0]?.url).toContain('/wx.chooseImage.html')
  expect(first.findings[1]?.feature).toContain('wx.getWindowInfo')
  expect(scan(options)).toStrictEqual(first)
  file('app.js', 'wx.chooseMedia({}); wx.getWindowInfo()')
  expect(scan(options).findings).toStrictEqual([])
})

it('checks deprecated calls and static navigation in the same script', () => {
  const { file, outDir } = createProject()

  file('app.json', '{"pages":[]}')
  file('app.js', 'wx.chooseVideo()\nwx.navigateTo({url:"/other"})')
  expect(analyze({ outDir }).findings).toMatchObject([
    { rule: 'wechat/deprecated-api', line: 1, column: 4 },
    { rule: 'wechat/unregistered-page', line: 2, column: 20 },
  ])
})

it('reports a deprecated returned map method even with version checks disabled', () => {
  const { file, outDir } = createProject()

  file(
    'factory.js',
    'export function getMap(){return wx.createMapContext("map")}',
  )
  file(
    'app.js',
    'import {getMap} from "./factory"\ngetMap().translateMarker({})\nfunction local(wx){ wx.createMapContext().translateMarker({}) }',
  )
  const { findings } = analyze({
    outDir,
    extends: [],
    rules: { 'wechat/deprecated-api': 'warn' },
  })

  expect(findings).toMatchObject([
    {
      rule: 'wechat/deprecated-api',
      file: 'app.js',
      line: 2,
      column: 10,
      feature:
        'wx.createMapContext().translateMarker (deprecated since 3.11.2). Alternatives: MapContext.moveAlong',
    },
  ])
})
