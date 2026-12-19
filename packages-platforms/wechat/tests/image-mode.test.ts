import { expect, it } from 'vitest'
import { analyze, createProject } from '#testing'

it('locates missing, blank and explicit stretching modes only when enabled', () => {
  const { outDir, file } = createProject()

  file(
    'page.wxml',
    `  <image data-mode="aspectFit"/>
<image mode=""/>
<image
  mode="  "/>
<image wx:if="{{count > 0}}"
  mode="scaleToFill"/>`,
  )

  expect(analyze({ outDir }).findings).toStrictEqual([])
  const { findings } = analyze({
    outDir,
    extends: [],
    rules: { 'wechat/image-mode': 'warn' },
  })

  expect(findings).toMatchObject([
    { rule: 'wechat/image-mode', line: 1, column: 3, severity: 'warn' },
    { rule: 'wechat/image-mode', line: 2, column: 8 },
    { rule: 'wechat/image-mode', line: 4, column: 3 },
    {
      rule: 'wechat/image-mode',
      line: 6,
      column: 3,
      feature: 'image.mode=scaleToFill',
    },
  ])
  expect(
    analyze({
      outDir,
      extends: [],
      rules: { 'wechat/image-mode': ['warn', { checkScaleToFill: false }] },
    }).findings,
  ).toStrictEqual(findings.slice(0, 3))
})

it('skips dynamic modes, custom tags, comments, WXS and dependency templates', () => {
  const { outDir, file } = createProject()

  file(
    'page.wxml',
    `<!-- <image/> --><image-card/><cover-image/>
<wxs module="sample">var tag = '<image/>'</wxs>
<image mode="{{mode}}"/><image mode="aspectFit"/><image mode="aspectFill"/>
<image mode="widthFix"/><image mode="heightFix"/>`,
  )
  file('custom.json', '{"usingComponents":{"image":"plugin://custom/image"}}')
  file('custom.wxml', '<image/>')

  for (const dir of ['node_modules', 'node-modules', 'sub/miniprogram_npm']) {
    file(`${dir}/ui/icon.wxml`, '<image/>')
  }

  file('my-node-modules/icon.wxml', '<image/>')

  expect(
    analyze({
      outDir,
      extends: [],
      rules: { 'wechat/image-mode': 'warn' },
    }).findings,
  ).toMatchObject([
    {
      rule: 'wechat/image-mode',
      file: 'my-node-modules/icon.wxml',
      line: 1,
      column: 1,
    },
  ])
})
