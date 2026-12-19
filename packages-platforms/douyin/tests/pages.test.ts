import { expect, it } from 'vitest'
import { analyze, core, createProject, douyin } from '#testing'

const platform = 'mp-toutiao'

it('checks duplicate Douyin pages and tabBar.list page and icon tokens', () => {
  const { file, outDir } = createProject()

  file(
    'app.json',
    '{"pages":["shop/item"],"subPackages":[{"root":"shop","pages":[\n  "item"]}],"tabBar":{"list":[{"pagePath":\n  "ghost","iconPath":\n  "missing.png","selectedIconPath":"https://example.org/a.png"}]}}',
  )
  file('shop/item.js', '')
  file('shop/item.ttml', '')
  expect(analyze({ outDir, platform }).findings).toMatchObject([
    { rule: 'douyin/duplicate-page', file: 'app.json', line: 2, column: 3 },
    {
      rule: 'douyin/invalid-tabbar',
      file: 'app.json',
      line: 3,
      column: 3,
      feature: 'ghost',
    },
    {
      rule: 'douyin/invalid-tabbar',
      file: 'app.json',
      line: 4,
      column: 3,
      feature: 'missing.png',
    },
  ])
  file(
    'app.json',
    '{"pages":["shop/item"],"tabBar":{"list":[{"pagePath":"shop/item","iconPath":"logo.png"}]}}',
  )
  file('logo.png', 'x')
  const report = analyze({
    outDir,
    platform,
    reportOptions: { includeReferences: true },
  })

  expect(report.findings).toStrictEqual([])
  expect(report.references).toContainEqual(
    expect.objectContaining({
      from: 'app.json',
      to: 'logo.png',
      kind: 'asset',
    }),
  )
})

it('rechecks tt calls and TTML navigation when page registrations change', () => {
  const { file, outDir } = createProject()
  const scan = core.createIncrementalAnalyzer(douyin)
  const options = {
    outDir,
    extends: [],
    rules: {
      'douyin/invalid-tabbar-route': 'error',
      'douyin/unregistered-page': 'error',
    } as const,
  }

  file(
    'app.json',
    '{"pages":["p/home","p/info"],"tabBar":{"list":[{"pagePath":"p/home"}]}}',
  )
  file(
    'p/info.js',
    'tt.navigateTo({url:"./home?q=1"})\nfunction local(tt){tt.navigateTo({url:"/missing"})}\ntt.redirectTo({url:"/missing", ...options})',
  )
  file(
    'p/info.ttml',
    '<navigator url="/missing#x"/>\n<navigator url="{{dynamic}}"/><navigator open-type="switchTab" url="/p/home"/>',
  )
  expect(scan(options).findings).toMatchObject([
    {
      rule: 'douyin/invalid-tabbar-route',
      file: 'p/info.js',
      line: 1,
      column: 20,
    },
    {
      rule: 'douyin/unregistered-page',
      file: 'p/info.ttml',
      line: 1,
      column: 12,
    },
  ])
  file('app.json', '{"pages":["p/home","p/info","missing"]}')
  file('p/info.ttml', '<navigator url="/missing#x"/>')
  expect(scan(options).findings).toStrictEqual([])
})

it('locates an invalid Douyin component manifest and validates its TTML', () => {
  const { file, outDir } = createProject()
  const options = { outDir, platform }

  file(
    'home.json',
    '{"usingComponents":{"x":\n  "./ui/x","remote":"plugin://ui/x"}}',
  )
  file('ui/x.js', '')
  file('ui/x.json', '{\n  "component":false}')
  expect(analyze(options).findings).toMatchObject([
    {
      rule: 'douyin/invalid-component',
      file: 'home.json',
      line: 2,
      column: 3,
      relatedLocations: [{ file: 'ui/x.json', line: 2, column: 15 }],
    },
  ])
  file('ui/x.json', '{"component":true}')
  expect(analyze(options).findings).toMatchObject([
    {
      rule: 'douyin/invalid-component',
      line: 2,
      column: 3,
      feature: 'Missing component template ui/x.ttml',
    },
  ])
  file('ui/x.ttml', '')
  expect(analyze(options).findings).toStrictEqual([])
})
