import { expect, it } from 'vitest'
import { analyze, core, createProject, wechat, douyin } from '#testing'

const platform = 'mp-toutiao'

it('uses Douyin host versions and respects local bindings, guards and explicit targets', () => {
  const { file, outDir } = createProject()

  file(
    'app.js',
    [
      'wx.getEnterOptionsSync(); function local(tt) { tt.chooseMedia() }',
      'tt.getEnterOptionsSync();',
      'if (tt.canIUse("chooseMedia")) tt.chooseMedia();',
      'tt.unknown()',
    ].join('\n'),
  )
  const options = { outDir, platform, targets: { douyinBaseLibrary: '2.10' } }
  const { findings } = analyze(options)

  expect(findings).toMatchObject([
    {
      rule: 'douyin/api-version',
      feature: 'tt.getEnterOptionsSync',
      line: 2,
      column: 4,
      status: 'unsupported',
      support: { douyinBaseLibrary: { version: '2.12.0' } },
    },
    { feature: 'tt.canIUse', line: 3, status: 'supported', severity: 'info' },
    { feature: 'tt.chooseMedia', line: 3, guarded: true, severity: 'info' },
  ])
  expect(
    analyze({
      ...options,
      rules: { 'douyin/api-version': ['warn', { ignoreGuarded: true }] },
    }).findings,
  ).toHaveLength(2)
  expect(
    analyze({ ...options, targets: { douyinBaseLibrary: '2.12.0' } })
      .findings[0],
  ).toMatchObject({ severity: 'info', status: 'supported' })
})

it('selects TTML, SJS and TTSS and leaves WeChat file types to the WeChat adapter', () => {
  const { file, outDir } = createProject()

  file('app.json', '{"usingComponents":{"camera":"plugin://ui/camera"}}')
  file('home.json', '{"usingComponents":{"map":"./map"}}')
  file('map.js', '')
  file('map.json', '{"component":true}')
  file('map.ttml', '')
  file('home.ttml', '<!-- <open-data/> --><camera/><map/>\n  <open-data/>')
  file('lib.sjs', 'Intl.x; /(?<=a)b/')
  file('page.ttss', 'a{display:grid}')
  file('lib.wxs', 'Intl.x')
  file('page.wxss', 'a{display:grid}')
  file('page.wxml', '<camera/>')
  expect(
    analyze({ outDir, platform, targets: { douyinBaseLibrary: '2.29' } })
      .findings,
  ).toMatchObject([
    {
      rule: 'douyin/component-version',
      feature: 'open-data',
      line: 2,
      column: 3,
      status: 'unsupported',
      support: { douyinBaseLibrary: { version: '2.30.0' } },
    },
    { rule: 'js/no-intl', file: 'lib.sjs', line: 1, column: 1 },
    { rule: 'regexp/lookbehind', file: 'lib.sjs', line: 1 },
    { rule: 'css/grid', file: 'page.ttss', line: 1 },
  ])
  expect(
    analyze({
      outDir,
      platform,
      extends: ['douyin/strict'],
      targets: { douyinBaseLibrary: '2.30' },
    }).findings,
  ).toMatchObject([
    {
      rule: 'douyin/component-version',
      status: 'supported',
      severity: 'error',
    },
  ])
})

