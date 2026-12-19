import { xhs } from '@mp-doctor/platform-xhs'
import { expect, it } from 'vitest'
import { analyze, core, createProject } from '#testing'

const platform = 'mp-xhs'

it('resolves XHSML, SJS, images and styles while ignoring foreign templates', () => {
  const { file, outDir } = createProject()
  const options = {
    outDir,
    platform,
    extends: ['production'],
    reportOptions: { includeReferences: true },
  }

  file(
    'home.xhsml',
    '<import src="part.xhsml"/>\n  <include src="header.xhsml"/>\n  <sjs module="m" src="./util.sjs"/>\n  <image src="icon.png?v=1"/><image src="{{dynamic}}"/>',
  )
  file('part.xhsml', '<template name="item"/>')
  file('home.wxml', '<image src="absent.png"/>')
  expect(analyze(options).findings).toMatchObject(
    ['header.xhsml', 'util.sjs', 'icon.png'].map((feature, i) => ({
      rule: 'xhs/missing-reference',
      file: 'home.xhsml',
      line: i + 2,
      column: 3,
      feature,
    })),
  )
  file('header.xhsml', '')
  file('icon.png', 'x')
  file('util.sjs', 'Intl.x')
  file('app.css', 'a{display:grid}')
  const report = analyze(options)

  expect(report.findings).toStrictEqual([])
  expect(report.references?.map(ref => ref.to).toSorted()).toStrictEqual([
    'header.xhsml',
    'icon.png',
    'part.xhsml',
    'util.sjs',
  ])
  expect(
    analyze({
      outDir,
      platform,
      extends: ['legacy'],
      rules: { 'xhs/component-version': 'off' },
    }).findings,
  ).toMatchObject([
    { rule: 'css/grid', file: 'app.css', line: 1 },
    { rule: 'js/no-intl', file: 'util.sjs', line: 1, column: 1 },
  ])
})

it('invalidates static host and navigator routes when app.json changes', () => {
  const { file, outDir } = createProject()
  const scan = core.createIncrementalAnalyzer(xhs)

  file(
    'app.json',
    '{"pages":["p/home","p/info"],"tabBar":{"list":[{"pagePath":"p/home"}]}}',
  )
  file('p/home.js', '')
  file('p/home.xhsml', '')
  file(
    'p/info.js',
    'xhs.navigateTo({url:"./home"})\nfunction local(xhs){xhs.switchTab({url:"/unknown"})}',
  )
  file(
    'p/info.xhsml',
    '<navigator url="./detail?q=1"/>\n<navigator url="{{dynamic}}"/><navigator open-type="switchTab" url="/p/home"/>',
  )
  expect(scan({ outDir }).findings).toMatchObject([
    {
      rule: 'xhs/invalid-tabbar-route',
      file: 'p/info.js',
      line: 1,
      column: 21,
    },
    {
      rule: 'xhs/unregistered-page',
      file: 'p/info.xhsml',
      line: 1,
      column: 12,
    },
  ])
  file(
    'app.json',
    '{"pages":["p/home","p/info","p/detail"],"tabBar":{"list":[{"pagePath":"p/home"}]}}',
  )
  file('p/detail.js', '')
  file('p/detail.xhsml', '')
  expect(scan({ outDir }).findings).toMatchObject([
    { rule: 'xhs/invalid-tabbar-route' },
  ])
  file('p/info.js', 'xhs.switchTab({url:"./home"})')
  expect(scan({ outDir }).findings).toStrictEqual([])
})

it('locates duplicate pages and invalid tab icons and destinations', () => {
  const { file, outDir } = createProject()

  file(
    'app.json',
    '{"pages":["home",\n  "home"],"tabBar":{"list":[{"pagePath":\n  "missing","iconPath":\n  "logo.png"}]}}',
  )
  file('home.js', '')
  file('home.xhsml', '')
  expect(analyze({ outDir, platform }).findings).toMatchObject([
    { rule: 'xhs/duplicate-page', line: 2, column: 3 },
    { rule: 'xhs/invalid-tabbar', line: 3, column: 3 },
    { rule: 'xhs/invalid-tabbar', line: 4, column: 3 },
  ])
  file(
    'app.json',
    '{"pages":["home"],"tabBar":{"list":[{"pagePath":"home","iconPath":"logo.png"}]}}',
  )
  file('logo.png', 'x')
  expect(analyze({ outDir, platform }).findings).toStrictEqual([])
})

it('checks component declarations and invalidates shadowed native tags', () => {
  const { file, outDir } = createProject()
  const scan = core.createIncrementalAnalyzer(xhs)

  file('home.xhsml', '<camera/>')
  expect(scan({ outDir }).findings).toMatchObject([
    { rule: 'xhs/component-version', line: 1, column: 1 },
  ])
  file('home.json', '{"usingComponents":{"camera":\n  "./ui/camera"}}')
  file('ui/camera.js', '')
  file('ui/camera.json', '{\n  "component":false}')
  expect(scan({ outDir }).findings).toMatchObject([
    {
      rule: 'xhs/invalid-component',
      line: 2,
      column: 3,
      relatedLocations: [{ file: 'ui/camera.json', line: 2, column: 15 }],
    },
  ])
  file('ui/camera.json', '{"component":true}')
  file('ui/camera.xhsml', '')
  expect(scan({ outDir }).findings).toStrictEqual([])
})

it.each(['subPackages', 'subpackages'])(
  'checks independent package references and budgets for %s',
  key => {
    const { file, outDir } = createProject()
    const options = { outDir, platform, maxPackageBytes: 200 }

    file(
      'app.json',
      JSON.stringify({
        [key]: [{ root: 'shop', pages: ['item'], independent: true }],
      }),
    )
    file('logo.png', 'x')
    file('shop/item.js', '')
    file('shop/item.xhsml', '<image src="/logo.png"/>')
    file('shop/image.png', 'x'.repeat(201))
    expect(analyze(options).findings).toStrictEqual(
      expect.arrayContaining([
        expect.objectContaining({
          rule: 'xhs/cross-package',
          file: 'shop/item.xhsml',
          line: 1,
          column: 1,
        }),
        expect.objectContaining({
          rule: 'xhs/package-size',
          file: 'shop',
          line: 1,
          column: 1,
        }),
      ]),
    )
    file(
      'app.json',
      JSON.stringify({ [key]: [{ root: 'shop', pages: ['item'] }] }),
    )
    expect(
      analyze({ ...options, maxPackageBytes: 300 }).findings,
    ).toStrictEqual([])
  },
)
