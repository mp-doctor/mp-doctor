import { expect, it } from 'vitest'
import { analyze, core, createProject, alipay } from '#testing'

const platform = 'mp-alipay'

it('checks normalized Alipay registrations and tabBar.items including activeIcon', () => {
  const { file, outDir } = createProject()

  file(
    'app.json',
    '{"pages":["home",\n  "./home"],"tabBar":{"items":[{"pagePath":\n  "other","activeIcon":\n  "/missing.png","icon":"https://example.org/home.png"}]}}',
  )
  file('home.js', '')
  file('home.axml', '')
  expect(analyze({ outDir, platform }).findings).toMatchObject([
    { rule: 'alipay/duplicate-page', file: 'app.json', line: 2, column: 3 },
    {
      rule: 'alipay/invalid-tabbar',
      file: 'app.json',
      line: 3,
      column: 3,
      feature: 'other',
    },
    {
      rule: 'alipay/invalid-tabbar',
      file: 'app.json',
      line: 4,
      column: 3,
      feature: '/missing.png',
    },
  ])
  file(
    'app.json',
    '{"pages":["home"],"tabBar":{"items":[{"pagePath":"home","activeIcon":"/logo.png"}]}}',
  )
  file('logo.png', 'x')
  expect(analyze({ outDir, platform }).findings).toStrictEqual([])
})

it('checks my calls and native navigators and restores route references on cache hits', () => {
  const { file, outDir } = createProject()
  const scan = core.createIncrementalAnalyzer(alipay)
  const options = {
    outDir,
    rules: { 'alipay/api-version': 'off' as const },
    reportOptions: { includeReferences: true },
  }

  file(
    'app.json',
    '{"pages":["home","info"],"tabBar":{"items":[{"pagePath":"home"}]}}',
  )
  file(
    'home.js',
    'my.switchTab({url:"/info"})\nmy.reLaunch({url:"/other"})\nfunction local(my){my.navigateTo({url:"/ghost"})}',
  )
  file('info.js', '')
  file(
    'info.axml',
    '<navigator url="./home?q=1"/>\n<navigator url="{{dynamic}}"/>',
  )
  file('home.axml', '<navigator url="/info"/>')
  expect(scan(options).findings).toMatchObject([
    {
      rule: 'alipay/invalid-tabbar-route',
      file: 'home.js',
      line: 1,
      column: 19,
    },
    { rule: 'alipay/unregistered-page', file: 'home.js', line: 2, column: 18 },
    {
      rule: 'alipay/invalid-tabbar-route',
      file: 'info.axml',
      line: 1,
      column: 12,
    },
  ])
  file('home.js', 'my.reLaunch({url:"/info"})')
  file('info.axml', '<navigator url="/home" open-type="switchTab"/>')
  const next = scan(options)

  expect(next.findings).toStrictEqual([])
  expect(next.references).toContainEqual(
    expect.objectContaining({
      from: 'info.axml',
      to: 'home.js',
      kind: 'route',
    }),
  )
  expect(scan(options)).toStrictEqual(next)
  file('info.json', '{"usingComponents":{"navigator":"plugin://ui/link"}}')
  file('info.axml', '<navigator url="/unknown"/>')
  expect(scan(options).findings).toStrictEqual([])
})

it('checks local Alipay component files independently of missing-reference', () => {
  const { file, outDir } = createProject()
  const options = {
    outDir,
    platform,
    extends: [],
    rules: { 'alipay/invalid-component': 'error' as const },
  }

  file('app.json', '{"usingComponents":{"card":\n  "/ui/card"}}')

  for (const [name, code] of [
    ['card.js', ''],
    ['card.json', '{"component":true}'],
    ['card.axml', ''],
  ] as const) {
    const { findings } = analyze(options)

    expect(findings).toMatchObject([
      {
        rule: 'alipay/invalid-component',
        file: 'app.json',
        line: 2,
        column: 3,
      },
    ])
    expect(findings[0]?.feature).toContain(name)
    file(`ui/${name}`, code)
  }

  expect(analyze(options).findings).toStrictEqual([])
})
