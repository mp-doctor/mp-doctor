import { expect, it } from 'vitest'
import { createProject, analyze } from '#testing'

it('checks WXML component, attribute, value, and event versions and locates multiline attributes', () => {
  const { outDir, file } = createProject()

  file(
    'page.wxml',
    `<!-- <camera/> -->
<page-container>
  <button open-type="chooseAvatar"
    catch:chooseavatar="pick"/>
  <scroll-view refresher-enabled="{{enabled}}" capture-bind:refresherrefresh="refresh"/>
  <image mode="heightFix" src="{{url}}"/>
</page-container>`,
  )
  const { findings } = analyze({
    outDir,
    targets: { wechatBaseLibrary: '2.16.0' },
  })

  expect(findings).toMatchObject([
    {
      rule: 'wechat/component-version',
      feature: 'page-container',
      line: 2,
      status: 'supported',
    },
    {
      rule: 'wechat/attribute-version',
      feature: 'button.open-type=chooseAvatar',
      line: 3,
      status: 'unsupported',
      support: { wechatBaseLibrary: { version: '2.21.2' } },
    },
    {
      rule: 'wechat/event-version',
      feature: 'button.bind:chooseavatar',
      line: 4,
      column: 5,
      severity: 'warn',
    },
    { feature: 'scroll-view.refresher-enabled', status: 'supported' },
    { feature: 'scroll-view.bind:refresherrefresh', status: 'supported' },
    { feature: 'image.mode=heightFix', status: 'supported' },
  ])
  expect(findings[2]?.url).toContain('/button.html')
  expect(
    analyze({ outDir, rules: { 'wechat/attribute-version': 'off' } }).findings,
  ).toHaveLength(3)
})

it('applies page renderer overrides and skips tags shadowed by global or local components', () => {
  const { outDir, file } = createProject()

  file(
    'app.json',
    JSON.stringify({
      pages: ['one', 'two'],
      renderer: 'webview',
      usingComponents: { image: 'plugin://custom/image' },
    }),
  )
  file('one.js', '')
  file('two.js', '')
  file('one.wxml', '<list-view/><image src="custom" webp/>')
  file(
    'two.json',
    JSON.stringify({
      renderer: 'skyline',
      usingComponents: { button: './button' },
    }),
  )
  file('button.js', '')
  file('button.json', '{"component":true}')
  file('button.wxml', '<view/>')
  file('two.wxml', '<list-view/><button bindchooseavatar="pick"/><web-view/>')
  file('widget.wxml', '<list-view/>')
  const { findings } = analyze({ outDir })

  expect(findings.filter(i => i.rule === 'wechat/renderer')).toMatchObject([
    {
      file: 'one.wxml',
      feature: 'list-view requires skyline but the page uses webview',
    },
    {
      file: 'two.wxml',
      feature: 'web-view requires webview but the page uses skyline',
    },
  ])
  expect(findings.filter(i => i.rule !== 'wechat/renderer')).toMatchObject([
    { feature: 'list-view', status: 'unknown' },
    { feature: 'list-view' },
    { feature: 'web-view' },
    { feature: 'list-view' },
  ])
})

it('compares debug versions only with explicit targets and flags only explicitly disabled minification', () => {
  const { outDir, file } = createProject()

  file(
    'project.config.json',
    '{"libVersion":"2.9.0","setting":{"minified":true,"minifyWXSS":false}}',
  )
  expect(
    analyze({ outDir, targets: { wechatBaseLibrary: '2.10.0' } }).findings,
  ).toMatchObject([
    {
      rule: 'wechat/project-version',
      feature: 'Debug base library 2.9.0 is older than target 2.10.0',
    },
    { rule: 'wechat/minification', feature: 'setting.minifyWXSS is disabled' },
  ])
  expect(analyze({ outDir }).findings).toHaveLength(1)
  file('project.config.json', '{"libVersion":"latest"}')
  expect(
    analyze({ outDir, targets: { wechatBaseLibrary: '2.10.0' } }).findings,
  ).toHaveLength(0)
})

it('checks only attribute versions for dynamic values and normalizes capture and mutual exclusion event prefixes', () => {
  const { outDir, file } = createProject()

  file(
    'page.wxml',
    `<button open-type="{{action}}" mut-bind:chooseavatar="select"/>
<button capture-catch:chooseavatar="select"/>
<image mode="{{mode}}" src="https://example.org/icon.png"/>`,
  )
  const { findings } = analyze({
    outDir,
    targets: { wechatBaseLibrary: '2.0.0' },
  })

  expect(findings).toMatchObject([
    {
      feature: 'button.open-type',
      status: 'supported',
      support: { wechatBaseLibrary: { version: '1.1.0' } },
    },
    { feature: 'button.bind:chooseavatar', line: 1, status: 'unsupported' },
    { feature: 'button.bind:chooseavatar', line: 2, status: 'unsupported' },
  ])
})
