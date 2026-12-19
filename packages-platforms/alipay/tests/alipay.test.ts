import { expect, it } from 'vitest'
import { alipay, analyze, core, createProject } from '#testing'

const platform = 'mp-alipay'

it('compares only global my calls and built-in AXML tags against Alipay versions', () => {
  const { file, outDir } = createProject()
  const options = { outDir, platform, targets: { alipayBaseLibrary: '2.7.4' } }

  file(
    'app.js',
    [
      'wx.getEnterOptionsSync(); tt.getEnterOptionsSync();',
      'function local(my) { my.getEnterOptionsSync() }',
      'my.getEnterOptionsSync();',
      'if (my.canIUse("createWorker")) my.createWorker();',
      'my.unknown()',
    ].join('\n'),
  )
  file('app.json', '{"usingComponents":{"camera":"plugin://custom/camera"}}')
  file('home.json', '{"usingComponents":{"rich-text":"./rich"}}')
  file('rich.js', '')
  file('rich.json', '{"component":true}')
  file('rich.axml', '')
  file(
    'home.axml',
    '<camera/><rich-text/><!-- <page-meta/> -->\n  <page-container/>',
  )
  expect(analyze(options).findings).toMatchObject([
    {
      rule: 'alipay/api-version',
      file: 'app.js',
      line: 3,
      column: 4,
      feature: 'my.getEnterOptionsSync',
      status: 'unsupported',
      support: { alipayBaseLibrary: { version: '2.7.5' } },
    },
    {
      rule: 'alipay/api-version',
      feature: 'my.createWorker',
      line: 4,
      guarded: true,
    },
    {
      rule: 'alipay/component-version',
      file: 'home.axml',
      line: 2,
      column: 3,
      feature: 'page-container',
      status: 'unsupported',
      support: { alipayBaseLibrary: { version: '2.8.0' } },
    },
  ])
  expect(
    analyze({
      ...options,
      targets: { alipayBaseLibrary: '2.8.0' },
      rules: { 'alipay/api-version': ['warn', { ignoreGuarded: true }] },
    }).findings,
  ).toMatchObject([
    { rule: 'alipay/api-version', severity: 'warn', status: 'supported' },
    { rule: 'alipay/component-version', severity: 'info', status: 'supported' },
  ])
})

it('uses AXML import-sjs from paths, common SJS and ACSS rules, and no other template dialects', () => {
  const { file, outDir } = createProject()

  file(
    'page.axml',
    [
      '<image src="{{icon}}"/><image src="https://example.org/a.png"/>',
      '  <import-sjs name="util" from="./util.sjs"/>',
      '<include src="part.axml"/><import src="./helpers.axml"/>',
      '<image src="./icon.png?v=1"/>',
    ].join('\n'),
  )
  file('part.axml', '')
  file('helpers.axml', '')
  file('icon.png', 'x')
  file('page.acss', '.card{display:grid}')
  file('data.sjs', 'export default () => Intl.x')
  file('page.ttml', '<camera/>')
  file('page.wxml', '<camera/>')
  file('data.wxs', 'let x = 1')
  file('page.wxss', '.card{display:grid}')
  expect(analyze({ outDir, platform }).findings).toMatchObject([
    { rule: 'js/no-intl', file: 'data.sjs', line: 1, column: 22 },
    { rule: 'css/grid', file: 'page.acss', line: 1, column: 7 },
    {
      rule: 'alipay/missing-reference',
      file: 'page.axml',
      line: 2,
      column: 3,
      feature: 'util.sjs',
    },
  ])
  file('util.sjs', "import data from './data.sjs'; export default data")
  expect(
    analyze({ outDir, platform, extends: ['alipay/recommended'] }).findings,
  ).toStrictEqual([])
})

it('locates missing page and component files and disallows references into another subpackage', () => {
  const { file, outDir } = createProject()

  file(
    'app.json',
    '{"pages":["home"],"subPackages":[{"root":"shop","pages":[\n  "item"]},{"root":"user","pages":[]}]}',
  )
  file('home.js', "require('./shop/item')")
  file('home.axml', '')
  file('home.json', '{"usingComponents":{"card":\n  "./card"}}')
  file('shop/item.js', "require('../home')")
  file('shop/item.acss', '@import "../user/theme.acss";')
  file('user/theme.acss', '')
  expect(analyze({ outDir, platform }).findings).toMatchObject([
    {
      rule: 'alipay/missing-reference',
      file: 'app.json',
      line: 2,
      column: 3,
      feature: 'shop/item.axml',
    },
    {
      rule: 'alipay/cross-package',
      file: 'home.js',
      line: 1,
      column: 1,
      feature: 'shop/item.js',
    },
    {
      rule: 'alipay/missing-reference',
      file: 'home.json',
      line: 2,
      column: 3,
      feature: 'card.js',
    },
    {
      rule: 'alipay/cross-package',
      file: 'shop/item.acss',
      line: 1,
      column: 9,
      feature: 'user/theme.acss',
    },
  ])
  file('shop/item.axml', '')
  file('home.js', '')
  file('card.js', '')
  file('card.json', '{"component":true}')
  file('card.axml', '')
  file('shop/item.acss', '@import "../theme.acss";')
  file('theme.acss', '')
  expect(analyze({ outDir, platform }).findings).toStrictEqual([])
})

it('tracks new SJS references, component declarations and byte budgets across builds', () => {
  const { file, outDir } = createProject()
  const scan = core.createIncrementalAnalyzer(alipay)
  const options = {
    outDir,
    platform,
    maxPackageBytes: 150,
    reportOptions: { includeReferences: true },
  }

  file('app.json', '{"subPackages":[{"root":"shop","pages":[]}]}')
  file('home.axml', '<camera/>\n<import-sjs name="u" from="util.sjs"/>')
  file('shop/large.png', 'x'.repeat(151))
  expect(scan(options).findings).toMatchObject([
    { rule: 'alipay/component-version', line: 1, column: 1, status: 'unknown' },
    { rule: 'alipay/missing-reference', line: 2, column: 1 },
    {
      rule: 'alipay/package-size',
      file: 'shop',
      line: 1,
      column: 1,
      feature: '151 B > 150 B',
    },
  ])
  file('home.json', '{"usingComponents":{"camera":"./cam"}}')
  file('cam.js', '')
  file('cam.json', '{"component":true}')
  file('cam.axml', '')
  file('util.sjs', '')
  file('shop/large.png', 'x'.repeat(150))
  expect(scan(options)).toStrictEqual(analyze(options))
  const next = scan(options)

  expect(next.findings).toStrictEqual([])
  expect(next.references).toMatchObject([
    { from: 'home.axml', to: 'util.sjs', kind: 'template' },
    { from: 'home.json', to: 'cam.js', kind: 'component' },
  ])
  expect(scan({ ...options, extends: [] }).references).toStrictEqual(
    next.references,
  )
})