it.each(['subPackages', 'subpackages'])(
  'locates missing pages, components and static references with %s',
  key => {
    const { file, outDir } = createProject()

    file(
      'app.json',
      `{"pages":["home"],"${key}":[{"root":"sub","pages":[\n  "detail"]}]}`,
    )
    file('home.js', '')
    file(
      'home.ttml',
      '<image src="{{asset}}"/><image src="https://example.org/icon.png"/>\n  <sjs src="missing.sjs"/>',
    )
    file('home.json', '{"usingComponents":{"card":\n  "./card"}}')
    file('sub/detail.js', '')
    file('sub/detail.wxml', '')
    expect(analyze({ outDir, platform }).findings).toMatchObject(
      ['sub/detail.ttml', 'card.js', 'missing.sjs'].map(feature => ({
        rule: 'douyin/missing-reference',
        feature,
        line: 2,
        column: 3,
      })),
    )
    file('sub/detail.ttml', '')
    file('card.js', '')
    file('card.json', '{"component":true}')
    file('card.ttml', '')
    file('missing.sjs', '')
    expect(analyze({ outDir, platform }).findings).toStrictEqual([])
    file('app.json', '{"pages":[\n  42]}')
    expect(analyze({ outDir, platform }).findings).toMatchObject([
      { rule: 'parse/error', line: 2, column: 3 },
    ])
  },
)

it('checks main, ordinary and independent subpackage references across artifact types', () => {
  const { file, outDir } = createProject()

  file(
    'app.json',
    '{"subpackages":[{"root":"shop/","pages":[]},{"root":"other","independent":true,"pages":[]}]}',
  )
  file('app.js', "require('./shop/item')")
  file('a.png', 'x')
  file('shop/item.js', "require('../app');require('./local')")
  file('shop/local.js', '')
  file(
    'shop/item.ttml',
    '<image src="/a.png"/>\n<import src="/other/part.ttml"/>',
  )
  file('other/part.ttml', '<image src="/a.png?x=1"/>')
  file('other/base.ttss', '@import "../main.ttss";')
  file('main.ttss', '')
  const result = analyze({
    outDir,
    platform,
    extends: [],
    rules: { 'douyin/cross-package': 'error' },
  })

  expect(result.findings).toMatchObject([
    {
      rule: 'douyin/cross-package',
      file: 'app.js',
      feature: 'shop/item.js',
      line: 1,
      column: 1,
    },
    {
      rule: 'douyin/cross-package',
      file: 'other/base.ttss',
      feature: 'main.ttss',
      line: 1,
    },
    {
      rule: 'douyin/cross-package',
      file: 'other/part.ttml',
      feature: 'a.png',
      line: 1,
      column: 1,
    },
    {
      rule: 'douyin/cross-package',
      file: 'shop/item.ttml',
      feature: 'other/part.ttml',
      line: 2,
      column: 1,
    },
  ])
})

it('applies package budgets to raw bytes and honors the shared fallback', () => {
  const { file, outDir } = createProject()
  const options = { outDir, platform, maxPackageBytes: 100 }

  file('app.json', '{"subpackages":[{"root":"shop","pages":[]}]}')
  file('shop/a.png', 'x'.repeat(101))
  expect(analyze(options).findings).toMatchObject([
    {
      rule: 'douyin/package-size',
      file: 'shop',
      line: 1,
      column: 1,
      feature: '101 B > 100 B',
    },
  ])
  const result = analyze({
    ...options,
    rules: { 'douyin/package-size': ['error', { maxBytes: 101 }] },
  })

  expect(result.findings).toStrictEqual([])
  expect(result.sizeAnalysis?.budgets).toStrictEqual({ '': 101, shop: 101 })
})

it('restores graph edges without diagnostic subscriptions and invalidates changed manifest and path inputs', () => {
  const { file, outDir } = createProject()
  const scan = core.createIncrementalAnalyzer([wechat, douyin])
  const options = {
    outDir,
    platform,
    extends: [],
    reportOptions: { includeReferences: true },
  }

  file('app.json', '{"pages":["home"]}')
  file('home.js', "require('./lib')")
  file(
    'home.ttml',
    '<camera/><include src="part.ttml"/><image src="icon.png"/>',
  )
  file('part.ttml', '')
  file('lib/index.js', '')
  const first = scan(options)

  expect(first.findings).toStrictEqual([])
  expect(first.references).toMatchObject([
    { from: 'app.json', to: 'home.js', kind: 'route' },
    { from: 'app.json', to: 'home.ttml', kind: 'template' },
    { from: 'home.js', to: 'lib/index.js', kind: 'require' },
    { from: 'home.ttml', to: 'part.ttml', kind: 'template' },
  ])
  expect(scan(options)).toStrictEqual(first)
  file('lib.js', '')
  file('lib.json', '{"component":true}')
  file('lib.ttml', '')
  file('icon.png', 'x')
  expect(scan(options)).toStrictEqual(analyze(options))
  const checks = { ...options, extends: ['recommended'] }

  expect(scan(checks).findings).toMatchObject([
    { rule: 'douyin/component-version' },
  ])
  file('home.json', '{"usingComponents":{"camera":"./lib"}}')
  expect(scan(checks).findings).toStrictEqual([])
  expect(scan(checks)).toStrictEqual(analyze(checks))
  expect(scan({ ...checks, platform: 'mp-weixin' }).findings).toMatchObject([
    { rule: 'wechat/missing-reference', feature: 'home.wxml' },
    {
      rule: 'wechat/invalid-component',
      file: 'home.json',
      line: 1,
      column: 30,
    },
  ])
})

it('runs Douyin rules under plugin aliases with no built-in preset', () => {
  const { file, outDir } = createProject()
  const plugins = {
    team: {
      rules: {
        api: douyin.rules['douyin/api-version'],
        component: douyin.rules['douyin/component-version'],
        missing: douyin.rules['douyin/missing-reference'],
        boundary: douyin.rules['douyin/cross-package'],
        size: douyin.rules['douyin/package-size'],
      },
    },
  }

  file('app.json', '{"subpackages":[{"root":"sub","pages":[]}]}')
  file('home.ttml', '<map/>\n<image src="sub/icon.png"/>')
  file('app.js', "tt.chooseMedia();\nrequire('./missing')")
  file('sub/icon.png', 'x'.repeat(200))
  const result = analyze({
    outDir,
    platform,
    extends: [],
    plugins,
    rules: {
      'team/api': 'warn',
      'team/component': 'warn',
      'team/missing': 'error',
      'team/boundary': 'error',
      'team/size': ['error', { maxBytes: 180 }],
    },
  })

  expect(result.findings).toMatchObject([
    { rule: 'team/api', file: 'app.js', line: 1, column: 4 },
    { rule: 'team/missing', file: 'app.js', line: 2, column: 1 },
    { rule: 'team/component', file: 'home.ttml', line: 1, column: 1 },
    { rule: 'team/boundary', file: 'home.ttml', line: 2, column: 1 },
    { rule: 'team/size', file: 'sub', line: 1, column: 1 },
  ])
})

it('resolves returned camera methods and checks native TTML attributes and events', () => {
  const { file, outDir } = createProject()

  file(
    'app.js',
    'function camera(){ return tt.createCameraContext() }\nconst shot = camera().takePhoto\nshot()\nfunction local(tt){ tt.createCameraContext().takePhoto() }',
  )
  file('home.json', '{"usingComponents":{"video":"plugin://ui/video"}}')
  file(
    'home.ttml',
    '<scroll-view enhanced catch:refresherrefresh="refresh"/>\n<video bindprogress="play"/>',
  )
  const { findings } = analyze({
    outDir,
    platform,
    targets: { douyinBaseLibrary: '2.41.0' },
  })

  expect(
    findings.filter(item => item.feature !== 'tt.createCameraContext'),
  ).toMatchObject([
    {
      rule: 'douyin/api-version',
      feature: 'tt.createCameraContext().takePhoto',
      line: 3,
      column: 1,
      status: 'supported',
    },
    {
      rule: 'douyin/component-version',
      feature: 'scroll-view.enhanced',
      line: 1,
      column: 14,
      status: 'unsupported',
    },
    {
      rule: 'douyin/component-version',
      feature: 'scroll-view.bind:refresherrefresh',
      line: 1,
      column: 23,
      status: 'unsupported',
    },
  ])
})
